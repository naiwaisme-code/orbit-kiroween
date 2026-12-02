// ORBIT Play · Arcade · Be the Cat: play the original felt cat along the front lip of the shelf boards and work through
// a to-do list of mischief (six tasks selected from the shelf). The real ornaments react: they fall to the stage, slide into the
// void, get carried, sat on and judged ('place' offsets). The felt girl patrols; being seen mid-crime costs time.
const ID = 'cat';
const STEP = 1 / 60, TIME = 90, HOP = 0.45, CAUGHT_COST = 5;
const LIP_Z = SH.D + 0.05, RUN_Z = SH.D + 0.16;
const { sph, star, box, C, NONE, METAL, FELT } = LUMEN.g;
const G = { on: false, M: new Map(), tasks: [], down: { l: 0, r: 0 }, min: { l: 0, r: 0 } };
const Q = LUMEN.qa.cat = {
  manual: false, seed: null, bot: false, speed: 1, noGirl: false, touch: false, last: null,
  state: () => snapshot(),
  act: () => act(),
  hop: (d) => hopRow(d),
  // teleport to the spot where task i (default: the first open one) wants the cat
  tp: (i) => { const t = i === undefined ? G.tasks.find((x) => !x.done) : G.tasks[i]; const g = t && targetOf(t); if (!g || !G.on) return false; G.hop = null; G.act = null; G.row = g.row; G.y = G.rowY[g.row]; G.x = clamp(g.x, G.xa, G.xb); G.cx = G.x; G.cy = G.y + 0.95; camGoal(1, true); LUMEN.cam.snap(); return true; },
  time: (s) => { if (G.on) G.time = s; },
  // Put a real target in the patrol's sightline; the user's paw must still start the crime.
  patrol: () => {
    const bottom = LUMEN.itemCells().filter(c => c.r === G.rows - 1 && !loc(c.it.data.id)?.gone);
    const cell = bottom.find(c => G.tasks.every(t => t.a !== c.it.data.id && t.b !== c.it.data.id)) || bottom[0];
    if (!cell || G.mode !== 'play') return false;
    G.hop = G.act = null; G.row = cell.r; G.y = cell.yf; G.x = cell.cx;
    G.gr.x = clamp(G.x + (G.x < 0 ? 1 : -1) * 1.35, G.xa, G.xb);
    G.gr.dir = Math.sign(G.x - G.gr.x) || 1; G.gr.cool = G.gr.freeze = 0;
    camGoal(1, true); LUMEN.cam.snap(); return cell.it.data.id;
  },
  pool: () => POOL.map(t => t.k),
  title: (done, displaced, caught) => titleFor(done, displaced, caught),
  settle: () => { for (let i = 0; i < 240 && G.act && G.on; i++) sim(STEP); },
  deck: seed => { if (!G.on) layout(); return chooseTasks(LUMEN.rng(seed)).map(t => ({ k: t.k, type: t.type, a: t.a })); },
  advance: seconds => { for (let i = 0; i < Math.round(seconds / STEP) && G.on && !G.finished; i++) sim(STEP); },
  end: () => { if (G.on && G.mode !== 'over') finish(false); },
};

const POOL = [
  // type: knock (falls to the stage), slide (slides off the edge into the void), shove (to the far end, stays), sit, nap (evicts the owner), sniff, carry (a to b)
  { k: 'trophy', text: 'Knock the trophy off.', type: 'knock', a: 'nova-gold', line: 'I earned that fall.' },
  { k: 'keymug', text: 'Hide the key in the mug.', type: 'carry', a: 'prop-key', b: 'prop-mug', line: 'Do not put things in me.' },
  { k: 'polaroid', text: 'Sit on the polaroid.', type: 'sit', a: 'mem-dorm', line: 'You are on my face.' },
  { k: 'nap', text: 'Nap in a cubby that is not yours.', type: 'nap', a: 'three-d', line: 'That was MY cubby.' },
  { k: 'boat', text: 'Push the paper boat into the void.', type: 'slide', a: 'prop-boat', line: 'Rough seas. The void is rough seas.' },
  { k: 'seedling', text: 'Sniff the seedling. Judge it.', type: 'sniff', a: 'prop-seedling', line: 'I am doing my best.' },
  { k: 'lonely', text: 'Make the mitten feel alone.', type: 'shove', a: 'prop-mitten', line: 'I am alone. Truly alone.' },
  { k: 'cake', text: 'Stare at the cake until it feels watched.', type: 'stare', a: 'gift-cake', line: 'I saw that.' },
  { k: 'arcade', text: 'Sit in the arcade machine.', type: 'arcade', a: 'arcade-machine', line: 'Rude.' },
  { k: 'twice', text: 'Knock over exactly one thing. Then another.', type: 'twice', a: 'mem-bike', b: 'mem-lake', line: 'I saw that.' },
  { k: 'medal', text: 'Knock the medal off. Silver is not gold.', type: 'knock', a: 'orbit-silver', line: 'Second place. Now on the floor. Still second.' },
  { k: 'box', text: 'Sit in a box. Any box.', type: 'box', a: 'moon-mail', line: 'I am packaging. Not furniture.' },
  { k: 'cert', text: 'Lie on the certificate so nobody can read it.', type: 'lie', a: 'bloom-selection', line: 'This certifies that a cat is lying on me.' },
  { k: 'weather', text: 'Sit on the weather station.', type: 'screen', a: 'lumi-weather', line: "Today's forecast: cat. Tomorrow: more cat." },
  { k: 'clapper', text: 'Sit on the clapperboard. Action.', type: 'clap', a: 'moon-echo', line: 'Cut! Who let the cat on set?' },
  { k: 'badge', text: 'Push the intern badge off the edge. Slowly.', type: 'edge', a: 'studio-intern', line: 'I was an intern. I am used to this.' },
  { k: 'cap', text: 'Graduate. Wear the cap.', type: 'wear', a: 'college', line: 'Congratulations. You have a degree in sitting.' },
  { k: 'gift', text: 'Ignore the gift. Play with the ribbon.', type: 'spin', a: 'gift-box', line: 'I am the gift. The ribbon is packaging. Please.' },
  { k: 'gacha', text: 'Shake the capsule machine.', type: 'rattle', a: 'gift-gacha', line: 'Out of capsules. Out of patience.' },
  { k: 'lick', text: 'Lick the mug. Do not explain.', type: 'lick', a: 'prop-mug', line: 'I have been licked. I am filing a report.' },
];
const HIT = ['Rude.', 'I saw that.', 'That was a push.', 'Floor. Great.', 'Witnesses?', 'I will remember this.', 'Cats. Honestly.', 'I was fine there.', 'Was that necessary?'];
const NOTHING = ['Mrrp.', 'Nothing here to ruin.', 'Pawing the air. Practice.'];
const VERDICTS = [
  'The girl has questions. The cat has none.', 'Nothing was broken. Everything was moved.',
  'The mug saw everything. The mug is not talking.', 'Somewhere, a mitten is crying.',
];
function titleFor(done, chaos, caught) {
  if (done === 6) return caught ? 'List complete. Shelf incomplete.' : 'Six chores. No witnesses. Perfectly normal cat.';
  if (caught >= 3) return 'BAD CAT. Allegedly. Repeatedly.';
  if (done >= 4) return chaos ? 'I knocked ' + chaos + (chaos === 1 ? ' thing' : ' things') + ' off a shelf and felt nothing.' : 'I did ' + done + ' chores. The shelf looks fine. Suspiciously.';
  if (done >= 2) return 'I did ' + done + ' chores and then I had a nap.';
  return 'I was going to cause chaos. Then I saw a sunbeam.';
}

// ───────────── layout (the board lips, like Shelf Run) ─────────────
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
  G.rows = rows; G.rowY = rowY; G.xa = xa + 0.45; G.xb = xb - 0.45;
  G.machine = S.cells.find(c => c.kind === 'spare') || null;
  G.laneK = (G.xb - G.xa) < 6 ? 0.72 : 1;
  return true;
}

// ───────────── ornament motion: each moved ornament has a world position and a queue of tweens ─────────────
const rd = () => LUMEN.reduced();
const ease = { out: (k) => LUMEN.ease.out(k), in: (k) => k * k, io: (k) => LUMEN.ease.inOut(k) };
function mOf(id) {
  let m = G.M.get(id);
  if (!m) {
    const it = LUMEN.itemById(id); if (!it) return null;
    const b = LUMEN.cellBase(it.cell);
    m = { id, anchor: id, anchorBase: b.slice(), at: b.slice(), roll: 0, yaw: 0, pitch: 0, squash: 1, row: it.cell.r, gone: false, carried: false, q: [] };
    G.M.set(id, m);
  }
  return m;
}
// where an ornament is now: { x, y, z, row, gone } (home cubby unless it has been moved)
function loc(id) {
  if (id === 'arcade-machine') {
    const c = G.machine;
    return c ? { x: c.cx, y: c.yf, z: 0.42, row: c.r, gone: false } : null;
  }
  const m = G.M.get(id);
  if (m) return { x: m.at[0], y: m.at[1], z: m.at[2], row: m.row, gone: m.gone || !!m.worn };
  const it = LUMEN.itemById(id); if (!it || !it.cell) return null;
  return { x: it.cell.cx, y: it.cell.yf, z: 0.4, row: it.cell.r, gone: false };
}
function push(m, step) { step.dur = Math.max(0.05, step.dur * (rd() ? 0.4 : 1)); m.q.push(step); }
function stepM(m, dt) {
  if (m.worn) {
    m.at = [G.x + G.dir * 0.15, G.y + G.lift + G.ch.h * G.ch.s * 0.95, RUN_Z];
    m.row = G.row; return;
  }
  if (m.carried) {
    const hs = G.ch.h * G.ch.s;
    m.at = [G.x + G.dir * 0.28, G.y + G.lift + hs * 0.72, RUN_Z + 0.04]; m.roll = Math.sin(G.tt * 9) * 0.12; m.row = G.row;
    return;
  }
  const s = m.q[0]; if (!s) return;
  if (s.k === undefined) { s.k = 0; s.from = [m.at.slice(), m.roll, m.yaw, m.pitch, m.squash]; if (s.on) s.on(); }
  s.k = Math.min(1, s.k + dt / s.dur);
  const e = (ease[s.ease] || ease.out)(s.k), f = s.from[0];
  for (let i = 0; i < 3; i++) m.at[i] = s.to[i] !== undefined ? f[i] + (s.to[i] - f[i]) * e : f[i];
  if (s.arc) m.at[1] += Math.sin(s.k * Math.PI) * s.arc;
  if (s.roll !== undefined) m.roll = s.from[1] + (s.roll - s.from[1]) * e;
  if (s.yaw !== undefined) m.yaw = s.from[2] + (s.yaw - s.from[2]) * e;
  if (s.pitch !== undefined) m.pitch = s.from[3] + (s.pitch - s.from[3]) * e;
  if (s.squash !== undefined) m.squash = s.from[4] + (s.squash - s.from[4]) * e;
  if (s.k >= 1) { if (s.end) s.end(); m.q.shift(); }
}
function fallTo(m, x, z, d) {
  const S = LUMEN.S(), fy = S.bottom, h = Math.max(0.5, m.at[1] - fy), t = Math.sqrt((2 * h) / 18);
  const r = () => Math.random();
  push(m, { to: [m.at[0] + d * 0.1, m.at[1] + 0.12, m.at[2] + 0.5], roll: d * 0.5, dur: 0.22, ease: 'out' });
  push(m, { to: [x, fy, z], roll: d * (2.4 + r()), yaw: (r() - 0.5) * 1.2, dur: t, ease: 'in', end: () => LUMEN.sfx('splat') });
  push(m, { to: [x + d * 0.22, fy, z + 0.06], roll: d * 0.12, dur: 0.2, ease: 'out', arc: 0.22 });
  m.gone = true; m.row = -1;
}
function knockM(m) {
  const d = m.at[0] < (G.xa + G.xb) / 2 ? 1 : -1;
  fallTo(m, m.at[0] + d * (0.5 + Math.random() * 0.5), 1.45 + Math.random() * 0.5, d);
}
function slideM(m, hang = false) {
  const S = LUMEN.S(), d = m.at[0] < (G.xa + G.xb) / 2 ? -1 : 1, edge = d < 0 ? S.left - 1.1 : S.right + 1.1;
  push(m, { to: [edge, m.at[1], m.at[2] + 0.5], roll: d * 0.4, dur: Math.abs(edge - m.at[0]) / 6 + 0.25, ease: 'in' });
  if (hang) push(m, { to: [], roll: d * 0.8, dur: 0.85, ease: 'io' });
  const fy = S.bottom, t = Math.sqrt((2 * Math.max(0.5, m.at[1] - fy)) / 18);
  push(m, { to: [edge + d * 0.3, fy, 1.5], roll: d * 3.4, dur: t, ease: 'in', end: () => LUMEN.sfx('splat') });
  push(m, { to: [edge + d * 0.45, fy, 1.55], roll: d * 0.15, dur: 0.2, ease: 'out', arc: 0.2 });
  m.gone = true; m.row = -1;
}
function shoveM(m) {
  const far = m.at[0] < (G.xa + G.xb) / 2 ? G.xb : G.xa;
  push(m, { to: [far, G.rowY[m.row] || m.at[1], m.at[2] + 0.45], roll: 0.3, dur: Math.abs(far - m.at[0]) / 5 + 0.3, ease: 'out' });
  push(m, { roll: 0, dur: 0.25, ease: 'out', to: [] });
}
function wobbleM(m, big) {
  const a = big || 0.4;
  push(m, { to: [], roll: a, dur: 0.1, ease: 'out' }); push(m, { to: [], roll: -a * 0.7, dur: 0.12, ease: 'io' }); push(m, { to: [], roll: 0, dur: 0.18, ease: 'out' });
}
const sayIt = (id, line) => { const it = LUMEN.itemById(id); if (it) LUMEN.say(it, line, { who: it.data.title, tone: 'sass', ms: 2400 }); };
const sayCat = (line, ms) => LUMEN.say(() => [G.x, G.y + G.lift + G.ch.h * G.ch.s + 0.25, RUN_Z], line, { ms: ms || 1500 });

// ───────────── start / stop ─────────────
function chooseTasks(rnd) {
  const have = POOL.filter(t => loc(t.a) && (!t.b || loc(t.b)));
  const used = new Set(), out = [];
  const shuffled = LUMEN.shuffle(have, rnd);
  const pocket = shuffled.filter(t => t.a.startsWith('prop-'));
  const featured = [];
  for (const t of pocket) {
    if (featured.every(other => ![other.a, other.b].includes(t.a) && (!t.b || ![other.a, other.b].includes(t.b)))) featured.push(t);
    if (featured.length === 2) break;
  }
  for (const t of [...featured, ...shuffled]) {
    if (out.length === 6) break;
    const ids = [t.a, t.b].filter(Boolean);
    if (ids.some(id => used.has(id))) continue;
    for (const id of ids) used.add(id);
    out.push({ ...t, done: false, first: false });
  }
  for (const c of LUMEN.shuffle(LUMEN.itemCells(), rnd)) {
    if (out.length === 6) break;
    const id = c.it.data.id;
    if (used.has(id)) continue;
    used.add(id);
    out.push({ k: 'x' + id, text: 'Knock ' + c.it.data.title + ' off.', type: 'knock', a: id, line: LUMEN.pick(HIT, rnd), done: false });
  }
  return LUMEN.shuffle(out, rnd);
}

LUMEN.arcade.register({
  id: ID, name: 'Be the Cat', line: 'You are the cat. The to-do list is mischief. The ornaments have notes.', icon: '🐈', color: '#FF9A76', unit: 'pts', better: 'high', daily: true,
  start(api) {
    if (!layout()) throw new Error('no shelf');
    G.M.clear(); Q.last = null;
    const rnd = api.daily ? LUMEN.rng(api.daily.seed) : Q.seed === null ? Math.random : LUMEN.rng(Q.seed);
    const ch = LUMEN.char.make('cat'); ch.s = 0.72;
    const girl = LUMEN.char.make('girl'); girl.s = 0.4;
    Object.assign(G, {
      on: true, api, rnd, ch, girl, mode: 'ready', ready: 3, tt: 0, acc: 0, time: TIME, used: 0,
      row: 0, x: G.xa + 1, y: G.rowY[0], lift: 0, liftT: 0, dir: 1, moving: false, hop: null, act: null, bufHop: 0, carry: null,
      caught: 0, lastPenalty: null, hudKey: '', nap: null, over: 0, stickers: new Set(), sayAt: 0, hintAt: 0,
      cx: G.xa + 1, cy: G.rowY[0] + 0.95, cd: 8, down: { l: 0, r: 0 }, min: { l: 0, r: 0 }, bot: {},
      tasks: chooseTasks(rnd), finished: false, intro: null, sawTouch: false, capsule: null,
    });
    G.row = Math.min(1, G.rows - 1); G.y = G.rowY[G.row];     // start on row 2 so the first targets are close
    G.gr = { x: G.xb - 1, dir: -1, y: LUMEN.floorY(), freeze: 0, cool: 1 };
    LUMEN.companions(false);
    LUMEN.exposure(1);
    camGoal(0.016, true); LUMEN.cam.snap();
    buildUI();
    hud();
    const el = LUMEN.el;
    G.intro = el('div', { class: 'lumen-cat-intro', role: 'status' },
      el('strong', { text: '🐾 You are the cat. Here is your list.' }),
      el('span', { text: touchy() ? '◀ ▶ walk · ▲ ▼ change rows · 🐾 paw' : '← → or A/D walk · ↑ ↓ change rows · Space to paw' }));
    LUMEN.layer().append(G.intro);
  },
  stop() {
    G.on = false;
    clearTimeout(G.noteTimer);
    G.M.clear(); G.tasks = []; G.carry = null; G.act = G.hop = null;
    G.intro?.remove(); G.intro = null; LUMEN.companions(true);
    if (G.ui) { G.ui.remove(); G.ui = G.list = G.tab = null; }
    if (G.pad) { G.pad.remove(); G.pad = null; }
    Q.manual = false; Q.seed = null; Q.bot = false; Q.speed = 1; Q.noGirl = false; Q.touch = false;
  },
});

const touchy = () => Q.touch || LUMEN.coarse() || LUMEN.phone() || window.innerWidth < 700 || !!G.sawTouch;
const phoneNote = window.matchMedia('(max-width: 699px), (max-width: 859px) and (max-height: 519px) and (pointer: coarse)');
phoneNote.addEventListener('change', () => { if (G.on && G.ui) sizeNote(); });

function openNote(open, duration = 0) {
  clearTimeout(G.noteTimer);
  G.ui.classList.toggle('folded', !open);
  G.list.hidden = !open;
  G.tab.setAttribute('aria-expanded', String(open));
  if (duration) G.noteTimer = setTimeout(() => openNote(false), duration);
}
function sizeNote() {
  G.ui.classList.toggle('phone-note', phoneNote.matches);
  G.tab.hidden = !phoneNote.matches;
  openNote(true, phoneNote.matches ? 4000 : 0);
}

LUMEN.style(`
.lumen-cat-intro { position:absolute; bottom:18%; left:50%; transform:translateX(-50%); width:max-content; max-width:min(660px,calc(100% - 24px)); box-sizing:border-box; padding:14px 20px; border:2px solid white; border-radius:22px; background:#fff8edf5; color:var(--ink); text-align:center; pointer-events:none !important; box-shadow:0 6px 22px #483b5e30; }
.lumen-cat-intro strong { display:block; font:800 clamp(25px,3.2vw,44px)/1.12 var(--font-display); }
.lumen-cat-intro span { display:block; margin-top:6px; font-size:14px; font-weight:750; }
.lumen-catlist { position: absolute; left: calc(12px + var(--safe-l)); top: calc(76px + var(--safe-t)); box-sizing:border-box; width:min(260px,40%); padding:14px 14px 12px; background:linear-gradient(155deg,#fff9cb,#ffedaf); box-shadow:1px 5px 15px #573e5936; border-radius:3px 4px 15px 3px; transform:rotate(-2deg); transform-origin:top center; pointer-events:none !important; font-family:var(--font-display); }
.lumen-catlist::before { content:''; position:absolute; top:-7px; left:36%; width:30%; height:15px; background:#ecaebece; transform:rotate(4deg); }
.lumen-catlist li.done span { text-decoration:line-through wavy #76565f; text-decoration-thickness:1.6px; }
.lumen-catpad[hidden] { display:none; }
.lumen-catlist h4 { margin: 0 0 6px; font-family: var(--font-display); font-size: 12px; letter-spacing: .12em; font-weight: 900; color: #8c462f; }
.lumen-catlist ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.lumen-catlist li { display: flex; gap: 7px; align-items: flex-start; font-size: 13px; font-weight: 700; line-height: 1.2; color: var(--ink); }
.lumen-catlist li i { flex: none; width: 17px; height: 17px; border-radius: 6px; border: 2px solid #b9b6cc; background: #fff; font-style: normal; font-size: 12px; line-height: 13px; text-align: center; margin-top: 1px; }
.lumen-catlist li s { flex: none; margin-left: auto; font-size: 11px; font-weight: 900; color:#57418a; text-decoration: none; white-space: nowrap; }
.lumen-catlist li.done { color:#6e6359; }
.lumen-catlist li.done i { background: #5ccf8b; border-color: #5ccf8b; color: #fff; }
.lumen-catlist li.done s { visibility: hidden; }
.lumen-catlist .cat-note-tab[hidden], .lumen-catlist ul[hidden], .lumen-catlist.phone-note h4 { display:none; }
.lumen-catlist .cat-note-tab { display:block; pointer-events:auto; touch-action:manipulation; border:0; background:transparent; color:#8c462f; padding:0 2px; font:900 12px/1.2 var(--font-display); letter-spacing:.12em; text-align:left; cursor:pointer; }
.lumen-catlist.phone-note .cat-note-tab { width:100%; min-height:26px; }
.lumen-catpad { position: absolute; left: 0; right: 0; bottom: calc(16px + var(--safe-b)); padding: 0 14px; display: flex; justify-content: space-between; align-items: flex-end; pointer-events: none !important; }
.lumen-catpad > div { display: flex; gap: 10px; align-items: flex-end; }
.lumen-catpad button { pointer-events: auto; touch-action: none; width: 62px; height: 62px; border-radius: 22px; border: 3px solid #fff; background: rgba(255,255,255,.88); box-shadow: 0 8px 20px rgba(106,76,255,.22); font-size: 26px; font-weight: 900; color: var(--ink); user-select: none; -webkit-user-select: none; }
.lumen-catpad button:active, .lumen-catpad button.on { background: #ffe6d9; transform: scale(.94); }
.lumen-catpad button.paw { width: 92px; height: 92px; border-radius: 34px; font-size: 44px; background: #ffb48f; }
.lumen-catpad .ud { display: flex; flex-direction: column; gap: 8px; }
.lumen-catpad .ud button { height: 48px; border-radius: 16px; width: 62px; }
@media (max-width: 600px) {
  .lumen-catlist { top:calc(90px + var(--safe-t)); left:10px; width:min(216px,57%); padding:10px 10px 8px; }
  .lumen-catlist li { font-size: 11.5px; gap: 5px; }
  .lumen-catlist ul { gap: 3px; }
  .lumen-catpad button { width: 56px; height: 56px; }
  .lumen-catpad button.paw { width: 84px; height: 84px; }
}
.lumen-catlist.phone-note.folded { width:106px; padding:0 6px; }
.lumen-catlist.phone-note.folded .cat-note-tab { min-height:44px; text-align:center; }
`);

function buildUI() {
  const el = LUMEN.el;
  G.list = el('ul', { id: 'cat-chore-list' }, G.tasks.map((t) => { t.el = el('li', null, el('i', { text: '' }), el('span', { text: t.text }), el('s', { text: '' })); return t.el; }));
  G.tab = el('button', { type: 'button', class: 'cat-note-tab', 'aria-controls': 'cat-chore-list', on: { click: () => openNote(G.list.hidden) } });
  G.ui = el('div', { class: 'lumen-catlist', 'aria-label': 'To do' }, el('h4', { text: 'TO DO' }), G.tab, G.list);
  const b = (k, label, cls) => el('button', { type: 'button', class: cls || '', 'data-pad': k, 'aria-label': label, text: { l: '◀', r: '▶', u: '▲', d: '▼', a: '🐾' }[k] });
  const L = el('div', null, b('l', 'Walk left'), b('r', 'Walk right'));
  const R = el('div', null, el('div', { class: 'ud' }, b('u', 'Up a row'), b('d', 'Down a row')), b('a', 'Paw', 'paw'));
  G.pad = el('div', { class: 'lumen-catpad' }, L, R);
  G.pad.hidden = !touchy();
  for (const btn of G.pad.querySelectorAll('button')) {
    const k = btn.dataset.pad;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
      btn.classList.add('on');
      if (k === 'l' || k === 'r') setHold(k, true); else if (k === 'u') hopRow(-1); else if (k === 'd') hopRow(1); else act();
    });
    const up = (e) => { btn.classList.remove('on'); if (k === 'l' || k === 'r') setHold(k, false); e.preventDefault(); };
    btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  LUMEN.layer().append(G.ui, G.pad);
  sizeNote();
  G.hintAt = 0; paintList();
}
function paintList() {
  for (const t of G.tasks) {
    t.el.classList.toggle('done', t.done);
    const mark = t.done ? '✓' : '';
    if (t.el.firstChild.textContent !== mark) t.el.firstChild.textContent = mark;
    if (t.done) continue;
    const g = targetOf(t); let h = '';
    if (g) {
      const dr = g.row - G.row, dx = g.x - G.x;
      h = dr === 0 && Math.abs(dx) < 0.85 ? 'HERE' : (dr < 0 ? '↑' + -dr : dr > 0 ? '↓' + dr : '') + (dr === 0 ? (dx > 0 ? '→' : '←') : '');
    }
    if (t.type === 'twice' && t.first) h = '1/2 ' + h;
    const s = t.el.lastChild; if (s.textContent !== h) s.textContent = h;
  }
}

// ───────────── input ─────────────
function setHold(k, on) { G.down[k] = on ? 1 : 0; if (on) G.min[k] = 0.25; }      // a quick tap still takes a small step
const KEYS = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r' };
LUMEN.on('key', (type, key, e) => {
  if (!G.on) return;
  const k = KEYS[key];
  if (k) { setHold(k, type === 'down'); return; }
  if (type !== 'down' || (e && e.repeat)) return;
  if (key === 'ArrowUp' || key === 'w' || key === 'W') hopRow(-1);
  else if (key === 'ArrowDown' || key === 's' || key === 'S') hopRow(1);
  else if (key === ' ' || key === 'Enter' || key === 'e' || key === 'E') act();
}, ID);
LUMEN.on('pointer', (type, x, y, e) => { if (type === 'down' && e && e.pointerType === 'touch' && !G.sawTouch) { G.sawTouch = true; if (G.pad) G.pad.hidden = false; } }, ID);
LUMEN.on('place', (it) => {
  const m = G.on && G.M.size ? G.M.get(it.data.id) : null;
  if (!m) return null;
  const b = LUMEN.cellBase(it.cell);
  return [m.at[0] - b[0], m.at[1] - b[1], m.at[2] - b[2], m.roll, m.yaw];
}, ID);
LUMEN.on('built', () => {
  if (!G.on) return;
  layout(); G.x = clamp(G.x, G.xa, G.xb); G.row = Math.min(G.row, G.rows - 1);
  G.y = G.rowY[G.row]; G.hop = null; G.bufHop = 0;
  G.gr.x = clamp(G.gr.x, G.xa, G.xb); G.gr.y = LUMEN.floorY();
  for (const m of G.M.values()) {
    const cell = LUMEN.itemById(m.anchor)?.cell;
    if (!cell || m.carried || m.worn) continue;
    const base = LUMEN.cellBase(cell);
    if (m.gone) {
      m.at = [clamp(m.at[0], G.xa - 0.5, G.xb + 0.5), G.gr.y, 1.5]; m.q.length = 0;
    } else {
      const delta = base.map((v, i) => v - m.anchorBase[i]);
      const shift = p => { for (let i = 0; i < 3; i++) if (p[i] !== undefined) p[i] += delta[i]; };
      shift(m.at); m.row = cell.r;
      for (const step of m.q) { shift(step.to); if (step.from) shift(step.from[0]); }
    }
    m.anchorBase = base;
  }
  if (G.nap) G.nap.y = G.y;
  if (G.pad) G.pad.hidden = !touchy();
  paintList();
}, ID);

function hopRow(d) {
  if (!G.on || G.mode !== 'play') return;
  if (G.hop || G.act) { G.bufHop = d; return; }
  const nr = G.row + d;
  if (nr < 0 || nr >= G.rows) { LUMEN.sfx('tick'); return; }
  G.hop = { k: 0, y0: G.y, y1: G.rowY[nr], nr };
  LUMEN.sfx('jump');
}

// ───────────── the paw ─────────────
const near = (id) => { const l = loc(id); return !!l && !l.gone && l.row === G.row && Math.abs(l.x - G.x) < 0.85; };
function targetOf(t) {
  const id = (t.type === 'carry' && G.carry === t.a) || (t.type === 'twice' && t.first) ? t.b : t.a;
  const l = loc(id);
  return l && !l.gone ? { ...l, id } : null;
}
const DUR = { knock: 0.45, slide: 0.5, shove: 0.5, sit: 1.8, nap: 2.6, sniff: 1.2, pick: 0.4, drop: 0.5, swat: 0.35, dropHere: 0.3, stare: 1.15, arcade: 1.1, box: 1.15, lie: 1.4, screen: 1, clap: 0.85, edge: 0.75, wear: 0.8, spin: 0.8, rattle: 0.8, lick: 0.9 };
function act() {
  if (!G.on || G.mode !== 'play' || G.act || G.hop) return;
  let a = null;
  for (const t of G.tasks) {
    if (t.done) continue;
    if (t.type === 'carry') {
      if (G.carry === t.a) { if (near(t.b)) { a = { task: t, kind: 'drop', id: t.b }; break; } }
      else if (!G.carry && near(t.a)) { a = { task: t, kind: 'pick', id: t.a }; break; }
    } else {
      const target = targetOf(t);
      if (target && near(target.id)) { a = { task: t, kind: t.type === 'twice' ? 'knock' : t.type, id: target.id }; break; }
    }
  }
  if (!a && G.carry) a = { kind: 'dropHere', id: G.carry };
  if (!a) {   // not on the list: a swat at whatever is right here
    let best = null, bd = 0.85;
    for (const c of LUMEN.itemCells()) { const l = loc(c.it.data.id); if (l && !l.gone && l.row === G.row && Math.abs(l.x - G.x) < bd) { bd = Math.abs(l.x - G.x); best = c.it.data.id; } }
    if (best) a = { kind: 'swat', id: best };
  }
  if (!a) { if (LUMEN.now() > G.sayAt) { G.sayAt = LUMEN.now() + 1.6; sayCat(LUMEN.pick(NOTHING)); } LUMEN.sfx('tick'); G.act = { kind: 'air', t: 0, dur: 0.25, crime: false }; return; }
  const m = mOf(a.id), l = loc(a.id);
  if (m) m.n = (m.n || 0) + 1;
  a.caughtBefore = G.caught; a.t = 0; a.dur = DUR[a.kind] * (rd() ? 0.6 : 1); a.crime = a.kind !== 'dropHere'; a.m = m;
  G.act = a;
  if (['nap','sit','lie','box','screen','clap','arcade'].includes(a.kind)) {
    G.x = clamp(l.x, G.xa, G.xb); a.seatZ = l.z + 0.12;
  }
  switch (a.kind) {
    case 'knock': knockM(m); LUMEN.sfx('bonk'); break;
    case 'slide': slideM(m); LUMEN.sfx('bonk'); break;
    case 'shove': shoveM(m); LUMEN.sfx('bonk'); break;
    case 'swat': push(m, { to: [l.x + G.dir * 0.16, l.y, l.z + 0.16], roll: G.dir * 0.54, dur: 0.28, ease: 'out' }); LUMEN.sfx('bonk'); break;
    case 'stare': wobbleM(m, 0.32); break;
    case 'arcade': G.x = l.x; G.liftT = 0.48; break;
    case 'sit': case 'lie':
      push(m, { to: [l.x, l.y, l.z + 0.20], pitch: -1.18, dur: 0.32, ease: 'out' });
      G.liftT = 0.28; LUMEN.sfx('squeak'); break;
    case 'box':
      push(m, { to: [l.x, l.y, l.z + 0.14], squash: 0.74, dur: 0.25, ease: 'out' });
      G.liftT = 0.78; LUMEN.sfx('squeak'); break;
    case 'screen': G.liftT = 1.02; wobbleM(m, 0.12); break;
    case 'clap':
      push(m, { to: [l.x, l.y, l.z + 0.16], arc: 0.36, dur: 0.42, ease: 'out' });
      G.liftT = 0.83; LUMEN.sfx('bonk'); break;
    case 'edge': slideM(m, true); break;
    case 'wear': m.worn = true; m.q.length = 0; LUMEN.sfx('squeak'); break;
    case 'spin':
      push(m, { to: [], yaw: m.yaw + Math.PI * 2, dur: 0.7, ease: 'io', end: () => { m.yaw %= Math.PI * 2; } }); break;
    case 'rattle':
      wobbleM(m, 0.42);
      G.capsule = { x: l.x, y: l.y + 0.55, z: 1.35, vy: 2, vx: l.x > 0 ? -1.6 : 1.6, angle: 0 };
      LUMEN.sfx('boing'); break;
    case 'lick':
      wobbleM(m, 0.36); push(m, { to: [l.x, l.y, l.z + 0.12], roll: 0.22, dur: 0.25, ease: 'out' });
      G.ch.reach = 1; break;
    case 'sniff': push(m, { to: [], arc: 0.22, roll: 0.25, dur: 0.35, ease: 'out' }); wobbleM(m, 0.2); G.ch.reach = 1; break;
    case 'nap': knockM(m); G.nap = { x: l.x, y: G.rowY[l.row] }; LUMEN.sfx('squeak'); break;
    case 'pick': m.carried = true; m.q.length = 0; G.carry = a.id; LUMEN.sfx('squeak'); break;
    case 'drop': {
      const b = loc(a.id), im = mOf(G.carry); im.carried = false; im.row = b.row; im.anchor = a.id; im.anchorBase = LUMEN.cellBase(LUMEN.itemById(a.id).cell);
      push(im, { to: [b.x, b.y + 0.3, b.z - 0.05], roll: 0, dur: 0.35, ease: 'out', arc: 0.6 }); G.carry = null; wobbleM(mOf(a.id), 0.2); LUMEN.sfx('place'); break;
    }
    case 'dropHere': {
      const im = mOf(G.carry); im.carried = false; im.row = G.row;
      push(im, { to: [G.x + G.dir * 0.4, G.rowY[G.row], LIP_Z - 0.1], roll: 0, dur: 0.3, ease: 'in', arc: 0.2 }); G.carry = null; LUMEN.sfx('place'); break;
    }
  }
}
function finishAct() {
  const a = G.act; G.act = null; G.liftT = 0; G.ch.reach = 0;
  if (!a?.task) { if (a?.kind === 'swat' && G.caught === a.caughtBefore) sayIt(a.id, LUMEN.pick(HIT)); return; }
  const t = a.task;
  if (a.kind === 'pick') { sayIt(a.id, 'Put me down. Oh no. Not down. Up.'); return; }
  if (a.kind === 'nap') G.nap = null;
  if (t.type === 'twice' && !t.first) { t.first = true; paintList(); sayIt(a.id, 'Rude.'); return; }
  t.done = true;
  paintList(); hud(true);
  if (phoneNote.matches) openNote(true, 2000);
  LUMEN.sfx('coin');
  if (a.kind === 'box') { sayCat('If it fits.', 1800); push(a.m, { to: [], squash: 0.88, dur: 0.25, ease: 'out' }); }
  if (a.kind === 'arcade') LUMEN.say([G.x, G.y + 1.0, 0.65], t.line, { ms: 1800, tone: 'sass' });
  else sayIt(a.id, t.line || LUMEN.pick(HIT));
  if (G.tasks.every((x) => x.done)) { G.mode = 'over'; G.over = 1.0; }
}

// The girl stays on the stage. Only a paw action on the lowest board can enter her sightline.
function girlStep(dt) {
  if (Q.noGirl) return;
  const g = G.gr;
  g.cool = Math.max(0, g.cool - dt);
  if (g.freeze > 0) { g.freeze -= dt; G.girl.walk = 0; return; }
  g.x += g.dir * 1.25 * G.laneK * dt;
  if (g.x > G.xb) { g.x = G.xb; g.dir = -1; }
  else if (g.x < G.xa) { g.x = G.xa; g.dir = 1; }
  G.girl.ph += dt * 3.4; G.girl.walk = 1;
  const dx = G.x - g.x;
  if (G.mode !== 'play' || !G.act?.crime || G.hop || G.row !== G.rows - 1 || g.cool > 0 || Math.abs(dx) >= 2.8 || (Math.abs(dx) > 0.75 && Math.sign(dx) !== g.dir)) return;
  g.cool = 5; g.freeze = 1.65; g.dir = dx >= 0 ? 1 : -1;
  G.caught++; G.lastPenalty = Math.min(G.time, CAUGHT_COST); G.time = Math.max(0, G.time - CAUGHT_COST);
  LUMEN.sfx('bonk');
  LUMEN.say(() => [g.x, g.y + G.girl.h * G.girl.s, RUN_Z + 0.5], 'BAD CAT.', { ms: 2400, tone: 'sass' });
  LUMEN.say(() => [G.x, G.y + G.ch.h * G.ch.s + 0.65, RUN_Z], 'Allegedly.', { ms: 2400 });
  hud(true);
}

// ───────────── the fixed-step simulation ─────────────
function botStep() {
  const b = G.bot; b.l = b.r = 0;
  if (!Q.bot || G.act || G.hop || G.mode !== 'play') return;
  const t = G.tasks.find((x) => !x.done); if (!t) return;
  const g = targetOf(t); if (!g) return;
  if (G.row !== g.row) { hopRow(Math.sign(g.row - G.row)); return; }
  const dx = g.x - G.x;
  if (Math.abs(dx) > 0.3) { if (dx > 0) b.r = 1; else b.l = 1; } else act();
}
function sim(dt) {
  G.tt += dt;
  for (const m of G.M.values()) stepM(m, dt);
  if (G.capsule) {
    const c = G.capsule, floor = LUMEN.floorY() + 0.09;
    c.vy -= 15 * dt; c.y += c.vy * dt;
    if (c.y <= floor) { c.y = floor; c.vy = 0; c.vx *= Math.exp(-1.1 * dt); }
    c.x = clamp(c.x + c.vx * dt, G.xa, G.xb); c.angle += c.vx * dt * 8;
  }
  girlStep(dt);
  for (const k of ['l', 'r']) if (G.min[k] > 0) G.min[k] -= dt;
  if (G.mode === 'ready') { G.ready -= dt; if (G.ready <= 0) { G.mode = 'play'; G.intro?.remove(); G.intro = null; } G.ch.walk = 0; return; }
  if (G.mode === 'over') { G.ch.walk = 0; G.over -= dt; if (G.over <= 0 && !G.finished) finish(true); return; }
  G.time -= dt; G.used += dt;
  if (G.time <= 0) { G.time = 0; finish(false); return; }
  botStep();
  // walk
  let vx = 0;
  if (G.down.l || G.min.l > 0 || G.bot.l) vx -= 1;
  if (G.down.r || G.min.r > 0 || G.bot.r) vx += 1;
  if (G.act) { vx = 0; G.act.t += dt; if (G.act.t >= G.act.dur) finishAct(); }
  G.moving = vx !== 0;
  if (vx) { G.dir = vx; G.x = clamp(G.x + vx * 3.3 * G.laneK * Q.speed * dt, G.xa, G.xb); G.ch.ph += dt * 3.3 * 2.6; }
  // hop between rows
  if (G.hop) {
    const h = G.hop; h.k = Math.min(1, h.k + dt / HOP);
    G.y = h.y0 + (h.y1 - h.y0) * LUMEN.ease.inOut(h.k) + Math.sin(h.k * Math.PI) * 0.7;
    if (h.k >= 1) { G.row = h.nr; G.y = h.y1; G.hop = null; if (G.bufHop) { const d = G.bufHop; G.bufHop = 0; hopRow(d); } }
  }
  G.lift += (G.liftT - G.lift) * Math.min(1, dt * 14);
  hud();
  if (G.tt >= G.hintAt) { G.hintAt = G.tt + 0.25; paintList(); }
}
function displacedCount() {
  let n = 0;
  for (const m of G.M.values()) {
    const cell = LUMEN.itemById(m.id)?.cell;
    if (!cell) continue;
    const base = LUMEN.cellBase(cell);
    if (Math.hypot(...m.at.map((v, i) => v - base[i]), m.roll, m.yaw, m.pitch, 1 - m.squash) > 0.05) n++;
  }
  return n;
}
function finish(allDone) {
  if (G.finished) return;
  G.finished = true; G.mode = 'over';
  const n = G.tasks.length, done = G.tasks.filter(t => t.done).length, chaos = displacedCount();
  const award = (id, name, emoji, color) => {
    LUMEN.stickers.award(id, { name, emoji, color, from: 'Be the Cat' }); G.stickers.add(id);
  };
  award('cat-first', 'Certified Menace', '🐈', '#FF9A76');
  if (allDone) award('cat-all', 'Perfectly Normal Cat', '😼', '#8F7BFF');
  if (!G.caught) award('cat-ninja', 'Ninja Loaf', '🐾', '#8FB4FF');
  Q.last = {
    score: done * 100 + chaos * 20, unit: 'pts', won: allDone || done >= 3, title: titleFor(done, chaos, G.caught), verdict: LUMEN.pick(VERDICTS, G.rnd), delay: 0,
    stats: [['tasks', done + '/' + n], ['chaos', chaos], ['caught', G.caught]], stickers: [...G.stickers],
    grid: G.tasks.map(t => t.done ? '✅' : '❌').join(''),
  };
  Q.last.post = Q.last.title + ' · ' + Q.last.score + ' pts' + '\n' + Q.last.grid;
  G.api.end(Q.last);
}

// ───────────── camera, HUD ─────────────
function camGoal(dt, snap) {
  const asp = R.cssW / Math.max(R.cssH, 1), tf = Math.tan(CAM.fov / 2);
  const lane = G.xb - G.xa, vw = lane < 6 ? Math.max(3.6, lane * 0.75) : Math.min(7.6, lane + 1.6);
  const half = vw / 2, lo = G.xa - 0.4 + half, hi = G.xb + 0.4 - half;
  const want = lo >= hi ? (G.xa + G.xb) / 2 : clamp(G.x, lo, hi);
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
function hud(force) {
  if (!G.on) return;
  const done = G.tasks.filter(t => t.done).length, chaos = displacedCount(), key = Math.ceil(G.time) + '|' + done + '|' + chaos + '|' + G.caught;
  if (key === G.hudKey && !force) return;
  G.hudKey = key;
  const tabText = 'TO DO ' + done + '/' + G.tasks.length;
  if (G.tab.textContent !== tabText) G.tab.textContent = tabText;
  G.api.hud({ Time: Math.ceil(G.time) + 's', Done: done + '/' + G.tasks.length, Chaos: chaos });
}

// Reuse the real forms with a local transform for changes that the place hook cannot express.
const formMatrix = M4.create(), localMatrix = M4.create();
LUMEN.on('drawItem', (it, time) => {
  const m = G.M.get(it.data.id);
  if (!m) return false;
  const action = G.act?.id === m.id ? G.act : null;
  if (m.worn) {
    M4.trs(formMatrix, it.cell.cx, it.cell.yf, 0.4, 0, it.slotYaw, 0, it.big, it.big, it.big);
    flatBook(formMatrix, 0, 0, 0, 0.45, 0.07, 0.31, it.c.deep, 0.1);
    flatBook(formMatrix, 0.02, 0.14, 0.01, 0.39, 0.06, 0.27, it.c.soft, -0.22);
    EP = it.M;
    const { cyl, box, sph, PAL } = LUMEN.g;
    cyl(0, 0.065, 0, 0.19, 0.065, 0.02, 0.92, PAL.ink);
    box(0, 0.14, 0, 0.29, 0.014, 0.29, 0.008, PAL.ink, NONE, NONE, 0, Math.PI / 4, 0);
    sph(0, 0.165, 0, 0.035, 0.018, 0.035, PAL.gold, NONE, METAL);
    box(0.16, 0.16, 0.16, 0.23, 0.008, 0.008, 0.006, PAL.gold, NONE, METAL, 0, -Math.PI / 4, 0);
    cyl(0.30, 0.085, 0.30, 0.016, 0.07, 0.006, 1.2, PAL.gold, NONE, METAL);
  } else if (m.squash !== 1 || m.pitch) {
    M4.trs(localMatrix, 0, 0, 0, m.pitch, 0, 0, 1, m.squash, 1);
    M4.mul(formMatrix, it.M, localMatrix);
    const form = { ...it, M: formMatrix };
    if (it.form === 'box') fBoxed(form);
    else fFramed(form, it.form === 'certificate');
  } else if (action?.kind === 'clap') {
    fClapper({ ...it, take: rd() ? 0.65 : 0.65 * Math.sin(Math.PI * action.t / action.dur) });
  } else if (action?.kind === 'screen') {
    fScreen(it);
    if ((rd() ? 0.5 : Math.sin(action.t * 12)) > 0) {
      EP = sub(formMatrix, it.M, 0, 0.70, 0, -0.07, 0, 0);
      box(0, 0, 0.035, 0.57, 0.36, 0.001, 0.001, C('#d3cbef', 0.45), NONE, LUMEN.g.glow(0.3));
    }
  } else return false;
  EP = null;
  return true;
}, ID);

// ───────────── drawing ─────────────
LUMEN.on('emit', () => {
  if (!G.on) return;
  EP = null;
  const t = LUMEN.now();
  if (G.capsule) {
    const c = G.capsule;
    LUMEN.g.cap(c.x, c.y, c.z, 0.10, C('#FF9A76', 0.8), [1, 1, 1, 3], NONE, 0, 0, c.angle);
  }
  const rw = G.rowY[G.row] - 0.015;
  box((G.xa + G.xb) / 2, rw, SH.D + 0.03, (G.xb - G.xa) / 2 + 0.4, 0.03, 0.09, 0.03, C('#FFB48F', 0.9), NONE, METAL);
  // a little star over each ornament that is on the list (this row and the rows next to it)
  for (const tk of G.tasks) {
    if (tk.done) continue;
    const g = targetOf(tk); if (!g || Math.abs(g.row - G.row) > 1) continue;
    star(g.x, g.y + 1.5 + Math.sin(t * 4 + g.x) * 0.08, LIP_Z + 0.1, 0.17, C('#FFD84D', 1), LUMEN.g.glow(1.1), 0, t * 1.4, 0);
  }
  const c = G.ch;
  c.fwd = [G.dir, 0, 0]; c.up = [0, 1, 0];
  let z = RUN_Z, y = G.y + G.lift;
  if (G.nap && G.act && G.act.kind === 'nap') {   // curled up in someone else's cubby
    z = 0.32; y = G.nap.y + 0.02; c.up = [0, 0.05, 1]; c.fwd = [G.dir, 0, 0.0001];
  }
  if (G.act?.seatZ) z = G.act.seatZ;
  if (G.act?.kind === 'lie') { c.up = [0, 0.1, 1]; c.fwd = [G.dir, 0, 0]; }
  if (G.act?.kind === 'stare' || G.act?.kind === 'lick' || G.act?.kind === 'sniff') c.fwd = [0, 0, -1];
  if (G.act?.kind === 'arcade') z = 0.60;
  c.p = [G.x, y, z];
  c.walk = G.mode === 'ready' || G.mode === 'over' || G.act ? 0 : G.hop ? 0.35 : G.moving ? 1 : 0;
  c.happy = Math.max(0, (c.happy || 0) - 0.02);
  if (G.act && ['sniff','lick','rattle'].includes(G.act.kind)) c.reach = 1;
  LUMEN.char.draw(c);
  const gr = G.gr;
  if (!Q.noGirl) {
    const gc = G.girl;
    gc.fwd = [gr.dir, 0, 0]; gc.up = [0, 1, 0]; gc.p = [gr.x, gr.y, RUN_Z + 0.5]; gc.reach = 0;
    LUMEN.char.draw(gc);
  }
}, ID);

function snapshot() {
  if (!G.on && !G.api) return { on: false };
  const moved = [];
  for (const m of G.M.values()) { const it = LUMEN.itemById(m.id); if (!it) continue; const b = LUMEN.cellBase(it.cell); moved.push({ id: m.id, d: [m.at[0] - b[0], m.at[1] - b[1], m.at[2] - b[2]], row: m.row, gone: m.gone, n: m.n || 0, q: m.q.length, carried: m.carried }); }
  return {
    on: G.on, mode: G.mode, x: G.x, y: G.y, row: G.row, rows: G.rows, dir: G.dir, hop: !!G.hop, act: G.act ? G.act.kind : null, time: G.time, chaos: displacedCount(), caught: G.caught, lastPenalty: G.lastPenalty, carry: G.carry,
    xa: G.xa, xb: G.xb, rowY: G.rowY, tasks: G.tasks.map((t) => ({ k: t.k, text: t.text, type: t.type, a: t.a, b: t.b, done: t.done, first: !!t.first, target: targetOf(t) })), done: G.tasks.filter((t) => t.done).length,
    moved, girl: { x: G.gr?.x, y: G.gr?.y, dir: G.gr?.dir }, pad: !!G.pad && !G.pad.hidden, ui: !!G.ui, ready: G.ready, finished: !!G.finished,
  };
}
