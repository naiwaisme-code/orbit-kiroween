// ORBIT Play · Arcade · What Changed?: look at a block of cubbies, blink, then find what the room did behind your back.
// The changes are real: ornaments move with 'place' offsets, vanish or double through 'drawItem', and a few extras
// (a felt cat, a tiny hat, a star) are drawn with engine primitives. Everything is keyed by item id, so a resize
// cannot break a round. stop() clears every change and releases the camera.
const GID = 'spot';
const { cyl, sph, tor, star, C, NONE, MATTE, METAL } = LUMEN.g;
const QAH = LUMEN.qa.spot = { speed: 1, seed: null };

// ───────────── tuning ─────────────
const ROUNDS = 3, LOOK = 4, FIND = 30, WRONG = 2, BLINK = 0.4;
const COUNTS = [3, 4, 5];                                   // changes per round: it gets harder
const KEY_LEVEL = [                                         // how loud each change is, per round (bigger = easier to see)
  { rot: 1.1, tilt: 0.42, hat: 1.25, star: 1.2, cat: 0.5 },
  { rot: 0.7, tilt: 0.26, hat: 1.0, star: 1.0, cat: 0.44 },
  { rot: 0.42, tilt: 0.15, hat: 0.8, star: 0.8, cat: 0.38 },
];

// ───────────── copy ─────────────
const NOUN = { 'prop-key': 'key', 'prop-mug': 'mug', 'prop-mitten': 'mitten', 'prop-boat': 'boat', 'prop-seedling': 'seedling' };
const LINES = {
  swap: ['We were swapped. Nobody asked either of us.', 'I am not where I was. I am coping.', 'Switched places. Yes. It was my idea. It was not.'],
  rot: ['I was always facing this way.', 'Rotated? I prefer "re-angled".', 'I turned to look at you. Rude of you to notice.'],
  tilt: ['I am not tilted. The shelf is.', 'I lean because I care.', 'Tilted? That is called posture.'],
  gone: ['Nothing is missing. Nothing has ever been missing.', 'There was never anything here. Look at that clean space.', 'I left. I will be back. Possibly.'],
  dup: ['There were always two of me. Count again.', 'Twins. Since forever.', 'I am not a copy. I am a re-release.'],
  prop: ['I have always been this one.', 'Yes, I am who you think I am now.', 'Do not look at my base. It is the same base.'],
  cat: ['Meow. This was always my cubby.', 'I live here. The rent is staring.', 'Do not tell the mug I sat here.'],
  hat: ['The hat was there the whole time.', 'It is a tiny hat. It is a big deal.', 'Formal occasion. You were not informed.'],
  star: ['I am decoration. You may not question this.', 'Nobody put me here. I arrived.', 'I am a very small sky.'],
};
const LABEL = { swap: 'swapped', rot: 'turned', tilt: 'tilted', gone: 'vanished', dup: 'doubled', prop: 'replaced', cat: 'a cat', hat: 'tiny hat', star: 'a star' };
const WRONG_LINE = 'Nothing changed there. Rude.';
const TITLES = {
  all: ['I spotted every change. The room has trust issues now.', 'Nothing got past me. The cubbies are filing a complaint.'],
  most: ['I caught most of what the room did behind my back.', 'The room rearranged itself and I caught almost all of it.'],
  some: ['The room rearranged itself and I mostly clapped.', 'Half the shelf moved. I was admiring the wallpaper.'],
  few: ['A cat sat in a cubby. I noticed nothing at all.', 'I stared at the shelf for twelve seconds and learned nothing.'],
  tapper: ['I tapped everything. The shelf felt harassed.', 'I did not find the changes. I did find a lot of innocent ornaments.'],
};
const VERDICTS = [
  [0.99, 'Suspiciously good eyes. Please stop watching us.'],
  [0.65, 'Good eyes. The mug is rattled.'],
  [0.3, 'The shelf changed. You were there. That counts for something.'],
  [0, 'Your eyes are fine. They were just elsewhere.'],
];
const STICKERS = {
  first: ['spot-first', { name: 'Blink Twice', emoji: '👁️', color: '#7BA7FF', from: 'What Changed?' }],
  all: ['spot-all', { name: 'Nothing Gets Past Me', emoji: '🔎', color: '#55C48A', from: 'What Changed?' }],
  cat: ['spot-cat', { name: 'Cat Detector', emoji: '😼', color: '#FFB347', from: 'What Changed?' }],
  tap: ['spot-tap', { name: 'Tap First Ask Later', emoji: '👆', color: '#FF6FA8', from: 'What Changed?' }],
};
const band = (arr, n) => arr.find((a) => n >= a[0])[1];

// ───────────── state ─────────────
const G = {
  api: null, phase: 'off', t: 0, round: 0, seed: 0, rnd: null, block: [], changes: [], applied: false,
  time: FIND, score: 0, found: 0, total: 0, wrong: 0, perRound: [], grid: [], lastWin: null, pin: false,
  marks: null, cap: null, lidT: null, lidB: null, roundFound: 0, doneHold: 0, tapped: false, gotCat: false, allRound: false,
};
const slots = new Map();
const cellFor = (id) => LUMEN.itemById(slots.get(id) || id)?.cell;
const blockCells = () => G.block.map(cellFor).filter(Boolean);
const getIt = (id) => LUMEN.itemById(id);
const noun = (id) => NOUN[id] || null;
const nameOf = (id) => { const it = getIt(id); return it ? (noun(id) ? 'The ' + noun(id) : it.data.title || 'A memory') : 'A memory'; };
const topOf = (it) => (it.ctr[1] + (it.bounds ? it.bounds[0] : 0.4) * (it.scale || 1) * 0.95);

// ───────────── building a round ─────────────
// Daily puzzles choose the same memory IDs on every screen. If the cabinet reflows, swap the real
// ornaments into a nearby 3×3 window for this game only. Existing neighbours stay put wherever possible.
function windows(layout) {
  const w = Math.min(3, layout.cols), h = Math.min(3, layout.rows), result = [];
  for (let row = 0; row <= layout.rows - h; row++) {
    for (let col = 0; col <= layout.cols - w; col++) {
      const ids = layout.cells.filter((c) => c.kind === 'item' && c.r >= row && c.r < row + h && c.c >= col && c.c + c.span <= col + w)
        .map((c) => VIEW.sections[c.si].items[c.ii].id);
      if (ids.length) result.push({ key: col + ',' + row, ids });
    }
  }
  return result;
}
function pickBlock(r, avoid, daily) {
  const layout = daily ? shelfFlow(VIEW, shelfCols(VIEW, 0.46)) : LUMEN.S();
  const all = windows(layout);
  const largest = Math.min(6, Math.max(0, ...all.map((w) => w.ids.length)));
  const candidates = all.filter((w) => w.ids.length >= largest);
  const fresh = candidates.filter((w) => w.key !== avoid);
  const win = LUMEN.pick(fresh.length ? fresh : candidates, r);
  return { key: win.key, ids: win.ids.slice(0, 6) };
}
function placeBlock() {
  slots.clear();
  const ids = G.block, candidates = windows(LUMEN.S()).filter((w) => w.ids.length >= ids.length);
  let best = null, common = -1;
  for (const w of candidates) {
    const overlap = w.ids.filter((id) => ids.includes(id)).length;
    if (overlap > common) { best = w; common = overlap; }
  }
  if (!best) return;
  const spare = best.ids.filter((id) => !ids.includes(id));
  for (const id of ids.filter((id) => !best.ids.includes(id))) {
    const other = spare.shift();
    slots.set(id, other); slots.set(other, id);
  }
}
function makeChanges(r, ids, level) {
  const n = Math.min(COUNTS[level], ids.length), K = KEY_LEVEL[level];
  const free = LUMEN.shuffle(ids, r), take = () => free.shift();

  const kinds = ['swap', 'rot', 'tilt', 'gone', 'dup', 'cat', 'hat', 'star'];
  kinds.push('prop');
  const order = LUMEN.shuffle(kinds, r);
  const out = [];
  for (const kind of order) {
    if (out.length >= n) break;
    if (kind === 'prop') {
      const id = take();
      if (!id) break;
      const others = Object.keys(NOUN).filter((p) => p !== id);
      out.push({ kind, ids: [id], to: LUMEN.pick(others, r) });
    } else if (kind === 'swap') {
      if (free.length < 2 + (n - out.length - 1)) continue;
      const a = take(), b = take();
      out.push({ kind, ids: [a, b] });
    } else {
      if (!free.length) break;
      const id = take(), sg = r() < 0.5 ? -1 : 1;
      out.push({ kind, ids: [id], sg, k: K[kind] || 1, col: LUMEN.pick(['#FF6FA8', '#FFC83D', '#55A8FF', '#7BD88F', '#9F86FF'], r) });
    }
  }
  for (const c of out) { c.found = false; c.missed = false; c.cat = null; }
  return out;
}
// A portable puzzle moves the memory's real printed nameplate with it before LOOK.
// Leave nameplates in place during FIND so a subsequent swap is one of the observable changes.
const plaques = new Map();
function resetPlaques() {
  for (const [cell, saved] of plaques) if (cell.uv === saved.shown) cell.uv = saved.original;
  plaques.clear();
}
function syncPlaques() {
  for (const [id, other] of slots) {
    if (id >= other) continue;
    const a = getIt(id)?.cell, b = getIt(other)?.cell;
    if (!a?.uv || !b?.uv) continue;
    const ap = plaques.get(a), bp = plaques.get(b);
    if (a.uv === ap?.shown && b.uv === bp?.shown) continue;
    // Font loading can regenerate the atlas between frames; use its new coordinates.
    const au = a.uv === ap?.shown ? ap.original : a.uv;
    const bu = b.uv === bp?.shown ? bp.original : b.uv;
    plaques.set(a, { original: au, shown: bu }); plaques.set(b, { original: bu, shown: au });
    a.uv = bu; b.uv = au;
  }
}
function setBoard() { resetPlaques(); placeBlock(); syncPlaques(); }
function planRound(seed, round, prev, daily) {
  const r = LUMEN.rng(LUMEN.hash(seed + ':spot:' + round));
  const b = pickBlock(r, prev, daily);
  return { ...b, changes: makeChanges(r, b.ids, round) };
}
function setupRound() {
  const b = planRound(G.seed, G.round, G.blockKey, G.api.daily);
  G.blockKey = b.key; G.block = b.ids;
  G.changes = b.changes;
  G.total += G.changes.length;
  G.roundFound = 0; G.applied = false;
  G.time = FIND;
  clearMarks();
  setBoard();
  aimCam(); LUMEN.cam.snap();
  hud();
}
function bounds() {
  const cells = blockCells();
  if (!cells.length) return null;
  return {
    left: Math.min(...cells.map((c) => c.x0)), right: Math.max(...cells.map((c) => c.x0 + c.w)),
    bottom: Math.min(...cells.map((c) => c.yf)), top: Math.max(...cells.map((c) => c.yf + SH.H)),
  };
}
function aimCam() {
  const b = bounds(); if (!b) return;
  const h = R.cssH, w = R.cssW, pad = 18;
  const hudBottom = G.hud?.getBoundingClientRect().bottom || 54;
  if (G.cap) G.cap.style.top = Math.ceil(hudBottom + 8) + 'px';
  const top = Math.min(h * .43, hudBottom + 71), bottom = Math.min(46, h * .07);
  const focal = h / (2 * Math.tan(CAM.fov / 2));
  const depth = Math.max((b.right - b.left) * focal / Math.max(1, w - 2 * pad), (b.top - b.bottom) * focal / Math.max(1, h - top - bottom));
  const x = (b.left + b.right) / 2 + CAM.g.shiftX * w * depth / (2 * focal);
  const y = (b.bottom + b.top) / 2 + (top - bottom + CAM.g.shiftY * h) * depth / (2 * focal);
  LUMEN.cam.set(x, y, depth + SH.D * .5);
}
LUMEN.on('built', () => {
  if (G.block.length) { setBoard(); aimCam(); LUMEN.cam.snap(); }
}, GID);
// ───────────── where a change is (screen taps use these) ─────────────
function spots(ch) {
  const its = ch.ids.map(getIt).filter(Boolean);
  if (!its.length) return [];
  if (ch.kind === 'hat') return [[its[0].ctr[0], topOf(its[0]), its[0].ctr[2]]];
  if (ch.kind === 'cat') { const c = cellFor(its[0].data.id); return [[c.cx + 0.4, c.yf + 0.35, 0.78]]; }
  if (ch.kind === 'star') { const c = cellFor(its[0].data.id); return [[c.cx - 0.45 * ch.sg, c.yf + 1.05, 0.5]]; }
  if (ch.kind === 'swap') return its.map((it) => LUMEN.cellMid(cellFor(it.data.id)));
  return its.map((it) => LUMEN.cellMid(cellFor(it.data.id)));
}
const spotR = (ch) => (ch.kind === 'hat' ? 0.34 : ch.kind === 'star' || ch.kind === 'cat' ? 0.42 : 0.62);
function screenSpots(ch) {
  return spots(ch).map((p) => { const s = LUMEN.toScreen(p[0], p[1], p[2]); return s.ok ? { x: s.x, y: s.y, px: Math.max(LUMEN.phone() ? 44 : 26, spotR(ch) * LUMEN.pxPerUnit(s.w)) } : null; }).filter(Boolean);
}

// ───────────── the real changes: place, drawItem, emit ─────────────
LUMEN.on('place', (it) => {
  const id = it.data.id;
  let cell = slots.has(id) ? cellFor(id) : it.cell;
  if (!cell || !it.cell) return null;
  let shift = 0, roll = 0, yaw = 0;
  if (G.applied) {
    const change = G.changes.find((ch) => ch.ids.includes(id));
    if (change) {
      if (change.kind === 'swap') cell = cellFor(change.ids.find((k) => k !== id)) || cell;
      else if (change.kind === 'rot') yaw = change.sg * change.k;
      else if (change.kind === 'tilt') roll = change.sg * change.k;
      else if (change.kind === 'dup') shift = -0.3;
    }
  }
  return cell !== it.cell || shift || roll || yaw ? [cell.cx - it.cell.cx + shift, cell.yf - it.cell.yf, 0, roll, yaw] : null;
}, GID);
const BM = M4.create();
let inDup = false;
LUMEN.on('drawItem', (it, t) => {
  if (!G.applied || inDup) return false;
  for (const ch of G.changes) {
    if (ch.ids[0] !== it.data.id && ch.ids[1] !== it.data.id) continue;
    if (ch.kind === 'gone') return true;
    if (ch.kind === 'dup') {
      inDup = true;
      const x = it.M[12];
      try { drawItem(it, t); it.M[12] = x + 0.6; drawItem(it, t); }
      finally { it.M[12] = x; inDup = false; }
      return true;
    }
    if (ch.kind === 'prop' && LUMEN.prop(ch.to)) {
      EP = it.M;
      cyl(0, 0.045, 0, 0.33, 0.045, 0.02, 0.94, LUMEN.g.PAL.white);
      tor(0, 0.092, 0, 0.295, 0.016, it.c ? it.c.hue : LUMEN.g.PAL.white, null);
      EP = null;
      M4.trs(BM, 0, 0.09, 0, 0, 0, 0, 1, 1, 1);
      M4.mul(BM, it.M, BM);
      LUMEN.drawProp(ch.to, BM);
      return true;
    }
  }
  return false;
}, GID);
LUMEN.on('emit', (B, t) => {
  if (G.phase === 'off' || !G.applied) return;
  for (const ch of G.changes) {
    const it = getIt(ch.ids[0]); if (!it || !it.cell) continue;
    EP = null;
    if (ch.kind === 'hat') {
      const y = topOf(it) - 0.02, x = it.ctr[0] + ch.sg * 0.03, z = it.ctr[2], s = ch.k * 0.16;
      cyl(x, y + 0.012, z, s * 1.35, 0.012, 0.006, 1, C('#FFF7E8', 0.5), null, NONE);
      cyl(x, y + s * 1.05, z, s * 0.95, s * 1.0, 0.01, 0.12, C(ch.col, 0.7), null, NONE);
      sph(x, y + s * 2.1, z, s * 0.28, s * 0.28, s * 0.28, C('#FFF7E8', 0.6));
    } else if (ch.kind === 'star') {
      const p = spots(ch)[0], s = ch.k * 0.16 * (1 + 0.05 * Math.sin(t * 3));
      star(p[0], p[1], p[2], s, C('#FFC83D', 1), LUMEN.g.glow(1.1));
    } else if (ch.kind === 'cat') {
      if (!ch.cat) { ch.cat = LUMEN.char.make('cat'); ch.cat.fwd = [0, 0, 1]; ch.cat.walk = 0; }
      const c = cellFor(it.data.id), k = ch.cat;
      k.s = ch.k; k.p = [c.cx + 0.4, c.yf, 0.78]; k.ph += 0.01;
      LUMEN.char.draw(k);
    }
  }
}, GID);

// ───────────── DOM: eyelids, caption, marks ─────────────
LUMEN.style(`
.sp-rule { position: absolute; left: 50%; top: 47%; transform: translate(-50%,-50%); width: min(525px, calc(100% - 36px)); padding: 22px; border: 2px solid #fff; border-radius: 25px; background: #443768f5; color: white; text-align: center; box-shadow: 0 14px 45px #392b5a40; pointer-events: none !important; z-index: 10; }
.sp-rule strong { display: block; font: 900 clamp(36px,5.4vw,55px)/1.05 var(--font-display); }
.sp-rule em { display: block; font: 700 16px/1.4 var(--font-body); margin-top: 9px; }
.sp-frame { position: absolute; border: 2px solid #fff8dc; border-radius: 7px; box-shadow: 0 0 0 100vmax #3226573d, 0 0 0 1px #66567a8c; pointer-events: none !important; }
.lumen-game-spot .lumen-hud { z-index: 9; }
@media (max-width: 680px) {
  .lumen-game-spot .lumen-hud-icon { display: none; }
  .lumen-game-spot .lumen-hud-fields { gap: 3px; }
}
.sp-cap.look { padding: 4px 16px; }
.sp-cap.look b { font: 900 clamp(32px,4vw,44px)/1 var(--font-display); vertical-align: middle; }
.sp-cross { position: absolute; width: 25px; height: 25px; display: grid; place-items: center; border-radius: 50%; background: #f7f5f8; color: #676273; font: 900 18px/1 var(--font-body); transform: translate(-50%, -50%); box-shadow: 0 1px 5px #453c5e60; pointer-events: none !important; z-index: 9; }
.sp-lid { position: absolute; left: -2%; width: 104%; background: repeating-linear-gradient(35deg,#ffffff0b 0 1px,transparent 1px 4px), radial-gradient(120% 90% at 50% 100%, #9b89bd, #635489); z-index: 12; pointer-events: none !important; }
.sp-lid.top { top: 0; border-radius: 0 0 50% 50% / 0 0 14% 14%; box-shadow: 0 8px 0 rgba(255,255,255,.55); }
.sp-lid.bot { bottom: 0; border-radius: 50% 50% 0 0 / 14% 14% 0 0; background: repeating-linear-gradient(-35deg,#ffffff0b 0 1px,transparent 1px 4px), radial-gradient(120% 90% at 50% 0%, #9b89bd, #635489); box-shadow: 0 -8px 0 rgba(255,255,255,.55); }
.sp-cap { position: absolute; left: 50%; top: calc(64px + var(--safe-t, 0px)); transform: translateX(-50%); width: max-content; max-width: calc(100% - 20px); padding: 9px 18px; border-radius: 99px; background: rgba(255,255,255,.9); box-shadow: 0 8px 24px rgba(80,60,160,.2); font-weight: 800; font-size: 15px; color: #3b2f63; text-align: center; z-index: 8; pointer-events: none !important; }
.sp-cap b { color: #d4506f; font-variant-numeric: tabular-nums; }
.sp-mark { position: absolute; border-radius: 50%; border: 4px solid #3fc07a; box-shadow: 0 0 0 3px rgba(255,255,255,.7), 0 0 16px rgba(63,192,122,.6); pointer-events: none !important; transform: translate(-50%, -50%) scale(.4); opacity: 0; transition: transform .35s var(--spring, ease), opacity .2s; z-index: 6; }
.sp-mark.on { transform: translate(-50%, -50%) scale(1); opacity: 1; }
.sp-mark.miss { border: 4px dashed #ff5a7a; box-shadow: 0 0 0 3px rgba(255,255,255,.7), 0 0 16px rgba(255,90,122,.55); }
.sp-mark i { position: absolute; left: 50%; top: 100%; transform: translate(-50%, 4px); padding: 2px 9px; border-radius: 99px; background: #fff; font: 800 12px/1.4 var(--font-body, system-ui); font-style: normal; color: #d4506f; white-space: nowrap; box-shadow: 0 3px 10px rgba(80,60,160,.25); }
.sp-mark:not(.miss) i { color: #26955a; }
.sp-float { position: absolute; transform: translate(-50%, -50%); padding: 5px 12px; border-radius: 99px; background: #ff5a7a; color: #fff; font-weight: 800; font-size: 13px; pointer-events: none !important; z-index: 9; width: max-content; max-width: min(240px, calc(100% - 16px)); text-align: center; }

`);
function ensureDom() {
  const L = LUMEN.layer();
  G.hud = document.querySelector('.lumen-hud'); G.feedback = [];
  if (!G.lidT) { G.lidT = LUMEN.el('div', { class: 'sp-lid top' }); G.lidB = LUMEN.el('div', { class: 'sp-lid bot' }); G.lidT.style.height = G.lidB.style.height = '0'; L.append(G.lidT, G.lidB); }
  if (!G.frame) { G.frame = LUMEN.el('div', { class: 'sp-frame' }); L.append(G.frame); }
  if (!G.cap) { G.cap = LUMEN.el('div', { class: 'sp-cap' }); L.append(G.cap); }
  if (!G.marks) { G.marks = []; }
}
function removeDom() {
  for (const k of ['lidT', 'lidB', 'cap', 'rule', 'frame']) if (G[k]) { G[k].remove(); G[k] = null; }
  clearMarks(); G.marks = null;
  for (const f of G.feedback) f.node.remove();
  G.feedback = []; G.hud = null;
}
function clearMarks() { if (G.marks) for (const m of G.marks) m.node.remove(); G.marks = G.marks ? [] : null; }
function addMark(ch, miss) {
  if (!G.marks) return;
  ch.ids.forEach((id, i) => {
    if (ch.kind !== 'swap' && i > 0) return;
    const node = LUMEN.el('div', { class: 'sp-mark' + (miss ? ' miss' : ''), 'data-mark': miss ? 'miss' : 'found' }, miss && i === 0 ? LUMEN.el('i', { text: LABEL[ch.kind] }) : (!miss && i === 0 ? LUMEN.el('i', { text: '✓ ' + LABEL[ch.kind] }) : null));
    LUMEN.layer().append(node);
    G.marks.push({ node, ch, i });
    requestAnimationFrame(() => node.classList.add('on'));
  });
}
function placeMarks() {
  const b = bounds();
  if (b && G.frame) {
    const a = LUMEN.toScreen(b.left, b.top, SH.D), left = a.x, top = a.y;
    const z = LUMEN.toScreen(b.right, b.bottom, SH.D);
    Object.assign(G.frame.style, { left: left + 'px', top: top + 'px', width: (z.x - left) + 'px', height: (z.y - top) + 'px' });
  }
  if (!G.marks) return;
  for (const m of G.marks) {
    const sp = screenSpots(m.ch)[m.i] || screenSpots(m.ch)[0];
    if (!sp) { m.node.style.display = 'none'; continue; }
    const d = sp.px * 2 + 8;
    m.node.style.display = ''; m.node.style.width = m.node.style.height = d.toFixed(0) + 'px';
    m.node.style.left = sp.x.toFixed(1) + 'px'; m.node.style.top = sp.y.toFixed(1) + 'px';
  }
}
function floatText(text, x, y) {
  const n = LUMEN.el('div', { class: 'sp-float', text });
  LUMEN.layer().append(n);
  const inset = n.offsetWidth / 2 + 6;
  n.style.left = clamp(x, inset, R.cssW - inset) + 'px';
  n.style.top = clamp(y, 60, R.cssH - 25) + 'px';
  G.feedback.push({ node: n, age: 0, float: true });
}
function lid(k) {
  if (!G.lidT) return;
  const e = k * k * (3 - 2 * k), h = (e * 60).toFixed(1) + '%';
  G.lidT.style.height = h; G.lidB.style.height = h;
  G.lidT.style.visibility = G.lidB.style.visibility = k <= 0 ? 'hidden' : 'visible';
}
function caption() {
  if (!G.cap) return;
  const left = G.changes.filter((c) => !c.found).length;
  let h = '';
  G.cap.classList.toggle('look', G.phase === 'look');
  if (G.phase === 'look') h = 'LOOK · <b>' + Math.max(1, Math.ceil(LOOK - G.t)) + '</b>';
  else if (G.phase === 'find') h = 'FIND · <b>' + left + '</b> left · <b>' + Math.max(0, Math.ceil(G.time)) + 's</b>';
  else if (G.phase === 'reveal') h = left ? 'Missed ' + left + '. They are circled.' : 'All found. The room is shaken.';
  else if (G.phase === 'intro') h = 'Round 1 of ' + ROUNDS;
  else h = '';
  if (G.cap._h !== h) { G.cap._h = h; G.cap.innerHTML = h; }
  G.cap.style.visibility = h ? 'visible' : 'hidden';
}
function hud() {
  if (!G.api) return;
  G.api.hud({ round: Math.min(G.round + 1, ROUNDS) + '/' + ROUNDS, found: G.found + '/' + G.total, score: G.score });
}

// ───────────── flow ─────────────
function setPhase(p) { G.phase = p; G.t = 0; }
function apply() {
  G.applied = true;
  LUMEN.sfx('squeak');
}
function undo() { G.applied = false; for (const c of G.changes) c.cat = null; }
function pickLine(ch, id) {
  const pool = LINES[ch.kind].slice();
  if (noun(id)) pool.push('The ' + noun(id) + ' denies everything.');
  if (id === 'prop-mug') pool.push('The mug denies everything.', 'The mug denies everything.');
  return LUMEN.pick(pool);
}
function found(ch, x, y) {
  ch.found = true; G.found++; G.roundFound++;
  const pts = 100 + Math.round(Math.max(0, G.time) * 3);
  G.score += pts;
  LUMEN.sfx('pop');
  addMark(ch, false);
  const id = ch.kind === 'cat' ? null : ch.ids[0], it = id ? getIt(id) : null;
  const text = pickLine(ch, id);
  if (ch.kind === 'cat') { G.gotCat = true; LUMEN.say(() => spots(ch)[0], text, { who: 'The cat', ms: 2600, tone: 'sass' }); }
  else if (ch.kind === 'swap') LUMEN.say(it, text, { who: nameOf(id), ms: 2600, tone: 'sass' });
  else if (ch.kind === 'gone') LUMEN.say(() => spots(ch)[0], text, { who: 'The empty cubby', ms: 2600, tone: 'sass' });
  else LUMEN.say(it, text, { who: ch.kind === 'prop' ? 'The ' + (noun(ch.to) || 'thing') : nameOf(id), ms: 2600, tone: 'sass', lift: 0.2 });
  floatText('+' + pts, x, y - 34);
  hud();
  if (G.roundFound === G.changes.length) endRound();
}
function wrong(x, y) {
  G.wrong++; G.time = Math.max(0, G.time - WRONG);
  LUMEN.sfx('bonk');
  const cross = LUMEN.el('span', { class: 'sp-cross', text: '✕' });
  cross.style.left = clamp(x, 13, R.cssW - 13) + 'px'; cross.style.top = clamp(y, 13, R.cssH - 13) + 'px';
  LUMEN.layer().append(cross); G.feedback.push({ node: cross, age: 0, float: false });
  floatText('−' + WRONG + ' s · ' + WRONG_LINE, x, y - 28);
  if (G.wrong >= 6 && !G.tapped) { G.tapped = true; LUMEN.stickers.award(...STICKERS.tap); }
  if (G.time === 0) endRound();
}
function tapAt(x, y) {
  if (G.phase !== 'find') return false;
  let best = null, bd = 1e9;
  for (const ch of G.changes) {
    if (ch.found) continue;
    for (const s of screenSpots(ch)) { const d = Math.hypot(s.x - x, s.y - y); if (d <= s.px && d < bd) { bd = d; best = ch; } }
  }
  if (best) found(best, x, y); else wrong(x, y);
  return true;
}
function endRound() {
  const missed = G.changes.filter((c) => !c.found);
  for (const c of missed) { c.missed = true; addMark(c, true); }
  if (!missed.length && G.changes.length) G.allRound = true;
  G.perRound.push([G.roundFound, G.changes.length]);
  const f = G.roundFound, n = G.changes.length;
  G.grid.push(f === n ? '🟩' : f > 0 ? '🟨' : '🟥');
  LUMEN.sfx(missed.length ? 'lose' : 'win');
  setPhase('reveal');
  if (!missed.length) LUMEN.toast(LUMEN.pick(['Spotted all of them. The shelf is sweating.', 'Every change caught. The cubbies are nervous.']));
}
function finishGame() {
  G.phase = 'done';
  const got = [];
  const give = (k) => { LUMEN.stickers.award(...STICKERS[k]); got.push(STICKERS[k][0]); };
  give('first');
  if (G.found === G.total && G.total) give('all');
  if (G.gotCat) give('cat');
  if (G.wrong >= 6) give('tap');
  const ratio = G.total ? G.found / G.total : 0;
  const key = G.wrong >= 6 && ratio < 0.7 ? 'tapper' : ratio >= 0.99 ? 'all' : ratio >= 0.65 ? 'most' : ratio >= 0.3 ? 'some' : 'few';
  const title = LUMEN.pick(TITLES[key], G.rnd), grid = G.grid.join('');
  G.api.end({
    score: G.score, unit: 'pts', won: ratio >= 0.5, grid, post: title + '\n' + grid,
    title, verdict: band(VERDICTS, ratio),
    stats: [['changes found', G.found + '/' + G.total], ['wrong taps', G.wrong], ['time left', Math.ceil(Math.max(0, G.time)) + 's']],
    stickers: got, delay: 500,
  });
}
function tick(dt) {
  for (let i = G.feedback.length - 1; i >= 0; i--) {
    const f = G.feedback[i]; f.age += dt;
    if (f.age >= 1.5) { f.node.remove(); G.feedback.splice(i, 1); continue; }
    f.node.style.opacity = String(Math.min(1, (1.5 - f.age) * 2.5));
    if (f.float) f.node.style.marginTop = -f.age * 15 + 'px';
  }
  const before = G.t;
  G.t += dt;
  const ph = G.phase;
  if (ph === 'intro') { if (G.t >= 3.0) { G.rule.remove(); G.rule = null; setPhase('look'); } }
  else if (ph === 'look') { if (G.t >= LOOK) setPhase('blink'); }
  else if (ph === 'blink') {
    if (before < BLINK / 2 && G.t >= BLINK / 2) G.t = BLINK / 2;
    const u = G.t / BLINK;
    lid(1 - Math.abs(2 * u - 1));
    if (u >= 0.5 && !G.applied) apply();
    if (u >= 1) { lid(0); setPhase('find'); }
  } else if (ph === 'find') {
    G.time -= dt;
    if (G.time <= 0) { G.time = 0; endRound(); }
  } else if (ph === 'reveal') {
    if (G.t >= (G.changes.some((c) => !c.found) ? 2 : 1.8)) {
      G.round++;
      if (G.round >= ROUNDS) finishGame(); else { setPhase('trans'); G.moved = false; }
    }
  } else if (ph === 'trans') {
    if (before < BLINK / 2 && G.t >= BLINK / 2) G.t = BLINK / 2;
    const u = G.t / BLINK;
    lid(1 - Math.abs(2 * u - 1));
    if (u >= 0.5 && !G.moved) { G.moved = true; undo(); LUMEN.hush(); setupRound(); }
    if (u >= 1) { lid(0); setPhase('look'); }
  }
  caption();
}

LUMEN.on('shelf', (dt) => {
  if (G.phase === 'off') return;
  if (!G.api.paused()) {
    tick(Math.min(dt, 0.3) * QAH.speed);
  }
  if (G.phase !== 'off' && G.phase !== 'done') { syncPlaques(); aimCam(); }
}, GID);
LUMEN.on('frame', () => { if (G.phase !== 'off') placeMarks(); }, GID);
LUMEN.on('pointer', (type, x, y) => { if (type === 'down') tapAt(x, y); }, GID);

// ───────────── register ─────────────
LUMEN.arcade.register({
  id: 'spot', name: 'What Changed?', icon: '👀', color: '#7BA7FF', unit: 'pts', daily: true,
  line: 'Look at the shelf. Blink. Find what the room did while you weren\'t looking.',
  start(api) {
    const seed = api.daily ? api.daily.seed : QAH.seed ?? (Math.random() * 4294967296) >>> 0;
    Object.assign(G, { api, seed, rnd: LUMEN.rng(seed ^ 0x5bd1e995), round: 0, score: 0, found: 0, total: 0, wrong: 0, perRound: [], grid: [], blockKey: null, applied: false, gotCat: false, tapped: false, allRound: false, changes: [], block: [], moved: false });
    LUMEN.companions(false);
    ensureDom();
    if (LUMEN.itemCells().length < 4) { G.phase = 'done'; api.end({ score: 0, unit: 'pts', won: false, title: 'I tried to spot the difference. There was no shelf to speak of.', verdict: 'Add some memories first. The room needs material.', delay: 300 }); return; }
    setupRound();
    setPhase('intro');
    G.rule = LUMEN.el('div', { class: 'sp-rule' }, LUMEN.el('strong', { text: 'Look. Blink. What changed?' }), LUMEN.el('em', { text: 'Tap everything that is different.' }));
    LUMEN.layer().append(G.rule);
  },
  stop() {
    resetPlaques(); slots.clear();
    G.phase = 'off'; G.applied = false; G.changes = []; G.block = [];
    LUMEN.hush();
    removeDom();
    LUMEN.cam.release(); LUMEN.companions(true);
  },
});

// rebuild safety: the block is stored by item id, so a resize just re-aims the camera on the next tick

// ───────────── QA ─────────────
Object.assign(QAH, {
  plan: (seed, daily = false) => {
    const rounds = []; let prev = null;
    for (let i = 0; i < ROUNDS; i++) { const b = planRound(seed, i, prev, daily); rounds.push(b); prev = b.key; }
    return rounds;
  },
  state: () => ({
    phase: G.phase, elapsed: G.t, round: G.round, applied: G.applied, time: +G.time.toFixed(2), score: G.score, found: G.found, total: G.total, wrong: G.wrong, roundFound: G.roundFound,
    grid: G.grid.join(''), block: G.block.slice(), changes: G.changes.map((c) => ({ kind: c.kind, ids: c.ids.slice(), found: c.found, missed: c.missed, to: c.to || null })),
    marks: G.marks ? G.marks.map((m) => m.node.dataset.mark) : [], lid: G.lidT ? G.lidT.style.height : null,
  }),
  frame: () => {
    const box = G.frame?.getBoundingClientRect();
    const cells = blockCells();
    return box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom,
      cols: [...new Set(cells.flatMap((c) => Array.from({ length: c.span }, (_, i) => c.c + i)))].length,
      rows: [...new Set(cells.map((c) => c.r))].length } : null;
  },
  spots: () => G.changes.map((c) => ({ kind: c.kind, found: c.found, at: screenSpots(c) })),
  rows: () => G.changes.map((c) => c.kind + ':' + c.ids.join('+') + (c.to ? '>' + c.to : '')).join('|'),
});
