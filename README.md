# Neon Exile prototype

Run locally: `npx serve .` in this folder, then open the address it shows.
To install on a phone, host these files on any HTTPS static host, open the address, then use
"Install app" (Android) or Share > Add to Home Screen (iPhone).

Controls: JUMP (twice to double jump), SLIDE, SMASH, POWER. Keys: up, down, right, Enter.
Break blocks with SMASH. Tap SLIDE on a green hatch to drop into a faster tunnel.

Player profiles are stored in Supabase. Run `supabase/schema.sql` once in the SQL Editor and
switch on Authentication > Sign In / Providers > Anonymous sign-ins. Never put a secret or
service_role key in this repository.

`game.js` holds the game and `cloud.js` the online saving. Change the cache name in `sw.js` after every update.
