/*
 * Slipstar shared configuration.
 * Loaded by the browser (as window.SlipConfig) and by the server and scripts (require).
 *
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SlipConfig = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    // Shared game tuning. The server uses the speed values to bound what distance is possible.
    game: {
      unitsPerMeter: 2,
      baseSpeed: 40,
      // Speed rises quickly to rampSpeed, then keeps rising for the rest of the run, more slowly the
      // further you go: speed = rampSpeed + lateGrowth * sqrt(meters past the ramp). See traits.speedAt.
      speedPerMeter: 0.015,  // a gentle ramp: about 2 minutes to reach rampSpeed
      rampSpeed: 90,
      lateGrowth: 0.15,
      // The run is split into zones that repeat in this order (loop after Milky Way).
      // Zone lengths grow: 2, 4, 8, 14, 22, 32, 44 ... minutes, i.e. length(k) = first + growth * k(k+1)/2
      // for the k-th zone of the run (k = 0, 1, 2 ...). Times are converted to distance with the speed curve.
      // Pickups (js/pickups.js). The server uses the Dash values to bound possible distance.
      pickups: {
        firstAt: 10,            // seconds into a run before anything spawns
        powerGapMin: 12, powerGapMax: 18,   // seconds between power-ups
        dashSeconds: 0, dashSpeedMult: 1,   // no speed-ups: the server's distance limit reads these
        shieldSeconds: 15,
        magnetSeconds: 10, tinyScale: 0.6,
        slowSeconds: 6, slowSpeedMult: 0.6,
        radarSeconds: 12,
        stardustPerLife: 1, maxLives: 3, hornStardust: 0,   // 1 gift = 1 extra life; a Golden Bell gives points (200) instead, see traits.js
        reviveSeconds: 2,
      },
      zoneFirstMinutes: 2,
      zoneGrowthMinutes: 2,
      zones: [
        { id: "outer", name: "North Pole Sky" },
        { id: "belt", name: "Snowball Belt" },
        { id: "drift", name: "Blizzard Drift" },
        { id: "deep", name: "Midnight Frost" },
        { id: "milky", name: "Candy Cane Way" },
      ],
    },

    leaderboard: {
      apiBase: "/api",
      // One entry per pilot name, ranked by best distance
      rankBy: "player",
      size: 50,
    },
  };
});
