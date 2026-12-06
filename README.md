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

## How it fits together (the simple picture)

Think of Slipstar as a small arcade with four parts:

```
   PLAYER'S BROWSER                         NETLIFY
 ┌──────────────────────┐           ┌───────────────────────────┐
 │  The game            │  asks     │  NETLIFY SERVER           │
 │  (three.js, runs     │ ───────▶  │  the "referee"            │
 │   entirely here)     │           │  - checks Google sign-in  │
 │                      │  ◀─────── │  - checks every run       │
 │  Menus, quests,      │  answers  │  - keeps the Ranks        │
 │  My pilots, Workshop │           │  - starts pilot builds    │
 └─────────┬────────────┘           └───────┬──────────┬────────┘
           │ draws a custom                 │          │ asks
           ▼ pilot safely                   │ saves    ▼
 ┌──────────────────────┐           ┌───────▼────┐  ┌──────────────────────┐
 │  SANDBOX (locked     │           │ NETLIFY    │  │ NETLIFY AGENT RUNNER │
 │  box): runs the      │           │ BLOBS      │  │ an AI artist: draws  │
 │  AI's drawing code,  │           │ the "notes │  │ the pilot you        │
 │  hands back pictures │           │ drawer":   │  │ described and puts   │
 │  only                │           │ accounts,  │  │ it on a preview page │
 └──────────────────────┘           │ scores,    │  └──────────────────────┘
                                    │ pilots     │
                                    └────────────┘
```

**1. The game (your browser).** All the flying happens on the player's own device. It needs no server to feel smooth.

**2. The referee (Netlify Server).** Because a browser can be tampered with, the server never just believes a score.
When a run starts it hands out a signed ticket with the start time. When the run ends it checks that the distance is
possible in that time, then works out the points and saves them. It also checks Google sign-in and keeps the Ranks,
quests and streaks.

**3. The notes drawer (Netlify Blobs).** Everything worth remembering is saved here: accounts (as anonymous ids), best
scores, streaks, badges, and each player's pilots.

**4. The AI artist (Netlify Agent Runner).** When a player describes a pilot, the server asks the Agent Runner to draw it.

### What happens when you fly a run
1. You press PLAY. The game asks the server for a ticket (if you're signed in).
2. You fly. Distance and near misses are counted in your browser.
3. When you crash, the game sends the result and the ticket.
4. The server checks it, adds up the points (1 per metre, +50 per near miss), updates the Ranks, your best, your quests
   and your streak, and sends back your rank.
5. The game over card shows your distance, points and rank.

### What happens when you build a pilot
1. In the Workshop you type a name and describe how the pilot looks.
2. The server checks the text (plain words only, no links or instruction-like words) and starts an Agent Runner with
   Claude Haiku 5.5. Only one build runs at a time.
3. The hangar shows a "thinking" animation while the AI draws on a preview page.
4. When it's done, the server copies the drawing code from that preview and **keeps it private to you**.
5. Your browser runs that code in the **locked sandbox**, which can only hand back pictures. It can't see your sign-in,
   your data or the internet.
6. The pilot is added to **My pilots** and selected, so you press PLAY and fly it. Scores count for the real Ranks.
7. Nobody else can see or fly it. Other players see only Rookie, Blaster and Ace.

### Why it is built this way
- **The server is the referee**, so scores can't be faked by editing the page.
- **AI-written code is never trusted.** It only ever runs inside the sandbox.
- **Privacy:** only an anonymous hash of your Google account is stored, never your email.
- **Cost control:** one build at a time, a daily limit, and a cheap model keep Netlify credits safe.

### Where things live in the code
| What | Where |
|---|---|
| The game, menus and quests (browser) | `public/js/` (`game.js`, `ui.js`, `quests.js`, `art.js`, `workshop.js`) |
| The sandbox for custom pilots | `public/pilot-sandbox.html` |
| The server (the referee) | `server/core.mjs`, started by `netlify/server/index.mjs` |
| The pilot-builder prompt and text checks | `server/wish.mjs` |
| Tests | `test/` |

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
