-- Baseweight database setup. Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run more than once.

-- 1. One row per person: trial end date and whether they have paid.
create table if not exists public.accounts (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  paid          boolean not null default false,
  paid_at       timestamptz,
  created_at    timestamptz not null default now()
);

-- 2. One row per person holding their whole app data (gear, setups, trips).
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.accounts  enable row level security;
alter table public.user_data enable row level security;

-- 3. Does this person currently have access (paid, or still in the trial)?
create or replace function public.has_access(uid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.accounts a
    where a.user_id = uid and (a.paid or now() < a.trial_ends_at)
  );
$$;

-- 4. Rules. People can read only their own rows.
--    People can NOT change accounts (trial and paid flags are set by the server only).
--    People can save data only while they have access. They can always read it, so they can export it.
drop policy if exists "own account read" on public.accounts;
create policy "own account read" on public.accounts
  for select using (auth.uid() = user_id);

drop policy if exists "own data read" on public.user_data;
create policy "own data read" on public.user_data
  for select using (auth.uid() = user_id);

drop policy if exists "own data insert" on public.user_data;
create policy "own data insert" on public.user_data
  for insert with check (auth.uid() = user_id and public.has_access(auth.uid()));

drop policy if exists "own data update" on public.user_data;
create policy "own data update" on public.user_data
  for update using (auth.uid() = user_id and public.has_access(auth.uid()))
  with check (auth.uid() = user_id and public.has_access(auth.uid()));

-- 5. Keep updated_at honest (set by the server, not the phone).
create or replace function public.touch_user_data()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists user_data_touch on public.user_data;
create trigger user_data_touch before insert or update on public.user_data
  for each row execute function public.touch_user_data();

-- 6. Start the 14-day trial automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.accounts (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 7. Anyone who signed up before this script ran gets a trial starting now.
insert into public.accounts (user_id)
  select id from auth.users
  on conflict do nothing;

-- 8. Let signed-in people reach the tables (the security rules above still limit them to their own rows).
grant usage on schema public to anon, authenticated;
grant select on public.accounts to authenticated;
grant select, insert, update on public.user_data to authenticated;
grant execute on function public.has_access(uuid) to authenticated;

-- 9. Let people delete their own account and everything saved with it.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.user_data where user_id = auth.uid();
  delete from public.accounts where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
