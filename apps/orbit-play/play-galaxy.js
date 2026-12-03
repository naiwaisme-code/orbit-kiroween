// ORBIT Play · Feature 3 · Galaxy bumps: drag memories together in the galaxy; same kind merge into a bigger planet, mixed bumps make absurd combo names.
// Drag a bubble (grab hook) → it follows the pointer on a camera-facing plane. Drop on the same orbit = merge, on another orbit = bump.
// Merges live in this module by data id and are re-applied every frame (galaxyItem), so a world rebuild keeps them.
const L = LUMEN;
const { star, box, C, NONE, MATTE } = L.g;
const GLOW = [1.5, 0, 0, 9];

// ───────────── copy ─────────────
const SMALL = new Set(['a', 'an', 'the', 'of', 'to', 'at', 'in', 'on', 'for', 'and', 'but', 'with', 'from', 'my', 'is', 'or']);
const PREP = new Set(['of', 'on', 'at', 'in', 'under', 'for', 'with', 'from', 'to', 'just']);
const tc = (s) => String(s).trim().split(/\s+/).map((w, i) => (i && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
const NOUN = {
  'prop-mug': 'Mug', 'prop-key': 'Key', 'prop-mitten': 'Mitten', 'prop-boat': 'Boat', 'prop-seedling': 'Seedling',
  'lumi-weather': 'Weather Station', 'moon-mail': 'Mail', 'bloom-garden': 'Garden', 'moon-echo': 'Echo', 'pocket-atlas': 'Atlas',
  'slow-market': 'Corner Store', independent: 'Designer', 'studio-intern': 'Intern', 'nova-gold': 'Trophy', 'orbit-silver': 'Award',
  'bloom-selection': 'Installation', 'product-design': 'Design', 'creative-code': 'Code', 'three-d': 'Shader', 'motion-story': 'Story',
  'design-system': 'Design System', college: 'Degree', workshop: 'Workshop', 'gift-box': 'Gift', 'gift-cake': 'Cake', 'gift-gacha': 'Capsule Machine',
  'mem-rooftop': 'Rooftop', 'mem-dorm': 'Dorm', 'mem-bike': 'Bike', 'mem-courtyard': 'Backyard', 'mem-latenight': 'Feedback',
  'mem-letter': 'Letter', 'mem-exhibit': 'Exhibit', 'mem-graduation': 'Graduation', 'mem-capsule': 'Time Capsule', 'mem-lake': 'Sunrise',
};
function noun(d) {
  if (NOUN[d.id]) return NOUN[d.id];
  const ws = String(d.title || 'Thing').replace(/[^A-Za-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  let cut = ws.findIndex((w, i) => i > 0 && PREP.has(w.toLowerCase()));
  if (cut < 1) cut = ws.length;
  const head = ws.slice(0, cut).filter((w) => w.length > 2 || /\d/.test(w));
  return tc(head[head.length - 1] || ws[0] || 'Thing');
}
const short = (d) => { const t = tc(d.title || 'Thing'); return t.length <= 26 ? t : 'The ' + noun(d); };
const plural = (n) => (/(s|x|sh|ch|o)$/i.test(n) ? n + 'es' : /[^aeiou]y$/i.test(n) ? n.slice(0, -1) + 'ies' : n + 's');

const MERGE2 = ['The Mega ${N}', '${S}: Deluxe Edition', 'Two ${P}, One Plan', '${N} 2: The Merge', 'Twice the ${N}, Half the Room', '${S}, Now With Extra ${N}', 'Big ${N} Energy', 'The ${N} Twins (Unrelated)'];
const MERGE3 = ['Three ${P} in a Trench Coat', 'The ${N} Trio (Unplugged)', '${N}, ${N}, ${N}: A Trilogy', 'The ${N} Committee', 'Triple ${N}, Hold the Mayo'];
const MERGE4 = ['${N} Convention (${k} Attending)', 'The ${N} Union, Local ${k}', '${S}: The Whole Saga', 'A Suspicious Amount of ${P}', 'Planet ${N}', 'The ${N} Pile'];
const MERGEALL = ['All the ${P}, All at Once', 'The Entire ${N} Department', 'Everything ${N}', 'Peak ${N}'];
const MERGE_SPECIAL = {
  'prop-key': ['Two Keys, Still No Door', 'Key Ring of Doom'],
  'prop-mug': ['The Mega Mug', 'Enamel Mug: Deluxe Edition', 'Mug Shot (Several)'],
  'prop-mitten': ['A Pair of Mittens (Finally)', 'Mitten Mittens'],
  'prop-boat': ['The Paper Fleet', 'Two Boats, Zero Water'],
  'prop-seedling': ['The Seedling Gang', 'Tiny Forest, Big Plans'],
};
const BUMP = [
  'The ${nA} to the ${nB}', '${tA}, but Soggy', '${nA} Echo feat. ${tB}', 'An Emotional Support ${nA}', '${nA} vs ${nB}: The Rematch',
  '${tA} Meets ${tB} (Awkward)', '${nB}-Flavoured ${nA}', 'Please Do Not Feed the ${nA} to the ${nB}', 'Who Let the ${nA} Meet the ${nB}',
  '${tA}: The ${nB} Story', 'My ${nA} Has Opinions About the ${nB}', '${nB} Hotel (${nA} Welcome)', 'The ${nA}-${nB} Incident',
  'Two Strangers, One ${nA}', '${nA}, ${nB}, and a Lawyer', 'Part ${nA}, Part ${nB}, All Chaos', 'Season 2: ${tB} Returns to the ${nA}',
  '${nB} Gets Hit by the ${nA}', 'Dear ${nA}, Please Stop Dating the ${nB}', 'Moist ${nA}, Dry ${nB}', 'The ${nA} Ate the ${nB}',
];
const fill = (tpl, v) => tpl.replace(/\$\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));

// ───────────── state (by data id, survives rebuilds) ─────────────
const ST = new Map();        // id → { off, vel, base, k, c, age, amp }
const groups = new Map();    // main id → { main, members: [ids], name }
const owner = new Map();     // member id → main id
const qa = { speed: 1, lastShout: '', tapMs: 450, merges: 0, bumps: 0, splits: 0, bangs: 0, lastBump: null, lastMerge: null };
let demo = null, demoRan = false, coach = null, bb = null, restored = false, hoverId = null, wasIn = false;
const kb = { on: false, focus: null, hold: null };
let drag = null, cand = null, pend = null, nameN = 0;
const sparks = [];
let lastT = 0;

const S = (id) => { let s = ST.get(id); if (!s) { s = { off: [0, 0, 0], vel: [0, 0, 0], base: [0, 0, 0], k: 9, c: 6, age: 9, amp: 0 }; ST.set(id, s); } return s; };
const inGalaxy = () => SCENE.name === 'galaxy';
const byId = (id) => L.itemById(id);
const growth = (n) => Math.min(1.9, 1 + 0.32 * Math.pow(n - 1, 0.8));
const rngFor = (...a) => L.rng(L.hash(a.join('|') + ':' + (nameN++)));

function mergeName(g, whole) {
  const it = byId(g.main), d = it.data, N = noun(d), k = g.members.length;
  const v = { N, P: plural(N), S: short(d), k };
  const r = rngFor(g.main, k);
  const pool = [];
  if (whole) pool.push(...MERGEALL);
  else if (k === 2) pool.push(...(MERGE_SPECIAL[g.main] || []), ...MERGE2);
  else if (k === 3) pool.push(...MERGE3);
  else pool.push(...MERGE4);
  // a name that is not the one it already has
  const names = pool.map((t) => fill(t, v)).filter((n) => n !== g.name);
  return L.pick(names, r);
}
function bumpName(a, b) {
  const v = { nA: noun(a.data), nB: noun(b.data), tA: short(a.data), tB: short(b.data) };
  const r = rngFor(a.data.id, b.data.id);
  const names = BUMP.map((t) => fill(t, v)).filter((n) => n !== (qa.lastBump && qa.lastBump.name));
  return L.pick(names, r);
}

// ───────────── effects ─────────────
function burst(p, n, hues, speed = 2.6, show = null) {
  if (ENV.reduced) return;
  const r = L.rng(Math.floor(WORLD.t * 977) + sparks.length);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, e = (r() - 0.3) * 2.2, sp = speed * (0.4 + r());
    sparks.push({ p: [p[0], p[1], p[2]], v: [Math.cos(a) * sp, e * sp * 0.8, Math.sin(a) * sp], life: 0, max: 0.7 + r() * 0.6, s: 0.11 + r() * 0.12, col: hues[i % hues.length], show });
  }
  while (sparks.length > 160) sparks.shift();
}
const CONFETTI = ['#FFD27F', '#FF6FA8', '#7FD6FF', '#B5F0A8', '#C9A8FF', '#FFFFFF'];
function confetti(p, n, speed = 3.4, show = null) {
  if (ENV.reduced) return;
  const r = L.rng(Math.floor(WORLD.t * 631) + sparks.length + 5);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, e = 0.2 + r() * 1.2, sp = speed * (0.4 + r());
    sparks.push({ p: [p[0], p[1], p[2]], v: [Math.cos(a) * sp, e * sp, Math.sin(a) * sp], life: 0, max: 1.4 + r() * 1.2, s: 0.06 + r() * 0.07, col: C(CONFETTI[i % CONFETTI.length], 0.6), conf: r() < 0.6, show });
  }
  while (sparks.length > 360) sparks.shift();
}
let HUES = null;
const hues = () => HUES || (HUES = { merge: [C('#FFD27F', 0.6), C('#FF9ACB', 0.6), C('#FFFFFF', 0.6)], bump: [C('#7FD6FF', 0.6), C('#FF6FA8', 0.6), C('#FFE27F', 0.6)] });
function pulse(id, amp) { const s = S(id); s.age = 0; s.amp = ENV.reduced ? 0 : amp; }
function sayAt(fn, text, who, ms) { L.say(fn, text, { who, ms: ms || 3000, lift: 0.9 }); }

// ───────────── operations ─────────────
function canMerge(a, b) { return a && b && a !== b && a.si === b.si && !a.orbit.room && !b.orbit.room; }

const totalOf = (si) => WORLD.items.filter((x) => x.si === si && !x.orbit.room).length;
const isWhole = (g) => { const m = byId(g.main), t = m ? totalOf(m.si) : 0; return t > 1 && g.members.length >= t; };
const fullOrbits = () => new Set([...groups.values()].filter((g) => !g.demo && isWhole(g)).map((g) => byId(g.main).si));

// merges persist by data id (shortcut: one saved list, written on every change; ids that no longer exist are dropped on restore)
function save() {
  const records = [...groups.values()].filter((g) => !g.demo).map(({ main, members, name }) => ({ main, members: members.slice(), name }));
  if (records.length) L.store.set('galaxy.merges', records);
  else L.store.del('galaxy.merges');
}
function restore() {
  if (restored || !WORLD.items.length) return;
  restored = true;
  const list = L.store.get('galaxy.merges', []);
  if (!Array.isArray(list)) { save(); return; }
  for (const r of list) {
    if (!r || !Array.isArray(r.members)) continue;
    const items = [...new Set(r.members)].map(byId).filter((it) => it && !it.orbit.room && !owner.has(it.data.id));
    const primary = items.find((it) => it.data.id === r.main) || items[items.length - 1];
    if (!primary) continue;
    const ids = items.filter((it) => it.si === primary.si).map((it) => it.data.id);
    if (ids.length < 2) continue;
    const g = { main: primary.data.id, members: ids, name: '' };
    g.name = typeof r.name === 'string' && r.name.length > 2 && r.name.length < 90 ? r.name : mergeName(g, isWhole(g));
    groups.set(g.main, g);
    for (const id of ids) owner.set(id, g.main);
  }
  save();
}
function awardOnce(id, info) { if (!L.stickers.has(id)) L.stickers.award(id, info); }

function merge(idA, idB, opt) {
  const demoMerge = !!(opt && opt.demo);
  if (!demoMerge && demo) abortDemo();
  const a = byId(idA), b = byId(idB);
  if (!canMerge(a, b)) return false;
  const mA = owner.get(idA) || idA, mB = owner.get(idB) || idB;
  if (mA === mB) return false;
  const before = fullOrbits().size;
  const members = [...(groups.get(mA) ? groups.get(mA).members : [mA]), ...(groups.get(mB) ? groups.get(mB).members : [mB])];
  groups.delete(mA); groups.delete(mB);
  const g = { main: mB, members, name: '', demo: demoMerge };
  groups.set(mB, g);
  for (const m of members) owner.set(m, mB);
  const whole = !demoMerge && isWhole(g);
  g.name = mergeName(g, whole);
  const main = byId(mB);
  burst(main.pos, 26, hues().merge);
  pulse(mB, 0.4);
  L.sfx('coin'); setTimeout(() => L.sfx('pop'), 120);
  if (demoMerge) { qa.demoMerges = (qa.demoMerges || 0) + 1; sayAt(() => { const m = byId(mB); return m ? m.pos : null; }, g.name, 'x2', 2600); return g.name; }
  qa.merges++; qa.lastMerge = { main: mB, members: members.slice(), name: g.name };
  sayAt(() => { const m = byId(mB); return m ? m.pos : null; }, g.name, 'x' + members.length, 3200);
  awardOnce('planet-builder', { name: 'Planet Builder (Unlicensed)', emoji: '🪐', color: '#9b72ff', from: 'Galaxy' });
  if (whole) {
    awardOnce('big-bang-small-room', { name: 'Big Bang, Small Room', emoji: '💥', color: '#FF6FA8', from: 'Galaxy' });
    const egg = fullOrbits().size === 3 && before < 3 ? 2 : 1;
    if (egg === 2) awardOnce('galaxy-band', { name: 'Opening Act', emoji: '🕶️', color: '#9F86FF', from: 'Galaxy' });
    bigBang(mB, egg);
  }
  save();
  return g.name;
}

function bump(idA, idB) {
  const a = byId(idA), b = byId(idB);
  if (!a || !b || a === b || a.orbit.room || b.orbit.room) return false;
  const name = bumpName(a, b);
  const d = [b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]];
  const len = Math.hypot(d[0], d[1], d[2]) || 1, sp = ENV.reduced ? 0 : 7;
  for (const [it, sg, amp] of [[a, -1, 0.3], [b, 1, -0.26]]) {
    const s = S(it.data.id), id = it.data.id;
    s.vel = [sg * d[0] / len * sp, sg * d[1] / len * sp + 1.5 * (ENV.reduced ? 0 : 1), sg * d[2] / len * sp];
    s.k = 20; s.c = 2.6; pulse(id, amp);
  }
  const mid = () => { const x = byId(idA), y = byId(idB); return x && y ? [(x.pos[0] + y.pos[0]) / 2, (x.pos[1] + y.pos[1]) / 2, (x.pos[2] + y.pos[2]) / 2] : null; };
  burst(mid() || a.pos, 22, hues().bump, 3.2);
  L.sfx('bonk'); setTimeout(() => L.sfx('boing'), 90);
  sayAt(mid, name, 'Bump', 3400);
  qa.bumps++; qa.lastBump = { a: idA, b: idB, name };
  return name;
}

function dissolve(main, text) {
  const g = groups.get(main);
  if (!g) return false;
  const m = byId(main);
  for (const id of g.members) {
    owner.delete(id);
    if (id === main) { pulse(id, 0.2); continue; }
    const s = S(id);
    if (m) s.off = [m.pos[0] - s.base[0], m.pos[1] - s.base[1], m.pos[2] - s.base[2]];
    s.vel = [0, 0, 0]; s.k = 14; s.c = 3.4; pulse(id, 0.25);
  }
  groups.delete(main);
  if (bb && (bb.id === main || bb.band?.includes(main))) endShow();
  save();
  if (m) { burst(m.pos, 16, hues().merge, 2); if (text) sayAt(() => { const x = byId(main); return x ? x.pos : null; }, text, 'Split', 2400); }
  L.sfx('pop');
  if (!g.demo) qa.splits++;
  return true;
}
const split = (id) => { const m = owner.get(id) || (groups.has(id) ? id : null); return m ? dissolve(m, 'They need space.') : false; };
function unmergeAll() {
  const mains = [...groups.keys()];
  mains.forEach((m) => dissolve(m, null));
  if (mains.length) { const c = WORLD.items.find((x) => x.data.id === mains[0]); if (c) sayAt(() => c.pos, 'Everyone back to their own orbit.', 'Undo', 2600); }
  return mains.length;
}

// ───────────── Big Bang (a whole orbit merged) ─────────────
const BB_POP = 1.2, BB_FORM = 2.0, BB_END = 3.1;
const BAND = { shout: 'THE PLANETS FORMED A BAND', sub: 'Nobody asked.', bubble: 'We are called The Small Room.', end: 'They broke up. Creative differences.' };
const unit = (n) => Math.max(0, Math.min(1, n));
function endShow() {
  bb?.node?.remove();
  if (bb) document.documentElement.classList.remove('gx-performing', 'gx-popping');
  document.getElementById('stage')?.style.removeProperty('--gx-fade');
  bb = null;
}
function bigBang(id, egg) {
  if (!byId(id) || !groups.has(id)) return false;
  endShow();
  const band = egg === 2 ? [...groups.values()].filter((g) => !g.demo && isWhole(g)).map((g) => g.main).slice(0, 3) : null;
  if (band && band.length !== 3) return false;
  bb = { id, egg: band ? 2 : 1, band, t: 0, popped: false, formed: false, beat: -1, node: null };
  qa.bangs++;
  if (band) {
    L.hush(); document.documentElement.classList.add('gx-performing');
    const node = L.el('div', { class: 'gx-band', role: 'status' },
      L.el('strong', { text: BAND.shout }), L.el('em', { text: BAND.sub }),
      L.el('span', { class: 'gx-quote', text: BAND.bubble }), L.el('span', { class: 'gx-ending', text: BAND.end }),
      ...[0, 1, 2].map(() => L.el('i', { text: '♪', 'aria-hidden': 'true' })));
    node.hidden = true; L.layer().append(node); bb.node = node;
  } else L.sfx('zap');
  return true;
}
function bbMul(id) {
  if (bb?.egg !== 1 || bb.id !== id || ENV.reduced) return 1;
  const t = bb.t;
  if (t < BB_POP) return 1 + 0.65 * (t / BB_POP) ** 2;
  if (t < BB_FORM) return 0.02;
  const x = t - BB_FORM; return Math.max(0.02, 1 - Math.exp(-5 * x) * Math.cos(12 * x));
}
function stageFade(opacity) {
  document.getElementById('stage')?.style.setProperty('--gx-fade', String(opacity));
}
function bbTick(dt) {
  if (!bb) return;
  const it = byId(bb.id);
  if (!it || !groups.has(bb.id)) { endShow(); return; }
  bb.t += dt;
  if (bb.band) {
    const t = bb.t, reduced = ENV.reduced;
    const playing = reduced || t >= 0.9;
    if (playing) {
      bb.popped = true; qa.lastShout = BAND.shout;
      const beat = Math.floor((t - (reduced ? 0 : 0.9)) / 0.52);
      if (beat !== bb.beat && beat >= 0 && beat < 3) { L.sfx('tick'); bb.beat = beat; }
    }
    bb.formed = t >= (reduced ? 0 : 2.8);
    if (reduced && t >= 2.5) stageFade(1 - 0.72 * Math.sin(Math.PI * unit((t - 2.5) / 0.65)));
    if (t >= (reduced ? 3.15 : 4.2)) endShow();
    return;
  }
  if (ENV.reduced) stageFade(1 - 0.4 * Math.sin(Math.PI * unit((bb.t - 0.7) / 1.8)));
  if (!bb.popped && bb.t >= BB_POP) {
    bb.popped = true; document.documentElement.classList.add('gx-popping');
    burst(it.pos, 52, [...hues().merge, C('#7FD6FF', 0.6)], 5, bb);
    confetti(it.pos, 90, 4, bb);
    L.sfx('boing');
    qa.lastShout = 'BIG BANG (SMALL ROOM)';
    // Keep the caption and burst on the same clock, including on a slow rendering device.
    bb.node = L.el('div', { class: 'lumen-shout gx-bang on', role: 'status' },
      L.el('span', { text: qa.lastShout }), L.el('em', { text: 'The whole orbit is now one planet.' }));
    L.layer().append(bb.node);
  }
  if (!bb.formed && bb.t >= BB_FORM) {
    bb.formed = true; burst(it.pos, 24, hues().merge, 2.4, bb); L.sfx('coin');
    const id = bb.id;
    sayAt(() => byId(id)?.pos, groups.get(id).name, 'Shiny. Tiny. Done.', 2400);
  }
  if (bb.formed && bb.t >= BB_FORM + 0.5) document.documentElement.classList.remove('gx-popping');
  if (bb.node) bb.node.style.opacity = String(1 - unit((bb.t - BB_FORM - 0.3) / (BB_END - BB_FORM - 0.3)));
  if (bb.t > BB_END) endShow();
}

// The row lives in the same perspective as the stage and stays above the centre planet.
function bandLayout() {
  const az = CAM.az, el = CAM.el, ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
  const right = [ca, 0, -sa], up = [-sa * se, ce, -ca * se], front = [sa * ce, se, ca * ce];
  const origin = [0, PLANET_R + 5.4, 0], p = L.toScreen(origin);
  const pp = L.pxPerUnit(p.w);
  const left = R.cssW >= 860 ? Math.min(302, R.cssW * 0.24) : 12, rightEdge = R.cssW - 16;
  const spread = Math.min(134, (rightEdge - left) * 0.27), centerX = Math.max(left + spread * 1.6, Math.min(rightEdge - spread * 1.6, p.x));
  const centerY = Math.max(R.cssW < 600 ? 240 : 215, Math.min(R.cssH * 0.55, p.y));
  const center = origin.map((n, i) => n + (right[i] * (centerX - p.x) + up[i] * (p.y - centerY)) / pp);
  return { right, up, front, pp, spread, center, centerX, centerY };
}
const bandBeat = (t) => t >= 0.9 && t < 2.8 && !ENV.reduced ? Math.sin((t - 0.9) * Math.PI * 2 / 0.52) : 0;
function placeBand(it, index) {
  const frame = bandLayout(), t = bb.t;
  const mix = ENV.reduced ? (t < 2.825 ? 1 : 0) : L.ease.inOut(unit(t / 0.6)) * (1 - L.ease.inOut(unit((t - 3.6) / 0.6)));
  const dx = (index - 1) * frame.spread / frame.pp, dy = bandBeat(t) * 0.15;
  for (let i = 0; i < 3; i++) it.pos[i] += (frame.center[i] + dx * frame.right[i] + dy * frame.up[i] - it.pos[i]) * mix;
  const targetR = frame.spread * 0.37;
  it.size += (targetR / (frame.pp * BUBBLE_R) - it.size) * mix;
}
function drawBand() {
  const t = bb.t, f = bandLayout(), reduced = ENV.reduced, node = bb.node;
  node.hidden = !reduced && (t < 0.9 || t > 3.65);
  node.classList.toggle('ending', !reduced && t >= 2.8);
  node.classList.toggle('still', reduced);
  node.style.left = f.centerX + 'px'; node.style.top = f.centerY + 'px';
  node.style.setProperty('--gx-spread', f.spread + 'px');
  const fade = reduced ? unit((2.825 - t) / 0.325) : 1 - unit((t - 3.6) / 0.6);
  node.style.opacity = String(fade);
  for (const [i, n] of [...node.querySelectorAll('i')].entries()) {
    const phase = (Math.max(0, t - 0.9) / 0.85 + i / 3) % 1;
    n.style.opacity = !reduced && t >= 0.9 && t < 2.8 ? String(Math.sin(phase * Math.PI)) : '0';
    n.style.transform = 'translate(' + ((i - 1) * f.spread + 15) + 'px,' + (-f.spread * 0.3 - phase * 28) + 'px)';
  }
  if ((!reduced && t < 0.6) || fade <= 0) return;
  const lens = C('#1d1d2b', 0.9), glint = C('#E8E5FF', 0.65);
  for (const [index, id] of bb.band.entries()) {
    const it = byId(id); if (!it) continue;
    const r = BUBBLE_R * it.size;
    const drop = unit((t - 0.6) / 0.3), slide = !reduced && index === 1 ? unit((t - 2.8) / 0.65) : 0;
    const scale = fade * (1 - slide * 0.85);
    const y = 0.19 + (reduced ? 0 : (1 - drop) ** 2 * 1.7 - Math.sin(drop * Math.PI) * 0.12) - slide * slide * 2.1;
    const point = (x, h, z) => it.pos.map((n, j) => n + r * (f.right[j] * (x + slide * 0.25) + f.up[j] * (y + h) + f.front[j] * z));
    const ry = CAM.az, rx = -CAM.el, roll = -slide * 0.35;
    const rs = r * scale;
    for (const side of [-1, 1]) {
      const q = point(side * 0.36 * scale, -side * slide * 0.11, 0.96);
      box(...q, rs * 0.32, rs * 0.22, rs * 0.085, rs * 0.075, lens, NONE, L.g.METAL, rx, ry, roll);
      const g = point(side * 0.36 * scale - 0.09 * scale, 0.07 * scale - side * slide * 0.11, 1.06);
      box(...g, rs * 0.085, rs * 0.018, rs * 0.013, rs * 0.01, glint, NONE, MATTE, rx, ry, 0.29 + roll);
    }
    box(...point(0, 0.035, 0.97), rs * 0.16, rs * 0.045, rs * 0.06, rs * 0.02, lens, NONE, MATTE, rx, ry, roll);
  }
}

// ───────────── teach by showing: two bubbles meet by themselves once ─────────────
// shortcut: the demo is skipped when no orbit has two bubbles on screen within 6 s of the visit
const DEMO_WAIT = 1.0, DEMO_MOVE = 1.6, DEMO_HOLD = 1.5;
const seenKey = 'lumen.galaxy.demo';
const seenSession = () => { try { return sessionStorage.getItem(seenKey) === '1'; } catch (e) { return demoRan; } };
const onScr = (x) => x.vis && !x.gone && !x.orbit.room && x.sx > 12 && x.sx < R.cssW - 12 && x.sy > 80 && x.sy < R.cssH - 60 && document.elementFromPoint(x.sx, x.sy)?.id === 'stage';
function pickPair() {
  let best = null, bd = 1e9;
  const visible = WORLD.items.filter((it) => !owner.has(it.data.id) && onScr(it));
  for (const a of visible) {
    for (const b of visible) {
      if (b.si !== a.si || a.gi >= b.gi) continue;
      const gap = Math.hypot(a.sx - b.sx, a.sy - b.sy) - a.sr - b.sr;
      const score = Math.abs(gap - 40) + (gap < 0 ? 150 : 0);
      if (score < bd) { bd = score; best = [a, b]; }
    }
  }
  return best;
}
function startDemo(force) {
  if (demo || drag || (!force && (demoRan || seenSession()))) return false;
  demo = { phase: 'wait', t: 0, wait: 0, a: null, b: null };
  return true;
}
function abortDemo() {
  if (!demo) return;
  demo = null;
  for (const [m, g] of [...groups]) if (g.demo) dissolve(m, null);

}
function demoTick(dt) {
  if (!demo) return;
  if (STATE.mode === 'item' || STATE.mode === 'profile' || STATE.sheet || PLAY.busy) return;
  const d = demo; d.t += dt;
  if (d.phase === 'wait') {
    d.wait += dt;
    if (d.wait < DEMO_WAIT) return;
    const pr = pickPair();
    if (!pr) { if (d.wait > 6) demo = null; return; }
    d.a = pr[0].data.id; d.b = pr[1].data.id; d.phase = 'move'; d.t = 0;
    demoRan = true; try { sessionStorage.setItem(seenKey, '1'); } catch (e) { /* private mode */ }
    showCoach(d.b);
  } else if (d.phase === 'move') {
    if (!byId(d.a) || !byId(d.b)) { abortDemo(); return; }
    if (d.t >= DEMO_MOVE) { merge(d.a, d.b, { demo: true }); d.phase = 'hold'; d.t = 0; }
  } else if (d.phase === 'hold') {
    if (d.t >= DEMO_HOLD) { const m = owner.get(d.a); demo = null; if (m) dissolve(m, null); }
  }
}
// where the demo wants a bubble this frame (same follow spring as a real drag)
function demoTarget(id) {
  if (!demo || demo.phase !== 'move' || (id !== demo.a && id !== demo.b)) return null;
  const A = S(demo.a).base, B = S(demo.b).base, x = L.ease.inOut(Math.min(1, demo.t / DEMO_MOVE));
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], me = id === demo.a ? A : B;
  return [me[0] + (mid[0] - me[0]) * x, me[1] + (mid[1] - me[1]) * x, me[2] + (mid[2] - me[2]) * x];
}

// ───────────── drag ─────────────
function pickBubble(px, py, exclude = null) {
  let nearest = null, best = Infinity;
  for (const it of WORLD.items) {
    if (it === exclude || !it.vis || it.gone || it.orbit.room) continue;
    const distance = Math.hypot(it.sx - px, it.sy - py);
    const reach = Math.max(it.sr * 1.4, ENV.coarse || R.cssW < 600 ? 32 : 18);
    if (distance > reach) continue;
    // A directly touched bubble wins over a neighbour's enlarged hit area.
    const score = (distance <= it.sr ? 0 : 1) + distance / reach;
    if (score < best) { nearest = it; best = score; }
  }
  return nearest;
}
const pickGrab = (x, y) => pickBubble(x, y);
function dropTarget(d, x, y) {
  const me = byId(d.id);
  if (!me) return null;
  let target = pickBubble(x, y, me);
  const previous = d.target && byId(d.target);
  // Keep a lit target through a little orbital drift while the visitor releases their finger.
  if (!target && previous?.vis && !previous.gone) {
    const reach = Math.max(previous.sr * 1.4, ENV.coarse || R.cssW < 600 ? 32 : 18);
    if (Math.hypot(previous.sx - x, previous.sy - y) <= reach + 8) target = previous;
  }
  d.target = target?.data.id || null;
  return target;
}

L.on('grab', (x, y) => {
  if (!inGalaxy() || drag) return null;
  const it = pickGrab(x, y), gi = it ? it.gi : -1;
  if (!it) return null;
  kbExit();
  const e = CAM.eye, tg = [CAM.tx, CAM.ty, CAM.tz];
  let f = [tg[0] - e[0], tg[1] - e[1], tg[2] - e[2]]; const fl = Math.hypot(f[0], f[1], f[2]) || 1; f = f.map((v) => v / fl);
  let rt = [f[2], 0, -f[0]]; const rl = Math.hypot(rt[0], rt[2]) || 1; rt = rt.map((v) => v / rl);
  const up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]];
  const c0 = it.pos.slice();
  project(c0[0], c0[1], c0[2]); const sx0 = projOut.x, sy0 = projOut.y;
  project(c0[0] + rt[0], c0[1] + rt[1], c0[2] + rt[2]); const kx = projOut.x - sx0 || 1;
  project(c0[0] + up[0], c0[1] + up[1], c0[2] + up[2]); const ky = projOut.y - sy0 || -1;
  const d = { id: it.data.id, gi, c0, rt, up, kx, ky, sx0, sy0, px: x, py: y, tw: c0.slice(), tx: sx0, ty: sy0, moved: false };
  return {
    drag(px, py) {
      if (!d.moved) { abortDemo(); hideCoach(); }
      d.moved = true; drag = d; d.x = px; d.y = py;
      d.tx = d.sx0 + (px - d.px); d.ty = d.sy0 + (py - d.py);
      const a = (d.tx - d.sx0) / d.kx, b = (d.ty - d.sy0) / d.ky;
      d.tw = [d.c0[0] + d.rt[0] * a + d.up[0] * b, d.c0[1] + d.rt[1] * a + d.up[1] * b, d.c0[2] + d.rt[2] * a + d.up[2] * b];
    },
    drop(px, py, moved) {
      const was = drag === d; drag = null; cand = null;
      if (!moved || !was) return;
      hideCoach();
      const me = byId(d.id);
      if (!me) return;
      const t = dropTarget(d, px, py);
      if (!t) return;       // empty space: the spring in galaxyItem drifts it home
      if (t.si === me.si) merge(d.id, t.data.id); else bump(d.id, t.data.id);
    },
  };
}, 'room');

// ───────────── tap / double tap ─────────────
L.on('tap', (x, y, scene) => {
  if (scene !== 'galaxy' || !inGalaxy()) return false;
  const gi = pickItemGalaxy(x, y);
  const it = gi >= 0 ? WORLD.items[gi] : null;
  if (!it || !groups.has(it.data.id)) { if (pend) { clearTimeout(pend.t); pend = null; } return false; }
  const id = it.data.id;
  if (pend && pend.id === id) { clearTimeout(pend.t); pend = null; split(id); splitAt = performance.now(); return true; }
  if (pend) clearTimeout(pend.t);
  // wait a moment: a second tap splits, otherwise the main item opens as usual
  pend = { id, t: setTimeout(() => { pend = null; const m = byId(id); if (m && inGalaxy()) L.open(m.gi); }, qa.tapMs) };
  return true;
}, 'room');

// a double-click that split a planet (or lands on a merged one) is ours: the page would otherwise go back()
let splitAt = -1e9;
L.on('dblclick', (x, y, scene) => {
  if (scene !== 'galaxy' || !inGalaxy()) return false;
  if (performance.now() - splitAt < 900) return true;
  const gi = pickItemGalaxy(x, y), it = gi >= 0 ? WORLD.items[gi] : null;
  return !!(it && groups.has(it.data.id));
}, 'room');

// ───────────── per item, per frame ─────────────
L.on('galaxyItem', (it, dt) => {
  if (it.orbit.room) return;
  const id = it.data.id, s = S(id), mo = owner.get(id);
  it.gone = !!mo && mo !== id;
  const g = groups.get(id);
  dt = Math.min(dt, 0.05);
  s.base[0] = it.pos[0]; s.base[1] = it.pos[1]; s.base[2] = it.pos[2];
  const isDrag = drag && drag.id === id;
  const dt3 = isDrag ? drag.tw : demoTarget(id);
  if (dt3) {
    const k = 1 - Math.exp(-(ENV.reduced ? 40 : 15) * dt);
    for (let i = 0; i < 3; i++) { s.off[i] += (dt3[i] - s.base[i] - s.off[i]) * k; s.vel[i] = 0; }
  } else {
    const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    const h = dt / n, cc = ENV.reduced ? 2 * Math.sqrt(s.k) : s.c;
    for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) { s.vel[i] += (-s.k * s.off[i] - cc * s.vel[i]) * h; s.off[i] += s.vel[i] * h; }
    if (Math.hypot(s.off[0], s.off[1], s.off[2]) < 0.01 && Math.hypot(s.vel[0], s.vel[1], s.vel[2]) < 0.05) { s.off[0] = s.off[1] = s.off[2] = 0; s.k = 9; s.c = 6; }
  }
  it.pos[0] += s.off[0]; it.pos[1] += s.off[1]; it.pos[2] += s.off[2];
  s.age += dt;
  const sq = s.amp * Math.exp(-5 * s.age) * Math.cos(20 * s.age);
  const base = it.data.star ? 1.28 : 1;
  const lift = kb.hold === id ? 0.35 : 0;
  it.pos[1] += lift;
  it.size = base * (g ? growth(g.members.length) : 1) * (1 + sq + (isDrag ? 0.07 : 0)) * bbMul(id);
  if (bb?.band) {
    const ix = bb.band.indexOf(id);
    if (ix >= 0) placeBand(it, ix);
    // The engine's existing avatar cheer changes its head pitch. Restore it just after this draw.
    if (ix === 0 && !ENV.reduced && bb.t >= 0.9 && bb.t < 2.8) {
      bb.restingCheer = WORLD.cheer; WORLD.cheer = 0.5 + bandBeat(bb.t) * 0.5;
    }
  }
}, 'room');

L.on('emitGalaxy', (B, t) => {
  const dt = Math.min(Math.max(t - lastT, 0), 0.1); lastT = t;
  if (bb?.restingCheer !== undefined) { WORLD.cheer = bb.restingCheer; delete bb.restingCheer; }
  demoTick(dt * qa.speed); bbTick(dt * qa.speed);
  if (bb?.band) drawBand();
  if (drag || kb.on) WORLD.orbitFlow = 0;
  if (ENV.reduced) t = 0;
  // hover glow: the bubble under the pointer shows it can be grabbed
  if (hoverId && !drag && !kb.on) {
    const h = byId(hoverId);
    if (h && h.vis && !h.gone) { const r = BUBBLE_R * h.size * 1.2; for (let k = 0; k < 5; k++) { const a = t * 1.6 + k * 1.2566; star(h.pos[0] + Math.cos(a) * r, h.pos[1] + Math.sin(a * 1.2) * 0.2, h.pos[2] + Math.sin(a) * r, 0.07, C('#FFFFFF', 0.6), GLOW); } }
  }
  // whole orbits keep a few stars circling the planet
  for (const g of groups.values()) {
    if (g.demo || !isWhole(g) || (bb && (bb.id === g.main || bb.band?.includes(g.main)))) continue;
    const m = byId(g.main);
    if (!m || !m.vis) continue;
    const r = BUBBLE_R * m.size * 1.12;
    for (let k = 0; k < 4; k++) { const a = t * 1.1 + k * 1.5708; star(m.pos[0] + Math.cos(a) * r, m.pos[1] + Math.sin(a * 2) * 0.12, m.pos[2] + Math.sin(a) * r, 0.08 + 0.03 * Math.sin(t * 5 + k), C('#FFE9A8', 0.6), GLOW); }
  }
  // the bubble being carried by the keyboard
  if (kb.hold) { const h = byId(kb.hold); if (h && h.vis) { const r = BUBBLE_R * h.size * 1.3; for (let k = 0; k < 6; k++) { const a = -t * 2.2 + k * 1.0472; star(h.pos[0] + Math.cos(a) * r, h.pos[1] + Math.sin(a) * 0.3, h.pos[2] + Math.sin(a) * r, 0.1, C('#FF9ACB', 0.6), GLOW); } } }
  // drop target hint while dragging
  if (drag) {
    const me = byId(drag.id);
    cand = dropTarget(drag, drag.x, drag.y);
    if (cand) {
      const same = cand.si === me.si, col = same ? C('#FFD27F', 0.6) : C('#FF6FA8', 0.6), r = BUBBLE_R * cand.size * 1.25;
      for (let k = 0; k < 4; k++) {
        const a = t * 2.4 + k * 1.5708;
        star(cand.pos[0] + Math.cos(a) * r, cand.pos[1] + Math.sin(a * 1.3) * 0.25, cand.pos[2] + Math.sin(a) * r, 0.1, col, GLOW);
      }
    }
  } else cand = null;
  for (let i = sparks.length - 1; i >= 0; i--) {
    const q = sparks[i];
    const step = bb && q.show === bb ? dt * qa.speed : dt;
    q.life += step;
    if (q.life > q.max) { sparks.splice(i, 1); continue; }
    q.v[1] -= (q.conf ? 3.2 : 2.2) * step;
    q.p[0] += q.v[0] * step; q.p[1] += q.v[1] * step; q.p[2] += q.v[2] * step;
    const f = 1 - q.life / q.max;
    if (q.conf) box(q.p[0], q.p[1], q.p[2], q.s * f * (0.6 + 0.5 * Math.abs(Math.sin(q.life * 9))), q.s * f * 0.35, q.s * f * 0.5, 0, q.col, NONE, MATTE);
    else star(q.p[0], q.p[1], q.p[2], q.s * f, q.col, GLOW);
  }
}, 'room');

// ───────────── keyboard path: Tab / arrows focus a bubble, M picks it up, M on another drops it there, Esc cancels ─────────────
const kbOK = () => inGalaxy() && STATE.mode !== 'item' && STATE.mode !== 'profile' && !STATE.sheet && !PLAY.busy && !document.querySelector('.lumen-modal, dialog[open]') && ['#gift', '#wizard'].every((q) => { const n = document.querySelector(q); return !n || n.hidden; });
const kbList = () => WORLD.items.filter((x) => x.vis && !x.gone && !x.orbit.room && x.sx > 0 && x.sx < R.cssW && x.sy > 0 && x.sy < R.cssH).sort((a, b) => a.gi - b.gi);
const kbItem = () => (kb.focus ? byId(kb.focus) : null);
let kbMsg = '';
function kbSay(msg) { kbMsg = msg; if (kbNode) kbNode.textContent = msg; }
function kbFocus(it) {
  kb.on = true; kb.focus = it.data.id;
  const d = it.data; kbSay(kb.hold ? 'Carrying ' + short(byId(kb.hold).data) + '. On ' + short(d) + '. Enter or M to drop, Esc to leave.' : short(d) + '. Arrows to move, Enter or M to pick up, Esc to leave.');
}
function kbStart() {
  const l = kbList();
  if (!l.length) return false;
  let best = l[0], bd = 1e9;
  for (const x of l) { const d = Math.hypot(x.sx - R.cssW / 2, x.sy - R.cssH / 2); if (d < bd) { bd = d; best = x; } }
  kbFocus(best);
  return true;
}
function kbTab(dir) {
  const l = kbList();
  if (!l.length) return;
  const i = l.findIndex((x) => x.data.id === kb.focus);
  kbFocus(l[(i < 0 ? (dir > 0 ? 0 : l.length - 1) : (i + dir + l.length) % l.length)]);
}
function kbArrow(dx, dy) {
  const cur = kbItem(), l = kbList();
  if (!cur || !cur.vis || cur.gone) { kbStart(); return; }
  let best = null, bs = 1e9;
  for (const x of l) {
    if (x === cur) continue;
    const vx = x.sx - cur.sx, vy = x.sy - cur.sy, along = vx * dx + vy * dy, side = Math.abs(vx * dy - vy * dx);
    if (along <= 0 || side > along) continue;
    const sc = Math.hypot(along, side);
    if (sc < bs) { bs = sc; best = x; }
  }
  if (best) kbFocus(best);
}
function kbCancel() { if (kb.hold) { kb.hold = null; if (kb.on) kbSay('Put it back. M to pick up.'); } }
function kbExit() { kb.on = false; kb.focus = null; kb.hold = null; kbSay(''); }
function kbM() {
  if (!kb.on || !kbItem()) { kbStart(); return; }
  const it = kbItem();
  if (!kb.hold) { kb.hold = kb.focus; L.sfx('tick'); kbFocus(it); return; }
  if (kb.hold === kb.focus) { kbCancel(); return; }
  const A = byId(kb.hold), B = it;
  kb.hold = null;
  if (!A || !B) return;
  abortDemo();
  const s = S(A.data.id), f = A.si === B.si && canMerge(A, B) ? 1 : 0.8;
  for (let i = 0; i < 3; i++) s.off[i] = (B.pos[i] - s.base[i]) * f;   // the bubble flies over first
  s.vel = [0, 0, 0];
  const r = A.si === B.si ? merge(A.data.id, B.data.id) : bump(A.data.id, B.data.id);
  kb.focus = B.data.id;
  kbSay(r ? (A.si === B.si ? 'Merged: ' : 'Bump: ') + r + '. Arrows to move, Esc to leave.' : 'Nothing happened. Try another bubble.');
}
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || !kbOK()) { if (kb.on && !inGalaxy()) kbExit(); return; }
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
  const k = e.key, eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (t?.isContentEditable) return;
  if (k === 'Tab' && kb.on) { eat(); kbTab(e.shiftKey ? -1 : 1); }
  else if (k === 'm' || k === 'M' || (k === 'Enter' && kb.on)) {
    eat(); if (e.repeat) return; abortDemo(); kbM();
  } else if (k === 'Escape' && kb.on) { eat(); kbExit(); }
  else if (kb.on && /^Arrow/.test(k)) { eat(); kbArrow(k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0); }
}
window.addEventListener('keydown', onKey, true);
let coachPress = null;
window.addEventListener('pointerdown', (e) => {
  if (kb.on) kbExit();
  if (coach && e.target?.id === 'stage') coachPress = { id: e.pointerId, x: e.clientX, y: e.clientY };
}, true);
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { coachPress = null; }, true);
window.addEventListener('pointermove', (e) => {
  if (coachPress?.id === e.pointerId && e.buttons && Math.abs(coachPress.x - e.clientX) + Math.abs(coachPress.y - e.clientY) > 8) {
    coachPress = null; abortDemo(); hideCoach();
  }
  if (!inGalaxy() || drag || e.pointerType === 'touch' || (e.target && e.target.tagName !== 'CANVAS')) { hoverId = null; return; }
  const it = pickGrab(e.clientX, e.clientY);
  hoverId = it ? it.data.id : null;
}, { passive: true });

// ───────────── coach mark ─────────────
function showCoach(id) {
  hideCoach(true); coachPress = null;
  const n = L.el('div', { class: 'gx-coach', role: 'status' }, L.el('i', { text: '👆' }), L.el('span', { text: 'Drag one onto another' }));
  L.layer().append(n);
  coach = { n, id, t: setTimeout(() => hideCoach(), 6000) };
}
function hideCoach(now) {
  if (!coach) return;
  const c = coach; coach = null; clearTimeout(c.t);
  if (now) { c.n.remove(); return; }
  c.n.classList.add('off'); setTimeout(() => c.n.remove(), 700);
}

// ───────────── DOM: ×N badges, name pills, unmerge button, hint ─────────────
L.style(`
#stage { opacity: var(--gx-fade, 1); }
.gx-performing #labels, .gx-performing .lumen-say, .gx-performing .lumen-shout,
.gx-popping #labels, .gx-popping .lumen-say, .gx-popping .gx-badge { display:none !important; }
.gx-band, .gx-glow { position:absolute; pointer-events:none !important; }
.gx-band { z-index:3; display:flex; align-items:center; flex-direction:column; width:min(600px,94vw); transform:translateX(-50%); color:var(--ink,#2a2440); text-align:center; }
.gx-band[hidden], .gx-glow[hidden] { display:none; }
.gx-band strong, .gx-band em, .gx-band span, .gx-band i { position:absolute; }
.gx-band strong { bottom:calc(var(--gx-spread) * .44 + 50px); font-size:clamp(17px,3vw,34px); font-weight:900; line-height:1; text-shadow:0 1px 7px white,0 1px 4px white; }
.gx-band em { bottom:calc(var(--gx-spread) * .44 + 26px); padding:2px 10px; border-radius:20px; background:#fff; font-weight:750; }
.gx-band span { top:calc(var(--gx-spread) * .45 + 10px); padding:7px 13px; border-radius:14px; background:white; font-weight:750; font-size:clamp(12px,1.25vw,16px); box-shadow:0 3px 10px #30204728; }
.gx-band .gx-quote::before { content:''; position:absolute; left:20%; bottom:100%; border:7px solid transparent; border-bottom-color:white; }
.gx-band .gx-ending { display:none; background:#2a2440; color:#fff; }
.gx-band.ending :is(strong,em,.gx-quote) { display:none; }
.gx-band.ending .gx-ending, .gx-band.still .gx-ending { display:block; }
.gx-band.still .gx-ending { top:calc(var(--gx-spread) * .45 + 47px); }
.gx-band i { font-size:22px; font-style:normal; color:#8060d1; text-shadow:0 0 3px white; }
.gx-band i:last-child { color:#da6a9b; }
.gx-glow { left:0; top:0; border-radius:50%; border:2px solid var(--gx-color); box-shadow:0 0 12px var(--gx-color), inset 0 0 8px var(--gx-color); }
.gx-badge { position: absolute; left: 0; top: 0; pointer-events: none !important; will-change: transform; display: flex; flex-direction: column; align-items: center; gap: 3px; }
.gx-badge b { position: absolute; left: 0; top: 0; padding: 2px 8px; border-radius: 999px; background: var(--ink, #2A2440); color: #fff; font-size: 12px; font-weight: 800; box-shadow: 0 4px 12px rgba(70,50,150,.3); animation: lumenPop .3s var(--spring, ease); }
.gx-badge span { padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,.94); color: var(--ink, #2A2440); font-size: 11.5px; font-weight: 700; max-width: 170px; text-align: center; line-height: 1.2; box-shadow: 0 4px 12px rgba(70,50,150,.18); transition: opacity .2s; }
.gx-undo { position: absolute; left: 50%; bottom: 76px; transform: translateX(-50%); padding: 8px 16px; border-radius: 999px; background: #fff; color: var(--ink, #2A2440); font-size: 13px; font-weight: 700; box-shadow: var(--shadow, 0 8px 24px rgba(70,50,150,.25)); cursor: pointer; border: 0; }
@media (max-width: 859px) { .gx-undo { bottom: auto; top: 128px; } }
.gx-undo:hover, .gx-undo:focus-visible { background: var(--ink, #2A2440); color: #fff; }
.gx-undo[hidden], .gx-badge[hidden], .gx-ring[hidden], .gx-kb[hidden] { display: none; }
.gx-coach { z-index:2; position: absolute; left: 0; top: 0; pointer-events: none !important; display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; background: var(--ink, #2A2440); color: #fff; font-size: 14px; font-weight: 800; box-shadow: 0 8px 24px rgba(70,50,150,.35); transition: opacity .6s; will-change: transform; white-space: nowrap; }
.gx-coach i { font-style: normal; display: inline-block; animation: gxNudge 1.1s ease-in-out infinite; }
.gx-coach.off { opacity: 0; }
@keyframes gxNudge { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(8px, -4px); } }
.gx-ring { position: absolute; left: 0; top: 0; pointer-events: none !important; border-radius: 50%; border: 3px dashed #fff; outline: 3px solid var(--ink, #2A2440); box-shadow: 0 0 18px 4px rgba(255,255,255,.75); will-change: transform; }
.gx-ring.hold { border-color: #FF6FA8; box-shadow: 0 0 22px 6px rgba(255,111,168,.8); }
.gx-kb { position: absolute; left: 50%; bottom: 128px; transform: translateX(-50%); max-width: min(560px, 92vw); padding: 8px 16px; border-radius: 14px; background: var(--ink, #2A2440); color: #fff; font-size: 13px; font-weight: 700; text-align: center; pointer-events: none !important; box-shadow: var(--shadow, 0 8px 24px rgba(70,50,150,.25)); }
@media (prefers-reduced-motion: reduce) { .gx-coach i { animation: none; } .gx-coach { transition: none; } }
`);
const badges = new Map();
let glowNode = null, undoBtn = null, ringNode = null, kbNode = null, canvasEl = null, curSet = false;
function ensureUndo() {
  if (undoBtn) return undoBtn;
  undoBtn = L.el('button', { class: 'gx-undo', type: 'button', text: 'Unmerge everything', 'aria-label': 'Unmerge everything', on: { click: () => unmergeAll() } });
  undoBtn.hidden = true;
  L.layer().append(undoBtn);
  return undoBtn;
}
L.on('frame', () => {
  const show = inGalaxy();
  restore();
  if (show && !wasIn) { startDemo(false); }
  if (!show && wasIn) { abortDemo(); hideCoach(true); kbExit(); endShow(); drag = cand = hoverId = null; if (pend) { clearTimeout(pend.t); pend = null; } }
  wasIn = show;
  ensureUndo().hidden = !(show && [...groups.values()].some((g) => !g.demo));
  // cursor: a hand over a bubble you can grab
  if (!canvasEl) canvasEl = document.getElementById('stage');
  if (canvasEl) { if (show && (drag || hoverId)) { canvasEl.style.cursor = drag ? 'grabbing' : 'grab'; curSet = true; } else if (curSet) { canvasEl.style.cursor = ''; curSet = false; } }
  if (!glowNode) { glowNode = L.el('div', { class: 'gx-glow', 'aria-hidden': 'true' }); L.layer().append(glowNode); }
  const lit = show && (drag ? cand : !kb.on && hoverId ? byId(hoverId) : null);
  glowNode.hidden = !(lit && lit.vis && !lit.gone);
  if (!glowNode.hidden) {
    const radius = Math.max(lit.sr * 1.13, 9);
    glowNode.dataset.target = lit.data.id;
    glowNode.dataset.kind = drag ? (lit.si === byId(drag.id)?.si ? 'merge' : 'bump') : 'hover';
    glowNode.style.setProperty('--gx-color', drag ? (glowNode.dataset.kind === 'merge' ? '#FFD27F' : '#FF6FA8') : 'rgba(255,255,255,.72)');
    glowNode.style.width = glowNode.style.height = radius * 2 + 'px';
    glowNode.style.transform = 'translate(' + (lit.sx - radius) + 'px,' + (lit.sy - radius) + 'px)';
  }
  // coach mark follows the demo bubbles; keyboard ring follows the focus
  if (coach) {
    const a = byId(coach.id), b = demo?.phase === 'move' ? byId(demo.a) : null;
    if (!show || !a) hideCoach(true);
    else { const x = b ? (a.sx + b.sx) / 2 : a.sx, y = Math.min(a.sy, b ? b.sy : a.sy) - Math.max(a.sr, b?.sr || 0) - 105, w = coach.n.offsetWidth || 220; coach.n.style.transform = 'translate3d(' + Math.min(Math.max(x - w / 2, 8), R.cssW - w - 8).toFixed(1) + 'px,' + Math.max(y, 90).toFixed(1) + 'px,0)'; }
  }
  if (!ringNode) { ringNode = L.el('div', { class: 'gx-ring' }); ringNode.hidden = true; kbNode = L.el('div', { class: 'gx-kb', 'aria-live': 'polite' }); kbNode.hidden = true; L.layer().append(ringNode, kbNode); }
  const fi = kb.on && show ? kbItem() : null;
  if (fi && (!fi.vis || fi.gone)) kbStart();
  const fo = kb.on && show ? kbItem() : null;
  ringNode.hidden = !fo; kbNode.hidden = !(kb.on && show);
  if (kbNode.textContent !== kbMsg) kbNode.textContent = kbMsg;
  if (fo) {
    const r = Math.max(fo.sr * 1.35, 26);
    ringNode.className = 'gx-ring' + (kb.hold ? ' hold' : '');
    ringNode.style.width = ringNode.style.height = (r * 2).toFixed(1) + 'px';
    ringNode.style.transform = 'translate3d(' + (fo.sx - r).toFixed(1) + 'px,' + (fo.sy - r).toFixed(1) + 'px,0)';
  }
  for (const [id, n] of badges) if (!groups.has(id)) { n.remove(); badges.delete(id); const it = byId(id); const tx = it && UI.tags[it.gi] && UI.tags[it.gi].node.querySelector('.tag-text'); if (tx && tx.textContent !== it.data.title) tx.textContent = it.data.title; }
  for (const [id, g] of groups) {
    const it = byId(id);
    let n = badges.get(id);
    if (!n) { n = L.el('div', { class: 'gx-badge' }, L.el('b', { text: '' }), L.el('span', { text: '' })); L.layer().append(n); badges.set(id, n); n.dataset.k = ''; }
    const tag = it && UI.tags[it.gi] && UI.tags[it.gi].node.querySelector('.tag-text');
    if (tag && tag.textContent !== g.name) { tag.textContent = g.name; UI.tags[it.gi].w = 0; }
    const key = g.members.length + g.name;
    if (n.dataset.k !== key) { n.dataset.k = key; n.firstChild.textContent = 'x' + g.members.length; n.lastChild.textContent = g.name; n.firstChild.style.animation = 'none'; void n.offsetWidth; n.firstChild.style.animation = ''; }
    const ok = show && it && it.vis && !bb?.band?.includes(id) && STATE.mode !== 'item' && STATE.mode !== 'profile' && !STATE.sheet;
    n.hidden = !ok;
    if (!ok) continue;
    n.lastChild.style.opacity = it.hover > 0.5 ? '0' : '1';
    const w = n.lastChild.offsetWidth || 100;
    n.style.width = w + 'px';
    const lx = Math.min(Math.max(it.sx - w / 2, 6), R.cssW - w - 6);
    n.style.transform = 'translate3d(' + lx.toFixed(1) + 'px,' + (it.sy + it.sr * 0.95 + 4).toFixed(1) + 'px,0)';
    n.firstChild.style.transform = 'translate3d(' + (it.sx - lx + it.sr * 0.55 - 12).toFixed(1) + 'px,' + (-it.sr * 1.9 - 4).toFixed(1) + 'px,0)';
  }
}, 'room');
L.on('hint', (node) => { if (inGalaxy() && node && !/Drag a bubble/.test(node.textContent)) node.textContent += ' · Drag a bubble onto another · M to merge'; }, 'room');
L.on('built', () => {
  drag = cand = demo = null; hideCoach(true); endShow(); kbExit();
  restored = false; wasIn = false; owner.clear(); groups.clear(); ST.clear(); restore();
}, 'room');

// ───────────── QA ─────────────
L.qa.galaxy = {
  merge: (a, b) => merge(a, b),
  bump: (a, b) => bump(a, b),
  split: (id) => split(id),
  unmergeAll: () => unmergeAll(),
  state: () => ({
    groups: [...groups.values()].map((g) => ({ main: g.main, members: g.members.slice(), count: g.members.length, name: g.name })),
    gone: WORLD.items.filter((x) => x.gone).map((x) => x.data.id),
    sizes: Object.fromEntries(WORLD.items.filter((x) => groups.has(x.data.id)).map((x) => [x.data.id, +x.size.toFixed(3)])),
    merges: qa.merges, bumps: qa.bumps, splits: qa.splits, bangs: qa.bangs, lastShout: qa.lastShout, demoMerges: qa.demoMerges || 0,
    demo: demo ? demo.phase : (demoRan ? 'done' : 'idle'), coach: !!coach, bb: bb ? { id: bb.id, egg: bb.egg, t: +bb.t.toFixed(2), popped: bb.popped, formed: bb.formed, band: bb.band || null } : null, saved: (L.store.get('galaxy.merges', []) || []).length, lastBump: qa.lastBump, lastMerge: qa.lastMerge, dragging: !!drag, target: cand?.data.id || null,
  }),
  bigBang: (id, egg) => bigBang(id || (groups.values().next().value || {}).main, egg),
  demo: (force) => startDemo(!!force),
  abortDemo: () => abortDemo(),
  reload: () => { restored = false; groups.clear(); owner.clear(); restore(); },   // re-read the saved merges as a fresh page would
  kb: () => ({ on: kb.on, focus: kb.focus, hold: kb.hold, msg: kbMsg }),
  speed: (x) => { qa.speed = x; },   // QA: run the demo and Big Bang timelines faster (headless frames are slow)
  tapMs: (ms) => { qa.tapMs = ms; },   // slow headless frames stretch a double tap past 450 ms
  hitAt: (x, y) => pickGrab(x, y)?.data.id || null,
  orbitError: (id) => { const it = byId(id); return it ? Math.hypot(...it.pos.map((v, i) => v - S(id).base[i])) : null; },
  names: { bumpTemplates: BUMP.length },
};
