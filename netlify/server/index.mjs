// Netlify Server entry point: the whole game backend runs here as one long-lived Node server.
//  - /api/*      the game API (pilots, runs, leaderboard, Pilot Workshop)
//  - /api/live   a WebSocket that pushes "the board changed" / "a build changed" to everyone watching
import { getContext, getWebSockets, onShutdown, upgradeWebSocket } from "@netlify/server";
import { createApp } from "../../server/core.mjs";
import { blobsStore } from "../../server/store.mjs";

const secret = process.env.SESSION_SECRET || (process.env.NETLIFY_DEV ? "local-dev-secret" : undefined);

// Created once per instance and reused across requests
const app = createApp({
  store: await blobsStore(),
  secret,
  waitUntil: (p) => getContext().waitUntil(p.catch((e) => console.error(e))),
});

// Tell every client connected to this instance. Other instances tell theirs; clients also refresh when they open a screen.
app.subscribe((event) => {
  const msg = JSON.stringify(event);
  for (const s of getWebSockets()) if (s.readyState === 1) s.send(msg);
});

onShutdown(async ({ drained }) => {
  for (const s of getWebSockets()) s.close(1012, "Server restarting"); // 1012: clients reconnect straight away
  await drained;
});

export default async (req) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/live" && req.headers.get("upgrade") === "websocket") {
    const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
    socket.onopen = () => socket.send(JSON.stringify({ type: "hello" }));
    return response;
  }
  return app.handle(req);
};

export const config = { path: "/api/*" };
