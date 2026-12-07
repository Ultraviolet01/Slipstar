/* Christmas edition: soft snowfall over every screen (it never blocks a tap or a click, and stops in a hidden tab). */
(function (root) {
  if (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas"); cv.id = "snow"; cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);
  const g = cv.getContext("2d");
  let W = 0, H = 0, flakes = [], last = 0, raf = 0;
  const small = () => Math.min(innerWidth, innerHeight) < 500;
  function size() {
    W = cv.width = Math.min(innerWidth, 1600); H = cv.height = Math.min(innerHeight, 1000);
    const n = small() ? 36 : 70;
    while (flakes.length < n) flakes.push(make(true));
    flakes.length = n;
  }
  function make(anywhere) {
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -8, r: 1 + Math.random() * 2.6, v: 18 + Math.random() * 34, s: Math.random() * 6.28, w: 0.4 + Math.random() * 1.1 };
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,0.8)";
    for (const f of flakes) {
      f.y += f.v * dt; f.s += f.w * dt; f.x += Math.sin(f.s) * 12 * dt;
      if (f.y > H + 6) Object.assign(f, make(false));
      g.globalAlpha = 0.35 + f.r / 5;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.2832); g.fill();
    }
  }
  size(); addEventListener("resize", size);
  document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(frame); });
  raf = requestAnimationFrame(frame);
})(window);
