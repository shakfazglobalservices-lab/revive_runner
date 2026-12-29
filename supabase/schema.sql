-- Neon Exile: player profiles. Paste into Supabase > SQL Editor and press Run. Safe to run again.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 14),
  wallet int not null default 0 check (wallet >= 0),
  total int not null default 0 check (total >= 0),
  owned text[] not null default '{}' check (cardinality(owned) <= 100),
  suit text not null default 'Cyan' check (char_length(suit) <= 20),
  helmet text not null default 'Visor' check (char_length(helmet) <= 20),
  trail text not null default 'None' check (char_length(trail) <= 20),
  best jsonb not null default '{}' check (pg_column_size(best) <= 500),
  saved_at bigint not null default 0,
  created_at timestamptz not null default now()
);

-- Each player can only see and change their own row
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
drop policy if exists "create own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "create own profile" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "update own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Admins are authenticated users whose JWT app_metadata contains {"role":"admin"}.
-- Set this claim from a trusted Supabase Edge Function or the Supabase dashboard;
-- never put a service_role key in the game client.
drop policy if exists "admin read profiles" on public.profiles;
drop policy if exists "admin update profiles" on public.profiles;
create policy "admin read profiles" on public.profiles for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "admin update profiles" on public.profiles for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

revoke all on public.profiles from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;

-- Approved records are the safe public source for the Revived Players mode.
create table if not exists public.revived_records (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 14),
  difficulty text not null check (difficulty in ('easy','normal','hard','veryhard','superhard','impossible')),
  race_length int not null check (race_length between 720 and 1600),
  time numeric(10,3) not null check (time > 0),
  race_seed bigint not null default 0,
  replay jsonb not null default '[]' check (pg_column_size(replay) <= 200000),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.revived_records enable row level security;
drop policy if exists "read approved revived records" on public.revived_records;
drop policy if exists "admin manage revived records" on public.revived_records;
create policy "read approved revived records" on public.revived_records for select to authenticated
  using (approved = true);
create policy "admin manage revived records" on public.revived_records for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
grant select on public.revived_records to authenticated;

-- Add the tables to Realtime only when they are not already present.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
    alter publication supabase_realtime add table public.profiles;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'revived_records') then
    alter publication supabase_realtime add table public.revived_records;
  end if;
end $$;
