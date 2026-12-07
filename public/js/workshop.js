/*
 * Pilot Workshop: ask for a new pilot. The server hands the request to a Netlify Agent Runner, which writes the pilot into
 * js/art.js on a new branch with a Deploy Preview. The server keeps the finished drawing privately for the player who asked,
 * and this screen loads it into the real game for that player only (run in a sandboxed frame), so it can be flown at once.
 */
(function (root) {
  let D = null, data = null, timer = 0, ticker = 0, built = false;
  const mine = new Map();   // pilots of the signed-in player loaded into the game: id -> wish
  let seenActive = new Set();
  const $ = id => document.getElementById(id);
  const accessoryOf = text => (data && data.accessories.find(a => new RegExp("\\b" + a, "i").test(text))) || "antenna";
  // Same rule as the server: the colour comes from the name
  const colourFor = name => { const k = Object.keys(data.colours); return k[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % k.length]; };
  const STATUS = { queued: "WAITING", building: "BUILDING", ready: "READY", failed: "FAILED" };

  function preview() {
    const name = ($("wsName").value || "NEW").toUpperCase();
    const c = data && data.colours[colourFor(name)];
    if (!c) return;
    const spec = Object.assign({ name, accessory: accessoryOf($("wsDesc").value) }, c);
    const cv = $("wsPreview"), g = cv.getContext("2d");
    g.clearRect(0, 0, 256, 256); g.drawImage(D.Art.previewCanvas(spec), 0, 0);
  }
  function buildForm() {
    $("wsEx").innerHTML = "";
    const use = t => { $("wsDesc").value = t; countDesc(); preview(); };
    const ex = data.examples || [];
    if (ex.length) {
      const s = document.createElement("button"); s.type = "button"; s.className = "ws-surprise"; s.textContent = "Surprise me";
      s.onclick = () => use(ex[Math.floor(Math.random() * ex.length)]); $("wsEx").appendChild(s);
    }
    ex.forEach(t => {
      const b = document.createElement("button"); b.type = "button"; b.title = t;
      b.textContent = t.split(/ with | in | and |,/)[0].replace(/^An? /, "");   // e.g. "cheerful snowman pilot"
      b.onclick = () => use(t); $("wsEx").appendChild(b);
    });
    $("wsSend").disabled = !data.enabled;
    if (!data.enabled) D.setStatus($("wsStatus"), "The workshop is closed right now.", "err");
    preview();
  }
  const countDesc = () => { $("wsCount").textContent = $("wsDesc").value.length + "/200"; };
  // What the builder seems to be doing while it works: the lines rotate, like an assistant thinking
  const STEPS = ["Sketching the helmet", "Inking the outlines", "Mixing the colours", "Drawing the face", "Fitting the signature piece",
    "Painting the suit", "Adding the finishing touches", "Matching the rocket", "Taking it for a test flight"];
  const clock = ms => { const t = Math.max(0, Math.floor(ms / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  const active = w => w.status === "queued" || w.status === "building";
  const ago = at => { const d = Math.floor((Date.now() - at) / 86400000); return d <= 0 ? "today" : d === 1 ? "yesterday" : d + " days ago"; };
  // A blueprint of the pilot from its colours and signature piece (the finished drawing is in the preview)
  function thumb(w) {
    const c = data.colours[w.colour];
    const cv = document.createElement("canvas"); cv.width = cv.height = 96; cv.className = "ws-thumb";
    if (c) cv.getContext("2d").drawImage(D.Art.previewCanvas(Object.assign({ name: w.name, accessory: w.accessory }, c)), 0, 0, 96, 96);
    return cv;
  }
  // ---- loading the player's own finished pilots into the game ----
  // The drawing code runs inside a sandboxed frame (no access to the game, sign-in or storage); only pictures come back.
  function drawInSandbox(code, id) {
    return new Promise((resolve, reject) => {
      const f = document.createElement("iframe");
      f.setAttribute("sandbox", "allow-scripts"); f.hidden = true; f.src = "pilot-sandbox.html";
      const done = (fn, v) => { clearTimeout(t); removeEventListener("message", on); f.remove(); fn(v); };
      const on = ev => { if (ev.source === f.contentWindow && ev.data && typeof ev.data === "object") ev.data.ok ? done(resolve, ev.data) : done(reject, new Error(ev.data.error || "draw failed")); };
      const t = setTimeout(() => done(reject, new Error("timed out")), 8000);
      addEventListener("message", on);
      f.onload = () => f.contentWindow.postMessage({ code, id }, "*");
      document.body.appendChild(f);
    });
  }
  const toCanvas = url => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d").drawImage(im, 0, 0); resolve(c); };
    im.onerror = reject; im.src = url;
  });
  async function register(w) {
    const c = data.colours[w.colour] || {};
    const entry = Object.assign({ id: w.pilot, name: w.name, tagline: w.vibe, accessory: w.accessory, custom: true }, c);
    let views = null;
    if (w.art === "agent") {
      try {
        const r = await D.apiCall("/pilot-art?w=" + encodeURIComponent(w.id), null, D.getToken());
        const out = await drawInSandbox(r.code, w.pilot);
        views = { front: await toCanvas(out.front), side: await toCanvas(out.side), back: await toCanvas(out.back) };
      } catch (e) { views = null; }
    }
    if (!views) views = D.Art.pilotCanvases(entry);   // the basic drawing from its colours
    mine.set(w.pilot, w);
    D.addPilot(entry, views);
  }
  // Loads any finished pilots not in the game yet. Returns the ids that were just added.
  async function syncPilots() {
    const added = [];
    for (const w of data.wishes) {
      if (w.status === "ready" && w.pilot && !mine.has(w.pilot)) { await register(w); added.push(w.pilot); }
    }
    return added;
  }
  // The bank: every finished pilot of this player, to pick from
  function renderBank() {
    const grid = $("bankGrid"), empty = $("bankEmpty");
    grid.innerHTML = "";
    const list = data && data.signedIn ? data.wishes.filter(w => w.status === "ready" && mine.has(w.pilot)) : [];
    empty.style.display = list.length ? "none" : "";
    empty.textContent = !D.getToken() ? "Sign in with Google to see your pilots."
      : data && data.wishes.some(active) ? "Your pilot is still being built. It will show up here by itself."
      : "You haven't built a pilot yet. Build one and it will be kept here.";
    list.forEach(w => {
      const c = document.createElement("div"), on = D.current() === w.pilot;
      c.className = "bank-card" + (on ? " on" : ""); c.style.setProperty("--pc", (data.colours[w.colour] || {}).shell || "#5ef0c0");
      c.innerHTML = '<img alt="" src="' + D.faceUrl(w.pilot) + '"><b>' + D.esc(w.name) + "</b><small>" + D.esc(w.vibe) + "</small>";
      const b = document.createElement("button"); b.type = "button"; b.textContent = on ? "IN USE" : "FLY WITH " + w.name; b.disabled = on;
      b.onclick = () => { D.usePilot(w.pilot); D.show("menuPanel"); };
      c.appendChild(b); grid.appendChild(c);
    });
  }
  function renderList() {
    const box = $("wsList"), empty = $("wsEmpty");
    box.innerHTML = "";
    const building = data.signedIn && data.wishes.find(active);
    $("wsHangar").classList.toggle("thinking", !!building);
    if (building) {   // the whole hangar turns into a "thinking" stage while a pilot is being drawn
      const st = document.createElement("div"); st.className = "ws-stage";
      const big = thumb(building); big.className = "ws-bigthumb"; big.width = big.height = 256;
      const c = data.colours[building.colour];
      if (c) big.getContext("2d").drawImage(D.Art.previewCanvas(Object.assign({ name: building.name, accessory: building.accessory }, c)), 0, 0, 256, 256);
      const frame = document.createElement("div"); frame.className = "ws-frame"; frame.append(big);
      frame.insertAdjacentHTML("beforeend", '<i class="ws-ring"></i><i class="ws-ring r2"></i><i class="ws-scan big"></i>');
      st.append(frame);
      st.insertAdjacentHTML("beforeend", '<div class="ws-title"><span class="ws-glint">' + D.esc(building.name) + ' is being built</span></div>' +
        '<div class="ws-think big"><span class="ws-dots"><i></i><i></i><i></i></span><span class="ws-msg" data-at="' + building.at + '"></span><span class="ws-clock" data-at="' + building.at + '"></span></div>' +
        '<div class="ws-skel"><i></i><i></i><i></i></div>');
      box.appendChild(st);
    }
    if (!data.signedIn) { empty.style.display = ""; empty.textContent = "Sign in with Google to see the pilots you have built."; return; }
    empty.style.display = data.wishes.length ? "none" : "";
    empty.textContent = "Your hangar is empty. Ask the builder for your first pilot!";
    data.wishes.forEach(w => {
      const row = document.createElement("div");
      row.className = "ws-card " + w.status;
      const info = document.createElement("div"); info.className = "ws-info";
      let h = '<div class="ws-top"><b>' + D.esc(w.name) + '</b><span class="ws-t ' + D.esc(w.status) + '">' + (STATUS[w.status] || "") + "</span></div>" +
        "<small>" + D.esc(w.vibe + " · " + ago(w.at)) + "</small>" + (w.desc ? '<div class="ws-desc">' + D.esc(w.desc) + "</div>" : "");
      if (active(w)) {
        h += '<div class="ws-shimmer"><i></i></div>';
      } else if (w.status === "ready") {
        h += w.pilot ? '<button type="button" class="ws-fly" data-pilot="' + D.esc(w.pilot) + '">' + (D.current() === w.pilot ? "FLYING WITH " + D.esc(w.name) : "FLY WITH " + D.esc(w.name)) + "</button>" : "";
      } else if (w.note) h += '<div class="ws-note">' + D.esc(w.note) + "</div>";
      info.innerHTML = h;
      const art = document.createElement("div"); art.className = "ws-art"; art.appendChild(thumb(w));
      if (active(w)) art.insertAdjacentHTML("beforeend", '<i class="ws-scan"></i>');
      row.append(art, info);
      const fly = row.querySelector(".ws-fly");
      if (fly) fly.onclick = () => { D.usePilot(fly.dataset.pilot); D.show("menuPanel"); };
      box.appendChild(row);
    });
    tick();
  }
  // Rotates the thinking lines and keeps the clocks running between server checks
  function tick() {
    document.querySelectorAll(".ws-msg").forEach((el, k) => {
      const at = Number(el.dataset.at), i = Math.floor((Date.now() - at) / 3500 + k * 2) % STEPS.length;
      const text = STEPS[(i + STEPS.length) % STEPS.length];
      if (el._t !== text) { el._t = text; el.textContent = text; el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); }
    });
    document.querySelectorAll(".ws-clock").forEach(el => { el.textContent = clock(Date.now() - Number(el.dataset.at)); });
  }
  // Fetches the hangar. A pilot that finished since the last look is loaded and picked right away.
  async function refresh() {
    clearTimeout(timer); clearInterval(ticker);
    try {
      data = await D.apiCall("/wishes", null, D.getToken());
      if (!built) { built = true; buildForm(); }
      const wasActive = seenActive;
      seenActive = new Set(data.wishes.filter(active).map(w => w.id));
      const added = await syncPilots();
      const fresh = data.wishes.find(w => added.includes(w.pilot) && wasActive.has(w.id));
      if (fresh) { D.usePilot(fresh.pilot); D.announce(fresh.name + " is built and selected. Press PLAY!"); }
      renderList(); renderBank();
    } catch (e) { if ($("workshopPanel").classList.contains("show")) D.setStatus($("wsStatus"), e.offline ? "The server isn't reachable from here. The workshop works on the deployed site." : e.message, "err"); }
    if (data && data.signedIn && data.wishes.some(active)) {
      timer = setTimeout(refresh, 12000);
      if ($("workshopPanel").classList.contains("show")) ticker = setInterval(tick, 500);
    }
  }

  root.SlipWorkshop = {
    init(deps) {
      D = deps;
      $("wsBack").onclick = () => D.show("menuPanel");
      $("bankBack").onclick = () => D.show("menuPanel");
      $("bankBuild").onclick = () => root.SlipWorkshop.open();
      $("wsName").addEventListener("input", () => { $("wsName").value = $("wsName").value.replace(/[^A-Za-z]/g, "").slice(0, 10); preview(); });
      $("wsDesc").addEventListener("input", () => { countDesc(); preview(); });
      $("wsForm").addEventListener("submit", async e => {
        e.preventDefault();
        const st = $("wsStatus");
        if (!D.getToken()) { D.setStatus(st, "Sign in with Google first (the chip at the top right of the home screen).", "err"); return; }
        if ($("wsName").value.length < 3) { D.setStatus(st, "Give your pilot a name of 3 to 10 letters.", "err"); return; }
        if ($("wsDesc").value.trim().length < 12) { D.setStatus(st, "Describe your pilot in a few words, or tap one of the ideas.", "err"); return; }
        $("wsSend").disabled = true;
        try {
          await D.apiCall("/wish", { name: $("wsName").value, description: $("wsDesc").value }, D.getToken());
          D.setStatus(st, "Sent! The builder is on it. Watch your hangar.", "ok");
          $("wsName").value = ""; $("wsDesc").value = ""; countDesc(); preview(); refresh();
        } catch (err) { D.setStatus(st, err.message, "err"); }
        $("wsSend").disabled = !(data && data.enabled);
      });
    },
    open() { D.show("workshopPanel"); D.setStatus($("wsStatus"), ""); refresh(); },
    openBank() { D.show("bankPanel"); data ? renderBank() : (D.getToken() ? $("bankEmpty").textContent = "Loading your pilots..." : renderBank()); refresh(); },
    // After sign-in or a page load: bring the player's own finished pilots into the game
    load() { if (D.getToken()) refresh(); },
    // After sign-out: take every custom pilot back out so the next player on this device never sees them
    clear() {
      clearTimeout(timer); clearInterval(ticker);
      D.removePilots([...mine.keys()]); mine.clear(); seenActive = new Set(); data = null; built = false;
    },
  };
})(window);
