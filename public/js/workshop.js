/*
 * Pilot Workshop: ask for a new pilot. The server hands the request to a Netlify Agent Runner, which writes the pilot into
 * js/art.js on a new branch with a Deploy Preview. This screen shows each request's progress and links the preview.
 */
(function (root) {
  let D = null, data = null, timer = 0, built = false;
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
  function renderList() {
    $("wsEmpty").style.display = data.wishes.length ? "none" : "";
    $("wsList").innerHTML = data.wishes.map(w =>
      '<div class="ws-row"><div><b>' + D.esc(w.name) + '</b><small>' + D.esc(w.accessory + " · asked by " + w.by + (w.note ? " · " + w.note : "")) + "</small>" +
      (w.preview ? '<a href="' + D.esc(w.preview) + '" target="_blank" rel="noopener noreferrer">Fly it in the preview</a>' : "") +
      '</div><span class="ws-t ' + D.esc(w.status) + '">' + (STATUS[w.status] || "") + "</span></div>").join("");
  }
  async function refresh() {
    try {
      data = await D.apiCall("/wishes");
      if (!built) { built = true; buildForm(); }
      renderList();
    } catch (e) { D.setStatus($("wsStatus"), e.offline ? "The server isn't reachable from here. The workshop works on the deployed site." : e.message, "err"); }
    clearTimeout(timer);
    if ($("workshopPanel").classList.contains("show") && data && data.wishes.some(w => w.status === "queued" || w.status === "building")) timer = setTimeout(refresh, 6000);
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
          D.setStatus(st, "Sent! The builder is on it. Watch the list.", "ok");
          $("wsName").value = ""; preview(); refresh();
        } catch (err) { D.setStatus(st, err.message, "err"); }
        $("wsSend").disabled = !(data && data.enabled);
      });
    },
    open() { D.show("workshopPanel"); D.setStatus($("wsStatus"), ""); refresh(); },
  };
})(window);
