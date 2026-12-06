/*
 * Pilot Workshop: ask for a new pilot. The server hands the request to a Netlify Agent Runner, which writes the pilot into
 * js/art.js on a new branch with a Deploy Preview. This screen shows each request's progress and links the preview.
 */
(function (root) {
  let D = null, data = null, timer = 0, ticker = 0, built = false;
  const $ = id => document.getElementById(id);
  const pick = { accessory: "antenna", vibe: null };
  // Same rule as the server: the colour comes from the name
  const colourFor = name => { const k = Object.keys(data.colours); return k[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % k.length]; };
  const STATUS = { queued: "WAITING", building: "BUILDING", ready: "READY", failed: "FAILED" };

  function preview() {
    const name = ($("wsName").value || "NEW").toUpperCase();
    const c = data && data.colours[colourFor(name)];
    if (!c) return;
    const spec = Object.assign({ name, accessory: pick.accessory }, c);
    const cv = $("wsPreview"), g = cv.getContext("2d");
    g.clearRect(0, 0, 256, 256); g.drawImage(D.Art.previewCanvas(spec), 0, 0);
  }
  function buildForm() {
    pick.vibe = pick.vibe || data.vibes[0];
    $("wsAcc").innerHTML = "";
    data.accessories.forEach(a => {
      const b = document.createElement("button"); b.type = "button"; b.className = "ws-c"; b.textContent = a; b.setAttribute("aria-pressed", String(a === pick.accessory));
      b.onclick = () => { pick.accessory = a; buildForm(); }; $("wsAcc").appendChild(b);
    });
    $("wsVibe").innerHTML = data.vibes.map(v => "<option>" + D.esc(v) + "</option>").join("");
    $("wsVibe").value = pick.vibe;
    $("wsSend").disabled = !data.enabled;
    if (!data.enabled) D.setStatus($("wsStatus"), "The workshop is closed right now.", "err");
    preview();
  }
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
  function renderList() {
    const box = $("wsList"), empty = $("wsEmpty");
    box.innerHTML = "";
    if (!data.signedIn) { empty.style.display = ""; empty.textContent = "Sign in with Google to see the pilots you have built."; return; }
    empty.style.display = data.wishes.length ? "none" : "";
    empty.textContent = "Your hangar is empty. Ask the builder for your first pilot!";
    data.wishes.forEach(w => {
      const row = document.createElement("div");
      row.className = "ws-card " + w.status;
      const info = document.createElement("div"); info.className = "ws-info";
      let h = '<div class="ws-top"><b>' + D.esc(w.name) + '</b><span class="ws-t ' + D.esc(w.status) + '">' + (STATUS[w.status] || "") + "</span></div>" +
        "<small>" + D.esc(w.accessory + " · " + w.vibe + " · " + ago(w.at)) + "</small>";
      if (active(w)) {
        h += '<div class="ws-think"><span class="ws-dots"><i></i><i></i><i></i></span><span class="ws-msg" data-at="' + w.at + '"></span><span class="ws-clock" data-at="' + w.at + '"></span></div>' +
          '<div class="ws-shimmer"><i></i></div>';
      } else if (w.status === "ready") {
        h += (w.preview ? '<a class="ws-fly" href="' + D.esc(w.preview) + '" target="_blank" rel="noopener noreferrer">Fly it in the preview</a>' : "");
      } else if (w.note) h += '<div class="ws-note">' + D.esc(w.note) + "</div>";
      info.innerHTML = h;
      const art = document.createElement("div"); art.className = "ws-art"; art.appendChild(thumb(w));
      if (active(w)) art.insertAdjacentHTML("beforeend", '<i class="ws-scan"></i>');
      row.append(art, info);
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
  async function refresh() {
    try {
      data = await D.apiCall("/wishes", null, D.getToken());
      if (!built) { built = true; buildForm(); }
      renderList();
    } catch (e) { D.setStatus($("wsStatus"), e.offline ? "The server isn't reachable from here. The workshop works on the deployed site." : e.message, "err"); }
    clearTimeout(timer);
    clearInterval(ticker);
    const open = $("workshopPanel").classList.contains("show");
    if (open && data && data.wishes.some(active)) { timer = setTimeout(refresh, 5000); ticker = setInterval(tick, 500); }
  }

  root.SlipWorkshop = {
    init(deps) {
      D = deps;
      $("wsBack").onclick = () => D.show("menuPanel");
      $("wsName").addEventListener("input", () => { $("wsName").value = $("wsName").value.replace(/[^A-Za-z]/g, "").slice(0, 10); preview(); });
      $("wsVibe").addEventListener("change", () => { pick.vibe = $("wsVibe").value; });
      $("wsForm").addEventListener("submit", async e => {
        e.preventDefault();
        const st = $("wsStatus");
        if (!D.getToken()) { D.setStatus(st, "Sign in with Google first (the chip at the top right of the home screen).", "err"); return; }
        if ($("wsName").value.length < 3) { D.setStatus(st, "Give your pilot a name of 3 to 10 letters.", "err"); return; }
        $("wsSend").disabled = true;
        try {
          await D.apiCall("/wish", { name: $("wsName").value, accessory: pick.accessory, vibe: pick.vibe }, D.getToken());
          D.setStatus(st, "Sent! The builder is on it. Watch your hangar.", "ok");
          $("wsName").value = ""; preview(); refresh();
        } catch (err) { D.setStatus(st, err.message, "err"); }
        $("wsSend").disabled = !(data && data.enabled);
      });
    },
    open() { D.show("workshopPanel"); D.setStatus($("wsStatus"), ""); refresh(); },
  };
})(window);
