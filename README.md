# Slipstar

The space-dodge game, rebuilt as a fresh project for Netlify Unwrapped (Week 1: Netlify Server + Netlify Agent Runners).
Pick a pilot (Ember, Nova or Zap), fly through the five zones, grab stardust and power-ups, keep your daily streak, and
climb the online Ranks. Everyone can play. Sign in with Google to get ranked. No wallet, no blockchain.

Same game as before (scenery, five zones, pickups and lives, quests, badges, streak lives, run card, music) minus the
wallet, the Chog NFT mode and the Practice mode, and without abilities or lasers.

## The Netlify pieces

**Netlify Server** (`netlify/server/index.mjs`) is the backend, one long-lived Node server:
Google sign-in check, pilot names, signed run sessions, run validation (the game's own `traits.js` maths), the
leaderboard in Netlify Blobs, and a WebSocket (`/api/live`) that pushes board and build changes.

**Netlify Agent Runners** build new pilots. In the **Workshop** a signed-in player picks a name, colour, accessory and vibe.
The server runs the Netlify Agent Runners API with a fixed prompt; the agent adds one entry to `PILOTS` in `public/js/art.js` on a
new branch with a Deploy Preview. The game follows the task with the Netlify Agent Runners API and links the preview. Only fixed
choices (plus a 3-10 letter name) reach the agent, and requests are rate limited.

## Google sign-in
Create an OAuth client (type Web) in Google Cloud Console, add your site URL as an authorised JavaScript origin, and set
`GOOGLE_CLIENT_ID`. The server verifies Google's signed token (signature, issuer, audience, expiry) and keeps only an
opaque hash of the account id. The email address is never read or stored.

## Run locally
```
npm install
npm run dev              # http://localhost:3000 (in-memory store, no live WebSocket, no real sign-in)
npm test                 # server + Google token tests
CHROME=/path/to/chromium npm run test:browser
```

## Deploy
1. Push to Git, import in Netlify (publish directory `public`, no build command).
2. Environment variables (scope Functions), see `.env.example`: `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `NETLIFY_AUTH_TOKEN`, `WISH_PROJECT`.
3. Deploy. Agent Runner tasks use account credits.
