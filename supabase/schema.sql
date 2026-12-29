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

revoke all on public.profiles from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
