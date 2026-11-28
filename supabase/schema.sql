/*
  HOUSEMOOD DATABASE SCHEMA
  Run in Supabase: Dashboard -> SQL Editor -> paste -> Run.
  Part A = the tables. Part B = security rules.
*/

-- PROFILES: one row per person who signs up.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

-- HOUSEHOLDS: one row per shared home.
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique
    default upper(substr(md5(random()::text), 1, 6)),
  created_by uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- HOUSEHOLD_MEMBERS: who lives where (links people to households).
create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- When someone signs up, automatically create their profile row.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ============================================================
-- PART B: security rules (Row Level Security)
-- ============================================================

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;

-- Helper: am I a member of this household?
create function public.is_household_member(hid uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

-- Helper: do I live with this person?
create function public.shares_household(other_user uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.household_members me
    join public.household_members them on them.household_id = me.household_id
    where me.user_id = auth.uid() and them.user_id = other_user
  );
$$;

-- PROFILES: see yourself and your roommates, edit only yourself.
create policy "See own and roommates' profiles" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_household(id));

create policy "Edit own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- HOUSEHOLDS: only members can see their household.
create policy "Members see their household" on public.households
  for select to authenticated
  using (public.is_household_member(id));

-- HOUSEHOLD_MEMBERS: see who lives in your household, and you can leave.
create policy "Members see housemates" on public.household_members
  for select to authenticated
  using (public.is_household_member(household_id));

create policy "Leave a household" on public.household_members
  for delete to authenticated
  using (user_id = auth.uid());

-- CREATE a household: makes it and adds you as the owner, in one step.
create function public.create_household(household_name text)
returns public.households
language plpgsql
security definer set search_path = ''
as $$
declare
  new_household public.households;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;

  insert into public.households (name, created_by)
  values (household_name, auth.uid())
  returning * into new_household;

  insert into public.household_members (household_id, user_id, role)
  values (new_household.id, auth.uid(), 'owner');

  return new_household;
end;
$$;

-- JOIN a household with its 6-character invite code.
create function public.join_household(code text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  found_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;

  select id into found_id
  from public.households
  where invite_code = upper(trim(code));

  if found_id is null then
    raise exception 'No household found with that code';
  end if;

  insert into public.household_members (household_id, user_id)
  values (found_id, auth.uid())
  on conflict do nothing;

  return found_id;
end;
$$;

-- =====================================================================
-- PART C: safer invite codes (added Nov 27)
-- - Codes now use 6 characters from a 32-letter alphabet with no look-alikes
--   (no 0/O or 1/I), picked with a secure random generator.
-- - Every code expires after 7 days.
-- - share_invite_code() gives a member a working code to share, and makes
--   a fresh one if the old one expired (or is about to).
-- - join_household() refuses expired codes and blocks guessing:
--   max 10 wrong tries per person per hour.
-- =====================================================================

-- 1. Make a new random code like "K7QX2M".
create function public.new_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  random_bytes bytea := uuid_send(gen_random_uuid());
  result text := '';
begin
  for i in 0..5 loop
    result := result || substr(alphabet, (get_byte(random_bytes, i) % 32) + 1, 1);
  end loop;
  return result;
end;
$$;

-- 2. Codes expire 7 days after they are made.
alter table public.households
  add column invite_expires_at timestamptz not null default now() + interval '7 days';
alter table public.households
  alter column invite_code set default public.new_invite_code();

-- 3. Remember wrong code attempts, to stop people guessing codes.
create table public.join_attempts (
  user_id uuid not null default auth.uid(),
  tried_at timestamptz not null default now()
);
alter table public.join_attempts enable row level security;
-- (No policies: the app can't read or change this table directly.
--  Only the join_household function below uses it.)

-- 4. Get a working code to share (makes a fresh one if needed).
create function public.share_invite_code(hid uuid)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  h public.households;
begin
  if not public.is_household_member(hid) then
    raise exception 'You are not in this household';
  end if;

  select * into h from public.households where id = hid;

  -- Still valid for at least 1 more day? Share the same code.
  if h.invite_expires_at > now() + interval '1 day' then
    return h.invite_code;
  end if;

  -- Otherwise make a new one (try again in the rare case it's already taken).
  loop
    begin
      update public.households
      set invite_code = public.new_invite_code(),
          invite_expires_at = now() + interval '7 days'
      where id = hid
      returning invite_code into h.invite_code;
      return h.invite_code;
    exception when unique_violation then
      -- picked a code that exists already, loop and pick another
    end;
  end loop;
end;
$$;

-- 5. JOIN, now with expiry + anti-guessing.
--    Returns the household id, or null if the code didn't work.
--    (We return null instead of an error so the failed try is saved.)
create or replace function public.join_household(code text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  found_id uuid;
  recent_fails int;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;

  select count(*) into recent_fails
  from public.join_attempts
  where user_id = auth.uid() and tried_at > now() - interval '1 hour';

  if recent_fails >= 10 then
    raise exception 'Too many tries. Please wait an hour and try again.';
  end if;

  select id into found_id
  from public.households
  where invite_code = upper(trim(code))
    and invite_expires_at > now();

  if found_id is null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;

  insert into public.household_members (household_id, user_id)
  values (found_id, auth.uid())
  on conflict do nothing;

  return found_id;
end;
$$;

-- =====================================================================
-- PART D: confirm before joining + leaving a household (added Nov 28)
-- - preview_household(code): shows the household's name and member count
--   BEFORE you join, so you can check it's the right one.
-- - One household per person for now: create/join refuse if you're
--   already in one.
-- - leave_household(): leave your home. If you were the owner, the
--   longest-standing roommate becomes the owner. If you were the last
--   person, the household is deleted.
-- =====================================================================

-- 1. Small helper: is the signed-in person already in a household?
create function public.in_any_household()
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.household_members where user_id = auth.uid()
  );
$$;

-- 2. PREVIEW a household by code (counts as a try, to stop guessing).
--    Returns {"name": "...", "members": 2}, or null if the code didn't work.
create function public.preview_household(code text)
returns json
language plpgsql
security definer set search_path = ''
as $$
declare
  h public.households;
  recent_fails int;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;

  select count(*) into recent_fails
  from public.join_attempts
  where user_id = auth.uid() and tried_at > now() - interval '1 hour';

  if recent_fails >= 10 then
    raise exception 'Too many tries. Please wait an hour and try again.';
  end if;

  select * into h
  from public.households
  where invite_code = upper(trim(code))
    and invite_expires_at > now();

  if h.id is null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;

  return json_build_object(
    'name', h.name,
    'members', (select count(*) from public.household_members where household_id = h.id)
  );
end;
$$;

-- 3. CREATE: same as before, but only if you're not in a household yet.
create or replace function public.create_household(household_name text)
returns public.households
language plpgsql
security definer set search_path = ''
as $$
declare
  new_household public.households;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;
  if public.in_any_household() then
    raise exception 'You are already in a household. Leave it first.';
  end if;

  insert into public.households (name, created_by)
  values (household_name, auth.uid())
  returning * into new_household;

  insert into public.household_members (household_id, user_id, role)
  values (new_household.id, auth.uid(), 'owner');

  return new_household;
end;
$$;

-- 4. JOIN: same as Part C, plus the one-household rule.
create or replace function public.join_household(code text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  found_id uuid;
  recent_fails int;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in';
  end if;
  if public.in_any_household() then
    raise exception 'You are already in a household. Leave it first.';
  end if;

  select count(*) into recent_fails
  from public.join_attempts
  where user_id = auth.uid() and tried_at > now() - interval '1 hour';

  if recent_fails >= 10 then
    raise exception 'Too many tries. Please wait an hour and try again.';
  end if;

  select id into found_id
  from public.households
  where invite_code = upper(trim(code))
    and invite_expires_at > now();

  if found_id is null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;

  insert into public.household_members (household_id, user_id)
  values (found_id, auth.uid())
  on conflict do nothing;

  return found_id;
end;
$$;

-- 5. LEAVE your household.
create function public.leave_household()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  me public.household_members;
  next_owner uuid;
begin
  select * into me from public.household_members where user_id = auth.uid() limit 1;
  if me.household_id is null then
    return; -- not in a household, nothing to do
  end if;

  delete from public.household_members
  where household_id = me.household_id and user_id = auth.uid();

  -- Who's left? The person who joined earliest becomes the next owner.
  select user_id into next_owner
  from public.household_members
  where household_id = me.household_id
  order by joined_at
  limit 1;

  if next_owner is null then
    -- Nobody left: delete the empty household.
    delete from public.households where id = me.household_id;
  elsif me.role = 'owner' then
    update public.household_members set role = 'owner'
    where household_id = me.household_id and user_id = next_owner;
  end if;
end;
$$;

-- =====================================================================
-- PART E: chores (added Nov 28)
-- A chore belongs to one household. Anyone in the household can see,
-- add, edit, complete or delete its chores. Nobody else can.
-- =====================================================================

-- 1. the chores table
create table public.chores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  assigned_to uuid references auth.users (id) on delete set null,  -- empty = anyone
  urgency text not null default 'normal' check (urgency in ('low', 'normal', 'urgent')),
  due_date date,                                                   -- empty = no deadline
  points int not null default 1 check (points between 1 and 5),    -- for the fairness score later
  done_at timestamptz,                                             -- empty = not done yet
  done_by uuid references auth.users (id) on delete set null,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 2. fast lookups by household
create index chores_household_idx on public.chores (household_id);

-- 3. security: only roommates in that household can touch its chores,
--    and you can only assign a chore to someone who lives there too
alter table public.chores enable row level security;

create policy "Roommates can see chores" on public.chores
  for select to authenticated
  using (public.is_household_member(household_id));

create policy "Roommates can add chores" on public.chores
  for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and created_by = auth.uid()
    and (assigned_to is null or exists (
      select 1 from public.household_members m
      where m.household_id = chores.household_id and m.user_id = chores.assigned_to
    ))
  );

create policy "Roommates can edit chores" on public.chores
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and (assigned_to is null or exists (
      select 1 from public.household_members m
      where m.household_id = chores.household_id and m.user_id = chores.assigned_to
    ))
  );

create policy "Roommates can delete chores" on public.chores
  for delete to authenticated
  using (public.is_household_member(household_id));

-- 4. list the people in my household (for the "who does it?" picker)
create function public.household_roommates()
returns table (user_id uuid, display_name text)
language sql
security definer set search_path = ''
stable
as $$
  select m.user_id, p.display_name
  from public.household_members m
  join public.profiles p on p.id = m.user_id
  where m.household_id in (
    select household_id from public.household_members where user_id = auth.uid()
  )
  order by p.display_name;
$$;

-- PART F: live updates for chores (added Nov 28)
alter publication supabase_realtime add table public.chores;

-- =====================================================================
-- PART G: shopping list (added Nov 28)
-- One shared list per household. Anyone in the household can add items,
-- tick them off as bought, and clear them. Nobody else can see the list.
-- =====================================================================
 
-- 1. the shopping_items table
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  bought_at timestamptz,                                           -- empty = still need it
  bought_by uuid references auth.users (id) on delete set null,
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
 
-- 2. fast lookups by household
create index shopping_items_household_idx on public.shopping_items (household_id);
 
-- 3. security: only people in that household can touch its list
alter table public.shopping_items enable row level security;
 
create policy "Roommates can see the list" on public.shopping_items
  for select to authenticated
  using (public.is_household_member(household_id));
 
create policy "Roommates can add items" on public.shopping_items
  for insert to authenticated
  with check (public.is_household_member(household_id) and added_by = auth.uid());
 
create policy "Roommates can tick items" on public.shopping_items
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
 
create policy "Roommates can remove items" on public.shopping_items
  for delete to authenticated
  using (public.is_household_member(household_id));
 
-- 4. live updates, so the list changes on everyone's phone right away
alter publication supabase_realtime add table public.shopping_items;
 