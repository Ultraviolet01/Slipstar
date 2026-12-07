/* Christmas edition: real-looking snowfall over every screen. Three depth layers (far flakes are small, dim, slow and soft;
   near ones are big, bright and fast), a slow wind that gusts and eases, and a gentle flutter on each flake. It never blocks a tap
   or a click, stops in a hidden tab, and is off for people who asked their device for less motion. */
(function (root) {
  if (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas"); cv.id = "snow"; cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);
  const g = cv.getContext("2d");
  // One soft round flake, drawn once and stamped many times (cheap, and soft-edged like real snow)
  const sprite = document.createElement("canvas"); sprite.width = sprite.height = 64;
  { const s = sprite.getContext("2d"), gr = s.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,0.85)"); gr.addColorStop(0.7, "rgba(235,245,255,0.25)"); gr.addColorStop(1, "rgba(235,245,255,0)");
    s.fillStyle = gr; s.fillRect(0, 0, 64, 64); }
  // depth layers: size (px), fall speed (px/s), opacity, share of flakes
  const LAYERS = [{ r: [2, 4], v: [22, 36], a: 0.45, share: 0.5 }, { r: [4, 7], v: [38, 60], a: 0.75, share: 0.35 }, { r: [8, 13], v: [70, 105], a: 0.95, share: 0.15 }];
  let W = 0, H = 0, flakes = [], last = 0, raf = 0, wind = 0, windT = 0;
  const small = () => Math.min(innerWidth, innerHeight) < 500;
  const between = (a, b) => a + Math.random() * (b - a);
  function make(L, anywhere) {
    return { L, x: Math.random() * (W + 120) - 60, y: anywhere ? Math.random() * H : -20, r: between(L.r[0], L.r[1]), v: between(L.v[0], L.v[1]),
      ph: Math.random() * 6.28, fl: between(0.5, 1.6), amp: between(6, 22) * (L.r[1] / 13 + 0.4) };
  }
  function size() {
    W = cv.width = innerWidth; H = cv.height = innerHeight;
    const total = small() ? 70 : 150;
    flakes = [];
    LAYERS.forEach(L => { for (let i = 0; i < Math.round(total * L.share); i++) flakes.push(make(L, true)); });
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    windT += dt;
    // Wind: a slow push one way, easing back, with a faster gust on top
    wind = Math.sin(windT * 0.23) * 22 + Math.sin(windT * 0.9 + 1.3) * 9;
    g.clearRect(0, 0, W, H);
    for (const f of flakes) {
      f.ph += f.fl * dt;
      f.y += f.v * dt;
      f.x += (wind * (f.r / 9 + 0.35) + Math.sin(f.ph) * f.amp) * dt;
      if (f.y > H + 20) { Object.assign(f, make(f.L, false)); f.x = Math.random() * (W + 120) - 60; }
      else if (f.x > W + 60) f.x = -60; else if (f.x < -60) f.x = W + 60;
      g.globalAlpha = f.L.a * (0.8 + 0.2 * Math.sin(f.ph * 1.7));
      const d = f.r * 2;
      g.drawImage(sprite, f.x - f.r, f.y - f.r, d, d);
    }
    g.globalAlpha = 1;
  }
  size(); addEventListener("resize", size);
  document.addEventListener("visibilitychange", () => { cancelAnimationFrame(raf); if (!document.hidden) { last = 0; raf = requestAnimationFrame(frame); } });
  raf = requestAnimationFrame(frame);
})(window);
