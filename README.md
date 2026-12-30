# Revived Runner

Run locally: `npx serve .` in this folder, then open the address it shows.
To install on a phone, host these files on any HTTPS static host, open the address, then use
"Install app" (Android) or Share > Add to Home Screen (iPhone).

Controls: JUMP (twice to double jump), SLIDE, SMASH, POWER. Keys: up, down, right, Enter.
Break blocks with SMASH. Tap SLIDE on a green hatch to drop into a faster tunnel.

Player profiles are stored in Supabase. Run `supabase/schema.sql` once in the SQL Editor and
switch on Authentication > Sign In / Providers > Anonymous sign-ins. The schema also enables
Realtime for profiles and adds approved `revived_records` for the Revived Players mode.

Admin profile editing must be performed from the Supabase dashboard or a trusted admin tool.
Give the admin account an `app_metadata.role` value of `admin`; the database policies in
`supabase/schema.sql` then permit profile and revived-record management. Never put a database
connection string or `service_role` key in this repository or in the browser client.

Races are generated on a 1600-unit master course and each start selects a 720, 960, 1200, or
1500-unit finish. The selected finish is reflected in the progress bar, bot pacing, replay, and
finish logic.

The Runner Lab now includes 19 gem ranks, a 3D rank badge, 30 additional cosmetic unlocks, and
an Artifact Forge. Run the updated `supabase/schema.sql` migration before using cloud profiles
with artifacts; it adds `artifacts`, `equipped_artifacts`, and the dynamic `artifact_catalog` table.

Artifact prices are loaded from `artifact_catalog` at startup and refreshed through Realtime.
An admin can edit the `costs` integer array in Supabase, for example `{15000,35000,90000}`;
the store will use the new prices without a Vercel redeploy. The array length must match
`max_level`.

Artifact controllers appear in a centered dock above the race controls. Each equipped artifact
can be activated once per race. The Magnet Array pulls gems for 10, 20, or 30 seconds depending
on its level. The Artifact Forge also supports selling for gems plus rank credit, and swapping
for an unowned lower-cost artifact.

Play live: one player creates a room and shares the 4-letter code or invite link; 2 to 4 players race on the host's difficulty and distance. It uses Supabase Realtime broadcast and presence, so it needs no tables. `live.js` holds it.

`artifacts.js` holds what each artifact does in a race and how it looks. Best times and the "My best" ghost are kept separately for each race distance.

`game.js` holds the game and `cloud.js` the online saving. Change the cache name in `sw.js` after every update.
