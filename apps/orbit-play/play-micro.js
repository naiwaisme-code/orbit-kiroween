// ORBIT Play · Feature 2 · Cubby games (round 2): about 1 cubby in 3 holds a game and wears a glowing star badge (3D).
// Flow: tapItem -> big rule splash (1.2 s) -> 5 s game (big timer + skip) -> one-word verdict -> LUMEN.open(gi). A cubby plays once
// (won / lost / skipped, store 'micro.played'); a win awards a sticker (id cubby-<item id>) and the cubby keeps a sticker badge.
// Eight cubbies (the five Hi3D props, the cake, the trophy, one polaroid) offer Choose-Your-Fail instead: 3 absurd buttons,
// one works, two play a 2-3 s fail in 3D, then the memory opens anyway. 24 distinct fails are collected (FAIL n/24).
// Three wins in a row = HOT STREAK. Visitors can turn it all off (LUMEN.settings 'cubbyGames' = store 'micro.off').
// API: LUMEN.api.micro.demo(). QA: LUMEN.qa.micro.{start, choose, pick, win, lose, games, state, speed, fails, streak}.
const L = LUMEN;
const { box, cyl, sph, star, C, PAL, NONE, FELT, METAL } = L.g;
const RULE_T = 1.2, PLAY_T = 5, VERD_T = 1.25, FAIL_T = 2.8, WINC_T = 1.7;
const AMP = () => (ENV.reduced ? 0 : 1);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 33);
const stickerId = (it) => 'cubby-' + slug(it.data.id);
const isOff = () => !L.settings.get('cubbyGames');
const PROPS = ['prop-key', 'prop-mug', 'prop-mitten', 'prop-boat', 'prop-seedling'];
const played = (it) => !!(L.store.get('micro.played', {}) || {})[it.data.id];
function setPlayed(it, how) { const m = L.store.get('micro.played', {}) || {}; m[it.data.id] = how; L.store.set('micro.played', m); }
let STREAK = 0;
// hot streak: 3 wins in a row (a loss or skip resets). Returns true on the third.
function streak(won) {
  STREAK = won ? STREAK + 1 : 0;
  const hot = won && STREAK % 3 === 0;
  if (hot && !L.stickers.has('cubby-hot-streak')) L.stickers.award('cubby-hot-streak', { name: 'Hot Streak', emoji: '🔥', color: '#FF6F4E', from: 'cubby' });
  return hot;
}

// ───────────── copy ─────────────
const WIN = ['NICE.', 'Smooth.', 'Unfairly good.', 'Tidy.', 'Show-off.', 'Correct.', 'Suspicious.', 'Wow, okay.'];
const LOSE = ['Nope.', 'Oof.', 'Tragic.', 'Bold attempt.', 'Sure.', 'Noted.', 'Not great.', 'Hm.'];
const ROT = {};
function line(key, list) {
  let r = ROT[key];
  if (!r || !r.left.length) { const prev = r && r.last; r = ROT[key] = { left: L.shuffle(list), last: null }; if (r.left[r.left.length - 1] === prev && r.left.length > 1) r.left.reverse(); }
  r.last = r.left.pop();
  return r.last;
}
const verdict = (d, won) => line(d.id + (won ? '+' : '-'), [...(won ? d.win : d.lose), ...(won ? WIN : LOSE).slice(0, 3)]);

// ───────────── helpers on the running game ─────────────
let G = null, TAIL = null, SPEED = 1;
const rectNow = () => (G ? L.cellRect(G.cell) : null);
function ipos() {   // screen position + radius (px) of the ornament, copied out of the shared projection object
  const c = G.it.ctr, s = L.toScreen(c[0], c[1], c[2]);
  return { x: s.x, y: s.y, r: Math.max(34, 0.5 * L.pxPerUnit(s.w)), ok: s.ok };
}
const near = (x, y, k = 1.25) => { const p = ipos(); return Math.hypot(x - p.x, y - p.y) < p.r * k; };

// ───────────── the games ─────────────
// def: { id, rule, sub, sticker: [name, emoji, colour], win[], lose[], survive (win at time-out), zoom (camera factor),
//        start(G), update(G, h), down/move/up(G, x, y), key(G, k), emit(G, B, t), clean(G) }
const DEFS = {};
const def = (d) => { DEFS[d.id] = { survive: false, zoom: 0.42, ...d }; };

// rub games: a layer of gunk over the cubby, canvas aligned to the cubby rectangle
function rubStart(G, paint) {
  const cv = L.el('canvas', { class: 'lumen-mk lumen-mk-dust', width: 192, height: 188 });
  L.layer().append(cv);
  const g = cv.getContext('2d');
  paint(g, 192, 188);
  G.cv = cv; G.g = g; G.grid = new Uint8Array(144); G.cov = 0; G.last = null;
}
function rubAt(G, x, y, from) {
  const r = rectNow(); if (!r || !G.cv) return;
  const px = ((x - r.x) / r.w) * 192, py = ((y - r.y) / r.h) * 188;
  const q = from ? [((from[0] - r.x) / r.w) * 192, ((from[1] - r.y) / r.h) * 188] : [px, py];
  const g = G.g; g.save(); g.globalCompositeOperation = 'destination-out'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 44; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(px, py); g.stroke(); g.restore();
  const n = Math.max(1, Math.ceil(Math.hypot(px - q[0], py - q[1]) / 6));
  for (let i = 1; i <= n; i++) {
    const sx = q[0] + (px - q[0]) * i / n, sy = q[1] + (py - q[1]) * i / n;
    for (let cy = 0; cy < 12; cy++) for (let cx = 0; cx < 12; cx++) if (Math.hypot(cx * 16 + 8 - sx, cy * 15.67 + 7.8 - sy) < 25) G.grid[cy * 12 + cx] = 1;
  }
  let n1 = 0; for (let i = 0; i < 144; i++) n1 += G.grid[i];
  G.cov = n1 / 144;
  G.puffs = (G.puffs || 0) + 1;
}
const rubDown = (G, x, y) => { G.pd = true; G.last = [x, y]; rubAt(G, x, y); };
const rubMove = (G, x, y, viaKey) => { if (!G.pd && !viaKey) return; rubAt(G, x, y, G.last); G.last = [x, y]; };
const rubUp = (G) => { G.pd = false; G.last = null; };
const rubKey = (G, k) => {
  const r = rectNow(); if (!r) return;
  G.kc = G.kc || [r.x + r.w * 0.2, r.y + r.h * 0.2]; G.ks = G.ks || 1;
  const d = k === 'ArrowLeft' ? [-1, 0] : k === 'ArrowRight' ? [1, 0] : k === 'ArrowUp' ? [0, -1] : [0, 1];
  G.kc = [Math.min(Math.max(G.kc[0] + d[0] * r.w * 0.22, r.x + 8), r.x + r.w - 8), Math.min(Math.max(G.kc[1] + d[1] * r.h * 0.22, r.y + 8), r.y + r.h - 8)];
  G.last = G.last || G.kc; rubAt(G, G.kc[0], G.kc[1], G.last); G.last = G.kc;
};
function rubUpdate(G, h, need) {
  G.hud = Math.round(G.cov * 100) + '%';
  const t = G.t; G.off[2] = 0.05; G.off[3] = Math.sin(t * 9) * 0.02 * AMP() * (1 - G.cov);
  if (G.cov >= need) G.end(true);
}
def({
  id: 'dust', rule: 'Blow the dust off!', sub: 'Rub it. Blowing is not available.', sticker: ['Dust-Free Certified', '🧹', '#B9B6CC'],
  win: ['Spotless.', 'Dust: evicted.', 'Immaculate.'], lose: ['Still dusty.', 'Dust won.', 'Dust: undefeated.', 'Sneezed instead.'],
  start: (G) => rubStart(G, (g, w, h) => {
    g.fillStyle = 'rgba(178,172,194,.9)'; g.fillRect(0, 0, w, h);
    const r = L.rng(7);
    for (let i = 0; i < 380; i++) { g.fillStyle = 'rgba(' + (120 + r() * 70 | 0) + ',' + (115 + r() * 70 | 0) + ',' + (135 + r() * 60 | 0) + ',' + (0.2 + r() * 0.35) + ')'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 5, 0, 6.3); g.fill(); }
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(r() * w, 0); g.quadraticCurveTo(r() * w, r() * h, r() * w, h); g.stroke(); }
  }),
  down: rubDown, move: rubMove, up: rubUp, key: rubKey, update: (G, h) => rubUpdate(G, h, 0.86), clean: (G) => G.cv && G.cv.remove(),
});
def({
  id: 'polish', rule: 'Polish it!', sub: 'Rub until you can see your face.', sticker: ['Shiny, Allegedly', '✨', '#FFC83D'],
  win: ['Gleaming.', 'Shiny.', 'Blinding.'], lose: ['Smudged.', 'Still dull.', 'Added fingerprints.', 'Matte now.'],
  start: (G) => rubStart(G, (g, w, h) => {
    const r = L.rng(11);
    g.fillStyle = 'rgba(150,120,70,.35)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, rr = 14 + r() * 34, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(110,86,40,.8)'); gr.addColorStop(1, 'rgba(110,86,40,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  }),
  down: rubDown, move: rubMove, up: rubUp, key: rubKey, update: (G, h) => rubUpdate(G, h, 0.82), clean: (G) => G.cv && G.cv.remove(),
});

def({
  id: 'cat', rule: "Don't wake the cat!", sub: 'Do nothing. You were born ready.', survive: true, sticker: ['Cat Still Asleep', '😼', '#FFB26B'],
  win: ['Zzz. Well done.', 'Cat unbothered.', 'Sleeping. Peacefully.'], lose: ['You woke it.', 'Cat: furious.', 'It was a trap.', 'Meow. Of doom.'],
  start(G) {
    const c = L.cellBase(G.cell), cat = L.char.make('cat');
    cat.s = 0.62; cat.fwd = [0, 0, 1]; cat.walk = 0; cat.p = [c[0] + 0.3, G.cell.yf, SH.D * 0.86]; G.cat = cat; G.hop = 0;
    const b = L.el('button', { class: 'lumen-mk lumen-mk-bait', type: 'button', text: 'TAP ME' });
    b.style.setProperty('--r', (Math.random() * 10 - 5).toFixed(1) + 'deg');
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (G && G.phase === 'play') call('down', 0, 0); });
    L.layer().append(b); G.bait = b;
    G.zz = L.say(() => [G.cat.p[0], G.cat.p[1] + 0.95, G.cat.p[2]], 'Zzz…', { who: 'The cat', ms: 3300 });
  },
  down(G) { G.woke = true; G.end(false); },
  key(G) { G.woke = true; G.end(false); },
  update(G, h) { G.cat.ph += h * 0.4; G.cat.s = 0.62 * (1 + Math.sin(G.t * 2.2) * 0.012); if (G.t > 2.4 && !G.zz2) { G.zz2 = 1; L.say(() => [G.cat.p[0], G.cat.p[1] + 0.95, G.cat.p[2]], 'Zzz… zzz…', { who: 'The cat', ms: 2200 }); } },
  emit(G, B, t) {
    if (G.over && !G.won) { G.hop = Math.min(1, G.hop + 0.05); G.cat.p[1] = G.cell.yf + Math.abs(Math.sin(G.pt * 10)) * 0.25 * Math.max(0, 1 - G.pt / 1.1); G.cat.s = 0.62 * (1 + 0.25 * Math.min(1, G.pt * 4)); }
    if (G.over && G.won) G.cat.happy = Math.min(1, G.pt * 2);
    L.char.draw(G.cat);
  },
  clean(G) { if (G.bait) G.bait.remove(); L.hush(); },
});

def({
  id: 'catch', rule: 'Catch it!', sub: 'It will slip. Tap it.', zoom: 0.8, sticker: ['Professional Catcher', '🧤', '#55A8FF'],
  win: ['Got it!', 'Hands: yes.', 'Reflexes!'], lose: ['Butterfingers.', 'Gravity wins.', 'Splat. Gently.', 'Floor: found.'],
  start(G) { G.slipAt = 1.0 + Math.random() * 1.1; G.fall = 0; G.drop = Math.max(1.2, G.cell.yf - L.floorY() + 0.1); G.vy = 0; G.dy = 0; G.slide = 0; },
  update(G, h) {
    const t = G.t;
    if (!G.slip) {
      G.off[3] = Math.sin(t * 22) * 0.05 * Math.min(1, t / G.slipAt) * AMP();
      if (t >= G.slipAt) { G.slip = true; L.sfx('squeak'); }
    } else if (!G.caught) {
      G.slide = Math.min(0.42, G.slide + h * 1.4);
      G.vy += (2 * G.drop / 0.9 ** 2) * h; G.dy -= G.vy * h;
      G.off[2] = G.slide; G.off[1] = Math.max(-G.drop, G.dy); G.off[3] = -G.vy * 0.12;
      if (-G.dy >= G.drop) { G.off[1] = -G.drop; L.sfx('bonk'); G.end(false); }
    } else { G.off[1] = Math.min(0, G.off[1] + h * 2.2); G.off[2] = Math.max(0, G.off[2] - h * 1.5); }
  },
  down(G, x, y) { if (!G.slip) { G.early = 1; return; } if (!G.caught && near(x, y, 1.7)) { G.caught = true; G.vy = 0; G.off[3] = 0; G.end(true); } },
  key(G) { if (G.slip && !G.caught) { G.caught = true; G.end(true); } },
});

def({
  id: 'wind', rule: 'Wind it up!', sub: 'Tap ten times.', sticker: ['Spring Technician', '🔧', '#FF9A76'],
  win: ['Wound.', 'Fully sprung.', 'Tension: maximum.'], lose: ['Underwound.', 'Spring: tired.', 'Limp.', 'Not enough clicks.'],
  start(G) { G.n = 0; G.spin = 0; G.yaw = 0; G.bump = 0; },
  update(G, h) { G.spin *= Math.exp(-0.7 * h); G.yaw += G.spin * h; G.bump = Math.max(0, G.bump - h * 4); G.off[4] = G.yaw; G.off[1] = G.bump * 0.12 * AMP(); G.hud = G.n + ' / 10'; },
  down(G) { G.n++; G.spin += 4.5; G.bump = 1; L.sfx('tick'); if (G.n >= 10) G.end(true); },
  key(G) { DEFS.wind.down(G); },
  emit(G, B, t) {
    const c = G.it.ctr, a = G.yaw * 1.5;
    box(c[0] + 0.58, c[1] + 0.05, c[2], 0.07, 0.07, 0.07, 0.02, C('#FFD27F', 1), NONE, METAL);
    box(c[0] + 0.64, c[1] + 0.05 + Math.sin(a) * 0.15, c[2] + Math.cos(a) * 0.15, 0.04, 0.04, 0.04, 0.02, C('#FFD27F', 1), NONE, METAL);
    box(c[0] + 0.64, c[1] + 0.05 - Math.sin(a) * 0.15, c[2] - Math.cos(a) * 0.15, 0.04, 0.04, 0.04, 0.02, C('#FFD27F', 1), NONE, METAL);
  },
});

// three copies, one real: the shell game. Copy 0 is the real item (moved with 'place'); the others are drawn in 'emit'.
def({
  id: 'real', rule: 'Find the real one!', sub: 'They all look real. One is.', zoom: 0.5, sticker: ['Shell Game Veteran', '🔍', '#9F86FF'],
  win: ['Eagle eyes.', 'Not fooled.', 'Real recognises real.'], lose: ['Fooled.', 'Wrong twin.', 'That was a decoy.', 'Plausible. Wrong.'],
  start(G) {
    G.slot = [0, 1, 2]; G.swaps = []; G.cur = 0; G.sw = null; G.reveal = 0;
    let prev = -1;
    for (let k = 0; k < 4; k++) { let a = Math.floor(Math.random() * 3), b = (a + 1 + Math.floor(Math.random() * 2)) % 3; if (a === prev) a = (a + 1) % 3; if (a === b) b = (a + 1) % 3; G.swaps.push([a, b]); prev = a; }
    G.pos = [0, 0, 0]; G.zOf = [0, 0, 0]; G.yOf = [0, 0, 0];
    G.px = (slot) => (slot - 1) * 0.92;
    G.canPick = false; G.picked = -1;
  },
  update(G, h) {
    const t = G.t, T0 = 0.9, SW = 0.5;
    const done = Math.min(G.swaps.length, Math.max(0, Math.floor((t - T0) / SW)));
    while (G.cur < done) { const [a, b] = G.swaps[G.cur]; const ca = G.slot.indexOf(a), cb = G.slot.indexOf(b); G.slot[ca] = b; G.slot[cb] = a; G.cur++; }
    for (let c = 0; c < 3; c++) { G.pos[c] = G.px(G.slot[c]); G.zOf[c] = 0.32; G.yOf[c] = 0; }
    if (t < T0) { G.yOf[0] = Math.abs(Math.sin(t * 7)) * 0.2 * AMP(); G.hud = 'Watch this one.'; }
    else if (G.cur < G.swaps.length) {
      const u = ((t - T0) % SW) / SW, [a, b] = G.swaps[G.cur], ca = G.slot.indexOf(a), cb = G.slot.indexOf(b), e = L.ease.inOut(u);
      G.pos[ca] = G.px(a) + (G.px(b) - G.px(a)) * e; G.pos[cb] = G.px(b) + (G.px(a) - G.px(b)) * e;
      G.zOf[ca] += Math.sin(u * Math.PI) * 0.34; G.zOf[cb] -= Math.sin(u * Math.PI) * 0.1; G.yOf[ca] = Math.sin(u * Math.PI) * 0.15;
      G.hud = 'Shuffling…';
    } else { G.canPick = true; G.hud = G.over ? '' : 'Pick!'; }
    if (G.over) G.yOf[0] += Math.abs(Math.sin(G.pt * 8)) * 0.18 * Math.max(0, 1 - G.pt);
    G.off[0] = G.pos[0]; G.off[2] = G.zOf[0]; G.off[1] = G.yOf[0];
  },
  down(G, x, y) {
    if (!G.canPick) return;
    let best = -1, bd = 1e9;
    for (let c = 0; c < 3; c++) { const w = L.toScreen(G.it.ctr[0] + (G.pos[c] - G.pos[0]), G.it.ctr[1], G.it.ctr[2] + G.zOf[c] - G.zOf[0]); const d = Math.hypot(w.x - x, w.y - y); if (d < bd) { bd = d; best = c; } }
    const p = ipos();
    if (bd > p.r * 1.7) return;
    G.picked = best; G.end(best === 0);
  },
  key(G, k) { if (!G.canPick) return; G.kp = ((G.kp === undefined ? 1 : G.kp) + (k === 'ArrowLeft' ? -1 : 1) + 3) % 3; G.picked = G.slot.indexOf(G.kp); G.end(G.picked === 0); },
  emit(G, B, t) {
    const it = G.it, save = it.M.slice ? it.M.slice() : Array.from(it.M);
    for (let c = 1; c < 3; c++) {
      for (let i = 0; i < 16; i++) it.M[i] = save[i];
      it.M[12] += G.pos[c] - G.pos[0]; it.M[13] += G.yOf[c] - G.yOf[0]; it.M[14] += G.zOf[c] - G.zOf[0];
      drawItem(it, t);
    }
    for (let i = 0; i < 16; i++) it.M[i] = save[i];
    EP = null;
    if (G.t < 0.9) { const c = it.ctr; star(c[0], c[1] + 0.9 + Math.sin(t * 8) * 0.05, c[2] + 0.3, 0.09, C('#FFD27F', 1), L.g.glow(1.2)); }
  },
});

def({
  id: 'hold', rule: 'Hold still.', sub: 'Press and hold. Do not move.', survive: true, zoom: 0.5, sticker: ['Professional Holder', '🗿', '#8A8AA3'],
  win: ['Statue.', 'Rock solid.', 'Unbothered.'], lose: ['Wobbled.', 'Flinched.', 'Moved. Rude.', 'Hold means hold.'],
  start(G) { G.held = false; },
  down(G, x, y) { G.held = true; G.sx = x; G.sy = y; },
  move(G, x, y) { if (G.held && Math.hypot(x - G.sx, y - G.sy) > 34) G.end(false); },
  up(G) { if (G.held) G.end(false); },
  key(G) { if (G.held) G.end(false); },
  update(G, h) {
    const t = G.t;
    if (!G.held && t > 1.4) { G.end(false); return; }
    const k = G.held ? Math.min(1, G.t / PLAY_T) : 0;
    G.off[3] = Math.sin(t * 38) * (0.012 + 0.05 * k * k) * AMP(); G.off[0] = Math.sin(t * 31 + 1) * 0.012 * k * AMP(); G.off[1] = G.held ? -0.04 : 0;
    G.hud = G.held ? 'Holding…' : 'Press and hold.';
  },
});

def({
  id: 'unlock', rule: 'Unlock it!', sub: 'Tap when the marker is in the green.', sticker: ['Locksmith, Technically', '🗝', '#FFC83D'],
  win: ['Click.', 'Unlocked.', 'Open sesame.'], lose: ['Stuck.', 'Wrong pin.', 'Locked out.', 'Jammed.'],
  start(G) {
    G.hits = 0; G.zc = 0.3 + Math.random() * 0.4; G.m = 0; G.lock = 0; G.flash = 0;
    const bar = L.el('div', { class: 'lumen-mk lumen-mk-bar' }, L.el('i', { class: 'z' }), L.el('b', { class: 'm' }));
    L.layer().append(bar); G.bar = bar;
  },
  update(G, h) {
    G.lock = Math.max(0, G.lock - h); G.flash = Math.max(0, G.flash - h);
    G.m = 0.5 + 0.5 * Math.sin(G.t * (4 + G.hits * 0.9));
    G.hud = '●'.repeat(G.hits) + '○'.repeat(3 - G.hits);
    G.off[4] = G.hits * 0.8; G.off[3] = G.flash > 0 ? Math.sin(G.t * 60) * 0.08 * AMP() : 0;
    const z = G.bar.querySelector('.z'), m = G.bar.querySelector('.m'), zw = 0.2;
    z.style.left = ((G.zc - zw / 2) * 100).toFixed(1) + '%'; z.style.width = (zw * 100) + '%';
    m.style.left = (G.m * 100).toFixed(1) + '%'; G.bar.classList.toggle('bad', G.flash > 0);
  },
  down(G) {
    if (G.lock > 0) return;
    if (Math.abs(G.m - G.zc) < 0.1) { G.hits++; L.sfx('coin'); G.zc = 0.15 + Math.random() * 0.7; if (G.hits >= 3) G.end(true); }
    else { G.lock = 0.45; G.flash = 0.45; L.sfx('bonk'); }
  },
  key(G) { DEFS.unlock.down(G); },
  clean(G) { if (G.bar) G.bar.remove(); },
});

def({
  id: 'cheese', rule: 'Say cheese!', sub: 'Tap at the flash.', sticker: ['Photogenic', '📸', '#FF78B4'],
  win: ['Cheese!', 'Photogenic.', 'Developed nicely.'], lose: ['Blinked.', 'Mid-sneeze.', 'Out of frame.', 'Blurry.'],
  start(G) {
    G.flashAt = 2.0 + Math.random() * 1.3;
    G.fl = L.el('div', { class: 'lumen-mk lumen-mk-flash' }); G.cd = L.el('div', { class: 'lumen-mk lumen-mk-count' });
    L.layer().append(G.fl, G.cd);
  },
  update(G, h) {
    const t = G.t, left = G.flashAt - t;
    G.cd.textContent = left > 3 ? '…' : left > 0 ? String(Math.ceil(left)) : (t < G.flashAt + 0.5 ? '📸' : '');
    G.cd.style.opacity = G.over ? 0 : 1;
    G.fl.style.opacity = String(AMP() * Math.max(0, 1 - (t - G.flashAt) / 0.22) * (t >= G.flashAt ? 0.9 : 0));
    G.off[3] = Math.sin(t * 1.7) * 0.05 * AMP(); G.off[1] = Math.max(0, 1 - Math.abs(left)) * 0.04;
    G.hud = left > 0 ? 'Smile…' : 'NOW';
    if (t > G.flashAt + 0.5) G.end(false);
  },
  down(G) { if (G.t < G.flashAt) { G.end(false); } else { G.end(true); } },
  key(G) { DEFS.cheese.down(G); },
  clean(G) { G.fl.remove(); G.cd.remove(); },
});

def({
  id: 'spill', rule: "Don't spill!", sub: 'Tap the side it leans toward.', survive: true, zoom: 0.5, sticker: ['Steady Hands, Mostly', '☕', '#C9774A'],
  win: ['Dry.', 'Not a drop.', 'Barista.'], lose: ['Spilled.', 'Coffee everywhere.', 'Mop time.', 'Sploosh.'],
  start(G) {
    G.a = 0; G.w = (Math.random() < 0.5 ? -1 : 1) * 0.5; G.ph = Math.random() * 6; G.drops = [];
    const m = L.el('div', { class: 'lumen-mk lumen-mk-meter' }, L.el('b'));
    L.layer().append(m); G.meter = m;
  },
  update(G, h) {
    const t = G.t;
    if (G.over) { G.off[3] = -G.a; if (!G.won) G.off[3] = -G.a - Math.min(0.5, G.pt) * Math.sign(G.a) * 0.6; return; }
    G.w += (G.a * 2.4 + Math.sin(t * 2.3 + G.ph) * 0.9 + Math.sin(t * 5.1) * 0.35) * h;
    G.w *= Math.exp(-0.4 * h); G.a += G.w * h;
    G.off[3] = -G.a;
    G.meter.querySelector('b').style.left = (50 + (G.a / 0.62) * 50).toFixed(1) + '%';
    G.hud = Math.abs(G.a) > 0.4 ? 'Careful.' : 'Steady.';
    if (Math.abs(G.a) > 0.62) { G.drops = Array.from({ length: 10 }, (_, i) => ({ v: [Math.sign(G.a) * (0.8 + Math.random() * 1.6), 1 + Math.random() * 1.6, (Math.random() - 0.3) * 0.8], p: [0, 0, 0] })); L.sfx('splat'); G.end(false); }
  },
  push(G, s) { if (!G.over) G.w -= s * 2.2; },
  down(G, x) { const p = ipos(); DEFS.spill.push(G, x >= p.x ? 1 : -1); },
  key(G, k) { DEFS.spill.push(G, k === 'ArrowLeft' ? -1 : 1); },
  emit(G, B, t) {
    if (!G.drops.length) return;
    const c = G.it.ctr;
    for (const d of G.drops) { for (let i = 0; i < 3; i++) d.p[i] = d.v[i] * G.pt; d.p[1] -= 3.2 * G.pt * G.pt; sph(c[0] + d.p[0] * 0.5, c[1] + 0.35 + d.p[1] * 0.5, c[2] + d.p[2] * 0.4, 0.06, 0.06, 0.06, C('#6B3F28', 0.8), null, NONE); }
  },
  clean(G) { if (G.meter) G.meter.remove(); },
});

def({
  id: 'water', rule: 'Water it. Not too much.', sub: 'Hold to pour. Let go in the green.', zoom: 0.5, sticker: ['Not Too Much', '🌱', '#3FBF8F'],
  win: ['Just right.', 'Thriving.', 'Photosynthesis!'], lose: ['Drowned.', 'Thirsty.', 'Swamped.', 'Mud.'],
  start(G) {
    G.v = 0; G.pour = false; G.z0 = 0.52; G.z1 = 0.78;
    const m = L.el('div', { class: 'lumen-mk lumen-mk-vbar' }, L.el('i', { class: 'z' }), L.el('b', { class: 'f' }));
    m.querySelector('.z').style.bottom = (G.z0 * 100) + '%'; m.querySelector('.z').style.height = ((G.z1 - G.z0) * 100) + '%';
    L.layer().append(m); G.vbar = m;
  },
  update(G, h) {
    if (G.pour && !G.over) G.v += h * 0.3;
    G.vbar.querySelector('.f').style.height = Math.min(100, G.v * 100).toFixed(1) + '%';
    G.can = (G.can || 0) + ((G.pour ? 1 : 0) - (G.can || 0)) * Math.min(1, h * 9);
    G.hud = G.pour ? 'Pouring…' : 'Hold to pour.';
    G.off[3] = Math.sin(G.t * 9) * 0.015 * G.can * AMP();
    if (G.v > 0.95) G.end(false);
  },
  down(G) { G.pour = true; },
  up(G) { if (!G.pour) return; G.pour = false; if (G.v >= G.z0 && G.v <= G.z1) G.end(true); else if (G.v > G.z1) G.end(false); },
  key(G) { /* keyboard: space = down/up (see the key handler) */ },
  emit(G, B, t) {
    const c = G.it.ctr, k = G.can || 0, x = c[0] + 0.75, y = c[1] + 0.85, z = c[2] + 0.2;
    cyl(x, y, z, 0.2, 0.17, 0.05, 0.9, C('#7FC4FF', 0.8), null, NONE, 0, 0, 0.5 + k * 0.5);
    cyl(x - 0.28 - k * 0.1, y - 0.1 - k * 0.1, z, 0.04, 0.17, 0.02, 1, C('#7FC4FF', 0.8), null, NONE, 0, 0, 1.8 - k * 0.5);
    if (G.pour && !G.over) for (let i = 0; i < 6; i++) { const s = ((t * 2.2 + i / 6) % 1); sph(x - 0.5 - s * 0.12, y - 0.2 - s * s * 0.8, z, 0.035, 0.035, 0.035, C('#9AD6FF', 0.9), null, NONE); }
  },
});

// ───────────── Choose-Your-Fail (after The Henry Stickmin Collection) ─────────────
// Eight cubbies offer 3 absurd buttons instead of a 5-second game. One works (small win, sticker). The other two play a
// 2-3 s fail in 3D (item moved with 'place' offsets, primitives, the felt cat), a one-line caption, then the memory opens anyway.
// Each item has 1 win and 3 fails; the buttons show the win and 2 of the 3 fails at random. 8 x 3 = 24 distinct fails to collect.
// entry: [button, effect, caption]
const CF = {
  'prop-key': { prompt: 'The key to nothing. Do something.', sticker: ['Door Opener', '🚪', '#FFB347'],
    win: ['Use it on the door', 'The door opens. Behind it: another door.'],
    fails: [['Use it on the mug', 'stuck', 'The mug is not a lock. The key lives there now.'], ['Eat it', 'censor', 'Key: not food. Doctor: on the phone.'], ['Throw it to the cat', 'cat', 'The cat caught it. The cat keeps it.']] },
  'prop-mug': { prompt: 'An enamel mug. Hot, probably.', sticker: ['Sip Hero', '☕', '#55A8FF'],
    win: ['Drink from it', 'Tea. Still warm. Do not ask why.'],
    fails: [['Wear it as a hat', 'hat', 'Mug 1, head 0. Please stop.'], ['Ask it for advice', 'dizzy', 'The mug said "tea". It always says tea.'], ['Fill it with the sea', 'boom', 'The sea declined. Splash, then silence.']] },
  'prop-mitten': { prompt: 'The lone mitten.', sticker: ['Mitten Whisperer', '🧤', '#FF78B4'],
    win: ['Give it a hand', 'The mitten feels seen. Briefly.'],
    fails: [['Find its twin', 'flee', 'The twin moved to a better drawer.'], ['Wear it on your foot', 'stuck', 'Wrong end. Great story, though.'], ['Mail it home', 'fling', 'Postage due. Mitten gone. Mitten back.']] },
  'prop-boat': { prompt: 'A paper boat. No sea in sight.', sticker: ['Shelf Sailor', '⛵', '#4FCFA6'],
    win: ['Sail it across the shelf', 'Smooth sailing. The shelf is the sea now.'],
    fails: [['Fill it with soup', 'boom', 'Unsinkable. Soggy. Soup everywhere.'], ['Fold it into a plane', 'fling', 'It flew. It is still a boat. Nobody is happy.'], ['Let the cat captain', 'cat', 'The captain ate the ship.']] },
  'prop-seedling': { prompt: 'A seedling. Needs encouragement.', sticker: ['Plant Parent', '🌱', '#7ED957'],
    win: ['Whisper kind things', 'It grew 1 mm. It will not shut up about it.'],
    fails: [['Water it with soda', 'dizzy', 'Fizzy plant. Regrets everything.'], ['Tell it a scary story', 'flee', 'It left. It has no legs. It left anyway.'], ['Plant the cat', 'cat', 'Nothing grew. The cat is fine.']] },
  cake: { prompt: 'A cake. Suspiciously whole.', sticker: ['Wish Granted', '🎂', '#FF9A76'],
    win: ['Make a wish', 'Wish granted: nobody asks about the cake.'],
    fails: [['Blow out the candles', 'rise', 'Too hard. The candles are in orbit now.'], ['Eat all of it', 'censor', 'Nothing to see here. Mostly crumbs.'], ['Hide it from the cat', 'cat', 'The cat found it in 0.2 seconds.']] },
  trophy: { prompt: 'A trophy. Of what? Unclear.', sticker: ['Shiny Winner', '🏆', '#FFD27F'],
    win: ['Polish it', 'Shiny. Still unclear what it is for.'],
    fails: [['Kiss it', 'dizzy', 'Trophy: awkward. Everyone: awkward.'], ['Lift it over your head', 'rise', 'Gravity disagreed, then changed its mind.'], ['Return it to the winner', 'flee', 'The winner moved. The trophy is chasing.']] },
  polaroid: { prompt: 'A polaroid. Someone blinked.', sticker: ['Photo Shaker', '📸', '#9F86FF'],
    win: ['Shake it', 'It developed. Everybody blinked, actually.'],
    fails: [['Lick it', 'censor', 'Chemical. Do not do that again.'], ['Photograph the photograph', 'boom', 'Flash. A photo of a photo of a flash.'], ['Fold it', 'stuck', 'Now a very small polaroid. Still blinking.']] },
};
const failsGot = () => L.store.get('micro.fails', {}) || {};
let collectionIds = null;
function availableFails() {
  if (!collectionIds) collectionIds = Object.values(choiceMap()).flatMap(key => CF[key].fails.map((_, i) => key + '-' + i));
  return collectionIds;
}
const failCount = (found = failsGot()) => availableFails().filter(id => found[id]).length;

// which cubby gets which choice set: the five props, the first cake, trophy and polaroid
let CK = null, markedIds = null;
function choiceMap() {
  if (CK) return CK;
  CK = Object.create(null);
  const got = {};
  for (const it of L.items()) {
    if (!it.data) continue;
    const id = it.data.id;
    let k = PROPS.includes(id) ? id : null;
    if (!k && it.form === 'cake') k = 'cake';
    else if (!k && it.form === 'trophy') k = 'trophy';
    else if (!k) { try { if (printKind(it) === 'polaroid') k = 'polaroid'; } catch (e) { /* no print kind */ } }
    if (k && !got[k]) { got[k] = true; CK[id] = k; }
  }
  return CK;
}
const choiceKey = (it) => (it && it.data && choiceMap()[it.data.id]) || null;
function hasGame(it) {
  if (!it || !it.data) return false;
  if (!markedIds) {
    const ids = L.itemCells().map((c) => c.it.data.id);
    markedIds = new Set(Object.keys(choiceMap()));
    const others = ids.filter((id) => !markedIds.has(id)).sort((a, b) => L.hash(a) - L.hash(b) || a.localeCompare(b));
    for (const id of others.slice(0, Math.max(0, Math.round(ids.length / 3) - markedIds.size))) markedIds.add(id);
  }
  return markedIds.has(it.data.id);
}

// fail animations: u(G, T, o) writes the place offsets [dx, dy, dz, roll, yaw]; d(G, T, c) draws extra primitives
const HIDE = -40, PI = Math.PI;
const sm = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const burst = (c, T, n, col, t0 = 0, spd = 1.5) => {
  const a = T - t0;
  if (a < 0 || a > 1.3) return;
  for (let i = 0; i < n; i++) { const ang = (i / n) * PI * 2 + 0.4, d = a * spd; star(c[0] + Math.cos(ang) * d, c[1] + Math.sin(ang) * d * 0.8, c[2] + 0.5, 0.11 * (1 - a / 1.3), C(col, 1), L.g.glow(1.1)); }
};
const FX = {
  cheer: { u(G, T, o) { o[1] = Math.abs(Math.sin(T * 8)) * 0.2 * Math.max(0, 1 - T / 1.4); o[4] = T * 6 * Math.max(0, 1 - T / 1.3); }, d(G, T, c) { burst(c, T, 8, '#FFD27F', 0.1, 1.1); } },
  fling: { // leaves to the right with a spin, comes back from the left, bounces
    u(G, T, o) {
      if (T < 0.8) { const u = T / 0.8; o[0] = u * 2.6; o[1] = Math.sin(u * PI * 0.5) * 1.3; o[3] = u * 14; o[4] = u * 12; }
      else if (T < 1.5) { const u = (T - 0.8) / 0.7; o[0] = -2.6 * (1 - u); o[1] = 1.3 * (1 - u) * (1 - u); o[3] = (1 - u) * 12; o[4] = (1 - u) * 12; }
      else { const a = T - 1.5; o[1] = Math.abs(Math.cos(a * 9)) * 0.28 * Math.exp(-a * 2.6); o[3] = Math.sin(a * 16) * 0.12 * Math.exp(-a * 3); }
    },
    d(G, T, c, o) { if (T > 0.8 && T < 1.5) star(c[0] - 1.3 * (1 - (T - 0.8) / 0.7) + 0.3, c[1] + 0.9, c[2] + 0.5, 0.1, C('#FFFFFF', 1), L.g.glow(1)); burst(c, T, 6, '#FFD27F', 1.45, 1.1); },
  },
  stuck: { // wedges itself at an angle and wriggles
    u(G, T, o) {
      const u = L.ease.out(sm(0, 0.5, T));
      o[1] = 0.45 * u; o[3] = 0.78 * u; o[2] = 0.25 * u;
      if (T > 0.5) { const w = T < 1.9 ? 1 : 0.25; o[3] += Math.sin(T * 26) * 0.05 * w; o[0] = Math.sin(T * 26) * 0.025 * w; }
    },
    d(G, T, c, o) {
      if (T < 0.5) return;
      for (let i = 0; i < 3; i++) { const a = T * 2 + i * 2.1; sph(c[0] + 0.5 + Math.cos(a) * 0.12, c[1] + 0.75 + ((T * 0.8 + i * 0.3) % 0.9) * -0.5 + 0.35, c[2] + 0.4, 0.04, 0.06, 0.04, C('#7FC4FF', 1), null, NONE); }
      box(c[0], c[1] - 0.25, c[2] + 0.5, 0.4, 0.035, 0.02, 0.01, C('#1d1d2b', 0.2), NONE, NONE);
      star(c[0] - 0.35, c[1] + 0.85, c[2] + 0.5, 0.09 * (1 + 0.2 * Math.sin(T * 20)), C('#FF3D6E', 1), L.g.glow(1));
    },
  },
  hat: { // the felt girl pops up in front of the mug, and the mug lands on her head, upside down, over her eyes
    init(G) {
      const g = L.char.make('girl'), b = L.cellBase(G.cell);
      g.s = 0.4; g.fwd = [0, 0, 1]; g.walk = 0; g.happy = 0; g.reach = 0;
      g.p = [b[0], G.cell.yf, b[2] + 0.2];
      G.girl = g; G.gh = L.char.height(g); G.gb = b;
      // upside down it turns about its centre (b0 above the base), so its rim ends up hp − b0 below that centre;
      // put the rim at her eyes: centre lift = (girl height − 0.28) + (hp − b0) − b0
      const it = G.it, b0 = it.bounds[0] * (it.big || 1), hp = L.propHeight(it.data.id) || 2 * b0;
      G.hatDy = G.gh - 0.28 + hp - 2 * b0;
    },
    u(G, T, o) {
      const top = G.hatDy || 0.12;   // the mug's centre above its home once it sits on her head
      if (T < 0.45) { const u = L.ease.out(sm(0.1, 0.45, T)); o[1] = (top + 0.3) * u; o[2] = 0.2 * u; o[3] = PI * u; }
      else if (T < 0.75) { const u = L.ease.inOut(sm(0.45, 0.75, T)); o[1] = top + 0.3 * (1 - u); o[2] = 0.2; o[3] = PI; }
      else { const a = T - 0.75, w = Math.sin(a * 6); o[0] = w * 0.07; o[1] = top + Math.abs(Math.sin(a * 12)) * 0.015; o[2] = 0.2; o[3] = PI + w * 0.12; }
    },
    d(G, T, c, o) {
      const g = G.girl, b = G.gb;
      if (!g || !b) return;
      const w = T > 0.75 ? Math.sin((T - 0.75) * 6) : 0;
      g.s = 0.4 * Math.max(0.02, L.ease.back(sm(0, 0.3, T)));
      g.p[0] = b[0] + w * 0.07; g.p[1] = G.cell.yf; g.p[2] = b[2] + 0.2;
      g.fwd = [Math.sin(w * 0.35), 0, Math.cos(w * 0.35)];
      g.reach = T > 0.75 ? 1 : 0;   // hands up to the mug: she cannot see a thing
      L.char.draw(g);
      if (T > 0.9) for (let i = 0; i < 2; i++) { const a = (T * 0.9 + i * 0.45) % 0.9; sph(b[0] + (i ? 0.27 : -0.27) + w * 0.07, G.cell.yf + G.gh * 0.78 - a * 0.4, b[2] + 0.36, 0.035, 0.05, 0.035, C('#7FC4FF', 1), null, NONE); }
    },
  },
  censor: { // a black bar and three angry symbols
    u(G, T, o) { o[0] = Math.sin(T * 40) * 0.03 * Math.min(1, T * 3); o[3] = Math.sin(T * 30) * 0.05; o[1] = Math.abs(Math.sin(T * 6)) * 0.05; },
    d(G, T, c) {
      if (T < 0.25) return;
      const k = L.ease.out(sm(0.25, 0.55, T));
      box(c[0], c[1] + 0.05, c[2] + 0.55, 0.62 * k, 0.15, 0.03, 0.03, C('#14141f', 0.2), NONE, NONE);
      for (let i = 0; i < 3; i++) star(c[0] - 0.32 + i * 0.32, c[1] + 0.85 + Math.abs(Math.sin(T * 7 + i)) * 0.12, c[2] + 0.45, 0.085, C(['#FF3D6E', '#FFD27F', '#FF3D6E'][i], 1), L.g.glow(1.2));
    },
  },
  cat: { // the cat walks in and eats it, then burps it back
    init(G) { const cat = L.char.make('cat'), b = L.cellBase(G.cell); cat.s = 0.62; cat.fwd = [-1, 0, 0]; cat.walk = 1; cat.p = [b[0] + 1.5, G.cell.yf, SH.D * 0.86]; G.cat = cat; G.cx = b[0]; },
    u(G, T, o) {
      const cat = G.cat, a = sm(0, 0.9, T);
      cat.p[0] = G.cx + 1.5 - 1.05 * a;
      if (T < 0.9) { cat.ph += 0.35; cat.fwd = [-1, 0, 0]; cat.walk = 1; }
      else { cat.walk = 0; cat.fwd = [0, 0, 1]; cat.happy = 1; cat.s = 0.62 * (1 + (T < 2.1 ? 0.08 * Math.abs(Math.sin(T * 12)) : 0.04)); }
      if (T >= 0.9 && T < 2.1) o[1] = HIDE;
      else if (T >= 2.1) { const a2 = T - 2.1; o[1] = Math.abs(Math.cos(a2 * 7)) * 0.35 * Math.exp(-a2 * 2.4); o[3] = 0.35 * Math.exp(-a2 * 2); }
    },
    d(G, T, c) { if (G.cat) L.char.draw(G.cat); if (T > 2.1 && T < 2.6) star(c[0] + 0.55, c[1] + 0.2, c[2] + 0.5, 0.1, C('#8CE08C', 1), L.g.glow(0.9)); },
  },
  rise: { // a balloon appears, lifts it, and pops
    u(G, T, o) { if (T < 1.5) o[1] = 0.45 * L.ease.out(sm(0, 0.8, T)); else { const a = T - 1.5; o[1] = 0.45 * Math.abs(Math.cos(a * 6)) * Math.exp(-a * 2.2); } o[3] = Math.sin(T * 5) * 0.08 * (T < 1.5 ? 1 : 0); },
    d(G, T, c, o) {
      if (T < 1.5) {
        const k = L.ease.out(sm(0, 0.35, T)), by = c[1] + 0.95 + o[1];
        sph(c[0], by + 0.25, c[2] + 0.3, 0.23 * k, 0.26 * k, 0.23 * k, C('#FF3D6E', 1), null, NONE);
        box(c[0], by - 0.12, c[2] + 0.3, 0.012, 0.28 * k, 0.012, 0.005, C('#FFFFFF', 0.2), NONE, NONE);
      } else burst([c[0], c[1] + 1.2, c[2]], T, 7, '#FF3D6E', 1.5, 1.0);
    },
  },
  dizzy: { // spins like mad, stars circle, tips over
    u(G, T, o) { const s = Math.min(T, 2.4); o[4] = 14 * (s - s * s / 4.8); o[3] = Math.sin(T * 14) * 0.12 * Math.max(0, 1 - T / 2.4) + 0.9 * sm(2.2, 2.8, T); o[1] = 0.06 * sm(2.2, 2.8, T); },
    d(G, T, c, o) { for (let i = 0; i < 4; i++) { const a = T * 7 + i * PI / 2; star(c[0] + Math.cos(a) * 0.42, c[1] + 0.95 + o[1], c[2] + 0.1 + Math.sin(a) * 0.42, 0.1, C('#FFD27F', 1), L.g.glow(1.2)); } },
  },
  flee: { // hops away, waits somewhere, trudges back
    u(G, T, o) {
      if (T < 1.0) { o[0] = -T * 1.5; o[1] = Math.abs(Math.sin(T * 10)) * 0.24; }
      else if (T < 1.5) { o[0] = -1.5; o[1] = 0; o[3] = Math.sin(T * 30) * 0.05; }
      else { const u = sm(1.5, 2.7, T); o[0] = -1.5 * (1 - u); o[1] = Math.abs(Math.sin(T * 5)) * 0.1 * (1 - u); o[3] = 0.18 * (1 - u); }
    },
    d(G, T, c, o) {
      if (T < 1.0) for (let i = 0; i < 4; i++) { const age = (T * 3 + i * 0.25) % 1, r = 0.07 + age * 0.1; sph(c[0] + 0.3 + i * 0.28 - T * 0.9, c[1] - 0.42, c[2] + 0.3, r, r, r, C('#E7E3F5', 0.1), null, NONE); }
      else if (T < 1.5) star(c[0] - 1.5, c[1] + 0.8, c[2] + 0.4, 0.08, C('#7FC4FF', 1), L.g.glow(0.9));
    },
  },
  boom: { // shakes harder and harder, bursts, ends up knocked over
    u(G, T, o) {
      if (T < 0.9) { o[0] = Math.sin(T * 45) * 0.04 * T / 0.9; o[1] = Math.sin(T * 31) * 0.03 * T / 0.9; }
      else if (T < 1.15) o[1] = HIDE;
      else { const a = T - 1.15; o[3] = 1.45 * sm(0, 0.25, a); o[0] = -0.3 * sm(0, 0.25, a); o[1] = Math.abs(Math.cos(a * 8)) * 0.3 * Math.exp(-a * 3.5); }
    },
    d(G, T, c) {
      burst(c, T, 8, '#FFD27F', 0.9, 1.7);
      if (T > 1.2) for (let i = 0; i < 3; i++) { const a = Math.min(1, (T - 1.2) / 1.5), r = 0.1 + a * 0.12; sph(c[0] - 0.2 + i * 0.22 + Math.sin(T * 2 + i) * 0.05, c[1] + 0.15 + a * 0.9 + i * 0.1, c[2] + 0.45, r, r, r, C('#8B889C', 0.1), null, NONE); }
    },
  },
};
def({
  id: 'choose', rule: '', choose: true, zoom: 0.42, sticker: ['Fail Fan', '😅', '#FF9A76'], win: [], lose: [],
  start() { /* the buttons are made in begin() */ },
  update(G, h) {
    const f = FX[G.fx];
    G.off.fill(0);
    if (f && f.u && !ENV.reduced) f.u(G, G.pt, G.off);
  },
  emit(G, B, t) {
    const f = FX[G.fx];
    if (G.phase === 'verdict' && f && f.d && !ENV.reduced) f.d(G, G.pt, G.it.ctr, G.off);
  },
  clean(G) { if (G.cap) G.cap.remove(); },
});
function caption(G, kicker, text) {
  const n = L.el('div', { class: 'lumen-mcap' }, L.el('b', { text: kicker }), L.el('span', { text }));
  L.layer().append(n);
  requestAnimationFrame(() => n.classList.add('on'));
  G.cap = n;
  return n;
}
function pick(i) {
  if (!G || !G.choice || G.phase !== 'choose') return false;
  const ch = G.choices[i];
  if (!ch) return false;
  G.picked = ch; G.phase = 'verdict'; G.pt = 0; G.over = true; G.won = !!ch.win;
  if (ui) { ui.timer.style.opacity = '0'; ui.timer.style.pointerEvents = 'none'; }
  let kick;
  if (ch.win) {
    const st = CF[G.ck].sticker;
    if (!L.stickers.has(stickerId(G.it))) L.stickers.award(stickerId(G.it), { name: st[0], emoji: st[1], color: st[2], from: 'cubby' });
    setPlayed(G.it, 'won');
    kick = 'NICE.';
    if (!G.replay && streak(true)) L.shout('HOT STREAK', { ms: 1150 });
    G.fx = 'cheer'; G.vt = WINC_T; L.sfx('win');
  } else {
    if (!played(G.it)) setPlayed(G.it, 'lost');
    if (!G.replay) streak(false);
    const m = failsGot(), fresh = !m[ch.id];
    m[ch.id] = 1; L.store.set('micro.fails', m);
    const n = failCount(m), total = availableFails().length;
    kick = 'FAIL ' + n + '/' + total;
    const milestones = [[total, 'Fail Legend', '👑', '#FFD27F'], [Math.ceil(total / 2), 'Fail Pro', '🤡', '#9F86FF'], [5, 'Fail Fan', '😅', '#FF9A76']];
    for (const [at, name, emoji, color] of milestones) {
      const id = 'cubby-fails-' + at;
      if (fresh && n >= at && !L.stickers.has(id)) L.stickers.award(id, { name, emoji, color, from: 'cubby' });
    }
    G.fx = ch.fx; G.vt = FAIL_T; L.sfx('bonk');
    const f = FX[G.fx];
    if (f && f.init) f.init(G);
  }
  caption(G, kick, ch.caption);
  return true;
}

// ───────────── which game for which item ─────────────
const BY_ID = { 'prop-key': 'unlock', 'prop-mug': 'spill', 'prop-mitten': 'real', 'prop-boat': 'wind', 'prop-seedling': 'water' };
const BY_FORM = { trophy: 'polish', medal: 'polish', cake: 'hold', book: 'dust', certificate: 'dust' };
const GENERIC = ['dust', 'cat', 'catch', 'wind', 'real', 'hold', 'cheese'];
function chooseGame(it) {
  let k = BY_ID[it.data.id] || BY_FORM[it.form];
  try { if (!k && printKind(it) === 'polaroid') k = 'cheese'; } catch (e) { /* no print kind */ }
  return k || GENERIC[L.hash(it.data.id) % GENERIC.length];
}

// ───────────── the run ─────────────
let ui = null;
function splash(text, sub, rect) {   // the big rule splash: display font 40-56 px, centred over the cubby
  const node = L.el('div', { class: 'lumen-msplash' }, L.el('span', { class: 'lumen-msp-in' }, L.el('b', { text }), sub ? L.el('em', { text: sub }) : null));
  L.layer().append(node);
  const w = Math.min(R.cssW - 24, 560);
  node.style.width = w + 'px';
  const cx = rect ? rect.x + rect.w / 2 : R.cssW / 2, cy = rect ? rect.y + rect.h / 2 : R.cssH * 0.4;
  node.style.left = Math.min(Math.max(cx - w / 2, 12), R.cssW - w - 12) + 'px';
  node.style.top = Math.min(Math.max(cy, 90), R.cssH - 130) + 'px';
  requestAnimationFrame(() => node.classList.add('on'));
  node.close = () => { node.classList.remove('on'); setTimeout(() => node.remove(), 200); };
  return node;
}
function begin(gi, id, demo = false, replay = false) {
  const it = L.item(gi), d = DEFS[id];
  if (G || !it || !it.cell || !d || !L.calm()) return false;
  if (d.choose && !choiceKey(it)) return false;
  const rect = L.cellRect(it.cell);
  if (!rect) return false;
  L.lock('micro'); L.hush(); L.sfx('pop');
  G = { gi, it, cell: it.cell, def: d, id, demo, replay, choice: !!d.choose, ck: d.choose ? choiceKey(it) : null, phase: d.choose ? 'choose' : 'rule', pt: 0, t: 0, over: false, won: false, off: [0, 0, 0, 0, 0], hud: '', skipped: false, dead: false, end: (w) => finish(w) };
  const fit = SC.fit || shelfFit();
  G.zoomTo = { x: it.cell.cx, y: it.cell.yf + SH.H * 0.5, dist: fit.dist * d.zoom };
  const input = L.el('div', { class: 'lumen-micro-in', 'aria-hidden': 'true' });
  const xy = (e) => { const r = R.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const send = (type) => (e) => {
    e.preventDefault();
    if (G && G.demo && type === 'down') { abort(); return; }   // any touch ends the demo
    if (!G || G.phase !== 'play') return;
    if (type === 'down') { try { input.setPointerCapture(e.pointerId); } catch (err) { /* fine */ } }
    const [x, y] = xy(e);
    if (type === 'down') call('down', x, y); else if (type === 'move') call('move', x, y); else call('up', x, y);
  };
  input.addEventListener('pointerdown', send('down')); input.addEventListener('pointermove', send('move'));
  input.addEventListener('pointerup', send('up')); input.addEventListener('pointercancel', send('up'));
  input.addEventListener('contextmenu', (e) => e.preventDefault());
  const fill = L.el('i'), clock = L.el('b', { text: '5.0' }), hud = L.el('span', { class: 'h' });
  const skip = L.el('button', { class: 'lumen-mt-skip', type: 'button', text: d.choose ? 'just open it ›' : 'Skip ›', 'aria-label': 'Skip this game and open the memory', on: { click: (e) => { e.stopPropagation(); skipGame(); } } });
  let rule, timer;
  if (d.choose) {
    const cf = CF[G.ck], found = failsGot();
    const pool = L.shuffle(cf.fails.map((f, i) => ({ id: G.ck + '-' + i, label: f[0], fx: f[1], caption: f[2] })))
      .sort((a, b) => Number(!!found[a.id]) - Number(!!found[b.id]));
    G.choices = L.shuffle([{ id: G.ck + '-win', label: cf.win[0], caption: cf.win[1], win: true }, pool[0], pool[1]]);
    rule = { close() {} };
    timer = L.el('div', { class: 'lumen-mt lumen-mchoice', role: 'group', 'aria-label': cf.prompt }, L.el('p', { class: 'lumen-mc-q', text: cf.prompt }),
      ...G.choices.map((c, i) => L.el('button', { class: 'lumen-mc-btn', type: 'button', 'data-i': String(i), on: { click: (e) => { e.stopPropagation(); pick(i); } } }, L.el('i', { text: String(i + 1) }), L.el('span', { text: c.label }))), skip);
    L.cam.set(G.zoomTo.x, G.zoomTo.y, G.zoomTo.dist);
  } else {
    rule = splash(d.rule, d.sub, rect);
    timer = L.el('div', { class: 'lumen-mt', role: 'timer', 'aria-label': d.rule }, L.el('div', { class: 'bar' }, fill), clock, hud, skip);
    timer.style.opacity = '0';
  }
  L.layer().append(input, timer);
  ui = { input, rule, timer, fill, clock, hud, skip };
  if (d.choose) { L.sfx('pop'); timer.style.opacity = '1'; }
  try { d.start(G); } catch (e) { console.error('[lumen] micro game ' + id + ' failed to start', e); cleanup(); return false; }
  return true;
}
function call(fn, a, b, c) {
  const d = G && G.def;
  if (!d || !d[fn]) return;
  try { d[fn](G, a, b, c); } catch (e) { console.error('[lumen] micro ' + G.id + '.' + fn + ' failed', e); abort(); }
}
function focus() { const p = ipos(); return [p.x, p.y]; }
function finish(won) {
  if (!G || G.over) return;
  G.over = true; G.won = !!won; G.phase = 'verdict'; G.pt = 0;
  const word = verdict(G.def, won), hot = !G.demo && !G.replay && streak(won);
  if (!G.demo && (won || !played(G.it))) setPlayed(G.it, won ? 'won' : 'lost');
  if (hot) L.shout('HOT STREAK', { ms: 1150, sub: word + ' Three in a row.' }); else L.shout(word, { ms: 1000, small: word.length > 14 });
  L.sfx(won ? 'win' : 'lose');
  if (won && !G.demo && !L.stickers.has(stickerId(G.it))) {
    const st = G.def.sticker;
    L.stickers.award(stickerId(G.it), { name: st[0], emoji: st[1], color: st[2], from: 'cubby' });
  }
  if (ui) { ui.timer.classList.add('done'); ui.rule.close(); }
}
function skipGame() {
  if (!G || G.dead) return;
  if (G.demo) { abort(); return; }
  const gi = G.gi;
  if (!G.over) {
    if (!played(G.it)) setPlayed(G.it, 'skip');
    if (!G.replay) streak(false);
  }
  tail();
  cleanup();
  L.open(gi);
}
function tail() { if (G) TAIL = { it: G.it, off: G.off.slice(), t: 0 }; }
function cleanup() {
  const g = G;
  G = null;
  if (g) { try { if (g.def.clean) g.def.clean(g); } catch (e) { console.error('[lumen] micro clean failed', e); } g.dead = true; }
  if (ui) { ui.rule.close(); ui.input.remove(); ui.timer.remove(); ui = null; }
  if (g && g.cap) g.cap.remove();
  L.cam.release();
  L.unlock('micro');
}
function abort() { if (!G) return; cleanup(); }
function openAfter() { const gi = G.gi; tail(); cleanup(); L.open(gi); }

// ───────────── hooks ─────────────
L.on('tapItem', (gi) => {
  if (G || isOff() || !L.calm() || (STATE.mode !== 'overview' && STATE.mode !== 'section')) return false;
  const it = L.item(gi);
  if (!it || !it.data || L.stickers.has(stickerId(it)) || played(it) || !hasGame(it)) return false;   // one game per cubby; the rest open straight away
  return begin(gi, choiceKey(it) ? 'choose' : chooseGame(it));
});

L.on('place', (it) => {
  if (G && it === G.it) return G.off;
  if (TAIL && it === TAIL.it) { const k = Math.max(0, 1 - TAIL.t / 0.45); return TAIL.off.map((v) => v * k); }
  return null;
});

function step(h) {
  G.pt += h;
  if (G.phase === 'choose') return;
  if (G.phase === 'rule') {
    if (G.pt >= RULE_T) {
      G.phase = 'play'; G.pt = 0; G.t = 0; ui.rule.close();
      L.cam.set(G.zoomTo.x, G.zoomTo.y, G.zoomTo.dist);
      ui.timer.style.opacity = '1';
    }
  } else if (G.phase === 'play') {
    G.t += h;
    if (G.demo) { G.bot = (G.bot || 0) + h; while (G.bot >= 0.2 && !G.over) { G.bot -= 0.2; call('down', 0, 0); } }   // the demo bot taps ten times
    call('update', h);
    if (G && !G.over && G.t >= PLAY_T) { G.def.survive ? finish(true) : finish(false); }
  } else if (G.phase === 'verdict') {
    call('update', h);
    if (G && !G.def.choose && G.won && G.def.id !== 'real') G.off[1] += Math.abs(Math.sin(G.pt * 9)) * 0.14 * Math.max(0, 1 - G.pt / 1.1) * AMP();
    if (G && !G.def.choose && !G.won) G.off[3] += Math.sin(G.pt * 24) * 0.05 * Math.max(0, 1 - G.pt / 0.8) * AMP();
    if (G && G.pt >= (G.vt || VERD_T)) { if (G.demo) cleanup(); else openAfter(); }
  }
}
L.on('shelf', (dt) => {
  if (TAIL) { TAIL.t += dt; if (TAIL.t > 0.45) TAIL = null; }
  if (!G) return;
  let r = Math.min(dt, 0.3) * SPEED;
  while (r > 1e-6 && G && !G.dead) { const h = Math.min(r, 1 / 30); r -= h; step(h); }
}, 'room');

L.on('emit', (B, t) => {
  if (G && G.def.emit) call('emit', B, t);
  if (G || isOff() || STATE.mode === 'item') return;
  const outcomes = L.store.get('micro.played', {}) || {};
  for (const c of L.itemCells()) {   // a small glowing star on every cubby that still holds a game
    if (!hasGame(c.it) || outcomes[c.it.data.id] || L.stickers.has(stickerId(c.it))) continue;
    const k = 1 + AMP() * 0.12 * Math.sin(t * 3 + c.c);
    star(c.x0 + c.w - 0.25, c.yf + SH.H - 0.24, SH.D - 0.1, 0.15 * k, C('#FFD27F', 1), L.g.glow(1.2 + 0.4 * Math.sin(t * 2.4 + c.r)), 0, Math.sin(t * 1.7 + c.c) * 0.5, 0);
  }
});

L.on('built', () => { CK = null; markedIds = null; collectionIds = null; TAIL = null; if (G) abort(); }, 'room');
window.addEventListener('resize', abort);
L.on('settings', (k) => { if (k === 'cubbyGames' && G) abort(); });

// timer, canvas alignment and sticker badges (DOM, after the frame)
const BADGES = new Map();
L.on('frame', () => {
  // leave quietly if the visitor goes somewhere else (the shelf hook does not run in the galaxy, so check here)
  if (G && (SCENE.name !== 'shelf' || !L.inRoom() || (STATE.mode !== 'overview' && STATE.mode !== 'section') || document.querySelector('.lumen-modal') || !L.cellRect(G.cell))) abort();
  if (G && ui) {
    const r = L.cellRect(G.cell);
    if (r) {
      const tw = Math.min(G.choice ? 340 : 380, R.cssW - 20);
      ui.timer.style.width = tw + 'px';
      const x = Math.min(Math.max(r.x + r.w / 2 - tw / 2, 10), R.cssW - tw - 10), y = Math.min(r.y + r.h + 12, R.cssH - (ui.timer.offsetHeight || 60) - 10);
      ui.timer.style.transform = 'translate3d(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px,0)';
      const left = G.phase === 'rule' ? PLAY_T : Math.max(0, PLAY_T - G.t);
      ui.fill.style.transform = 'scaleX(' + (G.phase === 'verdict' && G.over ? Math.max(0, left / PLAY_T) : left / PLAY_T).toFixed(3) + ')';
      ui.clock.textContent = left.toFixed(1);
      ui.hud.textContent = G.hud || '';
      ui.timer.classList.toggle('low', left < 1.5 && G.phase === 'play');
      for (const n of document.querySelectorAll('.lumen-mk')) {
        if (n.classList.contains('lumen-mk-dust')) { Object.assign(n.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); }
        else if (n.classList.contains('lumen-mk-bar')) { Object.assign(n.style, { left: r.x + r.w * 0.1 + 'px', top: r.y + r.h * 0.86 + 'px', width: r.w * 0.8 + 'px' }); }
        else if (n.classList.contains('lumen-mk-meter')) { Object.assign(n.style, { left: r.x + r.w * 0.2 + 'px', top: r.y + r.h * 0.9 + 'px', width: r.w * 0.6 + 'px' }); }
        else if (n.classList.contains('lumen-mk-vbar')) { Object.assign(n.style, { left: r.x + 6 + 'px', top: r.y + r.h * 0.12 + 'px', height: r.h * 0.7 + 'px' }); }
        else if (n.classList.contains('lumen-mk-count')) { Object.assign(n.style, { left: r.x + r.w / 2 + 'px', top: r.y + r.h * 0.38 + 'px' }); }
        else if (n.classList.contains('lumen-mk-bait')) { const p = L.toScreen(G.cell.cx - 0.3, G.cell.yf + 0.35, SH.D); n.style.left = p.x + 'px'; n.style.top = p.y + 'px'; n.style.display = G.over && G.won ? 'none' : ''; }
      }
    }
  }
  // hover tip: say which cubbies hold a game
  if (UI && UI.tip && UI.tip.children[2]) {
    const hint = UI.tip.children[2];
    if (hint.dataset.o === undefined) hint.dataset.o = hint.textContent;
    const hit = STATE.hoverItem >= 0 && SCENE.name === 'shelf' ? L.item(STATE.hoverItem) : null;
    const want = hit && hit.data && !G && !isOff() && hasGame(hit) && !played(hit) && !L.stickers.has(stickerId(hit)) ? '✦ This one has a game' : hint.dataset.o;
    if (hint.textContent !== want) hint.textContent = want;
  }
  // badges
  const all = L.stickers.all(), show = !G && !L.active && SCENE.name === 'shelf' && STATE.mode !== 'item' && STATE.mode !== 'profile' && L.inRoom();
  const live = new Set();
  updateReplayButton();
  if (show) {
    for (const c of L.itemCells()) {
      const id = stickerId(c.it), s = all[id];
      if (!s) continue;
      const rc = L.cellRect(c);
      if (!rc || rc.x + rc.w < 0 || rc.x > R.cssW || rc.y + rc.h < 0 || rc.y > R.cssH) continue;
      live.add(id);
      let n = BADGES.get(id);
      if (!n) { n = L.el('div', { class: 'lumen-mbadge' }, L.stickers.node(s, true)); n.title = s.name; L.layer().append(n); BADGES.set(id, n); }
      const sz = Math.min(34, Math.max(22, rc.w * 0.22));
      n.style.transform = 'translate3d(' + (rc.x + rc.w - sz * 0.9).toFixed(0) + 'px,' + (rc.y + 4).toFixed(0) + 'px,0) scale(' + (sz / 34).toFixed(2) + ')';
    }
  }
  for (const [id, n] of BADGES) if (!live.has(id)) { n.remove(); BADGES.delete(id); }
}, 'room');

// keyboard: Space / Enter = press the thing, arrows = move / lean, Escape = leave (no memory, no sticker)
function onKey(e) {
  if (!G) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  if (document.querySelector('.lumen-modal') || ($('#recapDialog') && $('#recapDialog').open)) return;
  if (e.type === 'keydown' && e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); abort(); return; }
  if (t && t.closest && t.closest('.lumen-mt')) return;   // let the skip and choice buttons have Space / Enter
  if (G.choice) {   // 1 / 2 / 3 pick a choice
    if (e.type === 'keydown' && /^[1-3]$/.test(e.key)) { e.stopImmediatePropagation(); e.preventDefault(); pick(+e.key - 1); }
    return;
  }
  const press = e.key === ' ' || e.key === 'Enter', arrow = e.key.startsWith('Arrow');
  if (!press && !arrow) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (G.phase !== 'play' || e.repeat) return;
  if (e.type === 'keydown') {
    if (press) { const [x, y] = focus(); G.kbd = true; call('down', x, y); }
    else if (G.def.key) call('key', e.key);
  } else if (press && G.kbd) { const [x, y] = focus(); G.kbd = false; call('up', x, y); }
}
window.addEventListener('keydown', onKey, true);
window.addEventListener('keyup', onKey, true);

function replayItem(it) {
  if (!it || G || isOff() || L.active || L.locked()) return false;
  if (SCENE.name !== 'shelf') setScene('shelf', { silent: true, snap: true });
  if (!L.calm() || !hasGame(it)) return false;
  if (STATE.mode === 'item') L.back();
  if (STATE.mode !== 'overview' && STATE.mode !== 'section') return false;
  return begin(it.gi, choiceKey(it) ? 'choose' : chooseGame(it), false, true);
}

let replayButton = null;
function updateReplayButton() {
  const it = STATE.mode === 'item' && L.calm() && L.item(STATE.item);
  if (!it || isOff() || !hasGame(it) || !(played(it) || L.stickers.has(stickerId(it)))) {
    if (replayButton) { replayButton.remove(); replayButton = null; }
    return;
  }
  const card = document.getElementById('card');
  if (!replayButton) {
    replayButton = L.el('button', { class: 'glass btn lumen-mreplay', type: 'button', on: { click: () => replayItem(L.item(STATE.item)) } });
    L.layer().append(replayButton);
  }
  const label = choiceKey(it) ? '↺ Choose again · FAIL ' + failCount() + '/' + availableFails().length : '↺ Play its game again';
  if (replayButton.textContent !== label) replayButton.textContent = label;
  // Anchor to the laid-out card edge. Its opening animation must not move a button under a pressed finger.
  const w = replayButton.offsetWidth;
  const x = card.offsetLeft + (card.offsetWidth - w) * (L.phone() ? 0.5 : 1);
  replayButton.style.left = Math.round(Math.max(4, Math.min(x, R.cssW - w - 4))) + 'px';
  replayButton.style.top = Math.round(Math.max(4, card.offsetTop - replayButton.offsetHeight - 4)) + 'px';
}

function failCollection(panel) {
  const found = failsGot(), n = failCount(found);
  const slots = L.el('div', { class: 'lumen-mslots', 'aria-label': 'Fail collection slots' });
  const detail = L.el('p', { class: 'note lumen-mcaption', 'aria-live': 'polite' });
  const items = L.el('div', { class: 'lumen-mitems' });
  for (const [id, key] of Object.entries(choiceMap())) {
    const it = L.itemById(id), cf = CF[key];
    let left = 0;
    cf.fails.forEach((fail, i) => {
      const seen = !!found[key + '-' + i], caption = seen ? fail[2] : '???';
      if (!seen) left++;
      slots.append(L.el('button', { class: 'lumen-mslot' + (seen ? ' seen' : ''), type: 'button',
        text: seen ? '✦' : '???', title: caption, 'aria-label': caption,
        on: { click: () => { detail.textContent = caption; }, focus: () => { detail.textContent = caption; } } }));
    });
    const b = L.el('button', { class: 'btn lumen-mcollection-item', type: 'button',
      'data-item': id, text: it.data.title + ' · ' + left + ' left', on: { click: () => {
        const modal = panel.node.closest('.lumen-modal');
        const closed = new MutationObserver(() => {
          if (modal.isConnected) return;
          closed.disconnect();
          replayItem(L.itemById(id));
        });
        closed.observe(modal.parentNode, { childList: true });
        panel.close();
      } } });
    b.disabled = isOff() || left === 0;
    items.append(b);
  }
  return L.el('section', { class: 'lumen-mcollection' }, L.el('h3', { text: 'Fail collection' }),
    L.el('strong', { class: 'lumen-mtotal', text: 'FAIL ' + n + '/' + availableFails().length }), slots, detail, items);
}

L.on('arcadeOpen', (panel) => {
  const row = L.el('div', { class: 'lumen-micro-row' });
  let collection = failCollection(panel);
  const paint = () => {
    row.replaceChildren(
      L.el('span', { class: 'lumen-micro-txt' }, L.el('strong', { text: 'Cubby games' }), L.el('em', { text: isOff() ? 'Off. Cubbies open straight away.' : 'Look for ✦ on the shelf.' })),
      L.el('button', { class: 'btn lumen-micro-toggle', type: 'button', 'aria-pressed': String(!isOff()), text: isOff() ? 'Turn on' : 'Turn off', on: { click: () => {
        L.settings.set('cubbyGames', isOff()); paint();
        const next = failCollection(panel); collection.replaceWith(next); collection = next;
      } } }));
  };
  paint();
  panel.node.append(row, collection);
}, 'room');

// ───────────── QA ─────────────
L.qa.micro = {
  games: () => Object.keys(DEFS).filter((k) => k !== 'choose'),
  start: (gi, id) => begin(gi, id || chooseGame(L.item(gi))),
  choose: (gi, replay = false) => begin(gi, 'choose', false, replay),
  pick: (i) => pick(i),
  fxNames: () => Object.keys(FX).filter((k) => k !== 'cheer'),
  forceFx: (name) => { if (!G || !G.choice || G.phase !== 'choose') return false; G.choices[0] = { id: 'qa-' + name, label: 'qa', fx: name, caption: 'QA fail: ' + name }; return pick(0); },
  marked: () => L.itemCells().filter((c) => hasGame(c.it)).map((c) => c.it.data.id),
  choiceIds: () => Object.keys(choiceMap()),
  played: (id) => (L.store.get('micro.played', {}) || {})[id] || null,
  fails: () => ({ n: failCount(), total: availableFails().length }),
  streak: () => STREAK,
  setStreak: (n) => { STREAK = n; },
  win: () => { if (G) finish(true); return !!G; },
  lose: () => { if (G) finish(false); return !!G; },
  speed: (k) => { SPEED = k; },
  off: (v) => { L.store.set('micro.off', !!v); },
  state: () => {
    if (!G) return { active: false, locked: L.locked('micro'), off: isOff(), streak: STREAK };
    const r = L.cellRect(G.cell), p = ipos();
    return { active: true, id: G.id, gi: G.gi, phase: G.phase, t: +G.t.toFixed(2), over: G.over, won: G.won, hud: G.hud, cov: G.cov, n: G.n, hits: G.hits, rect: r && { x: r.x, y: r.y, w: r.w, h: r.h }, ip: { x: p.x, y: p.y, r: p.r }, slip: !!G.slip, demo: G.demo, choice: G.choice, streak: STREAK, fx: G.fx, picked: G.picked && { win: !!G.picked.win, label: G.picked.label },
      choices: G.choices && ui && [...ui.timer.querySelectorAll('.lumen-mc-btn')].map((b, i) => { const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, id: G.choices[i].id, label: G.choices[i].label, win: !!G.choices[i].win }; }), locked: L.locked('micro'), off: isOff(),
      skip: ui && (() => { const b = ui.skip.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })() };
  },
};

// attract mode: a bot plays Wind It Up on the paper boat and wins. No sticker, nothing marked as played, no memory opens.
L.api.micro = {
  demo() {
    if (G || isOff() || !L.calm() || SCENE.name !== 'shelf' || (STATE.mode !== 'overview' && STATE.mode !== 'section')) return false;
    const it = L.itemById('prop-boat');
    return !!it && begin(it.gi, 'wind', true);
  },
};

L.style(`
.lumen-micro-in { position: absolute; inset: 0; touch-action: none; cursor: pointer; background: transparent; }
.lumen-mt { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 16px; border-radius: 22px; background: rgba(29, 29, 43, .94); border: 3px solid #fff; color: #fff; box-shadow: var(--shadow); transition: opacity .2s; font-weight: 800; }
.lumen-mt .bar { position: relative; flex: 1 1 90px; height: 16px; border-radius: 99px; background: rgba(255, 255, 255, .2); overflow: hidden; }
.lumen-mt .bar i { position: absolute; inset: 0; border-radius: 99px; background: var(--grad, linear-gradient(90deg, #ff9a76, #9f86ff)); transform-origin: left; }
.lumen-mt b { font-variant-numeric: tabular-nums; font-family: var(--font-display); font-size: 26px; font-weight: 900; min-width: 2.3em; text-align: right; }
.lumen-mt .h:empty { display: none; }
.lumen-mt .h { flex: 0 1 auto; max-width: 30%; min-width: 0; font-size: 12.5px; font-weight: 700; color: #cfc8ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lumen-mt.low b { color: #ffb26b; }
.lumen-mt.done { opacity: .5 !important; }
.lumen-mt-skip { padding: 9px 16px; border-radius: 99px; background: #fff; color: #1d1d2b; font-size: 14px; font-weight: 900; cursor: pointer; white-space: nowrap; box-shadow: 0 2px 0 rgba(0, 0, 0, .25); }
.lumen-mt-skip:hover { background: #ffe7a8; }
.lumen-msplash { position: absolute; transform: translateY(-50%); text-align: center; opacity: 0; transition: opacity .12s; pointer-events: none !important; z-index: 3; }
.lumen-msplash.on { opacity: 1; }
.lumen-msp-in { display: inline-block; max-width: 100%; padding: 14px 26px 16px; border-radius: 28px; background: #1d1d2b; color: #fff; border: 4px solid #fff; box-shadow: 0 0 0 4px #1d1d2b, 0 18px 40px rgba(29, 29, 43, .45); animation: lumenSplash .4s var(--spring); }
.lumen-msplash b { display: block; min-width: 0; text-align: center; font-family: var(--font-display); font-size: clamp(40px, 8vw, 56px); line-height: 1.05; font-weight: 900; letter-spacing: -.01em; text-shadow: 0 3px 0 #6a4cff; }
.lumen-msplash em { display: block; margin-top: 6px; font-style: normal; font-size: 18px; font-weight: 800; color: #ffe7a8; }
@keyframes lumenSplash { 0% { scale: .5; rotate: -5deg; } 70% { rotate: 1.5deg; } 100% { scale: 1; rotate: 0deg; } }
.lumen-mchoice { flex-direction: column; align-items: stretch; gap: 8px; padding: 12px; }
.lumen-mc-q { margin: 0 4px 2px; font-family: var(--font-display); font-size: 19px; font-weight: 900; line-height: 1.15; color: #ffe7a8; text-align: center; }
.lumen-mc-btn { display: flex; align-items: center; gap: 10px; padding: 11px 14px; border-radius: 16px; background: #fff; color: #1d1d2b; font-size: 16px; font-weight: 900; text-align: left; cursor: pointer; box-shadow: 0 3px 0 rgba(0, 0, 0, .25); }
.lumen-mc-btn:hover, .lumen-mc-btn:focus-visible { background: #ffe7a8; }
.lumen-mc-btn i { flex: 0 0 auto; display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: #6a4cff; color: #fff; font-style: normal; font-size: 13px; }
.lumen-mchoice .lumen-mt-skip { align-self: center; background: transparent; color: #cfc8ff; box-shadow: none; font-size: 13px; padding: 4px 10px; }
.lumen-mcap { position: absolute; left: 50%; top: 14%; transform: translateX(-50%) scale(.85); width: min(520px, calc(100% - 24px)); text-align: center; padding: 12px 18px 14px; border-radius: 22px; background: #1d1d2b; color: #fff; border: 3px solid #fff; box-shadow: var(--shadow); opacity: 0; transition: opacity .18s, transform .3s var(--spring); pointer-events: none !important; z-index: 3; }
.lumen-mcap.on { opacity: 1; transform: translateX(-50%) scale(1); }
.lumen-mcap b { display: block; font-family: var(--font-display); font-size: 30px; font-weight: 900; color: #ff8fb3; line-height: 1; margin-bottom: 6px; }
.lumen-mcap span { display: block; font-size: 20px; font-weight: 800; line-height: 1.25; }
.lumen-mk { position: absolute; pointer-events: none; }
.lumen-mk-dust { left: 0; top: 0; border-radius: 10px; }
.lumen-mk-bait { pointer-events: auto; transform: translate(-50%, -50%) rotate(var(--r, 0deg)); padding: 10px 16px; border-radius: 12px; background: #ff3d6e; color: #fff; font-weight: 900; font-size: 15px; letter-spacing: .04em; box-shadow: 0 0 0 3px #fff, 0 8px 20px rgba(255, 61, 110, .45); animation: lumenBait .7s ease-in-out infinite alternate; cursor: pointer; }
@keyframes lumenBait { from { scale: 1; } to { scale: 1.14; } }
.lumen-mk-bar { height: 16px; border-radius: 99px; background: rgba(29, 29, 43, .8); box-shadow: 0 0 0 3px #fff; }
.lumen-mk-bar .z { position: absolute; top: 2px; bottom: 2px; border-radius: 99px; background: #3fbf8f; }
.lumen-mk-bar .m { position: absolute; top: -4px; width: 6px; height: 24px; margin-left: -3px; border-radius: 3px; background: #fff; box-shadow: 0 0 0 2px #1d1d2b; }
.lumen-mk-bar.bad { background: #b0304f; }
.lumen-mk-flash { inset: 0; background: #fff; opacity: 0; }
.lumen-mk-count { transform: translate(-50%, -50%); font-family: var(--font-display); font-size: 64px; font-weight: 900; color: #fff; text-shadow: 0 4px 0 rgba(29, 29, 43, .5), 0 0 24px rgba(106, 76, 255, .6); }
.lumen-mk-meter { height: 12px; border-radius: 99px; background: linear-gradient(90deg, #ff6f8e, #3fbf8f 30%, #3fbf8f 70%, #ff6f8e); box-shadow: 0 0 0 3px #fff; }
.lumen-mk-meter b { position: absolute; top: -4px; width: 8px; height: 20px; margin-left: -4px; border-radius: 4px; background: #1d1d2b; box-shadow: 0 0 0 2px #fff; }
.lumen-mk-vbar { width: 16px; border-radius: 99px; background: rgba(29, 29, 43, .8); box-shadow: 0 0 0 3px #fff; overflow: hidden; }
.lumen-mk-vbar .z { position: absolute; left: 0; right: 0; background: #3fbf8f; opacity: .85; }
.lumen-mk-vbar .f { position: absolute; left: 3px; right: 3px; bottom: 0; border-radius: 99px; background: #7fc4ff; }
.lumen-mbadge { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none !important; z-index: 2; filter: drop-shadow(0 3px 5px rgba(70, 50, 150, .3)); }
.lumen-mbadge * { pointer-events: none !important; }
.lumen-micro-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; padding: 12px 14px; border-radius: 16px; background: #f6f4ff; }
.lumen-micro-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.lumen-micro-txt strong { font-size: 14px; font-weight: 900; color: var(--ink); }
.lumen-micro-txt em { font-style: normal; font-size: 12.5px; color: var(--muted); }
.lumen-mreplay { position: absolute; min-height: 44px; border-radius: 99px; z-index: 4; }
.lumen-mcollection { margin-top: 12px; padding: 14px; border-radius: 16px; background: #f6f4ff; color: var(--ink); }
.lumen-mcollection h3 { display: inline; margin: 0; font-size: 16px; }
.lumen-mtotal { float: right; }
.lumen-mslots { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; margin-top: 8px; }
.lumen-mslot { border-radius: 8px; min-height: 30px; background: #e9e5f5; color: #574d6c; font-weight: 800; cursor: pointer; }
.lumen-mslot.seen { background: #ffdc87; color: #4b350d; }
.lumen-mitems { display: flex; flex-wrap: wrap; gap: 6px; }
.lumen-mcollection-item { min-height: 40px; }
.lumen-mcaption { margin: 4px 0 8px; }
@media (max-width: 720px), (pointer: coarse) {
  .lumen-mt-skip, .lumen-mc-btn, .lumen-mcollection-item { min-height: 44px; min-width: 44px; }
}
@media (prefers-reduced-motion: reduce) { .lumen-mk-bait, .lumen-msp-in { animation: none; } .lumen-mcap, .lumen-mcap.on { transform: translateX(-50%); transition: opacity .2s; } }
`);
