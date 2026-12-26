// Ferrofluid spike model: a JavaScript copy of ferrofluid_spikes.py, function for function. The Python file documents it.
const FF = (() => {
  const MU0 = 4e-7 * Math.PI, G0 = 9.81, J1ZERO = 3.8317, B1 = 0.0889, B2 = 0.0873, {PI, sqrt, hypot, max, min, abs, tanh} = Math;
  const DEFAULTS = {source: 'magnet', B: 30, g: 1, gap: 4, depth: 6, radius: 12, mag_radius: 4.5, mag_len: 3, mag_surface: 320, yoke: false,
    Bsat: 30, rho: 1340, chi0: 1, sigma: 40, rho_above: 0, sudden: false};

  const langevin = x => x < 1e-2 ? x / 3 - x ** 3 / 45 : 1 / tanh(x) - 1 / x;
  const slope = x => { if (x < 1e-2) return 1 / 3 - x * x / 15; const s = x < 300 ? Math.sinh(x) : Infinity; return 1 / (x * x) - 1 / (s * s); };

  function fluidState(B, p) {
    const Ms = p.Bsat * 1e-3 / MU0, a = 3 * p.chi0 / Ms;
    let lo = 0, hi = B / MU0, H;
    for (let i = 0; i < 50; i++) { H = (lo + hi) / 2; if (H + Ms * langevin(a * H) > B / MU0) hi = H; else lo = H; }
    H = max((lo + hi) / 2, 1e-9);
    const x = a * H, M = Ms * langevin(x), r = sqrt((1 + M / H) * (1 + Ms * a * slope(x)));
    const ln = x < 1e-2 ? x * x / 6 : x < 300 ? Math.log(Math.sinh(x) / x) : x - Math.log(2 * x);
    return {H, M, r, pull: MU0 * Ms / a * ln + MU0 * M * M / 2};
  }

  function cel(kc, p, c, s) {
    if (kc === 0) kc = 1e-12;
    let k = abs(kc), pp = p, cc = c, ss = s, em = 1, f, g, q;
    if (p > 0) { pp = sqrt(p); ss = s / pp; }
    else { f = kc * kc; q = 1 - f; g = 1 - pp; f -= pp; q *= ss - c * pp; pp = sqrt(f / g); cc = (c - ss) / g; ss = -q / (g * g * pp) + cc * pp; }
    f = cc; cc += ss / pp; g = k / pp; ss = 2 * (ss + f * g); pp += g; g = em; em += k; let kk = k;
    while (abs(g - k) > g * 1e-8) {
      k = 2 * sqrt(kk); kk = k * em; f = cc; cc += ss / pp; g = kk / pp; ss = 2 * (ss + f * g); pp += g; g = em; em += k;
    }
    return PI / 2 * (ss + cc * em) / (em * (em + pp));
  }

  function magnetBz(r, z, p) {
    const a = p.mag_radius * 1e-3; let L = p.mag_len * 1e-3;
    const Br = 2 * p.mag_surface * 1e-3 * hypot(a, L) / L;
    if (p.yoke) L *= 2;
    const b = L / 2, zc = z + b, gam = (a - r) / (a + r);
    let out = 0;
    for (const [zz, sign] of [[zc + b, 1], [zc - b, -1]]) {
      const den = hypot(zz, r + a); out += sign * zz / den * cel(hypot(zz, a - r) / den, gam * gam, 1, gam);
    }
    return Br / PI * a / (a + r) * out;
  }

  function magnetBr(r, z, p) {
    const a = p.mag_radius * 1e-3; let L = p.mag_len * 1e-3, out = 0;
    const Br = 2 * p.mag_surface * 1e-3 * hypot(a, L) / L;
    if (p.yoke) L *= 2;
    for (const [zz, sign] of [[z + L, 1], [z, -1]]) { const den = hypot(zz, r + a); out += sign * a / den * cel(hypot(zz, a - r) / den, 1, 1, -1); }
    return Br / PI * out;
  }

  function field(r, z, p) {
    if (p.source === 'uniform') return [p.B * 1e-3, 0];
    const e = 2e-5, up = magnetBz(r, z + e, p), dn = magnetBz(r, z - e, p), B = (up + dn) / 2;
    return [max(abs(B), 1e-9), (B >= 0 ? 1 : -1) * (up - dn) / (2 * e)];
  }

  function tridiag(a, b, c, d) {
    const n = b.length, cp = Array(n).fill(0), dp = Array(n).fill(0);
    cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0];
    for (let i = 1; i < n; i++) { const m = b[i] - a[i] * cp[i - 1]; cp[i] = c[i] / m; dp[i] = (d[i] - a[i] * dp[i - 1]) / m; }
    for (let i = n - 2; i >= 0; i--) dp[i] -= cp[i] * dp[i + 1];
    return dp;
  }

  function restShape(p, n = 48) {
    const R = p.radius * 1e-3, d = p.depth * 1e-3, gap = p.gap * 1e-3, dr = R / n, r = Array.from({length: n}, (_, i) => (i + 0.5) * dr);
    let h = Array(n).fill(0), ok = false;
    if (p.source === 'uniform') return {r, h, ok: true};
    const sig = p.sigma * 1e-3, w = (p.rho - p.rho_above) * G0 * p.g, t0 = min(2e-4, d / 5), wall = 200 * t0 ** 3;
    for (let turn = 0; turn < 260; turn++) {
      const lo = Array(n).fill(0), di = Array(n).fill(0), up = Array(n).fill(0), rhs = Array(n).fill(0), c = [];
      for (let i = 0; i < n - 1; i++) { const s = (h[i + 1] - h[i]) / dr; c.push(sig * (i + 1) * dr / sqrt(1 + s * s) / dr); }
      for (let i = 0; i < n; i++) {
        const t = d + h[i], [B, dB] = field(r[i], gap + t, p), {M, pull} = fluidState(B, p), v = r[i] * dr;
        let res = v * (w * h[i] - pull - wall / t ** 3);
        di[i] = max(v * (w - M * dB + 3 * wall / t ** 4), v);
        if (i > 0) { res += c[i - 1] * (h[i] - h[i - 1]); lo[i] = -c[i - 1]; di[i] += c[i - 1]; }
        if (i < n - 1) { res -= c[i] * (h[i + 1] - h[i]); up[i] = -c[i]; di[i] += c[i]; }
        rhs[i] = -res;
      }
      const x = tridiag(lo, di, up, rhs), y = tridiag(lo, di, up, r.map(v => v * dr));
      let vol = 0, rx = 0, ry = 0;
      for (let i = 0; i < n; i++) { vol += r[i] * h[i]; rx += r[i] * x[i]; ry += r[i] * y[i]; }
      const lam = -(vol + rx) / ry, step = x.map((v, i) => v + lam * y[i]);
      const big = max(...step.map(abs));
      let f = min(turn < 60 ? 1 : turn < 140 ? 0.4 : 0.15, 2e-3 / max(big, 1e-12));
      step.forEach((s, i) => { if (s < 0) f = min(f, 0.6 * (d + h[i]) / -s); });
      h = h.map((v, i) => v + f * step[i]);
      if (big < 1e-8) { ok = true; break; }
    }
    return {r, h, ok};
  }

  function golden(f, a, b) {
    const q = (sqrt(5) - 1) / 2; let c = b - q * (b - a), d = a + q * (b - a), fc = f(c), fd = f(d);
    for (let i = 0; i < 40; i++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - q * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + q * (b - a); fd = f(d); }
    }
    return (a + b) / 2;
  }

  function liftTerm(M, r, thick) {
    const P = MU0 * M * M;
    return k => { const t = tanh(min(k * thick, 50)), T = (r * t + 1) / (r + t); return P * k * r * T / (1 + r * T); };
  }

  function stability(B, dB, thick, p) {
    const {M, r} = fluidState(B, p), G = max((p.rho - p.rho_above) * G0 * p.g - M * dB, 1e-3), sig = p.sigma * 1e-3, P = MU0 * M * M;
    const kmin = J1ZERO / (p.radius * 1e-3), lift = liftTerm(M, r, thick);
    const score = k => lift(k) / (G + sig * k * k);
    const rate2 = k => (lift(k) - G - sig * k * k) * k * tanh(min(k * thick, 50)) / (p.rho + p.rho_above);
    const kc = sqrt(G / sig), k = golden(score, max(kmin, kc / 3), max(kmin * 1.0001, kc * 3)), S = score(k);
    let kf = k;
    if (S > 1) kf = max(golden(rate2, k, max(k * 1.001, P / sig)), kmin);
    return {S, k: p.sudden ? kf : k, G, rate: sqrt(max(rate2(kf), 0))};
  }

  function thresholdB(p, thick = p.depth * 1e-3) {
    const u = {...p, source: 'uniform', sudden: false}; let lo = 0, hi = 1000;
    if (stability(hi * 1e-3, 0, thick, u).S < 1) return null;
    for (let i = 0; i < 45; i++) { const m = (lo + hi) / 2; if (stability(m * 1e-3, 0, thick, u).S > 1) hi = m; else lo = m; }
    return hi;
  }

  const wavelengthFree = p => { const w = (p.rho - p.rho_above) * G0 * p.g; return w > 0 ? 2e3 * PI * sqrt(p.sigma * 1e-3 / w) : Infinity; };
  const spikeHeight = (eps, k) => { const e = max(eps, 0); return (B2 * (1 + e) + sqrt((B2 * (1 + e)) ** 2 + 4 * e * B1)) / (2 * B1) / k; };

  function predict(kw) {
    const p = {...DEFAULTS, ...kw}, d = p.depth * 1e-3, gap = p.gap * 1e-3, R = p.radius * 1e-3;
    const {r, h, ok} = restShape(p), n = r.length, dr = R / n;
    const prof = r.map((ri, i) => { const [B, dB] = field(ri, gap + d + h[i], p); 
      const s = (h[min(i + 1, n - 1)] - h[max(i - 1, 0)]) / dr / (i > 0 && i < n - 1 ? 2 : 1);
      const level = abs(s) < 1 && (p.source === 'uniform' || abs(magnetBr(ri, gap + d + h[i], p)) < B);
      return {r: ri, h: h[i], B, level, ...stability(B, dB, d + h[i], p)}; });
    const film = max(2 * min(2e-4, d / 5), d > 1.5e-3 ? 3e-4 : 0), usable = q => q.level && d + q.h > film, wet = prof.filter(usable), hot = wet.filter(q => q.S > 1);
    const at = (wet.length ? wet : prof.slice(0, 1)).reduce((a, q) => q.S > a.S ? q : a);
    const out = {params: p, profile: prof, converged: ok, spikes: [], count: 0, height: 0, B_surface: prof[0].B * 1e3, S: at.S,
      G_eff: prof[0].G / ((p.rho - p.rho_above) * G0), wavelength: 2e3 * PI / prof[0].k, spacing: null, density: null, grow_time: null, hot_radius: 0,
      capped: false, extrapolated: false, dry: min(...h.map(v => d + v)) < film};
    if (!hot.length) return out;
    let area = 0, dens = 0;
    for (const q of hot) { area += q.r * dr; dens += q.r * dr * sqrt(3) / 2 * (q.k / (2 * PI)) ** 2; }
    dens /= area;
    const a = sqrt(2 / (sqrt(3) * dens)), near = rr => prof[min(Math.trunc(rr / dr), n - 1)];
    const isHot = rr => { const q = near(rr); return q.S > 1 && usable(q); };
    let pts = []; const m = Math.trunc(2 * R / a) + 2;
    for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) {
      const x = a * (i + j / 2), y = a * j * sqrt(3) / 2, rr = hypot(x, y);
      if ((rr <= R - a / 2 + 1e-9 || rr < 1e-12) && isHot(rr)) pts.push([x, y]);
    }
    if (!pts.length) {
      const q = hot.reduce((a, q) => q.S > a.S ? q : a), c = max(1, Math.trunc(2 * PI * q.r / a));
      pts = Array.from({length: c}, (_, i) => [q.r * Math.cos(2 * PI * i / c), q.r * Math.sin(2 * PI * i / c)]);
    }
    for (const [x, y] of pts) {
      const q = near(hypot(x, y)), cap = 2 * (d + q.h); let A = spikeHeight(q.S - 1, q.k);
      if (A > cap) { A = cap; out.capped = true; }
      if (q.S > 1.45) out.extrapolated = true;
      out.spikes.push([x * 1e3, y * 1e3, A * 1e3]);
    }
    const rate = max(...hot.map(q => q.rate));
    return Object.assign(out, {count: pts.length, height: max(...out.spikes.map(s => s[2])), spacing: a * 1e3, wavelength: a * 1e3 * sqrt(3) / 2,
      density: dens * 1e-4, grow_time: rate > 0 ? 1 / rate : null, hot_radius: max(...hot.map(q => q.r)) * 1e3});
  }
  return {MU0, G0, DEFAULTS, fluidState, magnetBz, magnetBr, field, restShape, stability, liftTerm, thresholdB, wavelengthFree, spikeHeight, predict};
})();
if (typeof module !== 'undefined') module.exports = FF;
