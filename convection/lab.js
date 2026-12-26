/* Convection Lab: page logic. The physics lives in conv.js. */
'use strict';
const $ = id => document.getElementById(id), CS = window.ConvSim;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const EFF = 0.017, DT = 0.25, NP = 260, CLIP = 75;
const PHASES = ['1 g (before)', 'hypergravity (pull-up)', 'zero-g, first 5 s', 'zero-g, after 10 s', 'hypergravity (pull-out)'], PHN = ['1 g, before', 'Pull-up, 1.8 g', 'Zero g, first 5 s', 'Zero g, after 10 s', 'Pull-out, 1.8 g'];
const MODELPH = [0.70, 1.20, 0.41, 0.008, 0.94];      // model plume speed by phase, mm/s, averaged over the eight replays
const FLT1 = 0.66, FLT18 = 2.18, FLOOR = 0.07;
const ROWS0 = [{ h: '60', t: '9', eg: 1 }, { h: '60', t: '15', eg: 1 }];
let S = { tab: 'plume', g: 1, pw: 3, gap: 5, visc: 1, grid: true, specks: true, par: '3', fview: 'raw', sel: '3', scale: null, ms: [], rows: ROWS0 };
try { Object.assign(S, JSON.parse(localStorage.getItem('cvl1') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('cvl1', JSON.stringify(S)); } catch (e) {} };
let FL = null, STEADY = null, cell = null, PT = null, trace = [], paused = false, last = 0, accT = 0, C = {}, dirty = true;

/* ---------- helpers ---------- */
function colors() { C = { ink: css('--ink'), mut: css('--mut'), line: css('--line'), water: css('--water'), heat: css('--heat'), panel: css('--panel') }; }
function ctx(id, hgt) { const c = $(id), w = c.clientWidth, d = Math.min(2, devicePixelRatio || 1); c.style.height = hgt + 'px'; if (c.width !== Math.round(w * d) || c.height !== Math.round(hgt * d)) { c.width = Math.round(w * d); c.height = Math.round(hgt * d); } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, hgt); return [x, w]; }
const dec = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
const fmt = (v, n) => v == null ? '' : v.toFixed(n == null ? 2 : n);
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) && v > 0 ? v : null; };
const LUT = (() => { const st = [[0, 10, 14, 30], [0.25, 60, 22, 92], [0.5, 176, 44, 66], [0.75, 242, 140, 40], [1, 255, 240, 190]], L = new Uint8Array(768); for (let i = 0; i < 256; i++) { const t = i / 255; let k = 0; while (k < st.length - 2 && st[k + 1][0] < t) k++; const a = st[k], b = st[k + 1], u = (t - a[0]) / (b[0] - a[0]); for (let c = 0; c < 3; c++) L[i * 3 + c] = lerp(a[c + 1], b[c + 1], clamp(u, 0, 1)); } return L; })();
const OC = document.createElement('canvas');
function seedPT() { const a = new Float32Array(NP * 2); for (let i = 0; i < NP; i++) { a[2 * i] = 1 + Math.random() * 42; a[2 * i + 1] = 1 + Math.random() * 94; } return a; }
function movePT(c, a, dt) { const k = dt / c.dx; for (let i = 0; i < NP; i++) { const x = a[2 * i], z = a[2 * i + 1]; a[2 * i] = clamp(x + c.sample(c.u, x, z) * k, 0.5, c.nx - 1.5); a[2 * i + 1] = clamp(z + c.sample(c.w, x, z) * k, 0.5, c.nz - 1.5); } }
/* draw the cell face on: temperature T (node grid), specks, grid, heater */
function drawCell(id, c, T, Tref, pts) {
  const cv = $(id), w = cv.clientWidth; if (!w) return; const h = Math.round(w * (c.nz - 1) / (c.nx - 1)), [x] = ctx(id, h), nx = c.nx, nz = c.nz; OC.width = nx; OC.height = nz; const g = OC.getContext('2d'), im = g.createImageData(nx, nz), D = im.data;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const v = Math.round(255 * Math.pow(clamp(T[k * nx + i] / Tref, 0, 1), 0.55)), o = ((nz - 1 - k) * nx + i) * 4; D[o] = LUT[v * 3]; D[o + 1] = LUT[v * 3 + 1]; D[o + 2] = LUT[v * 3 + 2]; D[o + 3] = 255; }
  g.putImageData(im, 0, 0); x.imageSmoothingEnabled = true; const sx = w / (nx - 1), sz = h / (nz - 1); x.drawImage(OC, 0.5, 0.5, nx - 1, nz - 1, 0, 0, w, h);
  if (S.grid) { x.strokeStyle = 'rgba(255,255,255,.2)'; x.lineWidth = 1; x.beginPath(); for (let i = 2; i < nx; i += 5) { x.moveTo(i * sx, 0); x.lineTo(i * sx, h); } for (let k = 3; k < nz; k += 5) { x.moveTo(0, h - k * sz); x.lineTo(w, h - k * sz); } x.stroke(); }
  if (S.specks && pts) { x.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < NP; i++) x.fillRect(pts[2 * i] * sx - 0.8, h - pts[2 * i + 1] * sz - 0.8, 1.7, 1.7); }
  x.strokeStyle = '#cfd6e4'; x.lineWidth = 1.6; x.beginPath(); const y0 = h - (c.hz0 + 1) * sz; for (let i = 0; i <= 15; i++) { const px = (c.hx0 + i) * sx, py = y0 + (i % 2 ? -2.2 : 2.2) * sz * 0.6; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke();
}

/* ---------- plume tab ---------- */
function applyParams() { cell.gap = S.gap / 1000; cell.power = S.pw; cell.visc = S.visc; }
function drawTrace() {
  const [x, w] = ctx('trace', 250), L = 34, R = 6, X = t => L + (t + 120) / 120 * (w - L - R), tn = cell.t, def = S.pw === 3 && S.gap === 5 && S.visc === 1; let ym = 3; for (const p of trace) ym = Math.max(ym, p.c * 1.15); ym = Math.ceil(ym); const Y = v => 232 - v / ym * 150, Yg = g => 62 - g / 2 * 48;
  x.font = '12px ' + css('--disp'); x.lineWidth = 1; x.strokeStyle = C.line; x.fillStyle = C.mut; x.textAlign = 'right'; for (const g of [0, 1, 2]) { x.beginPath(); x.moveTo(L, Yg(g)); x.lineTo(w - R, Yg(g)); x.stroke(); x.fillText(g + ' g', L - 4, Yg(g) + 4); } for (let v = 0; v <= ym; v += ym > 6 ? 2 : 1) { x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(w - R, Y(v)); x.stroke(); x.fillText(v + '', L - 4, Y(v) + 4); }
  x.textAlign = 'left'; x.fillText('mm/s', L + 3, Y(ym) - 4);
  if (def) { x.fillStyle = C.heat; x.globalAlpha = 0.16; x.fillRect(L, Y(FLT1 + 0.42), w - L - R, Y(Math.max(0, FLT1 - 0.42)) - Y(FLT1 + 0.42)); x.globalAlpha = 1; x.strokeStyle = C.heat; x.setLineDash([5, 4]); for (const v of [FLT1, FLT18]) { x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(w - R, Y(v)); x.stroke(); } x.setLineDash([]); x.fillStyle = C.heat; x.textAlign = 'right'; x.fillText('flight, 1 g', w - R - 2, Y(FLT1) - 4); x.fillText('flight, 1.8 g', w - R - 2, Y(FLT18) - 4); }
  x.lineJoin = 'round'; x.strokeStyle = C.mut; x.lineWidth = 1.6; x.beginPath(); trace.forEach((p, i) => { const px = X(p.t - tn), py = Yg(p.g); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke();
  x.strokeStyle = C.water; x.lineWidth = 2.4; x.beginPath(); trace.forEach((p, i) => { const px = X(p.t - tn), py = Y(p.c); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke();
  x.fillStyle = C.mut; x.textAlign = 'center'; for (const t of (w < 300 ? [-120, -60, 0] : [-120, -90, -60, -30, 0])) x.fillText(t ? t + ' s' : 'now', clamp(X(t), L + 12, w - R - 12), 248);
}
function readouts() {
  const sp = cell.speeds(), tm = cell.tmax(); $('rCore').textContent = sp.core.toFixed(2) + ' mm/s'; $('rSq').textContent = sp.core < 0.03 ? 'stopped' : 5 / sp.core < 99 ? (5 / sp.core).toFixed(5 / sp.core < 9.5 ? 1 : 0) + ' s' : 'minutes'; $('rT').textContent = '+' + tm.toFixed(tm < 1 ? 2 : 1) + ' °C';
  let t; const tf = cell.tauF;
  if (S.pw <= 0) t = 'The heater is off. Whatever warm water is left keeps rising until it has spread out and cooled.';
  else if (S.g < 0.005) t = `With no gravity, warm water is still lighter than cold water, but nothing makes it rise. The plates stop the flow in about ${tf.toFixed(1)} s, and the heat creeps outward from the wire by conduction alone: about 3 mm in a minute.`;
  else if (S.g < 0.3) t = 'A little gravity is enough to lift warm water, slowly. On the Moon a plume like this would still form.';
  else if (S.g > 1.3) t = 'Extra gravity makes the warm water rise harder. In the pull-up before each parabola the flight plume ran about three times faster than at 1 g.';
  else t = 'Water warmed by the wire is lighter than the water around it. Gravity pulls the heavier, cooler water down and the warm water is pushed up in a narrow plume. At the top it spreads, cools and sinks along the sides.';
  if (S.visc > 1 && S.g >= 0.005) t += ' A thicker liquid rubs harder on the plates, so the same push gives a slower plume.';
  $('say').textContent = t; $('tauf').textContent = tf.toFixed(1) + ' s'; const ra = cell.rayleigh(S.g); $('ra').textContent = ra > 0 ? ra.toExponential(1).replace('e+', ' × 10^') : '0';
  $('trcap').textContent = S.pw === 3 && S.gap === 5 && S.visc === 1 ? 'Blue: the model. Grey: gravity. Dashed orange: what the flight measured at 1 g (with its spread shaded) and at 1.8 g.' : 'Blue: the model. Grey: gravity. The flight used 3 W, a 5 mm space and water.';
}
function ui() {
  $('g').value = Math.round(S.g * 100); $('go').textContent = S.g.toFixed(2) + ' g'; $('pw').value = Math.round(S.pw * 10); $('pwo').textContent = S.pw.toFixed(1) + ' W'; $('gap').value = Math.round(S.gap * 10); $('gapo').textContent = S.gap.toFixed(1) + ' mm'; $('grid').checked = S.grid; $('specks').checked = S.specks;
  for (const b of $('visc').children) b.setAttribute('aria-pressed', String(+b.dataset.v === S.visc)); applyParams(); readouts(); save(); dirty = true;
}
function toSteady() { cell.restore({ om: STEADY.om, T: STEADY.T, psi: STEADY.psi, t: 0 }); trace = []; const c0 = cell.speeds().core; for (let t = -120; t <= 0; t += 2) trace.push({ t, g: 1, c: c0 }); PT = seedPT(); }

/* ---------- time charts over the 75 s clip ---------- */
/* rows: [t, g, fwd, plume, whole, still, depth, width]; lines: [{col, color, dots}] or {arr} for model series */
function tchart(id, p, lines, ymax, unit, cur) {
  const [x, w] = ctx(id, 300), L = 38, R = 8, X = t => L + t / CLIP * (w - L - R), Yg = g => 70 - g / 2 * 54, Y = v => 262 - v / ymax * 170;
  x.fillStyle = C.mut; x.globalAlpha = 0.1; x.fillRect(X(p.zero), 10, X(p.out) - X(p.zero), 256); x.globalAlpha = 1;
  x.font = '12px ' + css('--disp'); x.lineWidth = 1; x.strokeStyle = C.line; x.fillStyle = C.mut; x.textAlign = 'right'; for (const g of [0, 1, 2]) { x.beginPath(); x.moveTo(L, Yg(g)); x.lineTo(w - R, Yg(g)); x.stroke(); x.fillText(g + ' g', L - 4, Yg(g) + 4); }
  const st = ymax > 20 ? 10 : ymax > 6 ? 2 : 1; for (let v = 0; v <= ymax; v += st) { x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(w - R, Y(v)); x.stroke(); x.fillText(v + '', L - 4, Y(v) + 4); } x.textAlign = 'left'; x.fillText(unit, L + 3, Y(ymax) - 5); x.textAlign = 'center'; x.fillText('zero g', X((p.zero + p.out) / 2), 22);
  for (let t = 0; t <= CLIP; t += 15) x.fillText(t + ' s', clamp(X(t), L + 10, w - R - 12), 284);
  x.lineJoin = 'round'; x.strokeStyle = C.mut; x.lineWidth = 1.8; x.beginPath(); p.s.forEach((r, i) => { const py = Yg(r[1] == null ? 1 : r[1]); i ? x.lineTo(X(r[0]), py) : x.moveTo(X(r[0]), py); }); x.stroke();
  for (const ln of lines) { x.strokeStyle = x.fillStyle = ln.color; x.lineWidth = 2; x.beginPath(); let on = false; const pts = ln.arr ? ln.arr : p.s.map(r => [r[0], r[ln.col]]); for (const [t, v] of pts) { if (v == null) { on = false; continue; } const px = X(t), py = Y(Math.min(v, ymax)); on ? x.lineTo(px, py) : x.moveTo(px, py); on = true; } x.stroke(); if (ln.dots) for (const [t, v] of pts) if (v != null) { x.beginPath(); x.arc(X(t), Y(Math.min(v, ymax)), 2.2, 0, 7); x.fill(); } }
  if (cur != null) { x.strokeStyle = C.ink; x.lineWidth = 2; x.beginPath(); x.moveTo(X(cur), 10); x.lineTo(X(cur), 266); x.stroke(); }
}

/* ---------- flight replay ---------- */
let RT = 0, rplaying = false, rdirty = true, REP = {}, vsrc = {}, rcell = null;
function buildRep(key) { if (REP[key]) return REP[key]; const p = FL.par[key], c = new CS.Cell({ eff: EFF }); c.restore({ om: STEADY.om, T: STEADY.T, psi: STEADY.psi, t: 0 }); const n = CLIP / DT, N = c.nx * c.nz, Tf = new Float32Array(n * N), pf = new Float32Array(n * NP * 2), core = []; let pts = seedPT(), tmax = 0.1;
  for (let i = 0; i < n; i++) { const r = p.s[clamp(Math.round(i * DT - p.s[0][0]), 0, p.s.length - 1)]; c.step(DT, r[1] == null ? 1 : r[1], r[2] || 0); movePT(c, pts, DT); Tf.set(c.T, i * N); pf.set(pts, i * NP * 2); core.push([(i + 1) * DT, c.speeds().core]); if (i % 8 === 0) tmax = Math.max(tmax, c.tmax()); }
  return (REP[key] = { Tf, pf, core, tmax, N }); }
const clipName = () => S.par === '3' ? (S.fview === 'str' ? 'p3s' : 'p3') : 'p12';
async function loadClip(v, name, cb) { if (!vsrc[name]) { try { vsrc[name] = URL.createObjectURL(await (await fetch(name + '.mp4')).blob()); } catch (e) { vsrc[name] = name + '.mp4'; } } if (v.dataset.name !== name) { v.dataset.name = name; v.src = vsrc[name]; v.onloadeddata = cb; } }
function setRPlay(on) { rplaying = on; $('rplay').textContent = on ? 'Pause' : 'Play'; const v = $('vid'); v.playbackRate = +$('rspeed').value; on ? v.play().catch(() => {}) : v.pause(); }
function drawReplay() {
  const p = FL.par[S.par], rep = REP[S.par]; if (!rep) return; const i = clamp(Math.floor(RT / DT), 0, CLIP / DT - 1); if (!rcell) rcell = new CS.Cell({ eff: EFF });
  drawCell('rcell', rcell, rep.Tf.subarray(i * rep.N, (i + 1) * rep.N), rep.tmax, rep.pf.subarray(i * NP * 2, (i + 1) * NP * 2));
  let ym = 3; for (const r of p.s) if (r[3] != null) ym = Math.max(ym, r[3]); tchart('rch', p, [{ col: 3, color: C.heat, dots: true }, { arr: rep.core, color: C.water }], Math.ceil(ym), 'mm/s', RT); $('rt').value = Math.round(RT / CLIP * 1000);
  const r = p.s[clamp(Math.round(RT - p.s[0][0]), 0, p.s.length - 1)], g = r[1] == null ? 1 : r[1], gs = g.toFixed(2) + ' g'; let t;
  if (RT < p.up) t = 'Level flight at 1 g. The plume rises steadily from the wire.';
  else if (RT < p.zero) t = `Pull-up: the aircraft climbs steeply and gravity on board is ${gs}. Warm water is pushed up harder and the plume speeds up.`;
  else if (RT < p.out) t = `Zero g (${gs}). Warm water is still lighter, but with no gravity nothing makes it rise. The plates stop the flow and the heat stays near the wire.`;
  else if (RT < p.end) t = `Pull-out: gravity returns at ${gs}. The water that warmed around the wire during zero g rises at once.`;
  else t = 'Back toward level flight. The plume settles to its 1 g pace.';
  $('rsay').textContent = t + (r[3] != null ? ` Plume in the film: ${r[3].toFixed(2)} mm/s.` : '');
}
function pickPar() { for (const b of $('par').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.par)); for (const b of $('fview').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.fview)); $('viewbox').hidden = S.par !== '3'; $('filmcap').textContent = S.par === '3' && S.fview === 'str' ? 'Loops drawn from the measured flow: red turns counter-clockwise, blue clockwise.' : 'Water with mica flakes, 5 mm grid, heater wire at the bottom.';
  setRPlay(false); loadClip($('vid'), clipName(), () => { rdirty = true; }); if (!REP[S.par]) { $('rsay').textContent = 'Running the model through this parabola…'; setTimeout(() => { buildRep(S.par); rdirty = true; }, 30); } rdirty = true; save(); }

/* ---------- all parabolas ---------- */
const KEYS = ['1', '2', '3', '4', '11', '12', '13', '14'];
const phv = (p, i) => { const q = p.ph.find(a => a.k === PHASES[i]); return q ? q.p : null; };
function phaseChart() { const W = Math.max(320, $('phc').clientWidth || 900), H = 280, L = 46, R = 12, T = 14, Bm = 226, lo = Math.log10(0.005), hi = Math.log10(6), Y = v => Bm - (Math.log10(clamp(v, 0.005, 6)) - lo) / (hi - lo) * (Bm - T), X = i => L + (i + 0.5) / 5 * (W - L - R), small = W < 560; let s = '';
  for (const v of [0.01, 0.1, 1]) s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; s += `<text x="${L}" y="${T - 2}">mm/s</text><line x1="${L}" x2="${W - R}" y1="${Y(FLOOR)}" y2="${Y(FLOOR)}" stroke="var(--mut)" stroke-dasharray="3 4"/><text x="${W - R}" y="${Y(FLOOR) + 14}" text-anchor="end">below this line the film cannot tell slow from stopped</text>`;
  for (let i = 0; i < 5; i++) { const vs = KEYS.map(k => phv(FL.par[k], i)), m = vs.reduce((a, b) => a + b, 0) / vs.length; vs.forEach((v, j) => { s += `<circle cx="${X(i) + (j - 3.5) * (small ? 4 : 7)}" cy="${Y(v)}" r="${KEYS[j] === S.sel ? 7 : 4.5}" fill="var(--heat)" opacity="${KEYS[j] === S.sel ? 1 : 0.6}"/>`; }); s += `<line x1="${X(i) - (small ? 22 : 38)}" x2="${X(i) + (small ? 22 : 38)}" y1="${Y(m)}" y2="${Y(m)}" stroke="var(--ink)" stroke-width="3"/>`; const mx = X(i) + (small ? 26 : 46), my = Y(MODELPH[i]); s += `<path d="M${mx} ${my - 7}L${mx + 7} ${my}L${mx} ${my + 7}L${mx - 7} ${my}Z" fill="var(--water)"/>`; const nm = PHN[i].split(', '); s += `<text x="${X(i)}" y="${Bm + 18}" text-anchor="middle">${nm[0]}</text><text x="${X(i)}" y="${Bm + 34}" text-anchor="middle">${nm[1] || ''}</text>`; }
  $('phc').setAttribute('viewBox', `0 0 ${W} ${H}`); $('phc').innerHTML = s; }
function ptable() { let h = '<thead><tr><th>Parabola</th>' + PHN.map(n => `<th>${n}</th>`).join('') + '</tr></thead><tbody>'; const csv = [['parabola', ...PHN.map(n => n + ' (mm/s)')]], sum = [0, 0, 0, 0, 0];
  for (const k of KEYS) { const p = FL.par[k], v = PHASES.map((_, i) => phv(p, i)); v.forEach((a, i) => sum[i] += a); h += `<tr class="pick" data-k="${k}" tabindex="0" aria-selected="${k === S.sel}"><td>${p.n}${k === '3' || k === '12' ? ' ▶' : ''}</td>${v.map(a => `<td>${a.toFixed(2)}</td>`).join('')}</tr>`; csv.push([p.n, ...v]); }
  h += `<tr><td><b>Average</b></td>${sum.map(a => `<td><b>${(a / 8).toFixed(2)}</b></td>`).join('')}</tr><tr><td>Model</td>${MODELPH.map(a => `<td>${a < 0.05 ? a.toFixed(3) : a.toFixed(2)}</td>`).join('')}</tr>`; $('ptab').innerHTML = h + '</tbody>'; $('ptab').dataset.csv = csv.map(r => r.join('\t')).join('\n');
  $('btab').innerHTML = '<thead><tr><th>Film</th><th>Phase</th><th>Gravity</th><th>Pocket depth</th><th>Pocket width</th><th>Bond number</th></tr></thead><tbody>' + FL.bond.map(b => `<tr><td>${b.video}</td><td>${b.phase.replace('hypergravity', 'pull-up').replace('zero-g', 'zero g')}</td><td>${b.g.toFixed(2)} g</td><td>${b.depth.toFixed(1)} mm</td><td>${b.width.toFixed(1)} mm</td><td>${b.bo < 1 ? b.bo.toFixed(2) : b.bo.toFixed(1)}</td></tr>`).join('') + '</tbody>'; }
function drawPar() { const p = FL.par[S.sel]; $('pt1').textContent = 'Gravity and flow, parabola ' + p.n; $('pt2').textContent = 'The air pocket at the top, parabola ' + p.n; let ym = 3; for (const r of p.s) ym = Math.max(ym, r[3] || 0, r[4] || 0); tchart('pc1', p, [{ col: 4, color: C.water }, { col: 3, color: C.heat, dots: true }], Math.ceil(ym), 'mm/s', null); let wm = 20; for (const r of p.s) wm = Math.max(wm, r[7] || 0); tchart('pc2', p, [{ col: 7, color: C.water }, { col: 6, color: C.heat }], Math.ceil(wm / 10) * 10, 'mm', null); for (const r of $('ptab').querySelectorAll('tr.pick')) r.setAttribute('aria-selected', String(r.dataset.k === S.sel)); phaseChart(); }

/* ---------- measure it yourself ---------- */
const VW = 448, VH = 886, M = { mode: null, s1: null, a: null, b: null };
const P3 = () => FL.par['3'];
const mT = () => +$('mt').value / 10;
function mText(t) { $('mstep').textContent = t; }
function mDraw() { const cv = $('mov'), w = cv.clientWidth, h = cv.clientHeight; if (!w) return; const d = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const x = cv.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); const px = p => [p[0] * w, p[1] * h];
  const mark = (p, col, lab) => { const q = px(p); x.strokeStyle = '#000'; x.lineWidth = 4; x.beginPath(); x.arc(q[0], q[1], 7, 0, 7); x.stroke(); x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.arc(q[0], q[1], 7, 0, 7); x.moveTo(q[0] - 11, q[1]); x.lineTo(q[0] + 11, q[1]); x.moveTo(q[0], q[1] - 11); x.lineTo(q[0], q[1] + 11); x.stroke(); x.font = '600 12px ' + css('--disp'); x.fillStyle = col; x.fillText(lab, q[0] + 11, q[1] - 9); };
  const sc = S.scale && S.scale.p; if (sc) { const a = px(sc[0]), b = px(sc[1]); x.strokeStyle = '#7fd6ff'; x.lineWidth = 2; x.setLineDash([5, 4]); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); x.setLineDash([]); mark(sc[0], '#7fd6ff', ''); mark(sc[1], '#7fd6ff', 'scale'); } else if (M.s1) mark(M.s1, '#7fd6ff', 'scale');
  if (M.a) mark(M.a.p, '#ffd23c', 'first, ' + M.a.t.toFixed(1) + ' s'); if (M.b) { const a = px(M.a.p), b = px(M.b.p); x.strokeStyle = '#ffd23c'; x.lineWidth = 2; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); mark(M.b.p, '#ff8a5c', 'later, ' + M.b.t.toFixed(1) + ' s'); } }
function mSeek() { const t = mT(), v = $('mvid'); $('mtime').textContent = t.toFixed(1) + ' s' + (t < P3().up ? ', 1 g' : t < 25 ? ', pull-up' : t < P3().out ? ', zero g' : t < P3().end ? ', pull-out' : ', 1 g'); if (v.readyState > 0) v.currentTime = Math.min(t, (v.duration || 75) - 0.05); }
function mClick(e) { const r = $('mov').getBoundingClientRect(), p = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height], dpx = (a, b) => Math.hypot((a[0] - b[0]) * VW, (a[1] - b[1]) * VH);
  if (M.mode === 'scale1') { M.s1 = p; S.scale = null; M.mode = 'scale2'; mText('Now tap another crossing a few squares away, along the same grid line.'); }
  else if (M.mode === 'scale2') { const sq = num($('msq').value) || 4, d = dpx(M.s1, p); if (d < 15) { mText('Those two marks are too close together. Tap a crossing farther away.'); return; } S.scale = { p: [M.s1, p], sq, mmpx: sq * 5 / d }; M.s1 = null; M.mode = null; mText(`Scale set: ${sq} squares = ${(sq * 5).toFixed(0)} mm. Now press Mark a speck.`); save(); }
  else if (M.mode === 'start') { M.a = { p, t: mT() }; M.b = null; M.mode = null; mText('Marked. Move the film forward a second or more, then press Mark it again later.'); }
  else if (M.mode === 'end') { const t = mT(); if (t - M.a.t < 0.25) { mText('Move the film forward first, then tap the same speck.'); return; } M.b = { p, t }; M.mode = null; const k = S.scale.mmpx, dist = dpx(M.a.p, p) * k, up = (M.a.p[1] - p[1]) * VH * k; S.ms.push({ t0: M.a.t, t1: t, d: +dist.toFixed(2), up: +up.toFixed(2) }); mText(`It moved ${dist.toFixed(1)} mm in ${(t - M.a.t).toFixed(1)} s. Added to your table.`); mTable(); save(); }
  else mText('Press Set the scale, Mark a speck or Mark it again later first.'); mDraw(); }
function mTable() { let h = '<thead><tr><th>From</th><th>To</th><th>Moved</th><th>Upward speed</th><th>Gravity then</th><th>Computer analysis</th><th></th></tr></thead><tbody>'; S.ms.forEach((m, i) => { const tm = (m.t0 + m.t1) / 2, r = P3().s[clamp(Math.round(tm - P3().s[0][0]), 0, P3().s.length - 1)]; h += `<tr><td>${m.t0.toFixed(1)} s</td><td>${m.t1.toFixed(1)} s</td><td>${m.d.toFixed(1)} mm</td><td>${(m.up / (m.t1 - m.t0)).toFixed(2)} mm/s</td><td>${(r[1] == null ? 1 : r[1]).toFixed(2)} g</td><td>${r[3] == null ? '' : r[3].toFixed(2) + ' mm/s'}</td><td><button data-del="${i}" aria-label="Remove measurement ${i + 1}" style="min-height:36px;padding:0 10px">✕</button></td></tr>`; }); $('mtab').innerHTML = h + (S.ms.length ? '' : '<tr><td colspan="7" style="text-align:left;white-space:normal">Nothing measured yet. Set the scale, then mark a speck at two different moments.</td></tr>') + '</tbody>'; }
function rowsUI() { $('eg').hidden = !S.rows.some(r => r.eg); $('rows').innerHTML = S.rows.map((r, i) => `<div class="rw"><div><label for="rh${i}">Distance climbed, mm</label><input id="rh${i}" inputmode="decimal" data-i="${i}" data-k="h" value="${r.h}"></div><div><label for="rs${i}">Time, s</label><input id="rs${i}" inputmode="decimal" data-i="${i}" data-k="t" value="${r.t}"></div><button data-del="${i}" aria-label="Remove timing ${i + 1}">✕</button></div>`).join('') || '<p class="sub" style="margin:0">No timings yet. Add one.</p>'; cmpChart(); }
function cmpChart() { const mine = S.rows.map(r => ({ h: num(r.h), t: num(r.t) })).filter(r => r.h && r.t).map((r, i) => ({ n: 'Your plume ' + (i + 1), v: r.h / r.t, c: '--heat' })), bars = [{ n: 'Flight, 1 g', v: FLT1, c: '--water' }, { n: 'Flight, 1.8 g', v: FLT18, c: '--water' }, ...mine], W = Math.max(320, $('cmp').clientWidth || 900), L = 104, R = 70, rh = 30, H = bars.length * rh + 40, lo = -1, hi = Math.max(2, Math.ceil(Math.log10(Math.max(...bars.map(b => b.v)) * 1.2))), X = v => L + (Math.log10(clamp(v, 0.1, 10 ** hi)) - lo) / (hi - lo) * (W - L - R); let s = '';
  for (let e = lo; e <= hi; e++) s += `<line class="ax" x1="${X(10 ** e)}" x2="${X(10 ** e)}" y1="6" y2="${H - 26}"/><text x="${X(10 ** e)}" y="${H - 8}" text-anchor="middle">${10 ** e}</text>`; bars.forEach((b, i) => { const y = 10 + i * rh; s += `<rect x="${L}" y="${y}" width="${Math.max(2, X(b.v) - L)}" height="${rh - 10}" rx="4" fill="var(${b.c})"/><text x="${L - 8}" y="${y + 14}" text-anchor="end">${b.n}</text><text x="${X(b.v) + 6}" y="${y + 14}" style="fill:var(--ink)">${b.v < 10 ? b.v.toFixed(2) : b.v.toFixed(0)} mm/s</text>`; }); $('cmp').setAttribute('viewBox', `0 0 ${W} ${H}`); $('cmp').innerHTML = s; }

/* ---------- tabs, loop, controls ---------- */
const TABS = ['plume', 'flight', 'parabolas', 'measure'];
function showTab(push) { if (!TABS.includes(S.tab)) S.tab = 'plume'; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.tab)); for (const t of TABS) $('v-' + t).hidden = t !== S.tab; if (push) { try { history.replaceState(null, '', '#' + S.tab); } catch (e) { try { location.hash = S.tab; } catch (e2) {} } } if (S.tab !== 'flight') setRPlay(false);
  if (S.tab === 'plume') ui(); if (S.tab === 'flight') pickPar(); if (S.tab === 'parabolas') { ptable(); drawPar(); } if (S.tab === 'measure') { loadClip($('mvid'), 'p3', () => { mSeek(); mDraw(); }); mSeek(); mTable(); rowsUI(); mText(S.scale ? 'Scale is set. Press Mark a speck, then tap a bright speck in the film.' : 'Start by pressing Set the scale, then tap a crossing of two grid lines.'); requestAnimationFrame(mDraw); } save(); }
let sinceRead = 0;
function frame(ts) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts; if (document.hidden || !cell) return;
  if (S.tab === 'plume') { if (!paused) { accT += dt * +$('speed').value; let n = 0; while (accT >= DT && n < 6) { cell.step(DT, S.g, 0); movePT(cell, PT, DT); accT -= DT; n++; if (!trace.length || cell.t - trace[trace.length - 1].t >= 1) { trace.push({ t: cell.t, g: S.g, c: cell.speeds().core }); while (trace.length && cell.t - trace[0].t > 120) trace.shift(); } } if (n >= 6) accT = 0; if (n) dirty = true; sinceRead += dt; } if (dirty) { dirty = false; drawCell('cell', cell, cell.T, Math.max(0.12, cell.tmax()), PT); drawTrace(); if (sinceRead > 0.4) { sinceRead = 0; readouts(); } } }
  else if (S.tab === 'flight') { const v = $('vid'); if (rplaying) { RT += dt * +$('rspeed').value; if (RT >= CLIP) { RT = CLIP; setRPlay(false); } rdirty = true; } if (rdirty && REP[S.par]) { rdirty = false; drawReplay(); if (v.readyState > 0) { const vt = Math.min(RT, (v.duration || 99) - 0.05); if (!rplaying || Math.abs(v.currentTime - vt) > 0.35) v.currentTime = vt; } } }
}
const seg = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.dataset.v); });
const tick = (id, L, f) => { $(id).innerHTML = L.map(l => `<button data-v="${l[1]}">${l[0]}</button>`).join(''); seg(id, v => { f(+v); ui(); }); };
function wire() {
  seg('tabs', v => { S.tab = v; showTab(true); });
  $('g').oninput = e => { S.g = e.target.value / 100; ui(); }; tick('gt', [['Zero', 0], ['Moon', 0.17], ['Mars', 0.38], ['Earth', 1], ['Pull-up, 1.8 g', 1.8]], v => { S.g = v; });
  $('pw').oninput = e => { S.pw = e.target.value / 10; ui(); }; tick('pwt', [['Off', 0], ['Flight, 3 W', 3], ['6 W', 6]], v => { S.pw = v; });
  $('gap').oninput = e => { S.gap = e.target.value / 10; ui(); }; tick('gapt', [['3 mm', 3], ['Flight, 5 mm', 5], ['8 mm', 8]], v => { S.gap = v; });
  seg('visc', v => { S.visc = +v; ui(); }); $('grid').onchange = e => { S.grid = e.target.checked; ui(); rdirty = true; }; $('specks').onchange = e => { S.specks = e.target.checked; ui(); };
  $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; $('pause').setAttribute('aria-pressed', String(paused)); };
  $('still').onclick = () => { cell.reset(); trace = []; PT = seedPT(); dirty = true; readouts(); }; $('steady').onclick = () => { S.g = 1; S.pw = 3; S.gap = 5; S.visc = 1; toSteady(); ui(); };
  $('adv').addEventListener('toggle', readouts);
  seg('par', v => { S.par = v; RT = 0; pickPar(); }); seg('fview', v => { S.fview = v; pickPar(); });
  $('rplay').onclick = () => { if (RT >= CLIP - 0.01) RT = 0; setRPlay(!rplaying); rdirty = true; }; $('rt').oninput = e => { RT = e.target.value / 1000 * CLIP; rdirty = true; }; $('rspeed').onchange = () => setRPlay(rplaying);
  const pick = e => { const r = e.target.closest('tr.pick'); if (r && (e.type === 'click' || e.key === 'Enter' || e.key === ' ')) { S.sel = r.dataset.k; drawPar(); save(); if (e.type !== 'click') e.preventDefault(); } }; $('ptab').addEventListener('click', pick); $('ptab').addEventListener('keydown', pick);
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); $('copied').textContent = 'Copied. Paste it into a spreadsheet.'; } catch (e) { $('copied').textContent = 'This browser blocked copying. Select the table and copy it by hand.'; } };
  $('copy').onclick = () => copy($('ptab').dataset.csv); $('copys').onclick = () => copy([['time_s', 'gravity_g', 'forward_accel_g', 'plume_speed_mm_s', 'whole_cell_speed_mm_s', 'stillness_0to1', 'pocket_depth_mm', 'pocket_width_mm']].concat(FL.par[S.sel].s).map(r => r.map(v => v == null ? '' : v).join('\t')).join('\n'));
  $('mt').oninput = mSeek; $('mback').onclick = () => { $('mt').value = clamp(+$('mt').value - 10, 0, 750); mSeek(); }; $('mfwd').onclick = () => { $('mt').value = clamp(+$('mt').value + 10, 0, 750); mSeek(); };
  $('mscale').onclick = () => { M.mode = 'scale1'; M.s1 = null; mText('Tap a place where two grid lines cross.'); }; $('mstart').onclick = () => { if (!S.scale) { mText('Set the scale first.'); return; } M.mode = 'start'; mText('Tap a bright speck, or the tip of a streak, that you can find again a moment later.'); };
  $('mend').onclick = () => { if (!M.a) { mText('Mark a speck first.'); return; } M.mode = 'end'; mText('Tap the same speck where it is now.'); }; $('mov').addEventListener('pointerdown', mClick);
  $('mtab').addEventListener('click', e => { const b = e.target.closest('button[data-del]'); if (b) { S.ms.splice(+b.dataset.del, 1); mTable(); save(); } }); $('mclear').onclick = () => { S.ms = []; M.a = M.b = null; mTable(); mDraw(); save(); };
  $('rows').addEventListener('input', e => { const i = e.target.dataset.i; if (i == null) return; S.rows[+i][e.target.dataset.k] = e.target.value; delete S.rows[+i].eg; $('eg').hidden = !S.rows.some(r => r.eg); cmpChart(); save(); });
  $('rows').addEventListener('click', e => { const b = e.target.closest('button[data-del]'); if (b) { S.rows.splice(+b.dataset.del, 1); rowsUI(); save(); } });
  $('addrow').onclick = () => { S.rows.push({ h: S.rows.length ? S.rows[S.rows.length - 1].h : '60', t: '' }); rowsUI(); save(); const el = $('rs' + (S.rows.length - 1)); if (el) el.focus(); }; $('clearrows').onclick = () => { S.rows = []; rowsUI(); save(); };
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.includes(h) && h !== S.tab) { S.tab = h; showTab(false); } });
  let lw = 0; new ResizeObserver(() => { dirty = rdirty = true; if (innerWidth !== lw && FL) { lw = innerWidth; if (S.tab === 'parabolas') drawPar(); if (S.tab === 'measure') { cmpChart(); mDraw(); } } }).observe(document.body);
  const th = () => { colors(); dirty = rdirty = true; if (FL && S.tab === 'parabolas') drawPar(); }; matchMedia('(prefers-color-scheme: dark)').addEventListener('change', th); new MutationObserver(th).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
async function boot(d) {
  if (d && d.S) Object.assign(S, d.S); const h = location.hash.slice(1); if (TABS.includes(h)) S.tab = h; colors(); wire();
  try { const [fl, st] = await Promise.all(['flight.json', 'steady.json'].map(u => fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }))); FL = fl; STEADY = { om: dec(st.om), T: dec(st.T), psi: dec(st.psi) }; }
  catch (e) { console.error(e); $('say').textContent = 'The cell did not load. Reload the page to try again.'; return; }
  cell = new CS.Cell({ eff: EFF }); toSteady(); applyParams(); showTab(false); requestAnimationFrame(frame);
}
if (window.claude && window.claude.hot) { window.claude.hot.snapshot(() => ({ S })); window.claude.hot.ready ? window.claude.hot.ready(boot) : boot(window.claude.hot.data || {}); } else boot({});
