/* Thin-cell convection model for the Convection Lab.
   Water between two plates a few millimetres apart, heated by a short wire near the bottom.
   Gap-averaged Boussinesq flow in vorticity and stream function form on a 1 mm grid:

     d(omega)/dt + u.grad(omega) = nu lap(omega) - omega / tau_f + beta g0 (Jz dT/dx + Jx dT/dz)
     dT/dt + u.grad(T)           = alpha lap(T) - T / tau_w + S
     lap(psi) = -omega,  u = d(psi)/dz,  w = -d(psi)/dx

   tau_f = d^2 / (pi^2 nu) is the time the plates take to stop the flow (slowest mode across the gap),
   tau_w the time for heat to leak into the plates, S the heating in the cells around the wire.
   x runs left to right, z upward; T is the temperature above the starting temperature.
   Plain script: defines window.ConvSim (or module.exports under node). */
(function (root) {
  'use strict';
  const G0 = 9.80665, PI = Math.PI;
  const WATER = { nu: 0.89e-6, alpha: 1.43e-7, beta: 2.57e-4, rho: 997, cp: 4180 };   // 25 C
  class Cell {
    constructor(o) {
      o = o || {};
      this.dx = 1e-3; this.nx = 45; this.nz = 97;                 // nodes: 44 mm by 96 mm of water
      this.W = (this.nx - 1) * this.dx; this.H = (this.nz - 1) * this.dx;
      this.hz0 = 8; this.hz1 = 10; this.hx0 = 15; this.hx1 = 30;   // heater nodes: 15 mm wide, 8 to 10 mm above the floor
      this.gap = o.gap || 5e-3; this.power = o.power == null ? 3 : o.power; this.eff = o.eff == null ? 0.02 : o.eff; this.visc = o.visc || 1; this.tauW = o.tauW || 90;
      const N = this.nx * this.nz; this.om = new Float32Array(N); this.T = new Float32Array(N); this.psi = new Float32Array(N); this.u = new Float32Array(N); this.w = new Float32Array(N); this.a = new Float32Array(N); this.b = new Float32Array(N); this.t = 0;
    }
    get nu() { return WATER.nu * this.visc; }
    get tauF() { return this.gap * this.gap / (PI * PI * this.nu); }
    reset() { this.om.fill(0); this.T.fill(0); this.psi.fill(0); this.u.fill(0); this.w.fill(0); this.t = 0; }
    state() { return { om: this.om.slice(), T: this.T.slice(), psi: this.psi.slice(), t: this.t }; }
    restore(s) { this.om.set(s.om); this.T.set(s.T); this.psi.set(s.psi); this.t = s.t; this.velocity(); }
    velocity() { const nx = this.nx, nz = this.nz, p = this.psi, h = 1 / (2 * this.dx); for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i; this.u[q] = (p[q + nx] - p[q - nx]) * h; this.w[q] = -(p[q + 1] - p[q - 1]) * h; } }
    sample(A, x, z) { const nx = this.nx; x = Math.min(Math.max(x, 0), nx - 1.001); z = Math.min(Math.max(z, 0), this.nz - 1.001); const i = x | 0, k = z | 0, a = x - i, b = z - k, q = k * nx + i; return (1 - b) * ((1 - a) * A[q] + a * A[q + 1]) + b * ((1 - a) * A[q + nx] + a * A[q + nx + 1]); }
    /* one step of dt seconds with vertical gravity jz and forward acceleration jx (both in g; forward is image left) */
    step(dt, jz, jx) {
      const nx = this.nx, nz = this.nz, dx = this.dx, om = this.om, T = this.T, a = this.a, b = this.b, u = this.u, w = this.w, nu = this.nu, al = WATER.alpha, s = dt / dx;
      // semi-Lagrangian advection of vorticity and temperature
      for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i, x = i - u[q] * s, z = k - w[q] * s; a[q] = this.sample(om, x, z); b[q] = this.sample(T, x, z); }
      for (let i = 0; i < nx; i++) { b[i] = b[nx + i]; b[(nz - 1) * nx + i] = b[(nz - 2) * nx + i]; a[i] = 0; a[(nz - 1) * nx + i] = 0; }
      for (let k = 0; k < nz; k++) { b[k * nx] = b[k * nx + 1]; b[k * nx + nx - 1] = b[k * nx + nx - 2]; a[k * nx] = 0; a[k * nx + nx - 1] = 0; }
      // heating, leak to the plates, conduction; buoyancy torque, viscosity, drag from the plates
      const S = this.eff * this.power / (WATER.rho * WATER.cp * (this.hx1 - this.hx0) * dx * (this.hz1 - this.hz0 + 1) * dx * this.gap), kT = al * dt / (dx * dx), kO = nu * dt / (dx * dx), bg = WATER.beta * G0 * dt / (2 * dx), fr = 1 / (1 + dt / this.tauF), lk = 1 / (1 + dt / this.tauW);
      for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
        const q = k * nx + i, heat = (k >= this.hz0 && k <= this.hz1 && i >= this.hx0 && i < this.hx1) ? S * dt : 0;
        T[q] = (b[q] + kT * (b[q + 1] + b[q - 1] + b[q + nx] + b[q - nx] - 4 * b[q]) + heat) * lk;
        om[q] = (a[q] + kO * (a[q + 1] + a[q - 1] + a[q + nx] + a[q - nx] - 4 * a[q]) + bg * (jz * (b[q + 1] - b[q - 1]) + jx * (b[q + nx] - b[q - nx]))) * fr;
      }
      for (let i = 0; i < nx; i++) { T[i] = T[nx + i]; T[(nz - 1) * nx + i] = T[(nz - 2) * nx + i]; }
      for (let k = 0; k < nz; k++) { T[k * nx] = T[k * nx + 1]; T[k * nx + nx - 1] = T[k * nx + nx - 2]; }
      // stream function: successive over-relaxation from the previous solution
      const p = this.psi, h2 = dx * dx, wr = 1.88;
      for (let it = 0; it < 40; it++) for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i; p[q] += wr * (0.25 * (p[q + 1] + p[q - 1] + p[q + nx] + p[q - nx] + h2 * om[q]) - p[q]); }
      this.velocity(); this.t += dt;
    }
    /* the two speeds measured from the flight film, in mm/s: plume core (95th percentile of upward speed from
       5 to 75 mm above the heater) and whole-cell rms speed */
    speeds() {
      const nx = this.nx, v = []; let s2 = 0, n = 0;
      for (let k = 1; k < this.nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i; s2 += this.u[q] * this.u[q] + this.w[q] * this.w[q]; n++; if (k >= this.hz1 + 5 && k <= this.hz1 + 75) v.push(this.w[q]); }
      v.sort((x, y) => x - y); return { core: Math.max(0, v[Math.floor(0.95 * (v.length - 1))]) * 1000, rms: Math.sqrt(s2 / n) * 1000 };
    }
    tmax() { let m = 0; for (let q = 0; q < this.T.length; q++) if (this.T[q] > m) m = this.T[q]; return m; }
    /* flux Rayleigh number g beta q H^4 / (k nu alpha), with q the heater power over the heated length and gap */
    rayleigh(jz) { const q = this.power / (0.05 * this.gap), kc = WATER.rho * WATER.cp * WATER.alpha; return jz * G0 * WATER.beta * q * Math.pow(0.1, 4) / (kc * this.nu * WATER.alpha); }
  }
  const api = { Cell, WATER, G0 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ConvSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
