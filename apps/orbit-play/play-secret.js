// The key to nothing finally opens the little drawer in the foot of the cabinet.
const L = LUMEN;
const { box, cyl, sph, tor, C, FELT, METAL, NONE, M4 } = L.g;
const KEY = 'prop-key', MITTEN = 'prop-mitten', OPEN = 'secret.open';
const BRASS = C('#D99E46', 0.74), GOLD = C('#FFDD8D', 0.75), INK = C('#382938', 0.7);
const WOOD = C('#BD91AF', 0.58), ROSE = C('#EABBC8', 0.65), LINING = C('#FAD6D6', 0.6), HEART = C('#FE7FA8', 0.8);
const SUB = 'The key opened something. Everyone is as surprised as you are.';
const speech = { waiting: false, ready: false, key: false, mitten: false };
let opened = !!L.store.get(OPEN, false), run = null, overlay = null, verdict = null, speed = 1, pauseAt = null;
let pairDrawn = 0, keyholeDrawn = false, keyGlowing = false, lastLine = '', awards = 0;
const unit = n => Math.min(1, Math.max(0, n));
const between = (n, a, b) => L.ease.inOut(unit((n - a) / (b - a)));
const hole = () => [0, L.S().bottom + SH.HP * 0.52, SH.D - 0.075];
const atHome = id => { const c = L.itemById(id)?.cell; return c ? [c.cx, c.yf + 0.08, 0.4] : null; };
function path(from, to, k, lift = 0) {
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k + Math.sin(k * Math.PI) * lift, from[2] + (to[2] - from[2]) * k];
}
function lineOnce(tag, item, text) {
  if (speech[tag]) return;
  speech[tag] = true; lastLine = text;
  // Other handlers may open the item's own cubby game and hush old bubbles on the same tap.
  queueMicrotask(() => L.say(item, text, { ms: 3700 }));
}
function keepReunion() {
  if (opened) return;
  opened = true; L.store.set(OPEN, true);
  if (!L.stickers.has('reunited')) {
    L.stickers.award('reunited', { name: 'Reunited', emoji: '🧤', color: '#FF8FB4', from: 'Secret cubby' }); awards++;
  }
}
function finish(reward = true) {
  if (!run) return false;
  if (reward) keepReunion();
  run.fade?.node.remove(); run = null; speed = 1; pauseAt = null;
  overlay?.remove(); verdict?.remove(); overlay = verdict = null;
  document.body.classList.remove('lumen-reunion');
  window.removeEventListener('keydown', keyDown, true); L.unlock('secret'); L.cam.release();
  return true;
}
function keyDown(e) {
  if (run && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(); }
}
function start() {
  if (run || opened || !L.calm() || L.stickers.count() < 12 || !atHome(KEY) || !atHome(MITTEN)) return false;
  L.lock('secret'); L.hush();
  run = { t: 0, reduced: L.reduced(), ticks: 0, coin: false, open: 0, key: null, mittens: 0, still: false };
  document.body.classList.add('lumen-reunion');
  overlay = L.el('button', { type: 'button', class: 'secret-input', 'aria-label': 'Skip the reunion', on: { pointerdown: e => { e.preventDefault(); e.stopPropagation(); finish(); } } });
  verdict = L.el('div', { class: 'lumen-shout secret-verdict', hidden: true, role: 'status' }, L.el('span', { text: 'REUNITED' }), L.el('em', { text: SUB }));
  L.layer().append(overlay, verdict); window.addEventListener('keydown', keyDown, true);
  return true;
}
L.on('tapItem', gi => {
  const it = L.item(gi), id = it?.data?.id;
  if (!L.calm() || (L.looking() !== 'overview' && L.looking() !== 'section') || id !== KEY && id !== MITTEN) return false;
  if (opened) {
    if (id === KEY) lineOnce('key', it, 'The key to something, actually.');
    else lineOnce('mitten', it, 'We are a pair now. Please stop calling us lone.');
    return false;
  }
  if (id === KEY) {
    const n = L.stickers.count();
    if (n >= 12) return start();
    if (n >= 8) lineOnce('waiting', it, 'Not yet. I need 12 stickers. Do not ask why. I do not know why. (' + n + '/12)');
  }
  return false;
}, 'room');

const local = M4.create(), model = M4.create();
function shelfPair(it) {
  const originalParent = EP;
  EP = it.M; cyl(0, 0.045, 0, 0.43, 0.045, 0.025, 0.96, L.g.PAL.white); EP = originalParent;
  let count = 0;
  for (const side of [-1, 1]) {
    M4.trs(local, side * 0.195, 0.092, 0.025, 0.06, side < 0 ? 0.18 : Math.PI - 0.18, -side * 0.16, 0.72, 0.72, 0.72);
    M4.mul(model, it.M, local);
    if (L.drawProp(MITTEN, model)) count++;
  }
  if (it.take < 0.3) pairDrawn = count;
  return count === 2;
}
L.on('drawItem', it => {
  const id = it.data.id;
  if (run && (id === KEY || id === MITTEN && (run.reduced || run.t >= 3.35))) return true;
  if (id === MITTEN && opened && !run && L.prop(MITTEN)) return shelfPair(it);
  return false;
}, 'room');
L.on('place', (it, t) => {
  if (it.data.id !== KEY || opened || run || L.reduced() || L.stickers.count() < 12) return null;
  const beat = t % 4.8;
  return beat < 0.45 ? [0, 0.018 * Math.sin(beat * 42), 0, 0.09 * Math.sin(beat * 45), 0] : null;
}, 'room');

function plate(x, y, z) {
  box(x, y, z, 0.18, 0.145, 0.024, 0.042, BRASS, NONE, METAL);
  box(x, y, z + 0.027, 0.153, 0.119, 0.012, 0.027, GOLD, NONE, METAL);
  sph(x, y + 0.028, z + 0.042, 0.045, 0.045, 0.012, INK);
  box(x, y - 0.033, z + 0.045, 0.018, 0.049, 0.006, 0.006, INK);
  for (const side of [-1, 1]) sph(x + side * 0.119, y, z + 0.041, 0.013, 0.013, 0.007, BRASS);
}
function feltHeart(x, y, z, s) {
  for (const side of [-1, 1]) sph(x + side * s * 0.31, y + s * 0.15, z, s * 0.41, s * 0.37, s * 0.20, HEART, NONE, FELT);
  box(x, y - s * 0.11, z, s * 0.35, s * 0.35, s * 0.14, s * 0.12, HEART, NONE, FELT, 0, 0, Math.PI / 4);
}
function drawDrawer(h, amount) {
  const y = h[1] + 0.02, front = h[2] + amount * 0.98;
  box(0, y - 0.073, front - 0.4, 0.82, 0.052, 0.41, 0.042, WOOD);
  box(0, y - 0.013, front - 0.4, 0.76, 0.018, 0.37, 0.017, LINING, NONE, FELT);
  for (const side of [-1, 1]) box(side * 0.80, y + 0.05, front - 0.40, 0.04, 0.10, 0.40, 0.033, ROSE);
  box(0, y + 0.025, front, 0.85, 0.105, 0.045, 0.047, WOOD);
  box(0, y + 0.035, front + 0.063, 0.16, 0.021, 0.035, 0.017, GOLD, NONE, METAL);
  return [0, y + 0.014, front - 0.33];
}
function perform(t) {
  const h = hole(), keyBase = atHome(KEY), mittenBase = atHome(MITTEN);
  if (!keyBase || !mittenBase) return;
  const still = run.reduced, dock = [h[0], h[1] - 0.1, h[2] + 0.24];
  const open = still ? (t >= 1.2 && t < 7.1 ? 1 : 0) : between(t, 2.9, 4.2) * (1 - between(t, 6.7, 7.75));
  run.open = open; run.still = still && open > 0;
  let key = dock, roll = 0;
  if (!still) {
    const k = between(t, 0.06, 1.8), home = between(t, 6.1, 7.72);
    key = home > 0 ? path(dock, keyBase, home, 0.64) : path(keyBase, dock, k, 0.9);
    roll = -1.15 * k * (1 - home) + 4 * Math.PI * between(t, 1.8, 3.0);
  }
  run.key = key;
  L.drawPropAt(KEY, ...key, -0.18, 0.75, roll);
  run.mittens = 0;
  if (open > 0.01) {
    const drawer = drawDrawer(h, open), twin = [drawer[0] + 0.25, drawer[1], drawer[2]], partner = [drawer[0] - 0.25, drawer[1], drawer[2]];
    const bounce = !still && t >= 4.62 && t < 6.15 ? Math.abs(Math.sin((t - 4.62) * 7.5)) * 0.19 : 0;
    const home = between(t, 6.1, 7.7);
    const right = !still && home > 0 ? path(twin, [mittenBase[0] + 0.2, mittenBase[1], mittenBase[2]], home, 0.9) : twin;
    right[1] += bounce;
    if (L.drawPropAt(MITTEN, ...right, Math.PI - 0.15, 0.72, 0.18)) run.mittens++;
    if (still || t >= 3.35) {
      const left = still ? partner : home > 0 ? path(partner, [mittenBase[0] - 0.2, mittenBase[1], mittenBase[2]], home, 0.9) : path(mittenBase, partner, between(t, 3.35, 4.72), 1.0);
      left[1] += bounce;
      if (L.drawPropAt(MITTEN, ...left, 0.22, 0.72, -0.18)) run.mittens++;
    }
    if (still || (t > 4.72 && t < 6.5)) for (let i = 0; i < 3; i++) {
      const phase = still ? i / 3 : (t * 0.48 + i / 3) % 1;
      feltHeart((i - 1) * 0.29, drawer[1] + 0.62 + phase * 0.26, drawer[2] + 0.07, 0.11 - Math.abs(i - 1) * 0.018);
    }
  }
}
L.on('emit', () => {
  keyholeDrawn = false; keyGlowing = false;
  if (!L.S() || (L.stickers.count() < 8 && !opened)) return;
  const h = hole();
  plate(...h); keyholeDrawn = true;
  if (run) perform(run.t);
  else if (!opened && L.stickers.count() >= 12) {
    const key = atHome(KEY);
    if (key) { tor(key[0], key[1] + 0.35, key[2] - 0.03, 0.33, 0.015, GOLD, L.g.glow(0.65), Math.PI / 2); keyGlowing = true; }
  }
}, 'room');
function setCamera(t) {
  const h = hole(), from = atHome(KEY), k = run.reduced ? 1 : between(t, 0, 1.45);
  const target = path(from, [h[0], h[1] + 0.47, h[2]], k);
  const dist = 1.7 + Math.max(3.5, 2.75 * R.cssH / R.cssW) / (2 * Math.tan(CAM.fov / 2));
  L.cam.set(target[0], target[1], dist, 0, 0.10);
  if (run.reduced) L.cam.snap();
}
// Crossfade between two physical drawer positions without introducing motion or flashing the stage.
function reducedFade(before, t) {
  const boundary = before < 1.2 && t >= 1.2 ? 1.2 : before < 7.1 && t >= 7.1 ? 7.1 : null;
  if (boundary !== null) {
    run.fade?.node.remove();
    run.t = boundary - 0.001;
    const width = Math.min(960, R.cssW), frame = L.snap(width, Math.max(1,Math.round(width * R.cssH / R.cssW)));
    run.t = t;
    frame.className = 'secret-fade'; frame.setAttribute('aria-hidden','true'); L.layer().prepend(frame);
    run.fade = { node:frame, start:boundary };
  }
  if (!run.fade) return;
  const a = 1 - between(t, run.fade.start, run.fade.start + 0.5);
  run.fade.node.style.opacity = String(a);
  if (a === 0) { run.fade.node.remove(); run.fade = null; }
}
L.on('shelf', dt => {
  pairDrawn = 0;
  if (!run) return;
  const before = run.t;
  run.t = Math.min(8, before + Math.max(0, dt) * speed);
  if (pauseAt !== null && run.t >= pauseAt) { run.t = pauseAt; pauseAt = null; speed = 0; }
  const t = run.t;
  setCamera(t);
  for (const threshold of [2.16, 2.78]) if (before < threshold && t >= threshold) { run.ticks++; L.sfx('tick'); }
  if (!run.coin && t >= 3.04) { run.coin = true; L.sfx('coin'); }
  const reveal = run.reduced ? t >= 1.25 && t < 7.05 : t >= 4.7 && t < 6.55;
  if (reveal && verdict.hidden) { verdict.hidden = false; verdict.classList.add('on'); keepReunion(); }
  if (!reveal && !verdict.hidden) { verdict.hidden = true; verdict.classList.remove('on'); }
  if (run.reduced) reducedFade(before, t);
  if (t >= 8) finish();
}, 'room');
L.on('frame', () => {
  if (run && (!L.inRoom() || L.active)) { finish(); return; }
  if (run || opened || speech.ready || L.stickers.count() < 12 || !L.calm() || !(L.looking() === 'overview' || L.looking() === 'section')) return;
  const key = L.itemById(KEY);
  if (key?.cell && L.onScreen(...L.cellMid(key.cell), -15)) lineOnce('ready', key, 'I feel... useful?');
}, 'room');
L.style(`
body.lumen-reunion #labels { display:none!important; }
body.lumen-reunion :is(.mast,.tools,.index,.showcase-rail,.demo-badge,.labels,.hint,.tip,.fx,#card,.lumen-temper-bar,.lumen-say) { visibility:hidden!important; pointer-events:none!important; }
.secret-fade { position:absolute; inset:0; width:100%; height:100%; pointer-events:none!important; z-index:1; }
.secret-input { position:absolute; inset:0; z-index:3; border:0; background:transparent; cursor:pointer; pointer-events:auto!important; touch-action:none; }
.lumen-shout.secret-verdict { z-index:4; top:24%; width:max-content; max-width:min(90vw,565px); box-sizing:border-box; padding:12px 18px 14px; border:1px solid #ffffffb8; border-radius:22px; background:rgba(255,250,248,.92); box-shadow:0 4px 20px #51395e29; pointer-events:none!important; }
.lumen-shout.secret-verdict[hidden] { display:none; }
.lumen-shout.secret-verdict span { font-size:clamp(35px,6.5vw,76px); }
.lumen-shout.secret-verdict em { line-height:1.2; }
`);
L.qa.secret = {
  state: () => ({ opened, keyhole: keyholeDrawn, glow:keyGlowing, ready: !opened && L.stickers.count() >= 12, active: !!run, t: run?.t || 0, drawer: run?.open || 0, still: !!run?.still,
    ticks: run?.ticks || 0, coin: !!run?.coin, key: run?.key, hole: L.S() ? hole() : null, mittens: run?.mittens || 0, pairDrawn, lastLine, speech: { ...speech }, awards }),
  skip: () => finish(), speed: n => { if (Number.isFinite(n)) speed = Math.max(0, n); },
  holdAt: t => { if (run && Number.isFinite(t) && t >= run.t) { pauseAt = Math.min(7.99, t); speed = 5; } },
  reset: () => { finish(false); opened = false; L.store.del(OPEN); for (const key of Object.keys(speech)) speech[key] = false; lastLine = ''; pairDrawn = 0; awards = 0; speed = 1; pauseAt = null; },
};
