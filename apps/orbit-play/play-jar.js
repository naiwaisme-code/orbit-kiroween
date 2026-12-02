// ORBIT Play · Arcade · Merge Jar
// A big glass jar stands on the stage. Aim and drop ornaments; two of the same that touch merge into the next, sillier one.
// key > mug > mitten > paper boat > seedling > donut > trophy > cake > a planet (allegedly). Two planets and the jar gives up (a win).
// The pile staying above the rim for 2 s ends the run. Physics is 2D circles in the jar's plane, on a fixed substep.
// Inspired by Suika Game, 2048 and the Chinese watermelon merge game. Seed: LUMEN.qa.jar.seed(n); a daily round uses api.daily.seed.
const { box, cyl, sph, tor, star, C, NONE, METAL, MATTE } = LUMEN.g;
const OWN = 'jar';
const W = 3.2, H = 3.8;                  // jar interior, cabinet units
const ZJ = 2.0;                          // the jar's plane (z)
const GRAV = 15, REST = 0.12, SUB = 4, OVER_SECS = 2;
const R0 = 0.15, RG = 1.22;              // radius of tier t = R0 * RG^t
const radius = (t) => R0 * Math.pow(RG, t);
const TOP = 8;                           // the planet
// emoji = the share grid and the ladder; pts = score for making one
const TIERS = [
  { id: 'key', prop: 'prop-key', name: 'a key', emoji: '🔑', hex: '#FFE08A', pts: 0, line: '' },
  { id: 'mug', prop: 'prop-mug', name: 'a mug', emoji: '☕', hex: '#CFE3FF', pts: 2, line: 'Two keys. One mug. Maths is hard.' },
  { id: 'mitten', prop: 'prop-mitten', name: 'a mitten', emoji: '🧤', hex: '#FFC0C8', pts: 4, line: 'A mitten. Its twin is somewhere else.' },
  { id: 'boat', prop: 'prop-boat', name: 'a paper boat', emoji: '⛵', hex: '#BDE6FF', pts: 7, line: 'A paper boat. The jar is now a harbour.' },
  { id: 'seedling', prop: 'prop-seedling', name: 'a seedling', emoji: '🌱', hex: '#C6F0CF', pts: 11, line: 'A seedling. Please do not water the jar.' },
  { id: 'donut', name: 'a donut', emoji: '🍩', hex: '#FFC4DE', pts: 16, line: 'A donut. Nobody asked. Everybody wanted.' },
  { id: 'trophy', name: 'a trophy', emoji: '🏆', hex: '#FFE9B0', pts: 22, line: 'A trophy for being good at jars.' },
  { id: 'cake', name: 'a cake', emoji: '🎂', hex: '#FFD3E0', pts: 29, line: 'A cake. It is the jar\u2019s birthday.' },
  { id: 'planet', name: 'a planet (allegedly)', emoji: '🪐', hex: '#BFD0FF', pts: 40, line: 'A planet. Allegedly. Nobody checked.' },
];
// title by the highest tier made
const TITLES = [
  'The jar is impressed anyway.', 'I made a mug out of keys.', 'I knitted a mitten out of mugs.', 'A paper boat. The jar is a harbour.',
  'I grew a seedling in a jar.', 'A donut happened. I regret nothing.', 'Trophy: Best at jars.', 'I baked a cake in a jar.', 'I made a planet. Allegedly.',
];
const SHELF_LINES = [
  'Dropped in a jar. Still opens nothing.',
  'I was made of keys? Nobody tells me anything.',
  'Born from mugs. Still alone.',
  'I came from mittens. I will not be taking questions.',
  'Grown in a jar. From boats. Science.',
];
const STICKERS = {
  first: ['jar-first', 'First Merge', '🫙', '#7FD0FF'],
  mug: ['jar-mug', 'Mug From Keys', '☕', '#6FB7FF'],
  seedling: ['jar-green', 'Seedling In A Jar', '🌱', '#55C48A'],
  planet: ['jar-planet', 'Allegedly A Planet', '🪐', '#9F86FF'],
};

let G = null;
let nextSeed = null, LAST = null;
const phoneMode = () => R.cssW < R.cssH;
const fyOf = () => LUMEN.floorY();
const YB = 0.25;                         // interior floor above the stage

LUMEN.style(`
.jr-ladder { position: absolute; left: 50%; bottom: calc(14px + var(--safe-b, 0px)); transform: translateX(-50%); display: flex; gap: 4px; padding: 6px 8px; border-radius: 99px; background: rgba(255,255,255,.72); backdrop-filter: blur(6px); box-shadow: 0 2px 10px rgba(80,60,160,.18); pointer-events: none; z-index: 3; }
.jr-ladder i { font-style: normal; width: 28px; height: 28px; display: grid; place-items: center; font-size: 17px; line-height: 1; border-radius: 50%; filter: grayscale(1); opacity: .32; transition: opacity .2s, transform .25s; }
.jr-ladder i.got { filter: none; opacity: 1; }
.jr-ladder i.top { transform: scale(1.25); background: #fff; box-shadow: 0 1px 6px rgba(80,60,160,.3); }
.jr-intro { top:27%; width:min(94vw,680px); }
.jr-intro span { font-size:clamp(30px,7vw,70px); }
.lumen-game-jar .lumen-shout { width:min(88vw,620px); padding:10px 14px; box-sizing:border-box; background:rgba(255,255,255,.93); border-radius:18px; }
.jr-intro em { display:inline-block; padding:4px 9px; border-radius:12px; background:#fff; }
.jr-finger { position:absolute; pointer-events:none!important; font-size:32px; transform:translate(-50%,-70%); }
.jr-finger i { display:block; font-style:normal; animation:jr-point .8s ease-in-out infinite alternate; }
@keyframes jr-point { to { transform:translateY(-7px) scale(1.1); } }
.jr-combo { position:absolute; left:50%; top:21%; transform:translateX(-50%); margin:0; padding:5px 14px; border-radius:20px; color:#2a2440; background:#ffe6a5; font-size:clamp(15px,2.5vw,24px); font-weight:850; box-shadow:0 3px 12px #39254830; pointer-events:none!important; }
.jr-combo[hidden], .jr-intro[hidden], .jr-finger[hidden] { display:none!important; }
@media (pointer:coarse), (max-width:600px) { .lumen-game-jar .lumen-hud button { min-width:44px; min-height:44px; } }
@media (max-height:520px) { .jr-intro { top:31%; } .jr-ladder { bottom:5px; } .jr-ladder i { width:20px; height:20px; font-size:14px; } }
@media (prefers-reduced-motion:reduce) { .jr-finger i { animation:none; } }
@media (max-width: 420px) { .jr-ladder { gap: 1px; padding: 4px 5px; } .jr-ladder i { width: 31px; height: 31px; } }
`);

// ───────────── tiers drawn with engine primitives and the Hi3D props ─────────────
function drawTier(t, x, y, z, r, time, tilt) {
  const T = TIERS[t], u = r * 1.8;
  const bz = Math.min(r, 0.3);
  if (t !== TOP) sph(x, y, z - 0.02, r * 0.97, r * 0.97, bz, C(T.hex, 0.85), NONE, NONE);
  if (T.prop) {
    const h = LUMEN.propHeight(T.prop) || 1, s = (r * 1.6) / h;
    LUMEN.drawPropAt(T.prop, x, y - r * 0.8, z + bz * 0.5, 0, s, tilt, 0);
    return;
  }
  switch (T.id) {
    case 'donut': LUMEN.g.charm('donut', x, y, z + bz * 0.6, r * 1.15, C('#FF78B4', 0.7), C('#FFC4DE', 0), 0.1, 0.2, 0.3); break;
    case 'trophy': {
      const b = y - r * 0.82, zz = z + bz * 0.5;
      box(x, b + u * 0.05, zz, u * 0.3, u * 0.05, u * 0.2, 0.03, C('#6A4CFF', 0.5), NONE, NONE);
      cyl(x, b + u * 0.22, zz, u * 0.07, u * 0.12, 0.02, 1, C('#FFD27F', 1), NONE, METAL);
      sph(x, b + u * 0.62, zz, u * 0.3, u * 0.28, u * 0.2, C('#FFD27F', 1), NONE, METAL);
      for (const sd of [-1, 1]) tor(x + sd * u * 0.33, b + u * 0.62, zz, u * 0.13, u * 0.035, C('#FFD27F', 1), METAL, 0, 0, 0);
      break;
    }
    case 'cake': {
      const b = y - r * 0.8, zz = z + bz * 0.5;
      cyl(x, b + u * 0.03, zz, u * 0.42, u * 0.03, 0.01, 1, C('#FFFFFF', 0.6));
      box(x, b + u * 0.24, zz, u * 0.34, u * 0.18, u * 0.25, 0.05, C('#FFE9C7', 0.2), NONE, NONE);
      box(x, b + u * 0.2, zz, u * 0.345, u * 0.04, u * 0.255, 0.02, C('#FF78B4', 0.3), NONE, NONE);
      box(x, b + u * 0.43, zz, u * 0.35, u * 0.05, u * 0.26, 0.03, C('#FFFFFF', 0.4), NONE, NONE);
      sph(x, b + u * 0.56, zz, u * 0.09, u * 0.09, u * 0.09, C('#FF3B5C', 0.9));
      break;
    }
    case 'planet': {
      sph(x, y, z, r * 0.78, r * 0.78, r * 0.78, C('#8FB0FF', 0.9), NONE, NONE);
      sph(x - r * 0.25, y + r * 0.2, z + r * 0.62, r * 0.28, r * 0.2, r * 0.12, C('#7BD88F', 0.6), NONE, NONE);
      sph(x + r * 0.3, y - r * 0.28, z + r * 0.6, r * 0.2, r * 0.16, r * 0.12, C('#FFD27F', 0.6), NONE, NONE);
      tor(x, y, z, r * 1.05, r * 0.07, C('#FFC0E0', 0.9), NONE, 1.25, 0, 0.35);
      sph(x + r * 0.95, y + r * 0.85, z, r * 0.09, r * 0.09, r * 0.09, C('#FFFFFF', 1), LUMEN.g.glow(0.8));   // a moon, allegedly
      break;
    }
  }
}

// ───────────── the sequence ─────────────
function tierAt(i) {
  while (G.seq.length <= i) {
    const v = G.pieceRng();
    G.seq.push(v < 0.34 ? 0 : v < 0.62 ? 1 : v < 0.82 ? 2 : v < 0.94 ? 3 : 4);
  }
  return G.seq[i];
}

// ───────────── physics ─────────────
function spawn(tier, x, y, vx, vy, extra) {
  const r = radius(tier);
  const p = { id: G.nid++, tier, x, y, vx: vx || 0, vy: vy || 0, r, m: r * r, age: 0, pop: -1, ...extra };
  G.pieces.push(p);
  return p;
}
function physics(h) {
  const ps = G.pieces, hw = W / 2;
  for (const p of ps) {
    p.vy -= GRAV * h;
    p.vx *= 1 - 0.25 * h; p.vy *= 1 - 0.1 * h;
    p.x += p.vx * h; p.y += p.vy * h;
    if (p.x - p.r < -hw) { p.x = -hw + p.r; if (p.vx < 0) p.vx = -p.vx * REST; }
    if (p.x + p.r > hw) { p.x = hw - p.r; if (p.vx > 0) p.vx = -p.vx * REST; }
    if (p.y - p.r < 0) { p.y = p.r; if (p.vy < 0) p.vy = -p.vy * REST; p.vx *= 1 - 7 * h; }
  }
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j];
      const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-4, nx = d2 ? dx / d : 0, ny = d2 ? dy / d : 1;
      const ia = 1 / a.m, ib = 1 / b.m, ov = (min - d) * 0.85;
      a.x -= nx * ov * ia / (ia + ib); a.y -= ny * ov * ia / (ia + ib);
      b.x += nx * ov * ib / (ia + ib); b.y += ny * ov * ib / (ia + ib);
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const j2 = -(1 + REST) * vn / (ia + ib);
        a.vx -= j2 * ia * nx; a.vy -= j2 * ia * ny; b.vx += j2 * ib * nx; b.vy += j2 * ib * ny;
        // a little rolling friction so a pile settles instead of shimmering
        const tx = -ny, ty = nx, vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty, f = vt * 0.06;
        a.vx += f * tx; a.vy += f * ty; b.vx -= f * tx; b.vy -= f * ty;
      }
    }
    for (const p of ps) { // walls again, so a squeeze cannot push anything out of the jar
      if (p.x - p.r < -hw) p.x = -hw + p.r;
      if (p.x + p.r > hw) p.x = hw - p.r;
      if (p.y - p.r < 0) p.y = p.r;
    }
  }
  for (const p of ps) { if (Math.hypot(p.vx, p.vy) < 0.06 && p.y - p.r < 0.02) { p.vx *= 0.8; p.vy *= 0.8; } }
}
function mergeTouching() {
  const ps = G.pieces, used = new Set();
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j];
    if (a.tier !== b.tier || a.inert || b.inert || used.has(a) || used.has(b) || a.age < 0.12 || b.age < 0.12) continue;
    if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + 0.015) continue;
    used.add(a); used.add(b);
    doMerge(a, b);
  }
  if (used.size) G.pieces = G.pieces.filter((p) => !used.has(p)).concat(G.born);
  G.born = [];
}
function burst(x, y, tier, n) {
  const col = TIERS[tier].hex;
  if (LUMEN.reduced()) n = Math.min(3, n);
  for (let k = 0; k < n && G.parts.length < 90; k++) {
    const a = (k / n) * Math.PI * 2 + G.rs() * 0.5, v = 1.2 + G.rs() * 1.6;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.8, life: 0.55 + G.rs() * 0.25, col });
  }
}
function doMerge(a, b) {
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, t = a.tier;
  G.merges++;
  const chainOf = (piece) => G.t - (piece.bornAt ?? -10) <= 0.6 ? piece.chain || 0 : 0;
  const chain = 1 + Math.max(chainOf(a), chainOf(b));
  if (chain >= 2) {
    G.combo.textContent = 'COMBO ×' + chain; G.combo.hidden = false;
    G.comboUntil = G.t + 0.95;
  }
  if (t >= TOP) {   // two planets: the jar gives up
    G.hi = TOP; G.made.add(TOP);
    G.score += 100; burst(x, y, TOP, 24); LUMEN.sfx('win');
    G.won = true; G.endAt = G.t + 0.9;
    return;
  }
  const n = t + 1;
  G.score += TIERS[n].pts;
  const p = { id: G.nid++, tier: n, x, y, vx: (a.vx + b.vx) / 2, vy: (a.vy + b.vy) / 2 + 0.3, r: radius(n), m: radius(n) ** 2, age: 0, pop: 0, bornAt: G.t, chain };
  G.born.push(p);
  burst(x, y, n, 8 + n);
  LUMEN.sfx('pop');
  G.hi = Math.max(n, G.hi);
  if (!G.made.has(n)) {
    G.made.add(n);
    const speaker = propLine(n, p);
    if (speaker !== 'jar') {
      const at = pieceAnchor(p, 0.18);
      if (at()) G.api.say(at, TIERS[n].line, { who: cap(TIERS[n].name), ms: 2400 });
    }
    if (n === 1) award(STICKERS.mug);
    if (n === 4) award(STICKERS.seedling);
    if (n === TOP) award(STICKERS.planet);
  }
  ladder(); hud();
}
function pieceAnchor(piece, lift) {
  const round = G;
  return () => {
    if (G !== round || !G.pieces.includes(piece) && !G.born.includes(piece)) return null;
    const point = [piece.x, fyOf() + YB + piece.y + piece.r + lift, ZJ];
    return LUMEN.onScreen(...point) ? point : null;
  };
}
function propLine(tier, piece) {
  const id = TIERS[tier].prop;
  if (!id || G.heard.has(id)) return;
  G.heard.add(id);
  const round = G, ornament = LUMEN.itemById(id);
  const shelf = () => {
    const point = G === round && LUMEN.itemById(id)?.ctr;
    return point && LUMEN.onScreen(...point, -6) ? point : null;
  };
  const speaker = shelf() ? 'shelf' : 'jar';
  const at = speaker === 'shelf' ? shelf : pieceAnchor(piece, 0);
  if (!at()) return;
  G.lastSpeaker = speaker;
  G.spoken.push(id);
  const who = ornament?.data?.title || cap(TIERS[tier].name.replace(/^an? /, ''));
  G.api.say(at, SHELF_LINES[tier], { who, ms: 3000, tone: 'sass' });
  return speaker;
}
function award([id, name, emoji, color]) {
  if (!LUMEN.stickers.has(id) && LUMEN.stickers.award(id, { name, emoji, color, from: 'Merge Jar' })) G.newStickers.push(id);
}
const cap = (s) => String(s).replace(/^./, (c) => c.toUpperCase());

// ───────────── game flow ─────────────
function dropNow() {
  if (!G || G.ended || G.won || G.cool > 0) return false;
  const t = tierAt(G.i), r = radius(t);
  const piece = spawn(t, G.aim, H + 0.55, 0, 0, { age: 0 });
  if (t === 0) propLine(0, piece);
  G.drops++; G.i++; G.cool = 0.35;
  clampAim();
  LUMEN.sfx('place');
  hud();
  return true;
}
function clampAim() { const r = radius(tierAt(G.i)); G.aim = Math.max(-W / 2 + r, Math.min(W / 2 - r, G.aim)); }
function hud() {
  if (!G) return;
  G.api.hud({ score: G.score, next: TIERS[tierAt(G.i + 1)].emoji + ' ' + cap(TIERS[tierAt(G.i + 1)].name.replace(/^an? /, '')), merges: G.merges });
}
function ladder() {
  if (!G || !G.lad) return;
  [...G.lad.children].forEach((c, k) => { c.classList.toggle('got', k <= G.hi && G.hi > 0 || k === 0); c.classList.toggle('top', k === G.hi && G.hi > 0); });
}
function finish(won) {
  if (!G || G.ended) return;
  G.ended = true;
  const hi = G.hi, over = !won;
  award(STICKERS.first);
  const stickers = G.newStickers.slice();
  const title = TITLES[hi];
  const verdict = won ? 'Two planets met in a jar. The jar is now a rumour.'
    : G.made.has(1) ? 'The jar is full. The jar was always going to be full.' : 'Keys everywhere. Not one mug. The jar is disappointed.';
  // no spoilers: the ladder of what you made, climbed from the key, then a boom if the jar overflowed
  const grid = TIERS.slice(0, hi + 1).map((x) => x.emoji).join('') + (over ? '💥' : '');
  const mm = Math.floor(G.t / 60) + ':' + String(Math.floor(G.t) % 60).padStart(2, '0');
  LAST = { won, score: G.score, hi, merges: G.merges, time: G.t, grid, stickers: stickers.slice(), over, title, verdict, made: [...G.made] };
  LUMEN.shout(over ? 'The jar is full.' : 'The jar has given up.', { sub: over ? 'Pile above the line for two seconds.' : 'Two planets. Nobody warned it.', ms: 2300 });
  G.api.end({
    score: G.score, unit: 'pts', won, title, verdict,
    stats: [['best thing', TIERS[hi].name.replace(/^an? /, '')], ['merges', G.merges], ['time', mm]],
    stickers, grid, post: title + '\n' + grid, delay: 2450,
  });
}
function step(dt) {
  G.t += dt;
  if (G.cool > 0) G.cool -= dt;
  G.aim += G.dir * 3.2 * dt;
  clampAim();
  const h = dt / SUB;
  for (let s = 0; s < SUB; s++) { physics(h); mergeTouching(); }
  for (const p of G.pieces) { p.age += dt; if (p.pop >= 0) p.pop += dt; }
  for (const q of G.parts) { q.vy -= 5 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
  G.parts = G.parts.filter((q) => q.life > 0);
  // the rim rule: a settled piece sticking above the rim for 2 s ends the run
  const over = G.pieces.some((p) => p.age > 1 && p.y + p.r > H);
  G.over = over ? G.over + dt : 0;
  if (!G.combo.hidden && G.t > G.comboUntil) G.combo.hidden = true;
  if (!G.ended && G.endAt && G.t >= G.endAt) finish(true);
  else if (!G.ended && !G.won && G.over >= OVER_SECS) finish(false);
}

// ───────────── input ─────────────
function unitAt(sx) {
  const y = fyOf() + YB + H + 0.55, a = LUMEN.toScreen(0, y, ZJ);
  return a.ok ? (sx - a.x) / LUMEN.pxPerUnit(a.w) : G.aim;
}
let pressed = false;
LUMEN.on('pointer', (type, x, y, event) => {
  if (!G || G.ended || event?.isPrimary === false) return;
  if (event) G.touch = event.pointerType === 'touch';
  if (type === 'down') { pressed = true; G.aim = unitAt(x); clampAim(); }
  else if (type === 'move') { if (pressed || !G.touch) { G.aim = unitAt(x); clampAim(); } }
  else if (type === 'up') { if (pressed) { G.aim = unitAt(x); clampAim(); dropNow(); } pressed = false; }
  else if (type === 'cancel') pressed = false;
}, OWN);
LUMEN.on('key', (type, key) => {
  if (!G || G.ended) return;
  const k = key.toLowerCase();
  if (type === 'up') { if (k === 'arrowleft' || k === 'a') G.dir = G.dir < 0 ? 0 : G.dir; if (k === 'arrowright' || k === 'd') G.dir = G.dir > 0 ? 0 : G.dir; return; }
  if (k === 'arrowleft' || k === 'a') { G.dir = -1; G.aim -= 0.2; clampAim(); }
  else if (k === 'arrowright' || k === 'd') { G.dir = 1; G.aim += 0.2; clampAim(); }
  else if (k === ' ' || k === 'enter' || k === 'arrowdown' || k === 's') dropNow();
}, OWN);

// ───────────── camera, frame, drawing ─────────────
function aimCam(snap) {
  const y = fyOf(), short = R.cssH < 520;
  const focal = R.cssH / (2 * Math.tan(CAM.fov / 2));
  const width = Math.max(120, Math.min(R.cssW * 0.87, 650));
  const height = Math.max(120, R.cssH - (short ? 86 : 150));
  const dist = Math.max(focal * (W + 0.5) / width, focal * (H + 1.3) / height) + ZJ;
  LUMEN.cam.set(0, y + 2.7, dist, 0, 0.3);
  CAM.g.shiftX = 0; CAM.g.shiftY = phoneMode() ? -0.02 : 0.03;
  if (snap) { LUMEN.cam.snap(); SC.pitch = 0.3; SC.yaw = 0; CAM.shiftX = CAM.g.shiftX; CAM.shiftY = CAM.g.shiftY; }
}
LUMEN.on('shelf', (dt) => {
  if (!G) return;
  const viewport = R.cssW + ',' + R.cssH;
  aimCam(viewport !== G.viewport); G.viewport = viewport;
  if (G.api.paused()) return;
  if (G.intro) {
    if (!G.manual && performance.now() >= G.introUntil) { G.intro.remove(); G.finger.remove(); G.intro = G.finger = null; }
    else {
      const at = LUMEN.toScreen(0, fyOf() + YB + H + 0.3, ZJ);
      G.finger.style.left = at.x + 'px';
      G.finger.style.top = Math.max(at.y, G.intro.getBoundingClientRect().bottom + 36) + 'px';
    }
  }
  if (G.manual) return;
  // The accumulator makes contacts independent of frame rate; a resize only changes the projection.
  G.remainder += dt;
  while (G && !G.ended && G.remainder >= 1 / 60) { G.remainder -= 1 / 60; step(1 / 60); }
}, OWN);

function drawJar(fy) {
  const yb = fy + YB, hw = W / 2, hz = 0.5, glass = C('#A9DCEB', 0.95), pale = C('#E3F7FB', 0.7), shine = LUMEN.g.glow(0.45);
  box(0, fy + 0.12, ZJ, hw + 0.24, 0.13, hz + 0.08, 0.07, C('#BFE9F5', 0.9));                     // thick glass base
  box(0, yb + H / 2, ZJ - hz, hw, H / 2, 0.04, 0.02, pale);                                         // back pane
  for (const s of [-1, 1]) {
    box(s * (hw + 0.07), yb + H / 2 + 0.02, ZJ, 0.07, H / 2 + 0.04, hz, 0.04, glass);               // side walls
    box(s * (hw + 0.07), yb + H / 2, ZJ + hz + 0.01, 0.022, H / 2 - 0.2, 0.012, 0.01, C('#FFFFFF', 1), NONE, NONE);   // front edge highlight
    box(s * (hw + 0.07), yb + H + 0.07, ZJ, 0.115, 0.045, hz + 0.02, 0.03, C('#FFFFFF', 1), shine);  // rim highlight
  }
  box(0, yb + H + 0.07, ZJ + hz + 0.01, hw + 0.19, 0.03, 0.02, 0.015, C('#FFFFFF', 1), shine);        // front lip
  for (const [x0, h0, rz] of [[-hw * 0.55, 0.9, 0.5], [-hw * 0.25, 0.4, 0.5], [hw * 0.62, 0.6, 0.5]]) box(x0, yb + H * 0.62, ZJ - hz + 0.05, 0.03, h0, 0.012, 0.01, C('#FFFFFF', 1), LUMEN.g.glow(0.3), NONE, 0, 0, rz);   // glints on the back pane
  // the rim line: the pile must not stay above it
  const warn = G ? Math.min(1, G.over / OVER_SECS) : 0, blink = warn > 0 && !LUMEN.reduced() ? 0.5 + 0.5 * Math.sin(G.t * 14) : 0;
  box(0, yb + H, ZJ + 0.3, hw, 0.012, 0.012, 0.006, C(warn > 0 ? '#FF4D6D' : '#FFFFFF', 0.4), LUMEN.g.glow(warn > 0 ? 0.6 + 0.8 * blink : 0.25));
}
LUMEN.on('emit', () => {
  if (!G) return;
  const fy = fyOf(), yb = fy + YB, z = ZJ, t = G.t;
  EP = null;
  drawJar(fy);
  for (const p of G.pieces) {
    const k = p.pop >= 0 && p.pop < 0.35 ? p.pop / 0.35 : 1;
    const sc = LUMEN.reduced() ? 1 : p.pop >= 0 && p.pop < 0.35 ? 0.55 + 0.45 * k + 0.28 * Math.sin(Math.PI * k) : 1;
    drawTier(p.tier, p.x, yb + p.y, z, p.r * sc, t, Math.max(-0.4, Math.min(0.4, p.vx * 0.08)));
  }
  for (const q of G.parts) sph(q.x, yb + q.y, z + 0.3, 0.05, 0.05, 0.05, C(q.col, 1), LUMEN.g.glow(0.5));
  if (G.ended) return;
  // the piece in hand, hanging above the rim, with a guide line down to what it would land on
  if (G.cool <= 0) {
    const ht = tierAt(G.i), hr = radius(ht);
    let landing = hr;
    for (const p of G.pieces) {
      const dx = p.x - G.aim, reach = hr + p.r;
      if (Math.abs(dx) < reach) landing = Math.max(landing, p.y + Math.sqrt(reach * reach - dx * dx));
    }
    const top = H + 0.55 - hr, floor = landing - hr;
    for (let yy = top - 0.08; yy > floor + 0.04; yy -= 0.15) {
      sph(G.aim, yb + yy, z, 0.024, 0.024, 0.024, C('#FFFFFF', 0.7), LUMEN.g.glow(0.35));
    }
    drawTier(ht, G.aim, yb + H + 0.55, z, hr, t, 0);
  }
  const nt = tierAt(G.i + 1), nr = radius(nt) * 0.55, hr = radius(tierAt(G.i));
  const side = G.aim > 0 ? -1 : 1;
  drawTier(nt, G.aim + side * (hr + nr + 0.13), yb + H + 0.7, z, nr, t, 0);
}, OWN);

// ───────────── the game ─────────────
LUMEN.arcade.register({
  id: 'jar', name: 'Merge Jar', icon: '🫙', color: '#7FD0FF', unit: 'pts', better: 'high', daily: true,
  line: 'Drop ornaments in a jar. Two the same become something sillier. Do not let the pile pass the rim.',
  start(api) {
    const seed = api.daily ? api.daily.seed >>> 0 : nextSeed !== null ? nextSeed : (Date.now() ^ 0x2545f491) >>> 0;
    nextSeed = null; LAST = null; pressed = false;
    const lad = LUMEN.el('div', { class: 'jr-ladder', 'aria-label': 'Merge ladder' }, TIERS.map((x) => LUMEN.el('i', { text: x.emoji, title: x.name })));
    const intro = LUMEN.el('div', { class: 'lumen-shout jr-intro on', role: 'status' },
      LUMEN.el('span', { text: 'Drop. Match. Merge.' }), LUMEN.el('em', { text: 'Two the same make something sillier.' }));
    const finger = LUMEN.el('div', { class: 'jr-finger', 'aria-hidden': 'true' }, LUMEN.el('i', { text: '👆' }));
    const combo = LUMEN.el('div', { class: 'jr-combo', role: 'status' }); combo.hidden = true;
    LUMEN.layer().append(lad, intro, finger, combo);
    G = { api, seed, remainder: 0, pieces: [], born: [], parts: [], seq: [], pieceRng: LUMEN.rng(seed ^ 0x9e3779b9), rs: LUMEN.rng(seed ^ 0x4c172b91), nid: 1, t: 0, i: 0, aim: 0, dir: 0, cool: 0.3, score: 0, merges: 0, drops: 0, hi: 0, over: 0, ended: false, won: false, endAt: 0, made: new Set(), heard: new Set(), spoken: [], newStickers: [], intro, finger, introUntil: performance.now() + 3000, combo, comboUntil: 0, lad, touch: false };
    LUMEN.companions(false);
    aimCam(true);
    ladder(); hud();
  },
  stop() {
    for (const node of [G?.lad, G?.intro, G?.finger, G?.combo]) node?.remove();
    G = null; pressed = false;
  },
});

// ───────────── QA helpers ─────────────
LUMEN.qa.jar = {
  manual(on) {
    if (!G || !!G.manual === !!on) return;
    if (G.intro) {
      if (on) G.introLeft = Math.max(0, G.introUntil - performance.now());
      else G.introUntil = performance.now() + G.introLeft;
    }
    G.manual = !!on;
  },
  seed(n) { nextSeed = n >>> 0; return nextSeed; },
  last() { return LAST; },
  state() {
    if (!G) return null;
    const fy = fyOf(), yb = fy + YB, dy = yb + H + 0.55;
    const a = { ...LUMEN.toScreen(0, dy, ZJ) };
    const ppu = LUMEN.pxPerUnit(a.w);
    const scr = (p) => { const s = LUMEN.toScreen(p.x, yb + p.y, ZJ); return { sx: s.x, sy: s.y, rpx: p.r * ppu }; };
    return {
      seed: G.seed, ended: G.ended, t: G.t, score: G.score, merges: G.merges, drops: G.drops, hi: G.hi, over: G.over, aim: G.aim, cool: G.cool,
      held: tierAt(G.i), next: tierAt(G.i + 1), order: Array.from({ length: 12 }, (_, k) => tierAt(k)), W, H, daily: api2(),
      px0: a.x, ppu, dropY: a.y, made: [...G.made], spoken: G.spoken.slice(), lastSpeaker: G.lastSpeaker || null, combo: G.combo.hidden ? '' : G.combo.textContent, vw: R.cssW, vh: R.cssH, ladder: !!G.lad && G.lad.children.length,
      pieces: G.pieces.map((p) => ({ id: p.id, tier: p.tier, x: p.x, y: p.y, r: p.r, speed: Math.hypot(p.vx, p.vy), ...scr(p) })),
    };
  },
  aim(x) { if (G) { G.aim = x; clampAim(); } },
  drop() { return dropNow(); },
  setNext(t) { if (G) { G.seq[G.i] = t; hud(); } },
  spawn(t, x, y, vx, vy) { return G ? spawn(t, x, y, vx, vy, { age: 0.2 }).id : null; },
  // a pile that must overflow: lots of pieces dropped in from above
  fill(n) { if (!G) return; for (let k = 0; k < n; k++) spawn(2 + (k % 5), (G.rs() - 0.5) * (W - 0.6), 1 + (k % 14) * 0.45, 0, 0, { age: 0.2, inert: true }); },
  step(sec) { if (!G) return; let left = sec; while (left > 1e-6 && G && !G.ended) { const s = Math.min(left, 1 / 60); step(s); left -= s; } },
  win() { if (G) { G.hi = TOP; finish(true); } },
  lose() { if (G) finish(false); },
};
function api2() { return G.api.daily ? { ...G.api.daily } : null; }
