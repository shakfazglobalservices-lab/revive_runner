-- Neon Exile: player profiles. Paste into Supabase > SQL Editor and press Run. Safe to run again.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  player_code text,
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
  stats jsonb not null default '{}' check (pg_column_size(stats) <= 5000),
  friends jsonb not null default '[]' check (pg_column_size(friends) <= 10000),
  layout jsonb not null default '{}' check (pg_column_size(layout) <= 5000),
  since bigint not null default 0,
  saved_at bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists artifacts jsonb not null default '{}' check (pg_column_size(artifacts) <= 5000);
alter table public.profiles add column if not exists equipped_artifacts text[] not null default '{}' check (cardinality(equipped_artifacts) <= 20);
alter table public.profiles add column if not exists stats jsonb not null default '{}' check (pg_column_size(stats) <= 5000);
alter table public.profiles add column if not exists friends jsonb not null default '[]' check (pg_column_size(friends) <= 10000);
alter table public.profiles add column if not exists layout jsonb not null default '{}' check (pg_column_size(layout) <= 5000);
alter table public.profiles add column if not exists since bigint not null default 0;
alter table public.profiles add column if not exists player_code text;
update public.profiles set player_code = upper(substr(replace(id::text, '-', ''), 1, 8)) where player_code is null;
create unique index if not exists profiles_player_code_key on public.profiles(player_code);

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

-- Public, read-only runner card lookup. Short IDs shown in the UI are UUID prefixes.
create or replace function public.player_card(code text)
returns table(id uuid, player_code text, name text, total int, saved_at bigint)
language sql security definer set search_path = public
as $$
  select p.id, p.player_code, p.name, p.total, p.saved_at
  from public.profiles p
  where lower(p.player_code) = lower(replace(trim(code), '-', ''))
     or lower(replace(p.id::text, '-', '')) like lower(replace(trim(code), '-', '')) || '%'
     or lower(p.id::text) = lower(trim(code))
  order by p.saved_at desc
  limit 1
$$;
revoke all on function public.player_card(text) from public;
grant execute on function public.player_card(text) to authenticated;

-- A short-lived, one-time bridge between two anonymous device sessions.
create table if not exists public.profile_transfer_codes (
  code text primary key check (code ~ '^[A-Z0-9]{10,16}$'),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  used_at timestamptz
);
alter table public.profile_transfer_codes enable row level security;
revoke all on public.profile_transfer_codes from anon, authenticated;

create or replace function public.create_profile_transfer_code()
returns table(code text)
language plpgsql security definer set search_path = public
as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.profile_transfer_codes(code, profile_id) values (c, auth.uid());
  return query select c;
end $$;

create or replace function public.claim_profile_transfer_code(transfer_code text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare source public.profiles%rowtype; owner uuid; source_id uuid;
begin
  owner := auth.uid();
  if owner is null then raise exception 'Not signed in'; end if;
  select profile_id into source_id from public.profile_transfer_codes
    where code = upper(trim(transfer_code)) and used_at is null and expires_at > now() for update;
  if source_id is null then raise exception 'No valid transfer code'; end if;
  if source_id = owner then raise exception 'This is already the active device'; end if;
  select * into source from public.profiles where id = source_id;
  insert into public.profiles(id, player_code, name, wallet, total, owned, suit, helmet, trail, artifacts, equipped_artifacts, best, stats, friends, layout, since, saved_at)
    values (owner, upper(substr(replace(owner::text, '-', ''), 1, 8)), source.name, source.wallet, source.total, source.owned, source.suit, source.helmet, source.trail, source.artifacts, source.equipped_artifacts, source.best, source.stats, source.friends, source.layout, source.since, source.saved_at)
    on conflict (id) do update set player_code=excluded.player_code, name=excluded.name, wallet=excluded.wallet, total=excluded.total, owned=excluded.owned, suit=excluded.suit, helmet=excluded.helmet, trail=excluded.trail, artifacts=excluded.artifacts, equipped_artifacts=excluded.equipped_artifacts, best=excluded.best, stats=excluded.stats, friends=excluded.friends, layout=excluded.layout, since=excluded.since, saved_at=excluded.saved_at;
  update public.profile_transfer_codes set used_at = now() where code = upper(trim(transfer_code));
  return true;
end $$;
revoke all on function public.create_profile_transfer_code() from public;
revoke all on function public.claim_profile_transfer_code(text) from public;
grant execute on function public.create_profile_transfer_code() to authenticated;
grant execute on function public.claim_profile_transfer_code(text) to authenticated;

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
  ('gemAmplifier', 'Gem Amplifier', '◆×', 3, '{12000,28000,60000}', 'Multiplies gems collected by ×2, ×5, then ×10.', 10),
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
