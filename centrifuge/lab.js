/* Centrifuge Lab: page logic. The physics lives in spin.js. */
'use strict';
const $ = id => document.getElementById(id), SD = window.SpinDish, PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const RMM = 40, FLOWN = [94, 325, 597], GL = [0, 1, 1.8], SC = { 94: '#1a9d96', 325: 'var(--water)', 597: 'var(--heat)' };
const CLIPS = { P4: { file: 'p4', off: 5, dur: 70 }, P6: { file: 'p6', off: 70, dur: 90 } };
const ROWS0 = [{ r: '5', n: '12', h: '7', eg: 1 }, { r: '5', n: '17', h: '13', eg: 1 }];
let S = { tab: 'spin', rpm: 94, g: 1, vol: 80, turn: true, par: 'P4', rov: true, win: 'P6', rows: ROWS0 };
try { Object.assign(S, JSON.parse(localStorage.getItem('cfl1') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('cfl1', JSON.stringify(S)); } catch (e) {} };
let FL = null, C = {}, ang = 0, last = 0, dirty = true, MEAN = {};

function colors() { C = { ink: css('--ink'), mut: css('--mut'), line: css('--line'), water: css('--water'), heat: css('--heat'), panel: css('--panel'), stage: css('--stage') }; }
function ctx(id, hgt) { const c = $(id), w = c.clientWidth, d = Math.min(2, devicePixelRatio || 1); c.style.height = hgt + 'px'; if (c.width !== Math.round(w * d) || c.height !== Math.round(hgt * d)) { c.width = Math.round(w * d); c.height = Math.round(hgt * d); } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, hgt); return [x, w]; }
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) && v > 0 ? v : null; };
const shp = (rpm, g, vol) => SD.shape(rpm, g, (vol == null ? 80 : vol) * 1e-6);
const rbmm = (rpm, g, vol) => { const o = shp(rpm, g, vol); return o.kind === 'adrift' ? 0 : o.rb * 1000; };

/* ---------- drawing the dish ---------- */
const TEAL = [[20, 26, 44], [22, 122, 128], [53, 183, 176], [150, 228, 220]];
function teal(t) { t = clamp(t, 0, 1); if (t <= 0) return 'rgb(' + TEAL[0].join(',') + ')'; const a = t < 0.5 ? TEAL[1] : TEAL[2], b = t < 0.5 ? TEAL[2] : TEAL[3], u = t < 0.5 ? t * 2 : t * 2 - 1; return 'rgb(' + [0, 1, 2].map(k => Math.round(lerp(a[k], b[k], u))).join(',') + ')'; }
const BEAD = {};
function drawTop(id, o, a) {
  const cv = $(id), w = cv.clientWidth; if (!w) return; const [x] = ctx(id, w), c = w / 2, Rp = w * 0.40;
  x.fillStyle = '#2a50c8'; x.beginPath(); x.arc(c, c, Rp * 1.2, 0, 7); x.fill(); x.fillRect(c - Rp * 0.08, 0, Rp * 0.16, w); x.fillRect(0, c - Rp * 0.08, w, Rp * 0.16); x.fillStyle = '#e8bf2e'; x.beginPath(); x.arc(c, c, Rp * 1.13, 0, 7); x.fill(); x.fillStyle = '#9fb4b6'; x.beginPath(); x.arc(c, c, Rp * 1.04, 0, 7); x.fill();
  const n = 70; for (let i = n; i >= 1; i--) { const r = i / n, d = o.kind === 'adrift' ? 0.45 : SD.height(o, (r - 0.5 / n) * o.R) / o.H; x.fillStyle = teal(d <= 0 ? 0 : 0.25 + 0.75 * d); x.beginPath(); x.arc(c, c, r * Rp, 0, 7); x.fill(); }
  if (o.rb > 0 && o.kind !== 'adrift') { x.strokeStyle = 'rgba(214,160,60,.85)'; x.lineWidth = Math.max(2, Rp * 0.025); x.beginPath(); x.arc(c, c, o.rb / o.R * Rp, 0, 7); x.stroke(); }
  /* foam beads, placed as in the flight film: at the highest part of the liquid surface (the wall, or where the surface meets the lid) under gravity, just outside the core in zero g; one bead stays near the axis */
  const tgt = o.kind === 'adrift' ? 0.5 : o.kind === 'cyl' ? Math.min(0.93, o.rb / o.R + 0.18) : o.kind === 'par' ? Math.max(Math.min(0.93, o.rt / o.R), Math.min(0.93, o.rb / o.R + 0.08)) : 0.93, now = performance.now(), B = BEAD[id] || (BEAD[id] = { r: tgt, t: now });
  B.r += (tgt - B.r) * (1 - Math.exp(-Math.min(0.2, (now - B.t) / 1000) / 0.8)); B.t = now; if (Math.abs(tgt - B.r) > 0.002) { dirty = true; rdirty = true; } else B.r = tgt;
  x.fillStyle = '#f4b6d2'; const br = Math.max(2, Rp * 0.028); for (let i = 0; i < 9; i++) { const rr = (B.r - (i % 3 === 1 ? 0.035 : 0)) * Rp, th = a + Math.floor(i / 3) * 2.094 + (i % 3 - 1) * 0.085 / Math.max(0.3, B.r); x.beginPath(); x.arc(c + rr * Math.cos(th), c + rr * Math.sin(th), br, 0, 7); x.fill(); }
  if (o.kind !== 'adrift') { const rc = (o.kind === 'cyl' ? 0.12 : 0.07) * Rp, th = a * 1.6 + 1 + (id === 'rtop' ? RT * 1.5 : 0); x.beginPath(); x.arc(c + rc * Math.cos(th), c + rc * Math.sin(th), br, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.beginPath(); x.arc(c, c, Rp, 0, 7); x.stroke();
  if (o.kind === 'adrift') { x.fillStyle = '#fff'; x.font = '600 13px ' + css('--disp'); x.textAlign = 'center'; x.fillText('no spin, no gravity', c, c - 4); x.fillText('nothing sets the shape', c, c + 14); }
}
function drawCut(id, o) {
  const cv = $(id), w = cv.clientWidth; if (!w) return; const s = (w - 24) / 80, hh = o.H * 1000 * s, h = Math.round(hh + 46), [x] = ctx(id, h), x0 = 12, y0 = 26, X = r => x0 + (r + RMM) * s, Y = z => y0 + hh - (o.flip ? o.H * 1000 - z : z) * s;
  x.fillStyle = teal(0); x.fillRect(x0, y0, 80 * s, hh);
  if (o.kind === 'adrift') { x.fillStyle = teal(0.5); x.globalAlpha = 0.5; x.fillRect(x0, y0, 80 * s, hh); x.globalAlpha = 1; }
  else { x.fillStyle = teal(0.62); x.beginPath(); x.moveTo(X(-RMM), Y(0)); for (let i = 0; i <= 160; i++) { const r = -RMM + i / 2; x.lineTo(X(r), Y(SD.height(o, Math.abs(r) / 1000) * 1000)); } x.lineTo(X(RMM), Y(0)); x.closePath(); x.fill(); }
  x.strokeStyle = '#9fb4b6'; x.lineWidth = 3; x.strokeRect(x0, y0, 80 * s, hh); x.setLineDash([4, 4]); x.strokeStyle = C.mut; x.lineWidth = 1; x.beginPath(); x.moveTo(X(0), y0 - 12); x.lineTo(X(0), y0 + hh + 8); x.stroke(); x.setLineDash([]);
  x.fillStyle = C.mut; x.font = '12px ' + css('--disp'); x.textAlign = 'left'; x.fillText('lid', x0, y0 - 8); x.textAlign = 'right'; x.fillText('spin axis', X(0) - 6, y0 - 8); x.textAlign = 'left'; x.fillText('floor', x0, y0 + hh + 16); if (o.flip) { x.textAlign = 'right'; x.fillText('gravity reversed: liquid on the lid', x0 + 80 * s, y0 + hh + 16); }
}

/* ---------- spin tab ---------- */
let thrCurve = null, thrKey = '';
function curve() { const k = String(S.vol); if (k === thrKey) return thrCurve; thrKey = k; thrCurve = []; for (let g = 0.02; g <= 2.001; g += 0.04) thrCurve.push([g, SD.threshold(g, S.vol * 1e-6)]); return thrCurve; }
let mapInv = null;
function drawMap() {
  const [x, w] = ctx('map', 270), L = 44, R = 10, T = 10, Bm = 232, X = g => L + g / 2 * (w - L - R), Y = r => Bm - r / 600 * (Bm - T), cv = curve();
  x.fillStyle = C.water; x.globalAlpha = 0.12; x.beginPath(); x.moveTo(X(0), Y(0)); for (const [g, r] of cv) x.lineTo(X(g), Y(Math.min(r, 600))); x.lineTo(X(2), Y(600)); x.lineTo(X(0), Y(600)); x.closePath(); x.fill(); x.globalAlpha = 1;
  x.font = '12px ' + css('--disp'); x.strokeStyle = C.line; x.fillStyle = C.mut; x.lineWidth = 1; x.textAlign = 'right'; for (let r = 0; r <= 600; r += 200) { x.beginPath(); x.moveTo(L, Y(r)); x.lineTo(w - R, Y(r)); x.stroke(); x.fillText(r + '', L - 5, Y(r) + 4); } x.textAlign = 'center'; for (const g of [0, 0.5, 1, 1.5, 2]) x.fillText(g + ' g', clamp(X(g), L + 8, w - R - 12), Bm + 16); x.save(); x.translate(11, (T + Bm) / 2); x.rotate(-PI / 2); x.fillText('spin, rpm', 0, 0); x.restore();
  x.strokeStyle = C.water; x.lineWidth = 2.5; x.beginPath(); x.moveTo(X(0), Y(0)); for (const [g, r] of cv) x.lineTo(X(g), Y(Math.min(r, 600))); x.stroke(); x.fillStyle = C.water; x.textAlign = 'left'; x.fillText('core open', X(0.06), Y(520)); x.fillStyle = C.mut; x.textAlign = 'right'; x.fillText('floor covered', X(1.97), Y(30));
  for (const r of FLOWN) for (const g of GL) { const open = (MEAN[r + '@' + g] || 0) > 0.05; x.beginPath(); x.arc(X(g), Y(r), 6, 0, 7); x.fillStyle = open ? C.heat : C.panel; x.fill(); x.strokeStyle = C.heat; x.lineWidth = 2; x.stroke(); }
  x.beginPath(); x.arc(X(S.g), Y(S.rpm), 8, 0, 7); x.fillStyle = C.ink; x.fill(); x.strokeStyle = C.panel; x.lineWidth = 2; x.stroke(); mapInv = (px, py) => [clamp((px - L) / (w - L - R) * 2, 0, 2), clamp((Bm - py) / (Bm - T) * 600, 0, 600)];
}
function drawRG() {
  const [x, w] = ctx('rg', 270), L = 40, R = 10, T = 10, Bm = 232, X = g => L + g / 2 * (w - L - R), Y = r => Bm - r / 40 * (Bm - T);
  x.font = '12px ' + css('--disp'); x.strokeStyle = C.line; x.fillStyle = C.mut; x.lineWidth = 1; x.textAlign = 'right'; for (let r = 0; r <= 40; r += 10) { x.beginPath(); x.moveTo(L, Y(r)); x.lineTo(w - R, Y(r)); x.stroke(); x.fillText(r + '', L - 5, Y(r) + 4); } x.textAlign = 'left'; x.fillText('mm', L + 3, T + 10); x.textAlign = 'right'; x.fillText('dish wall', w - R - 2, Y(40) + 14); x.textAlign = 'center'; for (const g of [0, 0.5, 1, 1.5, 2]) x.fillText(g + ' g', clamp(X(g), L + 8, w - R - 12), Bm + 16);
  x.strokeStyle = C.water; x.lineWidth = 2.5; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= 100; i++) { const g = i / 50, r = S.rpm > 0 ? rbmm(S.rpm, Math.max(g, 0.0002), S.vol) : 0; i ? x.lineTo(X(g), Y(r)) : x.moveTo(X(g), Y(r)); } x.stroke();
  if (FLOWN.includes(S.rpm) && S.vol === 80) { for (const g of GL) { x.beginPath(); x.arc(X(g), Y((MEAN[S.rpm + '@' + g] || 0) * RMM), 6, 0, 7); x.fillStyle = C.heat; x.fill(); } x.fillStyle = C.heat; x.textAlign = 'left'; x.fillText('pink: the film at this spin', L + 34, T + 10); }
  x.beginPath(); x.arc(X(S.g), Y(rbmm(S.rpm, S.g, S.vol)), 8, 0, 7); x.fillStyle = C.ink; x.fill(); x.strokeStyle = C.panel; x.lineWidth = 2; x.stroke();
}
function ui() {
  $('rpm').value = S.rpm; $('rpmo').textContent = S.rpm + ' rpm'; $('g').value = Math.round(S.g * 100); $('go').textContent = S.g.toFixed(2) + ' g'; $('vol').value = S.vol; $('volo').textContent = S.vol + ' mL'; $('turn').checked = S.turn;
  const o = shp(S.rpm, S.g, S.vol), rb = o.kind === 'adrift' ? 0 : o.rb * 1000, thr = SD.threshold(S.g, S.vol * 1e-6), pull = SD.pull(S.rpm);
  $('rCore').textContent = o.kind === 'adrift' ? 'no shape' : rb > 0.3 ? (2 * rb).toFixed(0) + ' mm' : 'no core'; $('rPull').textContent = (pull < 10 ? pull.toFixed(2) : pull.toFixed(0)) + ' g'; $('rThr').textContent = S.g < 0.0005 ? 'any spin' : Math.round(thr) + ' rpm';
  let t;
  if (o.kind === 'adrift') t = 'With no spin and no gravity, nothing tells the liquid where to go. In a real dish surface tension would gather it against the walls.';
  else if (S.rpm === 0) t = 'No spin. Gravity holds the liquid flat on the floor of the dish, with the air above it.';
  else if (o.kind === 'cyl') t = 'With no gravity, any steady spin throws all the liquid to the wall and leaves a straight-sided core of air on the axis. The core is as wide as the air in the dish allows.';
  else if (rb > 0.3) t = `The spin pulls outward at the wall ${pull >= S.g ? (pull / S.g).toFixed(pull / S.g < 10 ? 1 : 0) + ' times as hard as' : 'less hard than'} gravity pulls down. The liquid surface is a steep bowl that reaches the floor, so the middle of the floor is dry.` + (o.rt < o.R - 1e-4 ? ' Beyond the sloping band the liquid touches the lid.' : '');
  else t = `The spin tilts the liquid surface into a shallow bowl, but gravity still keeps the floor covered. A core would open at ${Math.round(thr)} rpm, or if gravity fell below ${(() => { let lo = 0, hi = S.g; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; shp(S.rpm, m, S.vol).rb > 0 ? lo = m : hi = m; } return lo.toFixed(2); })()} g.`;
  $('say').textContent = t; $('cutcap').textContent = 'The dish is 80 mm across and 22 mm deep inside. Drawn to scale.' + (o.kind === 'par' && o.rb > 0 ? ' Seen from above, the darker ring is the sloping part of the surface.' : '');
  drawCut('cut', o); drawMap(); drawRG(); save(); dirty = true;
}

/* ---------- time charts ---------- */
function tchart(id, win, t0, t1, cur) {
  const [x, w] = ctx(id, 300), L = 38, R = 8, X = t => L + (t - t0) / (t1 - t0) * (w - L - R), Yg = g => 70 - g / 2 * 54, Y = v => 262 - v / 30 * 170, rows = win.s.filter(r => r[0] >= t0 && r[0] <= t1);
  x.font = '12px ' + css('--disp'); x.lineWidth = 1; x.strokeStyle = C.line; x.fillStyle = C.mut; x.textAlign = 'right'; for (const g of [0, 1, 2]) { x.beginPath(); x.moveTo(L, Yg(g)); x.lineTo(w - R, Yg(g)); x.stroke(); x.fillText(g + ' g', L - 4, Yg(g) + 4); } for (let v = 0; v <= 30; v += 10) { x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(w - R, Y(v)); x.stroke(); x.fillText(v + '', L - 4, Y(v) + 4); } x.textAlign = 'left'; x.fillText('core radius, mm', L + 3, Y(30) - 5);
  x.textAlign = 'center'; const st = t1 - t0 > 120 ? 30 : 15; for (let t = 0; t0 + t <= t1; t += st) x.fillText(t + ' s', clamp(X(t0 + t), L + 10, w - R - 12), 284);
  let pr = null; for (const r of rows) { if (![0, 94, 325, 597].includes(r[3]) || r[3] === pr) continue; if (pr != null) { x.strokeStyle = C.mut; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(X(r[0]), 86); x.lineTo(X(r[0]), 266); x.stroke(); x.setLineDash([]); x.fillStyle = C.mut; x.textAlign = r[0] - t0 > (t1 - t0) * 0.75 ? 'right' : 'left'; x.fillText(r[3] ? r[3] + ' rpm' : 'motor off', X(r[0]) + (x.textAlign === 'left' ? 4 : -4), 98); } pr = r[3]; }
  x.lineJoin = 'round'; const line = (f, col, lw, Yf) => { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); rows.forEach((r, i) => { const py = Yf(f(r)); i ? x.lineTo(X(r[0]), py) : x.moveTo(X(r[0]), py); }); x.stroke(); };
  line(r => r[1], C.mut, 1.8, Yg); line(r => rbmm(r[3], Math.abs(r[1]) < 0.0002 ? 0.0002 : r[1]), C.water, 2.2, Y); line(r => r[2] * RMM, C.heat, 2.2, Y);
  if (cur != null) { x.strokeStyle = C.ink; x.lineWidth = 2; x.beginPath(); x.moveTo(X(cur), 10); x.lineTo(X(cur), 266); x.stroke(); }
}

/* ---------- flight replay ---------- */
let RT = 0, rplaying = false, rdirty = true, vsrc = {};
const rowAt = (win, t) => { const a = win.s, i = clamp(Math.round((t - a[0][0]) * 2), 0, a.length - 1); return a[i]; };
async function loadClip(name) { const v = $('vid'); if (!vsrc[name]) { try { vsrc[name] = URL.createObjectURL(await (await fetch(name + '.mp4')).blob()); } catch (e) { vsrc[name] = name + '.mp4'; } } if (v.dataset.name !== name) { v.dataset.name = name; v.src = vsrc[name]; v.onloadeddata = () => { rdirty = true; }; } }
function setRPlay(on) { rplaying = on; $('rplay').textContent = on ? 'Pause' : 'Play'; const v = $('vid'); v.playbackRate = +$('rspeed').value; on ? v.play().catch(() => {}) : v.pause(); }
function drawReplay() {
  const cl = CLIPS[S.par], win = FL[S.par], t = RT + cl.off, r = rowAt(win, t), g = Math.abs(r[1]) < 0.0002 ? 0.0002 : r[1], o = shp(r[3], g); drawTop('rtop', o, ang); drawCut('rcut', o); tchart('rch', win, cl.off, cl.off + cl.dur, t); $('rt').value = Math.round(RT / cl.dur * 1000);
  const x = $('ov').getContext('2d'); x.clearRect(0, 0, 384, 384); if (S.rov && o.rb > 0) { const k = 167 / o.R; x.setLineDash([9, 7]); for (const [col, lw] of [['rgba(0,0,0,.6)', 5], ['#fff', 2.5]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.arc(192, 192, o.rb * k, 0, 7); x.stroke(); } x.setLineDash([]); if (o.rt < o.R - 1e-4) { x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.5; x.beginPath(); x.arc(192, 192, o.rt * k, 0, 7); x.stroke(); } }
  const gs = r[1].toFixed(2) + ' g', film = r[2] * RMM, mod = o.rb * 1000; let s;
  if (Math.abs(r[1]) < 0.08) s = `Zero g (${gs}) at ${r[3]} rpm. Nothing holds the liquid down, and the spin moves it out to the wall.`;
  else if (r[1] > 1.4) s = `High gravity (${gs}) at ${r[3]} rpm. Gravity presses the liquid toward the floor` + (mod > 0.3 || film > 2 ? ' and the core narrows.' : ' and the floor stays covered.');
  else s = `Gravity ${gs} at ${r[3]} rpm.` + (film > 2 ? ' The core is open.' : ' The floor is covered.');
  $('rsay').textContent = s + ` Core radius in the film: ${film > 1 ? film.toFixed(1) + ' mm' : 'none'}. In the model: ${mod > 0.3 ? mod.toFixed(1) + ' mm' : 'none'}.`;
}
function pickPar() { for (const b of $('par').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.par)); setRPlay(false); loadClip(CLIPS[S.par].file); $('rov').checked = S.rov; rdirty = true; save(); }

/* ---------- three spin settings ---------- */
function means() { const acc = {}; for (const k in FL) for (const r of FL[k].s) { const ph = Math.abs(r[1]) < 0.05 ? 0 : (r[1] > 0.93 && r[1] < 1.07) ? 1 : r[1] > 1.72 ? 1.8 : null; if (ph == null || !FLOWN.includes(r[3])) continue; (acc[r[3] + '@' + ph] = acc[r[3] + '@' + ph] || []).push(r[2]); } for (const k in acc) MEAN[k] = acc[k].reduce((a, b) => a + b, 0) / acc[k].length; }
function settings() {
  const W = Math.max(320, $('rgc').clientWidth || 900), H = 300, L = 44, R = 14, T = 16, Bm = 252, X = g => L + g / 2 * (W - L - R), Y = r => Bm - r / 40 * (Bm - T); let s = '';
  for (let r = 0; r <= 40; r += 10) s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${Y(r)}" y2="${Y(r)}"/><text x="${L - 6}" y="${Y(r) + 4}" text-anchor="end">${r}</text>`; s += `<text x="${L}" y="${T - 4}">core radius, mm</text>`; for (const g of [0, 0.5, 1, 1.5, 2]) s += `<text x="${X(g)}" y="${Bm + 18}" text-anchor="middle">${g} g</text>`; s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">gravity</text>`;
  for (const n of FLOWN) { let p = ''; for (let i = 0; i <= 100; i++) { const g = Math.max(i / 50, 0.0002); p += X(i / 50).toFixed(1) + ',' + Y(rbmm(n, g)).toFixed(1) + ' '; } s += `<polyline fill="none" stroke="${SC[n]}" stroke-width="2.5" points="${p}"/>`; for (const g of GL) s += `<circle cx="${X(g)}" cy="${Y((MEAN[n + '@' + g] || 0) * RMM)}" r="7" fill="${SC[n]}" stroke="var(--panel)" stroke-width="2"/>`; }
  $('rgc').setAttribute('viewBox', `0 0 ${W} ${H}`); $('rgc').innerHTML = s;
  let h = '<thead><tr><th>Spin</th><th>Pull at wall</th>' + GL.map(g => `<th>${g ? g + ' g' : 'Zero g'}, film</th><th>model</th>`).join('') + '</tr></thead><tbody>'; const csv = [['spin_rpm', 'pull_at_wall_g', ...GL.flatMap(g => [`film_${g}g_mm`, `model_${g}g_mm`])]];
  for (const n of FLOWN) { const v = GL.flatMap(g => [(MEAN[n + '@' + g] || 0) * RMM, rbmm(n, Math.max(g, 0.0002))]); h += `<tr><td>${n} rpm</td><td>${SD.pull(n).toFixed(SD.pull(n) < 1 ? 2 : 1)} g</td>${v.map(a => `<td>${a < 0.5 ? 'none' : a.toFixed(1)}</td>`).join('')}</tr>`; csv.push([n, SD.pull(n).toFixed(2), ...v.map(a => a.toFixed(1))]); }
  $('stab').innerHTML = h + '</tbody>'; $('stab').dataset.csv = csv.map(r => r.join('\t')).join('\n'); $('bThr').textContent = Math.round(SD.threshold(1)) + ' rpm';
  $('wins').innerHTML = Object.keys(FL).map(k => `<button data-v="${k}" aria-pressed="${k === S.win}">Parabola ${FL[k].n}: ${FL[k].label}</button>`).join(''); const win = FL[S.win]; $('wt').textContent = 'Parabola ' + win.n + ', second by second'; tchart('wch', win, 0, win.dur, null);
}

/* ---------- spin your own ---------- */
const rowCalc = r => { const R = num(r.r), n = num(r.n), h = num(r.h); if (!R || !n) return null; const rpm = n * 6, w = rpm * 2 * PI / 60, pred = w * w * (R / 100) ** 2 / (2 * SD.G0) * 1000; return { R, rpm, pred, h, moon: pred / 0.1654 }; };
function rowsUI() { $('eg').hidden = !S.rows.some(r => r.eg); $('rows').innerHTML = S.rows.map((r, i) => `<div class="rw"><div><label for="ra${i}">Inside radius, cm</label><input id="ra${i}" inputmode="decimal" data-i="${i}" data-k="r" value="${r.r}"></div><div><label for="rn${i}">Turns in 10 s</label><input id="rn${i}" inputmode="decimal" data-i="${i}" data-k="n" value="${r.n}"></div><div><label for="rh${i}">Rise at the wall, mm</label><input id="rh${i}" inputmode="decimal" data-i="${i}" data-k="h" value="${r.h}"></div><button data-del="${i}" aria-label="Remove spin ${i + 1}">✕</button></div>`).join('') || '<p class="sub" style="margin:0">No spins yet. Add one.</p>'; tryOut(); }
function tryOut() { const cs = S.rows.map(rowCalc).filter(Boolean), W = Math.max(280, $('pm').clientWidth || 520), H = 320, L = 46, R = 14, T = 14, Bm = 270, m = Math.max(20, ...cs.map(c => Math.max(c.pred, c.h || 0) * 1.15)), mx = Math.ceil(m / 10) * 10, X = v => L + v / mx * (W - L - R), Y = v => Bm - v / mx * (Bm - T), st = mx > 60 ? 20 : 10; let s = '';
  for (let v = 0; v <= mx; v += st) s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text><text x="${X(v)}" y="${Bm + 18}" text-anchor="middle">${v}</text>`; s += `<text x="${L}" y="${T - 3}">measured, mm</text><text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle">predicted, mm</text><line x1="${X(0)}" y1="${Y(0)}" x2="${X(mx)}" y2="${Y(mx)}" stroke="var(--water)" stroke-width="2"/>`; for (const c of cs) if (c.h) s += `<circle cx="${X(c.pred)}" cy="${Y(c.h)}" r="7" fill="var(--heat)" stroke="var(--panel)" stroke-width="2"/>`; $('pm').setAttribute('viewBox', `0 0 ${W} ${H}`); $('pm').innerHTML = s;
  $('ttab').innerHTML = '<thead><tr><th>Spin</th><th>Pull at wall</th><th>Predicted rise</th><th>Measured</th><th>Same spin on the Moon</th></tr></thead><tbody>' + (cs.map(c => `<tr><td>${c.rpm.toFixed(0)} rpm</td><td>${SD.pull(c.rpm, c.R / 100).toFixed(2)} g</td><td>${c.pred.toFixed(1)} mm</td><td>${c.h ? c.h + ' mm' : ''}</td><td>${c.moon.toFixed(0)} mm</td></tr>`).join('') || '<tr><td colspan="5">Enter a radius and a count of turns for at least one spin.</td></tr>') + '</tbody>'; }

/* ---------- tabs, loop, controls ---------- */
const TABS = ['spin', 'flight', 'settings', 'try'];
function showTab(push) { if (!TABS.includes(S.tab)) S.tab = 'spin'; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.tab)); for (const t of TABS) $('v-' + t).hidden = t !== S.tab; if (push) { try { history.replaceState(null, '', '#' + S.tab); } catch (e) { try { location.hash = S.tab; } catch (e2) {} } } if (S.tab !== 'flight') setRPlay(false); if (S.tab === 'spin') ui(); if (S.tab === 'flight') pickPar(); if (S.tab === 'settings') settings(); if (S.tab === 'try') rowsUI(); save(); }
function frame(ts) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts; if (document.hidden || !FL) return;
  if (S.tab === 'spin') { if (S.turn && S.rpm > 0) { ang += dt * Math.min(S.rpm, 300) / 60 * 2 * PI * 0.08; dirty = true; } if (dirty) { dirty = false; drawTop('top', shp(S.rpm, S.g, S.vol), ang); } }
  else if (S.tab === 'flight') { const v = $('vid'), cl = CLIPS[S.par]; if (rplaying) { RT += dt * +$('rspeed').value; if (RT >= cl.dur) { RT = cl.dur; setRPlay(false); } rdirty = true; } if (rdirty) { rdirty = false; drawReplay(); if (v.readyState > 0) { const vt = Math.min(RT, (v.duration || 999) - 0.05); if (!rplaying || Math.abs(v.currentTime - vt) > 0.35) v.currentTime = vt; } } }
}
const seg = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) f(b.dataset.v); });
const tick = (id, L, f) => { $(id).innerHTML = L.map(l => `<button data-v="${l[1]}">${l[0]}</button>`).join(''); seg(id, v => { f(+v); ui(); }); };
function wire() {
  seg('tabs', v => { S.tab = v; showTab(true); });
  $('rpm').oninput = e => { S.rpm = +e.target.value; ui(); }; tick('rpmt', [['Stopped', 0], ['94, flown', 94], ['325, flown', 325], ['597, flown', 597]], v => { S.rpm = v; });
  $('g').oninput = e => { S.g = e.target.value / 100; ui(); }; tick('gt', [['Zero', 0], ['Moon', 0.17], ['Mars', 0.38], ['Earth', 1], ['Pull-up, 1.8 g', 1.8]], v => { S.g = v; });
  $('vol').oninput = e => { S.vol = +e.target.value; ui(); }; tick('volt', [['40 mL', 40], ['Flight, 80 mL', 80], ['100 mL', 100]], v => { S.vol = v; }); $('turn').onchange = e => { S.turn = e.target.checked; save(); };
  $('map').addEventListener('pointerdown', e => { if (!mapInv) return; const r = $('map').getBoundingClientRect(), [g, n] = mapInv(e.clientX - r.left, e.clientY - r.top); S.g = Math.round(g * 100) / 100; S.rpm = Math.round(n); ui(); });
  seg('par', v => { S.par = v; RT = 0; pickPar(); }); $('rplay').onclick = () => { if (RT >= CLIPS[S.par].dur - 0.01) RT = 0; setRPlay(!rplaying); rdirty = true; }; $('rt').oninput = e => { RT = e.target.value / 1000 * CLIPS[S.par].dur; rdirty = true; }; $('rspeed').onchange = () => setRPlay(rplaying); $('rov').onchange = e => { S.rov = e.target.checked; rdirty = true; save(); };
  seg('wins', v => { S.win = v; settings(); save(); });
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); $('copied').textContent = 'Copied. Paste it into a spreadsheet.'; } catch (e) { $('copied').textContent = 'This browser blocked copying. Select the table and copy it by hand.'; } };
  $('copy').onclick = () => copy($('stab').dataset.csv); $('copys').onclick = () => copy([['time_s', 'gravity_g', 'core_radius_film_mm', 'spin_rpm', 'core_radius_model_mm']].concat(FL[S.win].s.map(r => [r[0], r[1], (r[2] * RMM).toFixed(1), r[3], rbmm(r[3], Math.abs(r[1]) < 0.0002 ? 0.0002 : r[1]).toFixed(1)])).map(r => r.join('\t')).join('\n'));
  $('rows').addEventListener('input', e => { const i = e.target.dataset.i; if (i == null) return; S.rows[+i][e.target.dataset.k] = e.target.value; delete S.rows[+i].eg; $('eg').hidden = !S.rows.some(r => r.eg); tryOut(); save(); });
  $('rows').addEventListener('click', e => { const b = e.target.closest('button[data-del]'); if (b) { S.rows.splice(+b.dataset.del, 1); rowsUI(); save(); } });
  $('addrow').onclick = () => { S.rows.push({ r: S.rows.length ? S.rows[S.rows.length - 1].r : '5', n: '', h: '' }); rowsUI(); save(); const el = $('rn' + (S.rows.length - 1)); if (el) el.focus(); }; $('clearrows').onclick = () => { S.rows = []; rowsUI(); save(); };
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.includes(h) && h !== S.tab) { S.tab = h; showTab(false); } });
  let lw = 0; new ResizeObserver(() => { dirty = rdirty = true; if (innerWidth !== lw && FL) { lw = innerWidth; if (S.tab === 'spin') ui(); if (S.tab === 'settings') settings(); if (S.tab === 'try') tryOut(); } }).observe(document.body);
  const th = () => { colors(); dirty = rdirty = true; if (FL && S.tab === 'spin') ui(); if (FL && S.tab === 'settings') settings(); }; matchMedia('(prefers-color-scheme: dark)').addEventListener('change', th); new MutationObserver(th).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
async function boot(d) {
  if (d && d.S) Object.assign(S, d.S); const h = location.hash.slice(1); if (TABS.includes(h)) S.tab = h; colors(); wire();
  try { const r = await fetch('flight.json'); if (!r.ok) throw new Error(r.status); FL = await r.json(); } catch (e) { console.error(e); $('say').textContent = 'The flight data did not load. Reload the page to try again.'; return; }
  means(); showTab(false); requestAnimationFrame(frame);
}
if (window.claude && window.claude.hot) { window.claude.hot.snapshot(() => ({ S })); window.claude.hot.ready ? window.claude.hot.ready(boot) : boot(window.claude.hot.data || {}); } else boot({});
