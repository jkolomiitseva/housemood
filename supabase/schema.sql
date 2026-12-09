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
 

-- =====================================================================
-- PART H: only the person who did it can undo it (added Nov 28)
-- Once a chore is finished or an item is bought, only that person can
-- untick it (or change it). Everyone else can still see it and clear it.
-- =====================================================================

-- 1. shopping: only the buyer can untick a bought item,
--    and you can only mark things as bought by yourself
drop policy "Roommates can tick items" on public.shopping_items;

create policy "Roommates can tick items" on public.shopping_items
  for update to authenticated
  using (
    public.is_household_member(household_id)
    and (bought_at is null or bought_by is null or bought_by = auth.uid())
  )
  with check (
    public.is_household_member(household_id)
    and (bought_at is null or bought_by = auth.uid())
  );

-- 2. chores: same idea, only the person who finished it can undo it
drop policy "Roommates can edit chores" on public.chores;

create policy "Roommates can edit chores" on public.chores
  for update to authenticated
  using (
    public.is_household_member(household_id)
    and (done_at is null or done_by is null or done_by = auth.uid())
  )
  with check (
    public.is_household_member(household_id)
    and (done_at is null or done_by = auth.uid())
    and (assigned_to is null or exists (
      select 1 from public.household_members m
      where m.household_id = chores.household_id and m.user_id = chores.assigned_to
    ))
  );

  -- =====================================================================
-- PART I: vibes (added Nov 28)
-- Each person sets a light "vibe" for the week (heads down, cozy, up for
-- plans, out & about) plus an optional short note. One vibe per person per
-- household; setting a new one replaces the old one. Roommates can see
-- each other's vibes, but you can only set your own.
-- =====================================================================
 
-- 1. the vibes table
create table public.vibes (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vibe text not null check (vibe in ('heads_down', 'cozy', 'up_for_plans', 'out')),
  note text not null default '' check (char_length(note) <= 80),
  updated_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
 
-- 2. security: roommates can see vibes, you can only set or remove your own
alter table public.vibes enable row level security;
 
create policy "Roommates can see vibes" on public.vibes
  for select to authenticated
  using (public.is_household_member(household_id));
 
create policy "You can set your vibe" on public.vibes
  for insert to authenticated
  with check (public.is_household_member(household_id) and user_id = auth.uid());
 
create policy "You can change your vibe" on public.vibes
  for update to authenticated
  using (user_id = auth.uid())
  with check (public.is_household_member(household_id) and user_id = auth.uid());
 
create policy "You can remove your vibe" on public.vibes
  for delete to authenticated
  using (user_id = auth.uid());
 
-- 3. live updates, so a new vibe shows up on everyone's Today right away
alter publication supabase_realtime add table public.vibes;
 

-- =====================================================================
-- PART J: your own vibe cards (added Nov 28)
-- Everyone gets their own set of vibe cards to pick from. It starts with
-- the 4 defaults, and you can edit, add or delete them. A vibe now saves
-- the emoji + label you picked, so it shows exactly what you chose.
-- =====================================================================

-- 1. vibes save the emoji + label directly (instead of one of 4 fixed keys)
alter table public.vibes
  add column emoji text not null default '🛋️' check (char_length(trim(emoji)) between 1 and 16),
  add column label text not null default 'Cozy at home' check (char_length(trim(label)) between 1 and 24);

update public.vibes set emoji = case vibe
    when 'heads_down' then '🎧' when 'cozy' then '🛋️'
    when 'up_for_plans' then '🙌' else '✈️' end,
  label = case vibe
    when 'heads_down' then 'Heads down' when 'cozy' then 'Cozy at home'
    when 'up_for_plans' then 'Up for plans' else 'Out & about' end;

alter table public.vibes drop column vibe;

-- 2. my vibe cards: only I can see or change mine
create table public.vibe_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  emoji text not null check (char_length(trim(emoji)) between 1 and 16),
  label text not null check (char_length(trim(label)) between 1 and 24),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index vibe_cards_user_idx on public.vibe_cards (user_id);

alter table public.vibe_cards enable row level security;

create policy "You can see your cards" on public.vibe_cards
  for select to authenticated using (user_id = auth.uid());
create policy "You can add cards" on public.vibe_cards
  for insert to authenticated with check (user_id = auth.uid());
create policy "You can edit your cards" on public.vibe_cards
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "You can delete your cards" on public.vibe_cards
  for delete to authenticated using (user_id = auth.uid());

-- =====================================================================
-- PART K: back to 4 shared vibes + "make your own" (added Nov 28)
-- Personal vibe cards made vibes hard for roommates to understand, so
-- everyone now shares the same 4 vibes, plus a one-off custom one.
-- The vibes table already saves the emoji + label, so only the cards go.
-- =====================================================================
drop table public.vibe_cards;

-- =====================================================================
-- PART L: shopping history, for "whose turn is it?" (added Nov 28)
-- Every time someone ticks an item as bought, we write it down in
-- "purchases" (what, who, when). Unticking takes it back out. Clearing
-- the list keeps the history, so the app can say "Meow's turn" next time.
-- Nobody can write to this table directly: only the trigger below does.
-- =====================================================================

-- 1. the history table
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  item_name text not null,                 -- lowercased, so "Milk" and "milk " match
  bought_by uuid references auth.users (id) on delete set null,
  bought_at timestamptz not null default now(),
  shopping_item_id uuid references public.shopping_items (id) on delete set null
);
create index purchases_household_idx on public.purchases (household_id, item_name);

-- 2. security: roommates can read the history, nobody can change it by hand
alter table public.purchases enable row level security;

create policy "Roommates can see purchases" on public.purchases
  for select to authenticated
  using (public.is_household_member(household_id));

-- 3. the trigger: ticked -> add to history, unticked -> remove it again
create function public.track_purchase()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if old.bought_at is null and new.bought_at is not null then
    insert into public.purchases (household_id, item_name, bought_by, bought_at, shopping_item_id)
    values (new.household_id, lower(trim(new.name)), new.bought_by, new.bought_at, new.id);
  elsif old.bought_at is not null and new.bought_at is null then
    delete from public.purchases where shopping_item_id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_shopping_item_bought
  after update of bought_at on public.shopping_items
  for each row execute function public.track_purchase();

-- =====================================================================
-- PART N: household chat (added Nov 29)
-- One group chat per household. Roommates can read and send messages,
-- and you can unsend (delete) your own. Nobody can edit a message, and
-- nobody outside the house can see anything.
-- =====================================================================

-- 1. the messages table
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_household_idx on public.messages (household_id, created_at desc);

-- 2. security
alter table public.messages enable row level security;

create policy "Roommates can read messages" on public.messages
  for select to authenticated
  using (public.is_household_member(household_id));

create policy "Roommates can send messages" on public.messages
  for insert to authenticated
  with check (public.is_household_member(household_id) and user_id = auth.uid());

create policy "You can unsend your messages" on public.messages
  for delete to authenticated
  using (user_id = auth.uid());

-- 3. live updates, so new messages pop up right away
alter publication supabase_realtime add table public.messages;


-- =====================================================================
-- PART O: chat replies, edits, reports and blocks (added Nov 29)
-- - Reply to a message (we remember which one).
-- - Edit your own messages; the database stamps "edited" itself, so it
--   can't be faked, and only the text can change.
-- - Report a message (saved for the app owner to review in Supabase).
-- - Block someone: their messages are hidden for you.
-- =====================================================================

-- 1. replies + edits
alter table public.messages
  add column reply_to uuid references public.messages (id) on delete set null,
  add column edited_at timestamptz;

-- only the text can be changed, and only on your own messages
revoke update on public.messages from authenticated;
grant update (body) on public.messages to authenticated;

create policy "You can edit your messages" on public.messages
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_household_member(household_id));

-- stamp edited_at whenever the text changes
create function public.stamp_message_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

create trigger on_message_edit
  before update on public.messages
  for each row execute function public.stamp_message_edit();

-- 2. reports: anyone in the house can report a message; nobody can read
--    reports in the app (you review them in the Supabase dashboard)
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  reported_user uuid references auth.users (id) on delete set null,
  message_body text not null default '',   -- a copy, in case it gets unsent
  reason text not null check (reason in ('spam', 'harassment', 'other')),
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;

create policy "Roommates can report messages" on public.reports
  for insert to authenticated
  with check (
    reporter = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_household_member(m.household_id)
    )
  );

-- 3. blocks: only you can see or change your own block list
create table public.blocks (
  blocker uuid not null default auth.uid() references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.blocks enable row level security;

create policy "You can see your blocks" on public.blocks
  for select to authenticated using (blocker = auth.uid());
create policy "You can block" on public.blocks
  for insert to authenticated with check (blocker = auth.uid());
create policy "You can unblock" on public.blocks
  for delete to authenticated using (blocker = auth.uid());


-- =====================================================================
-- PART P: chat reactions + "Seen" (added Nov 29)
-- - Reactions: one emoji per person per message (like Instagram);
--   reacting again with another emoji swaps it.
-- - chat_reads: when each person last looked at the chat, so we can show
--   "Seen by Meow" under your latest message.
-- =====================================================================

-- 1. reactions
create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- "is this message in one of my households?" (used by the rules below)
create function public.can_see_message(mid uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.messages m
    where m.id = mid and public.is_household_member(m.household_id)
  );
$$;

alter table public.message_reactions enable row level security;

create policy "Roommates can see reactions" on public.message_reactions
  for select to authenticated using (public.can_see_message(message_id));
create policy "You can react" on public.message_reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_see_message(message_id));
create policy "You can change your reaction" on public.message_reactions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.can_see_message(message_id));
create policy "You can remove your reaction" on public.message_reactions
  for delete to authenticated using (user_id = auth.uid());

-- 2. "seen": when did each person last open the chat?
create table public.chat_reads (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
alter table public.chat_reads enable row level security;

create policy "Roommates can see who read" on public.chat_reads
  for select to authenticated using (public.is_household_member(household_id));
create policy "You can mark read" on public.chat_reads
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_household_member(household_id));
create policy "You can update your read" on public.chat_reads
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_household_member(household_id));

-- 3. live updates for both
alter publication supabase_realtime add table public.message_reactions;
alter publication supabase_realtime add table public.chat_reads;


-- =====================================================================
-- PART Q: pinned message (added Nov 29)
-- - One pinned message per house, shown as a bar at the top of the chat.
-- - Anyone in the house can pin or unpin. A pin lasts 24 hours, 7 days
--   or 30 days (expires_at), like WhatsApp.
-- - Pinning a new message replaces the old pin. Unsending the message
--   removes its pin too.
-- =====================================================================

-- 1. the pin (household_id is the key, so there's only ever one per house)
create table public.chat_pins (
  household_id uuid primary key references public.households (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  pinned_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  pinned_at timestamptz not null default now(),
  expires_at timestamptz not null
    check (expires_at > pinned_at and expires_at <= pinned_at + interval '31 days')
);

-- "is this message in that house?" so nobody can pin a message from somewhere else
create function public.message_in_household(mid uuid, hid uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (select 1 from public.messages m where m.id = mid and m.household_id = hid);
$$;

-- 2. rules: roommates only
alter table public.chat_pins enable row level security;

create policy "Roommates can see the pin" on public.chat_pins
  for select to authenticated using (public.is_household_member(household_id));
create policy "Roommates can pin" on public.chat_pins
  for insert to authenticated
  with check (
    pinned_by = auth.uid()
    and public.is_household_member(household_id)
    and public.message_in_household(message_id, household_id)
  );
create policy "Roommates can change the pin" on public.chat_pins
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (
    pinned_by = auth.uid()
    and public.is_household_member(household_id)
    and public.message_in_household(message_id, household_id)
  );
create policy "Roommates can unpin" on public.chat_pins
  for delete to authenticated using (public.is_household_member(household_id));

-- 3. live updates
alter publication supabase_realtime add table public.chat_pins;

-- =====================================================================
-- PART R: "Meow is typing…" stays inside the house (added Nov 29)
-- Typing signals go through a private live channel named
-- "typing:<household id>". These rules make sure only people in that
-- house can listen to it or send on it.
-- =====================================================================

-- 1. is this a typing channel for a house I'm in?
create function public.can_use_typing_channel(topic text)
returns boolean
language plpgsql
security definer set search_path = ''
stable
as $$
declare
  hid uuid;
begin
  if topic not like 'typing:%' then
    return false;
  end if;
  begin
    hid := substring(topic from 8)::uuid;
  exception when others then
    return false; -- not a real house id
  end;
  return public.is_household_member(hid);
end;
$$;

-- 2. listen + send rules
create policy "Roommates can see typing" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast'
    and public.can_use_typing_channel(realtime.topic()));

create policy "Roommates can send typing" on realtime.messages
  for insert to authenticated
  with check (realtime.messages.extension = 'broadcast'
    and public.can_use_typing_channel(realtime.topic()));


-- =====================================================================
-- PART S: photos in the chat (added Nov 29)
-- - Photos live in a PRIVATE storage bucket "chat-photos", in a folder
--   per house: chat-photos/<household id>/<random id>.jpg
-- - Only people in that house can see or add photos in its folder.
--   Only the person who sent a photo can delete it (when they unsend).
-- - A message can now be a photo with or without text.
-- =====================================================================

-- 1. messages: where the photo is + its size (so the bubble has the right
--    shape before the photo loads)
alter table public.messages
  add column image_path text,
  add column image_width int check (image_width > 0),
  add column image_height int check (image_height > 0);

-- text is optional now if there's a photo
alter table public.messages drop constraint messages_body_check;
alter table public.messages add constraint messages_body_check
  check (char_length(body) <= 1000 and (char_length(trim(body)) >= 1 or image_path is not null));

-- a message's photo has to be in that house's own folder
alter table public.messages add constraint messages_image_in_house
  check (image_path is null or image_path like household_id::text || '/%');

-- 2. the private bucket (10 MB max, JPEG only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-photos', 'chat-photos', false, 10485760, array['image/jpeg']);

-- "is this file in the folder of a house I'm in?"
create function public.can_use_house_folder(path text)
returns boolean
language plpgsql
security definer set search_path = ''
stable
as $$
declare
  hid uuid;
begin
  begin
    hid := split_part(path, '/', 1)::uuid;
  exception when others then
    return false; -- not a real house folder
  end;
  return public.is_household_member(hid);
end;
$$;

-- 3. rules for the photo files
create policy "Roommates can see house photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-photos' and public.can_use_house_folder(name));

create policy "Roommates can add house photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-photos' and public.can_use_house_folder(name));

create policy "You can delete your own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'chat-photos' and owner_id = auth.uid()::text);


-- =====================================================================
-- PART T: videos, voice messages and video notes in the chat (added Nov 29)
-- - A message can now carry one media file: a video, a voice message or a
--   round video note. It lives in the same private bucket as photos, in
--   the house's folder, with the same rules (only roommates can see it).
-- - For videos and video notes, image_path holds a little preview picture
--   (the first frame), so the bubble shows something right away.
-- - Voice messages keep their length and a small waveform (up to 64 bars,
--   each 0-100) so the bubble can draw it without downloading the audio.
-- =====================================================================

-- 1. messages: the media file, what kind it is, how long, and the waveform
alter table public.messages
  add column media_path text,
  add column media_kind text check (media_kind in ('video', 'voice', 'video_note')),
  add column duration_ms int check (duration_ms between 0 and 600000),
  add column waveform smallint[] check (
    waveform is null
    or (array_length(waveform, 1) <= 64 and 0 <= all (waveform) and 100 >= all (waveform))
  );

-- a file always says what kind it is (and a kind always has a file)
alter table public.messages add constraint messages_media_kind_matches
  check ((media_path is null) = (media_kind is null));

-- the file has to be in that house's own folder
alter table public.messages add constraint messages_media_in_house
  check (media_path is null or media_path like household_id::text || '/%');

-- text is optional if there's a photo OR a media file
alter table public.messages drop constraint messages_body_check;
alter table public.messages add constraint messages_body_check
  check (
    char_length(body) <= 1000
    and (char_length(trim(body)) >= 1 or image_path is not null or media_path is not null)
  );

-- 2. the bucket now also takes videos (iPhone .mov / .mp4) and voice (.m4a),
--    up to 50 MB each
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg', 'video/mp4', 'video/quicktime', 'audio/mp4', 'audio/m4a', 'audio/x-m4a']
where id = 'chat-photos';

-- ============================================================
-- HOUSEMOOD DATABASE, PART U: keep names sensible
-- ============================================================
-- Settings now lets you change your name. The app limits it to
-- 40 + 40 letters, but someone could skip the app and talk to the
-- database directly, so the database checks too: no name longer
-- than 81 characters (first + space + last).

alter table public.profiles
  add constraint display_name_length check (char_length(display_name) <= 81);


-- ============================================================
-- HOUSEMOOD DATABASE, PART V: your stats + a cleaner "leave"
-- ============================================================
-- 1. my_house_stats(): your points, chores done and things bought in
--    your current house, for the last 7 days AND since you joined.
--    The app only keeps 7 days of finished chores on screen, so the
--    database counts the full history for us. If you leave and come
--    back, "since you joined" starts fresh.
-- 2. leave_household() again, now tidier: your unfinished chores go back
--    to "anyone", and your vibe is removed from the house you left.
--    Chores you finished and things you bought stay in the house's history.

-- 1. stats
create function public.my_house_stats()
returns json
language plpgsql
security definer set search_path = ''
stable
as $$
declare
  me public.household_members;
  week_ago timestamptz := now() - interval '7 days';
begin
  select * into me from public.household_members where user_id = auth.uid() limit 1;
  if me.household_id is null then
    return null; -- not in a house
  end if;

  return json_build_object(
    'week_points', (select coalesce(sum(points), 0) from public.chores
                    where household_id = me.household_id and done_by = auth.uid() and done_at > week_ago),
    'week_chores', (select count(*) from public.chores
                    where household_id = me.household_id and done_by = auth.uid() and done_at > week_ago),
    'week_bought', (select count(*) from public.purchases
                    where household_id = me.household_id and bought_by = auth.uid() and bought_at > week_ago),
    'all_points',  (select coalesce(sum(points), 0) from public.chores
                    where household_id = me.household_id and done_by = auth.uid() and done_at >= me.joined_at),
    'all_chores',  (select count(*) from public.chores
                    where household_id = me.household_id and done_by = auth.uid() and done_at >= me.joined_at),
    'all_bought',  (select count(*) from public.purchases
                    where household_id = me.household_id and bought_by = auth.uid() and bought_at >= me.joined_at),
    'joined_at', me.joined_at
  );
end;
$$;

-- 2. leave, tidier
create or replace function public.leave_household()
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

  -- your unfinished chores go back to "anyone", and your vibe goes away
  update public.chores set assigned_to = null
  where household_id = me.household_id and assigned_to = auth.uid() and done_at is null;
  delete from public.vibes where household_id = me.household_id and user_id = auth.uid();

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

-- ============================================================
-- HOUSEMOOD DATABASE, PART W: "Your home" settings, part 1
-- ============================================================
-- 1. Chat "event" lines, like "Meow renamed the house to The Den".
--    Only the database writes them, so nobody can fake one.
-- 2. Rename the house: ANY roommate can, and the chat gets an event line.
-- 3. "Take turns buying" switch for the whole house (on by default).
-- 4. Roles: owner, admin, member. Owner and admins can reset the invite
--    code (and, in part 2, remove people).
-- 5. Reset the invite code: the old code stops working right away.

-- 1. event lines in the chat
alter table public.messages
  add column event text check (event in ('renamed'));

-- normal sends can't be events (only the functions below make them)
alter policy "Roommates can send messages" on public.messages
  with check (public.is_household_member(household_id) and user_id = auth.uid() and event is null);

-- 2. rename
create function public.rename_household(new_name text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  hid uuid;
  clean text := trim(new_name);
begin
  select household_id into hid from public.household_members where user_id = auth.uid() limit 1;
  if hid is null then
    raise exception 'You are not in a house';
  end if;
  if char_length(clean) not between 1 and 40 then
    raise exception 'House names are 1 to 40 characters';
  end if;

  update public.households set name = clean where id = hid;
  -- the chat line: body = the new name, event = what happened
  insert into public.messages (household_id, user_id, body, event)
  values (hid, auth.uid(), clean, 'renamed');
end;
$$;

-- 3. take turns buying (any roommate can flip it)
alter table public.households
  add column take_turns boolean not null default true;

create function public.set_take_turns(turn_on boolean)
returns void
language sql
security definer set search_path = ''
as $$
  update public.households set take_turns = turn_on
  where id = (select household_id from public.household_members where user_id = auth.uid() limit 1);
$$;

-- 4. roles: add "admin"
alter table public.household_members drop constraint household_members_role_check;
alter table public.household_members
  add constraint household_members_role_check check (role in ('owner', 'admin', 'member'));

-- helper: is the signed-in person the owner or an admin of this house?
create function public.is_house_admin(hid uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid() and role in ('owner', 'admin')
  );
$$;

-- 5. reset the invite code (owner and admins only)
create function public.reset_invite_code()
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  hid uuid;
  code text;
begin
  select household_id into hid from public.household_members where user_id = auth.uid() limit 1;
  if hid is null or not public.is_house_admin(hid) then
    raise exception 'Only the owner or an admin can reset the code';
  end if;

  loop
    begin
      update public.households
      set invite_code = public.new_invite_code(),
          invite_expires_at = now() + interval '7 days'
      where id = hid
      returning invite_code into code;
      return code;
    exception when unique_violation then
      -- that code exists already, pick another
    end;
  end loop;
end;
$$;


-- ============================================================
-- HOUSEMOOD DATABASE, PART X: one row per thing on the shopping list
-- ============================================================
-- Bug: buy milk, add milk again, buy it again = two "milk" rows in
-- "Recently bought". Now each thing shows up ONCE:
-- adding something that's in "Recently bought" moves it back to the list
-- (the old bought row goes away, but the purchase history that "whose turn"
-- uses is kept, because it lives in the purchases table).

-- 1. tidy up: keep only the newest bought row of each thing
delete from public.shopping_items a
using public.shopping_items b
where a.bought_at is not null and b.bought_at is not null
  and a.household_id = b.household_id
  and lower(trim(a.name)) = lower(trim(b.name))
  and (a.bought_at, a.id) < (b.bought_at, b.id);

-- 2. adding a thing clears its old "bought" row first
create function public.replace_bought_item()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  delete from public.shopping_items
  where household_id = new.household_id
    and lower(trim(name)) = lower(trim(new.name))
    and bought_at is not null;
  return new;
end;
$$;

create trigger before_shopping_item_added
  before insert on public.shopping_items
  for each row execute function public.replace_bought_item();


-- ============================================================
-- HOUSEMOOD DATABASE, PART Y: "Your home" settings, part 2
-- ============================================================
-- 1. set_member_role(): the OWNER can make someone an admin, or a member again.
-- 2. remove_member(): the owner can remove anyone; an admin can remove
--    members (not the owner, not other admins). Like leaving: their
--    unfinished chores go back to "anyone" and their vibe goes away.
--    The chat gets a line: "Julia removed Meow", so it's never secret.

-- chat lines can now also be "removed"
alter table public.messages drop constraint messages_event_check;
alter table public.messages
  add constraint messages_event_check check (event in ('renamed', 'removed'));

-- 1. roles (owner only)
create function public.set_member_role(target uuid, new_role text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  hid uuid;
begin
  if new_role not in ('admin', 'member') then
    raise exception 'Role must be admin or member';
  end if;
  select household_id into hid from public.household_members
  where user_id = auth.uid() and role = 'owner' limit 1;
  if hid is null then
    raise exception 'Only the owner can change roles';
  end if;

  update public.household_members set role = new_role
  where household_id = hid and user_id = target and role <> 'owner';
end;
$$;

-- 2. remove someone
create function public.remove_member(target uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  me public.household_members;
  them public.household_members;
  their_name text;
begin
  select * into me from public.household_members where user_id = auth.uid() limit 1;
  select * into them from public.household_members
  where household_id = me.household_id and user_id = target;

  if them.user_id is null or target = auth.uid() then
    raise exception 'That person is not in your house';
  end if;
  -- owner: anyone. admin: only members.
  if not (me.role = 'owner' or (me.role = 'admin' and them.role = 'member')) then
    raise exception 'You can''t remove this person';
  end if;

  -- tidy up like leaving does
  update public.chores set assigned_to = null
  where household_id = me.household_id and assigned_to = target and done_at is null;
  delete from public.vibes where household_id = me.household_id and user_id = target;
  delete from public.household_members where household_id = me.household_id and user_id = target;

  -- the chat line (body = their name, read now while we still know it)
  select coalesce(nullif(trim(display_name), ''), 'a roommate') into their_name
  from public.profiles where id = target;
  insert into public.messages (household_id, user_id, body, event)
  values (me.household_id, auth.uid(), their_name, 'removed');
end;
$$;

-- ============================================================
-- HOUSEMOOD DATABASE, PART Z: delete the house (owner only)
-- ============================================================
-- Deletes the house and EVERYTHING in it for everyone: members, chores,
-- shopping, chat, vibes (they all "cascade" from households).
-- Only the owner can do it. Admins can't, because it can't be undone.

create function public.delete_household()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  hid uuid;
begin
  select household_id into hid from public.household_members
  where user_id = auth.uid() and role = 'owner' limit 1;
  if hid is null then
    raise exception 'Only the owner can delete the house';
  end if;
  delete from public.households where id = hid;
end;
$$;


-- ============================================================
-- HOUSEMOOD DATABASE, PART Z3: no doubles on the chore list
-- ============================================================
-- Like shopping: the same chore can't be on the to-do list twice
-- ("Vacuum" and " vacuum" count as the same). Once it's done, adding it
-- again is fine; that's how its history builds up.

-- 1. tidy up: if a chore is open twice already, the newer ones get a
--    number ("Vacuum (2)") instead of being deleted
with dupes as (
  select id, row_number() over (
    partition by household_id, lower(trim(title)) order by created_at, id
  ) as n
  from public.chores
  where done_at is null
)
update public.chores c
set title = left(trim(c.title), 74) || ' (' || d.n || ')'
from dupes d
where c.id = d.id and d.n > 1;

-- 2. from now on the database refuses a second open one
create unique index chores_no_doubles
  on public.chores (household_id, lower(trim(title)))
  where done_at is null;


-- ============================================================
-- HOUSEMOOD DATABASE, PART Z4: repeating chores
-- ============================================================
-- A chore can repeat every 1, 2, 7 or 14 days. When someone marks it
-- done, the next one goes on the list by itself, due N days later.
-- Undoing the "done" takes that next one away again.

-- 1. new columns
alter table public.chores
  add column repeat_days int check (repeat_days in (1, 2, 7, 14)),  -- empty = doesn't repeat
  add column done_on date,                                          -- the day it was done, on the phone's calendar
  add column repeat_of uuid references public.chores (id) on delete set null;  -- the chore this copy came from

-- 2. marked done -> put the next one on the list
create or replace function public.chores_make_next()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  done_day date := coalesce(new.done_on, (new.done_at at time zone 'utc')::date);
begin
  if new.repeat_days is null or old.done_at is not null or new.done_at is null then
    return new;
  end if;

  insert into public.chores
    (household_id, title, description, assigned_to, urgency, due_date, points,
     repeat_days, repeat_of, created_by)
  values (
    new.household_id, new.title, new.description,
    -- keep the same person, unless they've left the house
    case when exists (
      select 1 from public.household_members m
      where m.household_id = new.household_id and m.user_id = new.assigned_to
    ) then new.assigned_to end,
    new.urgency,
    -- done early: count from the day it was due; done late: count from today
    greatest(coalesce(new.due_date, done_day), done_day) + new.repeat_days,
    new.points, new.repeat_days, new.id, new.created_by
  )
  on conflict do nothing;  -- already back on the list (someone added it by hand)
  return new;
end;
$$;

create trigger chores_make_next
  after update of done_at on public.chores
  for each row execute function public.chores_make_next();

-- 3. undo "done" -> remove the next one it made (if nobody touched it yet)
create or replace function public.chores_undo_next()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if old.done_at is not null and new.done_at is null then
    delete from public.chores where repeat_of = old.id and done_at is null;
    new.done_on := null;
  end if;
  return new;
end;
$$;

create trigger chores_undo_next
  before update of done_at on public.chores
  for each row execute function public.chores_undo_next();

-- ============================================================
-- HOUSEMOOD DATABASE, PART Z5: chores, round 2
-- ============================================================
-- 1. repeat any way you like: every N days, weeks or months
-- 2. take turns: a repeating chore goes to the next roommate each time
-- 3. away mode: "I'm away until Sunday" (skipped for turns + suggestions)
-- 4. a friendly nudge for an overdue chore (once a day per chore)
-- 5. a short note on shopping items ("2x", "oat")

-- 1. every N days / weeks / months
alter table public.chores rename column repeat_days to repeat_every;
alter table public.chores drop constraint if exists chores_repeat_days_check;
alter table public.chores
  add column repeat_unit text not null default 'day' check (repeat_unit in ('day', 'week', 'month')),
  add column take_turns boolean not null default false,
  add column nudged_at timestamptz,
  add constraint chores_repeat_every_check check (repeat_every between 1 and 99);

-- old weekly ones become "every 1 week", old 2-weekly "every 2 weeks"
update public.chores set repeat_every = repeat_every / 7, repeat_unit = 'week'
where repeat_every in (7, 14);

-- 3. away mode lives on your membership (empty = home)
alter table public.household_members add column away_until date;

-- the roommates list now says who's away, and when they joined (turn order)
drop function if exists public.household_roommates();
create function public.household_roommates()
returns table (user_id uuid, display_name text, away_until date, joined_at timestamptz)
language sql
security definer set search_path = ''
stable
as $$
  select m.user_id, p.display_name, m.away_until, m.joined_at
  from public.household_members m
  join public.profiles p on p.id = m.user_id
  where m.household_id in (
    select household_id from public.household_members where user_id = auth.uid()
  )
  order by p.display_name;
$$;

-- go away (a date) or come back (null). Releasing hands my open chores
-- that are due while I'm gone to "anyone", so nothing waits on me.
create or replace function public.set_away(until date, release boolean default true)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
  if hid is null then raise exception 'not in a house'; end if;
  if until is not null and (until < current_date or until > current_date + 90) then
    raise exception 'pick a date in the next 3 months';
  end if;

  update household_members set away_until = until
  where household_id = hid and user_id = auth.uid();

  if until is not null and release then
    update chores set assigned_to = null
    where household_id = hid and assigned_to = auth.uid() and done_at is null
      and (due_date is null or due_date <= until);
  end if;
end;
$$;

-- is this person home on that day?
create or replace function public.is_home(hid uuid, uid uuid, on_day date)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from household_members
    where household_id = hid and user_id = uid
      and (away_until is null or away_until < on_day)
  );
$$;

-- 2. marked done -> the next one, N days/weeks/months later,
--    for the same person, or (taking turns) the next roommate who's home
create or replace function public.chores_make_next()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  done_day date := coalesce(new.done_on, (new.done_at at time zone 'utc')::date);
  next_due date;
  next_person uuid;
  last_person uuid := coalesce(new.done_by, new.assigned_to);
begin
  if new.repeat_every is null or old.done_at is not null or new.done_at is null then
    return new;
  end if;

  -- done early: count from the day it was due; done late: count from today
  next_due := (greatest(coalesce(new.due_date, done_day), done_day)
    + make_interval(
        days   => case when new.repeat_unit = 'day'   then new.repeat_every else 0 end,
        weeks  => case when new.repeat_unit = 'week'  then new.repeat_every else 0 end,
        months => case when new.repeat_unit = 'month' then new.repeat_every else 0 end
      ))::date;

  if new.take_turns then
    -- everyone home on the next due day, in the order they joined;
    -- the one after whoever did it this time (wraps around to the start)
    select m.user_id into next_person
    from household_members m
    where m.household_id = new.household_id
      and (m.away_until is null or m.away_until < next_due)
    order by
      (m.joined_at <= coalesce((select joined_at from household_members
         where household_id = new.household_id and user_id = last_person), now())) ,
      m.joined_at
    limit 1;
  elsif new.assigned_to is not null
    and public.is_home(new.household_id, new.assigned_to, next_due) then
    next_person := new.assigned_to;
  end if;

  insert into public.chores
    (household_id, title, description, assigned_to, urgency, due_date, points,
     repeat_every, repeat_unit, take_turns, repeat_of, created_by)
  values (
    new.household_id, new.title, new.description, next_person, new.urgency, next_due,
    new.points, new.repeat_every, new.repeat_unit, new.take_turns, new.id, new.created_by
  )
  on conflict do nothing;  -- already back on the list (someone added it by hand)
  return new;
end;
$$;

-- 4. nudge: posts a kind line in the chat from you, once a day per chore
create or replace function public.nudge_chore(chore uuid, line text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c chores%rowtype;
begin
  select * into c from chores where id = chore;
  if c.id is null or not is_household_member(c.household_id) then
    raise exception 'not found';
  end if;
  if c.done_at is not null then raise exception 'already done'; end if;
  if c.assigned_to is null or c.assigned_to = auth.uid() then
    raise exception 'nobody to nudge';
  end if;
  if c.nudged_at > now() - interval '1 day' then
    raise exception 'nudged already today';
  end if;
  if char_length(trim(line)) not between 1 and 200 then raise exception 'too long'; end if;

  update chores set nudged_at = now() where id = chore;
  -- an ordinary chat message from you, so they can reply to it
  insert into messages (household_id, user_id, body)
  values (c.household_id, auth.uid(), trim(line));
end;
$$;

-- 5. a short note on a shopping item
alter table public.shopping_items
  add column note text not null default '' check (char_length(note) <= 40);
