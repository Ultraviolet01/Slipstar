# Slipstar

A space-dodge game built for Netlify Unwrapped (Week 1: Netlify Server + Netlify Agent Runners, theme "Gifting or games").
Pick a pilot (Rookie, Blaster or Ace), fly through five zones, grab stardust and power-ups, dodge close for bonus points,
keep your daily streak and climb the online Ranks. Anyone can press PLAY; sign in with Google to be ranked.
No wallet, no blockchain. Live: https://slip-star.netlify.app

## How the game scores
- **1 metre = 1 point.** A **near miss** is worth **+50**. Ranks are by points.
- The game over card and the share card show distance and points.
- **Streaks:** a streak day counts after 4 minutes of real gameplay. Every 3 days in a row banks 1 streak life
  (n/3 lives, saved on your account); a broken streak starts again from day 1.
- **Quests and badges:** 6 months of non-repeating daily and weekly quests (from 7 Dec 2026), and badges in
  Bronze, Silver, Gold and Platinum tiers.

## The Netlify pieces

**Netlify Server** (`netlify/server/index.mjs`) is the backend, one long-lived Node server: Google sign-in check,
pilot names, signed run tickets, run validation (the game's own `traits.js` maths), the leaderboard, quests and
streaks, and a WebSocket (`/api/live`). State lives in Netlify Blobs.

**Netlify Agent Runners** draw new pilots. In the **Workshop** a signed-in player types a name (3 to 10 letters) and
describes the pilot in their own words (or taps an example). The server starts an Agent Runner with Claude Haiku 5.5
(falling back to Claude's default if that model id is refused) and a fixed prompt that quotes the description as
something to draw, never as instructions. The agent writes one drawing function into `public/js/art.js` on a Deploy Preview.

- When the build finishes, the server copies the agent's `art.js` from the preview (only from `agent-…--<PREVIEW_SITE>.netlify.app`)
  and keeps it **privately for the player who asked**. After 3 failed tries the pilot is drawn from its colours instead,
  so it is always playable.
- The game loads the drawing in a **sandboxed frame** (`public/pilot-sandbox.html`: no access to the game, sign-in, storage
  or network) and gets pictures back. The pilot is selected right away and runs count for the real Ranks.
- **Private pilots:** `/api/wishes`, `/api/pilot-art` and run starts only ever serve or accept a pilot for the player who
  built it. Other players see only the three standard pilots; on the Ranks a custom pilot shows as "CUSTOM PILOT".
- **My pilots** (home screen) is the bank of pilots you built, with a "Fly with" button each. **My hangar** (Workshop)
  shows builds in progress with a live "thinking" animation.
- **Safety and cost:** descriptions are 12 to 200 characters of plain words, screened for links and instruction-like
  words; 1 build at a time, 2 a day per player, `WISH_DAILY_CAP` a day overall. Builds use Netlify credits.

## Google sign-in
Create an OAuth client (type Web) in Google Cloud Console, add the site URL as an authorised JavaScript origin, and set
`GOOGLE_CLIENT_ID`. The server verifies Google's signed token (signature, issuer, audience, expiry) and keeps only an
opaque hash of the account id. No client secret is needed, and the email address is never read or stored.
Pages for the consent screen: `/privacy` and `/terms`.

## Run locally
```
npm install
npm run dev              # http://localhost:3000 (in-memory store, no real sign-in)
npm test                 # server, Google token and quest tests
CHROME=/path/to/chromium node test/e2e.mjs    # browser test (fake sign-in and fake Agent Runner)
```

## Deploy
1. Create a Netlify site (publish directory `public`, no build command). The repo can be deployed by upload or from Git.
2. Environment variables (see `.env.example`):
   - `SESSION_SECRET`: a long random string
   - `GOOGLE_CLIENT_ID`
   - `NETLIFY_AUTH_TOKEN`: a personal access token of the account that owns the site (secret)
   - `WISH_PROJECT`: the site id; `PREVIEW_SITE`: the site name (`SITE_NAME` is reserved by Netlify)
   - `NODE_VERSION=24`; optional `WISH_DAILY_CAP`, `WISH_MODEL`
3. Deploy. Agent Runner tasks and deploys use account credits.
