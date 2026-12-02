// ORBIT Play · Spring cleaning: dust left behind by Dust Night stays in the cubbies until someone rubs it off.
// Dust Night writes the highest bite on each ornament. The room reloads the map when a round ends.
const L = LUMEN;
const { sph, star, C, FELT, NONE } = L.g;
const glow = L.g.glow;
const NEED = 0.85, RULE_T = 1.2, DONE_T = 1.15;
const DUST_KEY = 'clean.dust';
let dust = L.store.get(DUST_KEY, {}) || {};
const amount = id => dust[id] || 0;
const DUST_LINES = {
  'prop-mug': 'I am not dusty. I am vintage.',
  'prop-key': 'Dusty. Still the key to nothing. Now in grey.',
  'prop-mitten': 'Dusty and alone. A strong look.',
  'prop-boat': 'Ran aground. On lint.',
  'prop-seedling': 'I asked for sunlight. I got lint.',
};
const voices = new Set();
let nextVoice = 0;
function readDust() {
  const saved = L.store.get(DUST_KEY, {}) || {};
  for (const id of Object.keys(DUST_LINES)) if (!amount(id) && saved[id] > 0) voices.add(id);
  dust = saved;
}
function setDust(id, value) {
  const saved = L.store.get(DUST_KEY, {}) || {};
  if (value > 0) saved[id] = Math.min(1, value); else delete saved[id];
  L.store.set(DUST_KEY, saved); readDust();
  if (!amount(id)) voices.delete(id);
}
const unit = (id, i) => (L.hash(id + ':' + i) % 1000) / 1000;
const PASTELS = ['#FFE098', '#FCAFE0', '#A5E9DD', '#CEBFFF'];
// ───────────── the cleaning run ─────────────
let G = null, ui = null;
const P = [];                                  // sparkle particles (cabinet-plane coordinates)
const rectNow = () => (G ? L.cellRect(G.cell) : null);

function paintDust(g, w, h, amt) {
  g.clearRect(0, 0, w, h);
  const a = 0.26 + 0.31 * amt;
  g.fillStyle = 'rgba(176,172,198,' + a.toFixed(2) + ')'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {                                   // felt speckle
    const x = Math.random() * w, y = Math.random() * h, r = 0.6 + Math.random() * 1.8;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(140,136,166,0.55)' : 'rgba(214,211,230,0.55)';
    g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill();
  }
  const n = 3 + Math.round(amt * 3);
  for (let i = 0; i < n; i++) {                                     // dust bunny doodles
    const x = 24 + Math.random() * (w - 48), y = 30 + Math.random() * (h - 50), r = 9 + Math.random() * 8;
    g.fillStyle = 'rgba(150,146,176,0.9)'; g.beginPath(); g.ellipse(x, y, r * 1.2, r, 0, 0, 6.3); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.4, y - 2, 2.6, 0, 6.3); g.arc(x + r * 0.4, y - 2, 2.6, 0, 6.3); g.fill();
    g.fillStyle = '#15131f'; g.beginPath(); g.arc(x - r * 0.4, y - 1.6, 1.2, 0, 6.3); g.arc(x + r * 0.4, y - 1.6, 1.2, 0, 6.3); g.fill();
  }
}

function begin(gi) {
  const it = L.item(gi);
  if (G || !it || !it.cell || !it.data || !amount(it.data.id) || !L.calm()) return false;
  const rect = L.cellRect(it.cell);
  if (!rect) return false;
  L.lock('clean'); L.hush(); L.sfx('pop');
  G = { gi, it, id: it.data.id, cell: it.cell, amt: amount(it.data.id), phase: 'rule', pt: 0, cov: 0, pct: 0, over: false, last: null, grid: new Uint8Array(144), pd: false, sq: 0, kc: null };
  // Fit the entire opening within the available screen, including the controls underneath.
  const focus = Math.max(SH.H / 0.46, it.cell.w * R.cssH / (R.cssW * 0.72));
  G.zoomTo = { x: it.cell.cx, y: it.cell.yf + SH.H * 0.5, dist: SH.D + focus / (2 * Math.tan(CAM.fov / 2)) };
  L.cam.set(G.zoomTo.x, G.zoomTo.y, G.zoomTo.dist);
  const cv = L.el('canvas', { class: 'lumen-clean-cv', width: 192, height: 188 });
  paintDust(cv.getContext('2d'), 192, 188, G.amt);
  const input = L.el('div', { class: 'lumen-clean-in', 'aria-hidden': 'true' });
  const xy = (e) => { const r = R.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  input.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!G || G.phase !== 'play') return; try { input.setPointerCapture(e.pointerId); } catch (err) { /* fine */ } const [x, y] = xy(e); G.pd = e.pointerId; G.last = [x, y]; wipe(x, y, null); });
  input.addEventListener('pointermove', (e) => { e.preventDefault(); if (!G || G.phase !== 'play' || G.pd !== e.pointerId) return; const [x, y] = xy(e); wipe(x, y, G.last); G.last = [x, y]; });
  const up = (e) => { e.preventDefault(); if (G && G.pd === e.pointerId) { G.pd = false; G.last = null; } };
  input.addEventListener('pointerup', up); input.addEventListener('pointercancel', up);
  input.addEventListener('contextmenu', (e) => e.preventDefault());
  const rule = L.ruleCard('Rub it clean!', rect, { sub: 'It has been a long night.' });
  rule.classList.add('lumen-clean-rule');
  rule.prepend(L.el('b', { class: 'lumen-clean-title', text: 'Spring cleaning' }));
  const fill = L.el('i'), pct = L.el('b', { text: '0%' });
  const skip = L.el('button', { class: 'lumen-clean-skip', type: 'button', text: 'leave it dusty ›', 'aria-label': 'Leave it dusty and open the memory', on: { click: (e) => { e.stopPropagation(); skipClean(); } } });
  const bar = L.el('div', { class: 'lumen-clean-bar', role: 'progressbar', 'aria-label': 'Dust wiped off', 'aria-valuemin': '0', 'aria-valuemax': '100' }, L.el('div', { class: 'bar' }, fill), pct, skip);
  bar.style.opacity = '0';
  L.layer().append(cv, input, bar);
  ui = { cv, g: cv.getContext('2d'), input, rule, bar, fill, pct, skip };
  window.addEventListener('keydown', onKey, true);
  return true;
}

function wipe(x, y, from) {
  const r = rectNow(); if (!r || !ui) return;
  const px = ((x - r.x) / r.w) * 192, py = ((y - r.y) / r.h) * 188;
  const q = from ? [((from[0] - r.x) / r.w) * 192, ((from[1] - r.y) / r.h) * 188] : [px, py];
  const g = ui.g; g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 44; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(px, py); g.stroke(); g.restore();
  const n = Math.max(1, Math.ceil(Math.hypot(px - q[0], py - q[1]) / 6));
  for (let i = 1; i <= n; i++) {
    const sx = q[0] + (px - q[0]) * i / n, sy = q[1] + (py - q[1]) * i / n;
    for (let cy = 0; cy < 12; cy++) for (let cx = 0; cx < 12; cx++) if (Math.hypot(cx * 16 + 8 - sx, cy * 15.67 + 7.8 - sy) < 25) G.grid[cy * 12 + cx] = 1;
  }
  let n1 = 0; for (let i = 0; i < 144; i++) n1 += G.grid[i];
  const covered = n1 / 144;
  if (covered <= G.cov) return;
  G.cov = covered;
  G.pct = Math.min(100, Math.round(100 * covered / NEED));
  ui.fill.style.transform = 'scaleX(' + G.pct / 100 + ')';
  ui.pct.textContent = G.pct + '%'; ui.bar.setAttribute('aria-valuenow', String(G.pct));
  // sparkles at the cloth, a squeak now and then
  const w = L.groundAt(x, y);
  if (w && !L.reduced()) for (let i = 0; i < 3 && P.length < 70; i++) P.push({ x: w[0] + (Math.random() - 0.5) * 0.16, y: w[1] + (Math.random() - 0.5) * 0.16, z: SH.D + 0.04, vx: (Math.random() - 0.5) * 0.9, vy: 0.3 + Math.random() * 0.9, life: 0.7, max: 0.7, s: 0.05 + Math.random() * 0.06, color: PASTELS[i] });
  if (G.pt - G.sq > 0.22) { G.sq = G.pt; L.sfx('squeak'); }
}

function onKey(e) {
  if (!G) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); abort(); return; }
  if (G.phase !== 'play' || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const r = rectNow(); if (!r) return;
  G.kc = G.kc || [r.x + r.w * 0.2, r.y + r.h * 0.2];
  const d = e.key === 'ArrowLeft' ? [-1, 0] : e.key === 'ArrowRight' ? [1, 0] : e.key === 'ArrowUp' ? [0, -1] : [0, 1];
  const next = [Math.min(Math.max(G.kc[0] + d[0] * r.w * 0.22, r.x + 8), r.x + r.w - 8), Math.min(Math.max(G.kc[1] + d[1] * r.h * 0.22, r.y + 8), r.y + r.h - 8)];
  wipe(next[0], next[1], G.kc); G.kc = next;
}

function finish() {
  if (!G || G.over) return;
  G.over = true; G.phase = 'done'; G.pt = 0;
  setDust(G.id, 0);
  const fresh = !L.stickers.has('spring-clean') && L.stickers.award('spring-clean', { name: 'Dust-Free Certified', emoji: '🧽', color: '#8FD3C8', from: 'Spring cleaning' });
  L.shout('Spotless. Suspiciously.', { small: true, ms: 1050 });
  L.sfx('win');
  if (!L.reduced()) {
    const c = L.cellMid(G.cell);
    for (let i = 0; i < 26; i++) P.push({ x: c[0] + (Math.random() - 0.5) * 1.3, y: c[1] + (Math.random() - 0.5) * 1.3, z: SH.D, vx: (Math.random() - 0.5) * 1.6, vy: 0.2 + Math.random() * 1.4, life: 1.1, max: 1.1, s: 0.06 + Math.random() * 0.09, color: PASTELS[i % PASTELS.length] });
  }
  G.fresh = fresh;
  if (ui) { ui.rule.close(); ui.cv.style.transition = 'opacity .5s'; ui.cv.style.opacity = '0'; }
}
function skipClean() {
  if (!G || G.dead) return;
  const gi = G.gi;
  cleanup();
  L.open(gi);
}
function cleanup() {
  const g = G; G = null;
  if (g) g.dead = true;
  window.removeEventListener('keydown', onKey, true);
  if (ui) { ui.rule.close(); ui.cv.remove(); ui.input.remove(); ui.bar.remove(); ui = null; }
  if (!L.active) L.cam.release();
  L.unlock('clean');
}
function abort() { if (G) cleanup(); }

L.on('tapItem', (gi) => {
  if (G || !L.calm() || (L.looking() !== 'overview' && L.looking() !== 'section')) return false;
  const it = L.item(gi);
  if (!it || !it.data || !amount(it.data.id)) return false;
  return begin(gi);
}, 'room');

function step(h) {
  G.pt += h;
  if (G.phase === 'rule') {
    if (G.pt >= RULE_T) { G.phase = 'play'; G.pt = 0; ui.rule.close(); L.cam.set(G.zoomTo.x, G.zoomTo.y, G.zoomTo.dist); ui.bar.style.opacity = '1'; }
  } else if (G.phase === 'play') {
    if (G.cov >= NEED) finish();
  } else if (G.phase === 'done') {
    if (G.pt >= DONE_T) { const gi = G.gi; cleanup(); L.open(gi); }
  }
}
let SPEED = 1;
L.on('shelf', (dt) => {
  const d = Math.min(dt, 0.3) * SPEED;
  for (const p of P) { p.life -= d; p.x += p.vx * d; p.y += p.vy * d; p.vy -= 1.1 * d; }
  for (let i = P.length - 1; i >= 0; i--) if (P[i].life <= 0) P.splice(i, 1);
  if (!G) return;
  let r = Math.min(dt, 0.3) * SPEED;
  while (r > 1e-6 && G && !G.dead) { const h = Math.min(r, 1 / 30); r -= h; step(h); }
}, 'room');

L.on('built', abort, 'room');
L.on('gameStart', abort, 'always');
L.on('gameEnd', id => { if (id === 'td') readDust(); }, 'always');
L.on('frame', () => {
  if (!voices.size || WORLD.t < nextVoice || !L.calm() || (L.looking() !== 'overview' && L.looking() !== 'section')) return;
  for (const id of voices) {
    const it = L.itemById(id);
    if (!it || !amount(id) || !L.onScreen(it.ctr[0], it.ctr[1], it.ctr[2], -10)) continue;
    L.say(it, DUST_LINES[id], { who: it.data.title, ms: 2700, tone: 'sass' });
    voices.delete(id); nextVoice = WORLD.t + 3; break;
  }
}, 'room');

// ───────────── drawing ─────────────
// Local surface contacts on the five shelf meshes, including the 0.09-unit display base.
const PROP_FILM = {
  'prop-mug': [[-.175, .609, .262, .10], [.057, .615, .248, .075]],
  'prop-key': [[0, .849, .023, .053], [-.108, .723, .023, .04]],
  'prop-mitten': [[-.122, .753, .098, .08], [-.009, .674, .094, .06]],
  'prop-boat': [[-.001, .375, .041, .07], [.004, .323, .079, .045]],
  'prop-seedling': [[-.059, .796, .007, .055], [.129, .616, .035, .036]],
};
// On the generated ornaments, follow the display's rim, cover, upper shelf or stand.
const FORM_FILM = {
  certificate: [.14, .925, -.15, .13], frame: [.14, 1.183, -.18, .13],
  screen: [-.14, 1.097, -.024, .16], box: [.12, 1.06, .04, .13],
  clapper: [-.12, .842, 0, .13], badge: [.14, .975, -.04, .10],
  cap: [-.10, .432, .05, .13], book: [-.11, 1, -.04, .13],
  medal: [-.13, .936, -.05, .12], trophy: [0, .872, .267, .095],
  gacha: [.10, .42, .13, .08], cake: [.18, .24, .14, .085],
  giftbox: [.15, .514, .12, .09], figure: [.12, .095, .19, .085],
};
function dustySurface(it, f, grey) {
  const spots = PROP_FILM[it.data.id] || [FORM_FILM[it.form] || FORM_FILM.figure];
  EP = it.M;
  for (const [x, y, z, width] of spots) {
    const radius = width * (.53 + .47 * f);
    sph(x, y, z, radius, radius * .32, radius * .57, grey, null, FELT);
    sph(x + radius * .65, y - radius * .05, z, radius * .55, radius * .23, radius * .42, grey, null, FELT);
  }
  EP = null;
}

L.on('emit', (B, t) => {
  EP = null;
  for (const c of L.itemCells()) {
    const it = c.it, id = it.data.id;
    let f = amount(id);
    if (!f || it.take > 0.02) continue;
    if (G && G.id === id) f *= Math.max(0, 1 - G.cov / NEED);
    if (f <= 0) continue;
    const grey = C('#B3B0C6', 0.12), dark = C('#9D9AAE', 0.12);
    sph(c.cx, c.yf + 0.03, 0.46, 0.62, 0.025 + 0.03 * f, 0.44, grey, null, FELT);                      // felt film on the cubby floor
    const lumps = f > 0.7 ? 3 : 2;
    for (let i = 0; i < lumps; i++) {                                                                      // dust bunny leftovers
      const s = 0.8 + 0.5 * unit(id, i + 9) * f, x = c.cx + (unit(id, i) - 0.5) * 1.15, z = 0.5 + (unit(id, i + 4) - 0.5) * 0.4;
      sph(x, c.yf + 0.07 * s + 0.04, z, 0.12 * s, 0.07 * s, 0.1 * s, dark, null, FELT);
      sph(x + 0.05 * s, c.yf + 0.1 * s + 0.04, z - 0.02, 0.06 * s, 0.05 * s, 0.06 * s, grey, null, FELT);
      for (const k of [-1, 1]) sph(x + k * 0.04 * s, c.yf + 0.08 * s + 0.04, z + 0.085 * s, 0.014, 0.014, 0.01, C('#15131f', 0.8), null, NONE);
    }
    dustySurface(it, f, grey);
  }
  for (const p of P) {
    const k = Math.max(0, p.life / p.max);
    star(p.x, p.y, p.z, p.s * (0.5 + k), C(p.color, 0.9), glow(1.2));
  }
}, 'room');

// timer bar and canvas alignment (DOM, after the frame)
L.on('frame', () => {
  if (G && (SCENE.name !== 'shelf' || !L.inRoom() || (STATE.mode !== 'overview' && STATE.mode !== 'section') || document.querySelector('.lumen-modal') || !L.cellRect(G.cell))) { abort(); return; }
  if (!G || !ui) return;
  const r = L.cellRect(G.cell);
  Object.assign(ui.cv.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  const tw = Math.min(310, R.cssW - 20);
  ui.bar.style.width = tw + 'px';
  const x = Math.min(Math.max(r.x + r.w / 2 - tw / 2, 10), R.cssW - tw - 10), y = Math.min(r.y + r.h + 12, R.cssH - 60);
  ui.bar.style.transform = 'translate3d(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px,0)';
  if (G.phase === 'rule') {
    const width = ui.rule.offsetWidth, height = ui.rule.offsetHeight;
    const rx = Math.max(8, Math.min(R.cssW - width - 8, r.x + (r.w - width) / 2));
    const ry = Math.max(8, Math.min(R.cssH - height - 8, r.y - height - 8));
    ui.rule.style.transform = 'translate(' + rx + 'px,' + ry + 'px)';
  }
}, 'room');

L.style(`
.lumen-clean-title { display: block; color: #dbcfff; font: 750 12px/1.4 var(--font-ui); }
.lumen-clean-rule .lumen-rule-text { font-size: clamp(36px, 6vw, 52px); line-height: 1.05; }
.lumen-clean-cv { position: absolute; pointer-events: none !important; border-radius: 10px; }
.lumen-clean-in { position: absolute; inset: 0; touch-action: none; cursor: pointer; background: transparent; }
.lumen-clean-bar { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 14px; border-radius: 18px; background: #1d1d2b; color: #fff; box-shadow: var(--shadow); transition: opacity .2s; }
.lumen-clean-bar .bar { flex: 1; height: 8px; border-radius: 99px; background: rgba(255,255,255,.18); overflow: hidden; }
.lumen-clean-bar .bar i { display: block; height: 100%; width: 100%; transform-origin: 0 50%; transform: scaleX(0); background: linear-gradient(90deg, #8FD3C8, #FFE27F); }
.lumen-clean-bar b { min-width: 3.2ch; text-align: right; font-variant-numeric: tabular-nums; font-weight: 900; }
.lumen-clean-skip { border: 0; border-radius: 99px; min-height: 44px; padding: 6px 10px; background: transparent; text-decoration: underline; text-underline-offset: 3px; color: #fff; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
.lumen-clean-skip:focus-visible { outline: 2px solid #fff; }
`);

// ───────────── QA helpers ─────────────
L.qa.clean = {
  dust(id, amt = 1) { setDust(id, amt); return amount(id); },
  get: amount,
  all: () => ({ ...dust }),
  clear() { L.store.del(DUST_KEY); dust = {}; voices.clear(); P.length = 0; },
  start(id) { const it = L.itemById(id); return it ? begin(it.gi) : false; },
  abort,
  speed(n) { SPEED = Math.max(0.1, +n || 1); },
  state() { return { active: !!G, phase: G ? G.phase : '', cov: G ? +G.cov.toFixed(2) : 0, pct: G ? G.pct : 0, id: G ? G.id : '', locked: L.locked('clean'), sparkles: P.length, fresh: G ? !!G.fresh : false, rect: G ? rectNow() : null, dust: { ...dust } }; },
};
