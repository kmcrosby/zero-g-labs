/* Artificial Gravity Lab: page logic and physics (a = w^2 r about the center of mass). */
'use strict';
const $ = id => document.getElementById(id), PI = Math.PI, G0 = 9.80665;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const gAt = (rpm, r) => Math.pow(rpm * 2 * PI / 60, 2) * r / G0;
const rpmFor = (g, r) => Math.sqrt(g * G0 / r) * 60 / (2 * PI);
const TEAMS = {
  perez: { c: '#2563c9', teacher: 'Dustin Perez', org: 'Robert Crippen Elementary', team: '', target: 0.20, rc: 0.40, rp: 0.20, rpm: 21.1, ratio: 2, mass: 213, dia: 0.60,
    note: 'The lightest of the four, built for a gentle 0.20 g, a little more than the Moon.' },
  lopez: { c: '#1a9d6a', teacher: 'Pamela Lopez', org: 'Club Constelación Quetzal', team: 'Constelación Quetzal', target: 0.38, rc: 0.417, rp: 0.208, rpm: 28.6, ratio: 2, mass: 587, dia: 0.625,
    note: 'Aimed at Mars gravity, with a propulsion module twice the mass of the crew module.' },
  stamas: { c: '#b02a5b', teacher: 'Domina Stamas', org: 'Westlake Charter High School', team: 'Blip-A Squad', target: 0.40, rc: 0.469, rp: 0.161, rpm: 27.6, ratio: 2.913, mass: 800, dia: 0.63,
    note: 'A heavy propulsion module pulls the balance point close to it, leaving the crew on the longest arm of the four designs.' },
  meschkat: { c: '#6d4bc4', teacher: 'Claire Meschkat', org: 'Open Door Christian School', team: "Rocky's Recruits", target: 0.38, rc: 0.461, rp: 0.229, rpm: 27.2, ratio: 2, mass: 785, dia: 0.69,
    note: 'The class weighed Moon, Mars and half-Earth gravity and chose Mars.' }
};
const ORDER = ['perez', 'lopez', 'stamas', 'meschkat'], TABS = ['design', 'teams', 'flight', 'further'];
const LEVELS = [[0.17, 'Moon'], [0.38, 'Mars'], [0.5, 'half Earth'], [1, 'Earth']];
const ROWS0 = [{ r: '10', n: '12', a: '0.55', eg: 1 }, { r: '10', n: '8', a: '0.27', eg: 1 }];
let S = { tab: 'design', mode: 'model', rpm: 28.6, rc: 0.417, ratio: 2, mass: 587, turn: true, fteam: 'perez', fpar: {}, cR: 10, cH: 1.5, rows: ROWS0, ship: { rpm: 2, rc: 85 } };
try { Object.assign(S, JSON.parse(localStorage.getItem('agl1') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('agl1', JSON.stringify(S)); } catch (e) {} };
let FL = null, C = {}, ang = 0, last = 0, dirty = true;
const ship = () => S.mode === 'ship';
const LIM = () => ship() ? { rmax: 6, r0: 10, r1: 1000 } : { rmax: 60, r0: 0.10, r1: 0.60 };
function colors() { C = { ink: css('--ink'), mut: css('--mut'), line: css('--line'), acc: css('--water'), cy: css('--heat'), panel: css('--panel'), stage: css('--stage'), sel: css('--sel'), font: css('--disp') || 'sans-serif' }; }
function ctx(id, hgt) { const c = $(id), w = c.clientWidth, d = Math.min(2, devicePixelRatio || 1); c.style.height = hgt + 'px'; if (c.width !== Math.round(w * d) || c.height !== Math.round(hgt * d)) { c.width = Math.round(w * d); c.height = Math.round(hgt * d); } const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, hgt); return [x, w]; }
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) && v > 0 ? v : null; };
const f2 = v => v.toFixed(2), fr = v => ship() ? (v < 100 ? v.toFixed(1) : v.toFixed(0)) + ' m' : (v * 100).toFixed(1) + ' cm';
function nearest(g) { let b = null; for (const [v, n] of LEVELS) if (Math.abs(g - v) / v < 0.08) b = n; return b; }

/* ---------- slider mappings ---------- */
const rc2v = r => ship() ? Math.round(1000 * Math.log(r / 10) / Math.log(100)) : Math.round((r - 0.10) / 0.50 * 1000);
const v2rc = v => ship() ? 10 * Math.pow(100, v / 1000) : 0.10 + v / 1000 * 0.50;
const rpm2v = r => Math.round(r * (ship() ? 100 : 10)), v2rpm = v => v / (ship() ? 100 : 10);

/* ---------- design tab ---------- */
function drawShip() {
  const cv = $('ship'), w = cv.clientWidth; if (!w) return; const h = Math.min(w, 300), [x] = ctx('ship', h), cx = w / 2, cy = h / 2;
  const rp = S.rc / S.ratio, half = ship() ? S.rc * 1.25 : 0.72, sc = (Math.min(w, h * 1.6) / 2 - 8) / half;
  const g = gAt(S.rpm, S.rc), gp = g / S.ratio, a = S.turn ? ang : 0, ca = Math.cos(a), sa = Math.sin(a);
  x.strokeStyle = C.line; x.lineWidth = 1; x.setLineDash([3, 5]); x.beginPath(); x.arc(cx, cy, S.rc * sc, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, rp * sc, 0, 7); x.stroke(); x.setLineDash([]);
  const P = (r) => [cx + r * sc * ca, cy + r * sc * sa];
  const [ax, ay] = P(S.rc), [bx, by] = P(-rp);
  x.strokeStyle = C.mut; x.lineWidth = 2; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
  const sz = clamp(Math.min(w, h) * 0.075, 12, 22), sp = sz * Math.cbrt(S.ratio);
  const box = (px, py, s, col, lab) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.roundRect(-s * 0.7, -s, s * 1.4, s * 2, 5); x.fill(); x.restore(); x.fillStyle = C.ink; x.font = '600 12px ' + C.font; x.textAlign = 'center'; x.fillText(lab, px, py + (py > cy ? s + 16 : -s - 8)); };
  const arrow = (px, py, dir, len, col) => { if (len < 3) return; const ex = px + dir * len * ca, ey = py + dir * len * sa; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 3; x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey); x.stroke(); const t = Math.atan2(ey - py, ex - px); x.beginPath(); x.moveTo(ex + 7 * Math.cos(t), ey + 7 * Math.sin(t)); x.lineTo(ex + 6 * Math.cos(t + 2.4), ey + 6 * Math.sin(t + 2.4)); x.lineTo(ex + 6 * Math.cos(t - 2.4), ey + 6 * Math.sin(t - 2.4)); x.fill(); };
  box(bx, by, sp, C.mut, 'propulsion'); box(ax, ay, sz, C.acc, 'crew');
  const al = Math.min(1.2, g) * 60, pl = Math.min(1.2, gp) * 60;
  arrow(ax + sz * 0.7 * ca, ay + sz * 0.7 * sa, 1, al, C.cy); arrow(bx - sp * 0.7 * ca, by - sp * 0.7 * sa, -1, pl, C.cy);
  x.fillStyle = C.ink; x.beginPath(); x.arc(cx, cy, 4, 0, 7); x.fill(); x.fillStyle = C.mut; x.font = '12px ' + C.font; x.textAlign = 'center'; x.fillText('balance point', cx - 46 * sa, cy + 4 + 18 * ca);
  x.textAlign = 'left'; x.fillText(ship() ? 'tether ' + (S.rc + rp).toFixed(0) + ' m, real time' : 'tether ' + ((S.rc + rp) * 100).toFixed(0) + ' cm', 6, h - 6);
}
function axes(x, w, h, m, xr, yr, xt, yt, xl, yl, logx) {
  const X = v => m.l + (logx ? Math.log(v / xr[0]) / Math.log(xr[1] / xr[0]) : (v - xr[0]) / (xr[1] - xr[0])) * (w - m.l - m.r), Y = v => h - m.b - (v - yr[0]) / (yr[1] - yr[0]) * (h - m.t - m.b);
  x.font = '12px ' + C.font; x.fillStyle = C.mut; x.strokeStyle = C.line; x.lineWidth = 1;
  for (const t of xt) { x.beginPath(); x.moveTo(X(t), m.t); x.lineTo(X(t), h - m.b); x.stroke(); x.textAlign = 'center'; x.fillText(String(t), X(t), h - m.b + 15); }
  for (const t of yt) { x.beginPath(); x.moveTo(m.l, Y(t)); x.lineTo(w - m.r, Y(t)); x.stroke(); x.textAlign = 'right'; x.fillText(String(t), m.l - 6, Y(t) + 4); }
  x.textAlign = 'center'; x.fillText(xl, (m.l + w - m.r) / 2, h - 4); x.save(); x.translate(12, (m.t + h - m.b) / 2); x.rotate(-PI / 2); x.fillText(yl, 0, 0); x.restore();
  return [X, Y];
}
function drawCurve() {
  const [x, w] = ctx('gcurve', 250); if (!w) return; const L = LIM(), m = { l: 46, r: 12, t: 12, b: 38 }, ymax = 1.2;
  const xt = ship() ? [0, 1, 2, 3, 4, 5, 6] : [0, 10, 20, 30, 40, 50, 60];
  const [X, Y] = axes(x, w, 250, m, [0, L.rmax], [0, ymax], xt, [0, 0.2, 0.4, 0.6, 0.8, 1, 1.2], 'turns a minute', 'gravity, g');
  x.fillStyle = C.sel; x.globalAlpha = 0.8; x.fillRect(m.l, Y(0.5), w - m.l - m.r, Y(0.15) - Y(0.5)); x.globalAlpha = 1;
  x.fillStyle = C.mut; x.textAlign = 'right'; x.fillText('challenge band', w - m.r - 6, Y(0.15) - 6);
  const lim = ship() ? 2 : 40; x.strokeStyle = C.acc; x.setLineDash([5, 4]); x.lineWidth = 1.5; x.beginPath(); x.moveTo(X(lim), m.t); x.lineTo(X(lim), 250 - m.b); x.stroke(); x.setLineDash([]);
  x.fillStyle = C.acc; { const rt = X(lim) + 110 > w; x.textAlign = rt ? 'right' : 'left'; x.fillText(ship() ? 'comfort guideline' : 'spin limit', X(lim) + (rt ? -5 : 5), m.t + 12); }
  x.save(); x.beginPath(); x.rect(m.l, m.t, w - m.l - m.r, 250 - m.t - m.b); x.clip(); x.strokeStyle = C.cy; x.lineWidth = 3; x.beginPath(); for (let i = 0; i <= 120; i++) { const r = L.rmax * i / 120, g = gAt(r, S.rc); i ? x.lineTo(X(r), Y(g)) : x.moveTo(X(r), Y(g)); } x.stroke(); x.restore();
  const g = gAt(S.rpm, S.rc), py = Y(Math.min(g, ymax)); x.fillStyle = C.ink; x.strokeStyle = C.panel; x.lineWidth = 2; x.beginPath(); x.arc(X(S.rpm), py, 7, 0, 7); x.fill(); x.stroke();
  if (g > ymax) { x.fillStyle = C.ink; x.textAlign = 'right'; x.fillText(f2(g) + ' g, off the chart', X(S.rpm) - 10, m.t + 12); }
  $('curvecap').textContent = 'The curve is for a crew module ' + fr(S.rc) + ' from the balance point. Double the spin and the gravity is four times as large.';
}
let MAP = null;
function drawMap() {
  const [x, w] = ctx('map', 300); if (!w) return; const L = LIM(), m = { l: 46, r: 14, t: 12, b: 38 }, sh = ship();
  const [X, Y] = axes(x, w, 300, m, [L.r0, L.r1], [0, L.rmax], sh ? [10, 30, 100, 300, 1000] : [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], sh ? [0, 1, 2, 3, 4, 5, 6] : [0, 10, 20, 30, 40, 50, 60], 'crew module distance from the balance point, m', 'turns a minute', sh);
  MAP = { X, Y, m, w, L, sh };
  const R = i => sh ? L.r0 * Math.pow(L.r1 / L.r0, i / 100) : L.r0 + (L.r1 - L.r0) * i / 100;
  x.save(); x.beginPath(); x.rect(m.l, m.t, w - m.l - m.r, 300 - m.t - m.b); x.clip();
  x.fillStyle = C.sel; x.globalAlpha = 0.85; x.beginPath(); for (let i = 0; i <= 100; i++) { const r = R(i); x.lineTo(X(r), Y(rpmFor(0.5, r))); } for (let i = 100; i >= 0; i--) { const r = R(i); x.lineTo(X(r), Y(rpmFor(0.15, r))); } x.fill(); x.globalAlpha = 1;
  x.font = '12px ' + C.font;
  LEVELS.forEach(([g, n], k) => { x.strokeStyle = C.cy; x.lineWidth = g === 1 ? 2.5 : 1.5; x.beginPath(); for (let i = 0; i <= 100; i++) { const r = R(i), y = Y(rpmFor(g, r)); i ? x.lineTo(X(r), y) : x.moveTo(X(r), y); } x.stroke(); const r = R(sh ? 14 + k * 15 : 97 - k * 9), yy = Y(rpmFor(g, r)); x.fillStyle = C.ink; x.textAlign = sh ? 'left' : 'right'; if (yy > m.t + 10) x.fillText(n, X(r) + (sh ? 4 : 0), yy - 5); });
  const lim = sh ? 2 : 40; x.strokeStyle = C.acc; x.setLineDash([5, 4]); x.lineWidth = 1.5; x.beginPath(); x.moveTo(m.l, Y(lim)); x.lineTo(w - m.r, Y(lim)); x.stroke(); x.setLineDash([]); x.fillStyle = C.acc; x.textAlign = 'left'; x.textAlign = sh ? 'right' : 'left'; x.fillText(sh ? 'comfort guideline' : 'spin limit, 40 turns a minute', sh ? w - m.r - 6 : m.l + 6, Y(lim) - 5);
  if (!sh) for (const k of ORDER) { const t = TEAMS[k]; x.fillStyle = t.c; x.strokeStyle = C.panel; x.lineWidth = 2; x.beginPath(); x.arc(X(t.rc), Y(t.rpm), 7, 0, 7); x.fill(); x.stroke(); }
  x.restore();
  const px = X(clamp(S.rc, L.r0, L.r1)), py = Y(clamp(S.rpm, 0, L.rmax)); x.strokeStyle = C.ink; x.lineWidth = 2.5; x.beginPath(); x.arc(px, py, 11, 0, 7); x.stroke(); x.beginPath(); x.moveTo(px - 16, py); x.lineTo(px - 6, py); x.moveTo(px + 6, py); x.lineTo(px + 16, py); x.moveTo(px, py - 16); x.lineTo(px, py - 6); x.moveTo(px, py + 6); x.lineTo(px, py + 16); x.stroke();
  $('mapkey').innerHTML = (sh ? '' : ORDER.map(k => `<span><i style="background:${TEAMS[k].c}"></i>${TEAMS[k].teacher.split(' ')[1]}</span>`).join('')) + '<span><i style="background:var(--sel);outline:1px solid var(--line)"></i>challenge band</span><span>◎ your ship</span>';
}
function mapTap(e) { if (!MAP) return; const b = $('map').getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top, M = MAP, fx = clamp((px - M.m.l) / (M.w - M.m.l - M.m.r), 0, 1), fy = clamp((300 - M.m.b - py) / (300 - M.m.t - M.m.b), 0, 1);
  S.rc = M.sh ? M.L.r0 * Math.pow(M.L.r1 / M.L.r0, fx) : M.L.r0 + fx * (M.L.r1 - M.L.r0); S.rpm = Math.round(fy * M.L.rmax * (M.sh ? 100 : 10)) / (M.sh ? 100 : 10); ui(); save(); }
function ui() {
  const L = LIM(), sh = ship(); S.rc = clamp(S.rc, L.r0, L.r1); S.rpm = clamp(S.rpm, 0, L.rmax); S.ratio = clamp(S.ratio, 1, 4);
  for (const b of $('mode').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.mode));
  $('rpm').max = sh ? 600 : 600; $('rpm').value = rpm2v(S.rpm); $('rc').value = rc2v(S.rc); $('ratio').value = Math.round(S.ratio * 10); $('mass').value = S.mass; $('turn').checked = S.turn;
  $('rpmo').textContent = S.rpm.toFixed(sh ? 2 : 1) + ' turns a minute'; $('rco').textContent = fr(S.rc); $('ratioo').textContent = S.ratio.toFixed(1) + ' to 1'; $('masso').textContent = S.mass + ' g';
  $('massbox').hidden = sh;
  const g = gAt(S.rpm, S.rc), gp = g / S.ratio, rp = S.rc / S.ratio;
  $('rG').textContent = f2(g) + ' g'; $('rP').textContent = f2(gp) + ' g';
  if (sh) { $('rX').textContent = (Math.min(1, 1.7 / S.rc) * 100).toFixed(S.rc > 100 ? 1 : 0) + '%'; $('rXl').textContent = 'lighter at your head than at your feet'; }
  else { const T = S.mass / 1000 / (1 + S.ratio) * g * G0; $('rX').textContent = T.toFixed(2) + ' N'; $('rXl').textContent = 'pull in the tether'; }
  const nm = nearest(g), per = S.rpm > 0 ? 60 / S.rpm : 0; let s = S.rpm === 0 ? 'Not spinning. Everything aboard floats.' : 'One turn every ' + (per < 10 ? per.toFixed(1) : per.toFixed(0)) + ' seconds, with the crew ' + fr(S.rc) + ' from the balance point, gives ' + f2(g) + ' g' + (nm ? ', about ' + (nm === 'Earth' ? 'Earth' : nm === 'half Earth' ? 'half of Earth' : 'the ' + nm).replace('the Mars', 'Mars') + ' gravity.' : '.');
  if (S.rpm > 0) { if (sh) s += S.rpm > 2 ? ' That spin is faster than the comfort guideline; a longer tether would let it turn more slowly.' : ' The spin is slow enough for comfort.' + (g < 0.15 ? ' The gravity is weak, though.' : ''); else s += (g < 0.15 ? ' Below the challenge band.' : g > 0.5 ? ' Above the challenge band.' : ' Inside the challenge band.') + (S.rpm > 40 ? ' Over the 40 turn limit.' : ''); }
  s += ' The propulsion module sits ' + fr(rp) + ' out on the other side.'; $('say').textContent = s;
  $('mapcap').textContent = sh ? 'Each curve is one level of gravity. A full-size ship needs a long tether to keep the spin slow. Tap to set radius and spin.' : 'Each curve is one level of gravity. A small ship has to spin fast; a large one can turn slowly. The dots are the four flown designs. Tap to set radius and spin.';
  for (const b of $('load').children) { const t = TEAMS[b.dataset.k]; b.setAttribute('aria-pressed', String(!sh && Math.abs(S.rpm - t.rpm) < 0.05 && Math.abs(S.rc - t.rc) < 0.0006 && Math.abs(S.ratio - t.ratio) < 0.06)); }
  drawCurve(); drawMap(); dirty = true;
}
function loadTeam(k) { const t = TEAMS[k]; if (ship()) S.ship = { rpm: S.rpm, rc: S.rc }; S.mode = 'model'; S.rpm = t.rpm; S.rc = t.rc; S.ratio = Math.round(t.ratio * 10) / 10; S.mass = Math.round(t.mass / 10) * 10; ui(); save(); }
function setMode(v) { if (v === S.mode) return; if (v === 'ship') { S.model = { rpm: S.rpm, rc: S.rc }; S.rpm = S.ship.rpm; S.rc = S.ship.rc; } else { S.ship = { rpm: S.rpm, rc: S.rc }; const m = S.model || { rpm: 28.6, rc: 0.417 }; S.rpm = m.rpm; S.rc = m.rc; } S.mode = v; ui(); save(); }

/* ---------- team cards ---------- */
function teamCards() { const el = $('teamcards'); if (el.dataset.done) return; el.dataset.done = 1;
  el.innerHTML = ORDER.map(k => { const t = TEAMS[k], ln = t.teacher.split(' ')[1]; return `<article class="team" style="--c:${t.c}"><div class="hd"><img class="pt" src="patch_${k}.jpg" alt="Mission patch designed by the ${ln} team" loading="lazy"><div><h2>${t.team || t.teacher + "'s class"}</h2><p class="who">${t.teacher}, ${t.org}</p></div><img src="face_${k}.jpg" alt="${t.teacher} in flight suit" loading="lazy"></div>
<dl><div><dt>target at the crew module</dt><dd>${f2(t.target)} g</dd></div><div><dt>design spin</dt><dd>${t.rpm} rpm</dd></div><div><dt>crew arm</dt><dd>${(t.rc * 100).toFixed(1)} cm</dd></div><div><dt>mass</dt><dd>${t.mass} g</dd></div></dl>
<p>${t.note} Propulsion module ${t.ratio.toFixed(1)} times the crew module's mass, ${(t.rp * 100).toFixed(1)} cm from the balance point; ${(t.dia * 100).toFixed(0)} cm across when deployed.</p>
<img class="dr" src="draw_${k}.jpg" alt="Design drawing from the ${ln} team" loading="lazy"><div class="bar"><button data-load="${k}">Try this design</button><button data-fl="${k}">See its flight</button></div></article>`; }).join('');
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.load) { loadTeam(b.dataset.load); S.tab = 'design'; showTab(true); scrollTo(0, 0); } else if (b.dataset.fl) { S.fteam = b.dataset.fl; S.tab = 'flight'; showTab(true); scrollTo(0, 0); } };
}

/* ---------- flight tab ---------- */
function steady(p) { const t = p.t, r = p.r; let best = null; for (let i = 0; i < t.length; i++) { if (t[i] < 1 || t[i] + 3 > p.dur - 1) continue; let n = 0, s = 0, q = 0; for (let j = i; j < t.length && t[j] <= t[i] + 3; j++) { n++; s += r[j]; q += r[j] * r[j]; } if (n < 8) continue; const mu = s / n, sd = Math.sqrt(Math.max(0, q / n - mu * mu)); if (mu > 0.08 && Math.max(...r.slice(i, i + n)) < 1.95 && (!best || sd / mu < best.cv)) best = { t0: t[i], mu, sd, cv: sd / mu }; } return best; }
function prep() { for (const k of ['perez', 'stamas']) { for (const p of FL[k].par) p.st = p.spin ? steady(p) : null; FL[k].spun = FL[k].par.filter(p => p.st && p.st.cv < 0.6); if (!S.fpar[k] || !FL[k].spun.some(p => p.n === S.fpar[k])) { const pref = k === 'perez' ? 8 : 11, b = FL[k].spun.find(q => q.n === pref) || FL[k].spun[0]; S.fpar[k] = b ? b.n : 0; } } }
function summary() { const W = 900, H = 240, l = 150, r = 20, t = 14, b = 40, gm = 1.3, X = g => l + g / gm * (W - l - r), rowh = (H - t - b) / 4; let s = '';
  for (let g = 0; g <= 1.2001; g += 0.2) s += `<line class="ax" x1="${X(g)}" x2="${X(g)}" y1="${t}" y2="${H - b}"/><text x="${X(g)}" y="${H - b + 16}" text-anchor="middle">${g.toFixed(1)}</text>`;
  s += `<rect x="${X(0.15)}" y="${t}" width="${X(0.5) - X(0.15)}" height="${H - t - b}" fill="var(--sel)" opacity=".7"/><text x="${(X(0.15) + X(0.5)) / 2}" y="${t + 12}" text-anchor="middle">challenge band</text><text x="${(l + W - r) / 2}" y="${H - 4}" text-anchor="middle">gravity at the crew module, g</text>`;
  ORDER.forEach((k, i) => { const T = TEAMS[k], y = t + rowh * (i + 0.5); s += `<text x="${l - 10}" y="${y + 4}" text-anchor="end" style="fill:var(--ink);font-weight:600;font-size:14px">${T.teacher.split(' ')[1]}</text><rect x="${X(0)}" y="${y - 9}" width="${X(T.target) - X(0)}" height="18" rx="3" fill="${T.c}" opacity=".3"/><line x1="${X(T.target)}" x2="${X(T.target)}" y1="${y - 13}" y2="${y + 13}" stroke="${T.c}" stroke-width="3"/>`;
    if (FL && FL[k]) for (const p of FL[k].spun) s += `<circle cx="${X(Math.min(gm, p.st.mu))}" cy="${y}" r="6" fill="${T.c}" stroke="var(--panel)" stroke-width="1.5"><title>Parabola ${p.n}: ${f2(p.st.mu)} g</title></circle>`;
    if (k === 'lopez') s += `<circle cx="${X(1.12)}" cy="${y}" r="6" fill="${T.c}" stroke="var(--panel)" stroke-width="1.5"/><text x="${X(1.12)}" y="${y - 11}" text-anchor="middle">parabola 7, read from her plot</text>`;
    if (k === 'meschkat') s += `<circle cx="${X(T.target)}" cy="${y}" r="7" fill="none" stroke="${T.c}" stroke-width="2.5"/><text x="${X(T.target) + 14}" y="${y + 4}">reached her target, by her own video analysis; numbers to come</text>`; });
  $('sumc').innerHTML = s; }
function fchart() { const k = S.fteam, T = TEAMS[k], p = FL[k].par.find(q => q.n === S.fpar[k]); if (!p) return; const [x, w] = ctx('fch', 300); if (!w) return; const m = { l: 46, r: 12, t: 12, b: 38 }, t0 = -3, t1 = Math.ceil(p.dur + 3), y0 = -0.4, y1 = 2;
  const xt = []; for (let v = 0; v <= t1; v += 5) xt.push(v); const [X, Y] = axes(x, w, 300, m, [t0, t1], [y0, y1], xt, [0, 0.5, 1, 1.5, 2], 'seconds after zero g begins', 'g');
  x.fillStyle = C.sel; x.globalAlpha = 0.5; x.fillRect(X(0), m.t, X(p.dur) - X(0), 300 - m.t - m.b); x.globalAlpha = 1; x.fillStyle = C.mut; x.textAlign = 'left'; x.font = '12px ' + C.font; x.fillText('zero g', X(0) + 5, m.t + 13);
  x.strokeStyle = C.mut; x.lineWidth = 1.5; x.beginPath(); p.t.forEach((t, i) => { const yy = Y(clamp(p.j[i], y0, y1)); i ? x.lineTo(X(t), yy) : x.moveTo(X(t), yy); }); x.stroke();
  x.strokeStyle = C.acc; x.setLineDash([6, 4]); x.lineWidth = 2; x.beginPath(); x.moveTo(X(0), Y(T.target)); x.lineTo(X(p.dur), Y(T.target)); x.stroke(); x.setLineDash([]);
  if (p.st) { x.fillStyle = C.cy; x.globalAlpha = 0.18; x.fillRect(X(p.st.t0), m.t, X(p.st.t0 + 3) - X(p.st.t0), 300 - m.t - m.b); x.globalAlpha = 1; }
  x.strokeStyle = C.cy; x.lineWidth = 2.5; x.lineJoin = 'round'; x.beginPath(); p.t.forEach((t, i) => { const yy = Y(clamp(p.r[i], y0, y1)); i ? x.lineTo(X(t), yy) : x.moveTo(X(t), yy); }); x.stroke();
  const st = p.st; $('fsay').textContent = st ? `Parabola ${p.n}. In its steadiest three seconds (shaded) the crew module read ${f2(st.mu)} g against a target of ${f2(T.target)} g. At ${(T.rc * 100).toFixed(1)} cm that reading means about ${rpmFor(st.mu, T.rc).toFixed(0)} turns a minute; the design called for ${T.rpm}.` + (st.mu > T.target * 1.2 ? ' The model was spun faster than planned, and gravity grows with the square of the spin.' : st.mu < T.target * 0.8 ? ' The model was turning a little slower than planned.' : ' Very close to the plan.') : ''; }
let vurl = null;
async function flightUI() { if (!FL) return; const k = S.fteam, T = TEAMS[k], has = !!FL[k]; for (const b of $('fteam').children) b.setAttribute('aria-pressed', String(b.dataset.v === k)); $('fdata').hidden = !has; $('fother').hidden = has; $('fvid').hidden = k !== 'stamas';
  if (has) { $('fpars').innerHTML = FL[k].spun.map(p => `<button data-n="${p.n}" aria-pressed="${p.n === S.fpar[k]}">Parabola ${p.n}</button>`).join(''); fchart(); if (k === 'stamas') { const v = $('vid'); if (!v.src) { if (!vurl) { try { vurl = URL.createObjectURL(await (await fetch('stamas_p11.mp4')).blob()); } catch (e) { vurl = 'stamas_p11.mp4'; } } v.onloadedmetadata = () => { v.currentTime = 0.2; }; v.src = vurl; } } else $('vid').pause(); }
  else { $('vid').pause(); $('fother').innerHTML = k === 'lopez' ? `<p><b>Spun hard, then left to coast.</b> Pamela Lopez's model was started at about 60 turns a minute, twice its design spin of 28.6. Gravity goes as spin squared, so the crew module read near 1.1 g in parabola 7 instead of 0.38 g, and the sensor reached its 2 g limit during the hand start. These are her own plots; the raw record has not been added to this lab yet.</p><img class="fig" src="lopez_p7.jpg" alt="Pamela Lopez's plot of acceleration at the crew module in parabola 7" loading="lazy"><p style="margin-top:12px"><b>Coasting down.</b> In three parabolas the spin fell from about 60 to about 30 turns a minute in eight seconds as the bearing and the air took energy out. Follow the curve and it is heading toward her design spin.</p><img class="fig" src="lopez_spin.jpg" alt="Pamela Lopez's plot of spin rate falling during parabolas 6, 7 and 8" loading="lazy">` : `<p><b>When the sensor fails, use the camera.</b> The sensor on Claire Meschkat's model did not record. She reconstructed the acceleration from the flight video instead: the spin rate read off the footage, with spin squared times radius, gives the gravity at the crew module. By that analysis Rocky's Recruits reached their target of 0.38 g. Their numbers will be added here when they are shared.</p><p style="margin-top:8px">You can do the same with any video of a spinning object: time ten turns, find the spin rate, and put it into the designer with the measured radius.</p>`; }
}

/* ---------- further: dropped ball ---------- */
const cR2v = r => Math.round(1000 * Math.log(r / 3) / Math.log(500 / 3)), v2cR = v => 3 * Math.pow(500 / 3, v / 1000);
function corUI() { $('cR').value = cR2v(S.cR); $('cH').value = Math.round(S.cH * 100); $('cRo').textContent = (S.cR < 20 ? S.cR.toFixed(1) : S.cR.toFixed(0)) + ' m'; $('cHo').textContent = S.cH.toFixed(2) + ' m';
  const [x, w] = ctx('cor', 260); if (!w) return; const R = S.cR, h = Math.min(S.cH, R - 0.5), se = Math.sqrt(R * R / ((R - h) * (R - h)) - 1), off = R * (se - Math.atan(se));
  const sc = Math.min((w - 20) / 3.4, 230 / 2.3), fy = 244, x0 = w / 2 + sc * 0.9, X = v => x0 - v * sc, Y = v => fy - v * sc;
  x.strokeStyle = C.ink; x.lineWidth = 3; x.beginPath(); x.moveTo(0, fy); x.lineTo(w, fy); x.stroke();
  x.strokeStyle = C.mut; x.lineWidth = 3; x.lineCap = 'round'; const px = x0 + sc * 0.45; x.beginPath(); x.arc(px, Y(1.6), sc * 0.11, 0, 7); x.stroke(); x.beginPath(); x.moveTo(px, Y(1.48)); x.lineTo(px, Y(0.8)); x.lineTo(px - sc * 0.14, Y(0)); x.moveTo(px, Y(0.8)); x.lineTo(px + sc * 0.14, Y(0)); x.moveTo(px, Y(1.35)); x.lineTo(X(0) + 4, Y(h)); x.stroke();
  x.setLineDash([4, 5]); x.lineWidth = 1.5; x.beginPath(); x.moveTo(X(0), Y(h)); x.lineTo(X(0), fy); x.stroke(); x.setLineDash([]);
  x.strokeStyle = C.acc; x.lineWidth = 3; x.beginPath(); for (let i = 0; i <= 60; i++) { const s = se * i / 60, d = R * (s - Math.atan(s)), hh = R - (R - h) * Math.sqrt(1 + s * s); i ? x.lineTo(X(d), Y(hh)) : x.moveTo(X(d), Y(hh)); } x.stroke();
  x.fillStyle = C.acc; x.beginPath(); x.arc(X(off), fy - 6, 6, 0, 7); x.fill(); x.beginPath(); x.arc(X(0), Y(h), 6, 0, 7); x.fill();
  x.fillStyle = C.mut; x.font = '12px ' + C.font; x.textAlign = 'left'; x.fillText('the ship spins this way →', 8, 16); x.textAlign = 'center'; x.fillText('straight down', X(0), fy + 14 > 258 ? 258 : fy + 14);
  $('csay').textContent = 'The ball lands ' + (off >= 1 ? off.toFixed(2) + ' m' : (off * 100).toFixed(off < 0.1 ? 1 : 0) + ' cm') + ' behind the spot below your hand. ' + (off > 0.5 ? 'In a ship this small, playing catch would take practice.' : off > 0.05 ? 'Enough to notice.' : 'You would hardly see it. Large ships feel more like home.') + ' The floor is drawn flat; in a small ship it would curve up around you.'; }

/* ---------- further: class data ---------- */
function calc() { return S.rows.map(r => { const R = num(r.r), n = num(r.n), a = num(r.a); if (!R || !n) return null; const rpm = n * 6, pred = gAt(rpm, R / 100); return { R, rpm, pred, a, eg: r.eg }; }).filter(Boolean); }
function tryOut() { const d = calc(), W = 520, H = 320, l = 52, r = 16, t = 14, b = 42, mx = Math.max(0.5, ...d.map(o => Math.max(o.pred, o.a || 0))) * 1.15, st = mx > 2 ? 1 : mx > 1 ? 0.5 : 0.2, X = v => l + v / mx * (W - l - r), Y = v => H - b - v / mx * (H - t - b); let s = '';
  for (let v = 0; v <= mx; v += st) s += `<line class="ax" x1="${X(v)}" x2="${X(v)}" y1="${t}" y2="${H - b}"/><line class="ax" x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${X(v)}" y="${H - b + 16}" text-anchor="middle">${v.toFixed(1)}</text><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end">${v.toFixed(1)}</text>`;
  s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(mx)}" y2="${Y(mx)}" stroke="var(--heat)" stroke-width="2"/><text x="${(l + W - r) / 2}" y="${H - 6}" text-anchor="middle">predicted from spin and radius, g</text><text transform="translate(14 ${(t + H - b) / 2}) rotate(-90)" text-anchor="middle">measured, g</text>`;
  for (const o of d) if (o.a) s += `<circle cx="${X(o.pred)}" cy="${Y(o.a)}" r="7" fill="${o.eg ? 'none' : 'var(--water)'}" stroke="var(--water)" stroke-width="2.5"/>`;
  $('pm').innerHTML = s;
  $('ttab').innerHTML = '<tr><th>Radius, cm</th><th>Turns a minute</th><th>Predicted, g</th><th>Measured, g</th><th>Difference</th></tr>' + (d.map(o => `<tr><td>${o.R}</td><td>${o.rpm.toFixed(0)}</td><td>${f2(o.pred)}</td><td>${o.a ? f2(o.a) : ''}</td><td>${o.a ? ((o.a - o.pred) / o.pred * 100).toFixed(0) + '%' : ''}</td></tr>`).join('') || '<tr><td colspan="5">Add a spin to see it worked out.</td></tr>'); }
function rowsUI() { $('eg').hidden = !S.rows.some(r => r.eg); $('rows').innerHTML = S.rows.map((r, i) => `<div class="rw"><div><label for="ra${i}">Distance from center, cm</label><input id="ra${i}" inputmode="decimal" data-i="${i}" data-k="r" value="${r.r}"></div><div><label for="rn${i}">Turns in 10 s</label><input id="rn${i}" inputmode="decimal" data-i="${i}" data-k="n" value="${r.n}"></div><div><label for="rh${i}">Sideways reading, g</label><input id="rh${i}" inputmode="decimal" data-i="${i}" data-k="a" value="${r.a}"></div><button data-del="${i}" aria-label="Remove spin ${i + 1}">✕</button></div>`).join('') || '<p class="sub" style="margin:0">No spins yet. Add one.</p>'; tryOut(); }

/* ---------- tabs, events, boot ---------- */
function showTab(push) { if (!TABS.includes(S.tab)) S.tab = 'design'; for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.v === S.tab)); for (const t of TABS) $('v-' + t).hidden = t !== S.tab; if (push) { try { history.replaceState(null, '', '#' + S.tab); } catch (e) { try { location.hash = S.tab; } catch (e2) {} } }
  if (S.tab !== 'flight') $('vid').pause(); if (S.tab === 'design') ui(); if (S.tab === 'teams') teamCards(); if (S.tab === 'flight') { summary(); flightUI(); } if (S.tab === 'further') { corUI(); rowsUI(); } save(); }
function frame(ts) { const dt = Math.min(0.1, (ts - last) / 1000 || 0); last = ts; if (S.tab === 'design') { if (S.turn && S.rpm > 0) { ang += S.rpm * 2 * PI / 60 * dt; dirty = true; } if (dirty) { drawShip(); dirty = false; } } requestAnimationFrame(frame); }
function boot(hot) {
  if (hot && hot.S) Object.assign(S, hot.S); const h = location.hash.slice(1); if (TABS.includes(h)) S.tab = h; if (!TEAMS[S.fteam]) S.fteam = 'perez'; colors();
  $('load').innerHTML = ORDER.map(k => `<button data-k="${k}">${TEAMS[k].teacher.split(' ')[1]}</button>`).join('');
  $('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { S.tab = b.dataset.v; showTab(true); } };
  $('mode').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.v); };
  $('load').onclick = e => { const b = e.target.closest('button'); if (b) loadTeam(b.dataset.k); };
  $('rpm').oninput = e => { S.rpm = v2rpm(+e.target.value); ui(); save(); }; $('rc').oninput = e => { S.rc = v2rc(+e.target.value); ui(); save(); };
  $('ratio').oninput = e => { S.ratio = +e.target.value / 10; ui(); save(); }; $('mass').oninput = e => { S.mass = +e.target.value; ui(); save(); };
  $('turn').onchange = e => { S.turn = e.target.checked; dirty = true; save(); }; $('map').onclick = mapTap; $('map').style.cursor = 'crosshair';
  $('fteam').onclick = e => { const b = e.target.closest('button'); if (b) { S.fteam = b.dataset.v; flightUI(); save(); } };
  $('fpars').onclick = e => { const b = e.target.closest('button'); if (b) { S.fpar[S.fteam] = +b.dataset.n; flightUI(); save(); } };
  $('cR').oninput = e => { S.cR = v2cR(+e.target.value); corUI(); save(); }; $('cH').oninput = e => { S.cH = +e.target.value / 100; corUI(); save(); };
  $('rows').oninput = e => { const t = e.target; if (t.dataset.k) { const r = S.rows[+t.dataset.i]; r[t.dataset.k] = t.value; delete r.eg; $('eg').hidden = !S.rows.some(q => q.eg); tryOut(); save(); } };
  $('rows').onclick = e => { const b = e.target.closest('button[data-del]'); if (b) { S.rows.splice(+b.dataset.del, 1); rowsUI(); save(); } };
  $('addrow').onclick = () => { S.rows.push({ r: S.rows.length ? S.rows[S.rows.length - 1].r : '10', n: '', a: '' }); rowsUI(); save(); const el = $('rn' + (S.rows.length - 1)); if (el) el.focus(); }; $('clearrows').onclick = () => { S.rows = []; rowsUI(); save(); };
  const redraw = () => { colors(); showTab(false); }; addEventListener('resize', redraw); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw); new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t) && t !== S.tab) { S.tab = t; showTab(false); } });
  showTab(false); requestAnimationFrame(frame);
  fetch('flight.json').then(r => r.json()).then(d => { FL = d; prep(); if (S.tab === 'flight') { summary(); flightUI(); } }).catch(() => { $('fsay').textContent = 'The flight records could not be loaded.'; });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
}
if (window.claude && window.claude.hot) { window.claude.hot.snapshot(() => ({ S })); window.claude.hot.ready ? window.claude.hot.ready(boot) : boot(window.claude.hot.data || {}); } else boot({});
