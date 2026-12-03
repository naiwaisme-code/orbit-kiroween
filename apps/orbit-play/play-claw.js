// ORBIT Play · Arcade · Butterfingers: a wobbly claw shelves memories; crooked stays crooked.
// Positions are kept relative to the target cubby (ox, oy, oz), so a window resize cannot break a drop.
// The one 'always' hook (place) applies the saved crooked poses everywhere, keyed by item id.
const GID = 'claw';
const { box, cyl, sph, tor, C, PAL, NONE, METAL, MATTE } = LUMEN.g;
const QAH = LUMEN.qa.claw = { bot: null, speed: 1, tourSpeed: 1 };
let AIM = null;                                       // QA: freeze the claw at this offset

// ───────────── tuning ─────────────
const ROUNDS = 5, GRAV = 11, LF = 1.45;              // drops per round, gravity, full pendulum length (rail to memory centre)
const RAIL_UP = 2.45, RAIL_Z = 1.3;                  // rail height above the cubby floor, rail distance from the wall
const FIT = 0.42, WALL = 0.70;                       // |offset| that still fits / that leans on the divider; beyond = bonk
const KEY = 'claw.poses';

// ───────────── saved crooked poses: { id: [dx, dy, dz, roll, yaw] } ─────────────
let POSES = LUMEN.store.get(KEY, {}) || {};
if (typeof POSES !== 'object' || Array.isArray(POSES)) POSES = {};
const savePoses = () => LUMEN.store.set(KEY, POSES);
const crookedPct = (p) => Math.round(clamp(Math.abs(p[3]) * 57.3 * 0.95 + Math.abs(p[0]) * 35 + (Math.abs(p[4]) > 2 ? 90 : 0) + (Math.abs(p[1]) > 0.2 ? 6 : 0), 0, 100));
const crookedCount = () => Object.values(POSES).filter((p) => crookedPct(p) > 0).length;
let liveId = null;                                    // the memory the claw is moving right now (its saved pose must not add on top)

LUMEN.on('place', (it) => {
  const p = POSES[it.data.id];                        // cheap: one property lookup per item per frame
  return p && !(liveId === it.data.id) ? p : null;
}, 'always');

// ───────────── copy ─────────────
const NAMES = { 'prop-key': 'The key to nothing', 'prop-mug': 'The enamel mug', 'prop-mitten': 'The lone mitten', 'prop-boat': 'The paper boat', 'prop-seedling': 'The seedling' };
const TAGS = [[95, 'Suspicious.'], [85, 'Show-off.'], [65, 'Acceptable. Barely.'], [40, 'Artistic.'], [20, 'Brave.'], [5, 'Bold.'], [0, 'Gravity won.']];
const tagFor = (n) => TAGS.find((t) => n >= t[0])[1];
const OPERATOR = [
  'Operator: please do not look at the claw. It knows.',
  'Operator: the claw has 40 years of experience. In a different job.',
  'Operator: grip strength is a state of mind.',
  'Operator: this is fine. It is always fine, right up until it is not.',
  'Operator: aim for the middle. The claw aims for drama.',
  'Operator: hold steady. Nobody told the cable.',
];
const RELEASE = ['Releasing. Spiritually.', 'Bye, memory.', 'Opening hand. Closing eyes.', 'Letting go. Like the therapist said.'];
const RETRY = ['Trying again, with confidence it has not earned.', 'The floor is just a very low shelf.', 'Fetching it. Do not make eye contact.', 'New plan: the same plan, but louder.'];
const COMPLAIN = {
  'prop-key': { good: 'I open nothing, and I do it straight.', mid: 'Slightly off. Like my usefulness.', bad: 'Put me back in the lock. Any lock.' },
  'prop-mug': { good: 'Level. Do not spill anything. There is nothing in me.', mid: 'I am not chipped. I am leaning.', bad: 'I contain nothing and I still feel spilled.' },
  'prop-mitten': { good: 'Finally. A hand-shaped silence.', mid: 'I have lost my other half and now my balance.', bad: 'This is why I live alone.' },
  'prop-boat': { good: 'Fully seaworthy. On a shelf. Do not ask me to float.', mid: 'The water is wherever you put me.', bad: 'Land ho. Wrong land. Wrong angle.' },
  'prop-seedling': { good: 'Growing straight. Out of spite.', mid: 'I will grow toward the light. Even sideways.', bad: 'I am now growing toward the floor. Thanks.' },
};
const SASS_OPEN = ['It stays crooked. That is character.', 'Yes, it leans. The claw did that. The claw is not sorry.', 'Do not straighten it. It has plans.', 'Still tilted. Still proud.'];
const VERDICTS = [
  [80, 'Your hands are steady. The claw is alarmed.'],
  [50, 'Mostly shelved. Partly sculpted.'],
  [20, 'Every memory now has a lean. That is a personality.'],
  [0, 'You did not shelve them. You performed gravity at them.'],
];
const TITLES = [
  [80, 'I shelved five memories nearly straight. The claw wants a word.'],
  [50, 'I shelved five memories. Four of them have opinions about it.'],
  [20, 'I shelved five memories at angles that have names in geometry.'],
  [0, 'I dropped five memories into a shelf-shaped argument and lost.'],
];
// special endings win over the score bands: each way a round can go has its own line
const SPECIAL = {
  perfect: ['I shelved five memories dead straight. The claw has filed a complaint.', 'Five for five. Nothing leans. Nothing trusts me either.'],
  floor: ['I bonked memories off the floor three times and shelved them anyway.', 'The floor was my shelf for a while. The memories have notes.'],
  flip: ['I shelved a memory upside down and called it a design choice.', 'One memory is now facing the wall. On purpose, I say.'],
};
const band = (arr, n) => arr.find((a) => n >= a[0])[1];
const STICKERS = {
  first: ['claw-first', { name: 'Butterfingers', emoji: '🦾', color: '#FFB347', from: 'Butterfingers' }],
  perfect: ['claw-perfect', { name: 'Suspiciously Straight', emoji: '📏', color: '#55C48A', from: 'Butterfingers' }],
  chaos: ['claw-chaos', { name: 'Gravity Enjoyer', emoji: '🌀', color: '#FF6FA8', from: 'Butterfingers' }],
  bonk: ['claw-bonk', { name: 'Floor Is a Shelf', emoji: '💥', color: '#55A8FF', from: 'Butterfingers' }],
  flip: ['claw-flip', { name: 'Interesting Angle', emoji: '🙃', color: '#9F86FF', from: 'Butterfingers' }],
};

// ───────────── state ─────────────
const G = {
  api: null, order: [], drop: 0, phase: 'off', t: 0, tt: 0, bonks: 0,
  tx: 0, txv: 0, th: 0, thv: 0, lift: 0, open: 0,
  pat: null, rnd: null, grid: [], dropBonk: [], cur: null, results: [], flags: { bonk: false, flip: false }, hidden: null,
  pose: { ox: 0, oy: 0, oz: 0, roll: 0, yaw: 0 }, from: null, ball: null, settle: null, lastN: null, said: 0, ruleNode: null,
};
const OFFSET0 = (id) => { const p = POSES[id]; return p ? { ox: p[0], oy: p[1], oz: p[2], roll: p[3], yaw: p[4] } : { ox: 0, oy: 0, oz: 0, roll: 0, yaw: 0 }; };
const curItem = () => (G.cur ? LUMEN.itemById(G.cur) : null);
const curCell = () => { const it = curItem(); return it && it.cell ? it.cell : null; };
const speedK = () => (ENV.reduced ? 0.7 : 1);
const hC = (it) => (it.bounds ? it.bounds[0] : 0.4) * (it.big || 1);        // centre height above the board
const wC = (it) => 0.33 * (it.big || 1);                                       // half width of the little plinth

// the claw's trolley: slow envelope makes it sometimes nearly stop, which is how perfect drops happen
// G.pat holds the swing and drift pattern of this drop. It comes from the seeded rng (api.daily.seed in a daily round),
// so everybody who plays the daily gets the same swing.
const PAT0 = { k: 1, p1: 0, p2: 0.7, p3: 1, p4: 0, wob: 1 };
function trolley(t) {
  const P = G.pat || PAT0;
  const k = (1.1 + 0.28 * G.drop) * P.k, w = k * speedK(), env = 0.2 + 0.8 * Math.abs(Math.sin(0.5 * t + P.p2));
  const wob = ENV.reduced ? 0 : 0.14 * Math.sin(w * 2.3 * t + P.p3);
  return 0.95 * env * Math.sin(w * t + P.p1) + wob * env + 0.12 * Math.sin(0.8 * t + P.p4);
}
function makePattern(r) {
  return { k: +(0.9 + r() * 0.25).toFixed(3), p1: +(r() * 6.28).toFixed(3), p2: +(r() * 3).toFixed(3), p3: +(r() * 6.28).toFixed(3), p4: +(r() * 6.28).toFixed(3), wob: +(0.8 + r() * 0.5).toFixed(3) };
}

function stepClaw(dt) {
  const e = 0.03, t = G.tt;
  const x0 = trolley(t - e), x1 = trolley(t), x2 = trolley(t + e);
  const acc = (x2 - 2 * x1 + x0) / (e * e);
  G.tx = x1; G.txv = (x2 - x0) / (2 * e);
  const P = G.pat || PAT0, wobble = ENV.reduced ? 0 : P.wob * (0.55 * Math.sin(2.1 * t + P.p4) + 0.35 * Math.sin(3.3 * t + P.p3));
  G.thv += (-(9.8 / LF) * Math.sin(G.th) - (acc * Math.cos(G.th)) / LF - 0.45 * G.thv + wobble) * dt;
  G.th += G.thv * dt;
  G.th = clamp(G.th, -0.9, 0.9);
  G.tt += dt;
}

// ───────────── what happens when it lets go (pure) ─────────────
function outcome(s) {
  // s: { ox, oy, vx, vy, roll, w, h }
  const tf = (s.vy + Math.sqrt(s.vy * s.vy + 2 * GRAV * Math.max(s.oy, 0.05))) / GRAV;       // time to reach the board
  const land = s.ox + s.vx * tf;
  const rate = s.vx * 2.2 + (s.ox + land) * 0.5 * 3;                                        // spin picked up in the air (rad/s)
  const phi = s.roll + rate * tf;
  const a = Math.abs(land), sg = land >= 0 ? 1 : -1;
  const r = { tf, land, rate, phi, sg, kind: 'floor', f: 0, oxf: land, yaw: clamp(s.vx * 0.12, -0.5, 0.5), flip: false };
  if (a >= WALL) { r.kind = 'bonk'; r.n = 0; return r; }
  if (a > FIT) {
    r.kind = 'lean';
    const k = (a - FIT) / (WALL - FIT);
    r.oxf = sg * (FIT + (a - FIT) * 0.25);
    r.f = -sg * (0.35 + 0.7 * k);                      // top leans onto the divider
  } else if (Math.abs(phi) < 0.8) r.f = phi * 0.8;
  else if (Math.abs(phi) < 1.4) r.f = Math.sign(phi) * 1.45;                                // falls over onto its side
  else if (phi < 0) { r.f = -Math.PI; r.flip = true; }
  else { r.f = 0; r.yaw = Math.PI; r.facing = true; }                                    // lands upside down
  r.oyf = s.h * Math.abs(Math.cos(r.f)) + s.w * Math.abs(Math.sin(r.f)) - s.h;
  r.n = Math.round(clamp(100 - Math.abs(r.f) * 57.3 * 0.95 - Math.abs(r.oxf) * 35 - (r.kind === 'lean' ? 10 : 0) - (r.facing ? 95 : 0), 0, 100));
  return r;
}
function releaseState() {
  const it = curItem(), c = curCell();
  if (!it || !c) return null;
  const h = hC(it);
  const hx = G.tx + LF * Math.sin(G.th), hy = RAIL_UP - h - LF * Math.cos(G.th);
  return { ox: hx, oy: hy, vx: G.txv + LF * G.thv * Math.cos(G.th), vy: LF * G.thv * Math.sin(G.th), roll: G.th * 0.5, w: wC(it), h };
}

// ───────────── flow ─────────────
function say(text, who, tone) {
  LUMEN.say(() => clawHead(), text, { who, ms: 2600, tone, lift: 0.25 });
}
function clawHead() {
  const c = curCell() || LUMEN.cells('item')[0];
  if (!c) return [0, 0, 1];
  return [c.cx + G.tx + (LF - 0.5) * Math.sin(G.th) * 0.0, c.yf + RAIL_UP + 0.1, RAIL_Z];
}
function aimCam() {
  const c = curCell(); if (!c) return;
  const tf = Math.tan(CAM.fov / 2), aspect = R.cssW / Math.max(R.cssH, 1);
  const dist = Math.max(2.1 / (tf * aspect), 2.15 / tf) + 0.9;
  LUMEN.cam.set(c.cx, c.yf + 1.2, dist);
}
function setPhase(p) { G.phase = p; G.t = 0; }
function beginDrop() {
  if (G.ruleNode) { G.ruleNode.remove(); G.ruleNode = null; }
  const id = G.order[G.drop];
  G.cur = id; liveId = id; G.hidden = id;
  const it = curItem();
  G.from = Object.assign({}, G.pose = OFFSET0(id));
  G.pat = makePattern(G.rnd);
  G.tt = 0; G.tx = G.txv = G.th = G.thv = 0;
  aimCam(); updateHud();
  setPhase('fetch');
  say(LUMEN.pick(OPERATOR), 'Claw operator');
  if (it && it.cell) LUMEN.sfx('squeak');
}
function heldPose() {
  const it = curItem(); if (!it) return null;
  const h = hC(it);
  return { ox: G.tx + LF * Math.sin(G.th), oy: RAIL_UP - h - LF * Math.cos(G.th), oz: RAIL_Z - 0.4, roll: G.th * 0.5, yaw: 0 };
}
function updateHud() {
  const done = G.results.length, avg = done ? Math.round(G.results.reduce((a, b) => a + b, 0) / done) : null;
  G.api.hud({ memory: Math.min(G.drop + 1, ROUNDS) + '/' + ROUNDS, neat: avg === null ? '-' : avg + '%', last: G.lastN === null ? '-' : G.lastN + '%' });
}
function release() {
  if (G.phase !== 'swing') return false;
  const s = releaseState(); if (!s) return false;
  const o = outcome(s);
  const it = curItem();
  const hold = heldPose();
  G.hidden = null;                                      // the real memory takes over: the place hook moves it from here
  Object.assign(G.pose, hold);
  G.ball = { s, o, t: 0, vx: s.vx, vy: s.vy, spin: o.rate, bounced: false, vz: 0, vroll: 0 };
  setPhase('fall');
  G.open = 1;
  LUMEN.sfx('tick');
  say(LUMEN.pick(RELEASE), 'Claw operator');
  return !!it;
}

function stepFall(dt) {
  const b = G.ball, P = G.pose, o = b.o, s = b.s;
  b.t += dt;
  if (!b.bounced) {
    const bonk = o.kind === 'bonk', tEnd = bonk ? o.tf * 0.55 : o.tf, u = Math.min(b.t, tEnd);
    P.ox = s.ox + b.vx * u; P.oy = s.oy + b.vy * u - 0.5 * GRAV * u * u;
    P.oz = (RAIL_Z - 0.4) * (1 - LUMEN.ease.out(Math.min(1, u / (o.tf * 0.7))));
    P.roll = s.roll + o.rate * u; P.yaw = o.yaw * Math.min(1, u / o.tf);
    if (b.t >= tEnd) {
      if (bonk) { b.bounced = true; b.t = 0; b.vx = b.vx * 0.4 + o.sg * 0.3; b.vy = Math.max(s.vy - GRAV * tEnd, 0) + 2.3; b.vz = 2.1; b.py = P.oy; b.px = P.ox; b.pz = P.oz; LUMEN.sfx('boing'); }
      else { startSettle(o); }
    }
  } else {
    const t = b.t, it = curItem(), c = curCell();
    if (!it || !c) return;
    const floorOy = LUMEN.floorY() - c.yf + 0.045 * (it.big || 1) - 0.0;
    P.ox = b.px + b.vx * t; P.oz = b.pz + b.vz * t; P.oy = b.py + b.vy * t - 0.5 * GRAV * t * t;
    P.roll += o.rate * 0.6 * dt;
    if (P.oy <= floorOy) {
      P.oy = floorOy;
      if (!b.hit) {
        b.hit = true; b.hold = 0;
        P.roll = Math.round(P.roll / (Math.PI / 2)) * (Math.PI / 2) + 0.15 * o.sg;
        LUMEN.sfx('bonk');
        G.flags.bonk = true; G.bonks++;
        const n = 0; const words = tagFor(n);
        LUMEN.toast('0% straight. ' + words);
        say(LUMEN.pick(RETRY), 'Claw operator', 'sass');
        const lines = COMPLAIN[G.cur];
        if (lines) LUMEN.say(it, lines.bad, { who: NAMES[G.cur], ms: 2400, tone: 'sass' });
      }
      b.hold += dt;
      if (b.hold > 1.5) {
        if (G.bonks >= 3) { Object.assign(o, { kind: 'lean', f: o.sg * 1.2, oxf: o.sg * 0.3, oyf: 0, n: 0, yaw: 0.3 }); G.pose.ox = o.oxf; startSettle(o, true); }
        else { G.from = Object.assign({}, P); G.tt = 0; G.tx = G.txv = G.th = G.thv = 0; G.hidden = G.cur; setPhase('fetch'); }
      }
    }
  }
}
function startSettle(o) {
  const P = G.pose, it = curItem();
  G.settle = { ox0: P.ox, roll0: P.roll, oy0: P.oy, f: o.f, oxf: o.oxf, oyf: o.oyf || 0, yaw: o.yaw, n: o.n, o, kind: o.kind };
  setPhase('settle');
  LUMEN.sfx(o.kind === 'lean' ? 'bonk' : 'place');
  if (o.flip || o.facing) G.flags.flip = true;
  if (it) it.land = 0;
}
function stepSettle(dt) {
  const S = G.settle, P = G.pose, u = G.t;
  const k = Math.exp(-5.5 * u), osc = Math.cos(13 * u);
  P.roll = S.f + (S.roll0 - S.f) * k * osc * (ENV.reduced ? 0 : 1) + (ENV.reduced ? 0 : 0);
  P.ox = S.oxf + (S.ox0 - S.oxf) * Math.exp(-9 * u);
  P.oy = S.oyf + (ENV.reduced ? 0 : 0.07 * Math.exp(-6 * u) * Math.abs(Math.sin(15 * u)));
  P.oz = 0; P.yaw = S.yaw * Math.min(1, u * 4);
  if (u > 0.75) finishDrop();
}
function finishDrop() {
  const S = G.settle, P = G.pose, id = G.cur;
  P.roll = S.f; P.ox = S.oxf; P.oy = S.oyf; P.oz = 0; P.yaw = S.yaw;
  const pose = [+P.ox.toFixed(3), +P.oy.toFixed(3), 0, +P.roll.toFixed(3), +P.yaw.toFixed(3)];
  if (crookedPct(pose)) POSES[id] = pose;
  else delete POSES[id];
  savePoses();
  liveId = null;
  const n = Math.max(0, S.n - 12 * G.bonks);
  G.results.push(n); G.lastN = n; G.lastId = id;
  G.grid.push(G.bonks ? '🟥' : S.o.flip || S.o.facing ? '🟧' : n >= 90 ? '🟩' : '🟨');
  G.bonksAll = (G.bonksAll || 0) + G.bonks; G.bonks = 0;
  setPhase('score');
  updateHud();
  const it = LUMEN.itemById(id), lines = COMPLAIN[id];
  LUMEN.shout(n + '% straight. ' + tagFor(n), { small: true, ms: 1500, sub: S.kind === 'lean' ? 'Leaning on the divider. For support.' : S.o && S.o.flip ? 'Upside down. Interesting choice.' : '' });
  if (it && lines) LUMEN.say(it, n >= 80 ? lines.good : n >= 35 ? lines.mid : lines.bad, { who: NAMES[id] || 'A memory', ms: 2600, tone: 'sass' });
  G.cur = null; G.hidden = null;
  G.perfect = G.perfect || n >= 95;
  if (n >= 95) LUMEN.stickers.award(...STICKERS.perfect);
}
function endRound() {
  const rs = G.results, avg = Math.round(rs.reduce((a, b) => a + b, 0) / Math.max(1, rs.length));
  const got = [];
  const give = (key) => { LUMEN.stickers.award(...STICKERS[key]); got.push(STICKERS[key][0]); };
  give('first');
  if (G.perfect) give('perfect');
  if (avg < 20) give('chaos');
  if (G.flags.bonk) give('bonk');
  if (G.flags.flip) give('flip');
  const best = Math.max(...rs), worst = Math.min(...rs);
  G.phase = 'done';
  const kind = rs.every((n) => n >= 90) ? 'perfect' : (G.bonksAll || 0) >= 3 ? 'floor' : G.flags.flip ? 'flip' : null;
  const title = kind ? LUMEN.pick(SPECIAL[kind], G.rnd) : band(TITLES, avg);
  const grid = G.grid.join('');
  G.api.end({
    score: avg, unit: '% neat', won: avg >= 50, grid, post: title + '\n' + grid,
    title, verdict: band(VERDICTS, avg),
    stats: [['best drop', best + '%'], ['worst drop', worst + '%'], ['floor bonks', G.bonksAll || 0]],
    stickers: got, delay: 600,
  });
}

function tick(dt) {
  G.t += dt;
  const ph = G.phase;
  if (ph === 'intro') { if (G.t > 3.0) beginDrop(); }
  else if (ph === 'fetch') {
    const u = Math.min(1, G.t / 0.7), e = LUMEN.ease.inOut(u);
    stepClaw(dt * 0.0);                             // claw hangs still above the cubby while it fetches
    const h = heldPose(), f = G.from, P = G.pose;
    P.ox = lerp(f.ox, h.ox, e); P.oy = lerp(f.oy, h.oy, e) + Math.sin(Math.PI * u) * 0.25;
    P.oz = lerp(f.oz, h.oz, e); P.roll = lerp(f.roll, h.roll, e); P.yaw = lerp(f.yaw, 0, e);
    G.lift = 1 - e * 0.0;
    if (u >= 1) { setPhase('swing'); }
  } else if (ph === 'swing') {
    if (AIM !== null) {
      G.th = 0; G.thv = 0;
      G.txv = typeof AIM === 'number' ? 0 : AIM.vx;
      const fallTime = Math.sqrt(2 * Math.max(0.05, RAIL_UP - hC(curItem()) - LF) / GRAV);
      G.tx = typeof AIM === 'number' ? AIM : AIM.land - G.txv * fallTime;
      Object.assign(G.pose, heldPose());
    }
    else { stepClaw(dt); Object.assign(G.pose, heldPose()); }
    if (QAH.bot) botTick();
  } else if (ph === 'fall') {
    G.open = 1; stepClaw(dt * 0.6); stepFall(dt);
  } else if (ph === 'settle') {
    stepClaw(dt * 0.6); stepSettle(dt);
  } else if (ph === 'score') {
    stepClaw(dt * 0.6);
    if (G.t > 1.5) {
      G.drop++;
      if (G.drop >= ROUNDS || G.drop >= G.order.length) endRound(); else beginDrop();
    }
  }
}
// QA bot: 'good' releases when the predicted drop is neat, 'bad' when it is a mess (or after 4 s)
function botTick() {
  if (G.t < 0.35) return;
  const s = releaseState(); if (!s) return;
  const o = outcome(s);
  if (QAH.bot === 'good' ? (o.n >= 80 || G.t > 5) : (o.n <= 25 || G.t > 4)) release();
}

// ───────────── drawing ─────────────
const HM = M4.create(), HM2 = M4.create(), FM = M4.create();
function drawHeld(it, c, P) {
  const h = hC(it), s = it.big || 1;
  const bx = c.cx + P.ox + h * Math.sin(P.roll), by = c.yf + h + P.oy - h * Math.cos(P.roll), bz = 0.4 + P.oz;
  M4.trs(HM, bx, by, bz, 0, P.yaw, P.roll, s, s, s);
  EP = HM;
  cyl(0, 0.045, 0, 0.33, 0.045, 0.02, 0.94, PAL.white);
  tor(0, 0.092, 0, 0.295, 0.016, it.c ? it.c.hue : PAL.white, null);
  EP = null;
  M4.trs(HM2, 0, 0.09, 0, 0, 0, 0, 1, 1, 1);
  M4.mul(HM2, HM, HM2);
  LUMEN.drawProp(it.data.id, HM2);
}
function drawClaw(c, it, P, holding) {
  const BR = C('#E0B25A', 0.8), BR2 = C('#C99A3E', 0.6), DK = C('#6D5A8F', 0.4);
  const y = c.yf + RAIL_UP, z = RAIL_Z, cx = c.cx;
  EP = null;
  // brass rail with end posts
  box(cx, y + 0.06, z, 2.35, 0.045, 0.05, 0.02, BR, NONE, METAL);
  box(cx, y + 0.0, z, 2.35, 0.02, 0.03, 0.01, BR2, NONE, METAL);
  for (const sx of [-1, 1]) { box(cx + sx * 2.35, y - 0.1, z, 0.06, 0.28, 0.06, 0.02, BR2, NONE, METAL); sph(cx + sx * 2.35, y + 0.2, z, 0.08, 0.08, 0.08, C('#FF6FA8', 0.8)); }
  // trolley
  const tx = cx + G.tx;
  box(tx, y + 0.02, z, 0.2, 0.1, 0.12, 0.03, DK, NONE, MATTE);
  sph(tx, y - 0.06, z, 0.07, 0.07, 0.07, BR, NONE, METAL);
  // cable (pendulum): from the trolley down to the hub, swinging by th
  const L1 = Math.max(0.2, LF - 0.26 - (it ? hC(it) : 0.4)), len = L1 * (G.phase === 'fall' || G.phase === 'settle' || G.phase === 'score' ? 1 - 0.0 : 1);
  M4.trs(FM, tx, y - 0.06, z, 0, 0, G.th, 1, 1, 1);
  EP = FM;
  cyl(0, -len / 2, 0, 0.018, len / 2, 0.005, 1, C('#2E2A3A', 0.2), null, NONE);
  // hub + three fingers; they open on release
  const hubY = -len - 0.1;
  cyl(0, hubY, 0, 0.19, 0.08, 0.03, 0.9, BR, null, METAL);
  sph(0, hubY + 0.12, 0, 0.09, 0.09, 0.09, BR2, NONE, METAL);
  EP = null;
  const tilt = holding ? 0.28 : -0.3 - 0.2 * Math.min(1, G.t);
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + 0.5;
    M4.trs(HM, 0.17 * Math.cos(a), hubY - 0.05, 0.17 * Math.sin(a), 0, -a, -tilt, 1, 1, 1);
    M4.mul(HM, FM, HM);
    EP = HM;
    cyl(0, -0.24, 0, 0.034, 0.26, 0.012, 0.7, C('#F0D9A0', 0.8), null, METAL);
    sph(0, -0.5, 0, 0.05, 0.05, 0.05, C('#E0B25A', 0.8), NONE, METAL);
    EP = null;
  }
  EP = null;
}

LUMEN.on('emit', () => {
  if (G.phase === 'off') return;
  const c = curCell() || (G.lastId && LUMEN.itemById(G.lastId) ? LUMEN.itemById(G.lastId).cell : null) || LUMEN.cells('item')[0];
  if (!c) return;
  const it = curItem() || LUMEN.itemById(G.lastId);
  const holding = G.phase === 'swing' || G.phase === 'fetch';
  drawClaw(c, curItem(), G.pose, holding);
  const cu = curItem();
  if (cu && G.hidden === G.cur) drawHeld(cu, cu.cell, G.pose);
}, GID);

LUMEN.on('drawItem', (it) => !!(G.hidden && G.hidden === it.data.id), GID);
LUMEN.on('place', (it) => {
  if (G.cur !== it.data.id || G.hidden === it.data.id) return null;
  const P = G.pose; return [P.ox, P.oy, P.oz, P.roll, P.yaw];
}, GID);
LUMEN.on('cell', (c, goal) => {
  const cc = curCell();
  if (!cc || G.phase === 'off') return undefined;
  return c === cc ? 1 : Math.min(goal, 0.55);
}, GID);
LUMEN.on('shelf', (dt) => {
  if (G.phase === 'off' || G.api.paused()) return;
  const total = Math.min(dt, 0.3) * QAH.speed;
  for (let acc = 0; acc < total - 1e-6 && G.phase !== 'done' && G.phase !== 'off';) { const d = Math.min(1 / 60, total - acc); acc += d; tick(d); }
  if (G.phase !== 'off' && G.phase !== 'done') aimCam();
}, GID);
function press() {
  if (G.phase === 'swing' && G.t > 0.3) release();
}
LUMEN.on('pointer', (type) => { if (type === 'down') press(); }, GID);
LUMEN.on('key', (type, key) => { if (type === 'down' && (key === ' ' || key === 'Enter')) press(); }, GID);

// ───────────── register ─────────────
LUMEN.arcade.register({
  id: 'claw', name: 'Butterfingers', icon: '🦾', color: '#FFB347', unit: '% neat', daily: true,
  line: 'A wobbly claw shelves your memories. Crooked stays crooked.',
  start(api) {
    const ids = Object.keys(NAMES).filter((id) => LUMEN.itemById(id) && LUMEN.itemById(id).cell);
    const seed = api.daily ? api.daily.seed : (Math.random() * 4294967296) >>> 0;
    const rnd = LUMEN.rng(seed);
    Object.assign(G, { api, drop: 0, bonks: 0, bonksAll: 0, results: [], grid: [], pat: null, rnd, flags: { bonk: false, flip: false }, perfect: false, cur: null, hidden: null, lastN: null, lastId: null, ruleNode: null, order: LUMEN.shuffle(ids.sort(), rnd) });
    AIM = null;
    if (!G.order.length) { LUMEN.toast('The memories are out to lunch.'); G.phase = 'done'; api.end({ score: 0, unit: '% neat', won: false, title: 'I tried to play Butterfingers. The memories were out to lunch.', verdict: 'The claw waited. The claw is used to it.', stats: [['drops', 0]], delay: 300 }); return; }
    LUMEN.companions(false);
    G.pose = OFFSET0(G.order[0]);
    liveId = G.cur = G.order[0];
    aimCam(); LUMEN.cam.snap();
    updateHud();
    setPhase('intro');
    G.ruleNode = LUMEN.el('div', { class: 'claw-rule' },
      LUMEN.el('span', { class: 'claw-finger', text: '👆', 'aria-hidden': 'true' }),
      LUMEN.el('strong', { text: 'Tap to drop. The claw does the rest. Badly.' }));
    LUMEN.layer().append(G.ruleNode);
  },
  stop() {
    stopTour();
    G.phase = 'off'; G.cur = null; G.hidden = null; liveId = null; AIM = null;
    if (G.ruleNode) { G.ruleNode.remove(); G.ruleNode = null; }
  },
});

// ───────────── crooked stays crooked: sass on opening, escape hatch in the arcade panel ─────────────
let openedId = null;
LUMEN.on('shelf', () => {
  const it = STATE.mode === 'item' && LUMEN.item(STATE.item);
  const id = it ? it.data.id : null;
  if (id && id !== openedId && POSES[id] && crookedPct(POSES[id])) {
    LUMEN.say(it, LUMEN.pick(SASS_OPEN), { who: NAMES[id] || 'A memory', ms: 2200, tone: 'sass', lift: 0.3 });
  }
  openedId = id;
}, 'room');

// The hall reads the saved transforms afresh, including after a shelf rebuild.
const FAME_TOP = ['Leaning Tower of Pocket', 'Gravity\'s Favourite Child', 'The Artistic Choice'];
const FAME_BAND = [
  [80, ['Officially Horizontal', 'Has Seen the Floor Up Close', 'Lies Down on the Job']],
  [55, ['Dramatic Lean', 'Falling With Style', 'Sideways, Proudly']],
  [30, ['A Little Tipsy', 'Noticeably Opinionated', 'Leaning In to Listen']],
  [12, ['Slight Attitude', 'Slouching Gently', 'Almost Straight, Emotionally']],
  [0, ['Suspiciously Fine', 'Barely Cooperating', 'Straight. Do Not Trust It']],
];
function hallOfFame() {
  const rows = Object.entries(POSES).map(([id, p]) => ({ id, p, pct: crookedPct(p), deg: Math.round(Math.max(Math.abs(p[3]), Math.abs(p[4])) * 180 / Math.PI), it: LUMEN.itemById(id) })).filter((r) => r.pct > 0 && r.it && r.it.cell);
  rows.sort((a, b) => b.pct - a.pct || (a.id < b.id ? -1 : 1));
  rows.forEach((r, i) => {
    const nm = NAMES[r.id] || (r.it.data.title || 'A memory');
    r.name = nm;
    const pool = i < 3 && r.pct >= 12 ? [FAME_TOP[i]] : band(FAME_BAND, r.pct);
    r.title = pool[LUMEN.hash(r.id) % pool.length];
  });
  return rows;
}
let TOUR = null;
let lastStops = [], lastCut = false;
function stopTour(why) {
  if (!TOUR) return;
  const t = TOUR; lastStops = t.stops.slice(); TOUR = null;
  document.removeEventListener('keydown', t.onKey, true);
  t.node.remove();
  LUMEN.unlock('claw-tour');
  LUMEN.cam.release();
  LUMEN.hush();
  if (why) LUMEN.toast(why);
}
function startTour(rows) {
  stopTour();
  rows = rows || hallOfFame();
  if (!rows.length || !LUMEN.inRoom()) return false;
  const node = LUMEN.el('div', { class: 'claw-tour', 'data-claw': 'tour' }, LUMEN.el('span', { text: 'Crooked tour · tap or Esc to stop' }));
  const onKey = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); stopTour('Tour over. Everything is still crooked.'); } };
  node.addEventListener('pointerdown', (e) => { e.preventDefault(); stopTour('Tour over. Everything is still crooked.'); });
  document.addEventListener('keydown', onKey, true);
  LUMEN.layer().append(node);
  LUMEN.lock('claw-tour');
  TOUR = { rows, i: -1, t: 99, node, onKey, stops: [] };
  LUMEN.stickers.award('claw-tour', { name: 'Gallery Opening', emoji: '🖼️', color: '#9F86FF', from: 'Butterfingers' });
  return true;
}
LUMEN.on('frame', (dt) => {
  if (!TOUR) return;
  TOUR.t += Math.min(dt, 0.3) * QAH.tourSpeed;
  const hold = ENV.reduced ? 1.6 : 2.4;
  if (TOUR.t < hold) return;
  TOUR.i++; TOUR.t = 0;
  if (TOUR.i >= TOUR.rows.length) { stopTour('Tour over. Everything is still crooked.'); return; }
  const r = TOUR.rows[TOUR.i], it = LUMEN.itemById(r.id), c = it && it.cell;
  if (!c) return;
  TOUR.stops.push(r.id);
  const tf = Math.tan(CAM.fov / 2), aspect = R.cssW / Math.max(R.cssH, 1);
  LUMEN.cam.set(c.cx, c.yf + 0.75, Math.max(1.9 / (tf * aspect), 1.8 / tf) + 0.9);
  if (ENV.reduced) {
    LUMEN.cam.snap();
    lastCut = SC.fx === LUMEN.cam.goal.x && SC.fy === LUMEN.cam.goal.y && SC.dist === LUMEN.cam.goal.dist;
  }
  TOUR.node.firstChild.textContent = '#' + (TOUR.i + 1) + ' · ' + r.title + ' · ' + r.deg + '° · tap or Esc to stop';
  LUMEN.say(it, '#' + (TOUR.i + 1) + ' ' + r.title + '. ' + r.pct + '% crooked.', { who: r.name, ms: hold * 1000 - 200, tone: 'sass', lift: 0.3 });
}, 'room');
LUMEN.style(`
.claw-rule { position: absolute; left: 50%; top: 48%; transform: translate(-50%, -50%); width: min(540px, calc(100% - 36px)); padding: 20px 24px 25px; border: 2px solid #fff7e8; border-radius: 25px; background: #3b3157f5; color: #fff9e8; box-shadow: 0 12px 40px #35254b40; text-align: center; pointer-events: none !important; }
.claw-rule strong { display: block; font: 900 clamp(34px, 5vw, 53px)/1.03 var(--font-display); }
.claw-finger { display: block; margin: 0 auto 6px; font-size: 38px; animation: claw-point .85s ease-in-out infinite alternate; }
@keyframes claw-point { to { transform: translateY(-5px) scale(1.09); } }
@media (prefers-reduced-motion: reduce) { .claw-finger { animation: none; } }
.claw-tour { position: absolute; inset: 0; z-index: 30; cursor: pointer; }
.claw-tour span { position: absolute; left: 50%; bottom: calc(22px + var(--safe-b, 0px)); transform: translateX(-50%); max-width: calc(100% - 24px); padding: 10px 16px; border-radius: 99px; background: rgba(255,255,255,.88); font-weight: 800; font-size: 13.5px; color: #3b2f63; box-shadow: 0 8px 24px rgba(80,60,160,.22); text-align: center; }
.claw-fame { display: grid; gap: 6px; margin: 8px 0 12px; max-height: 46vh; overflow: auto; }
.claw-fame li { list-style: none; display: grid; grid-template-columns: 34px 1fr auto; gap: 10px; align-items: center; padding: 8px 12px; border-radius: 14px; background: #f6f3ff; }
.claw-fame li b { font-size: 18px; text-align: center; }
.claw-fame li strong { display: block; font-size: 14px; }
.claw-fame li em { display: block; font-style: normal; font-size: 12.5px; color: #6a5f93; }
.claw-fame li i { font-style: normal; font-weight: 800; font-size: 13px; color: #d4506f; }
`);
function openFame() {
  const rows = hallOfFame();
  const list = LUMEN.el('ul', { class: 'claw-fame', 'data-claw': 'fame' }, rows.map((r, i) => LUMEN.el('li', { 'data-id': r.id },
    LUMEN.el('b', { text: i === 0 ? '🏆' : '#' + (i + 1) }),
    LUMEN.el('span', {}, LUMEN.el('strong', { text: r.title }), LUMEN.el('em', { text: r.name + ' · ' + tagFor(100 - r.pct) })),
    LUMEN.el('i', { text: r.deg + '° · ' + r.pct + '%' }))));
  const actions = [];
  if (rows.length) {
    actions.push(['Take the crooked tour', () => { startTour(rows); }, true], ['Straighten everything', confirmStraighten]);
  } else actions.push(['Close', () => {}, true]);
  return LUMEN.panel({ eyebrow: 'CROOKED HALL OF FAME', title: rows.length ? 'Ranked by how crooked. Judged by the claw.' : 'Nothing is crooked yet. Give it time.',
    body: rows.length ? list : null, actions });
}
function straightenAll() {
  const n = crookedCount();
  POSES = {}; LUMEN.store.del(KEY);
  return n;
}
function confirmStraighten() {
  LUMEN.panel({ eyebrow: 'CROOKED HALL OF FAME', title: 'Are you sure? They worked hard on those angles.',
    actions: [['Straighten everything', () => { straightenAll(); LUMEN.toast('Straightened. They liked it crooked.'); openFame(); }, true], ['Close', openFame]] });
}
LUMEN.on('arcadeOpen', (panel) => {
  const n = crookedCount();
  const msg = LUMEN.el('p', { class: 'note', text: n ? n + (n === 1 ? ' memory is' : ' memories are') + ' currently crooked.' : 'Nothing is crooked yet. Give it time.' });
  const fame = LUMEN.el('button', { class: 'btn btn-main', type: 'button', 'data-claw': 'fame-open', text: '🏆 Crooked Hall of Fame', on: { click: () => { panel.close(); openFame(); } } });
  const btn = LUMEN.el('button', { class: 'btn', type: 'button', 'data-claw': 'straighten', text: 'Straighten everything', on: { click: () => { panel.close(); confirmStraighten(); } } });
  btn.disabled = !n;
  panel.node.append(LUMEN.el('div', { class: 'lumen-book lumen-claw-row' }, LUMEN.el('p', { class: 'lumen-eyebrow', text: 'BUTTERFINGERS CLEAN-UP' }), msg, LUMEN.el('div', { class: 'btn-row' }, fame, btn)));
}, 'room');

// ───────────── QA ─────────────
Object.assign(QAH, {
  drop: () => { G.t = Math.max(G.t, 0.5); return release(); },
  state: () => ({ phase: G.phase, drop: G.drop, results: G.results.slice(), time: G.t, bonks: G.bonks, bonksAll: G.bonksAll || 0, cur: G.cur, poses: JSON.parse(JSON.stringify(POSES)), tx: G.tx, th: G.th, lastN: G.lastN, pose: Object.assign({}, G.pose), flags: Object.assign({}, G.flags), hidden: G.hidden, crooked: crookedCount() }),
  straighten: straightenAll,
  fame: () => hallOfFame().map((r) => ({ id: r.id, title: r.title, pct: r.pct, deg: r.deg })),
  tour: () => (TOUR ? { i: TOUR.i, n: TOUR.rows.length, stops: TOUR.stops.slice() } : null),
  tourStops: () => lastStops.slice(),
  tourCut: () => lastCut,
  titles: () => ({ bands: TITLES.map((b) => b[1]), special: SPECIAL }),
  startTour: () => startTour(),
  stopTour: () => stopTour(),
  pattern: () => ({ pat: G.pat, order: G.order.slice(), x: [0.7, 1.9, 3.1].map((t) => +trolley(t).toFixed(5)) }),
  grid: () => G.grid.join(''),
  aim: (o) => { AIM = o; },
  outcome: () => { const s = releaseState(); return s ? outcome(s) : null; },
  roll: (id) => { const it = LUMEN.itemById(id); return it ? Math.atan2(it.M[1], it.M[0]) : null; },
});
