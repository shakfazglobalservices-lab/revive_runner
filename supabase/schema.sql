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
  artifacts jsonb not null default '{}' check (pg_column_size(artifacts) <= 5000),
  equipped_artifacts text[] not null default '{}' check (cardinality(equipped_artifacts) <= 20),
  best jsonb not null default '{}' check (pg_column_size(best) <= 500),
  saved_at bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists artifacts jsonb not null default '{}' check (pg_column_size(artifacts) <= 5000);
alter table public.profiles add column if not exists equipped_artifacts text[] not null default '{}' check (cardinality(equipped_artifacts) <= 20);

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

-- Dynamic artifact catalog. Admins can change costs without redeploying the game.
create table if not exists public.artifact_catalog (
  id text primary key check (id ~ '^[a-z][a-zA-Z0-9]*$'),
  name text not null check (char_length(name) <= 40),
  icon text not null default '◆' check (char_length(icon) <= 4),
  max_level int not null default 3 check (max_level between 1 and 10),
  costs int[] not null check (cardinality(costs) = max_level and array_position(costs, null) is null),
  description text not null default '' check (char_length(description) <= 180),
  sort_order int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.artifact_catalog enable row level security;
drop policy if exists "read active artifact catalog" on public.artifact_catalog;
drop policy if exists "admin manage artifact catalog" on public.artifact_catalog;
create policy "read active artifact catalog" on public.artifact_catalog for select to authenticated
  using (active = true or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy "admin manage artifact catalog" on public.artifact_catalog for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
grant select on public.artifact_catalog to authenticated;

-- Initial values are inserted only when an artifact is new; later SQL runs preserve admin edits.
insert into public.artifact_catalog (id, name, icon, max_level, costs, description, sort_order) values
  ('gemAmplifier', 'Gem Amplifier', '◆×', 3, '{12000,28000,60000}', 'Multiplies gems collected by ×1.5, ×2, then ×3.', 10),
  ('jetpack', 'Jet Harness', '✦', 3, '{18000,36000,80000}', 'Activating the artifact launches an automatic jet boost.', 20),
  ('hovercar', 'Hovercar Pod', '▰', 3, '{24000,50000,100000}', 'Adds automatic cruising speed and collision protection.', 30),
  ('helipad', 'Helipad Beacon', '✈', 3, '{20000,45000,90000}', 'Summons a lift at race start and softens hard landings.', 40),
  ('portalCore', 'Portal Core', '◉', 3, '{30000,70000,140000}', 'Creates a portal to the next race milestone.', 50),
  ('glassKata', 'Glass-Kata Seal', '✧', 3, '{15000,32000,70000}', 'Extends smash reach and rewards glass breaks.', 60),
  ('chronoLens', 'Chrono Lens', '◌', 3, '{26000,56000,120000}', 'Makes Chrono Core slow motion last longer.', 70),
  ('slopeGrips', 'Slope Grips', '⌁', 3, '{10000,22000,50000}', 'Reduces the speed penalty on uphill pathways.', 80),
  ('magnet', 'Magnet Array', '🧲', 3, '{22000,48000,110000}', 'Pulls nearby gems for 10, 20, or 30 seconds.', 90)
on conflict (id) do nothing;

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
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'artifact_catalog') then
    alter publication supabase_realtime add table public.artifact_catalog;
  end if;
end $$;
