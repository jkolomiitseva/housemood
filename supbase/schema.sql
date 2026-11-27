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