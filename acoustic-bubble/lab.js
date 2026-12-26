/* Acoustic Bubble Lab: page logic. The physics lives in tubesim.js. */
'use strict';
const $ = id => document.getElementById(id), PI = Math.PI, TS = window.TubeSim;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const VFLT2 = 1.48, VFLT1 = 2.96, VMAX = 6.0;            // peak volts per tone: flight (two tones, one tone), amplifier ceiling
const NB = 9;                                           // bubbles in the sandbox
const ROWS0 = [{ d: '1', L: '20', t: '1.9', eg: 1 }, { d: '2', L: '20', t: '1.0', eg: 1 }, { d: '5', L: '20', t: '0.9', eg: 1 }];
let S = { tab: 'sound', f1: 413, two: 1, f2: 659.2, v: VFLT2, d: 5, g: 0, disp: 'rms', arrows: true, mh: 80, pad: '1e6', par: 'P02', sel: 'P02', rov: false, rows: ROWS0 };
try { Object.assign(S, JSON.parse(localStorage.getItem('abl1') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('abl1', JSON.stringify(S)); } catch (e) {} };
let tube = null, FL = null, C = {}, F = null, B = [], phase = 0, paused = false, dirty = true, sweep = null, last = 0;

/* ---------- small helpers ---------- */
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
function colors() { C = { ink: css('--ink'), mut: css('--mut'), line: css('--line'), water: css('--water'), sound: css('--sound'), neg: css('--neg'), pos: css('--pos'), glass: css('--glass'), panel: css('--panel'), f0: hex(css('--f0')), f1: hex(css('--f1')), n: hex(css('--neg')), p: hex(css('--pos')) }; }
function ctx(id, hgt) { const c = $(id), w = c.clientWidth, d = Math.min(2, devicePixelRatio || 1); c.style.height = hgt + 'px'; if (c.width !== Math.round(w * d) || c.height !== Math.round(hgt * d)) { c.width = Math.round(w * d); c.height = Math.round(hgt * d); } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, hgt); return [x, w]; }
const fmtG = g => g <= 0 ? '0 g' : g >= 0.0995 ? g.toFixed(2) + ' g' : g >= 0.00995 ? g.toFixed(3) + ' g' : g.toFixed(4) + ' g';
const fmtHz = f => (f < 1000 ? +f.toFixed(1) : Math.round(f)) + ' Hz';
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
function note(f) { const n = 12 * Math.log2(f / 440) + 69, r = Math.round(n), c = Math.round((n - r) * 100); return NOTE[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1) + (c ? (c > 0 ? ' +' : ' −') + Math.abs(c) + '¢' : ''); }
const f2s = f => Math.round(Math.log(f / 300) / Math.log(4000 / 300) * 1000), s2f = s => { const f = 300 * (4000 / 300) ** (s / 1000); return f < 1000 ? Math.round(f) : Math.round(f / 5) * 5; };
const g2s = g => g <= 0 ? 0 : Math.round(20 + Math.log(g / 0.001) / Math.log(1800) * 980), s2g = s => s < 20 ? 0 : +(0.001 * 1800 ** ((s - 20) / 980)).toPrecision(3);
const INTERVALS = [[9 / 8, 'Major 2nd'], [5 / 4, 'Major 3rd'], [4 / 3, 'Fourth'], [45 / 32, 'Tritone'], [3 / 2, 'Fifth'], [8 / 5, 'Minor 6th'], [3, 'Octave + 5th'], [4, 'Two octaves']];
function intervalName(a, b) { if (!b) return 'one tone'; const r = b / a; if (Math.abs(b - a) <= 1.5) return '1 Hz beat'; for (const [q, n] of INTERVALS) if (Math.abs(r / q - 1) < 0.004) return n.toLowerCase(); return 'ratio ' + r.toFixed(2); }
const R0 = () => S.d / 2000;
const tones = () => { const t = [{ f: S.f1, v: S.v }]; if (S.two) t.push({ f: S.f2, v: S.v }); return t; };

/* ---------- drawing the vial ---------- */
const GEO = { L: 109.2, r: 12.7, wall: 3.175, cap: 13, puck: 9, puckW: 38.1 };
/* map (z mm from the cap end, x mm toward the transducer) to canvas pixels */
function mapSim(w, h, top) { const tw = GEO.wall + GEO.L + GEO.cap, th = 2 * (GEO.r + GEO.wall) + GEO.puck + 3, s = Math.min((w - 12) / tw, (h - top - 8) / th), xR = (w + tw * s) / 2 - GEO.cap * s, cy = top + (GEO.r + GEO.wall) * s; return { o: [xR, cy], ez: [-s, 0], ex: [0, s], s }; }
const MAPFILM = (() => { const Z0 = [633.8, 208.0], ZL = [56.6, 194.5], S_ = 5.286, L = Math.hypot(ZL[0] - Z0[0], ZL[1] - Z0[1]), u = [(ZL[0] - Z0[0]) / L, (ZL[1] - Z0[1]) / L]; let n = [-u[1], u[0]]; if (n[1] < 0) n = [-n[0], -n[1]]; return { o: Z0, ez: [u[0] * S_, u[1] * S_], ex: [n[0] * S_, n[1] * S_], s: S_ }; })();
const fitH = (id, top, max) => Math.round(Math.min(max, top + (2 * (GEO.r + GEO.wall) + GEO.puck + 3) * ($(id).clientWidth - 12) / (GEO.wall + GEO.L + GEO.cap) + 10));
const P = (m, z, x) => [m.o[0] + z * m.ez[0] + x * m.ex[0], m.o[1] + z * m.ez[1] + x * m.ex[1]];
const OC = document.createElement('canvas');
function fieldImage(Fd, mode, ph) {
  const nx = Fd.nx, nz = Fd.nz; OC.width = nz; OC.height = nx; const g = OC.getContext('2d'), im = g.createImageData(nz, nx), D = im.data;
  let norm = 0; if (mode === 'snap') for (const p of Fd.parts) { let m = 0; for (let q = 0; q < p.re.length; q++) m = Math.max(m, Math.hypot(p.re[q], p.im[q])); p.c = Math.cos(ph * p.f / Fd.parts[0].f); p.s = Math.sin(ph * p.f / Fd.parts[0].f); norm += m; }
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
    const q = ix * nz + iz, o = (ix * nz + iz) * 4; let c;
    if (mode === 'snap') { let v = 0; for (const p of Fd.parts) v += p.re[q] * p.c - p.im[q] * p.s; v = clamp(v / (norm || 1), -1, 1); const e = v < 0 ? C.n : C.p, t = Math.abs(v) ** 0.8; c = [0, 1, 2].map(k => lerp(C.f0[k], e[k], t)); }
    else { const t = Fd.pmax > 0 ? (Fd.rms[q] / Fd.pmax) ** 0.85 : 0; c = [0, 1, 2].map(k => lerp(C.f0[k], C.f1[k], t)); }
    D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
function waterPath(x, m) { const a = P(m, 0, -GEO.r), b = P(m, GEO.L, -GEO.r), c = P(m, GEO.L, GEO.r), d = P(m, 0, GEO.r); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...c); x.lineTo(...d); x.closePath(); }
function drawField(x, m, Fd, alpha) { if (!Fd) return; const dz = GEO.L / (Fd.nz - 1), dx = 2 * GEO.r / (Fd.nx - 1), o = P(m, 0, -GEO.r); x.save(); waterPath(x, m); x.clip(); x.globalAlpha = alpha; x.transform(m.ez[0] * dz, m.ez[1] * dz, m.ex[0] * dx, m.ex[1] * dx, o[0], o[1]); x.imageSmoothingEnabled = true; x.drawImage(OC, -0.5, -0.5); x.restore(); }
function drawArrows(x, m, Fd, col, halo) {
  if (!Fd || !(Fd.fmax > 0)) return; const dz = GEO.L / (Fd.nz - 1), dx = 2 * GEO.r / (Fd.nx - 1);
  for (let pass = halo ? 0 : 1; pass < 2; pass++) { x.strokeStyle = x.fillStyle = pass ? col : halo; x.lineWidth = pass ? 2 : 4.5; x.lineCap = 'round';
    for (let iz = 2; iz < Fd.nz - 1; iz += 4) for (const ix of [2, 7, 12, 17, 22]) { const q = ix * Fd.nz + iz, fx = Fd.Fx[q], fz = Fd.Fz[q], f = Math.hypot(fx, fz); if (f < 0.02 * Fd.fmax) continue; const len = 5 * Math.sqrt(f / Fd.fmax), a = P(m, iz * dz, -GEO.r + ix * dx), b = P(m, iz * dz + fz / f * len, -GEO.r + ix * dx + fx / f * len), an = Math.atan2(b[1] - a[1], b[0] - a[0]), hd = 5.5 + (pass ? 0 : 1);
      x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); x.beginPath(); x.moveTo(...b); x.lineTo(b[0] - hd * Math.cos(an - 0.5), b[1] - hd * Math.sin(an - 0.5)); x.lineTo(b[0] - hd * Math.cos(an + 0.5), b[1] - hd * Math.sin(an + 0.5)); x.closePath(); x.fill(); } }
}
function drawGlass(x, m) {
  const s = m.s, tl = P(m, GEO.L + GEO.wall, -GEO.r - GEO.wall), wd = (GEO.L + GEO.wall) * s, ht = 2 * (GEO.r + GEO.wall) * s;
  x.strokeStyle = C.glass; x.lineWidth = Math.max(2, GEO.wall * s * 0.7); x.lineJoin = 'round'; x.beginPath(); x.roundRect(tl[0], tl[1], wd, ht, [10, 2, 2, 10]); x.stroke();
  const cp = P(m, 0, -GEO.r - GEO.wall - 1.2); x.fillStyle = '#b79a54'; x.beginPath(); x.roundRect(cp[0] - 2, cp[1], GEO.cap * s, ht + 2.4 * s, 4); x.fill(); x.strokeStyle = '#8d733a'; x.lineWidth = 1; for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(cp[0] + i * GEO.cap * s / 5, cp[1] + 2); x.lineTo(cp[0] + i * GEO.cap * s / 5, cp[1] + ht + 2.4 * s - 2); x.stroke(); }
  const pk = P(m, (GEO.L + GEO.wall) / 2 + GEO.puckW / 2, GEO.r + GEO.wall + 0.6); x.fillStyle = C.mut; x.beginPath(); x.roundRect(pk[0], pk[1], GEO.puckW * s, GEO.puck * s, 3); x.fill();
  x.fillStyle = C.panel; x.font = '600 11px ' + css('--disp'); x.textAlign = 'center'; if (GEO.puck * s > 14) x.fillText('transducer', pk[0] + GEO.puckW * s / 2, pk[1] + GEO.puck * s / 2 + 4);
}
function drawBubbles(x, m, bs, R) { const r = R * 1000 * m.s; for (const b of bs) { const p = P(m, b.z * 1000, b.x * 1000); x.beginPath(); x.arc(p[0], p[1], Math.max(1.5, r), 0, 7); x.fillStyle = 'rgba(255,255,255,.82)'; x.fill(); x.lineWidth = 1.4; x.strokeStyle = 'rgba(15,36,48,.75)'; x.stroke(); if (r > 3) { x.beginPath(); x.arc(p[0] - r * 0.3, p[1] - r * 0.3, r * 0.28, 0, 7); x.fillStyle = 'rgba(255,255,255,.95)'; x.fill(); } } }
function gravityArrow(x, w, gx, gz, label) { const cx = 26, cy = 30, g = Math.hypot(gx, gz); x.fillStyle = C.mut; x.font = '12px ' + css('--disp'); x.textAlign = 'left'; x.fillText(label, 48, 34); if (g < 1e-6) { x.beginPath(); x.arc(cx, cy, 3, 0, 7); x.fill(); return; } const len = 8 + 14 * clamp(Math.log10(g / 0.001) / 3.3, 0.1, 1), ux = -gz / g, uy = gx / g; x.strokeStyle = C.mut; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx - ux * len, cy - uy * len); x.lineTo(cx + ux * len, cy + uy * len); x.stroke(); const an = Math.atan2(uy, ux), bx = cx + ux * len, by = cy + uy * len; x.beginPath(); x.moveTo(bx + 5 * Math.cos(an), by + 5 * Math.sin(an)); x.lineTo(bx - 6 * Math.cos(an - 0.6), by - 6 * Math.sin(an - 0.6)); x.lineTo(bx - 6 * Math.cos(an + 0.6), by - 6 * Math.sin(an + 0.6)); x.closePath(); x.fill(); }

/* ---------- bubbles ---------- */
function seed(n, top) { const a = []; for (let i = 0; i < n; i++) a.push(top ? { x: -(tube.g.r_in - 0.0026), z: tube.g.length * (i + 0.5) / n } : { x: (Math.random() * 2 - 1) * tube.g.r_in * 0.8, z: tube.g.length * (0.06 + 0.88 * Math.random()) }); return a; }
/* gx, gz: gravity (in g) along +x (toward the transducer) and +z. Buoyancy pushes the other way. */
function stepBubbles(bs, Fd, R, gx, gz, dt) {
  const bp = TS.buoyPerG(R), gE = Math.hypot(gx, gz) * 9.80665, rw = tube.g.r_in - R, L = tube.g.length, n = 4, h = dt / n;
  for (let k = 0; k < n; k++) {
    for (const b of bs) { const fx = (Fd ? tube.sample(Fd.Fx, b.x, b.z) : 0) - bp * gx, fz = (Fd ? tube.sample(Fd.Fz, b.x, b.z) : 0) - bp * gz, f = Math.hypot(fx, fz); if (f > 1e-12) { const st = Math.min(TS.driftSpeed(f, R, gE) * h, 0.002); b.x += fx / f * st; b.z += fz / f * st; } }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i], c = bs[j], dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz); if (d < 2 * R && d > 1e-9) { const p = (2 * R - d) / 2; a.x -= dx / d * p; a.z -= dz / d * p; c.x += dx / d * p; c.z += dz / d * p; } }
    for (const b of bs) { b.x = clamp(b.x, -rw, rw); b.z = clamp(b.z, R, L - R); }
  }
}

/* ---------- sound tab ---------- */
function compute() { tube.tx.mh = S.mh / 1000; tube.tx.pad_k = +S.pad; F = S.v > 0 ? tube.field(tones(), R0()) : null; }
function drawSide() {
  const h = fitH('side', 44, 300), [x, w] = ctx('side', h), m = mapSim(w, h, 44);
  x.save(); waterPath(x, m); x.fillStyle = 'rgb(' + C.f0.join(',') + ')'; x.fill(); x.restore();
  if (F) { fieldImage(F, S.disp, phase); drawField(x, m, F, 1); if (S.arrows) drawArrows(x, m, F, C.ink, null); }
  drawBubbles(x, m, B, R0()); drawGlass(x, m); gravityArrow(x, w, S.g, 0, S.g > 0 ? 'gravity ' + fmtG(S.g) : 'no gravity');
  x.fillStyle = C.mut; x.font = '12px ' + css('--disp'); x.textAlign = 'right'; x.fillText(S.disp === 'snap' ? 'pressure, slowed about ' + Math.round(S.f1 / 0.5).toLocaleString() + ' times' : 'darker = louder', w - 6, 34);
}
function drawCross() {
  const [x, w] = ctx('cross', 260), cx = w / 2, cy = 124, Rp = Math.min(104, w / 2 - 14), nth = 64, nr = tube.nr, iz = Math.round((tube.nz - 1) / 2), ms = new Float64Array(nr * nth);
  if (S.v > 0) for (const t of tones()) { const [re, im] = tube.cross(t.f, t.v, iz, nth); for (let q = 0; q < ms.length; q++) ms[q] += 0.5 * (re[q] * re[q] + im[q] * im[q]); }
  const pm = F ? F.pmax : 1;
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nth; j++) { const j2 = (j + 1) % nth, v = (Math.sqrt(ms[i * nth + j]) + Math.sqrt(ms[(i + 1) * nth + j]) + Math.sqrt(ms[i * nth + j2]) + Math.sqrt(ms[(i + 1) * nth + j2])) / 4, t = clamp(v / pm, 0, 1) ** 0.85, r0 = i / (nr - 1) * Rp, r1 = (i + 1) / (nr - 1) * Rp + 0.6, a0 = PI / 2 + j * 2 * PI / nth, a1 = PI / 2 + (j + 1) * 2 * PI / nth + 0.012;
    x.fillStyle = 'rgb(' + [0, 1, 2].map(k => Math.round(lerp(C.f0[k], C.f1[k], t))).join(',') + ')'; x.beginPath(); x.arc(cx, cy, r1, a0, a1); x.arc(cx, cy, r0, a1, a0, true); x.closePath(); x.fill(); }
  x.strokeStyle = C.glass; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, Rp + 3, 0, 7); x.stroke(); x.fillStyle = C.mut; x.fillRect(cx - 26, cy + Rp + 7, 52, 9); x.font = '12px ' + css('--disp'); x.textAlign = 'center'; x.fillText('transducer', cx, cy + Rp + 30);
  x.beginPath(); x.arc(cx, cy, R0() * 1000 / GEO.r * Rp, 0, 7); x.strokeStyle = C.ink; x.lineWidth = 1.3; x.setLineDash([4, 3]); x.stroke(); x.setLineDash([]);
}
let sweepKey = '', sweepT = 0;
function buildSweep() { const key = [S.d, S.mh, S.pad].join(); if (key === sweepKey) return; sweepKey = key; const fs = [], hs = [], bp = TS.buoyPerG(R0()); for (let f = 300; f <= 4000; f += 10) { fs.push(f); hs.push(tube.field([{ f, v: 1 }], R0()).fxmax / bp); } sweep = { fs, hs }; }
let sweepInv = null;
function drawSweep() {
  if (!sweep) return; const [x, w] = ctx('sweep', 260), L = 70, R = 24, T = 12, Bm = 220, v2 = Math.max(S.v, 0.05) ** 2; let lo = 1e9, hi = 0; for (const h of sweep.hs) { lo = Math.min(lo, h * v2); hi = Math.max(hi, h * v2); }
  if (S.g > 0) { lo = Math.min(lo, S.g); hi = Math.max(hi, S.g); } const y1 = Math.ceil(Math.log10(hi)), y0 = Math.max(Math.floor(Math.log10(lo)), y1 - 4), X = f => L + Math.log(f / 300) / Math.log(4000 / 300) * (w - L - R), Y = g => Bm - (clamp(Math.log10(Math.max(g, 1e-12)), y0, y1) - y0) / (y1 - y0) * (Bm - T);
  x.font = '12px ' + css('--disp'); x.lineWidth = 1; x.strokeStyle = C.line; x.fillStyle = C.mut; x.textAlign = 'right';
  for (let e = y0; e <= y1; e++) { const y = Y(10 ** e); x.beginPath(); x.moveTo(L, y); x.lineTo(w - R, y); x.stroke(); x.fillText((e >= 0 ? 10 ** e : (10 ** e).toFixed(-e)) + ' g', L - 6, y + 4); }
  x.textAlign = 'center'; for (const f of [300, 500, 1000, 2000, 4000]) { x.beginPath(); x.moveTo(X(f), Bm); x.lineTo(X(f), Bm + 4); x.stroke(); x.fillText(f + '', X(f), Bm + 18); } x.fillText('pitch of the first tone, Hz', (L + w - R) / 2, Bm + 36);
  if (S.g > 0) { x.strokeStyle = C.mut; x.setLineDash([5, 4]); x.beginPath(); x.moveTo(L, Y(S.g)); x.lineTo(w - R, Y(S.g)); x.stroke(); x.setLineDash([]); }
  x.strokeStyle = C.water; x.lineWidth = 2.2; x.lineJoin = 'round'; x.beginPath(); sweep.fs.forEach((f, i) => i ? x.lineTo(X(f), Y(sweep.hs[i] * v2)) : x.moveTo(X(f), Y(sweep.hs[i] * v2))); x.stroke();
  const at = f => { const i = clamp(Math.round((f - 300) / 10), 0, sweep.fs.length - 1); return sweep.hs[i] * v2; };
  x.fillStyle = C.sound; for (const f of [413, 464.63, 516.25, 550.67, 579.38, 618, 659.2, 1237.43, 2048.37]) { x.beginPath(); x.arc(X(f), Y(at(f)), 4, 0, 7); x.fill(); }
  for (const [f, c] of [[S.f1, C.ink]].concat(S.two ? [[S.f2, C.mut]] : [])) { x.strokeStyle = c; x.lineWidth = 2; x.beginPath(); x.moveTo(X(f), T); x.lineTo(X(f), Bm); x.stroke(); }
  sweepInv = px => 300 * (4000 / 300) ** clamp((px - L) / (w - L - R), 0, 1);
}
function sayText() {
  if (!(S.v > 0)) return 'The sound is off. ' + (S.g > 0 ? 'Buoyancy alone moves the bubbles to the top of the vial.' : 'With no gravity and no sound, nothing pushes the bubbles and they stay where they are.');
  const R = R0(), res = TS.bubbleResonance(R), below = tones().map(t => t.f < res), hold = F.fxmax / TS.buoyPerG(R), name = S.two ? intervalName(Math.min(S.f1, S.f2), Math.max(S.f1, S.f2)) : '';
  let t = S.two ? `Two tones (${name}). ` : 'One tone. ';
  t += below.every(b => b) ? 'Both pitches are lower than the pitch this bubble rings at, so the push points toward the loudest water, at the walls. '.replace('Both pitches are', S.two ? 'Both pitches are' : 'The pitch is') : below.every(b => !b) ? (S.two ? 'Both pitches are' : 'The pitch is') + ' higher than the pitch this bubble rings at, so the push points toward the quietest water. ' : 'One tone is below the pitch this bubble rings at and pushes it toward loud water. The other is above it and pushes toward quiet water. The arrows show the net push. ';
  if (S.g <= 0) t += 'With gravity at zero, sound is the only push.';
  else { const q = S.g / hold; t += q > 1.5 ? `Buoyancy is about ${q < 10 ? q.toFixed(1) : Math.round(q).toLocaleString()} times stronger than the strongest push from the sound, so the bubbles float to the top.` + (S.g > 0.5 ? ' This is why the experiment needed zero g.' : '') : q > 0.67 ? 'Buoyancy and the sound are about evenly matched.' : 'Near the walls the sound is stronger than buoyancy, so a bubble there stays put.'; }
  return t;
}
function refresh() {
  compute();
  $('f1').value = f2s(S.f1); $('f1o').textContent = fmtHz(S.f1) + ', ' + note(S.f1); $('f2').value = f2s(S.f2); $('f2o').textContent = fmtHz(S.f2) + ', ' + note(S.f2); $('f2box').hidden = !S.two;
  for (const b of $('two').children) b.setAttribute('aria-pressed', String(+b.dataset.v === S.two)); for (const b of $('disp').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.disp)); for (const b of $('pad').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.pad));
  $('v').value = Math.round(S.v * 100); $('vo').textContent = S.v.toFixed(2) + ' V peak'; $('d').value = Math.round(S.d * 10); $('do').textContent = S.d.toFixed(1) + ' mm'; $('g').value = g2s(S.g); $('go').textContent = fmtG(S.g); $('arrows').checked = S.arrows; $('mh').value = S.mh; $('mho').textContent = S.mh + ' g';
  const R = R0(), hold = F ? F.fxmax / TS.buoyPerG(R) : 0; $('rHold').textContent = fmtG(hold); $('rRes').textContent = fmtHz(TS.bubbleResonance(R)); $('rP').textContent = F ? (F.pmax < 10 ? F.pmax.toFixed(1) : Math.round(F.pmax).toLocaleString()) + ' Pa' : '0 Pa';
  $('say').textContent = sayText(); $('crosscap').textContent = 'A cut across the middle of the vial. The transducer touches the glass at the bottom. The dashed circle is the size of the bubble.';
  audioSet(hearing ? tones() : []); clearTimeout(sweepT); sweepT = setTimeout(() => { buildSweep(); drawSweep(); }, 120); drawCross(); drawSweep(); save(); dirty = true;
}

/* ---------- audio ---------- */
let AC = null, OS = [], hearing = false;
function audioSet(ts) { if (!AC) return; OS.forEach((o, i) => { const t = ts[i]; if (t) o.o.frequency.setTargetAtTime(t.f, AC.currentTime, 0.02); o.g.gain.setTargetAtTime(t && t.v > 0 ? 0.11 : 0, AC.currentTime, 0.03); }); }
function audioOn() { try { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); for (let i = 0; i < 2; i++) { const o = AC.createOscillator(), g = AC.createGain(); g.gain.value = 0; o.connect(g); g.connect(AC.destination); o.start(); OS.push({ o, g }); } } AC.resume(); return true; } catch (e) { return false; } }

/* ---------- flight data ---------- */
const PV = { P02: 1, P10: 1, P08: 1 }, CLIP0 = 10, CLIPLEN = 32, FCACHE = {};
const ptones = (p, w) => (w ? w.f : (p.tones[0] ? p.tones[0].f : [])).map((f, i, a) => ({ f, v: a.length > 1 ? VFLT2 : VFLT1 }));
function pfield(key, w) { const p = FL[key], ts = ptones(p, w), k = key + ts.map(t => t.f).join(); if (!ts.length) return null; if (!FCACHE[k]) { const mh = tube.tx.mh, pk = tube.tx.pad_k; tube.tx.mh = 0.08; tube.tx.pad_k = 1e6; FCACHE[k] = tube.field(ts, 0.0025); tube.tx.mh = mh; tube.tx.pad_k = pk; } return FCACHE[k]; }
const phold = (key, w) => { const f = pfield(key, w); return f ? f.fxmax / TS.buoyPerG(0.0025) : 0; };
const toneAt = (p, tc) => p.tones.find(w => tc >= w.t[0] && tc <= w.t[1]) || null;
function gAt(p, tc) { const a = p.g, u = clamp((tc - a[0][0]) * 10, 0, a.length - 1.001), i = Math.floor(u), t = u - i; return [1, 2, 3].map(k => lerp(a[i][k], a[i + 1][k], t)); }
function gchart(id, key, t0, t1, cur) {
  const p = FL[key], [x, w] = ctx(id, 250), L = 46, R = 8, X = t => L + (t - t0) / (t1 - t0) * (w - L - R), PN = [[14, 100, -0.2, 2], [130, 208, -0.06, 0.06]], Y = (k, v) => PN[k][1] - (v - PN[k][2]) / (PN[k][3] - PN[k][2]) * (PN[k][1] - PN[k][0]);
  x.font = '12px ' + css('--disp'); x.lineWidth = 1;
  for (const wn of p.tones) { const a = clamp(wn.t[0], t0, t1), b = clamp(wn.t[1], t0, t1); if (b <= a) continue; x.fillStyle = C.sound; x.globalAlpha = 0.16; x.fillRect(X(a), 8, X(b) - X(a), 202); const h = phold(key, wn); x.fillStyle = C.water; x.globalAlpha = 0.3; x.fillRect(X(a), Y(1, Math.min(h, 0.06)), X(b) - X(a), Y(1, -Math.min(h, 0.06)) - Y(1, Math.min(h, 0.06))); x.globalAlpha = 1; }
  PN.forEach(([a, b, lo, hi], k) => { x.strokeStyle = C.line; x.fillStyle = C.mut; x.textAlign = 'right'; for (const v of k ? [-0.06, 0, 0.06] : [0, 1, 2]) { x.beginPath(); x.moveTo(L, Y(k, v)); x.lineTo(w - R, Y(k, v)); x.stroke(); x.fillText(v + (v === 2 || v === 0.06 ? ' g' : ''), L - 5, Y(k, v) + 4); } });
  const line = (k, col, c) => { x.save(); x.beginPath(); x.rect(L, PN[k][0] - 3, w - L - R, PN[k][1] - PN[k][0] + 6); x.clip(); x.strokeStyle = col; x.lineWidth = 1.7; x.beginPath(); let on = false; for (const q of p.g) { if (q[0] < t0 || q[0] > t1) continue; if (k && Math.abs(q[3]) > 0.15) { on = false; continue; } const px = X(q[0]), py = Y(k, q[c]); on ? x.lineTo(px, py) : x.moveTo(px, py); on = true; } x.stroke(); x.restore(); };
  line(0, C.water, 3); line(1, C.neg, 2); line(1, C.water, 3);
  x.fillStyle = C.mut; x.textAlign = 'left'; const za = clamp(p.zero[0], t0, t1), zb = clamp(p.zero[1], t0, t1); x.fillText('zero g', X((za + zb) / 2) - 18, 24); x.strokeStyle = C.mut; x.beginPath(); x.moveTo(X(za), 30); x.lineTo(X(zb), 30); x.stroke();
  x.textAlign = 'center'; for (let t = Math.ceil(t0 / 5) * 5; t <= t1; t += 5) x.fillText((t - t0) + ' s', X(t), 228);
  if (cur != null) { x.strokeStyle = C.ink; x.lineWidth = 2; x.beginPath(); x.moveTo(X(cur), 8); x.lineTo(X(cur), 210); x.stroke(); }
}

/* ---------- flight replay ---------- */
let RT = 0, rplaying = false, RSIM = { t: -1, B: [], key: '' }, vsrc = {}, rdirty = true;
function simTo(key, t) { const p = FL[key], dt = 1 / 30; if (RSIM.key !== key || t < RSIM.t) RSIM = { t: 0, B: seed(8, true), key }; while (RSIM.t + dt <= t) { const tc = RSIM.t + CLIP0, w = toneAt(p, tc), g = gAt(p, tc); stepBubbles(RSIM.B, w ? pfield(key, w) : null, 0.0025, g[2], g[1], dt); RSIM.t += dt; } }
async function loadClip(key) { const v = $('vid'); if (!vsrc[key]) { try { vsrc[key] = URL.createObjectURL(await (await fetch(key + '.mp4')).blob()); } catch (e) { vsrc[key] = key + '.mp4'; } } if (S.par === key) { v.src = vsrc[key]; v.onloadeddata = () => { rdirty = true; }; } }
function setRPlay(on) { rplaying = on; $('rplay').textContent = on ? 'Pause' : 'Play'; const v = $('vid'); v.playbackRate = +$('rspeed').value; on ? v.play().catch(() => {}) : v.pause(); if (!on) audioSet([]); }
function drawReplay() {
  const key = S.par, p = FL[key], tc = RT + CLIP0, w = toneAt(p, tc), Fd = w ? pfield(key, w) : null, g = gAt(p, tc); simTo(key, RT);
  const hgt = fitH('rsim', 40, 240), [x, wd] = ctx('rsim', hgt), m = mapSim(wd, hgt, 40);
  x.save(); waterPath(x, m); x.fillStyle = 'rgb(' + C.f0.join(',') + ')'; x.fill(); x.restore(); if (Fd) { fieldImage(Fd, 'rms', 0); drawField(x, m, Fd, 1); drawArrows(x, m, Fd, C.ink, null); }
  drawBubbles(x, m, RSIM.B, 0.0025); drawGlass(x, m); gravityArrow(x, wd, g[2], g[1], 'across ' + (g[2] >= 0 ? '+' : '−') + Math.abs(g[2]).toFixed(Math.abs(g[2]) > 0.2 ? 2 : 3) + ' g');
  const o = $('ov').getContext('2d'); o.clearRect(0, 0, 800, 400); if (S.rov && Fd) { fieldImage(Fd, 'rms', 0); drawField(o, MAPFILM, Fd, 0.22); drawArrows(o, MAPFILM, Fd, '#fff', 'rgba(0,0,0,.55)'); }
  gchart('gtr', key, CLIP0, CLIP0 + CLIPLEN, tc); $('rt').value = Math.round(RT / CLIPLEN * 1000);
  const zg = tc >= p.zero[0] && tc <= p.zero[1]; let t;
  if (tc < p.zero[0]) t = 'Pull-up. The aircraft climbs steeply and everything on board weighs almost twice as much. Buoyancy pins every bubble against the top of the vial.';
  else if (!zg) t = 'Pull-out. Gravity returns and the bubbles rise to the top of the vial again.';
  else if (w) t = `Zero g, sound on: ${w.f.map(fmtHz).join(' + ')}${w.f.length > 1 ? ' (' + intervalName(w.f[0], w.f[1]) + ')' : ''}. The model says this sound can hold a 5 mm bubble against ${fmtG(phold(key, w))}. The up-and-down jolt right now is ${fmtG(Math.abs(g[2]))}.`;
  else t = p.tones.length ? 'Zero g, sound off. Nothing holds the bubbles, and each small jolt of the aircraft moves them.' : 'Zero g, and no sound in this parabola. This is the comparison case: each small jolt of the aircraft moves the bubbles.';
  $('rsay').textContent = t;
  if ($('rsound').checked && rplaying) audioSet(w ? ptones(p, w) : []);
}
function pickPar() { for (const b of $('par').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.par)); setRPlay(false); RT = 0; RSIM.t = -1; $('vid').removeAttribute('src'); loadClip(S.par); rdirty = true; save(); }

/* ---------- all parabolas ---------- */
function svgChart(id, H, xr, yr, o) { const W = Math.max(300, $(id).clientWidth || 900), L = 46, R = 12, T = 14, Bm = H - 40, X = v => L + (v - xr[0]) / (xr[1] - xr[0]) * (W - L - R), Y = v => Bm - (v - yr[0]) / (yr[1] - yr[0]) * (Bm - T); let s = ''; for (const v of o.yt) s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; s += `<text x="${L}" y="${T - 3}">${o.yl}</text>`; $(id).setAttribute('viewBox', `0 0 ${W} ${H}`); return { W, X, Y, Bm, s, done: t => { $(id).innerHTML = s + t; } }; }
function drawSpeeds() { const keys = Object.keys(FL).sort(), c = svgChart('spd', 260, [0, keys.length], [0, 3], { yt: [0, 1, 2, 3], yl: 'mm/s' }); let s = ''; keys.forEach((k, i) => { const p = FL[k], x = c.X(i + 0.5), on = p.flow.filter(f => f.on), off = p.flow.filter(f => !f.on); if (on.length && off.length) s += `<line x1="${x}" x2="${x}" y1="${c.Y(off[0].v)}" y2="${c.Y(on[0].v)}" stroke="var(--line)" stroke-width="3"/>`; off.forEach((f, j) => { s += `<circle cx="${x + (off.length > 1 ? (j - 0.5) * 12 : 0)}" cy="${c.Y(Math.min(f.v, 3))}" r="6" fill="var(--mut)"/>`; }); on.forEach(f => { s += `<circle cx="${x}" cy="${c.Y(Math.min(f.v, 3))}" r="6" fill="var(--sound)"/>`; }); s += `<text x="${x}" y="${c.Bm + 16}" text-anchor="middle"${k === S.sel ? ' style="font-weight:800;fill:var(--ink)"' : ''}>${p.n}</text>`; }); s += `<text x="${c.W / 2}" y="256" text-anchor="middle">parabola</text>`; c.done(s); }
function ptable() {
  const keys = Object.keys(FL).sort(); let h = '<thead><tr><th>Parabola</th><th>Tones</th><th>Interval</th><th>Model hold</th><th>Jolts, sound on</th><th>Speed off</th><th>Speed on</th></tr></thead><tbody>', lo = 9, hi = 0; const csv = [['parabola', 'tone_1_Hz', 'tone_2_Hz', 'interval', 'model_hold_g', 'jolt_sd_g_sound_on', 'speed_sound_off_mm_s', 'speed_sound_on_mm_s']];
  for (const k of keys) { const p = FL[k], f = p.tones[0] ? p.tones[0].f : [], hold = phold(k), on = p.flow.filter(q => q.on), off = p.flow.filter(q => !q.on), avg = a => a.length ? a.reduce((s, q) => s + q.v, 0) / a.length : null; if (hold) { lo = Math.min(lo, hold); hi = Math.max(hi, hold); }
    h += `<tr data-k="${k}" tabindex="0" aria-selected="${k === S.sel}"><td>${p.n}${PV[k] ? ' ▶' : ''}</td><td>${f.length ? f.map(v => +v.toFixed(1)).join(' + ') + ' Hz' : 'none'}</td><td>${f.length ? intervalName(f[0], f[1]) : 'silent comparison'}</td><td>${hold ? hold.toFixed(3) + ' g' : ''}</td><td>${on.length ? on[0].sd.toFixed(3) + ' g' : ''}</td><td>${avg(off) != null ? avg(off).toFixed(2) : ''}</td><td>${avg(on) != null ? avg(on).toFixed(2) : ''}</td></tr>`;
    csv.push([p.n, f[0] || '', f[1] || '', f.length ? intervalName(f[0], f[1]) : 'none', hold ? hold.toFixed(4) : '', on.length ? on[0].sd : '', avg(off) != null ? avg(off).toFixed(2) : '', avg(on) != null ? avg(on).toFixed(2) : '']); }
  $('ptab').innerHTML = h + '</tbody>'; $('ptab').dataset.csv = csv.map(r => r.join('\t')).join('\n'); $('bHold').textContent = lo.toFixed(3) + ' to ' + hi.toFixed(3) + ' g';
}
function drawPar() { const p = FL[S.sel]; $('pgt').textContent = 'Gravity on board, parabola ' + p.n + (p.tones.length ? '' : ' (no sound)'); gchart('pg', S.sel, 0, Math.floor(p.dur), null); for (const r of $('ptab').querySelectorAll('tbody tr')) r.setAttribute('aria-selected', String(r.dataset.k === S.sel)); drawSpeeds(); }

/* ---------- classroom ---------- */
const riseModel = d => { const R = d / 2000; return TS.driftSpeed(TS.buoyPerG(R), R, 9.80665) * 100; };   // cm/s at 1 g for diameter in mm
function rowsUI() { $('eg').hidden = !S.rows.some(r => r.eg); $('rows').innerHTML = S.rows.map((r, i) => `<div class="rw"><div><label for="rd${i}">Diameter, mm</label><input id="rd${i}" inputmode="decimal" data-i="${i}" data-k="d" value="${r.d}"></div><div><label for="rl${i}">Distance, cm</label><input id="rl${i}" inputmode="decimal" data-i="${i}" data-k="L" value="${r.L}"></div><div><label for="rt${i}">Time, s</label><input id="rt${i}" inputmode="decimal" data-i="${i}" data-k="t" value="${r.t}"></div><button data-del="${i}" aria-label="Remove bubble ${i + 1}">✕</button></div>`).join('') || '<p class="res">No bubbles yet. Add one.</p>'; classOut(); }
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) && v > 0 ? v : null; };
function classOut() {
  const pts = S.rows.map(r => ({ d: num(r.d), L: num(r.L), t: num(r.t) })).filter(r => r.d && r.L && r.t).map(r => ({ d: r.d, u: r.L / r.t })), dm = Math.max(10, ...pts.map(p => p.d * 1.1)), um = Math.max(30, ...pts.map(p => p.u * 1.1)), ys = um > 60 ? 20 : 10, yt = []; for (let v = 0; v <= um; v += ys) yt.push(v);
  const c = svgChart('rise', 280, [0, dm], [0, yt[yt.length - 1] + ys * 0.2], { yt, yl: 'cm/s' }); let s = '', q = ''; for (let d = 0.2; d <= dm; d += 0.1) q += c.X(d).toFixed(1) + ',' + c.Y(riseModel(d)).toFixed(1) + ' ';
  s += `<polyline fill="none" stroke="var(--water)" stroke-width="2.5" points="${q}"/>`; for (let d = 0; d <= dm; d += dm > 14 ? 5 : 2) s += `<text x="${c.X(d)}" y="${c.Bm + 16}" text-anchor="middle">${d}</text>`; s += `<text x="${c.W / 2}" y="276" text-anchor="middle">bubble diameter, mm</text>`; for (const p of pts) s += `<circle cx="${c.X(p.d)}" cy="${c.Y(p.u)}" r="7" fill="var(--sound)" stroke="var(--panel)" stroke-width="2"/>`; c.done(s);
  let h = '<thead><tr><th>Diameter</th><th>Your speed</th><th>Model speed</th><th>Buoyancy at 1 g</th><th>Strongest sound push</th><th>Buoyancy ÷ sound</th><th>They balance at</th></tr></thead><tbody>';
  const mh = tube.tx.mh, pk = tube.tx.pad_k; tube.tx.mh = 0.08; tube.tx.pad_k = 1e6;
  for (const p of pts) { const R = p.d / 2000, bu = TS.buoyPerG(R) * 1e6, ok = p.d <= 10 && Math.abs(R - 0.0079) > 0.0015, f = ok ? tube.field([{ f: 412, v: VFLT2 }, { f: 659.2, v: VFLT2 }], R).fxmax * 1e6 : null; h += `<tr style="cursor:default"><td>${p.d} mm</td><td>${p.u.toFixed(1)} cm/s</td><td>${riseModel(p.d).toFixed(1)} cm/s</td><td>${bu < 10 ? bu.toFixed(1) : Math.round(bu).toLocaleString()} µN</td><td>${f == null ? (p.d > 10 ? 'too large for the model' : 'too close to the size that rings at this pitch') : (f < 10 ? f.toFixed(2) : f.toFixed(0)) + ' µN'}</td><td>${f == null ? '' : Math.round(bu / f).toLocaleString()}</td><td>${f == null ? '' : fmtG(f / bu)}</td></tr>`; }
  tube.tx.mh = mh; tube.tx.pad_k = pk; $('ctab').innerHTML = h + (pts.length ? '' : '<tr style="cursor:default"><td colspan="7">Enter a diameter, a distance and a time for at least one bubble.</td></tr>') + '</tbody>';
}

/* ---------- tabs, loop, controls ---------- */
const TABS = ['sound', 'flight', 'parabolas', 'classroom'];
function showTab(push) { if (!TABS.includes(S.tab)) S.tab = 'sound'; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.tab)); for (const t of TABS) $('v-' + t).hidden = t !== S.tab; if (push) { try { history.replaceState(null, '', '#' + S.tab); } catch (e) { try { location.hash = S.tab; } catch (e2) {} } } if (S.tab !== 'flight') setRPlay(false); if (S.tab !== 'sound' && hearing) { hearing = false; $('hear').setAttribute('aria-pressed', 'false'); $('hear').textContent = 'Hear the tones'; audioSet([]); }
  if (S.tab === 'sound') refresh(); if (S.tab === 'flight') { for (const b of $('par').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.par)); if (!$('vid').getAttribute('src')) loadClip(S.par); $('rov').checked = S.rov; rdirty = true; } if (S.tab === 'parabolas') { ptable(); drawPar(); } if (S.tab === 'classroom') rowsUI(); save(); }
function frame(ts) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts; if (document.hidden || !tube) return;
  if (S.tab === 'sound') { if (!paused) { stepBubbles(B, F, R0(), S.g, 0, dt); phase += 2 * PI * 0.5 * dt; dirty = true; } if (dirty) { dirty = false; drawSide(); } }
  else if (S.tab === 'flight' && FL) { const v = $('vid'); if (rplaying) { RT += dt * +$('rspeed').value; if (RT >= CLIPLEN) { RT = CLIPLEN; setRPlay(false); } rdirty = true; } if (rdirty) { rdirty = false; drawReplay(); if (v.readyState > 0) { const vt = Math.min(RT, (v.duration || 99) - 0.05); if (!rplaying || Math.abs(v.currentTime - vt) > 0.3) v.currentTime = vt; } } }
}
const seg = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.dataset.v); });
const tick = (id, L, f) => { $(id).innerHTML = L.map(l => `<button data-v="${l[1]}">${l[0]}</button>`).join(''); seg(id, v => { f(+v); refresh(); }); };
function wire() {
  seg('tabs', v => { S.tab = v; showTab(true); });
  $('f1').oninput = e => { S.f1 = s2f(+e.target.value); refresh(); }; $('f2').oninput = e => { S.f2 = s2f(+e.target.value); refresh(); };
  tick('f1t', [['413 Hz, flown', 413], ['1237 Hz', 1237.43], ['2048 Hz', 2048.37], ['2290 Hz, vial resonance', 2290]], v => { S.f1 = v; });
  tick('f2t', INTERVALS.map(([q, n], i) => [n, i]), i => { S.f2 = clamp(+(S.f1 * INTERVALS[i][0]).toFixed(2), 300, 4000); });
  seg('two', v => { S.two = +v; if (S.two && Math.abs(S.v - VFLT1) < 0.005) S.v = VFLT2; refresh(); });
  $('v').oninput = e => { S.v = e.target.value / 100; refresh(); }; tick('vt', [['Flight, two tones', VFLT2], ['Flight, one tone', VFLT1], ['Amplifier maximum', VMAX]], v => { S.v = v; });
  $('d').oninput = e => { S.d = e.target.value / 10; refresh(); }; $('g').oninput = e => { S.g = s2g(+e.target.value); refresh(); };
  tick('gt', [['Zero', 0], ['Flight jolt, 0.01 g', 0.01], ['Moon', 0.166], ['Earth', 1], ['Pull-up, 1.8 g', 1.8]], v => { S.g = v; });
  seg('disp', v => { S.disp = v; refresh(); }); $('arrows').onchange = e => { S.arrows = e.target.checked; refresh(); };
  $('mh').oninput = e => { S.mh = +e.target.value; refresh(); }; seg('pad', v => { S.pad = v; refresh(); });
  $('stir').onclick = () => { B = seed(NB, false); dirty = true; }; $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; $('pause').setAttribute('aria-pressed', String(paused)); };
  $('hear').onclick = () => { hearing = !hearing && audioOn(); $('hear').setAttribute('aria-pressed', String(hearing)); $('hear').textContent = hearing ? 'Stop the tones' : 'Hear the tones'; audioSet(hearing ? tones() : []); };
  $('sweep').addEventListener('pointerdown', e => { if (!sweepInv) return; const r = $('sweep').getBoundingClientRect(), f = sweepInv(e.clientX - r.left); S.f1 = f < 1000 ? Math.round(f) : Math.round(f / 5) * 5; refresh(); });
  seg('par', v => { S.par = v; pickPar(); }); $('rplay').onclick = () => { if (RT >= CLIPLEN - 0.01) RT = 0; if ($('rsound').checked) audioOn(); setRPlay(!rplaying); rdirty = true; };
  $('rt').oninput = e => { RT = e.target.value / 1000 * CLIPLEN; rdirty = true; }; $('rspeed').onchange = () => setRPlay(rplaying); $('rov').onchange = e => { S.rov = e.target.checked; rdirty = true; save(); }; $('rsound').onchange = e => { if (e.target.checked) audioOn(); else audioSet([]); };
  const pick = e => { const r = e.target.closest('tr[data-k]'); if (r && (e.type === 'click' || e.key === 'Enter' || e.key === ' ')) { S.sel = r.dataset.k; drawPar(); save(); if (e.type !== 'click') e.preventDefault(); } }; $('ptab').addEventListener('click', pick); $('ptab').addEventListener('keydown', pick);
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText($('ptab').dataset.csv); $('copied').textContent = 'Copied. Paste it into a spreadsheet.'; } catch (e) { $('copied').textContent = 'This browser blocked copying. Select the table and copy it by hand.'; } };
  $('rows').addEventListener('input', e => { const i = e.target.dataset.i; if (i == null) return; S.rows[+i][e.target.dataset.k] = e.target.value; delete S.rows[+i].eg; $('eg').hidden = !S.rows.some(r => r.eg); classOut(); save(); });
  $('rows').addEventListener('click', e => { const b = e.target.closest('button[data-del]'); if (b) { S.rows.splice(+b.dataset.del, 1); rowsUI(); save(); } });
  $('addrow').onclick = () => { S.rows.push({ d: '', L: S.rows.length ? S.rows[S.rows.length - 1].L : '20', t: '' }); rowsUI(); save(); const el = $('rd' + (S.rows.length - 1)); if (el) el.focus(); }; $('clearrows').onclick = () => { S.rows = []; rowsUI(); save(); };
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.includes(h) && h !== S.tab) { S.tab = h; showTab(false); } });
  let lw = 0; new ResizeObserver(() => { dirty = rdirty = true; if (innerWidth !== lw && tube) { lw = innerWidth; if (S.tab === 'sound') { drawCross(); drawSweep(); } if (S.tab === 'parabolas' && FL) drawPar(); if (S.tab === 'classroom') classOut(); } }).observe(document.body);
  const th = () => { colors(); dirty = rdirty = true; if (tube && S.tab === 'sound') { drawCross(); drawSweep(); } if (FL && S.tab === 'parabolas') drawPar(); }; matchMedia('(prefers-color-scheme: dark)').addEventListener('change', th); new MutationObserver(th).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
async function boot(d) {
  if (d && d.S) Object.assign(S, d.S); const h = location.hash.slice(1); if (TABS.includes(h)) S.tab = h; colors(); wire();
  try { const [rom, fl] = await Promise.all([fetch('rom.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }), fetch('flight.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })]); tube = new TS.Tube(rom); FL = fl; }
  catch (e) { console.error(e); $('say').textContent = 'The model of the vial did not load. Reload the page to try again.'; return; }
  B = seed(NB, false); buildSweep(); showTab(false); requestAnimationFrame(frame);
}
if (window.claude && window.claude.hot) { window.claude.hot.snapshot(() => ({ S })); window.claude.hot.ready ? window.claude.hot.ready(boot) : boot(window.claude.hot.data || {}); } else boot({});
