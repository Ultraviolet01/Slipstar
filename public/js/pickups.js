/*
 * Pickups: collectibles (Gifts, Golden Bell) and power-ups (Dash, Magnet, Slow-Mo, Nova, Radar, Mystery Box).
 *
 * - Nothing spawns before pickups.firstAt seconds; pickups can appear anywhere, risky spots included.
 * - The same power-up type is never on screen twice at once.
 * - Picking up a power-up that is already running adds its base time on top.
 * - Christmas rule: every gift (stardustPerLife = 1) gives an extra life (max maxLives). A crash with a life in stock
 *   uses it: the run continues with reviveSeconds of protection.
 * - Radar only appears in the Deep Cosmic Zone.
 * Tuning lives in js/config.js (game.pickups).
 */
(function (root) {
  const P = root.SlipConfig.game.pickups;
  const rand = (a, b) => a + Math.random() * (b - a);

  const TYPES = {
    dash: { name: "SLEIGH DASH", color: "#ffb84d", seconds: P.dashSeconds },
    magnet: { name: "CANDY CANE", color: "#4fd1ff", seconds: P.magnetSeconds },
    slow: { name: "FROST", color: "#b48cff", seconds: P.slowSeconds },
    nova: { name: "STAR BLAST", color: "#ffffff", seconds: 0 },
    radar: { name: "ELF RADAR", color: "#4fe0c5", seconds: P.radarSeconds, zones: ["deep"] },
    mystery: { name: "SANTA'S SURPRISE", color: "#ffd84d", seconds: 0 },
  };
  const WEIGHTS = { dash: 1, magnet: 1, slow: 1, nova: 0.6, radar: 1.2, mystery: 0.8 };

  // Types that may spawn in a zone, leaving out any already on screen
  function allowedTypes(zoneId, onField) {
    return Object.keys(TYPES).filter(t => (!TYPES[t].zones || TYPES[t].zones.includes(zoneId)) && !(onField || []).includes(t));
  }
  function pickType(types, rnd) {
    const total = types.reduce((s, t) => s + WEIGHTS[t], 0);
    let r = (rnd == null ? Math.random() : rnd) * total;
    for (const t of types) { r -= WEIGHTS[t]; if (r <= 0) return t; }
    return types[types.length - 1];
  }

  // ---------- Icon art (used for the 3D pickups and the HUD) ----------
  // disk: true for the HUD badge (dark disk and ring); false for the symbol floating inside a bubble
  // Power-up icons, sticker style like other games' power-ups: a bold solid glyph with a thick dark
  // outline, filling most of the bubble so its shape reads from far away.
  // disk: the small HUD version (coloured glyph on a dark disk).
  function iconCanvas(type, disk) {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), col = TYPES[type].color;
    const INK = "#0d1020", FILL = disk ? col : "#ffffff";
    if (disk) {
      const glow = g.createRadialGradient(64, 64, 30, 64, 64, 64);
      glow.addColorStop(0, col); glow.addColorStop(1, "rgba(0,0,0,0)");
      g.globalAlpha = 0.45; g.fillStyle = glow; g.fillRect(0, 0, S, S); g.globalAlpha = 1;
      g.fillStyle = "#0b1020"; g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = col; g.stroke();
      g.translate(64, 64); g.scale(0.62, 0.62); g.translate(-64, -64);   // glyph fits inside the disk
    }
    g.lineCap = "round"; g.lineJoin = "round";
    // Filled shape: dark outline first, then the fill
    const solid = path => { path(); if (!disk) { g.lineWidth = 12; g.strokeStyle = INK; g.stroke(); } g.fillStyle = FILL; path(); g.fill(); };
    // Thick line: dark outline first, then the line
    const line = (path, w) => { if (!disk) { path(); g.lineWidth = w + 12; g.strokeStyle = INK; g.stroke(); } path(); g.lineWidth = w; g.strokeStyle = FILL; g.stroke(); };
    const poly = pts => () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    if (type === "dash") {   // Santa's sleigh: curved runner, red body, gift on the back
      line(() => { g.beginPath(); g.moveTo(14, 96); g.lineTo(98, 96); g.quadraticCurveTo(122, 96, 118, 70); }, 9);
      solid(() => { g.beginPath(); g.moveTo(24, 50); g.lineTo(104, 50); g.quadraticCurveTo(100, 84, 84, 88); g.lineTo(36, 88); g.quadraticCurveTo(26, 78, 24, 50); g.closePath(); });
      line(() => { g.beginPath(); g.moveTo(40, 96); g.lineTo(40, 88); g.moveTo(80, 96); g.lineTo(80, 88); }, 8);
      g.fillStyle = disk ? "#ffffff" : "#ff3b4e"; g.beginPath(); g.rect(34, 24, 28, 26); g.fill();
      g.fillStyle = disk ? col : "#ffd84a"; g.fillRect(46, 24, 5, 26);
    } else if (type === "magnet") {   // candy cane
      const cane = () => { g.beginPath(); g.moveTo(44, 114); g.lineTo(44, 50); g.arc(66, 50, 22, Math.PI, 0); };
      line(cane, 24);
      g.save(); cane(); g.lineWidth = 24; g.setLineDash([12, 12]); g.lineCap = "butt"; g.strokeStyle = disk ? "#0b1020" : "#ff3b4e"; g.stroke(); g.restore();
    } else if (type === "slow") {   // snowflake
      const arms = () => { g.beginPath(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; g.moveTo(64 - Math.cos(a) * 46, 64 - Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); } };
      line(arms, 10);
      const twigs = () => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, bx = 64 + Math.cos(a) * 30, by = 64 + Math.sin(a) * 30; [-0.7, 0.7].forEach(d => { g.moveTo(bx, by); g.lineTo(bx + Math.cos(a + d) * 14, by + Math.sin(a + d) * 14); }); } };
      line(twigs, 7);
    } else if (type === "nova") {   // five-point tree star
      solid(() => { g.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 24 : 54; g.lineTo(64 + Math.cos(a) * r, 66 + Math.sin(a) * r); } g.closePath(); });
    } else if (type === "radar") {   // Christmas tree with a star
      solid(() => { g.beginPath(); g.moveTo(64, 14); g.lineTo(96, 58); g.lineTo(80, 58); g.lineTo(104, 94); g.lineTo(24, 94); g.lineTo(48, 58); g.lineTo(32, 58); g.closePath(); });
      g.fillStyle = disk ? "#ffffff" : "#7a4a1d"; g.fillRect(56, 94, 16, 18);
      g.fillStyle = disk ? "#0b1020" : col; [[56, 78], [76, 70], [66, 48], [90, 86]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); });
    } else if (type === "mystery") {   // bold question mark
      g.font = "900 104px 'Arial Black', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      if (!disk) { g.lineWidth = 14; g.strokeStyle = INK; g.strokeText("?", 64, 70); }
      g.fillStyle = FILL; g.fillText("?", 64, 70);
    }
    return c;
  }

  // Water bubble tinted in the power-up's colour, in two layers: the body (behind the icon) and the
  // shine (in front of it). The colour alone tells you which power-up it is from far away.
  function bubbleCanvas(front, color) {
    const S = 256, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), r = 118, col = color || "#78c8ff";
    const rgba = a => { const n = parseInt(col.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; };
    if (!front) {
      const body = g.createRadialGradient(110, 100, 10, 128, 128, r);
      body.addColorStop(0, rgba(0.28)); body.addColorStop(0.65, rgba(0.42)); body.addColorStop(0.9, rgba(0.7)); body.addColorStop(1, rgba(0.15));
      g.fillStyle = body; g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.fill();
      g.lineWidth = 9; g.strokeStyle = rgba(0.95); g.beginPath(); g.arc(128, 128, r - 5, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.arc(128, 128, r - 11, 0, Math.PI * 2); g.stroke();
      return c;
    }
    // Glassy highlights
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.beginPath(); g.ellipse(86, 70, 32, 15, -0.7, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.beginPath(); g.arc(180, 186, 9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 6;
    g.beginPath(); g.arc(128, 128, r - 20, 2.25, 2.95); g.stroke();
    return c;
  }

  // Christmas edition: the collectible (still called "Stardust" inside the code) is a wrapped gift: a bright red box with a
  // gold ribbon and bow, on a warm halo. Drawn with additive blending in the game, so it uses bright colours and glows from afar.
  function stardustCanvas() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), m = S / 2;
    const halo = g.createRadialGradient(m, m, 0, m, m, m);
    halo.addColorStop(0, "rgba(255,236,190,0.9)"); halo.addColorStop(0.3, "rgba(255,120,110,0.45)");
    halo.addColorStop(0.6, "rgba(255,170,80,0.18)"); halo.addColorStop(1, "rgba(255,160,40,0)");
    g.fillStyle = halo; g.fillRect(0, 0, S, S);
    g.lineJoin = "round"; g.lineCap = "round";
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    // box
    rr(30, 56, 68, 52, 7); g.fillStyle = "#ff3b4e"; g.fill(); g.lineWidth = 5; g.strokeStyle = "#fff0d0"; g.stroke();
    // lid
    rr(24, 44, 80, 20, 6); g.fillStyle = "#ff6b78"; g.fill(); g.stroke();
    // ribbon
    g.fillStyle = "#ffd84a"; g.fillRect(m - 7, 44, 14, 64);
    g.fillStyle = "#ffe98a"; g.fillRect(m - 7, 44, 5, 64);
    // bow
    g.fillStyle = "#ffd84a"; g.strokeStyle = "#fff0d0"; g.lineWidth = 4;
    g.beginPath(); g.ellipse(m - 15, 38, 15, 10, -0.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(m + 15, 38, 15, 10, 0.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(m, 42, 6, 0, Math.PI * 2); g.fill();
    // shine
    g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(38, 72); g.lineTo(38, 94); g.stroke();
    return c;
  }

  // Golden Bell: the rare prize (called "horn" inside the code). A gold jingle bell with a red bow and a shine.
  function hornCanvas() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    const glow = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    glow.addColorStop(0, "rgba(255,215,90,0.75)"); glow.addColorStop(1, "rgba(255,190,60,0)");
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    g.lineJoin = "round"; g.lineCap = "round";
    const bell = () => { g.beginPath(); g.moveTo(64, 20); g.bezierCurveTo(30, 20, 36, 62, 22, 92); g.lineTo(106, 92); g.bezierCurveTo(92, 62, 98, 20, 64, 20); g.closePath(); };
    bell(); g.lineWidth = 11; g.strokeStyle = "#3a2203"; g.stroke();
    const grad = g.createLinearGradient(22, 92, 106, 20);
    grad.addColorStop(0, "#b8730f"); grad.addColorStop(0.5, "#ffcf3d"); grad.addColorStop(1, "#fff4c2");
    bell(); g.fillStyle = grad; g.fill();
    g.strokeStyle = "#3a2203"; g.lineWidth = 9; g.beginPath(); g.moveTo(20, 96); g.lineTo(108, 96); g.stroke();
    g.strokeStyle = "#ffcf3d"; g.lineWidth = 4; g.beginPath(); g.moveTo(22, 96); g.lineTo(106, 96); g.stroke();
    g.fillStyle = "#3a2203"; g.beginPath(); g.arc(64, 106, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffcf3d"; g.beginPath(); g.arc(64, 106, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ff3b4e"; g.strokeStyle = "#3a2203"; g.lineWidth = 5;
    g.beginPath(); g.ellipse(48, 18, 14, 8, -0.4, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(80, 18, 14, 8, 0.4, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(64, 20, 6, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(44, 78); g.quadraticCurveTo(46, 50, 56, 36); g.stroke();
    return c;
  }

  // Soft round glow, tinted per power-up so each one shows up from far away
  function glowCanvas() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(0.35, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return c;
  }

  const sfx = name => { if (root.SlipAudio) root.SlipAudio.play(name); };

  // ---------- Pickup system ----------
  // api: { player() -> Vector3, hitOffsetY, boundX, boundY, spawnZ, despawnZ, nova(), sparkle(pos, colorHex) }
  // Does a pickup touch the rocket or its rider this frame? Checked along the pickup's whole move this frame
  // (so fast flying can't skip one), against: a ball at the rocket's middle (as before), the hull from nose to
  // nozzle, and the rider sprite. So Stardust is claimed whether it hits the pilot or the rocket.
  function touches(item, s, prevZ, p, py, B) {
    const ir = item.kind === "power" ? 0.7 : item.kind === "horn" ? 0.65 : 0.6;   // the pickup's own size
    const zlo = Math.min(prevZ, s.z), zhi = Math.max(prevZ, s.z);
    const gapZ = (a, b) => zhi < a ? a - zhi : zlo > b ? zlo - b : 0;   // how far this frame's path misses [a, b] along z
    const dx = s.x - p.x;
    // Middle of the rocket (the old pickup ball)
    const r = item.kind === "power" ? 1.4 : item.kind === "horn" ? 1.45 : 1.2;
    if (Math.hypot(dx, s.y - py, gapZ(p.z, p.z)) < r) return true;
    if (!B) return false;
    // Hull, nose tip to nozzle
    if (Math.hypot(dx, s.y - p.y, gapZ(p.z + B.front, p.z + B.back)) < B.hullR + ir) return true;
    // Rider: the sprite's box above the cockpit
    const ex = Math.max(0, Math.abs(dx) - B.riderHalfW);
    const ey = Math.max(0, s.y - (p.y + B.riderTop), (p.y + B.riderBottom) - s.y);
    return Math.hypot(ex, ey, gapZ(p.z + B.riderZ - 0.3, p.z + B.riderZ + 0.3)) < ir;
  }
  function create(scene, api) {
    const tex = c => new THREE.CanvasTexture(c);
    const symbols = {}, iconUrls = {};
    Object.keys(TYPES).forEach(t => { symbols[t] = tex(iconCanvas(t, false)); iconUrls[t] = iconCanvas(t, true).toDataURL(); });
    const bubbleBacks = {}; Object.keys(TYPES).forEach(t => { bubbleBacks[t] = tex(bubbleCanvas(false, TYPES[t].color)); });
    const bubbleFront = tex(bubbleCanvas(true)), glowTex = tex(glowCanvas());
    const BUBBLE = 3.0, SYMBOL = 2.45, HORN_SIZE = 2.9;
    const DUST_SIZE = 1.5;   // Stardust sprite size up close (it is drawn larger further away, see animate)
    let pops = [];
    const dustTex = tex(stardustCanvas()), hornTex = tex(hornCanvas());

    let items = [];
    const active = {}, activeMax = {};
    let lives = 0, meter = 0, runDust = 0, revive = 0;
    let runPowerups = 0, runHorns = 0, livesUsed = 0;   // counted for quests
    // Streak lives a banked stock from quest streaks, on top of the Stardust lives and the cap.
    // Spent only after the run's Stardust lives are gone; what's left stays in the bank.
    let bankStart = 0, bankLives = 0, bankUsed = 0;
    let nextDust = 0, nextPower = 0, nextHorn = 0;

    // HUD
    const $ = id => document.getElementById(id);
    const hud = { dust: $("dustCount"), bar: $("dustBar"), lives: $("livesCount"), power: $("powerBar"), pop: $("pickupPop"), flash: $("flash") };
    const powerEls = {};
    let popTimer = 0;
    function popup(text, color) {
      hud.pop.textContent = text;
      hud.pop.style.color = color || "#fff";
      hud.pop.style.opacity = 1;
      popTimer = 1.1;
    }

    const spriteOf = (map, size, glow) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false,
        blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
      sp.scale.set(size, size, 1);
      return sp;
    };

    function addItem(kind, type, x, y, z) {
      let sprite, parts = null;
      if (kind === "power") {
        // Power-ups float inside a water bubble: body behind, symbol in the middle, shine in front
        sprite = new THREE.Group();
        parts = { glow: spriteOf(glowTex, BUBBLE * 2.4, true), back: spriteOf(bubbleBacks[type], BUBBLE), icon: spriteOf(symbols[type], SYMBOL), front: spriteOf(bubbleFront, BUBBLE) };
        parts.glow.material.color.set(TYPES[type].color);
        parts.glow.position.z = -0.1; parts.back.position.z = -0.05; parts.front.position.z = 0.05;
        sprite.add(parts.glow, parts.back, parts.icon, parts.front);
      } else {
        sprite = spriteOf(kind === "horn" ? hornTex : dustTex, kind === "horn" ? HORN_SIZE : DUST_SIZE, kind !== "horn");
      }
      sprite.position.set(x, y, z);
      scene.add(sprite);
      const item = { kind, type, sprite, parts, baseY: y, phase: Math.random() * 6, size: kind === "horn" ? HORN_SIZE : DUST_SIZE };
      items.push(item);
      return item;
    }

    function spawnDustPattern() {
      const n = 1;   // one gift at a time: each one is a life
      const x0 = rand(-api.boundX + 0.5, api.boundX - 0.5), y0 = rand(-api.boundY + 0.5, api.boundY - 0.5);
      const shape = Math.floor(Math.random() * 3);   // 0 line, 1 wave, 2 diagonal
      const dx = rand(-0.5, 0.5), dy = rand(-0.4, 0.4);
      for (let i = 0; i < n; i++) {
        let x = x0, y = y0;
        if (shape === 1) { x = x0 + Math.sin(i * 0.7) * 2.2; }
        if (shape === 2) { x = x0 + dx * i; y = y0 + dy * i; }
        x = Math.max(-api.boundX, Math.min(api.boundX, x));
        y = Math.max(-api.boundY, Math.min(api.boundY, y));
        addItem("stardust", null, x, y + api.hitOffsetY, api.spawnZ() - i * 5);
      }
    }

    function onField() { return items.filter(i => i.kind === "power").map(i => i.type); }

    function spawnPower(zoneId) {
      const types = allowedTypes(zoneId, onField());
      if (!types.length) return null;
      const type = pickType(types);
      // Within the central 75% of the flying area, so it's always in view and reachable
      return addItem("power", type, rand(-api.boundX * 0.75, api.boundX * 0.75), rand(-api.boundY * 0.75, api.boundY * 0.75) + api.hitOffsetY, api.spawnZ());
    }

    function addStardust(n) {
      runDust += n;
      meter += n;
      let gained = false;
      while (meter >= P.stardustPerLife && lives < P.maxLives) { meter -= P.stardustPerLife; lives++; gained = true; }
      if (lives >= P.maxLives) meter = Math.min(meter, P.stardustPerLife);
      if (gained) { popup("EXTRA LIFE", "#6ee7a8"); sfx("life"); }
    }

    function activate(type, zoneId, fromMystery) {
      if (type === "mystery") {
        const pool = allowedTypes(zoneId, []).filter(t => t !== "mystery");
        return activate(pickType(pool), zoneId, true);
      }
      const label = (fromMystery ? "MYSTERY: " : "") + TYPES[type].name;
      // Each power-up has its own tone; after a Mystery Box roll, the revealed power's tone follows
      if (fromMystery) { sfx("mystery"); setTimeout(() => sfx(type), 260); } else sfx(type);
      if (type === "nova") { api.nova(); popup(label, TYPES.nova.color); return type; }
      const extending = (active[type] || 0) > 0;
      active[type] = (extending ? active[type] : 0) + TYPES[type].seconds;
      activeMax[type] = active[type];
      popup(label + (extending ? " +" + TYPES[type].seconds + "s" : ""), TYPES[type].color);
      return type;
    }

    function collect(item, zoneId) {
      if (item.kind === "stardust") { sfx("stardust"); addStardust(1); api.sparkle(item.sprite.position, 0xffd27a); }
      else if (item.kind === "horn") { runHorns++; sfx("horn"); popup("GOLDEN BELL +" + root.SlipTraits.BELL_POINTS + " PTS", "#ffd45a"); api.sparkle(item.sprite.position, 0xffd45a); }
      else {
        runPowerups++;
        sfx("bubble");
        activate(item.type, zoneId);
        // The bubble pops: an expanding ring plus a splash of droplets
        const ring = spriteOf(bubbleBacks[item.type], BUBBLE);
        ring.position.copy(item.sprite.position);
        scene.add(ring);
        pops.push({ ring, life: 0.3 });
        api.sparkle(item.sprite.position, 0xbfe8ff);
        api.sparkle(item.sprite.position, parseInt(TYPES[item.type].color.slice(1), 16));
      }
    }

    function removeItem(item) {
      scene.remove(item.sprite);
      item.sprite.traverse(o => { if (o.material) o.material.dispose(); });
    }

    function reset() {
      items.forEach(removeItem);
      items = [];
      pops.forEach(pp => { scene.remove(pp.ring); pp.ring.material.dispose(); });
      pops = [];
      Object.keys(active).forEach(k => { active[k] = 0; });
      lives = 0; meter = 0; runDust = 0; revive = 0;
      runPowerups = 0; runHorns = 0; livesUsed = 0;
      bankLives = bankStart; bankUsed = 0;
      nextDust = P.firstAt; nextPower = P.firstAt + rand(0, 3); nextHorn = P.firstAt + rand(30, 60);
      popTimer = 0; hud.pop.style.opacity = 0;
      updateHud();
    }

    let lastHud = "";
    function updateHud() {
      const key = runDust + "|" + meter + "|" + lives + "|" + bankLives;
      if (key !== lastHud) {
        lastHud = key;
        hud.dust.textContent = lives >= P.maxLives ? "MAX" : String(runDust);
        hud.bar.style.width = (Math.min(1, lives / P.maxLives) * 100) + "%";
        hud.lives.innerHTML = lives + (bankLives > 0 ? ' <span class="bank" title="Streak lives">+' + bankLives + "</span>" : "");
      }
      // Active power-up icons with countdown rings
      ["dash", "magnet", "slow", "radar"].forEach(t => {
        const left = active[t] || 0;
        let el = powerEls[t];
        if (left > 0) {
          if (!el) {
            el = powerEls[t] = document.createElement("div");
            el.className = "pw";
            el.innerHTML = '<img alt=""><span></span>';
            el.querySelector("img").src = iconUrls[t];
            hud.power.appendChild(el);
          }
          const pct = Math.max(0, Math.min(1, left / (activeMax[t] || 1))) * 100;
          el.style.background = "conic-gradient(" + TYPES[t].color + " " + pct + "%, rgba(255,255,255,0.12) 0)";
          el.querySelector("span").textContent = Math.ceil(left) + "s";
        } else if (el) {
          el.remove();
          delete powerEls[t];
        }
      });
    }

    // Keep every pickup moving: bubbles wobble and bob with the symbol swaying inside,
    // Stardust spins and twinkles, Golden Horns sway and pulse
    function animate(item, now, dt) {
      const t = now + item.phase, s = item.sprite;
      if (item.kind === "power") {
        if (!item.homing) s.position.y = item.baseY + Math.sin(t * 2.2) * 0.25;
        const w = Math.sin(t * 4.5) * 0.07, w2 = Math.sin(t * 3.1) * 0.04;
        item.parts.back.scale.set(BUBBLE * (1 + w + w2), BUBBLE * (1 - w + w2), 1);
        item.parts.front.scale.set(BUBBLE * (1 + w + w2), BUBBLE * (1 - w + w2), 1);
        item.parts.icon.material.rotation = Math.sin(t * 1.7) * 0.35;
        item.parts.icon.position.set(Math.sin(t * 1.3) * 0.12, Math.sin(t * 2.6) * 0.1, 0);
        const pulse = SYMBOL * (1 + Math.sin(t * 5) * 0.05);
        item.parts.icon.scale.set(pulse, pulse, 1);
        // Coloured glow pulses; far away the whole bubble is drawn larger so it can be spotted early
        item.parts.glow.material.opacity = 0.8 + Math.sin(t * 3.2) * 0.2;
        if (!item.homing) s.scale.setScalar(1 + Math.min(4, Math.max(0, -s.position.z) / 60));
      } else if (item.kind === "horn") {
        if (!item.homing) s.position.y = item.baseY + Math.sin(t * 2.2) * 0.2;
        // Turns like a spinning coin: narrows to its edge and back
        const pulse = item.size * (1 + Math.sin(t * 4) * 0.06);
        s.scale.set(pulse * (0.3 + 0.7 * Math.abs(Math.cos(t * 2.2))), pulse, 1);
      } else {
        // Stardust: slow spin and a gentle twinkle. Far away it is drawn larger so it can be spotted early;
        // it shrinks back to its normal size as it reaches the rocket.
        const far = 1 + Math.min(3, Math.max(0, -s.position.z) / 100);
        const k = item.size * far * (1 + Math.sin(t * 5) * 0.1);
        s.scale.set(k * (0.55 + 0.45 * Math.abs(Math.cos(t * 3))), k, 1);   // coin-like turn
      }
    }

    // dt: frame time; speed: world speed; t: seconds into the run; zoneId: current zone; playing: run in progress
    function update(dt, speed, t, zoneId, playing) {
      if (playing) {
        Object.keys(active).forEach(k => { if (active[k] > 0) active[k] = Math.max(0, active[k] - dt); });
        if (revive > 0) revive = Math.max(0, revive - dt);
        if (t >= nextDust) { spawnDustPattern(); nextDust = t + rand(9, 15); }
        if (t >= nextPower) { spawnPower(zoneId); nextPower = t + rand(P.powerGapMin, P.powerGapMax); }
        if (t >= nextHorn) { addItem("horn", null, rand(-api.boundX + 0.5, api.boundX - 0.5), rand(-api.boundY + 0.5, api.boundY - 0.5) + api.hitOffsetY, api.spawnZ()); nextHorn = t + rand(80, 140); }
      }
      const p = api.player(), py = p.y + api.hitOffsetY;
      const magnet = playing && (active.magnet || 0) > 0;
      const now = performance.now() / 1000;
      items = items.filter(item => {
        const s = item.sprite.position;
        // Magnet: once caught, a collectible homes in on the rocket instead of flying past with the world
        if (magnet && item.kind !== "power" && !item.homing && s.z > -45 && s.z < 3 && Math.hypot(s.x - p.x, s.y - py) < P.magnetRadius) item.homing = true;
        const prevZ = s.z;
        if (item.homing) {
          const k = Math.min(1, dt * 9);
          s.x += (p.x - s.x) * k; s.y += (py - s.y) * k; s.z += (p.z - s.z) * k;
        } else {
          s.z += speed * dt;
        }
        animate(item, now, dt);
        // Once a missed pickup is past the rocket it fades out, so it doesn't flare up as it passes the camera
        if (!item.homing) {
          const fade = s.z > p.z ? Math.max(0, 1 - (s.z - p.z) / 4) : 1;
          if (fade < 1 || item.faded) {
            item.faded = true;
            item.sprite.traverse(o => { if (o.material) o.material.opacity = Math.min(o.material.opacity, fade); });
          }
        }
        if (playing && touches(item, s, prevZ, p, py, api.body)) { collect(item, zoneId); removeItem(item); return false; }
        if (s.z > api.despawnZ) { removeItem(item); return false; }
        return true;
      });
      pops = pops.filter(pp => {
        pp.life -= dt;
        const k = 1 - Math.max(0, pp.life) / 0.3;
        pp.ring.scale.setScalar(BUBBLE * (1 + k * 0.9));
        pp.ring.material.opacity = 1 - k;
        pp.ring.position.z += speed * dt;
        if (pp.life <= 0) { scene.remove(pp.ring); pp.ring.material.dispose(); return false; }
        return true;
      });
      if (popTimer > 0) { popTimer -= dt; hud.pop.style.opacity = Math.max(0, Math.min(1, popTimer / 0.4)).toFixed(2); }
      updateHud();
    }

    return {
      update, reset, activate: (type, zoneId) => activate(type, zoneId),
      speedFactor() { return ((active.dash || 0) > 0 ? P.dashSpeedMult : 1) * ((active.slow || 0) > 0 ? P.slowSpeedMult : 1); },
      dashing: () => (active.dash || 0) > 0,
      slowed: () => (active.slow || 0) > 0,
      radarOn: () => (active.radar || 0) > 0,
      magnetOn: () => (active.magnet || 0) > 0,
      reviving: () => revive > 0,
      // Used when the rocket hits something it can't smash: spends a life if one is in stock
      tryUseLife() {
        if (lives <= 0 && bankLives <= 0) return false;
        const fromBank = lives <= 0;
        if (fromBank) { bankLives--; bankUsed++; } else lives--;
        livesUsed++;
        sfx("lifeUsed");
        revive = P.reviveSeconds;
        addStardust(0);
        popup(fromBank ? "STREAK LIFE USED" : "LIFE USED", fromBank ? "#ff9a5a" : "#6ee7a8");
        return true;
      },
      stats: () => ({ stardust: runDust, lives, meter, powerups: runPowerups, horns: runHorns, livesUsed, bankLives, bankUsed }),
      // Streak lives available for the next run
      setBank(n) { bankStart = Math.max(0, Math.floor(n) || 0); bankLives = bankStart; bankUsed = 0; updateHud(); },
      // Test hooks
      _debug: {
        items: () => items, active, spawn: (kind, type, x, y, z) => addItem(kind, type, x, y, z),
        addStardust, setNext(d, pw, h) { nextDust = d; nextPower = pw; nextHorn = h; }, spawnPower,
      },
    };
  }

  root.SlipPickups = { create, TYPES, allowedTypes, pickType, icons: { iconCanvas, bubbleCanvas, stardustCanvas, hornCanvas } };
})(window);
