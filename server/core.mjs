// The whole backend, independent of where it runs: handle(Request) -> Response.
// netlify/server/index.mjs runs it on Netlify Server, server/dev.mjs runs it locally.
import crypto from "node:crypto";
import { googleVerifier } from "./google.mjs";
import Traits from "../public/js/traits.js";
import Quests from "../public/js/quests.js";
import { mutate } from "./store.mjs";
import { WISH_COLOURS, WISH_EXAMPLES, ACCESSORIES, buildPrompt, colourFor, cleanDescription, accessoryFrom, taglineFrom, EXISTING_PILOTS } from "./wish.mjs";

// The game's own distance maths (the same file the browser runs), so the server and the game always agree
const maxMeters = (seconds) => Traits.maxPossibleMeters(seconds) + 5;
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const DAY = 86_400_000;
const TOKEN_TTL = 365 * DAY;
const RUN_TTL = 2 * 3_600_000;       // a run token is good for 2 hours
const CLOCK_SLACK = 3000;
const BOARD_SIZE = 50;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Netlify's Agent Runners API (the same calls `netlify agents:create` and `agents:show` make). Plain HTTPS, so it works inside
// Netlify Server, where there is no CLI. Authenticated with the NETLIFY_AUTH_TOKEN variable.
export function netlifyApi(env = process.env, fetchImpl = fetch) {
  return async (method, path, body) => {
    if (!env.NETLIFY_AUTH_TOKEN) throw new Error("NETLIFY_AUTH_TOKEN is not set");
    const res = await fetchImpl("https://api.netlify.com/api/v1" + path, {
      method,
      headers: { authorization: "Bearer " + env.NETLIFY_AUTH_TOKEN, "content-type": "application/json", "user-agent": "slipstar-workshop" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) throw new Error("HTTP " + res.status + (data && (data.error || data.message) ? ": " + String(data.error || data.message).slice(0, 120) : ""));
    return data;
  };
}

export function createApp({ store, secret, now = Date.now, env = process.env, agentApi = netlifyApi(env), fetchImpl = fetch, waitUntil = (p) => p.catch(() => {}), verifyGoogle }) {
  if (!secret) throw new Error("SESSION_SECRET is required");
  verifyGoogle = verifyGoogle || googleVerifier({ clientId: env.GOOGLE_CLIENT_ID, now });
  const listeners = new Set();
  const emit = (event) => listeners.forEach((fn) => { try { fn(event); } catch {} });

  // ---- tokens: signed, so any server instance can check them without a database ----
  const sign = (payload) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return body + "." + crypto.createHmac("sha256", secret).update(body).digest("base64url");
  };
  const open = (token, kind) => {
    if (typeof token !== "string" || !token.includes(".")) return null;
    const [body, sig] = token.split(".");
    const good = crypto.createHmac("sha256", secret).update(body).digest();
    const got = Buffer.from(sig || "", "base64url");
    if (got.length !== good.length || !crypto.timingSafeEqual(got, good)) return null;
    try {
      const p = JSON.parse(Buffer.from(body, "base64url").toString());
      return p && p.k === kind && p.exp > now() ? p : null;
    } catch { return null; }
  };
  const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const who = (req) => { const p = open(bearer(req), "pilot"); return p ? p.id : null; };
  const needPilot = (req) => { const id = who(req); if (!id) throw new HttpError(401, "Sign in with Google first"); return id; };
  const body = async (req) => { try { return await req.json(); } catch { throw new HttpError(400, "Send JSON"); } };

  const pilotKey = (id) => "pilot/" + id;
  const nameOf = async (id) => (await store.read(pilotKey(id))).value?.name || "Pilot";
  const clean = (s) => (typeof s === "string" ? s.trim() : "");

  // ---- accounts: Google sign-in, then a pilot name ----
  async function signIn(req) {
    const { credential } = await body(req);
    let g;
    try { g = await verifyGoogle(credential); }
    catch (e) { throw new HttpError(e.status || 401, e.message); }
    const id = crypto.createHash("sha256").update("google:" + g.sub).digest("hex").slice(0, 24); // opaque: no email, no Google id kept
    const rec = (await store.read(pilotKey(id))).value;
    return { token: sign({ k: "pilot", id, exp: now() + TOKEN_TTL }), name: rec?.name || null, best: rec?.best || 0 };
  }
  async function setName(req) {
    const id = needPilot(req);
    const { name } = await body(req);
    const n = clean(name);
    if (!NAME_RE.test(n)) throw new HttpError(400, "Pilot names are 3 to 16 letters, numbers or underscores, starting with a letter");
    const key = "uname/" + n.toLowerCase();
    if (!(await store.create(key, id)) && (await store.read(key)).value !== id) throw new HttpError(409, "That pilot name is taken");
    const rec = await mutate(store, pilotKey(id), (r) => ({ ...r, name: n }), { best: 0 });
    return { name: n, best: rec.best, token: sign({ k: "pilot", id, exp: now() + TOKEN_TTL }) };
  }
  const questKey = (id) => "quest/" + id;
  const blankQuest = () => ({ quest: null, badges: null, streak: null, log: null, lives: 0, pin: null });
  // The signed-in pilot's saved quests, badges, streak and banked streak lives
  async function getQuests(req) {
    const id = needPilot(req);
    return { rec: (await store.read(questKey(id))).value || blankQuest() };
  }
  async function pinBadge(req) {
    const id = needPilot(req);
    const { badge } = await body(req);
    const rec = await mutate(store, questKey(id), (v) => {
      if (badge != null && (typeof badge !== "string" || Quests.tierIndex(badge, v.badges && v.badges[badge]) < 0)) throw new HttpError(400, "You haven't earned that badge yet");
      return { ...v, pin: badge ?? null };
    }, blankQuest());
    return { pin: rec.pin };
  }
  const config = async () => ({ googleClientId: env.GOOGLE_CLIENT_ID || null });

  // ---- runs (same calls the game has always made: start, fly, finish) ----
  async function startRun(req) {
    const id = needPilot(req);
    if (!(await store.read(pilotKey(id))).value?.name) throw new HttpError(403, "Pick a pilot name first");
    const { pilot } = await body(req);
    let p = typeof pilot === "string" && /^[a-z]{3,10}$/.test(pilot) ? pilot : "rookie";
    // A pilot built in the Workshop can only be flown by the player who built it
    if (!EXISTING_PILOTS.includes(p.toUpperCase())) {
      const list = (await store.read("wishes")).value || [];
      if (!list.some((w) => w.owner === id && w.status === "ready" && w.pilotId === p)) p = "rookie";
    }
    // The run id is a signed ticket (who, which pilot, when), so any server instance can check it later
    return { runId: sign({ k: "run", id, p, t0: now(), exp: now() + RUN_TTL }) };
  }
  async function flyRun(req) {
    needPilot(req);
    return {};   // the run time is checked against the ticket's start time, which can only be earlier than take-off
  }

  async function finishRun(req) {
    const id = needPilot(req);
    const b = await body(req);
    const { runId, meters, durationMs } = b;
    const r = open(runId, "run");
    if (!r) throw new HttpError(404, "Run session not found or expired");
    if (r.id !== id) throw new HttpError(403, "This run belongs to another pilot");
    const runKey = "done/" + crypto.createHash("sha256").update(runId).digest("hex").slice(0, 32);
    if (!(await store.create(runKey, 1))) throw new HttpError(409, "This run was already submitted");
    const reject = (reason) => ({ status: "rejected", reason, meters: 0 });
    if (!Number.isInteger(meters) || meters < 0) return reject("Invalid distance");
    if (!Number.isInteger(durationMs) || durationMs <= 0) return reject("Invalid run time");
    if (durationMs > now() - r.t0 + CLOCK_SLACK) return reject("Run time is longer than the session existed");
    if (meters > maxMeters(durationMs / 1000)) return reject("Distance is not possible in that run time");

    // Quests, badges, the streak and streak lives are kept per pilot account, so they follow the player to any device.
    // The game reports its counters; the server caps each one to what the validated run time makes plausible.
    const num = (v, cap) => Math.max(0, Math.min(cap, Math.floor(Number(v) || 0)));
    const secs = Math.floor(durationMs / 1000);
    const run = { meters, durationMs, stardust: num(b.stardust, 25 * secs + 25), powerups: num(b.powerups, secs + 2), horns: num(b.horns, secs / 5 + 1),
      nearMisses: num(b.nearMisses, Traits.maxNearMisses(meters)), livesUsed: num(b.livesUsed, 99) };
    // Points: 1 per metre + 50 per near miss + 200 per Golden Bell (the game's own rule, from traits.js)
    const points = Traits.computeScore(meters, run.nearMisses, Math.min(run.horns, Traits.maxBells(secs)));
    let earned = null;
    const qrec = await mutate(store, questKey(id), (v) => {
      const spent = Math.min(v.lives || 0, num(b.bankLivesUsed, 99));
      const out = Quests.progressRun({ ...v, lives: (v.lives || 0) - spent }, Quests.runStats(run), now());
      earned = out.result;
      return { ...out.rec, pin: v.pin || null };
    }, blankQuest());

    const rec = await mutate(store, pilotKey(id), (v) => (points > (v.best || 0) ? { ...v, best: points } : undefined), { best: 0 });
    const name = rec.name || "Pilot";
    const board = await mutate(store, "board", (b) => {
      const i = b.findIndex((e) => e.id === id);
      if (i >= 0 && b[i].points >= points) return undefined;   // not a new best: the board keeps the old entry
      if (i >= 0) b.splice(i, 1);
      b.push({ id, name, pilot: r.p, points, meters, at: now() });
      b.sort((a, c) => c.points - a.points || a.at - c.at);
      return b.slice(0, 100);
    }, []);
    const rank = board.findIndex((e) => e.id === id) + 1 || null;
    if (points >= rec.best) emit({ type: "board" });
    return { status: "validated", meters, points, nearMisses: run.nearMisses, rank, best: rec.best, quests: { result: earned, rec: qrec } };
  }

  async function leaderboard(req) {
    const b = (await store.read("board")).value || [];
    const entry = (e, rank) => ({ rank, username: e.name, pilot: e.pilot, points: e.points, meters: e.meters, submittedAt: e.at });
    const id = who(req);
    let me = null;
    if (id) {
      const i = b.findIndex((e) => e.id === id);
      me = i >= 0 ? entry(b[i], i + 1) : { rank: null, username: (await store.read(pilotKey(id))).value?.name || null };
    }
    return { entries: b.slice(0, BOARD_SIZE).map((e, k) => entry(e, k + 1)), me };
  }

  // ---- Pilot Workshop: players ask for a new pilot, a Netlify Agent Runner adds it to the game ----
  const ACTIVE = new Set(["queued", "building"]);
  const wishesOn = () => env.WISH_ENABLED !== "false";
  const WISH_DAILY_CAP = Number(env.WISH_DAILY_CAP || 10);
  const WISH_MAX_ACTIVE = Number(env.WISH_MAX_ACTIVE || 1);

  const publicWish = (w) => ({ id: w.id, name: w.spec.name, colour: w.spec.colour, accessory: w.spec.accessory, vibe: w.spec.vibe, desc: w.spec.desc || null,
    by: w.by, status: w.status, pilot: w.status === "ready" ? w.pilotId || null : null, art: w.art || null, note: w.note || null, at: w.at });

  function mapStatus(s) {
    s = String(s || "").toLowerCase();
    if (s === "done") return "ready";
    if (s === "error" || s === "cancelled") return "failed";
    if (s === "running") return "building";
    return "queued";
  }
  // The agent's Deploy Preview, e.g. https://agent-1a2b--slipstar.netlify.app (never the live site itself)
  const siteName = () => String(env.PREVIEW_SITE || env.SITE_NAME || "slipstar").toLowerCase();
  const findPreview = (obj) => {
    const all = JSON.stringify(obj).match(/https:\/\/[A-Za-z0-9-]+--[A-Za-z0-9-]+\.netlify\.(?:app|live)/g) || [];
    return all.find((u) => u.toLowerCase().endsWith("--" + siteName() + ".netlify.app")) || null;
  };
  const MAX_ART = 120000;
  // Takes the finished drawing code from the preview and keeps it privately for the owner (it is never served to anyone else)
  async function fetchArt(w, preview) {
    if (!preview || !/^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/i.test(preview) || !preview.toLowerCase().endsWith("--" + siteName() + ".netlify.app")) return null;
    const id = w.spec.name.toLowerCase();
    const res = await fetchImpl(preview + "/js/art.js", { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const code = await res.text();
    if (code.length > MAX_ART || !code.includes("function " + id + "Canvas") || !code.includes('id: "' + id + '"')) return null;
    return code;
  }
  async function finalise(w, status, preview) {
    if (status !== "ready") return patchWish(w.id, { status, checkedAt: now(), preview });
    const tries = (w.artTries || 0) + 1;
    let code = null;
    try { code = await fetchArt(w, preview); } catch (e) { code = null; }
    if (code) {
      await mutate(store, "pcode/" + w.id, () => code, "");
      return patchWish(w.id, { status: "ready", art: "agent", pilotId: w.spec.name.toLowerCase(), preview, artTries: tries, checkedAt: now() });
    }
    // Still being published: look again soon. After 3 tries the pilot is drawn from its colours instead, so it is always playable.
    if (tries < 3) return patchWish(w.id, { status: "building", artTries: tries, preview, checkedAt: now() });
    return patchWish(w.id, { status: "ready", art: "basic", pilotId: w.spec.name.toLowerCase(), preview, artTries: tries, checkedAt: now() });
  }
  const siteId = () => env.WISH_PROJECT || env.SITE_ID || "";

  async function patchWish(id, patch) {
    await mutate(store, "wishes", (list) => { const w = list.find((x) => x.id === id); if (!w) return undefined; Object.assign(w, patch); return list; }, []);
    emit({ type: "wishes" });
  }

  async function launch(w) {
    try {
      if (!siteId()) throw new Error("WISH_PROJECT (the site id) is not set");
      // The backend picks the model, never the player: Claude Haiku 5.5 (the cheap one) first, then Claude's default if Netlify refuses that model id.
      const tries = [{ agent: "claude", model: env.WISH_MODEL || "claude-haiku-5-5" }, { agent: "claude" }];
      let j, last;
      for (const t of tries) {
        try { j = await agentApi("POST", "/agent_runners?site_id=" + encodeURIComponent(siteId()), { prompt: buildPrompt(w.spec, w.name), ...t }); last = null; break; }
        catch (e) { last = e; console.error("agent " + JSON.stringify(t) + " refused:", e.message); if (/HTTP (401|402|403)/.test(e.message)) break; }
      }
      if (last) throw last;
      const taskId = j.id || j.task_id || j.taskId || j.task?.id;
      if (!taskId) throw new Error("no task id in the response");
      await patchWish(w.id, { taskId: String(taskId), checkedAt: now() });
    } catch (e) {
      console.error("wish launch failed:", e.message);
      await patchWish(w.id, { status: "failed", note: "The builder could not be started (" + String(e.message).slice(0, 100) + "). Try again later." });
    }
  }

  // Look at running builds when the list is asked for (no timers in the server): at most once per 8 s per build.
  async function refresh(list) {
    for (const w of list) {
      if (!ACTIVE.has(w.status) || !w.taskId || now() - (w.checkedAt || 0) < 10000) continue;
      try {
        const j = await agentApi("GET", "/agent_runners/" + encodeURIComponent(w.taskId));
        const status = mapStatus(j.state || j.status || j.task?.state || j.task?.status);
        await finalise(w, status, findPreview(j) || w.preview || null);
      } catch (e) {
        await patchWish(w.id, { checkedAt: now() });
      }
    }
  }

  // The signed-in player's hangar: every pilot they have asked for (and their status). Other players' requests are not shown.
  async function listWishes(req) {
    const id = who(req);
    let list = (await store.read("wishes")).value || [];
    if (list.some((w) => ACTIVE.has(w.status) && w.taskId)) {
      await refresh(list);
      list = (await store.read("wishes")).value || [];
    }
    const mine = id ? list.filter((w) => w.owner === id) : [];
    return { enabled: wishesOn(), signedIn: !!id, serverTime: now(), wishes: mine.slice(0, 50).map(publicWish), accessories: ACCESSORIES, colours: WISH_COLOURS, examples: WISH_EXAMPLES };
  }

  // The drawing code of one of the signed-in player's own pilots (nobody else can read it)
  async function pilotArt(req) {
    const id = needPilot(req);
    const wid = new URL(req.url).searchParams.get("w") || "";
    const w = ((await store.read("wishes")).value || []).find((x) => x.id === wid && x.owner === id && x.status === "ready" && x.art === "agent");
    if (!w) throw new HttpError(404, "No such pilot");
    return { id: w.pilotId, code: (await store.read("pcode/" + w.id)).value || "" };
  }

  async function makeWish(req) {
    const id = needPilot(req);
    if (!wishesOn()) throw new HttpError(503, "The workshop is closed right now");
    const b = await body(req);
    const name = clean(b.name).toUpperCase();
    if (!/^[A-Z]{3,10}$/.test(name)) throw new HttpError(400, "A pilot name is 3 to 10 letters");
    let desc;
    try { desc = cleanDescription(b.description); } catch (e) { throw new HttpError(400, e.message); }
    if (EXISTING_PILOTS.includes(name)) throw new HttpError(409, "There is already a pilot called " + name);
    const by = await nameOf(id);
    const w = { id: crypto.randomBytes(6).toString("hex"), owner: id, by, name, spec: { name, colour: colourFor(name), accessory: accessoryFrom(desc), vibe: taglineFrom(desc), desc }, status: "queued", at: now() };
    let refused = null;
    await mutate(store, "wishes", (list) => {
      refused = null;
      const day = list.filter((x) => now() - x.at < DAY);
      if (list.some((x) => x.spec.name === name && x.status !== "failed")) refused = new HttpError(409, "Someone already asked for " + name);
      else if (list.some((x) => x.owner === id && ACTIVE.has(x.status))) refused = new HttpError(429, "Your last pilot is still being built");
      else if (day.filter((x) => x.owner === id).length >= 2) refused = new HttpError(429, "You can ask for 2 pilots a day");
      else if (list.filter((x) => ACTIVE.has(x.status)).length >= WISH_MAX_ACTIVE) refused = new HttpError(429, "The builder is busy, try again in a few minutes");
      else if (day.length >= WISH_DAILY_CAP) refused = new HttpError(429, "The workshop is full for today");
      if (refused) return undefined;
      return [w, ...list].slice(0, 300);   // long enough that every player's hangar keeps their pilots
    }, []);
    if (refused) throw refused;
    emit({ type: "wishes" });
    waitUntil(launch(w));
    return { wish: publicWish(w) };
  }

  // ---- router ----
  const routes = {
    "GET /api/config": config,
    "POST /api/auth/google": signIn,
    "POST /api/pilot": setName,
    "POST /api/run/start": startRun,
    "POST /api/run/fly": flyRun,
    "POST /api/run/finish": finishRun,
    "GET /api/quests": getQuests,
    "POST /api/quests/pin": pinBadge,
    "GET /api/leaderboard": leaderboard,
    "GET /api/wishes": listWishes,
    "POST /api/wish": makeWish,
    "GET /api/pilot-art": pilotArt,
  };

  async function handle(req) {
    const url = new URL(req.url);
    const fn = routes[req.method + " " + url.pathname];
    if (!fn) return json({ error: "Not found" }, 404);
    try { return json(await fn(req)); }
    catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong" }, 500);
    }
  }

  return { handle, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
}
