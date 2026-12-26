/* Spinning sealed dish for the Centrifuge Lab.
   A liquid of volume V in a closed cylinder (radius R, inner height H) turning at a steady rate under gravity g.
   In steady rotation the free surface is a surface of constant pressure:  z(r) = z0 + w^2 r^2 / (2 g),
   cut off by the floor (z = 0) and the lid (z = H). z0 follows from the liquid volume. With no gravity the
   surface is a cylinder around the axis. Surface tension, the oil layer and the foam beads are left out.
   Plain script: defines window.SpinDish (or module.exports under node). */
(function (root) {
  'use strict';
  const G0 = 9.80665, PI = Math.PI;
  const DISH = { R: 0.040, H: 0.022, V: 80e-6 };       // flight dish: 80 mm inside diameter, 80 mL; H fitted (see the page notes)
  /* liquid volume under the clipped paraboloid */
  function vol(z0, k, R, H) { const R2 = R * R, a = Math.min(Math.max(-z0 / k, 0), R2), b = Math.min(Math.max((H - z0) / k, a), R2); return PI * (z0 * (b - a) + k * (b * b - a * a) / 2 + H * (R2 - b)); }
  /* shape for spin (rpm), gravity (in g, may be slightly negative), volume V (m^3) */
  function shape(rpm, g, V, R, H) {
    R = R || DISH.R; H = H || DISH.H; V = V == null ? DISH.V : V; const w = rpm * 2 * PI / 60, full = PI * R * R * H, flip = g < 0, ga = Math.abs(g) * G0, o = { R, H, V, w, flip, rb: 0, rt: R, kind: 'flat', z0: V / (PI * R * R), k: 0 };
    V = Math.min(V, full * 0.999);
    if (ga < 1e-4 * G0 && w < 0.05) { o.kind = 'adrift'; return o; }
    if (ga < 1e-4 * G0) { o.kind = 'cyl'; o.rb = o.rt = R * Math.sqrt(1 - V / full); o.z0 = -Infinity; return o; }
    if (w < 1e-6) return o;
    const k = w * w / (2 * ga); let lo = -k * R * R - H, hi = H; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; vol(m, k, R, H) < V ? lo = m : hi = m; }
    const z0 = (lo + hi) / 2; o.z0 = z0; o.k = k; o.kind = 'par'; o.rb = z0 < 0 ? Math.min(R, Math.sqrt(-z0 / k)) : 0; o.rt = Math.min(R, Math.sqrt(Math.max(0, (H - z0) / k))); return o;
  }
  /* liquid surface height at radius r (0 where the floor is dry, H where the liquid reaches the lid) */
  function height(o, r) { if (o.kind === 'cyl') return r < o.rb ? 0 : o.H; if (o.kind !== 'par') return o.z0; return Math.min(o.H, Math.max(0, o.z0 + o.k * r * r)); }
  /* slowest spin (rpm) that dries the middle of the floor at gravity g */
  function threshold(g, V, R, H) { if (g <= 1e-4) return 0; let lo = 0, hi = 3000; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; shape(m, g, V, R, H).rb > 0 ? hi = m : lo = m; } return hi; }
  const pull = (rpm, R) => Math.pow(rpm * 2 * PI / 60, 2) * (R || DISH.R) / G0;
  const api = { DISH, shape, height, threshold, pull, G0 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SpinDish = api;
})(typeof window !== 'undefined' ? window : globalThis);
