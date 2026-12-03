// ORBIT Play · Arcade · Put It Back
// A heap of messy ornaments on the stage. Tap a free piece (nothing on top of it) and it hops into a 7-slot tray.
// Three of a kind fly back into the cabinet. Tray full = lose. Heap empty = win.
// The heap is generated from a solved order (see deal()), so every deal can be cleared. Seed: LUMEN.qa.match.seed(n).
const { box, cyl, sph, tor, star, C, NONE, METAL, M4 } = LUMEN.g;
const OWN = 'match';
const N_PIECES = 36, TRAY = 7;

// kind: how a piece looks and what it says. `prop` = one of the five Hi3D models, `tall` = height relative to the others.
const KINDS = [
  { id: 'boat', sym: '▲', plate: 'round', prop: 'prop-boat', tall: 0.7, hex: '#7FD0FF', say: ['Sails nowhere. Perfect.', 'Dry at last.'] },
  { id: 'key', sym: '●', plate: 'square', prop: 'prop-key', tall: 1, hex: '#FFC83D', say: ['The key to nothing, back with the nothing.', 'Finally. A lock.'] },
  { id: 'mitten', sym: '♥', plate: 'diamond', prop: 'prop-mitten', tall: 0.95, hex: '#FF6F7D', say: ['Reunited. I have questions.', 'We were never lost. You were.'] },
  { id: 'mug', sym: '■', plate: 'round', prop: 'prop-mug', tall: 0.8, hex: '#BFD8FF', say: ['I was comfortable down there.', 'I am not chipped. I am vintage.'] },
  { id: 'seedling', sym: '✚', plate: 'square', prop: 'prop-seedling', tall: 1, hex: '#7BD88F', say: ['I was doing fine, honestly.', 'Please do not water the cabinet.'] },
  { id: 'trophy', sym: '★', plate: 'diamond', hex: '#FFD27F', say: ['Took you long enough.', 'Nobody asked who won.'] },
  { id: 'star', sym: '◆', plate: 'round', hex: '#FFC83D', say: ['Finally. A stage.', 'Dim the lights. I am arriving.'] },
  { id: 'donut', sym: '○', plate: 'square', hex: '#FF78B4', say: ['I am not a snack. I am a shelf item.', 'Do not look at the hole.'] },
  { id: 'cake', sym: '✿', plate: 'diamond', hex: '#FFB3C8', say: ['Do not look at the cake. The cake is fine.', 'Still fresh. Do not ask.'] },
];
// ways to lose, one line each (the tray fills with seven different things / with pairs only / after every helper is spent)
const LOSE = {
  mixed: { title: 'Seven slots, seven opinions.', verdict: (n) => 'The tray filled with seven different things. The cabinet is not angry. It is taking notes. ' + n + ' pieces made it home.', shout: 'The cabinet is judging you.', sub: 'Seven slots. Zero ideas.' },
  pairs: { title: 'So many pairs. So few triples.', verdict: (n) => 'Two of this, two of that, and a tray with no vacancy. ' + n + ' pieces made it home. The pairs are still dating.', shout: 'Pairs. Only pairs.', sub: 'Nobody told the mitten about triples.' },
  spent: { title: 'I used every helper and still lost.', verdict: (n) => 'Shake, Second Thoughts, and a lot of hope. ' + n + ' pieces made it home. The heap is unmoved.', shout: 'The helpers have left.', sub: 'They took the good chair.' },
};
const UNDER = ['Something is sitting on me.', 'Not yet.', 'I am under a mitten.', 'Dig me out later.', 'It is dark and I like it.'];
const HELPERS = { shake: { name: 'Shake the Heap', uses: 2 }, undo: { name: 'Second Thoughts', uses: 3 } };

let G = null;                       // the current run
const BOUNCE = new Map();           // item id -> start time (cabinet ornaments that did a little bounce)
let nextSeed = null;
let LAST = null;                    // QA: how the last run ended
const DIMMED = new Map();           // prop id -> model copy with darker colours
const PCOMP = { id: 'prop', walk: 0, ph: 0, h: 1 };
const MM = M4.create();
const tint = (hex, k) => (k ? mixHex(hex, '#8E8AAE', k) : hex);
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const phoneMode = () => R.cssW < R.cssH;

LUMEN.style(`
.mt-badge { position: absolute; left: 0; top: 0; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; display: grid; place-items: center; font: 800 13px/1 system-ui, sans-serif; color: #3b3560; background: #fff; box-shadow: 0 1px 4px rgba(60, 40, 120, .35); pointer-events: none; z-index: 2; }
.mt-badge.dim { opacity: .45; }
.mt-helpers { position: absolute; left: 50%; bottom: calc(14px + var(--safe-b, 0px)); transform: translateX(-50%); display: flex; gap: 10px; z-index: 3; }
.mt-helpers button { font-weight: 800; font-size: 13.5px; padding: 10px 16px; min-height: 44px; }
.mt-helpers button b { margin-left: 8px; padding: 1px 8px; border-radius: 99px; background: #f0effa; font-variant-numeric: tabular-nums; }
.mt-helpers button:disabled { opacity: .45; }
`);

// ───────────── layout and deal ─────────────
function params() {
  return phoneMode()
    ? { gs: 0.82, nx: 5, nz: 4, zc: 1.7, sp: 0.64, zt: 3.45, fy: 0.9, dist: 12.6, pitch: 0.62 }
    : { gs: 0.92, nx: 8, nz: 3, zc: 1.95, sp: 0.92, zt: 4.0, fy: 0.5, dist: 12.5, pitch: 0.78 };
}
function covers(a, b, gs) {      // does piece a (higher layer) sit on top of piece b
  return a.layer > b.layer && Math.hypot(a.x - b.x, a.z - b.z) < gs * 0.8;
}
// slots of a messy three-layer pile
function makeSlots(r, P) {
  const out = [], { gs, nx, nz, zc } = P;
  const layerDefs = [[nx, nz, 0, 0], [nx - 1, nz - 1, 0.5, 0.5], [nx - 2, nz - 1, 1, 0.5]];
  layerDefs.forEach(([cx, cz, ox, oz], layer) => {
    for (let i = 0; i < cx; i++) for (let j = 0; j < cz; j++) {
      out.push({ layer, x: (i + ox - (nx - 1) / 2 + (layer === 2 ? 0 : 0)) * gs + (r() - 0.5) * gs * 0.22, z: zc + (j + oz - (nz - 1) / 2) * gs * 0.92 + (r() - 0.5) * gs * 0.2, yaw: (r() - 0.5) * 2.4, tilt: (r() - 0.5) * 0.35 });
    }
  });
  // trim to the piece count: only ever drop pieces from upper layers so the base stays full
  let list = out;
  while (list.length < N_PIECES) list.push({ layer: 1, x: (r() - 0.5) * (nx - 1) * gs, z: zc + (r() - 0.5) * (nz - 1) * gs * 0.9, yaw: (r() - 0.5) * 2.4, tilt: (r() - 0.5) * 0.35 });
  while (list.length > N_PIECES) {
    const up = list.map((s, i) => [s, i]).filter(([s]) => s.layer > 0);
    const drop = up[Math.floor(r() * up.length)][1];
    list = list.filter((_, i) => i !== drop);
  }
  return list;
}
// a removal order that is legal (every pick is free when it is taken) over the given pieces
function solvedOrder(pieces, r, P) {
  const rest = pieces.slice(), order = [];
  while (rest.length) {
    const free = rest.filter((p) => !rest.some((q) => q !== p && covers(q, p, P.gs)));
    const p = free[Math.floor(r() * free.length)];
    order.push(p); rest.splice(rest.indexOf(p), 1);
  }
  return order;
}
// Deal kinds so the solved order is a run of triples: taking the pieces in that order always clears the tray.
function deal(seed) {
  const P = params(), r = LUMEN.rng(seed);
  const slots = makeSlots(r, P);
  const pieces = slots.map((s, i) => ({ i, ...s, kind: 0, mode: 'heap', pos: [0, 0, 0], hop: null, fly: null, scale: 1, landed: true }));
  const seq = [];
  const bag = LUMEN.shuffle(KINDS.map((_, k) => k), r);
  for (let t = 0; t < N_PIECES / 3; t++) { const k = t < bag.length ? bag[t] : Math.floor(r() * KINDS.length); seq.push(k, k, k); }
  const order = solvedOrder(pieces, r, P);
  order.forEach((p, n) => { p.kind = seq[n]; });
  return { pieces, plan: order.map((p) => p.i), seed, P };
}
// Shake the Heap: re-deal the kinds of what is left (same pieces, new neighbours). Still solvable: tray kinds are completed first.
function redeal() {
  const r = LUMEN.rng(LUMEN.hash(String(G.seed) + ':' + G.shakes));
  const heap = G.pieces.filter((p) => p.mode === 'heap');
  const counts = KINDS.map(() => 0);
  for (const p of heap) counts[p.kind]++;
  const seq = [];
  const inTray = KINDS.map(() => 0);
  for (const p of G.tray) inTray[p.kind]++;
  inTray.forEach((c, k) => { if (c % 3) { for (let j = 0; j < 3 - (c % 3); j++) { seq.push(k); counts[k]--; } } });
  const triples = [];
  counts.forEach((c, k) => { for (let j = 0; j < Math.floor(c / 3); j++) triples.push(k); });
  for (const k of LUMEN.shuffle(triples, r)) seq.push(k, k, k);
  const order = solvedOrder(heap, r, G.P);
  order.forEach((p, n) => { p.kind = seq[n]; });
  G.plan = order.map((p) => p.i);
}

// ───────────── state ─────────────
function homeOf(p) { return [G.cx + p.x, p.layer * G.P.gs * 0.3, p.z]; }
function slotPos(n) { return [(n - (TRAY - 1) / 2) * G.P.sp, 0.1, G.P.zt]; }
function floorY() { return LUMEN.floorY(); }
function isFree(p) {
  if (p.mode !== 'heap') return false;
  for (const q of G.pieces) if (q.mode === 'heap' && q !== p && covers(q, p, G.P.gs)) return false;
  return true;
}
function snapshot() { return { pieces: G.pieces.map((p) => [p.group ? 'gone' : p.mode, p.kind]), tray: G.tray.map((p) => p.i), placed: G.placed, plan: G.plan.slice() }; }
function restore(s) {
  G.pieces.forEach((p, n) => { p.mode = s.pieces[n][0]; p.group = false; p.kind = s.pieces[n][1]; p.hop = null; p.fly = null; p.scale = 1; p.landed = true; if (p.mode === 'heap') p.pos = homeOf(p); });
  G.tray = s.tray.map((i) => G.pieces[i]);
  G.tray.forEach((p, n) => { p.pos = slotPos(n); });
  G.placed = s.placed; G.plan = s.plan; G.groups = [];
}

function cabinetTarget(kind) {
  const K = KINDS[kind], cells = LUMEN.cells();
  const vis = (c) => LUMEN.onScreen(...LUMEN.cellMid(c), -10);
  let cell = null;
  if (K.prop) { const it = LUMEN.itemById(K.prop); if (it && it.cell && vis(it.cell)) cell = it.cell; }
  if (!cell) {
    const seen = cells.filter(vis);
    const low = Math.max(-1, ...seen.map((c) => c.r));
    const pool = seen.filter((c) => c.r >= low - 1 && c.kind === 'item' && c.it);
    const any = pool.length ? pool : seen;
    if (any.length) cell = any[kind % any.length];
  }
  if (cell) return { mid: LUMEN.cellMid(cell), id: cell.it && cell.it.data ? cell.it.data.id : null, cell };
  return { mid: [0, floorY() + 3, 0.6], id: null };
}

function say(p, text, ms) {
  LUMEN.say(() => { const a = [p.pos[0], p.pos[1] + floorY() + G.P.gs * 0.9, p.pos[2]]; return a; }, text, { who: cap(KINDS[p.kind].prop ? LUMEN.itemById(KINDS[p.kind].prop)?.data?.title || KINDS[p.kind].id : KINDS[p.kind].id), ms: ms || 2200, tone: 'sass' });
}
const trayPairs = () => { const c = {}; G.tray.forEach((q) => { c[q.kind] = (c[q.kind] || 0) + 1; }); return Object.values(c).filter((v) => v >= 2).length; };
const cap = (s) => String(s).replace(/^./, (c) => c.toUpperCase());

function hud() {
  if (!G) return;
  const left = G.pieces.filter((p) => p.mode === 'heap').length + G.tray.length;
  const t = Math.floor(G.time);
  G.api.hud({ left, time: Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), tray: G.tray.length + '/' + TRAY });
  G.btns.shake.querySelector('b').textContent = G.uses.shake;
  G.btns.undo.querySelector('b').textContent = G.uses.undo;
  G.btns.shake.disabled = !G.uses.shake || G.ended;
  G.btns.undo.disabled = !G.uses.undo || !G.history.length || G.ended;
}

// ───────────── actions ─────────────
function pick(p) {
  if (!G || G.ended || !p || p.mode !== 'heap') return false;
  if (!isFree(p)) return false;
  G.history.push(snapshot());
  if (G.history.length > 12) G.history.shift();
  const same = G.tray.filter((q) => q.kind === p.kind);
  // sit next to the others of its kind
  let at = G.tray.length;
  if (same.length) at = G.tray.indexOf(same[same.length - 1]) + 1;
  G.tray.splice(at, 0, p);
  p.mode = 'tray'; p.landed = false;
  p.hop = { t: 0, from: p.pos.slice() };
  LUMEN.sfx('pop');
  if (G.tray.filter((q) => q.kind === p.kind).length >= 3) {
    const trio = G.tray.filter((q) => q.kind === p.kind).slice(0, 3);
    // the third piece hops into the slot it would have had; the slots free up right away
    const slotOf = new Map(trio.map((q) => [q, G.tray.indexOf(q)]));
    G.tray = G.tray.filter((q) => !trio.includes(q));
    G.groups.push({ kind: p.kind, pieces: trio, slotOf, at: G.time + 0.45, sayer: trio[1] });
    G.placed += 3;
    trio.forEach((q) => { q.group = true; if (q === p) q.hop.slot = slotOf.get(q); });
    G.tray.forEach((q, n) => { q.target = slotPos(n); });
  } else if (G.tray.length >= TRAY) {
    G.lost = G.time + 0.7;
  }
  hud();
  return true;
}
function undo() {
  if (!G || G.ended || !G.uses.undo || !G.history.length) return false;
  G.uses.undo--; G.usedHelper = true;
  restore(G.history.pop());
  G.lost = 0;
  LUMEN.sfx('squeak');
  LUMEN.toast('Second thoughts accepted.');
  hud();
  return true;
}
function shake() {
  if (!G || G.ended || !G.uses.shake) return false;
  G.uses.shake--; G.shakes++; G.usedHelper = true;
  redeal();
  G.shaking = 0.7;
  LUMEN.sfx('boing');
  const heapP = G.pieces.filter((p) => p.mode === 'heap');
  if (heapP.length) say(LUMEN.pick(heapP), LUMEN.pick(['Everyone out of position.', 'I was sorted. Now I am a rumour.', 'Rude.']), 2000);
  hud();
  return true;
}

function finish(won, why) {
  if (!G || G.ended) return;
  G.ended = true;
  const n = G.placed;
  const bonus = won ? Math.max(0, Math.round((150 - G.time) * 2)) : 0;
  const score = n * 10 + bonus;
  const stickers = [];
  if (won) {
    if (LUMEN.stickers.award('match-tidy', { name: 'First tidy room', emoji: '🧹', color: '#7BD88F', from: 'Put It Back' })) stickers.push('match-tidy');
    else if (LUMEN.stickers.has('match-tidy')) stickers.push('match-tidy');
    if (!G.usedHelper) { LUMEN.stickers.award('match-solo', { name: 'No helpers. Show-off.', emoji: '🙌', color: '#FF9A76', from: 'Put It Back' }); stickers.push('match-solo'); }
  } else {
    LUMEN.stickers.award('match-judged', { name: 'Judged by furniture', emoji: '🧐', color: '#9F86FF', from: 'Put It Back' }); stickers.push('match-judged');
  }
  const mm = Math.floor(G.time / 60) + ':' + String(Math.floor(G.time) % 60).padStart(2, '0');
  const helpers = HELPERS.shake.uses + HELPERS.undo.uses - G.uses.shake - G.uses.undo;
  const cause = won ? null : why || (!G.uses.shake && !G.uses.undo ? 'spent' : trayPairs() >= 2 ? 'pairs' : 'mixed');
  const L = cause ? LOSE[cause] : null;
  // no spoilers: one basket per three triples put back, a yellow square per helper, a red one for a loss
  const grid = '🧺'.repeat(Math.floor(n / 9)) + '🟨'.repeat(helpers) + (won ? '' : '🟥');
  LAST = { won, score, placed: n, time: G.time, stickers: stickers.slice(), usedHelper: G.usedHelper, cause, grid };
  if (L) LUMEN.shout(L.shout, { sub: L.sub, ms: 1300 });
  G.api.end({
    score, unit: 'pts', won,
    title: won ? 'The room is tidy. Allegedly.' : L.title,
    verdict: won ? 'Every ornament is back in a cubby. The cabinet has nothing to say. It is thinking.' : L.verdict(n),
    stats: [['put back', n + '/' + N_PIECES], ['time', mm], ['helpers used', helpers]],
    stickers, grid,
  });
}

// ───────────── simulation (fixed timestep) ─────────────
function step(dt) {
  const slow = LUMEN.reduced() ? 0.35 : 1;
  G.time += dt;
  if (G.shaking > 0) G.shaking -= dt;
  const shk = G.shaking > 0 && !LUMEN.reduced() ? Math.sin(G.time * 55) * 0.05 * (G.shaking / 0.7) : 0;
  for (const p of G.pieces) {
    if (p.mode === 'heap') {
      const h = homeOf(p);
      p.pos = [h[0] + shk * (1 + (p.i % 3)), h[1], h[2] + shk * 0.6];
    } else if (p.mode === 'tray') {
      const idx = G.tray.indexOf(p);
      const tgt = p.hop && p.hop.slot !== undefined ? slotPos(p.hop.slot) : idx >= 0 ? slotPos(idx) : p.pos;
      if (p.hop) {
        p.hop.t += dt / (0.36 * slow);
        const k = Math.min(1, p.hop.t), e = LUMEN.ease.out(k);
        const q = lerp3(p.hop.from, tgt, e);
        q[1] += Math.sin(Math.PI * k) * 0.9;
        p.pos = q;
        if (k >= 1) { p.hop = null; p.landed = true; LUMEN.sfx('place'); }
      } else if (!p.fly) {
        const f = 1 - Math.exp(-14 * dt);
        p.pos = lerp3(p.pos, tgt, f);
      }
    }
    if (p.fly) {
      const f = p.fly;
      if (f.wait > 0) { f.wait -= dt; continue; }
      f.t += dt / (0.62 * slow);
      const k = Math.min(1, f.t), e = LUMEN.ease.inOut(k);
      const q = lerp3(f.from, f.to, e);
      q[1] += Math.sin(Math.PI * k) * 1.6;
      p.pos = q; p.scale = 1 - 0.35 * e;
      if (k >= 1) {
        p.fly = null; p.mode = 'gone';
        LUMEN.sfx('place');
        if (f.id) { BOUNCE.set(f.id, G.time); G.bounced++; }
        if (f.sayer) { const K = KINDS[p.kind]; say({ kind: p.kind, pos: [f.to[0], f.to[1] - floorY() - 0.3, f.to[2]] }, K.say[Math.floor(G.rngSay() * K.say.length)], 2300); }
      }
    }
  }
  // clear groups once all three have landed
  for (const g of G.groups.slice()) {
    if (g.started) continue;
    if (G.time >= g.at && g.pieces.every((q) => q.landed)) {
      g.started = true;
      const tg = cabinetTarget(g.kind);
      g.pieces.forEach((q, n) => {
        const to = [tg.mid[0] + (n - 1) * 0.12, tg.mid[1] - floorY(), tg.mid[2] + 0.05];
        q.fly = { t: 0, wait: n * 0.07, from: q.pos.slice(), to, id: n === 1 ? tg.id : null, sayer: n === 1 };
      });
    }
  }
  G.groups = G.groups.filter((g) => !g.pieces.every((q) => q.mode === 'gone'));
  // win / lose
  const heapLeft = G.pieces.some((p) => p.mode === 'heap');
  if (!G.ended && G.lost && G.time >= G.lost) finish(false);
  else if (!G.ended && !heapLeft && !G.tray.length && !G.groups.length && G.pieces.every((p) => p.mode === 'gone')) finish(true);
  // bot
  if (G.bot && !G.ended) {
    G.botT -= dt;
    if (G.botT <= 0) { G.botT = 0.28; botStep(); }
  }
  G.hudT -= dt;
  if (G.hudT <= 0) { G.hudT = 0.25; hud(); }
}
function botStep() {
  let target = null;
  for (const i of G.plan) { const p = G.pieces[i]; if (p.mode === 'heap') { target = p; break; } }
  if (!target || !isFree(target)) target = G.pieces.find(isFree) || null;
  if (target) pick(target);
}

// ───────────── input ─────────────
function screenOf(p) {
  const s = LUMEN.toScreen(p.pos[0], floorY() + p.pos[1] + G.P.gs * 0.3, p.pos[2]);
  return s.ok ? { x: s.x, y: s.y, r: Math.max(LUMEN.pxPerUnit(s.w) * G.P.gs * 0.5, 22), vis: LUMEN.pxPerUnit(s.w) * G.P.gs * 0.78 } : null;
}
function hitTest(x, y) {
  let best = null;
  for (const p of G.pieces) {
    if (p.mode !== 'heap') continue;
    const s = screenOf(p);
    if (!s) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d > s.r) continue;
    if (!best || p.layer > best.p.layer || (p.layer === best.p.layer && (p.z > best.p.z || (p.z === best.p.z && d < best.d)))) best = { p, d };
  }
  return best && best.p;
}
function tapAt(x, y) {
  if (!G || G.ended) return;
  const p = hitTest(x, y);
  if (!p) return;
  if (isFree(p)) { G.focusI = -1; pick(p); }
  else {
    p.nope = G.time;
    LUMEN.sfx('bonk');
    say(p, LUMEN.pick(UNDER), 1600);
  }
}
LUMEN.on('pointer', (type, x, y) => { if (type === 'down') tapAt(x, y); }, OWN);
LUMEN.on('key', (type, key) => {
  if (!G || type !== 'down' || G.ended) return;
  const free = G.pieces.filter(isFree).sort((a, b) => b.layer - a.layer || a.x - b.x || a.z - b.z);
  const k = key.toLowerCase(), cur = free.findIndex((p) => p.i === G.focusI);
  if (k === 'z' || k === 'u') undo();
  else if (k === 'h' || k === 's') shake();
  else if (!free.length) return;
  else if (k === 'arrowright' || k === 'arrowdown' || k === 'tab') G.focusI = free[(cur + 1) % free.length].i;
  else if (k === 'arrowleft' || k === 'arrowup') G.focusI = free[(cur - 1 + free.length) % free.length].i;
  else if ((k === 'enter' || k === ' ') && cur >= 0) { pick(free[cur]); G.focusI = -1; }
}, OWN);

// ───────────── camera, frame, drawing ─────────────
function aimCam(snap) {
  const P = G.P, y = floorY();
  LUMEN.cam.set(0, y + P.fy, P.dist, 0, P.pitch);
  CAM.g.shiftX = 0; CAM.g.shiftY = phoneMode() ? -0.08 : 0.02;
  if (snap) { LUMEN.cam.snap(); SC.pitch = P.pitch; SC.yaw = 0; CAM.shiftX = CAM.g.shiftX; CAM.shiftY = CAM.g.shiftY; }
}
LUMEN.on('shelf', (dt) => {
  if (!G) return;
  if (G.P.phone !== phoneMode()) { /* the window changed shape: keep the deal, re-aim */ }
  aimCam(false);
  if (G.api.paused()) return;
  let left = dt;
  while (left > 1e-6 && G && !G.ended) { const s = LUMEN.stepDt(left); step(s); left -= s; }
}, OWN);

// a small symbol badge on every piece still in the heap (DOM, so it stays crisp)
LUMEN.on('frame', () => {
  if (!G) return;
  for (const p of G.pieces) {
    const show = p.mode === 'heap' && !G.ended;
    const s = show ? screenOf(p) : null;
    if (!s) { if (p.badge) p.badge.style.display = 'none'; continue; }
    if (!p.badge) { p.badge = LUMEN.el('div', { class: 'mt-badge' }); LUMEN.layer().append(p.badge); }
    const b = p.badge, d = !isFree(p);
    if (b.dataset.k !== String(p.kind)) { b.textContent = KINDS[p.kind].sym; b.dataset.k = String(p.kind); }
    b.classList.toggle('dim', d);
    b.style.display = '';
    b.style.transform = 'translate(' + (s.x + s.r * 0.55).toFixed(1) + 'px,' + (s.y + s.r * 0.6).toFixed(1) + 'px)';
  }
}, OWN);

LUMEN.on('place', (it) => {
  if (!G || !it.data) return null;
  const t0 = BOUNCE.get(it.data.id);
  if (t0 === undefined) return null;
  const age = G.time - t0;
  if (age > 1.3) { BOUNCE.delete(it.data.id); return null; }
  const d = Math.exp(-age * 4.5);
  return [0, Math.abs(Math.sin(age * 12)) * 0.35 * d, 0, Math.sin(age * 22) * 0.1 * d, 0];
}, OWN);

function dimModel(id) {
  let m = DIMMED.get(id);
  if (m) return m;
  const base = LUMEN.prop(id);
  if (!base) return null;
  m = Object.create(base);
  // covered pieces sink into the shelf's lavender shadow instead of going brown
  m.prims = base.prims.map((p) => { const q = Object.create(p); q.base = [p.base[0] * 0.5 + 0.05, p.base[1] * 0.5 + 0.05, p.base[2] * 0.6 + 0.12, p.base[3]]; return q; });
  DIMMED.set(id, m);
  return m;
}
function drawPiece(p, x, y, z, u, dim, bob) {
  const K = KINDS[p.kind], yaw = p.yaw, d = dim ? 0.55 : 0;
  const sx = Math.sin(yaw), cx = Math.cos(yaw);
  const at = (dx, dz) => [x + dx * cx + dz * sx, z - dx * sx + dz * cx];
  if (K.prop) {
    const s = (u * K.tall) / (LUMEN.propHeight(K.prop) || 1);
    if (dim) { const m = dimModel(K.prop); if (m) { M4.trs(MM, x, y, z, 0, yaw, p.tilt, s, s, s); queueGlb(m, MM, PCOMP); } }
    else LUMEN.drawPropAt(K.prop, x, y, z, yaw, s, p.tilt, 0);
    return;
  }
  const col = (hex, g) => C(tint(hex, d), g);
  switch (K.id) {
    case 'trophy': {
      box(x, y + u * 0.05, z, u * 0.3, u * 0.05, u * 0.3, 0.03, col('#6A4CFF', 0.5), NONE, NONE, 0, yaw, 0);
      cyl(x, y + u * 0.22, z, u * 0.07, u * 0.12, 0.02, 1, col('#FFD27F', 1), NONE, METAL);
      sph(x, y + u * 0.62, z, u * 0.3, u * 0.28, u * 0.3, col('#FFD27F', 1), NONE, METAL);
      for (const s of [-1, 1]) { const [hx, hz] = at(s * u * 0.33, 0); tor(hx, y + u * 0.62, hz, u * 0.13, u * 0.035, col('#FFD27F', 1), METAL, 0, yaw + Math.PI / 2, Math.PI / 2); }
      break;
    }
    case 'cake': {
      cyl(x, y + u * 0.03, z, u * 0.42, u * 0.03, 0.01, 1, col('#FFFFFF', 0.6));
      box(x, y + u * 0.24, z, u * 0.34, u * 0.18, u * 0.27, 0.05, col('#FFE9C7', 0.2), NONE, NONE, 0, yaw, 0);
      box(x, y + u * 0.2, z, u * 0.345, u * 0.04, u * 0.275, 0.02, col('#FF78B4', 0.3), NONE, NONE, 0, yaw, 0);
      box(x, y + u * 0.43, z, u * 0.35, u * 0.05, u * 0.28, 0.03, col('#FFFFFF', 0.4), NONE, NONE, 0, yaw, 0);
      sph(x, y + u * 0.56, z, u * 0.09, u * 0.09, u * 0.09, col('#FF3B5C', 0.9));
      break;
    }
    case 'star': LUMEN.g.charm('star', x, y + u * 0.5 + bob, z, u * 0.5, col('#FFC83D', 0.8), col('#FFE9A0', 0), 0.2 + yaw * 0.3, yaw, 0.3); break;
    case 'donut': LUMEN.g.charm('donut', x, y + u * 0.46 + bob, z, u * 0.55, col('#FF78B4', 0.7), col('#FFC4DE', 0), 0.1, yaw, 0.3); break;
  }
}
const hexOf = (k) => KINDS[k].hex;

LUMEN.on('emit', () => {
  if (!G) return;
  const fy = floorY(), P = G.P, gs = P.gs, t = G.time;
  EP = null;
  // the tray: a little cabinet row along the stage front
  const tw = TRAY * P.sp, zt = P.zt, alarm = G.tray.length >= TRAY - 1 ? 0.5 + 0.5 * Math.sin(t * 9) : 0;
  box(0, fy + 0.04, zt, tw / 2 + 0.12, 0.06, P.sp * 0.55, 0.04, C('#E9E4FA', 0.5));
  box(0, fy + P.sp * 0.16, zt - P.sp * 0.5, tw / 2 + 0.12, P.sp * 0.16, 0.05, 0.03, C(alarm > 0.6 ? '#FFC2CF' : '#D9D4EC', 0.4));
  for (let i = 0; i <= TRAY; i++) box((i - TRAY / 2) * P.sp, fy + P.sp * 0.1, zt, 0.03, P.sp * 0.1, P.sp * 0.5, 0.015, C('#C2BBDF', 0.45));
  for (let i = 0; i < TRAY; i++) {
    const sp = slotPos(i), filled = G.tray[i];
    cyl(sp[0], fy + 0.1, sp[2], P.sp * 0.34, 0.012, 0.005, 1, filled ? C('#FFFFFF', 0.6) : C('#C9C3E6', 0.3));
  }
  // the heap
  const focusP = G.focusI >= 0 ? G.pieces[G.focusI] : null;
  for (const p of G.pieces) {
    if (p.mode === 'gone') continue;
    const inTray = p.mode === 'tray';
    const free = p.mode === 'heap' && isFree(p);
    const dim = p.mode === 'heap' && !free;
    const wob = p.nope !== undefined && t - p.nope < 0.35 ? Math.sin((t - p.nope) * 50) * 0.05 : 0;
    const bob = free && !LUMEN.reduced() ? Math.sin(t * 2.2 + p.i) * 0.015 : 0;
    const u = (inTray || p.fly ? P.sp * 0.85 : gs * 0.78) * p.scale * (p.fly && p.fly.t > 0 ? 1 : 1);
    const x = p.pos[0] + wob, y = fy + p.pos[1] + bob, z = p.pos[2];
    if (p.mode === 'heap') {
      // the plate under a piece has a shape per kind (round / square / diamond), so colour is never the only clue
      const pc = C(dim ? mixHex(hexOf(p.kind), '#8E8AAE', 0.65) : mixHex(hexOf(p.kind), '#FFFFFF', 0.55), dim ? 0.2 : 0.5), pl = KINDS[p.kind].plate;
      if (pl === 'round') cyl(x, y + 0.04, z, gs * 0.42, 0.04, 0.02, 1, pc, NONE, NONE);
      else box(x, y + 0.04, z, gs * (pl === 'square' ? 0.38 : 0.36), 0.04, gs * (pl === 'square' ? 0.38 : 0.36), 0.05, pc, NONE, NONE, 0, pl === 'square' ? 0 : Math.PI / 4, 0);
    }
    drawPiece(p, x, y + (p.mode === 'heap' ? 0.1 : 0), z, u, dim, bob);
    if (focusP === p) tor(x, y + 0.1, z, gs * 0.5, 0.035, C('#FF78B4', 1), LUMEN.g.glow(1.1));
  }
}, OWN);

// ───────────── the game ─────────────
LUMEN.arcade.register({
  id: 'match', name: 'Put It Back', icon: '🧺', daily: true, color: '#7BD88F', unit: 'pts', better: 'high',
  line: 'A heap of ornaments left lying around. Three of the same go back in the cabinet.',
  start(api) {
    const seed = api.daily ? api.daily.seed >>> 0 : nextSeed !== null ? nextSeed : (Date.now() ^ 0x5bd1e995) >>> 0;
    nextSeed = null; LAST = null;
    const d = deal(seed);
    const rs = LUMEN.rng(seed ^ 77);
    const btn = (key, label) => LUMEN.el('button', { class: 'pill glass', type: 'button', title: HELPERS[key].name, on: { click: () => (key === 'shake' ? shake() : undo()) } }, LUMEN.el('span', { text: label }), LUMEN.el('b', { text: String(HELPERS[key].uses) }));
    const btns = { shake: btn('shake', HELPERS.shake.name), undo: btn('undo', HELPERS.undo.name) };
    const bar = LUMEN.el('div', { class: 'mt-helpers' }, btns.shake, btns.undo);
    LUMEN.layer().append(bar);
    G = { api, seed, P: d.P, pieces: d.pieces, plan: d.plan, tray: [], groups: [], history: [], time: 0, placed: 0, uses: { shake: HELPERS.shake.uses, undo: HELPERS.undo.uses }, shakes: 0, bounced: 0, shaking: 0, usedHelper: false, ended: false, lost: 0, bot: false, botT: 0, hudT: 0, focusI: -1, cx: 0, bar, btns, rngSay: rs };
    G.P.phone = phoneMode();
    for (const p of G.pieces) p.pos = homeOf(p);
    LUMEN.companions(false);
    aimCam(true);
    hud();
    LUMEN.shout('👆 Match 3', { sub: 'Tap free pieces. Seven slots.', ms: 3000 });
    setTimeout(() => { if (G && G.pieces.length) { const f = G.pieces.filter(isFree); if (f.length) say(LUMEN.pick(f), 'Pick me. Gently.', 2000); } }, 3200);
  },
  stop() {
    if (G && G.bar) G.bar.remove();
    if (G) for (const p of G.pieces) if (p.badge) p.badge.remove();
    BOUNCE.clear();
    G = null;
  },
});

// ───────────── QA helpers ─────────────
LUMEN.qa.match = {
  seed(n) { nextSeed = n >>> 0; return nextSeed; },
  state() {
    if (!G) return null;
    return {
      seed: G.seed, ended: G.ended, time: G.time, placed: G.placed, uses: { ...G.uses }, lost: !!G.lost,
      tray: G.tray.map((p) => p.kind), trayLen: G.tray.length, left: G.pieces.filter((p) => p.mode === 'heap').length,
      groups: G.groups.length, bounces: G.bounced, vw: R.cssW, vh: R.cssH,
      slots: Array.from({ length: TRAY }, (_, i) => { const sp = slotPos(i), s = LUMEN.toScreen(sp[0], floorY() + 0.2, sp[2]); return { x: s.x, y: s.y, r: LUMEN.pxPerUnit(s.w) * G.P.sp * 0.45 }; }),
      pieces: G.pieces.map((p) => { const s = p.mode === 'heap' ? screenOf(p) : null; return { i: p.i, kind: p.kind, layer: p.layer, mode: p.mode, free: isFree(p), x: s ? s.x : 0, y: s ? s.y : 0, r: s ? s.r : 0, vis: s ? s.vis : 0 }; }),
      kinds: KINDS.length, daily: G.api.daily ? { ...G.api.daily } : null, badges: G.pieces.filter((p) => p.badge && p.badge.style.display !== 'none').length, shape: KINDS.map((k) => k.plate + k.sym), heap: G.pieces.map((p) => p.kind).join(''), counts: KINDS.map((_, k) => G.pieces.filter((p) => p.kind === k).length),
    };
  },
  plan() { return G ? G.plan.slice() : null; },
  last() { return LAST; },
  pick(i) { return G ? pick(G.pieces[i]) : false; },
  shake() { return shake(); },
  undo() { return undo(); },
  step(sec) { if (!G) return; let left = sec; while (left > 1e-6 && !G.ended) { const s = Math.min(left, 1 / 30); step(s); left -= s; } },
  // bot(): play the solved order on the normal clock. bot(true): play it all at once (no waiting).
  bot(fast) {
    if (!G) return false;
    if (!fast) { G.bot = true; return true; }
    let guard = 0;
    while (G && !G.ended && guard++ < 2000) { botStep(); LUMEN.qa.match.step(0.6); }
    return true;
  },
  win() { if (G) { for (const p of G.pieces) { p.mode = 'gone'; } G.tray = []; G.placed = N_PIECES; finish(true); } },
  lose(why) { if (G) { G.placed = Math.max(G.placed, 0); finish(false, why); } },
};
