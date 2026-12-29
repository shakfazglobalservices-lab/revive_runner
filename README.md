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

`game.js` holds the game and `cloud.js` the online saving. Change the cache name in `sw.js` after every update.
