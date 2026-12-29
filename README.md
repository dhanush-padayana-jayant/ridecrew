# RideCrew 🏍️

A live app for riding groups. Create a ride, share the code, and everyone sees each other on a map in real time, with names under their dots.

**Features**
- **Live location** of every rider, with the name shown below the marker
- **Destination** search (or pick on the map); each rider sees their straight-line distance to go
- **Route and navigation**: a route line with time and distance, then **Start** for follow mode with next-turn banner, off-route re-routing and optional voice directions. Everyone's live position stays on the map; tap ⤢ to zoom out to the whole group, ◎ to snap back to you
- **Now playing**: riders post what they are listening to (typed by hand, see limits)
- **Photos and videos** shared into the ride's gallery
- **Group voice call**: tap join and everyone in the call hears each other (WebRTC)
- **Ride cards**: tap 🏁 to finish the ride and every rider gets a shareable 1080x1920 image of their own ride (route, distance, time, top and average speed), plus one for the whole group with a leaderboard. Download or share them
- **Ride history**: when a ride is finished, it is saved for every logged-in rider who rode at least 15 km. **My rides** on the home screen lists each one (name, date, who rode, distance); tap one to reopen its group and per-rider route cards. Photos and videos are not part of history, they are deleted after 24 hours. Guests (not logged in) have no history. With Supabase it is kept permanently; on the free Render disk it is lost on restart
- **Profile and character** (logged-in riders): 👤 Profile shows rides finished, best ride (longest distance) and fastest top speed, plus a rider you can customise: bike, paint, helmet, jacket and number plate (with your own plate text). Each slot starts with 5 items; every qualifying ride unlocks one more (113 to earn). There are 64 bikes from 16 makers (the whole Royal Enfield range, KTM, Yamaha, Honda, Ducati, BMW, Harley-Davidson, Triumph and more; the names are labels, the bikes are drawn as generic body styles), plus 24 paints, 18 helmets, 18 jackets and 14 plates. You also get a **profile picture**: a rider in gear (helmet style and colour, jacket, skin tone, background and a badge), edited at the top of your profile and shown on your front page, the top bar, your friends' lists and your friend page. Tap a friend's **Profile** button to see their page: rider, rides, friends, best and fastest, and recent rides (friends only) Stats come from GPS fixes and only count rides finished with 🏁 while logged in **and ridden for at least 15 km** (joining or a short spin does not count; change it with `MIN_RIDE_KM`). A rider who stood still gets no top speed
- **Accounts and friends** (optional): sign up with a username, add friends, and invite them to a ride with one tap
- **Download** any shared photo or video; uploads are **deleted automatically 24 hours** after they were shared
- Installable on a phone home screen (PWA); no accounts, no app store

## How it works

A zero-dependency Node.js server (`server.js`) holds rides in memory and talks to the browsers over a hand-written WebSocket (RFC 6455) implementation. The front end (`public/`) is plain JavaScript with [Leaflet](https://leafletjs.com) and OpenStreetMap tiles. Voice is a peer-to-peer audio mesh; the WebSocket only relays the signalling.

- Rides are a 6-character code; anyone with the code can join (max 12 riders)
- Position is shared only while "Share my live location" is on and you are in the ride; leaving stops it
- Rides idle for 12 hours are deleted along with their uploads

## Accounts, friends and cloud photos (Supabase, free)

Without setup, accounts and uploads are kept on the server's own disk. A free Render service erases its disk on every restart or redeploy, so accounts, friends and photos would vanish. To keep them, connect a free [Supabase](https://supabase.com) project:

1. Create a Supabase project. In **SQL Editor**, paste and run `supabase/schema.sql` (creates the tables, including ride history, and a private `ride-media` bucket; safe to run again when you update the app).
2. In **Project Settings → API**, copy the **Project URL** and the **service_role** (or secret) key. This key is a server-side secret: never put it in the app code or share it.
3. In Render → your service → **Environment**, add `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. `SESSION_SECRET` is generated for you by `render.yaml`.
4. Redeploy. `GET /health` now reports `"storage": "supabase"`.

Shared photos and videos are removed 24 hours after upload (a sweep runs every 10 minutes and expired files are no longer served).

## Run locally

```bash
node server.js          # needs Node 20+, nothing to install
# open http://localhost:3000
npm test                # server and storage tests
```

On a phone, GPS and the microphone only work over **HTTPS** (or localhost), so for real use deploy it.

## Deploy (free option: Render)

1. Push this repo to your GitHub (already done if you are reading this there).
2. On [render.com](https://render.com): New → Web Service → connect the repo. It picks up `render.yaml` (start command `node server.js`).
3. Open the `https://….onrender.com` URL on your phone, create a ride, send the link to friends.

A Dockerfile is included for other hosts. It has not been built or run by the author.

## Honest limitations

- Ride cards draw your recorded GPS track on a plain grid, not on real map tiles. Distance and speeds come from phone GPS fixes (poor-accuracy points and impossible jumps are ignored), so they are estimates. Positions are only recorded while the app is open in the foreground.

- **The Supabase connection was tested only against a stand-in fake of its API**, not the real service, so expect to fix small things on first use.
- Accounts are username and password only (no email), so a forgotten password cannot be recovered. Passwords are hashed with scrypt; sessions last 30 days and renew every time you open the app, and a slow or sleeping server does not log you out. This is a small hobby-grade login, not a hardened identity system.
- Anyone with a photo's link can open it until it expires; links are long random strings and are only shown inside the ride.

- **Not tested on real phones yet.** Server logic is covered by automated tests, and a two-browser end-to-end test (with a stand-in map library) checks riders, destination, song, photo upload and the voice connection. Real GPS, map tiles and microphones were not exercised.
- Group voice uses Google's STUN server and **no TURN relay**, so on some mobile networks or firewalls the call may fail to connect. Mesh calls also get heavy beyond ~6 riders.
- "Now playing" is typed manually. Reading Spotify automatically needs OAuth with Spotify's API and is not built.
- Routes come from the free public OSRM demo server (car roads, no live traffic, no bike-specific routing). It is not meant for heavy use and may be slow or unavailable; the app falls back to straight-line distance. Each rider's route starts from their own position. The map stays north-up (it does not rotate like Google Maps).
- The rider list distance is a straight line, while the route bar shows road distance for you.
- Everything is in memory: a server restart ends all rides. Free hosts also wipe uploaded files on restart and may sleep when idle.
- Anyone with a ride code can see locations in that ride. Share codes only with your group.

## Safety

Never handle your phone while riding. Mount it, use earphones for the call, and let a passenger or a stop handle the controls.

## Tests

`test/server.test.js` and `test/supabase.test.js` (node:test), and `e2e/e2e.py` and `e2e/e2e_accounts.py` (Playwright, Python).

## Settings (environment variables)
| Variable | Default | What it does |
|---|---|---|
| `MAX_UPLOAD_MB` | 150 | Largest single photo or video. Supabase's free plan itself caps a file at 50 MB; raise that in Supabase (Storage settings) or upgrade for bigger files. |
| `MAX_MEDIA_PER_ROOM` | 400 | Files per ride room (all are removed after 24 h). |
| `MIN_RIDE_KM` | 15 | Distance a rider must cover for the ride to count. |
| `SPOTIFY_CLIENT_ID` | none | Turns on **Connect Spotify**: what a rider is playing shows under their name. See below. |
| `SESSION_SECRET` | automatic | Signs logins. If unset it is derived from the Supabase key or stored next to the data, so restarts do not log people out. |

The map is a light map by day and a dark one at night, chosen from the sun's position where you are.

## Spotify "now playing" (optional)
Riders who connect Spotify have their current track shown under their name for everyone in the ride. It only reads "currently playing"; it never controls playback and the music itself is not shared.
1. At developer.spotify.com/dashboard create an app (needs a Premium account). Add the redirect URI `https://YOUR-APP.onrender.com/` (exactly, with the trailing slash) and tick **Web API**.
2. Under the app's **User Management**, add the name and Spotify email of each friend who will connect. Spotify's Development Mode allows only a handful of users (about five at the time of writing).
3. Set `SPOTIFY_CLIENT_ID` in Render to the app's Client ID (the Client ID is public; there is no secret in this app).
4. Riders tap **Connect Spotify** in the ride. It updates about every 8 seconds while the app is open on screen; a phone pauses web pages in the background, so it can lag when the screen is off.


## Security, privacy and the Play Store
- **Security and privacy**: see [SECURITY.md](SECURITY.md) (login lockout, rate limits, headers, WebSocket origin check, delete account, download my data). Pages: `/privacy`, `/terms`, `/delete-account`.
- **Google Play**: see [android/PLAY_STORE.md](android/PLAY_STORE.md) for the step by step guide, the Bubblewrap config and the store images. New settings: `CONTACT_EMAIL`, `ANDROID_PACKAGE`, `ANDROID_SHA256`.
