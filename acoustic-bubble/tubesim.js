/* TubeSim in the browser.
   The reduced-order model exported from tubesim (rom.json): for each azimuthal harmonic n the coupled
   water + acrylic + cap system reduces to (Ar - w^2 Br) y = rr with 9 to 15 unknowns, and the water pressure
   on an (r, z) grid is P y. This file solves those systems, adds the Dayton BCT-3 transducer model and the
   bubble response (linearised Rayleigh-Plesset with Prosperetti's thermal stiffness), and returns the
   pressure and the time-averaged (primary Bjerknes) force on a bubble in the plane through the transducer.
   Plain script: defines window.TubeSim (or module.exports under node). */
(function (root) {
  'use strict';
  const PI = Math.PI;
  const WATER = { rho: 998.2, c: 1481, mu: 1.0e-3, sigma: 0.0728 };
  const AIR = { p0: 101325, gamma: 1.4, D: 2.0e-5 };

  /* complex linear solve, Gaussian elimination with partial pivoting. A is n x n row-major (re, im). */
  function solveC(n, Are, Aim, bre, bim) {
    const ar = Float64Array.from(Are), ai = Float64Array.from(Aim), xr = Float64Array.from(bre), xi = Float64Array.from(bim);
    for (let c = 0; c < n; c++) {
      let p = c, best = 0;
      for (let r = c; r < n; r++) { const m = Math.hypot(ar[r * n + c], ai[r * n + c]); if (m > best) { best = m; p = r; } }
      if (p !== c) {
        for (let k = 0; k < n; k++) { let t = ar[c * n + k]; ar[c * n + k] = ar[p * n + k]; ar[p * n + k] = t; t = ai[c * n + k]; ai[c * n + k] = ai[p * n + k]; ai[p * n + k] = t; }
        let t = xr[c]; xr[c] = xr[p]; xr[p] = t; t = xi[c]; xi[c] = xi[p]; xi[p] = t;
      }
      const pr = ar[c * n + c], pi = ai[c * n + c], d = pr * pr + pi * pi;
      for (let r = c + 1; r < n; r++) {
        const qr = ar[r * n + c], qi = ai[r * n + c];
        if (qr === 0 && qi === 0) continue;
        const fr = (qr * pr + qi * pi) / d, fi = (qi * pr - qr * pi) / d;
        for (let k = c; k < n; k++) { const ur = ar[c * n + k], ui = ai[c * n + k]; ar[r * n + k] -= fr * ur - fi * ui; ai[r * n + k] -= fr * ui + fi * ur; }
        xr[r] -= fr * xr[c] - fi * xi[c]; xi[r] -= fr * xi[c] + fi * xr[c];
      }
    }
    for (let r = n - 1; r >= 0; r--) {
      let sr = xr[r], si = xi[r];
      for (let k = r + 1; k < n; k++) { sr -= ar[r * n + k] * xr[k] - ai[r * n + k] * xi[k]; si -= ar[r * n + k] * xi[k] + ai[r * n + k] * xr[k]; }
      const pr = ar[r * n + r], pi = ai[r * n + r], d = pr * pr + pi * pi;
      xr[r] = (sr * pr + si * pi) / d; xi[r] = (si * pr - sr * pi) / d;
    }
    return [xr, xi];
  }

  function b64f32(s) {
    const b = (typeof atob === 'function') ? atob(s) : Buffer.from(s, 'base64').toString('binary');
    const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return new Float32Array(u.buffer);
  }

  /* ---- bubble ---- */
  /* D(w) of the linear bubble equation, complex. Re D > 0 below the bubble's resonance. */
  function bubbleD(R0, f) {
    const w = 2 * PI * f, chi = AIR.D / (w * R0 * R0);
    // y = sqrt(i / chi) = s (1 + i), s = sqrt(1 / (2 chi)); coth(y) = 1 / tanh(y)
    const s = Math.sqrt(1 / (2 * chi));
    let tr, ti;
    if (s > 18) { tr = 1; ti = 0; } else { const dn = Math.cosh(2 * s) + Math.cos(2 * s); tr = Math.sinh(2 * s) / dn; ti = Math.sin(2 * s) / dn; }
    const td = tr * tr + ti * ti;                       // y / tanh(y) - 1
    const ir = (s * tr + s * ti) / td - 1, ii = (s * tr - s * ti) / td;
    // phi = 3 gamma / (1 - 3 (gamma - 1) i chi inner)
    const k3 = 3 * (AIR.gamma - 1) * chi, dr = 1 + k3 * ii, di = -k3 * ir, dd = dr * dr + di * di;
    const phr = 3 * AIR.gamma * dr / dd, phi = -3 * AIR.gamma * di / dd;
    const pg = AIR.p0 + 2 * WATER.sigma / R0, m = WATER.rho * R0 * R0;
    return [(phr * pg - 2 * WATER.sigma / R0) / m - w * w, phi * pg / m + w * 4 * WATER.mu / m + w * w * w * R0 / WATER.c];
  }
  function bubbleResonance(R0) {
    const pg = AIR.p0 + 2 * WATER.sigma / R0;
    const f0 = Math.sqrt((3 * AIR.gamma * pg - 2 * WATER.sigma / R0) / (WATER.rho * R0 * R0)) / (2 * PI);
    let lo = 0.5 * f0, hi = 1.5 * f0;
    for (let i = 0; i < 50; i++) { const mid = 0.5 * (lo + hi); if (bubbleD(R0, mid)[0] > 0) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  }
  /* steady speed (m/s) of a bubble pushed by force F (N): rigid-sphere drag (Schiller-Naumann), which suits
     small bubbles in water with surfactant; capped by the wobbling-bubble limit of Mendelson for large ones. */
  function driftSpeed(F, R0, gEff) {
    const d = 2 * R0, a = 3 * PI * WATER.mu * d; let U = F / a;
    for (let i = 0; i < 30; i++) { const Re = WATER.rho * U * d / WATER.mu; U = 0.5 * U + 0.5 * F / (a * (1 + 0.15 * Math.pow(Re, 0.687))); }
    if (gEff > 0) U = Math.min(U, Math.sqrt(2 * WATER.sigma / (WATER.rho * d) + gEff * d / 2));
    return U;
  }

  /* ---- tube ---- */
  class Tube {
    constructor(rom) {
      this.g = rom.geom; this.nr = rom.nr; this.nz = rom.nz; this.tx = Object.assign({}, rom.tx); this.band = rom.band;
      this.harm = rom.harm.map(h => ({ n: h.n, k: h.k, norm: h.norm, Ar: [Float64Array.from(h.Ar_re), Float64Array.from(h.Ar_im)], Br: [Float64Array.from(h.Br_re), Float64Array.from(h.Br_im)], rr: [Float64Array.from(h.rr_re), Float64Array.from(h.rr_im)], g: Float64Array.from(h.g), P: b64f32(h.P) }));
      this.nx = 2 * this.nr - 1; this.dx = this.g.r_in / (this.nr - 1); this.dz = this.g.length / (this.nz - 1);
      this._c = new Map();
    }
    /* reduced coefficients of every harmonic for a unit contact force */
    coeffs(f) {
      const key = Math.round(f * 1000); let v = this._c.get(key); if (v) return v;
      if (this._c.size > 1500) this._c.clear();
      const w2 = (2 * PI * f) ** 2;
      v = this.harm.map(h => { const m = h.k * h.k, re = new Float64Array(m), im = new Float64Array(m); for (let i = 0; i < m; i++) { re[i] = h.Ar[0][i] - w2 * h.Br[0][i]; im[i] = h.Ar[1][i] - w2 * h.Br[1][i]; } return solveC(h.k, re, im, h.rr[0], h.rr[1]); });
      this._c.set(key, v); return v;
    }
    /* contact compliance H (m/N), complex */
    compliance(f) {
      const ys = this.coeffs(f); let re = 0, im = 0;
      this.harm.forEach((h, j) => { let a = 0, b = 0; for (let i = 0; i < h.k; i++) { a += h.g[i] * ys[j][0][i]; b += h.g[i] * ys[j][1][i]; } re += h.norm * a; im += h.norm * b; });
      return [re, im];
    }
    /* force on the tube (N, complex) for a peak drive voltage: BCT-3 with housing mass and soft pad */
    force(f, volts) {
      const t = this.tx, w = 2 * PI * f, [Hr, Hi] = this.compliance(f), w2 = w * w;
      const A = [new Float64Array(16), new Float64Array(16)], set = (r, c, a, b) => { A[0][r * 4 + c] = a; A[1][r * 4 + c] = b || 0; };
      const kpr = t.pad_k, kpi = t.pad_k * t.pad_loss;
      set(0, 0, -Hr * w2 * t.mh, -Hi * w2 * t.mh); set(0, 1, -Hr * w2 * t.Mms, -Hi * w2 * t.Mms); set(0, 2, 1);
      set(1, 0, w2 * t.mh - kpr, -kpi); set(1, 1, w2 * t.Mms); set(1, 2, kpr, kpi);
      set(2, 0, -t.k, -w * t.r); set(2, 1, t.k - w2 * t.Mms, w * t.r); set(2, 3, -t.BL);
      set(3, 0, 0, -w * t.BL); set(3, 1, 0, w * t.BL); set(3, 3, t.Re, w * t.Le);
      const [xr, xi] = solveC(4, A[0], A[1], [0, 0, 0, volts], [0, 0, 0, 0]);
      return [w2 * (t.mh * xr[0] + t.Mms * xr[1]), w2 * (t.mh * xi[0] + t.Mms * xi[1])];
    }
    /* per-harmonic pressure p_n on the (r, z) grid for a peak drive voltage: [n][2] Float64Array(nr*nz) */
    harmonics(f, volts) {
      const ys = this.coeffs(f), [Fr, Fi] = this.force(f, volts), N = this.nr * this.nz;
      return this.harm.map((h, j) => {
        const re = new Float64Array(N), im = new Float64Array(N), yr = new Float64Array(h.k), yi = new Float64Array(h.k);
        for (let i = 0; i < h.k; i++) { yr[i] = ys[j][0][i] * Fr - ys[j][1][i] * Fi; yi[i] = ys[j][0][i] * Fi + ys[j][1][i] * Fr; }
        for (let q = 0; q < N; q++) { let a = 0, b = 0; const o = q * h.k; for (let i = 0; i < h.k; i++) { const p = h.P[o + i]; a += p * yr[i]; b += p * yi[i]; } re[q] = a; im[q] = b; }
        return [re, im];
      });
    }
    /* complex pressure on the plane through the contact line. Index [ix * nz + iz], ix = 0 is the wall far
       from the transducer (x = -r_in), ix = nx - 1 the wall at the transducer (x = +r_in). */
    slice(f, volts) {
      const pn = this.harmonics(f, volts), nx = this.nx, nz = this.nz, nr = this.nr, re = new Float64Array(nx * nz), im = new Float64Array(nx * nz);
      for (let ix = 0; ix < nx; ix++) {
        const ir = Math.abs(ix - (nr - 1)), far = ix < nr - 1;
        for (let n = 0; n < pn.length; n++) { const s = far && (n & 1) ? -1 : 1, a = pn[n][0], b = pn[n][1]; for (let iz = 0; iz < nz; iz++) { re[ix * nz + iz] += s * a[ir * nz + iz]; im[ix * nz + iz] += s * b[ir * nz + iz]; } }
      }
      return [re, im];
    }
    /* complex pressure on the circular cross-section at axial index iz: grid of nr radii by nth angles */
    cross(f, volts, iz, nth) {
      const pn = this.harmonics(f, volts), nr = this.nr, re = new Float64Array(nr * nth), im = new Float64Array(nr * nth);
      for (let n = 0; n < pn.length; n++) for (let j = 0; j < nth; j++) { const c = Math.cos(n * 2 * PI * j / nth); for (let i = 0; i < nr; i++) { re[i * nth + j] += c * pn[n][0][i * this.nz + iz]; im[i * nth + j] += c * pn[n][1][i * this.nz + iz]; } }
      return [re, im];
    }
    /* Time-averaged field for a set of tones [{f, v}] and a bubble radius R0 (m):
       rms pressure (Pa) and force components (N) on the slice grid. Fx is across the bore (+ toward the
       transducer), Fz along the vial. */
    field(tones, R0) {
      const nx = this.nx, nz = this.nz, N = nx * nz, ms = new Float64Array(N), Fx = new Float64Array(N), Fz = new Float64Array(N), parts = [];
      for (const t of tones) {
        if (!(t.v > 0)) continue;
        const [re, im] = this.slice(t.f, t.v), [Dr, Di] = bubbleD(R0, t.f), dd = Dr * Dr + Di * Di, pref = 2 * PI * R0 / WATER.rho;
        parts.push({ f: t.f, re, im, below: Dr > 0 });
        for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
          const q = ix * nz + iz, a = re[q], b = im[q]; ms[q] += 0.5 * (a * a + b * b);
          const x0 = Math.max(ix - 1, 0), x1 = Math.min(ix + 1, nx - 1), z0 = Math.max(iz - 1, 0), z1 = Math.min(iz + 1, nz - 1);
          const gxr = (re[x1 * nz + iz] - re[x0 * nz + iz]) / ((x1 - x0) * this.dx), gxi = (im[x1 * nz + iz] - im[x0 * nz + iz]) / ((x1 - x0) * this.dx);
          const gzr = (re[ix * nz + z1] - re[ix * nz + z0]) / ((z1 - z0) * this.dz), gzi = (im[ix * nz + z1] - im[ix * nz + z0]) / ((z1 - z0) * this.dz);
          // Re[p conj(g) / D]
          let ur = a * gxr + b * gxi, ui = b * gxr - a * gxi; Fx[q] += pref * (ur * Dr + ui * Di) / dd;
          ur = a * gzr + b * gzi; ui = b * gzr - a * gzi; Fz[q] += pref * (ur * Dr + ui * Di) / dd;
        }
      }
      let pmax = 0, fmax = 0, fxmax = 0;
      const rms = new Float64Array(N);
      for (let q = 0; q < N; q++) { rms[q] = Math.sqrt(ms[q]); pmax = Math.max(pmax, rms[q]); fmax = Math.max(fmax, Math.hypot(Fx[q], Fz[q])); fxmax = Math.max(fxmax, Math.abs(Fx[q])); }
      return { rms, Fx, Fz, pmax, fmax, fxmax, parts, nx, nz };
    }
    /* bilinear sample of a slice-grid array at x (m, + toward the transducer) and z (m) */
    sample(A, x, z) {
      const nx = this.nx, nz = this.nz; let u = (x + this.g.r_in) / this.dx, v = z / this.dz;
      u = Math.min(Math.max(u, 0), nx - 1.0001); v = Math.min(Math.max(v, 0), nz - 1.0001);
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      return (1 - a) * ((1 - b) * A[i * nz + j] + b * A[i * nz + j + 1]) + a * ((1 - b) * A[(i + 1) * nz + j] + b * A[(i + 1) * nz + j + 1]);
    }
  }
  /* weight of the water a bubble displaces per g (N per g) */
  const buoyPerG = R0 => WATER.rho * 4 / 3 * PI * R0 ** 3 * 9.80665;
  const api = { Tube, bubbleD, bubbleResonance, driftSpeed, buoyPerG, WATER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TubeSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
