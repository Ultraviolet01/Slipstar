// Browser test: node test/e2e.mjs   (CHROME=<chromium path>, SHOTS=<dir>; needs playwright-core)
// Google's sign-in script is replaced by a stub, and the Netlify CLI by a fake, so this runs offline.
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDev } from "../server/dev.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");

const OUT = process.env.SHOTS || "/tmp/hd-shots"; fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failed++; };
const cli = { status: "new" };
const agentApi = async (m) => m === "POST" ? { id: "t1" } : { id: "t1", state: cli.status, deploy_url: "https://deploy-preview-3--slipstar.netlify.app/" };
const server = await startDev({ port: 3199, agentApi, env: { GOOGLE_CLIENT_ID: "test-client", WISH_PROJECT: "site-123" }, verifyGoogle: async (c) => { if (!c) throw new Error("bad"); return { sub: c }; } });

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|Failed to load resource|ERR_/.test(m.text())) errors.push("console: " + m.text()); });
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "application/javascript", body:
  `window.google={accounts:{id:{initialize:o=>{window.__cb=o.callback},renderButton:el=>{el.innerHTML='<button id="fakeGoogle">Sign in with Google</button>';el.firstChild.onclick=()=>window.__cb({credential:"acct-e2e"})}}}}` }));
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const flying = () => page.evaluate(() => SlipUI._game().state);

await page.goto("http://localhost:3199/#test", { waitUntil: "load" });
await page.waitForSelector("#pilotPick .pilot-card", { timeout: 20000 });
await page.waitForTimeout(1500); await shot("01-home");
ok((await page.locator(".pilot-card").count()) === 3, "home shows 3 pilots");
ok(!(await page.locator("text=/wallet|NFT|ticket|practice|laser/i").count()), "no wallet / NFT / practice / laser wording on home");
ok(await page.locator("#playBtn").isVisible(), "PLAY is open to everyone");
for (const id of ["blaster", "ace", "rookie"]) { await page.click(`.pilot-card[data-pilot="${id}"]`); ok((await page.locator(`.pilot-card[data-pilot="${id}"].on`).count()) === 1, "can pick " + id); }
await page.click('.pilot-card[data-pilot="ace"]');

// Sign in with Google, then the pilot name
ok(/^Sign in$/.test(await page.locator("#pilotChipText").innerText()), "home button says Sign in");
ok(/Connect with Google/.test(await page.evaluate(() => document.getElementById("pilotTitle").textContent)), "panel is titled Connect with Google");
await page.click("#pilotChip");
await page.waitForSelector("#fakeGoogle"); await shot("02-signin");
ok(!(await page.locator("#nameBlock").isVisible()), "pilot name waits until signed in");
await page.click("#fakeGoogle");
await page.waitForSelector("#nameBlock", { state: "visible" });
await page.fill("#pilotInput", "Smoke_" + Math.floor(Math.random() * 1e6));
await page.click("#pilotSave");
await page.waitForFunction(() => /Saved/.test(document.getElementById("pilotStatus").textContent), null, { timeout: 8000 });
ok(true, "signed in with Google and saved a pilot name");
await page.waitForSelector("#menuPanel.show", { timeout: 4000 });

// Fly
await page.click("#playBtn"); await page.waitForTimeout(1200); await shot("03-ready");
ok(/ACE/.test(await page.locator("#msg").innerText()), "ready screen names the pilot");
ok(/counts for the Ranks/i.test(await page.locator("#msg").innerText()), "run is registered for the Ranks");
await page.keyboard.press("Space"); await page.waitForTimeout(1500); await shot("04-flying");
ok((await flying()) === "playing", "game is playing");
const t0 = Date.now();
while (Date.now() - t0 < 70000 && (await flying()) === "playing") { await page.mouse.move(640 + Math.sin(Date.now() / 300) * 300, 360 + Math.cos(Date.now() / 250) * 200); await page.waitForTimeout(200); }
await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await shot("05-newbest"); await page.keyboard.press("Space"); }
await page.waitForSelector("#gameOver.show", { timeout: 8000 }); await page.waitForTimeout(2000); await shot("06-gameover");
await page.waitForFunction(() => /Ranks/.test(document.getElementById("goRank").textContent), null, { timeout: 8000 }).catch(() => {});
const rank = (await page.locator("#goRank").innerText()).replace(/\n/g, " ");
ok(/rank 1/.test(rank), "run reached the online Ranks: " + rank);
await page.click("#endLbBtn"); await page.waitForSelector("#lbPanel.show"); await page.waitForTimeout(1200); await shot("07-ranks");
ok(/Smoke_/.test(await page.locator("#lbList").innerText() + await page.locator("#lbPodium").innerText()), "ranks lists the pilot");
await page.click("#lbBack");

// Pilot Workshop
await page.click("#workshopBtn"); await page.waitForSelector("#wsAcc .ws-c");
await page.fill("#wsName", "Frosty"); await page.locator("#wsAcc .ws-c", { hasText: "halo" }).click(); await shot("08-workshop");
await page.click("#wsSend"); await page.waitForSelector("#wsList .ws-card");
ok(/FROSTY/.test(await page.locator("#wsList").innerText()), "request appears in the builder list");
cli.status = "running"; await page.waitForFunction(() => /BUILDING/.test(document.getElementById("wsList").innerText), null, { timeout: 20000 });
ok(true, "status follows the Agent Runner: building");
ok((await page.locator("#wsList .ws-shimmer").count()) === 1 && (await page.locator("#wsList .ws-msg").innerText()).length > 3, "a building pilot shows the thinking animation");
await page.waitForTimeout(1200); await shot("09a-workshop-building");
cli.status = "done"; await page.waitForFunction(() => /READY/.test(document.getElementById("wsList").innerText), null, { timeout: 20000 });
ok((await page.locator("#wsList a.ws-fly").getAttribute("href")).includes("deploy-preview-3"), "ready request links its deploy preview"); await shot("09-workshop-ready");
await page.click("#wsBack");

// Quests, streak, zones, pickups and lives are the original game's: check they are all still there
await page.click("#questBtn"); await page.waitForSelector("#questPanel.show"); await page.waitForTimeout(600); await shot("10-quests");
const qtext = await page.locator("#questPanel").innerText();
ok(/streak/i.test(qtext) && /DAILY/i.test(qtext) && /WEEKLY/i.test(qtext), "quests screen has dailies, weekly and the streak");
await page.click("#questBack"); await page.click("#howBtn");
for (let i = 0; i < 6; i++) { await page.waitForTimeout(400); await shot("11-how-" + (i + 1)); if (i < 5) await page.click("#howNext"); }
ok(!(await page.locator("#howPanel").innerText()).match(/wallet|NFT|ticket|laser|Monad/i), "How to play has no wallet / NFT / laser wording");
ok(errors.length === 0, "no page or console errors" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close(); server.close();
console.log(failed ? failed + " check(s) failed" : "all checks passed"); process.exit(failed ? 1 : 0);
