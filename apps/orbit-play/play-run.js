// ORBIT Play · Arcade · Shelf Run: the felt buddy runs along the shelf boards and jumps over the ornaments.
// Rows are run left to right, then right to left, dropping a row at each end; after the bottom row the buddy
// climbs back up (faster). Ornaments hop out of their cubbies onto the lip as hurdles (LUMEN 'place' offsets).
const ID = 'run';
const GRAV = 30, JUMP_V = 10.2, JUMP2_V = 9.2, STEP = 1 / 60, TIME_CAP = 105, CLIMB_V = 7.5;
const ASSIST_SPEED = 0.85;
const TUTORIAL = 'Tap to jump. Tap again in the air to double jump.';
const LIP_Z = SH.D + 0.05, RUN_Z = SH.D + 0.16;
const { box, sph, star, C, FELT, NONE, METAL } = LUMEN.g;
const G = { on: false, orn: new Map() };
const Q = LUMEN.qa.run = {
  manual: false, bot: false, dbl: false, speed: 1, invincible: false, pick: null,
  state: () => snapshot(),
  advance(seconds) {
    for (let i = 0; i < Math.round(seconds / STEP) && G.on && !G.sent; i++) sim(STEP);
  },
  end: () => { if (G.on && G.mode !== 'over') { G.rt = TIME_CAP - STEP; sim(STEP); } },
  impact: (type) => { if (G.mode === 'run' && LOSE[type]) hit({ type }); },
  edge: () => { if (G.mode === 'run') { G.x = G.dir > 0 ? G.xb - 0.01 : G.xa + 0.01; G.grounded = false; G.jumps = 2; G.y = G.rowY[G.row] + 2; G.rt = Math.max(16, G.rt); } },
  spawn: (type, d) => { if (G.on) spawnObstacle(type || 'bunny', G.x + G.dir * (d || 1.2)); },
  press: () => { if (G.on) press(); },
  clearPeak: () => { G.peak = 0; },
  assist: null,        // QA: true/false forces the Assist option for the next run
  spawnLog: [],        // QA: [type, x, row] of every pattern spawn (the daily seed must repeat it)
  last: null,          // QA: the argument of the last api.end
  lives: (n) => { if (G.on) { G.lives = n; G.hudKey = ''; hud(); } },
  pickNow: (kind) => { if (G.on && G.mode === 'pick') begin(kind); },
};

const SHOUTS = ['PARKOUR!', 'PARKOUR?!', 'PAR. KOUR.', 'SHELF-KOUR!', 'PARKOUR (allegedly)'];
const JUMPED = ['Rude.', 'I was here first.', 'Excuse you.', 'I live here.', 'Wow. Airborne.', 'Not the hat.', 'We are on a schedule.'];
const OWN = {
  'prop-key': 'The key to nothing. Still jumped.',
  'prop-mug': 'I am not chipped. I am vintage.',
  'prop-mitten': 'The lone mitten waves its one mitten.',
  'prop-boat': 'I was mid-voyage.',
  'prop-seedling': 'Mind the future.',
};
// one funny ending per way to lose: [title, verdict, what the buddy says]
const LOSE = {
  bunny: ['Tripped on a dust bunny. It apologised. Nobody believed it.', 'It is insufferable about it. It has already told the other bunnies.', 'Bunny. Won.'],
  mug: ['Run over by a mug.', 'The mug did not notice. It was busy being vintage.', 'Mug. Rolled. Me.'],
  boat: ['Sunk by a paper boat. On dry land.', 'It was mid-voyage. You were in its sea.', 'The boat has right of way.'],
  tower: ['Lost to a tower of books. The books are fine.', 'They were not even reading each other.', 'Books. Won. Again.'],
  orn: ['Tripped over a memory. It has not moved in years.', 'The ornament had right of way. It always does.', 'It was standing right there.'],
  fall: ['Fell off the shelf. Shelves are tall, apparently.', 'Gravity took the afternoon off and still won.', 'Wheee. Oof.'],
};
const OUCH = ['Ow.', 'Ow. Rude.', 'On purpose.', 'The shelf started it.', 'Tripping is a gait.'];
const BOOK = ['#FF8FB4', '#8FB4FF', '#FFD27F', '#B9A3FF'];

LUMEN.style(`
.lumen-run-message { position:absolute; left:50%; bottom:14%; transform:translateX(-50%); box-sizing:border-box; width:max-content; max-width:min(680px,calc(100% - 32px)); padding:14px 22px; border:2px solid white; border-radius:24px; background:#fff5f8f2; box-shadow:0 8px 28px #49355933; color:var(--ink); text-align:center; pointer-events:none !important; font:800 clamp(24px,3.5vw,46px)/1.1 var(--font-display); }
.lumen-run-message:not(.tutorial) { top:16%; bottom:auto; max-width:min(790px,calc(100% - 32px)); text-wrap:balance; }
.lumen-run-message.tutorial { background:#fffaf0f5; }
.lumen-run-message .run-hand { display:block; font-size:.95em; margin-bottom:6px; animation:lumen-run-point .75s ease-in-out infinite alternate; }
@keyframes lumen-run-point { to { transform:translateY(-5px) scale(1.1); } }
@media (prefers-reduced-motion: reduce) { .lumen-run-message .run-hand { animation:none; } }
.lumen-runpick { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); width: min(460px, calc(100% - 24px)); text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center; }
.lumen-runpick h3 { margin: 0; font-family: var(--font-display); font-size: clamp(24px, 6vw, 38px); font-weight: 900; color: var(--ink); text-shadow: 0 2px 0 #fff; }
.lumen-runpick-row { display: flex; gap: 12px; width: 100%; }
.lumen-runpick-b { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px 8px; border-radius: 26px; border: 3px solid #fff; background: rgba(255,255,255,.92); box-shadow: 0 10px 28px rgba(106,76,255,.22); cursor: pointer; font-family: var(--font-display); }
.lumen-runpick-b span { font-size: 54px; line-height: 1; }
.lumen-runpick-b b { font-size: 18px; font-weight: 900; color: var(--ink); }
.lumen-runpick-b:hover, .lumen-runpick-b:focus-visible { transform: translateY(-3px); border-color: #FF6FA8; }
.lumen-runpick-a { min-height: 44px; padding: 10px 16px; border-radius: 999px; border: 2px solid #fff; background: rgba(255,255,255,.85); font-weight: 800; font-size: 13px; color: var(--ink); cursor: pointer; }
.lumen-runpick-a.on { background: #d9f7e4; border-color: #5ccf8b; }
.lumen-runpick-t { margin: 0; font-size: 13px; font-weight: 800; color: #44445c; background: rgba(255,255,255,.7); padding: 3px 12px; border-radius: 999px; }
`);
function message(text, hand) {
  G.message?.remove();
  const el = LUMEN.el;
  G.message = el('div', { class: 'lumen-run-message' + (hand ? ' tutorial' : ''), role: 'status' },
    hand ? el('span', { class: 'run-hand', 'aria-hidden': 'true', text: '👆' }) : null, el('strong', { text }));
  LUMEN.layer().append(G.message);
}
function tl(m) { return m < 20 ? 'I did not leave the doormat.' : m < 60 ? 'I ran like a very small errand.' : m < 120 ? 'I commuted along a bookshelf.' : m < 220 ? 'I out-ran several dust bunnies.' : 'I have seen the whole shelf. Twice.'; }
function vd(m, won) { return won ? 'The shelf ran out first. The ornaments are filing a complaint.' : m < 40 ? 'A dust bunny won. It is insufferable about it.' : m < 150 ? 'Respectable. The mug was impressed. The mug is easily impressed.' : 'Several ornaments are now emotionally tired.'; }

// ───────────── layout ─────────────
function layout() {
  const S = LUMEN.S(); if (!S) return false;
  const rows = Math.max(1, S.rows || 1), rowY = [];
  let xa = Infinity, xb = -Infinity;
  for (let r = 0; r < rows; r++) {
    const cs = S.cells.filter((c) => c.r === r);
    rowY[r] = cs.length ? cs[0].yf : (S.top - 0.5 - r * SH.PY);
    for (const c of cs) { xa = Math.min(xa, c.x0); xb = Math.max(xb, c.x0 + c.w); }
  }
  if (!isFinite(xa)) { xa = S.left; xb = S.right; }
  G.rows = rows; G.rowY = rowY;
  G.xa = xa + 0.45; G.xb = xb - 0.45;
  G.laneK = (G.xb - G.xa) < 6 ? 0.72 : 1;
  return true;
}

// ───────────── start / stop ─────────────
LUMEN.arcade.register({
  id: ID, name: 'Shelf Run', line: 'The buddy sprints along your shelves and hurdles your ornaments. Parkour, but fuzzy.', icon: '🏃', color: '#FF6FA8', unit: 'm', better: 'high', daily: true,
  start(api) {
    if (!layout()) throw new Error('no shelf');
    const last = LUMEN.store.get('run.last', 'cat');
    const other = last === 'girl' ? 'cat' : 'girl';
    const assist = Q.assist === null ? !!LUMEN.store.get('run.assist', false) : !!Q.assist;
    Object.assign(G, {
      on: true, api, kind: other, ch: makeBuddy(other), mode: 'pick', pickT: 4, assist, ready: 0, tt: 0, rt: 0, acc: 0,
      rnd: api.daily ? LUMEN.rng(api.daily.seed) : Math.random,
      row: 0, dir: 1, x: G.xa, y: G.rowY[0], vy: 0, grounded: true, jumps: 0, buf: 0, falling: false, peak: 0,
      dist: 0, starsGot: 0, lives: 3, maxLives: 3, hurt: 0, inv: 0, lap: 0, hurdles: 0, hits: 0, firstHitAt: 0,
      obs: [], stars: [], orn: new Map(), shoutAt: 7, sayAt: 0, hudKey: '',
      cx: G.xa + 1, cy: G.rowY[0] + 0.95, cd: 8, stickers: new Set(), rowLog: [], rowHit: false, cause: '', ui: null, message: null, tumbleT: 0, finalT: 0, sent: false, plan: [], gridRowOpen: false,
    });
    Q.spawnLog.length = 0; Q.last = null;
    LUMEN.companions(false);
    LUMEN.exposure(1);
    camGoal(0.016, true);
    LUMEN.cam.snap();
    hud();
    if (Q.pick) begin(Q.pick); else pickUI();
  },
  stop() {
    G.on = false;
    G.message?.remove(); G.message = null;
    if (G.ui) { G.ui.remove(); G.ui = null; }
    G.orn.clear(); G.obs = []; G.stars = [];
    Q.manual = false; Q.bot = false; Q.dbl = false; Q.speed = 1; Q.invincible = false; Q.pick = null; Q.assist = null;
  },
});

function makeBuddy(kind) { const ch = LUMEN.char.make(kind); ch.s = kind === 'cat' ? 0.72 : 0.4; return ch; }
// the two big buttons; after 4 s the game starts with the buddy you did not use last time
function pickUI() {
  const el = LUMEN.el;
  const btn = (kind, emoji, label) => el('button', { class: 'lumen-runpick-b', type: 'button', 'data-kind': kind, on: { click: (e) => { e.stopPropagation(); begin(kind); } } }, el('span', { text: emoji }), el('b', { text: label }));
  const as = el('button', { class: 'lumen-runpick-a' + (G.assist ? ' on' : ''), type: 'button', 'data-assist': '1', text: '', on: { click: (e) => { e.stopPropagation(); G.assist = !G.assist; LUMEN.store.set('run.assist', G.assist); syncPick(); } } });
  const count = el('p', { class: 'lumen-runpick-t' });
  G.ui = el('div', { class: 'lumen-runpick' }, el('h3', { text: 'Who is running?' }), el('div', { class: 'lumen-runpick-row' }, btn('girl', '👧', 'Girl'), btn('cat', '🐱', 'Cat')), as, count);
  G.ui.as = as; G.ui.count = count;
  LUMEN.layer().append(G.ui);
  syncPick();
}
function syncPick() {
  if (!G.ui) return;
  const key = String(G.assist) + Math.ceil(G.pickT);
  if (key === G.ui.pickKey) return;
  G.ui.pickKey = key;
  G.ui.as.textContent = (G.assist ? '✓ ' : '') + 'Assist (no judgment) · +1 ♥ · 15% slower';
  G.ui.as.setAttribute('aria-pressed', String(G.assist));
  G.ui.as.classList.toggle('on', !!G.assist);
  G.ui.count.textContent = 'Starting with ' + (G.kind === 'cat' ? 'the cat' : 'the girl') + ' in ' + Math.max(1, Math.ceil(G.pickT)) + '…';
}
function begin(kind) {
  if (!G.on || G.mode !== 'pick') return;
  if (G.ui) { G.ui.remove(); G.ui = null; }
  G.kind = kind; G.ch = makeBuddy(kind);
  LUMEN.store.set('run.last', kind);
  G.maxLives = G.assist ? 4 : 3; G.lives = G.maxLives;
  G.mode = 'ready'; G.ready = 3;
  G.hudKey = ''; hud();
  message(TUTORIAL, true);
}

// ───────────── input ─────────────
function press() {
  if (!G.on || G.mode === 'over' || G.mode === 'climb' || G.mode === 'pick') return;
  if (G.mode === 'ready') { G.buf = 0.4; return; }
  if (G.falling) { G.buf = 0.12; return; }
  if (G.grounded) { G.vy = JUMP_V; G.grounded = false; G.jumps = 1; LUMEN.sfx('jump'); }
  else if (G.jumps < 2) { G.vy = JUMP2_V; G.jumps = 2; LUMEN.sfx('squeak'); }
  else G.buf = 0.12;
}
LUMEN.on('pointer', (type) => { if (type === 'down') press(); }, ID);
LUMEN.on('key', (type, key, e) => {
  if (type === 'down' && G.mode === 'pick') { if (key === '1' || key === 'ArrowLeft') begin('girl'); else if (key === '2' || key === 'ArrowRight') begin('cat'); else if (key === ' ' || key === 'Enter') begin(G.kind); return; }
  if (type === 'down' && !(e && e.repeat) && (key === ' ' || key === 'ArrowUp' || key === 'w' || key === 'W')) press(); }, ID);
// the ornaments that hop out onto the lip as hurdles
LUMEN.on('place', (it) => { const st = G.orn.size ? G.orn.get(it.data.id) : null; return st ? st.off : null; }, ID);
LUMEN.on('built', () => { if (!G.on) return; G.orn.clear(); G.obs = []; G.stars = []; layout(); G.row = Math.min(G.row, G.rows - 1); G.x = clamp(G.x, G.xa, G.xb); G.y = G.rowY[G.row]; G.falling = false; G.grounded = true; G.vy = G.jumps = 0; if (G.mode === 'run') planRow(); }, ID);

// ───────────── the fixed-step simulation ─────────────
function pace() { return G.laneK * (G.assist ? ASSIST_SPEED : 1); }
function speedNow() { return (3.3 + Math.min(G.rt + 3 * G.lap, 80) * 0.042) * pace() * Q.speed * (G.hurt > 0 ? 0.55 : 1); }
function say(text, opts = {}) {
  if (LUMEN.now() < G.sayAt && !opts.force) return;
  G.sayAt = LUMEN.now() + 1.2;
  LUMEN.say(() => [G.x, G.y + G.ch.h * G.ch.s + 0.3, RUN_Z], text, { ms: opts.ms || 1400, who: opts.who });
}
// Plan positions from the board geometry. Collisions and Assist affect the runner's arrival, never the pattern.
function planRow() {
  G.plan = [];
  G.gridRowOpen = true;
  const width = G.xb - G.xa, entry = G.dir > 0 ? G.xa : G.xb;
  const cells = LUMEN.itemCells().filter(c => c.r === G.row);
  for (let d = Math.min(width * 0.52, 3.7 + G.rnd()); d <= width - 0.65; d += 4.4 + G.rnd() * 1.65) {
    const bag = ['bunny', 'orn', 'orn'];
    const travelled = G.rowLog.length * width + d;
    if (travelled > 22) bag.push('boat');
    if (travelled > 32) bag.push('mug');
    // At normal or assisted pace the first 60 metres always take more than 15 seconds.
    if (travelled > 60 && G.rt >= 15) bag.push('tower', 'tower');
    let type = LUMEN.pick(bag, G.rnd), x = entry + d * G.dir, cell = null;
    if (type === 'orn' || type === 'tower') {
      const near = cells.filter(c => Math.abs(c.cx - x) < 1.1 && (c.cx - entry) * G.dir > 0.8 && (c.cx - entry) * G.dir < width - 0.65);
      if (near.length) { cell = LUMEN.pick(near, G.rnd); x = cell.cx; }
      else type = 'bunny';
    }
    G.plan.push({ type, x, cell });
  }
}
function spawnObstacle(type, x, cell) {
  const ground = G.rowY[G.row];
  const o = { type, x, row: G.row, ground, hw: 0.32, h: 0.5, vx: 0, passed: false, hit: false, born: LUMEN.now(), ph: Math.random() * 6, st: null, said: false };
  if (type === 'orn' || type === 'tower') {
    cell = cell || LUMEN.itemCells().find(c => c.r === G.row && Math.abs(c.cx - x) < 1.1);
    if (!cell) { o.type = type = 'bunny'; } else {
      o.x = cell.cx; o.hw = 0.42; o.h = type === 'tower' ? 1.9 : 0.95; o.id = cell.it.data.id;
      const lift = type === 'tower' ? 0.9 : 0;
      o.st = { off: [0, 0, 0, 0, 0], tgt: [0, ground - cell.yf + lift, LIP_Z - 0.40], k: 0, dur: 0.55, phase: 'out', bump: 0 };
      G.orn.set(o.id, o.st);
    }
  }
  if (type === 'boat') { if (!LUMEN.prop('prop-boat')) o.type = 'bunny'; else { o.hw = 0.45; o.h = Math.min(0.6, LUMEN.propHeight('prop-boat') * 0.85); o.vx = -G.dir * 1.6 * pace(); } }
  if (type === 'mug') { if (!LUMEN.prop('prop-mug')) o.type = 'bunny'; else { o.hw = 0.32; o.h = Math.min(0.7, LUMEN.propHeight('prop-mug') * 0.8); o.vx = -G.dir * 2.6 * pace(); } }
  if (o.type === 'bunny') { o.hw = 0.32; o.h = 0.5; }
  G.obs.push(o);
  // a little arc of stars over the hurdle rewards jumping it
  if (Math.random() < 0.8) for (let k = -1; k <= 1; k++) G.stars.push({ x: o.x + k * 0.7 * G.dir, y: ground + Math.min(1.5, o.h + 0.55 + (k === 0 ? 0.25 : 0)), row: G.row, ph: Math.random() * 6 });
  return o;
}
function spawnAhead() {
  const ahead = Math.min(4.5, (G.xb - G.xa) * 0.7);
  while (G.plan.length && (G.plan[0].x - G.x) * G.dir <= ahead) {
    const { type, x, cell } = G.plan.shift();
    const o = spawnObstacle(type, x, cell);
    Q.spawnLog.push({ type: o.type, x: +o.x.toFixed(2), row: G.row, t: G.rt, height: o.h });
  }
}
function clearRow() {
  for (const o of G.obs) if (o.st && o.st.phase !== 'back') toBack(o.st, 0.5);
  G.obs = []; G.stars = [];
}
function toBack(st, dur) { st.phase = 'back'; st.from = st.off.slice(); st.k = 0; st.dur = dur || 0.7; }
function updateOrn(dt) {
  for (const [id, st] of G.orn) {
    st.k = Math.min(1, st.k + dt / st.dur);
    st.bump = Math.max(0, st.bump - dt * 1.6);
    const o = st.off;
    if (st.phase === 'out') {
      const e = LUMEN.ease.out(st.k);
      o[0] = st.tgt[0] * e; o[1] = st.tgt[1] * e + Math.sin(st.k * Math.PI) * 1.1; o[2] = st.tgt[2] * e; o[3] = Math.sin(st.k * Math.PI * 2) * 0.3 * (1 - st.k); o[4] = 0;
      if (st.k >= 1) st.phase = 'sit';
    } else if (st.phase === 'sit') {
      o[0] = st.tgt[0]; o[1] = st.tgt[1] + st.bump * Math.abs(Math.sin(G.tt * 18)) * 0.25; o[2] = st.tgt[2]; o[3] = Math.sin(G.tt * 26) * st.bump * 0.4; o[4] = 0;
    } else {
      const e = LUMEN.ease.inOut(st.k);
      o[0] = st.from[0] * (1 - e); o[1] = st.from[1] * (1 - e) + Math.sin(st.k * Math.PI) * 0.6; o[2] = st.from[2] * (1 - e); o[3] = 0; o[4] = 0;
      if (st.k >= 1) G.orn.delete(id);
    }
  }
}
function hit(o) {
  o.hit = true;
  if (o.st) o.st.bump = 1;
  LUMEN.sfx('bonk');
  if (G.inv > 0 || Q.invincible || G.falling) return;
  G.lives--; G.hits++; G.hurt = 0.9; G.inv = 1.9; G.tumbleT = 0.9; G.rowHit = true;
  G.cause = LOSE[o.type] ? o.type : 'orn';
  if (G.lives <= 0 && !G.firstHitAt) G.firstHitAt = G.rt;
  say(G.lives <= 0 ? LOSE[G.cause][2] : LUMEN.pick(OUCH), { force: true });
  hud();
  if (G.lives <= 0) finishRun(false);
}
function award(id, info) { LUMEN.stickers.award(id, { from: 'Shelf Run', ...info }); G.stickers.add(id); }

function sim(dt) {
  G.tt += dt;
  updateOrn(dt);
  if (G.mode === 'over') {
    G.ch.walk = 0; G.tumbleT = Math.max(0, G.tumbleT - dt); G.finalT -= dt;
    if (G.cause === 'fall') {
      G.vy -= GRAV * dt;
      G.y = Math.max(G.row + 1 < G.rows ? G.rowY[G.row + 1] : LUMEN.floorY(), G.y + G.vy * dt);
    }
    if (!G.sent && G.finalT <= 0) { G.sent = true; G.api.end(Q.last); }
    return;
  }
  if (G.mode === 'pick') { G.pickT -= dt; syncPick(); if (G.pickT <= 0) begin(G.kind); return; }
  if (G.mode === 'ready') {
    G.ready -= dt;
    if (G.ready <= 0) { G.message?.remove(); G.message = null; G.mode = 'run'; planRow(); if (G.buf > 0) { G.buf = 0; press(); } }
    return;
  }
  G.rt += dt;
  if (G.hurt > 0) G.hurt -= dt;
  if (G.inv > 0) G.inv -= dt;
  if (G.tumbleT > 0) G.tumbleT -= dt;
  if (G.buf > 0) G.buf -= dt;
  if (G.rt >= TIME_CAP) { finishRun(true); return; }
  if (G.shoutAt <= G.rt) { G.shoutAt = G.rt + 8 + Math.random() * 8; say(LUMEN.pick(SHOUTS), { force: true, ms: 1300 }); }
  if (G.mode === 'climb') {
    G.y += CLIMB_V * dt; G.ch.ph += dt * 22;
    if (G.y >= G.rowY[0]) finishClimb();
    return;
  }
  const v = speedNow();
  if (Q.bot || Q.dbl) bot(v);
  // horizontal
  if (!G.falling) {
    const dx = G.dir * v * dt;
    G.x += dx; G.dist += Math.abs(dx);
    const end = G.dir > 0 ? G.xb : G.xa;
    if ((end - G.x) * G.dir <= 0) {
      G.x = end;
      // An ordinary row change is safe. A high, late double jump can overshoot the board.
      if (G.rt >= 15 && G.jumps === 2 && G.y - G.rowY[G.row] > 1.45) {
        hit({ type: 'fall' });
        if (G.mode === 'over') return;
      }
      logRow();
      if (G.row < G.rows - 1) { G.row++; G.falling = true; G.vy = 4.5; G.grounded = false; G.jumps = 1; clearRow(); }
      else { G.mode = 'climb'; clearRow(); G.vy = 0; say('Going up. Do not look.', { force: true }); LUMEN.sfx('squeak'); return; }
    }
  }
  // Keep the same spatial jump arc when the compact shelf or Assist slows horizontal travel.
  const airDt = G.falling ? dt : dt * pace();
  G.vy -= GRAV * airDt; G.y += G.vy * airDt;
  const gr = G.rowY[G.row];
  if (G.y <= gr) {
    G.y = gr; G.vy = 0;
    if (!G.grounded) { G.grounded = true; G.jumps = 0; }
    if (G.falling) { G.falling = false; G.dir = -G.dir; planRow(); LUMEN.sfx('boing'); say('boing', { force: true, ms: 900 }); }
    if (G.buf > 0) { G.buf = 0; press(); }
  }
  G.peak = Math.max(G.peak, G.y - gr);
  G.ch.ph += dt * v * 2.6;
  // spawn ahead
  if (!G.falling) spawnAhead();
  // obstacles
  for (const o of G.obs) {
    if (o.vx) o.x += o.vx * dt;
    if (!o.hit && o.row === G.row && !G.falling && Math.abs(o.x - G.x) < o.hw + 0.2 && (G.y - o.ground) < o.h - 0.05) hit(o);
    if (G.mode === 'over') return;
    if (!o.passed && (G.x - o.x) * G.dir > o.hw + 0.35) {
      o.passed = true;
      if (!o.hit) {
        G.hurdles++;
        const line = o.id && OWN[o.id] ? OWN[o.id] : o.type === 'boat' ? OWN['prop-boat'] : o.type === 'mug' ? OWN['prop-mug'] : (o.st ? LUMEN.pick(JUMPED) : null);
        if (line && LUMEN.now() >= G.sayAt) {
          const src = o;
          G.sayAt = LUMEN.now() + 1.4;
          LUMEN.say(() => [src.x, src.ground + src.h + 0.35, LIP_Z], line, { ms: 1600, tone: 'sass' });
        }
      }
    }
    if (o.st && o.st.phase === 'sit' && (G.x - o.x) * G.dir > 3) toBack(o.st, 0.7);
  }
  G.obs = G.obs.filter((o) => (G.x - o.x) * G.dir < 7 && o.x > G.xa - 1 && o.x < G.xb + 1 && (o.st || o.row === G.row));
  // stars
  for (const s of G.stars) {
    if (s.got || s.row !== G.row) continue;
    if (Math.abs(s.x - G.x) < 0.5 && Math.abs(s.y - (G.y + 0.45)) < 0.7) { s.got = true; G.starsGot++; G.ch.happy = 1; LUMEN.sfx('coin'); hud(); }
  }
  G.stars = G.stars.filter((s) => !s.got && s.row === G.row && (G.x - s.x) * G.dir < 6);
  if (G.mode === 'run') { hud(); }
}
// one emoji per row run: green = clean, yellow = a heart lost on it
function logRow() { G.rowLog.push(G.rowHit ? '🟨' : '🟩'); G.rowHit = false; G.gridRowOpen = false; }
function finishClimb() {
  G.row = 0; G.y = G.rowY[0]; G.vy = 0; G.grounded = true; G.jumps = 0; G.lap++;
  G.dir = G.x < (G.xa + G.xb) / 2 ? 1 : -1;
  G.mode = 'run';
  award('run-lap', { name: 'Once Round the Cabinet', emoji: '🌀', color: '#8F7BFF' });
  LUMEN.shout('LAP ' + G.lap, { sub: 'Faster now. Sorry.', small: true, ms: 900 });
  planRow();
}
function finishRun(won) {
  if (G.mode === 'over') return;
  G.mode = 'over';
  const m = Math.floor(G.dist), out = G.lives <= 0, loss = out ? LOSE[G.cause] : null;
  if (m >= 100) award('run-100', { name: '100 Metres of Shelf', emoji: '💯', color: '#FF9A76' });
  if (G.starsGot >= 25) award('run-stars', { name: 'Star Hoarder', emoji: '⭐', color: '#FFC83D' });
  if (out && G.firstHitAt < 25) award('run-oof', { name: 'Eaten by Dust', emoji: '🐰', color: '#B9B6CC' });
  award('run-first', { name: 'Left the Doormat', emoji: '🏃', color: '#FF6FA8' });
  if (out) G.rowLog.push('🟥');
  else if (G.gridRowOpen || !G.rowLog.length) G.rowLog.push(G.rowHit ? '🟨' : '🟩');
  Q.last = {
    score: m, unit: 'm', won, title: loss ? loss[0] : tl(m), verdict: loss ? loss[1] : vd(m, won), delay: 0,
    stats: [['stars', G.starsGot], ['hurdles', G.hurdles], [G.assist ? 'assist' : 'laps', G.assist ? 'on' : G.lap]],
    stickers: [...G.stickers], grid: G.rowLog.join(''),
  };
  Q.last.post = Q.last.title + ' · ' + m + ' m' + '\n' + Q.last.grid;
  if (loss) message(loss[0], false);
  G.finalT = loss ? 2 : 0.2;
}

// ───────────── QA bot: jumps hurdles ─────────────
function bot(v) {
  if (G.falling) return;
  if (Q.dbl && !G.grounded && G.jumps === 1 && G.vy < 4) press();
  let best = null, bd = 99;
  for (const o of G.obs) {
    if (o.row !== G.row || o.passed || o.hit) continue;
    const d = (o.x - G.x) * G.dir;
    if (d > -0.3 && d < bd) { bd = d; best = o; }
  }
  if (!best) return;
  const close = v + Math.abs(best.vx || 0), t = bd / close * pace(), tall = best.h > 1.4;
  if (G.grounded && t < (tall ? 0.55 : 0.34)) press();
  else if (tall && !G.grounded && G.jumps === 1 && G.vy < 5) press();
}

// ───────────── per frame ─────────────
function camGoal(dt, snap) {
  const asp = R.cssW / Math.max(R.cssH, 1), tf = Math.tan(CAM.fov / 2);
  const lane = G.xb - G.xa, vw = lane < 6 ? Math.max(3.4, lane * 0.72) : Math.min(6.4, lane + 1.6);
  const half = vw / 2, lo = G.xa - 0.4 + half, hi = G.xb + 0.4 - half;
  const want = lo >= hi ? (G.xa + G.xb) / 2 : clamp(G.x + G.dir * 0.9, lo, hi);
  const k = snap ? 99 : 1;
  G.cx = damp(G.cx, want, 5 * k, dt); G.cy = damp(G.cy, G.y + 0.95, 6 * k, dt);
  G.cd = (half / (tf * asp)) + LIP_Z;
  LUMEN.cam.set(G.cx, G.cy, G.cd);
}
LUMEN.on('shelf', (dt) => {
  if (!G.on) return;
  if (!Q.manual && !LUMEN.arcade.run.paused) {
    G.acc = Math.min(G.acc + dt, 0.5);
    while (G.acc >= STEP) { G.acc -= STEP; sim(STEP); if (!G.on) return; }
  }
  camGoal(dt);
}, ID);

function hud() {
  if (!G.on) return;
  const m = Math.floor(G.dist), key = m + '|' + G.starsGot + '|' + G.lives;
  if (key === G.hudKey) return;
  G.hudKey = key;
  G.api.hud({ Distance: m + ' m', Stars: G.starsGot, Hearts: '♥'.repeat(Math.max(0, G.lives)) + '♡'.repeat(Math.max(0, G.maxLives - G.lives)) });
}

LUMEN.on('emit', () => {
  if (!G.on) return;
  EP = null;
  const t = LUMEN.now(), gz = LIP_Z;
  // the runway: a glossy strip on the board lip of the current row
  const rw = G.rowY[G.row] - 0.015;
  box((G.xa + G.xb) / 2, rw, SH.D + 0.03, (G.xb - G.xa) / 2 + 0.4, 0.03, 0.09, 0.03, C('#FF9CC6', 0.9), NONE, METAL);
  // stars
  for (const s of G.stars) star(s.x, s.y + Math.sin(t * 3 + s.ph) * 0.07, gz, 0.2, C('#FFD84D', 1), LUMEN.g.glow(1.2), 0, t * 1.5 + s.ph, 0);
  // obstacles
  for (const o of G.obs) {
    if (o.row !== G.row && !o.st) continue;
    const pop = Math.min(1, (t - o.born) * 4), e = LUMEN.ease.back(pop), g = o.ground;
    if (o.type === 'bunny') {
      const hop = Math.abs(Math.sin(t * 6 + o.ph)) * 0.09, sq = 1 + Math.sin(t * 12 + o.ph) * 0.06;
      sph(o.x, g + 0.27 * e + hop, gz, 0.33 * e / sq, 0.27 * e * sq, 0.3 * e, C('#C9C4DA', 0.2), null, FELT);
      sph(o.x - G.dir * 0.1, g + 0.32 * e + hop, gz + 0.26, 0.06 * e, 0.07 * e, 0.04 * e, C('#2B2B3B', 0.9));
      sph(o.x + G.dir * 0.08, g + 0.32 * e + hop, gz + 0.26, 0.06 * e, 0.07 * e, 0.04 * e, C('#2B2B3B', 0.9));
    } else if (o.type === 'boat') {
      LUMEN.drawPropAt('prop-boat', o.x, g + 0.02 + Math.sin(t * 5 + o.ph) * 0.02, gz, G.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 1, Math.sin(t * 4 + o.ph) * 0.06);
    } else if (o.type === 'mug') {
      const rot = -(o.x * 4.2) * (o.vx < 0 ? 1 : -1), h = LUMEN.propHeight('prop-mug'), cy = h / 2, c = Math.cos(rot), s = Math.sin(rot);
      LUMEN.drawPropAt('prop-mug', o.x + s * cy, g + cy - c * cy, gz, 0, 1, rot);
    } else if (o.type === 'tower') {
      const k = LUMEN.ease.out(Math.min(1, (o.st ? o.st.k : 1) * 2));
      for (let i = 0; i < 3; i++) box(o.x + Math.sin(i * 2.3) * 0.04, g + 0.15 * k + i * 0.3 * k, gz - 0.02, 0.5, 0.14 * k, 0.3, 0.04, C(BOOK[i % 4], 0.8), NONE, METAL);
    }
  }
  // the runner
  const c = G.ch, hs = c.h * c.s;
  if (G.inv > 0 && Math.floor(G.tt * 14) % 2 === 0 && G.mode !== 'over') return;
  let a = 0;
  if (G.tumbleT > 0 && !LUMEN.reduced()) a = (1 - G.tumbleT / 0.9) * Math.PI * 2 * -G.dir;
  const sn = Math.sin(a), cs = Math.cos(a);
  const climbing = G.mode === 'climb';
  c.up = [-sn, cs, 0];
  c.fwd = climbing ? [0, 1, 0.0001] : [G.dir * cs, G.dir * sn, 0];
  if (climbing) c.up = [-G.dir * 0.0001, 0.0001, 1];
  const cy = G.y + hs / 2;
  c.p = [G.x + sn * hs / 2, cy - cs * hs / 2, RUN_Z];
  c.walk = G.mode === 'ready' || G.mode === 'over' ? 0 : G.grounded ? 1 : 0.35;
  c.happy = Math.max(0, (c.happy || 0) - 0.02);
  c.reach = 0;
  LUMEN.char.draw(c);
}, ID);

// ───────────── QA snapshot ─────────────
function snapshot() {
  if (!G.on && !G.api) return { on: false };
  return {
    on: G.on, mode: G.mode, kind: G.kind, x: G.x, y: G.y, row: G.row, rows: G.rows, dir: G.dir, dist: G.dist, m: Math.floor(G.dist || 0), stars: G.starsGot, lives: G.lives,
    lap: G.lap, rt: G.rt, obs: G.obs ? G.obs.length : 0, away: G.orn ? G.orn.size : 0, awayIds: G.orn ? [...G.orn.keys()] : [], grounded: G.grounded, jumps: G.jumps, inv: G.inv, peak: G.peak, hurdles: G.hurdles,
    xa: G.xa, xb: G.xb, rowY: G.rowY, hits: G.hits, falling: G.falling, assist: G.assist, maxLives: G.maxLives, grid: (G.rowLog || []).join(''), cause: G.cause, ready: G.ready, pickT: G.pickT, ui: !!G.ui, speed: speedNow(), laneK: G.laneK, vy: G.vy,
  };
}
