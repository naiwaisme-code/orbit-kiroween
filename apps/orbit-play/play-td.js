// ORBIT Play · Arcade · Dust Night: roguelike tower defense.
// Dust bunnies come at night to eat memories. Ornaments are towers (tap to wake, costs crumbs). Pick one of three upgrades between waves.
// Short night has three waves and the Lint Prince. Long night has the original six with the Lint King. Everything the game changes lives in module state and
// owner-'td' hooks, so stop() only has to drop the state: the hooks go quiet and the room is as it was.
const LM = LUMEN;
const { box, cyl, sph, tor, star, C, NONE, FELT, METAL } = LM.g;
const glow = LM.g.glow;

const WAKE_COST = 3, STEP = 1 / 30, EAT_T = 5, PICK_T = 4, TUT_T = 3;
const SPAWN_SECS = [15, 17, 19, 21, 22, 24];
const WAVE_NAMES = [
  ['WAVE 1: Light Dusting', 'Please keep the lint off the sofa.'],
  ['WAVE 2: The Fluff Rises', 'Some of them have shoes. Tiny ones.'],
  ['WAVE 3: The Lint Uprising', 'Unionised. Fuzzy. Hungry.'],
  ['WAVE 4: Under-the-Couch Union', 'They brought the coins they found.'],
  ['WAVE 5: Static Cling Cavalry', 'Charged. Slightly. Irritatingly.'],
  ['WAVE 6: The Lint King', 'He has one sock and a lot to prove.'],
];
const TYPES = {
  normal: { hp: 3, sp: 0.55, r: 0.31, col: '#B9B6CC', crumb: 1, eat: 1 },
  fast: { hp: 2, sp: 1.15, r: 0.22, col: '#D8B4AE', crumb: 1, eat: 0.8 },
  fat: { hp: 9, sp: 0.32, r: 0.46, col: '#9D9AAE', crumb: 2, eat: 1.6 },
  sneaky: { hp: 3, sp: 0.62, r: 0.28, col: '#7F8CAA', crumb: 1, eat: 1, dodge: 0.35 },
  prince: { hp: 36, sp: 0.3, r: 0.55, col: '#8E86A8', crumb: 6, eat: 2.2, boss: true, mini: true },
  king: { hp: 150, sp: 0.2, r: 0.7, col: '#8E86A8', crumb: 12, eat: 3, boss: true },
};
const MIX = [
  { normal: 1 },
  { normal: 3, fast: 1 },
  { normal: 4, fast: 1, fat: 2 },
  { normal: 4, fast: 2, fat: 1, sneaky: 2 },
  { normal: 4, fast: 2, fat: 2, sneaky: 2 },
  { normal: 4, fast: 2, fat: 2, sneaky: 2 },
];
const COUNTS = [8, 12, 14, 18, 22, 22];
const MODES = {
  short: { id: 'short', W: 3, lose: 8, counts: [4, 8, 10], secs: [24, 26, 29], king: 'prince',
    mix: [{ normal: 1 }, { normal: 3, fast: 1 }, { normal: 4, fast: 2, fat: 1 }],
    names: [WAVE_NAMES[0], WAVE_NAMES[1], ['WAVE 3: The Lint Prince', "The Lint King's nephew. Still learning."]] },
  long: { id: 'long', W: 6, lose: 10, counts: COUNTS, secs: SPAWN_SECS, king: 'king', mix: MIX, names: WAVE_NAMES },
};
const BASE = {
  mug: { rate: 0.8, dmg: 1, range: 3.2, col: '#6FC3FF' },
  key: { rate: 0.7, dmg: 0.6, range: 3.4, col: '#FFD27F' },
  mitten: { rate: 0.9, dmg: 1.5, range: 2.5, col: '#FF7A7A' },
  boat: { rate: 0.5, dmg: 1.6, range: 5.2, col: '#FFFFFF' },
  seed: { rate: 1.2, dmg: 1, range: 3.1, col: '#8FE07A' },
  bonk: { rate: 0.65, dmg: 3, range: 2.1, col: '#FFC83D' },
  spark: { rate: 1, dmg: 1.2, range: 3.1, col: '#FF9AD8' },
};
const PROP_KIND = { 'prop-mug': 'mug', 'prop-key': 'key', 'prop-mitten': 'mitten', 'prop-boat': 'boat', 'prop-seedling': 'seed' };
const BONK_FORMS = ['trophy', 'medal', 'badge', 'certificate', 'cap'];
const WAKE_LINES = {
  mug: 'Coffee. Now with consequences.',
  key: 'Finally, a door. Any door.',
  mitten: 'Lone, but loaded.',
  boat: 'Sailing to the dust belt.',
  seed: 'I photosynthesise. Aggressively.',
  bonk: 'Participation trophy, activated.',
  spark: 'Sparkle protocol engaged.',
};
const DESC = {
  mug: 'Splashes coffee. Bunnies slow down. So does everyone.',
  key: 'Pokes bunnies. Now and then one goes CLICK and is gone. Still opens no doors.',
  mitten: 'Slaps bunnies backwards. Short reach. Long grudge.',
  boat: 'Long-range paper torpedoes. Straight through bunnies. Not waterproof.',
  seed: 'Throws leaves, fast. It is not angry. It is growing.',
  bonk: 'Bonks hard, up close. Finally, an award that does something.',
  spark: 'Throws sparkles. Mild damage. Maximum glitter.',
};
const LEVEL_UP = { mug: 'splash', key: 'spare', mitten: 'fury', boat: 'fleet', seed: 'photo', bonk: 'trophy', spark: 'dustpan' };
const END_LINES = {
  short: 'The Lint Prince went home to tell his uncle.',
  long: 'The Lint King has been vacuumed into legend. His sock remains.',
  mitten: 'The Lint King fell to a lone mitten. History will not believe it.',
  early: 'The bunnies did not even need the whole night.',
  last: 'Dawn was right there. So was the dust.',
  prince: 'Beaten by the Lint Prince. He is still learning. You were the lesson.',
  king: 'The Lint King sends his regards. Also a small cough.',
};
const BUNNY_LINES = ['Nom.', 'This one tastes like a Tuesday.', 'I am not dust. I am loose fibre.', 'Crunchy. Is this 2019?', 'Gluten-free nostalgia.', 'Please do not look at me while I chew.', 'Mmm, vintage.', 'Eating your feelings. Cheaper than therapy.'];
const POOL = [
  { id: 'espresso', title: 'Double Espresso', text: 'Every ornament fires 35% faster. Nobody sleeps.', icon: '☕' },
  { id: 'cling', title: 'Static Cling', text: 'Hits make bunnies stick and slow down.', icon: '⚡' },
  { id: 'spare', title: 'Spare Key', text: 'Keys unlock bunnies more often. Plus 4 crumbs.', icon: '🗝️' },
  { id: 'night', title: 'Night Light', text: 'Memories take 60% longer to eat. Bunnies hate a glow.', icon: '💡' },
  { id: 'cat', title: 'Cat Patrol', text: 'The felt cat swats bunnies. It is not on your side. It is on its own side.', icon: '🐈' },
  { id: 'fury', title: 'Mitten Fury', text: 'Mittens slap harder and faster. One mitten, many grudges.', icon: '🧤' },
  { id: 'splash', title: 'Overfilled Mug', text: 'Coffee splashes soak the whole neighbourhood and slow harder.', icon: '🫗' },
  { id: 'fleet', title: 'Paper Navy', text: 'Boats launch an extra torpedo. Legally, a flotilla.', icon: '⛵' },
  { id: 'photo', title: 'Aggressive Photosynthesis', text: 'Seedlings shoot extra leaves. Sunlight is a weapon now.', icon: '🌱' },
  { id: 'magnet', title: 'Crumb Magnet', text: 'One extra crumb per bunny. They are tasty. Do not tell them.', icon: '🧲' },
  { id: 'dustpan', title: 'Dustpan Doctrine', text: 'Every shot does 1 more damage.', icon: '🧹' },
  { id: 'socks', title: 'Wet Socks', text: 'Bunnies walk 15% slower. They hate it. Squelch.', icon: '🧦' },
  { id: 'trophy', title: 'Participation Trophy', text: 'Trophies and medals bonk twice as hard. Everyone gets one.', icon: '🏆' },
  { id: 'vac', title: 'Tiny Vacuum', text: 'Every 8 seconds a bunny gets hoovered. Brrrrp.', icon: '🌀' },
  { id: 'nap', title: 'Free Nap', text: 'Waking an ornament costs 1 crumb less.', icon: '😴' },
  { id: 'foam', title: 'Memory Foam', text: 'Two eaten memories come back, slightly smug.', icon: '🧽', need: (g) => g.eaten > 0 },
  { id: 'penny', title: 'Lucky Penny', text: 'Plus 6 crumbs after every wave.', icon: '🪙' },
];

let G = null;
const QAS = { speed: 1, bot: false, holdPresentation: false };
const rand = () => (G ? G.rnd() : Math.random());
const reduced = () => LM.reduced();

// ───────────── setup ─────────────
function kindOf(it) {
  const id = it.data.id;
  if (PROP_KIND[id]) return PROP_KIND[id];
  return BONK_FORMS.includes(it.form) ? 'bonk' : 'spark';
}
function sync() {
  const g = G; if (!g) return;
  for (const c of LM.itemCells()) {
    const id = c.it.data.id;
    let tw = g.tw[id];
    if (!tw) tw = g.tw[id] = { id, kind: kindOf(c.it), awake: false, cd: 0, kick: -9, wokeAt: -9, eat: 0, eaters: 0, eaten: false, hitAt: -9, cx: 0, yf: 0, r: 0, title: c.it.data.title || 'Ornament' };
    tw.cx = c.cx; tw.yf = c.yf; tw.r = c.r; tw.cell = c; tw.it = c.it;
    g.rowY[c.r] = c.yf;
  }
  g.total = Object.keys(g.tw).length;
  const shelf = LM.S();
  if (g.shelf && shelf !== g.shelf) {
    for (const q of g.queue) q.row = g.tw[q.landmark]?.r ?? q.row;
    for (const b of g.bunnies) {
      const anchor = b.tgt || g.tw[b.landmark];
      if (!anchor) continue;
      const fraction = (b.x - g.shelf.left) / (g.shelf.right - g.shelf.left);
      b.row = anchor.r; b.yf = anchor.yf;
      b.x = b.state === 'eat' ? anchor.cx : shelf.left + fraction * (shelf.right - shelf.left);
    }
    g.shots.length = 0;
    const fit = LM.cam.fitShelf(); PAN.on = !!fit.tallFit; PAN.down = false;
    if (PAN.on) {
      const cue = g.tut && g.tw[g.cueId];
      PAN.y = panClamp(cue ? cue.yf + SH.H / 2 : shelf.top);
      LM.cam.set(LM.cam.goal.x, PAN.y, LM.cam.goal.dist); PAN.last = WORLD.t;
    }
    LM.cam.snap();
  }
  g.shelf = shelf;
}
function towers() { return G ? Object.values(G.tw) : []; }
function cost() { return Math.max(1, WAKE_COST - up('nap')); }
function up(id) { return (G && G.up[id]) || 0; }
function stat(tw) {
  const b = BASE[tw.kind], g = G;
  let rate = b.rate * (1 + 0.35 * up('espresso')), dmg = b.dmg + up('dustpan'), range = b.range;
  if (tw.kind === 'mitten') { rate *= 1 + 0.5 * up('fury'); dmg += 1 * up('fury'); }
  if (tw.kind === 'bonk') { dmg *= 1 + up('trophy'); range += 0.3 * up('trophy'); }
  return { rate, dmg, range, g };
}

// ───────────── waves ─────────────
function startWave(w) {
  const g = G;
  const M = g.M;
  g.wave = w; g.wt = 0; g.phase = 'wave'; g.wavePlaying = true; g.spawned = 0; g.kingSpawned = false; g.nextMinion = 99;
  g.prnd = g.daily ? LM.rng(LM.hash(g.daily.seed + ':w' + w)) : g.rnd;   // daily: the spawn pattern is the same for everyone
  g.waveEat0 = g.eaten; g.waveBit = false;
  const n = M.counts[w - 1], dur = M.secs[w - 1], mix = M.mix[w - 1];
  const bag = []; for (const k in mix) for (let i = 0; i < mix[k]; i++) bag.push(k);
  const standing = towers().filter(t => !t.eaten);
  if (!standing.length) return finish(!g.total);
  const rows = [...new Set(standing.map(t => t.r))];
  const landmarks = g.daily ? standing.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : rows.map(row => standing.find(t => t.r === row));
  // A daily entrance follows the same ornament even when the responsive shelf has different rows.
  const entrance = (t, type) => {
    const anchor = landmarks[Math.floor(g.prnd() * landmarks.length)];
    return { t, type, landmark: anchor.id, row: anchor.r, left: g.prnd() < .5 };
  };
  g.queue = [];
  const t0 = w === 1 ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const t = M.id === 'short' ? t0 + (dur - t0) * i / (n - 1) : t0 + dur * i / n;
    g.queue.push(entrance(t, bag[Math.floor(g.prnd() * bag.length)]));
  }
  if (w === M.W) g.queue.push(entrance(dur * 0.35, M.king));
  g.queue.sort((a, b) => a.t - b.t);
  if (w === 1) g.firstWave = g.queue.map(q => q.type + '@' + q.t.toFixed(2) + ':' + q.landmark + (q.left ? 'L' : 'R'));
  waveTitle(...M.names[w - 1]);
  g.hudKey = '';
}
function spawn(type, row, left, landmark) {
  const g = G, T = TYPES[type];
  if (g.bunnies.length > 44) return null;
  const rows = [...new Set(towers().filter((t) => !t.eaten).map((t) => t.r))];
  if (!rows.length) return null;
  if (row === undefined) row = rows[Math.floor(g.prnd() * rows.length)];
  const S = LM.S();
  if (left === undefined) left = g.prnd() < 0.5;
  const hpMul = T.boss ? 1 : 1 + 0.2 * (g.wave - 1);
  const b = { id: ++g.uid, type, row, landmark: landmark || towers().find(t => t.r === row)?.id, yf: g.rowY[row], x: left ? S.left - 0.5 : S.right + 0.5, dir: left ? 1 : -1, hp: T.hp * hpMul, max: T.hp * hpMul, r: T.r, slowUntil: 0, slowF: 1, state: 'walk', tgt: null, ph: g.rnd() * 6, flash: 0, T, dead: false, lastHit: '' };
  g.bunnies.push(b);
  if (g.spawnLog.length < 40) g.spawnLog.push(type + ':' + row + (left ? 'L' : 'R'));
  if (T.boss) {
    const line = T.mini ? "Kneel before the Lint Prince. Or don't. I am still learning." : 'Bow before the Lint King. I have no knees.';
    LM.say(() => bpos(b, 1.1), line, { who: T.mini ? 'The Lint Prince' : 'The Lint King', ms: 3600, tone: 'sass' });
    g.nextMinion = g.wt + 5;
  }
  return b;
}
function bpos(b, k = 0.5) { return [b.x, b.yf + b.r * 2 * k + 0.2, 1.0]; }

function endWave() {
  const g = G;
  recordWave(); g.wavePlaying = false;
  if (g.wave >= g.M.W) return finish(true);
  g.phase = 'choose';
  g.crumbs += 2 + 6 * up('penny');
  g.hudKey = '';
  const tk = g.token, w = g.wave;
  waveTitle('WAVE ' + w + ' CLEARED', 'The dust is regrouping. Pick something.', 900);
  setTimeout(() => {
    if (!G || G.token !== tk || G.over) return;
    const valid = POOL.filter((o) => !o.need || o.need(G));
    const opts = LM.shuffle(valid, G.daily ? LM.rng(LM.hash(G.daily.seed + ':up' + w)) : G.rnd).slice(0, 3);
    LM.choose({ eyebrow: 'WAVE ' + w + ' CLEARED · PICK ONE', title: 'Choose an upgrade', options: opts }).then((o) => {
      if (!G || G.token !== tk || G.over) return;
      applyUp(o.id);
      G.picks.push(o.id);
      startWave(w + 1);
    });
    G.choiceShown++;
    if (g.bot) setTimeout(() => { if (G === g && !g.over) document.querySelector('.lumen-choice')?.click(); }, 250);
  }, 1000);
}
// one emoji per wave for the share grid: green = no memory touched, yellow = some bitten, red = eaten
function recordWave() {
  const g = G;
  if (g.grid.length >= g.wave) return;
  g.grid.push(g.eaten > g.waveEat0 ? '🟥' : g.waveBit ? '🟨' : '🟩');
}
function applyUp(id) {
  const g = G;
  g.up[id] = (g.up[id] || 0) + 1;
  if (id === 'spare') g.crumbs += 4;
  if (id === 'foam') { let n = 2; for (const t of towers()) if (t.eaten && n > 0) { t.eaten = false; t.eat = 0; g.eaten--; n--; LM.say(t.it, 'I was gone. Now I am smug.', { who: t.title, ms: 2400, tone: 'sass' }); } }
  if (id === 'cat' && !g.cat) { const c = LM.char.make('cat'); c.p = [0, 0, 1.3]; c.x = 0; c.row = 0; c.swat = 0; g.cat = c; }
  g.hudKey = '';
}

// ───────────── towers ─────────────
function wake(id, free) {
  const g = G, tw = g.tw[id];
  if (!tw || tw.awake || tw.eaten) return false;
  if (!free) { if (g.crumbs < cost()) return false; g.crumbs -= cost(); }
  tw.awake = true; tw.wokeAt = g.t; tw.kick = g.t; tw.cd = 0.4;
  g.woken++; g.hudKey = '';
  LM.sfx('coin');
  if (!free) LM.say(tw.it, WAKE_LINES[tw.kind], { who: tw.title, ms: 2300, tone: 'sass' });
  return true;
}
function act(id) {
  const g = G, tw = g && g.tw[id];
  if (!tw || g.phase === 'choose' || g.phase === 'pick' || g.over) return;
  if (tw.eaten) return LM.say(tw.it, 'It is a heap now. Moment of silence.', { ms: 2200 });
  if (tw.awake) return info(tw);
  if (!wake(id, false)) LM.say(tw.it, 'Needs ' + cost() + ' crumbs. You have ' + g.crumbs + '.', { who: tw.title, ms: 2200, tone: 'sass' });
}
function level(tw) {
  return 1 + up(LEVEL_UP[tw.kind]);
}
// tap an awake ornament: what it does, its level, how hard and how often it hits
function info(tw) {
  LM.hush();
  const bubble = LM.say(tw.it, ' · ' + DESC[tw.kind], { who: tw.title + ' · Lv ' + level(tw), ms: 3500, tone: 'sass' });
  bubble.node.classList.add('td-info');
  LM.sfx('tick');
}
function fire(tw, b) {
  const g = G, s = stat(tw), k = tw.kind;
  const x0 = tw.cx, y0 = tw.yf + 0.55, sp = k === 'boat' ? 4.5 : k === 'bonk' ? 5.5 : 6.5;
  const by = g.rowY[b.row] + b.r;
  const lead = Math.hypot(b.x - x0, by - y0) / sp;
  const tx = b.x + (b.state === 'walk' ? b.dir * b.T.sp * lead : 0), ty = by;
  const ang = Math.atan2(ty - y0, tx - x0);
  const n = 1 + (k === 'seed' ? up('photo') : 0) + (k === 'boat' ? up('fleet') : 0);
  for (let i = 0; i < n; i++) {
    const a = ang + (n > 1 ? (i - (n - 1) / 2) * 0.22 : 0);
    g.shots.push({ x: x0, y: y0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, kind: k, dmg: s.dmg, left: s.range * 1.35, pierce: k === 'boat', hit: new Set(), spin: rand() * 6 });
  }
  tw.kick = g.t; tw.cd = 1 / s.rate;
  LM.sfx(k === 'bonk' ? 'bonk' : k === 'mug' ? 'splat' : 'zap');
}
function hitBunny(sh, b) {
  const g = G;
  if (b.T.dodge && !sh.pierce && rand() < b.T.dodge) { sh.hit.add(b.id); puff(b.x, g.rowY[b.row] + b.r, 2, '#ffffff'); return false; }
  let dmg = sh.dmg;
  b.flash = 0.12; b.lastHit = sh.kind;
  if (sh.kind === 'mitten') { const kb = 0.9 * (1 + 0.6 * up('fury')); b.x -= b.dir * (b.T.boss ? kb * 0.2 : kb); if (b.state === 'eat') { b.state = 'walk'; b.tgt = null; } }
  if (sh.kind === 'bonk') { b.x -= b.dir * 0.3; }
  if (sh.kind === 'mug') {
    const rad = 0.9 + 0.7 * up('splash'), f = 0.5 - 0.1 * up('splash');
    for (const o of g.bunnies) if (Math.abs(o.x - b.x) < rad && Math.abs(o.row - b.row) <= (up('splash') ? 1 : 0)) { o.slowUntil = g.t + 2.5; o.slowF = Math.min(o.slowF, Math.max(0.25, f)); }
    puff(b.x, g.rowY[b.row] + b.r, 4, '#6B4A2F');
  }
  if (up('cling')) { b.slowUntil = Math.max(b.slowUntil, g.t + 1.4); b.slowF = Math.min(b.slowF, 0.75); }
  if (sh.kind === 'key' && !b.T.boss && rand() < 0.12 + 0.15 * up('spare')) { dmg = 999; LM.say(() => bpos(b, 1.2), 'CLICK. Unlocked. Gone.', { ms: 1400 }); }
  b.hp -= dmg;
  puff(b.x, g.rowY[b.row] + b.r, 2, b.T.col);
  if (b.hp <= 0) kill(b, sh.kind);
  return true;
}
function kill(b, how) {
  const g = G;
  if (b.dead) return;
  b.dead = true; g.kills++;
  g.crumbs += b.T.crumb + up('magnet'); g.hudKey = '';
  puff(b.x, g.rowY[b.row] + b.r, b.T.boss ? 14 : 6, b.T.col);
  puff(b.x, g.rowY[b.row] + b.r, b.T.boss ? 8 : 2, '#FFD27F', true);
  LM.sfx('pop');
  if (b.T.boss) {
    g.bossDown = true; g.bossByMitten = how === 'mitten';
    LM.say(() => bpos(b, 1.2), b.T.mini ? 'I am telling my uncle.' : 'Tell my sock... I never loved it.', { who: b.T.mini ? 'The Lint Prince' : 'The Lint King', ms: 3000, tone: 'sass' });
  }
}
function puff(x, y, n, col, gold) {
  const g = G; if (!g) return;
  n = reduced() ? Math.ceil(n / 2) : n;
  for (let i = 0; i < n && g.puffs.length < 90; i++) g.puffs.push({ x, y, z: 1.05, vx: (rand() - 0.5) * 1.6, vy: 0.5 + rand() * 1.4, life: 0.7, max: 0.7, r: gold ? 0.07 : 0.06 + rand() * 0.06, col, gold: !!gold });
}

// ───────────── simulation ─────────────
function step(dt) {
  const g = G;
  g.t += dt;
  if (g.phase === 'wave') {
    g.wt += dt;
    if (g.M.id === 'short' && g.wave === 1 && g.wt >= 8 && !g.reminded) {
      g.reminded = true;
      const mug = g.tw['prop-mug'];
      if (mug && !mug.awake && !mug.eaten) {
        LM.say(mug.it, 'Still asleep. Out of protest.', { who: mug.title, ms: 2400, tone: 'sass' });
        fingerAt(mug.id, true);
      }
    }
    while (g.queue.length && g.queue[0].t <= g.wt) { const q = g.queue.shift(); spawn(q.type, q.row, q.left, q.landmark); g.spawned++; }
    if (g.nextMinion < 90 && g.wt >= g.nextMinion && g.bunnies.some((b) => b.T.boss && !b.dead)) { g.nextMinion = g.wt + 5; spawn('normal'); }
    simBunnies(dt); simTowers(dt); simShots(dt); simExtras(dt);
    if (g.bot) bot(dt);
    g.bunnies = g.bunnies.filter((b) => !b.dead && !b.gone);
    if (g.eaten >= Math.min(g.total, g.M.lose)) return finish(false);
    if (!g.queue.length && !g.bunnies.length && g.phase === 'wave') endWave();
  }
  for (const p of g.puffs) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= (p.gold ? 0.6 : 1.2) * dt; }
  g.puffs = g.puffs.filter((p) => p.life > 0);
  if (g.eaten + 0 !== g.lastEaten || g.crumbs !== g.lastCrumbs) g.hudKey = '';
}
function simBunnies(dt) {
  const g = G, S = LM.S();
  for (const t of towers()) t.eaters = 0;
  const eatT = EAT_T * (1 + 0.6 * up('night'));
  for (const b of g.bunnies) {
    b.ph += dt * (b.state === 'walk' ? 7 : 3); b.flash = Math.max(0, b.flash - dt);
    const slow = b.slowUntil > g.t ? b.slowF : 1;
    if (b.state === 'eat' && (!b.tgt || b.tgt.eaten)) { b.state = 'walk'; b.tgt = null; }
    if (b.state === 'walk') {
      let best = null, bd = 1e9;
      for (const t of towers()) if (!t.eaten && t.r === b.row) { const d = Math.abs(t.cx - b.x); if (d < bd) { bd = d; best = t; } }
      if (!best) {
        b.x += b.dir * b.T.sp * dt;
        if (b.x < S.left - 1 || b.x > S.right + 1) b.gone = true;
        continue;
      }
      if (bd > 0.1) b.dir = best.cx > b.x ? 1 : -1;
      const mv = Math.min(bd, b.T.sp * slow * (g.wave === 1 ? 0.8 : 1) * Math.pow(0.85, up('socks')) * dt);
      b.x += b.dir * mv;
      if (Math.abs(best.cx - b.x) < 0.12) { b.state = 'eat'; b.tgt = best; if (g.t - g.sayAt > 3.2 && !b.T.boss) { g.sayAt = g.t; LM.say(() => bpos(b, 1.1), LM.pick(BUNNY_LINES, rand), { ms: 2000 }); } }
    } else {
      const t = b.tgt;
      t.eaters++;
      t.eat += (dt * b.T.eat * (g.wave === 1 ? 0.7 : 1)) / eatT;
      t.dust = Math.max(t.dust || 0, Math.min(1, t.eat));
      g.waveBit = true;
      if (t.eat >= 1) {
        t.eat = 1; t.eaten = true; t.dust = 1; g.eaten++; g.hudKey = ''; g.lastEater = b.type;
        LM.sfx('squeak');
        LM.say(t.it, 'Goodbye, cruel cubby.', { who: t.title, ms: 2200, tone: 'sass' });
      }
    }
  }
  for (const t of towers()) if (!t.eaters && !t.eaten && t.eat > 0) t.eat = Math.max(0, t.eat - 0.08 * dt);
}
function simTowers(dt) {
  const g = G;
  for (const t of towers()) {
    if (!t.awake || t.eaten) continue;
    t.cd -= dt;
    if (t.cd > 0) continue;
    const s = stat(t);
    let best = null, bd = 1e9;
    for (const b of g.bunnies) {
      const d = Math.hypot(b.x - t.cx, g.rowY[b.row] + b.r - (t.yf + 0.5));
      if (d <= s.range && d < bd) { bd = d; best = b; }
    }
    if (best) fire(t, best); else t.cd = 0;
  }
}
function simShots(dt) {
  const g = G;
  for (const sh of g.shots) {
    sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.left -= Math.hypot(sh.vx, sh.vy) * dt; sh.spin += dt * 9;
    for (const b of g.bunnies) {
      if (b.dead || sh.hit.has(b.id)) continue;
      if (Math.hypot(b.x - sh.x, g.rowY[b.row] + b.r - sh.y) < b.r + 0.14) {
        sh.hit.add(b.id);
        if (hitBunny(sh, b) && !sh.pierce) { sh.left = 0; break; }
      }
    }
  }
  g.shots = g.shots.filter((s) => s.left > 0);
}
function simExtras(dt) {
  const g = G;
  if (up('vac')) {
    g.vacT -= dt;
    if (g.vacT <= 0) {
      g.vacT = 8;
      const c = g.bunnies.filter((b) => !b.T.boss && !b.dead).sort((a, b) => (b.state === 'eat') - (a.state === 'eat'))[0];
      if (c) { LM.say(() => bpos(c, 1.2), 'Brrrp. Hoovered.', { who: 'Tiny Vacuum', ms: 1500 }); c.hp = 0; kill(c, 'vac'); }
    }
  }
  const cat = g.cat;
  if (cat) {
    const counts = {}; for (const b of g.bunnies) counts[b.row] = (counts[b.row] || 0) + 1;
    let row = cat.row, bc = -1; for (const r in counts) if (counts[r] > bc) { bc = counts[r]; row = +r; }
    cat.row = row;
    const ty = (g.rowY[row] === undefined ? 0 : g.rowY[row]);
    cat.p[1] += (ty - cat.p[1]) * Math.min(1, dt * 4);
    const near = g.bunnies.filter((b) => b.row === row && !b.dead).sort((a, b) => Math.abs(a.x - cat.p[0]) - Math.abs(b.x - cat.p[0]))[0];
    cat.walk = 0; cat.reach = Math.max(0, (cat.reach || 0) - dt * 3);
    cat.swat -= dt;
    if (near) {
      const dx = near.x - cat.p[0];
      cat.fwd = [dx >= 0 ? 1 : -1, 0, 0];
      if (Math.abs(dx) > 0.8) { cat.p[0] += Math.sign(dx) * 2.6 * dt; cat.walk = 1; cat.ph += dt * 9; }
      else if (cat.swat <= 0) {
        cat.swat = 1.1 / (1 + 0.5 * (up('cat') - 1)); cat.reach = 1;
        near.hp -= 3; near.flash = 0.15; near.x += Math.sign(dx) * 0.6 * (near.T.boss ? 0.2 : 1); near.state = 'walk'; near.tgt = null;
        LM.sfx('bonk'); puff(near.x, g.rowY[near.row] + near.r, 3, '#ffffff');
        if (near.hp <= 0) kill(near, 'cat');
      }
    }
    cat.p[2] = 1.3;
  }
}
function bot(dt) {
  const g = G;
  g.botT -= dt;
  if (g.botT > 0) return;
  g.botT = 0.4;
  if (g.crumbs < cost()) return;
  let best = null, bs = -1;
  for (const t of towers()) {
    if (t.awake || t.eaten) continue;
    let s = 0;
    for (const b of g.bunnies) if (Math.abs(b.row - t.r) <= 1 && Math.abs(b.x - t.cx) < BASE[t.kind].range) s += 1;
    s += rand() * 0.5;
    if (s > bs) { bs = s; best = t; }
  }
  if (best) wake(best.id, false);
}

// ───────────── end ─────────────
function loseWhy(g) {
  const boss = g.bunnies.find(b => b.T.boss && !b.dead && !b.gone);
  if (boss) return boss.type;
  return g.wave === g.M.W ? 'last' : 'early';
}
function saveDust(g) {
  const dust = LM.store.get('clean.dust', {}) || {};
  let changed = false;
  for (const t of Object.values(g.tw)) {
    if ((t.dust || 0) <= (dust[t.id] || 0)) continue;
    dust[t.id] = t.dust;
    changed = true;
  }
  if (changed) LM.store.set('clean.dust', dust);
}
function finish(won) {
  const g = G;
  if (!g || g.over) return;
  g.over = true; g.phase = 'over'; g.won = won;
  clearInterval(g.clock); closeTut(); closePick();
  const left = g.total - g.eaten, W = g.M.W;
  if (g.wavePlaying) recordWave();
  saveDust(g);
  const score = g.kills * 10 + left * 40 + (won ? 600 : 0) + g.wave * 20;
  const stickers = [];
  if (won) {
    LM.stickers.award('td-night-shift', { name: 'Night Shift', emoji: '🌙', color: '#6A4CFF', from: 'Dust Night' });
    stickers.push('td-night-shift');
    if (g.eaten === 0) { LM.stickers.award('td-nothing-eaten', { name: 'Nothing Eaten', emoji: '🧼', color: '#2FB67C', from: 'Dust Night' }); stickers.push('td-nothing-eaten'); }
    if (g.bossByMitten) { LM.stickers.award('td-mitten-king', { name: 'Mitten Regicide', emoji: '🧤', color: '#FF6F6F', from: 'Dust Night' }); stickers.push('td-mitten-king'); }
  }
  g.why = won ? (g.M.id === 'long' && g.bossByMitten ? 'mitten' : g.M.id) : loseWhy(g);
  const title = won ? (g.eaten === 0 ? 'Not one memory was eaten.' : 'I saved ' + left + ' of ' + g.total + ' memories from the dust.') : 'The dust ate ' + g.eaten + ' memories.';
  const verdict = END_LINES[g.why];
  g.banner?.remove();
  g.api.shout(verdict, { small: true, ms: 1350 });
  const stats = [['waves', Math.min(g.wave, W) + '/' + W], ['bunnies popped', g.kills], ['memories left', left]];
  g.api.hud({ Wave: g.wave + '/' + W, Memories: left + '/' + g.total });
  g.api.end({ score, unit: 'pts', delay: 1500, won, title, verdict, stats, stickers, grid: g.grid.join('') });
}

// ───────────── hooks ─────────────
LM.on('shelf', (dt) => {
  const g = G; if (!g) return;
  sync();
  if (g.api.paused()) return;
  if (g.phase === 'wave') {
    g.acc += Math.min(dt || 0.016, 0.3) * QAS.speed * (g.ff ? 2 : 1);
    let n = 0;
    while (g.acc >= STEP && n < 150 && g.phase === 'wave') { step(STEP); g.acc -= STEP; n++; }
    if (n >= 150 || g.phase !== 'wave') g.acc = 0;
  }
  g.lastEaten = g.eaten; g.lastCrumbs = g.crumbs;
  const left = g.total - g.eaten;
  const key = [g.wave, g.crumbs, left, g.bunnies.length && g.bunnies.find((b) => b.T.boss && !b.dead) ? Math.ceil(g.bunnies.find((b) => b.T.boss && !b.dead).hp) : 0].join('|');
  if (key !== g.hudKey) {
    g.hudKey = key;
    const king = g.bunnies.find((b) => b.T.boss && !b.dead);
    const f = { Wave: Math.max(1, g.wave) + '/' + g.M.W, Crumbs: g.crumbs, Memories: left + '/' + g.total };
    if (king) f[king.T.mini ? 'Lint Prince' : 'Lint King'] = Math.max(0, Math.round((king.hp / king.max) * 100)) + '%';
    g.api.hud(f);
  }
}, 'td');

LM.on('cell', (c, goal) => {
  const g = G; if (!g) return goal;
  if (!c.it) return 0.45;
  const tw = g.tw[c.it.data.id];
  if (!tw) return 0.45;
  if (tw.eaten) return 0.12;
  const eatDim = 0.3 * tw.eat;
  return (tw.awake ? 1 : 0.45) - eatDim;
}, 'td');

LM.on('place', (it, t) => {
  const g = G; if (!g) return null;
  const tw = g.tw[it.data.id];
  if (!tw) return null;
  const RM = reduced();
  let dx = 0, dy = 0, dz = 0, roll = 0, yaw = 0;
  const since = g.t - tw.kick;
  if (tw.awake && since < 0.3) {
    const k = 1 - since / 0.3;
    dz = -0.12 * k;
    if (tw.kind === 'mitten') { roll = 0.5 * k; dx = 0.08 * k; }
    if (tw.kind === 'seed') dy = 0.05 * k;
    if (tw.kind === 'mug') roll = -0.18 * k;
    if (tw.kind === 'key') yaw = 0.6 * k;
    if (tw.kind === 'bonk') dy = 0.1 * k;
  }
  const w = g.t - tw.wokeAt;
  if (!RM && w >= 0 && w < 0.5) dy += 0.22 * Math.sin((w / 0.5) * Math.PI);
  if (tw.eaten) { roll += 0.35; }
  else if (tw.eaters > 0 && !RM) { dx += Math.sin(t * 38) * 0.025; roll += Math.sin(t * 29) * 0.05; }
  else if (!tw.awake && !RM) roll += Math.sin(t * 1.4 + tw.cx) * 0.02;
  return [dx, dy, dz, roll, yaw];
}, 'td');

// Phones show the cabinet as one tall stack that does not fit: drag up/down to look around, and when the
// visitor leaves the camera alone it drifts to the memory that is being eaten. A tap (no drag) wakes an ornament.
const PAN = { on: false, y: 0, x0: 0, y0: 0, startY: 0, moved: 0, down: false, last: -99 };
function panClamp(y) {
  const S = LM.S(), f = SC.fit;
  if (!S || !f || !S.box) return y;
  const hh = LM.cam.goal.dist * Math.tan(CAM.fov / 2) * (f.fh || 1);
  const lo = S.box.y0 + hh * 0.85, hi = S.box.y1 - hh * 0.85;
  return lo > hi ? (lo + hi) / 2 : clamp(y, lo, hi);
}
LM.on('pointer', (type, x, y) => {
  const g = G; if (!g || g.over) return;
  if (type === 'down') { PAN.x0 = x; PAN.y0 = y; PAN.moved = 0; PAN.down = true; PAN.startY = PAN.y; return; }
  if (type === 'move') {
    if (!PAN.down || !PAN.on) return;
    PAN.moved = Math.max(PAN.moved, Math.abs(y - PAN.y0), Math.abs(x - PAN.x0));
    if (PAN.moved > 10) {
      const wpp = (2 * SC.dist * Math.tan(CAM.fov / 2)) / Math.max(R.cssH, 1);
      PAN.y = panClamp(PAN.startY + (y - PAN.y0) * wpp); PAN.last = WORLD.t;
      LM.cam.set(LM.cam.goal.x, PAN.y, LM.cam.goal.dist);
    }
    return;
  }
  if (type !== 'up') { PAN.down = false; return; }
  const dragged = PAN.down && PAN.moved > 10;
  PAN.down = false;
  if (dragged || g.phase === 'choose') return;
  g.kb = false;
  for (const c of LM.itemCells()) {
    const r = LM.cellRect(c);
    if (r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { act(c.it.data.id); return; }
  }
}, 'td');
LM.on('shelf', (dt) => {
  const g = G; if (!g || !PAN.on || PAN.down || WORLD.t - PAN.last < 3) return;
  let hot = null;
  for (const id in g.tw) { const tw = g.tw[id]; if (tw.eaters > 0 && !tw.eaten && (!hot || tw.eaters > hot.eaters)) hot = tw; }
  if (!hot) return;
  PAN.y = panClamp(damp(PAN.y, hot.yf + SH.H / 2, 1.6, LM.stepDt(dt)));
  LM.cam.set(LM.cam.goal.x, PAN.y, LM.cam.goal.dist);
}, 'td');

LM.on('key', (type, key) => {
  const g = G; if (!g || type !== 'down' || g.over) return;
  if (g.phase === 'pick') {
    if (key === '1' || key === 's' || key === 'S' || key === 'Enter' || key === ' ') begin('short');
    else if (key === '2' || key === 'l' || key === 'L') begin('long');
    return;
  }
  if (g.phase === 'choose') return;
  if (key === 'f' || key === 'F' || (key === ' ' && !g.kb)) { toggleFF(); return; }
  const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  if (dirs[key]) {
    g.kb = true;
    const cur = g.tw[g.cursor] || towers()[0], d = dirs[key];
    let best = null, bs = 1e9;
    for (const t of towers()) {
      if (t === cur) continue;
      const ax = (t.cx - cur.cx) * d[0] + (t.yf - cur.yf) * d[1] * 0.9, pp = Math.abs((t.cx - cur.cx) * d[1]) + Math.abs((t.yf - cur.yf) * d[0]);
      if (ax <= 0.2) continue;
      const s = ax + pp * 2.5;
      if (s < bs) { bs = s; best = t; }
    }
    if (best) g.cursor = best.id;
  } else if (key === 'Enter' || key === ' ') { g.kb = true; if (!g.cursor) g.cursor = towers()[0].id; act(g.cursor); }
}, 'td');

// ───────────── drawing ─────────────
function drawBunny(b, t) {
  const g = G, T = b.T, r = b.r, yb = g.rowY[b.row], z = 1.0, x = b.x;
  const RM = reduced();
  const eating = b.state === 'eat';
  const bob = RM || eating ? 0 : Math.abs(Math.sin(b.ph)) * 0.05 * (r / 0.24);
  const sq = eating && !RM ? 1 + 0.1 * Math.sin(t * 18 + b.id) : 1;
  const col = b.flash > 0 ? '#FFFFFF' : b.slowUntil > g.t ? '#A8C9E6' : T.col;
  const cy = yb + r * 0.95 + bob;
  sph(x, cy, z, r * 1.05, r * sq, r * 1.0, C(col, 0.2), null, FELT);
  sph(x - r * 0.35, cy + r * 0.78, z - r * 0.1, r * 0.3, r * 0.22, r * 0.3, C(col, 0.2), null, FELT);   // tufts
  sph(x + r * 0.3, cy + r * 0.88, z - r * 0.1, r * 0.24, r * 0.2, r * 0.24, C(col, 0.2), null, FELT);
  const ey = cy + r * 0.2, wob = RM ? 0 : Math.sin(t * 9 + b.id) * r * 0.07;
  for (const s of [-1, 1]) {
    sph(x + s * r * 0.36, ey, z + r * 0.8, r * 0.3, r * 0.3, r * 0.28, C('#FFFFFF', 0.7), null, NONE);
    sph(x + s * r * 0.36 + b.dir * r * 0.08 + wob, ey - r * 0.04, z + r * 1.0, r * 0.15, r * 0.15, r * 0.12, C('#15131f', 0.8), null, NONE);
    const lift = RM || eating ? 0 : Math.max(0, Math.sin(b.ph + (s > 0 ? 0 : Math.PI))) * r * 0.3;
    sph(x + s * r * 0.45, yb + r * 0.12 + lift, z + r * 0.35, r * 0.28, r * 0.14, r * 0.38, C('#6c6a80', 0.3), null, FELT);
  }
  if (eating) sph(x, cy - r * 0.4, z + r * 0.92, r * 0.3, r * (0.06 + 0.1 * Math.abs(Math.sin(t * 14 + b.id))), r * 0.1, C('#3a2030', 0.2), null, NONE);
  if (b.type === 'sneaky') cyl(x, cy + r * 0.95, z, r * 0.55, r * 0.12, 0.02, 0.8, C('#2f2f46', 0.4));
  if (b.type === 'fast') box(x - b.dir * r * 1.5, cy, z, r * 0.5, r * 0.04, r * 0.04, 0.01, C('#FFFFFF', 0.2));
  if (T.boss) {
    cyl(x, cy + r * 1.0, z, r * 0.52, r * 0.18, 0.03, 0.85, C('#FFC83D', 0.8), null, METAL);
    for (const s of [-1, 0, 1]) star(x + s * r * 0.34, cy + r * 1.3, z, r * 0.16, C('#FFE27F', 0.9), glow(0.8));
    const f = Math.max(0, b.hp / b.max);
    box(x, cy + r * 1.75, z, r * 0.9, 0.05, 0.03, 0.02, C('#3a2a4a', 0.2));
    box(x - r * 0.9 * (1 - f), cy + r * 1.75, z + 0.02, r * 0.9 * f, 0.05, 0.03, 0.02, C('#FF6F8F', 0.4), glow(0.5));
  }
}
function drawShot(sh) {
  const z = 1.0, k = sh.kind;
  if (k === 'mug') sph(sh.x, sh.y, z, 0.1, 0.1, 0.1, C('#6B4A2F', 0.6), null, NONE);
  else if (k === 'key') box(sh.x, sh.y, z, 0.12, 0.04, 0.03, 0.01, C('#FFD27F', 0.9), glow(0.6), METAL, 0, 0, sh.spin);
  else if (k === 'mitten') sph(sh.x, sh.y, z, 0.13, 0.11, 0.08, C('#E44B4B', 0.3), glow(0.4), FELT);
  else if (k === 'boat') { box(sh.x, sh.y, z, 0.18, 0.05, 0.05, 0.02, C('#FFFFFF', 0.4), glow(0.6)); box(sh.x + 0.2, sh.y, z, 0.05, 0.03, 0.04, 0.01, C('#FFE0F0', 0.4), glow(0.6)); }
  else if (k === 'seed') sph(sh.x, sh.y, z, 0.12, 0.05, 0.05, C('#6BCB5A', 0.5), glow(0.5), NONE, 0, 0, sh.spin);
  else if (k === 'bonk') star(sh.x, sh.y, z, 0.2, C('#FFC83D', 0.9), glow(1.2), 0, 0, sh.spin);
  else star(sh.x, sh.y, z, 0.16, C('#FF9AD8', 0.9), glow(1.2), 0, 0, sh.spin);
}
LM.on('emit', (B, t) => {
  const g = G; if (!g) return;
  EP = null;
  const afford = g.crumbs >= cost() && g.phase !== 'choose';
  for (const tw of towers()) {
    const col = BASE[tw.kind].col;
    if (tw.eaten) {
      const x = tw.cx, y = tw.yf;
      sph(x, y + 0.14, 1.0, 0.34, 0.16, 0.2, C('#8D8AA2', 0.2), null, FELT);
      sph(x - 0.16, y + 0.28, 1.02, 0.17, 0.13, 0.15, C('#9D9AAE', 0.2), null, FELT);
      for (const s of [-1, 1]) { sph(x + s * 0.09, y + 0.3, 1.12, 0.06, 0.06, 0.04, C('#FFFFFF', 0.7), null, NONE); sph(x + s * 0.09, y + 0.27, 1.15, 0.03, 0.03, 0.02, C('#15131f', 0.8), null, NONE); }
      continue;
    }
    if (tw.awake) {
      tor(tw.cx, tw.yf + 0.03, 0.72, 0.5, 0.025, C(col, 0.6), glow(1.1 + 0.4 * Math.sin(t * 3 + tw.cx)));
      star(tw.cx, tw.yf + 1.3, 0.7, 0.1, C(col, 0.9), glow(1.3));
    } else if (afford) {
      star(tw.cx, tw.yf + 1.3 + (reduced() ? 0 : 0.05 * Math.sin(t * 3 + tw.cx)), 0.9, 0.13, C('#FFD27F', 0.9), glow(1.0));
    }
  }
  if (g.kb && g.cursor && g.tw[g.cursor]) { const c = g.tw[g.cursor]; tor(c.cx, c.yf + 0.6, 1.1, 0.7, 0.03, C('#FFFFFF', 0.8), glow(1.6), Math.PI / 2, 0, 0); }
  for (const b of g.bunnies) drawBunny(b, t);
  for (const sh of g.shots) drawShot(sh);
  for (const p of g.puffs) {
    const k = p.life / p.max;
    if (p.gold) star(p.x, p.y, p.z, p.r * 2 * (0.4 + k), C('#FFD27F', 0.9), glow(1.2));
    else sph(p.x, p.y, p.z, p.r * (2 - k), p.r * (2 - k), p.r * (2 - k), C(p.col, 0.2), null, FELT);
  }
  if (g.cat) LM.char.draw(g.cat);
}, 'td');

// ───────────── start screens ─────────────
function waveTitle(title, sub, ms = 2400) {
  const g = G, hud = document.querySelector('.lumen-hud');
  if (!hud) return;
  g.banner?.remove();
  const node = LM.el('div', { class: 'td-wave', role: 'status' }, LM.el('b', { text: title }), LM.el('em', { text: sub }));
  g.banner = node; g.bannerUntil = WORLD.t + ms / 1000; hud.append(node);
}
// The menu and tutorial use visible wall time, independently of render rate and 2×.
function screenClock(g) {
  let stamp = performance.now();
  g.clock = setInterval(() => {
    const now = performance.now();
    if (!QAS.holdPresentation && !g.api.paused() && !document.hidden) {
      g.pt += (now - stamp) / 1000;
      if (g.phase === 'pick') {
        const left = Math.max(0, Math.ceil(PICK_T - g.pt));
        if (left !== g.pickSeconds) { g.pickSeconds = left; g.pickCount.textContent = 'Short night starts by itself in ' + left + '…'; }
        if (g.pt >= PICK_T) begin('short');
      } else if (g.phase === 'intro' && g.pt >= TUT_T) {
        clearInterval(g.clock); closeTut(); startWave(1);
      }
    }
    stamp = now;
  }, 75);
}
function showPick() {
  const g = G, btn = (id, cls, head, sub) => LM.el('button', { class: 'td-pickbtn ' + cls, type: 'button', 'data-mode': id, on: { click: (e) => { e.stopPropagation(); begin(id); } } }, LM.el('b', { text: head }), LM.el('i', { text: sub }));
  g.pickCount = LM.el('em', { class: 'td-pickc', text: 'Short night starts by itself in ' + PICK_T + '…' });
  g.pickNode = LM.el('div', { class: 'td-pick', role: 'group', 'aria-label': 'How long is tonight?' },
    LM.el('p', { text: 'How long is tonight?' }),
    LM.el('div', { class: 'td-pickrow' }, btn('short', 'main', 'Short night (90 s)', '3 waves · The Lint Prince'), btn('long', '', 'Long night (3 min)', '6 waves · The Lint King')),
    g.pickCount);
  LM.layer().append(g.pickNode);
  requestAnimationFrame(() => g.pickNode && g.pickNode.classList.add('on'));
}
function closePick() { const g = G; if (g && g.pickNode) { const n = g.pickNode; g.pickNode = null; g.pickCount = null; n.classList.remove('on'); setTimeout(() => n.remove(), 250); } }
function closeTut() {
  const g = G; if (!g || !g.tut) return;
  g.finger?.remove(); const node = g.tut; g.tut = null; node.classList.remove('on'); setTimeout(() => node.remove(), 230);
}
function fingerAt(id, once = false) {
  const g = G;
  g.finger?.remove(); g.cueId = id;
  const finger = LM.el('span', { class: 'td-tap' + (once ? ' once' : ''), 'aria-hidden': 'true', text: '👆' });
  g.finger = finger; LM.layer().append(finger); positionFinger();
  if (once) setTimeout(() => finger.remove(), 950);
}
function positionFinger() {
  const g = G, cell = g?.tw[g.cueId]?.cell;
  if (!g?.finger?.isConnected || !cell) return;
  const r = LM.cellRect(cell); if (!r) return;
  g.finger.style.left = (r.x + r.w / 2) + 'px';
  g.finger.style.top = (r.y + r.h * .53) + 'px';
}
function nearestSleeper() {
  let nearest = null, best = Infinity;
  for (const t of towers()) {
    if (t.awake || t.eaten) continue;
    const r = LM.cellRect(t.cell); if (!r) continue;
    const x = r.x + r.w / 2, y = r.y + r.h * .53;
    const offscreen = x < 0 || x > R.cssW || y < 0 || y > R.cssH;
    const distance = Math.hypot(x - R.cssW / 2, y - R.cssH / 2) + (offscreen ? 10000 : 0);
    if (distance < best) { best = distance; nearest = t; }
  }
  return nearest;
}
LM.on('frame', () => {
  positionFinger();
  if (G?.banner && !QAS.holdPresentation && WORLD.t >= G.bannerUntil) { G.banner.remove(); G.banner = null; }
}, 'td');
function begin(mode) {
  const g = G; if (!g || (g.phase !== 'pick' && g.phase !== 'init')) return;
  g.M = MODES[mode] || MODES.short; g.mode = g.M.id;
  closePick();
  g.phase = 'intro'; g.pt = 0;
  const short = g.M.id === 'short';
  if (!short && g.tw['prop-mug']) wake('prop-mug', true);
  const cue = short ? (g.tw['prop-mug'] || nearestSleeper()) : nearestSleeper();
  if (PAN.on && cue) {
    PAN.y = panClamp(cue.yf + SH.H / 2);
    LM.cam.set(LM.cam.goal.x, PAN.y, LM.cam.goal.dist); LM.cam.snap(); PAN.last = WORLD.t;
  }
  g.api.hud({ Wave: '1/' + g.M.W, Crumbs: g.crumbs, Memories: g.total + '/' + g.total });
  g.hudKey = '';
  const teachMug = short && !!g.tw['prop-mug'];
  const instruction = teachMug ? 'Tap an ornament to wake it.' : 'Tap a sleeping ornament to wake it.';
  const sub = teachMug ? 'The mug is asleep. Waking costs 3 crumbs. You have 6.' : cost() + ' crumbs. A star means you can afford it.' + (PAN.on ? ' Drag up and down to look around.' : '');
  g.tut = LM.el('div', { class: 'td-tut', role: 'status' }, LM.el('b', { text: instruction }), LM.el('em', { text: sub }));
  LM.layer().append(g.tut);
  if (cue) fingerAt(cue.id);
  requestAnimationFrame(() => g.tut && g.tut.classList.add('on'));
}
function toggleFF() {
  const g = G; if (!g || g.over || (g.phase !== 'intro' && g.phase !== 'wave')) return;
  g.ff = !g.ff;
  const b = document.querySelector('.td-ff');
  if (b) { b.setAttribute('aria-pressed', String(g.ff)); b.classList.toggle('on', g.ff); }
  LM.sfx('tick');
}
LM.style(`
.td-pick { position: absolute; left: 50%; top: 34%; transform: translate(-50%, -50%) scale(.9); width: min(560px, calc(100vw - 24px)); padding: 16px; border-radius: 24px; background: #fff; box-shadow: var(--shadow); text-align: center; opacity: 0; transition: opacity .2s, transform .3s; }
.td-pick.on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.td-pick p { margin: 0 0 10px; font-family: var(--font-display); font-weight: 900; font-size: 20px; color: var(--ink); }
.td-pickrow { display: flex; gap: 10px; }
.td-pickbtn { flex: 1; min-height: 84px; padding: 12px 10px; border-radius: 18px; border: 2px solid #dcd8f5; background: #f4f2ff; color: var(--ink); cursor: pointer; font: inherit; display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.td-pickbtn.main { background: #6A4CFF; border-color: #6A4CFF; color: #fff; }
.td-pickbtn b { font-family: var(--font-display); font-size: 21px; font-weight: 900; }
.td-pickbtn i { font-style: normal; font-size: 12.5px; font-weight: 650; opacity: .85; }
.td-pickc { display: block; margin-top: 10px; font-style: normal; font-size: 12.5px; font-weight: 700; color: #6b6b85; }
@media (max-width: 560px) { .td-pickrow { flex-direction: column; } .td-pickbtn { min-height: 66px; } .td-pick { top: 40%; } }
.td-tut { position: absolute; left: 50%; bottom: max(8%, 28px); transform: translateX(-50%) scale(.94); width: min(420px, calc(100vw - 24px)); padding: 18px 20px; border-radius: 26px; background: #1d1d2b; color: #fff; text-align: center; box-shadow: var(--shadow); opacity: 0; transition: opacity .2s, transform .35s; pointer-events: none !important; }
.td-tut.on { opacity: 1; transform: translateX(-50%) scale(1); }
.td-tut b { display: block; font-family: var(--font-display); font-size: clamp(34px, 5.4vw, 48px); font-weight: 900; line-height: 1.1; }
.td-tut em { display: block; margin-top: 6px; font-style: normal; font-size: 13.5px; font-weight: 650; color: #cfc8ff; }
.td-tap { position: absolute; font-size: clamp(28px, 4vw, 42px); line-height: 1; margin-left: -.5em; pointer-events: none !important; filter: drop-shadow(0 2px 2px #392d63); animation: tdTap .85s ease-in-out infinite alternate; transform-origin: 50% 0; }
@keyframes tdTap { to { transform: translateY(5px) scale(.91); } }
@media (prefers-reduced-motion: reduce) { .td-tap { animation: none; } }
.td-tap.once { animation-iteration-count: 1; }
.td-info strong { display: inline; font-size: inherit; letter-spacing: 0; text-transform: none; }
.lumen-game-td .lumen-shout.small { width: min(600px, calc(100% - 28px)); padding: 14px 20px; border-radius: 22px; background: #faf7ff; box-shadow: var(--shadow); }
.td-ff { white-space: nowrap; }
.td-ff.on { background: #6A4CFF !important; color: #fff !important; }
.td-wave { position: absolute; top: calc(100% + 6px); left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100% - 20px); padding: 8px 16px; border-radius: 20px; background: #faf7ff; color: #352554; box-shadow: var(--shadow); text-align: center; pointer-events: none !important; }
.td-wave b { display: block; font: 900 clamp(18px, 4.5vw, 28px)/1.1 var(--font-display); }
.td-wave em { display: block; margin-top: 3px; font: 650 12px/1.2 var(--font-ui); }
@media (max-width: 560px) {
  .lumen-game-td .lumen-hud { align-items: flex-start; }
  .lumen-game-td .lumen-hud-name { max-width: none; min-width: 0; }
  .lumen-game-td .lumen-hud-btns { flex: none; gap: 4px; }
  .lumen-game-td .lumen-hud-btns .pill { padding: 0 8px; }
}
`);

// ───────────── the game ─────────────
LM.arcade.register({
  id: 'td', name: 'Dust Night', daily: true, icon: '🌙', color: '#6A4CFF', unit: 'pts', better: 'high',
  line: 'At night the dust bunnies come to eat your memories. Your ornaments object.',
  start(api) {
    const seed = api.daily ? api.daily.seed : LM.hash('dust-night' + Date.now());
    G = {
      M: MODES.short, daily: api.daily || null, prnd: null, firstWave: [], spawnLog: [], grid: [], waveEat0: 0, waveBit: false, wavePlaying: false, ff: false, pt: 0, lastEater: '', why: '', pickCount: null, tut: null,
      api, token: Math.random(), rnd: LM.rng(seed), t: 0, acc: 0, wt: 0, wave: 0, phase: 'pick', tw: {}, rowY: {}, bunnies: [], shots: [], puffs: [], queue: [], uid: 0,
      crumbs: 6, kills: 0, eaten: 0, total: 0, up: {}, picks: [], cat: null, vacT: 8, sayAt: -9, hudKey: '', over: false, won: false, bossDown: false, bossByMitten: false,
      woken: 0, choiceShown: 0, kb: false, cursor: '', bot: QAS.bot, botT: 0, spawned: 0, nextMinion: 99, lastEaten: 0, lastCrumbs: 0, rule: null,
    };
    LM.companions(false);
    LM.exposure(0.5);
    const fit = LM.cam.fitShelf(); LM.cam.snap();
    PAN.on = !!(fit && fit.tallFit); PAN.y = LM.cam.goal.y; PAN.down = false; PAN.last = -99;
    if (PAN.on) { PAN.y = panClamp(LM.S() ? LM.S().top : PAN.y); LM.cam.set(LM.cam.goal.x, PAN.y, LM.cam.goal.dist); LM.cam.snap(); }
    sync();
    for (const id of Object.keys(PROP_KIND)) if (id !== 'prop-mug' && G.tw[id]) wake(id, true);
    G.cursor = Object.keys(G.tw).find((id) => !G.tw[id].awake) || '';
    G.prnd = G.rnd;
    const btns = document.querySelector('.lumen-hud-btns');
    if (btns) btns.prepend(LM.el('button', { class: 'pill glass td-ff', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Fast forward (F)', title: 'Fast forward (F)', text: '⏩ 2×', on: { click: (e) => { e.stopPropagation(); toggleFF(); } } }));
    api.hud({ Wave: '1/3', Crumbs: G.crumbs, Memories: G.total + '/' + G.total });
    if (G.daily) begin('short'); else showPick();
    screenClock(G);
  },
  stop() {
    const g = G;
    G = null;                                   // every td hook now answers nothing: cells, offsets and cubbies are back to normal
    if (g) { clearInterval(g.clock); g.tut?.remove(); g.finger?.remove(); g.pickNode?.remove(); g.banner?.remove(); if (!g.over) saveDust(g); }
    const x = document.querySelector('.lumen-choices')?.closest('.lumen-panel')?.querySelector('.lumen-x'); if (x) x.click();   // an open upgrade panel
    LM.exposure(1); LM.companions(true); LM.hush();
  },
});

// ───────────── QA helpers ─────────────
LM.qa.td = {
  holdPresentation(on) { QAS.holdPresentation = !!on; },
  bot(on = true) { QAS.bot = !!on; if (G) G.bot = !!on; },
  speed(n) { QAS.speed = Math.max(0.1, +n || 1); },
  state() {
    const g = G;
    if (!g) return null;
    const boss = g.bunnies.find(b => b.T.boss && !b.dead);
    return { mode: g.M.id, W: g.M.W, ff: g.ff, daily: !!g.daily, grid: g.grid.join(''), boss: boss?.type || '', bossPos: boss ? bpos(boss) : null, panning: PAN.on, cameraY: PAN.y, cursor: g.cursor, countdown: g.pt, why: g.why, firstWave: g.firstWave.slice(), spawnLog: g.spawnLog.slice(0, 6), pick: !!g.pickNode, tut: !!g.tut, phase: g.phase, wave: g.wave, crumbs: g.crumbs, kills: g.kills, eaten: g.eaten, total: g.total, picks: g.picks.slice(), choiceShown: g.choiceShown, up: { ...g.up }, bunnies: g.bunnies.length, awake: towers().filter((t) => t.awake).map((t) => t.id), over: g.over, won: g.won, cost: cost(), cat: !!g.cat, t: +g.t.toFixed(1), speed: QAS.speed };
  },
  win() { if (G) finish(true); },
  lose() { if (G) { G.eaten = Math.max(G.eaten, G.M.lose); finish(false); } },
  mode(m) { if (G) begin(m); },
  skipToWave(w) {
    if (!G || G.over || !['intro', 'wave'].includes(G.phase) || w < 1 || w > G.M.W) return;
    clearInterval(G.clock); closeTut(); G.bunnies.length = G.shots.length = 0; startWave(w);
  },
  ff() { toggleFF(); return G ? G.ff : false; },
  bite(id, n = 1, eater = 'normal') {
    const t = G?.tw[id]; if (!t) return;
    t.eat = Math.max(0, Math.min(1, n)); t.dust = Math.max(t.dust || 0, t.eat);
    if (t.eat > 0) G.waveBit = true;
    if (t.eat === 1 && !t.eaten) { t.eaten = true; G.eaten++; G.lastEater = eater; }
  },
  wakeAll() { if (G) for (const t of towers()) wake(t.id, true); },
  info(id) { const t = G && G.tw[id]; if (t) info(t); },
  spawn(type, row) { return G ? !!spawn(type, row) : false; },
  restored() { let off = 0, dim = 0; for (const it of LM.items()) if (PLAY.place(it, 1)) off++; for (const c of LM.cells()) if (PLAY.cell(c, 1) !== 1) dim++; return { exposure: +PLAY.exposure.toFixed(3), offsets: off, dimmed: dim, active: LM.active }; },
  crumbs(n) { if (G) { G.crumbs = n; G.hudKey = ''; } },
};
