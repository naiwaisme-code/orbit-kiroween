// ORBIT Play · Feature 1 · Troublemakers: ornaments swap cubbies and shove neighbours when you look away; tap to send them home, they talk back.
// Everything is keyed by item.data.id. Positions live only in memory; the counter and stickers are stored.
const TAU = Math.PI * 2;
const LINES = {
  act: ['Nobody saw that.', 'I was always here.', 'This is where I live now.', 'Look away again. Go on.', 'Free real estate.', 'I regret nothing. Yet.', 'The view is better over here.'],
  victim: ['I was pushed. I want a lawyer.', 'Gravity did this. Mostly.', 'Floor. Great. Love the floor.', 'I am fine. I am lying down on purpose.', 'Tell my cubby I loved it.', 'That was a push. Witnesses?'],
  general: ['Fine. FINE.', 'I was only borrowing the view.', 'You will regret this when I am famous.', 'Rude. I was mid-heist.', 'Put me down, I am working.', 'It was like that when I got here.', 'Ten seconds of freedom. Worth it.', 'I demand a recount of the shelves.', 'Nobody asked you, curator.', 'Okay but the other cubby had Wi-Fi.', 'I swear the label moved first.'],
  'prop-mug': ['I am not chipped. I am vintage.', 'I was off to find a better handle.', 'Cold coffee, hot temper.', 'Do not look at the chip. It looks back.'],
  'prop-key': ['I open nothing. I go where I like.', 'The key to nothing says: let go.', 'I was searching for my own lock.', 'Locked out of my own cubby. Ironic.'],
  'prop-mitten': ['The lone mitten was only looking for the other one.', 'I am not lost. I am wandering with intent.', 'Cold hands, warm opinions.', 'I have one thumb and I used it.'],
  'prop-boat': ['I was sailing. The shelf is an ocean.', 'Paper boat, steel will.', 'I was avoiding the floor. Then I met the floor.', 'Rough seas. Please stop splashing me.'],
  'prop-seedling': ['I was only reaching for the light.', 'I am growing, you cannot stop that.', 'Photosynthesis takes a lot out of a plant.', 'Water me and I might forgive you.'],
  award: ['I have three awards and zero patience.', 'Do you know who I am? I am engraved.', 'Winners do not stay in their cubby.', 'I was promoted. Nobody told you?', 'Second place thinks it is first, and I let it.'],
  polaroid: ['This is my best side. All sides, really.', 'I am a memory. I come and go.', 'I was taking a candid photo of the shelf.', 'Flash fiction: I left. You came. We hop.', 'You can not frame me for this.'],
};
const AWARD_FORMS = { trophy: 1, medal: 1, certificate: 1, badge: 1 };

const COOL = 20, REC = 3.4, SLOW = 0.5, WIND = 0.7;   // seconds: quiet time after a catch, recorded motion, replay speed (x), culprit wind-up
const T = { inc: [], byId: new Map(), later: [], caught: 0, px: -1e3, py: -1e3, lastMove: 0, lastAct: 0, need: 12, backAt: 0, prevMode: 'overview', auto: true, seq: 0, btn: null, seed: 1,
  enabled: true, lastCatch: -1e9, calmSince: -1, opened: false, firstWait: 7, fx: [], bar: null, cam: null, ring: null, find: null, rp: null };
const STAGE_LINE = 'Nobody saw that.';
const ALIBI = [
  'I was here the whole time.', 'That is a different mug.', 'I was not moving. The shelf was.', 'Check the tape. Actually, do not check the tape.',
  'I have an alibi. It is also me.', 'That was my cousin. We look identical. We are the same ornament.', 'I was dusting myself. Look at all that dust.',
  'It was already like that when I got here.', 'Gravity did it. I only stood nearby.', 'I was practising my wobble.',
  'Camera 3 has never been right about anything.', 'Grainy footage proves nothing. Ask anyone grainy.', 'I was at a very important sit-down.',
  'Is that me? I am much taller.', 'I have never been in that cubby. I only know it well.', 'My lawyer is a paperclip. He is on his way.',
  'The footage is slowed down. I was moving at normal speed.', 'I was reaching for a snack. I have no mouth. It is complicated.', 'Objection. I am an ornament.',
  'I stayed in my lane. The lane was very bendy.', 'Someone swapped the tape too.', 'It was a hop. A legal hop.', 'No comment. Fine, one comment: no.',
  'That timestamp is wrong. I was asleep. Standing up.',
];
const ALIBI_KIND = { swap: ['We swapped by mutual agreement. He signed.', 'It was a trade. A very fast trade.'], shove: ['I was not pushing. I was hugging, forcefully.', 'He tripped over my elbow. I am a mitten, I have no elbow.'] };
const QA = LUMEN.qa = LUMEN.qa || {};
const rnd = () => Math.random();
const red = () => LUMEN.reduced();
const E = LUMEN.ease;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const lp = (a, b, u) => a + (b - a) * u;
const now = () => LUMEN.now();
const byId = (id) => LUMEN.itemById(id);
const baseOf = (it) => [it.cell.cx, it.cell.yf + it.bounds[0] * it.big, 0.40];

function isAward(it) {
  const s = it.sec || {};
  return !!AWARD_FORMS[it.form] || /award/i.test(String(s.id || '') + ' ' + String(s.title || s.name || ''));
}
function isPolaroid(it) { return /^mem-/.test(it.data.id) || (it.form === 'frame' && /memor/i.test(JSON.stringify([it.sec && it.sec.id, it.sec && it.sec.title]))); }
function talkLine(it) {
  const id = it.data.id;
  const pool = LINES[id] ? LINES[id] : isAward(it) ? LINES.award : isPolaroid(it) ? LINES.polaroid : null;
  return pool && rnd() < 0.75 ? LUMEN.pick(pool) : LUMEN.pick(LINES.general);
}
function sayAs(it, line, ms, tone) { LUMEN.say(it, line, { who: it.data.title, tone: tone || 'sass', ms: ms || 3000 }); }
function later(sec, fn) { T.later.push({ at: now() + sec, fn }); }
const sound = (n) => { try { LUMEN.sfx(n); } catch (e) { /* silent */ } };

// ─────────── poses ───────────
// A member = one item that is away from home. f(t) → [dx, dy, dz, roll, yaw]. Returns the rest pose once the move is over.
function wobble(pose, w, amp) { if (w > 0 && !red()) pose[3] += Math.exp(-w * 5) * Math.sin(w * 18) * amp; return pose; }
function hopFn(from, to, t0, dur, arc, zArc, wob) {
  if (red()) dur *= 0.3, arc = 0, zArc = 0;
  return (t) => {
    const el = t - t0, u = cl(el / dur, 0, 1), e = E.inOut(u), p = [0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) p[i] = lp(from[i], to[i], e);
    if (!red()) { const s = Math.sin(Math.PI * u); p[1] += s * arc; p[2] += s * zArc; p[3] += Math.sin(u * TAU) * 0.22 * (to[0] >= from[0] ? -1 : 1); }
    return wobble(p, el - dur, wob || 0.2);
  };
}
function addMember(it, f, rest, extra) {
  const m = Object.assign({ id: it.data.id, f, rest, cur: [0, 0, 0, 0, 0], mark: false, floor: false, homeAt: 0, doneAt: 0 }, extra || {});
  T.byId.set(m.id, m);
  return m;
}
function nearestMod(r) { return r - Math.round(r / TAU) * TAU; }
function sendHome(m, hop) {
  const it = byId(m.id);
  if (!it || m.homeAt) { return; }
  const t0 = now(), from = m.cur.slice(), far = Math.hypot(from[0], from[1], from[2]) > 0.2;
  from[3] = nearestMod(from[3]);
  const dur = red() ? 0.15 : (m.floor ? 1.0 : 0.75);
  m.homeAt = t0 + dur + 0.9; m.mark = false; m.floor = false;
  m.f = (t) => {
    const el = t - t0, u = cl(el / dur, 0, 1), e = E.out(u), ez = E.inOut(cl((u - 0.3) / 0.7, 0, 1)), p = [0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) p[i] = from[i] * (1 - e);
    p[2] = from[2] * (1 - ez);
    if (!red() && hop !== false) p[1] += Math.sin(Math.PI * u) * (far ? 0.7 : 0.35);
    return wobble(p, el - dur, 0.25);
  };
}

// ─────────── incidents ───────────
function newInc(kind, a, b) {
  const inc = { n: ++T.seq, kind, a, b, born: now(), wall: Date.now(), landed: false, ids: [a, b], rec: {}, recDone: false, bub: null };
  T.inc.push(inc);
  T.opened = true;
  return inc;
}
// the culprit keeps a bubble (and its "!") until it is caught
function perch(inc, it, line) {
  if (inc.bub || inc.caught) return;
  inc.bub = LUMEN.say(it, line, { who: it.data.title, tone: 'sass', ms: 600000 });
}
function unperch(inc) { if (inc.bub) { inc.bub.until = 0; inc.bub = null; } }
// a pop of stars where the act landed
function burst(it) { if (it && it.ctr && !red()) T.fx.push({ at: now(), p: [it.ctr[0], it.ctr[1], Math.max(it.ctr[2], 0.4) + 0.2] }); }
// the motion of the involved ornaments over the first REC seconds, for the security-cam replay
function record(inc, id, p) {
  if (inc.recDone) return;
  const el = now() - inc.born;
  if (el > REC) { inc.recDone = true; return; }
  const a = inc.rec[id] || (inc.rec[id] = []);
  if (a.length && el < a[a.length - 1][0] + 0.02) return;
  a.push([el, p[0], p[1], p[2], p[3], p[4]]);
}
function sampleRec(a, rt) {
  if (!a || !a.length) return null;
  if (rt <= a[0][0]) return a[0].slice(1);
  let i = 1;
  while (i < a.length && a[i][0] < rt) i++;
  if (i >= a.length) return a[a.length - 1].slice(1);
  const u = (rt - a[i - 1][0]) / Math.max(1e-6, a[i][0] - a[i - 1][0]), q = [0, 0, 0, 0, 0];
  for (let k = 0; k < 5; k++) q[k] = lp(a[i - 1][k + 1], a[i][k + 1], u);
  return q;
}
// two quick shakes and a glow before the culprit acts (reduced motion: no shake, the glow stays)
function windUp(f, t0, W) {
  return (t) => {
    if (t >= t0) return f(t);
    const u = cl((t - (t0 - W)) / W, 0, 1), s = Math.sin(u * 2 * TAU);
    return red() || t < t0 - W ? [0, 0, 0, 0, 0] : [s * 0.04, Math.abs(s) * 0.05, 0, s * 0.24, 0];
  };
}
function swap(idA, idB, quiet, W, line) {
  const A = byId(idA), B = byId(idB);
  if (!A || !B || T.byId.has(idA) || T.byId.has(idB) || A === B) return null;
  W = W == null ? WIND : W;
  const ca = A.cell, cb = B.cell, t0 = now() + 0.05 + W, dur = 0.8;
  const dxA = cb.cx - ca.cx, dyA = cb.yf - ca.yf;
  const mA = addMember(A, windUp(hopFn([0, 0, 0, 0, 0], [dxA, dyA, 0, 0, 0], t0, dur, 1.45, 0.8, 0.3), t0, W), [dxA, dyA, 0, 0, 0], { mark: true, windFrom: t0 - W, windTo: t0 });
  const mB = addMember(B, hopFn([0, 0, 0, 0, 0], [-dxA, -dyA, 0, 0, 0], t0 + 0.08, dur, 0.9, 0.2, 0.3), [-dxA, -dyA, 0, 0, 0], { mark: true });
  mA.doneAt = t0 + dur; mB.doneAt = t0 + 0.08 + dur;
  const inc = newInc('swap', idA, idB);
  mA.inc = mB.inc = inc;
  later(0.05 + W + dur * 0.5, () => sound('boing'));
  later(0.05 + W + dur + 0.1, () => { inc.landed = true; sound('place'); burst(A); if (!quiet && T.byId.has(idA)) perch(inc, A, line || LUMEN.pick(LINES.act)); });
  return inc;
}
function floorSpot(vx) {
  const S = LUMEN.S(), D = SH.D, fy = LUMEN.floorY(), zc = D / 2 - 0.15, R = S.stageR;
  const comps = (typeof COMP !== 'undefined' && COMP.list) || [];
  const taken = [...T.byId.values()].filter((m) => m.floor).map((m) => m.spot);
  for (let k = 0; k < 60; k++) {
    const x = cl(vx + (rnd() - 0.5) * (1 + k * 0.12) * 3, -(R - 1.2), R - 1.2), z = D + 0.35 + rnd() * 1.5;
    if (Math.hypot(x, z - zc) > R - 0.9) continue;
    if (comps.some((c) => c.p && Math.hypot(c.p[0] - x, c.p[2] - z) < 1.2)) continue;
    if (S.av && Math.hypot(S.av[0] - x, S.av[2] - z) < 1.5) continue;
    if (taken.some((s) => Math.hypot(s[0] - x, s[1] - z) < 1.0)) continue;
    if (!LUMEN.onScreen(x, fy, z, -36)) continue;
    return [x, z];
  }
  return null;
}
function shove(idV, idP, quiet, W) {
  const V = byId(idV);
  if (!V || T.byId.has(idV)) return null;
  let P = idP && byId(idP);
  if (!P) {
    const cv = V.cell, cands = LUMEN.itemCells().map((c) => c.it).filter((o) => o !== V && !T.byId.has(o.data.id) && o.cell.r === cv.r && Math.abs(o.cell.cx - cv.cx) <= (o.cell.w + cv.w) / 2 + 0.2);
    P = cands.length ? LUMEN.pick(cands) : null;
  }
  if (!P || T.byId.has(P.data.id)) return null;
  W = W == null ? WIND : W;
  const cv = V.cell, cp = P.cell, dir = cv.cx > cp.cx ? 1 : -1, gap = Math.abs(cv.cx - cp.cx), t0 = now() + 0.05 + W;
  const rest = red() ? 0.15 : 1;
  // pusher: wind up, lunge into the victim's cubby, stay there
  const pTo = [dir * gap * 0.55, 0, 0, 0, 0], wind = 0.45 * rest, lunge = 0.25 * rest;
  const mP = addMember(P, windUp((t) => {
    const el = t - t0, p = [0, 0, 0, 0, 0];
    if (el < wind) p[0] = -dir * 0.3 * E.inOut(el / wind), p[3] = dir * 0.2 * E.inOut(el / wind);
    else { const u = E.out(cl((el - wind) / lunge, 0, 1)); p[0] = lp(-dir * 0.3, pTo[0], u); p[3] = lp(dir * 0.2, 0, u); p[1] = Math.sin(Math.PI * u) * 0.25 * (red() ? 0 : 1); }
    return wobble(p, el - wind - lunge, 0.25);
  }, t0, W), pTo, { mark: true, windFrom: t0 - W, windTo: t0 });
  mP.doneAt = t0 + wind + lunge;
  // victim: shiver, slide to the front lip, fall and tumble to the stage, lie there tipped over
  const spot = floorSpot(cv.cx);
  const base = baseOf(V), push = 0.5 * rest, slide = 0.45 * rest, lip = [dir * 0.25, 0, 1.1, -dir * 0.35, 0];
  let fall = null, mV;
  if (spot) {
    const restH = Math.min(V.bounds[0], V.bounds[1] * 0.7) * V.big * 0.62, ty = LUMEN.floorY() + restH - base[1];
    const roll = dir * (1.35 + rnd() * 0.25) + dir * TAU, yaw = (rnd() - 0.5) * 2;
    const h = Math.max(0.5, -ty), T2 = red() ? 0.1 : cl(Math.sqrt(2 * h / 16), 0.45, 1.1);
    const end = [spot[0] - base[0], ty, spot[1] - base[2], roll, yaw], bounce = 0.4 * rest;
    fall = (t) => {
      const el = t - t0 - wind - push - slide, p = [0, 0, 0, 0, 0];
      if (el < 0) return null;
      const u = cl(el / T2, 0, 1);
      p[0] = lp(lip[0], end[0], u); p[2] = lp(lip[2], end[2], u);
      p[1] = lp(lip[1], end[1], u * u); p[3] = lp(lip[3], end[3], E.out(u)); p[4] = end[4] * u;
      if (u >= 1) { const v = cl((el - T2) / bounce, 0, 1); p[1] += Math.sin(Math.PI * v) * 0.22 * (1 - v) * (red() ? 0 : 1); p[3] += Math.sin(v * 10) * 0.08 * (1 - v) * (red() ? 0 : 1); }
      return p;
    };
    mV = addMember(V, (t) => {
      const el = t - t0;
      if (el < 0) return [0, 0, 0, 0, 0];
      if (el < wind) return [Math.sin(el * 60) * 0.03 * (red() ? 0 : 1), 0, 0, 0, 0];
      const f = fall(t); if (f) return f;
      const u = E.inOut(cl((el - wind) / push, 0, 1)), u2 = cl((el - wind - push) / slide, 0, 1);
      return [lip[0] * u2, 0, lip[2] * u2, lip[3] * u, 0];
    }, end, { floor: true, spot, doneAt: t0 + wind + push + slide + T2 + bounce });
  } else {
    // the stage is out of view (phone): the victim tips over the front lip of its own cubby and dangles there
    const end = [dir * 0.2, -0.04, 0.62, -dir * 0.95, 0];
    mV = addMember(V, hopFn([0, 0, 0, 0, 0], end, t0 + wind, 0.5 * rest, 0.1, 0, 0.12), end, { doneAt: t0 + wind + 0.5 * rest });
  }
  const inc = newInc('shove', P.data.id, V.data.id);
  mP.inc = mV.inc = inc;
  inc.dangle = !spot;
  later(0.05 + W + wind + 0.1, () => sound('squeak'));
  later(0.05 + W + wind + push + slide + (spot ? 0.4 : 0.3), () => sound('bonk'));
  later(0.05 + W + wind + push + slide + (spot ? 0.9 : 0.6), () => { inc.landed = true; burst(P); if (!quiet && T.byId.has(P.data.id)) perch(inc, P, LUMEN.pick(LINES.act)); });
  return inc;
}
function incOf(id) { return T.inc.find((i) => i.ids.includes(id)) || null; }
function dropInc(inc) { const k = T.inc.indexOf(inc); if (k >= 0) T.inc.splice(k, 1); }

function catchInc(inc, tappedId) {
  if (!inc || inc.caught) return false;
  inc.caught = true;
  T.lastCatch = now();
  unperch(inc);
  const culprit = byId(inc.ids.includes(tappedId) && inc.kind === 'swap' ? tappedId : inc.a) || byId(inc.a);
  for (const id of inc.ids) { const m = T.byId.get(id); if (m) sendHome(m); }
  sound('pop');
  if (culprit) sayAs(culprit, talkLine(culprit), 3400);
  if (inc.kind === 'shove') {
    const v = byId(inc.b);
    if (v) later(0.9, () => { if (T.byId.has(inc.b)) sayAs(v, LUMEN.pick(LINES.victim), 2800, 'sass'); });
  }
  T.caught++;
  LUMEN.store.set('tempers.caught', T.caught);
  later(0.2, () => award());
  later(1.6, () => dropInc(inc));
  return true;
}
function award() {
  const n = T.caught;
  if (n >= 1) LUMEN.stickers.award('tempers-1', { name: 'Caught One', emoji: '🧤', color: '#FF8A5C', from: 'Troublemakers' });
  if (n >= 5) LUMEN.stickers.award('tempers-5', { name: 'Shelf Police', emoji: '🚔', color: '#55A8FF', from: 'Troublemakers' });
  if (n >= 15) LUMEN.stickers.award('tempers-15', { name: 'Ornament Whisperer', emoji: '🪄', color: '#9B72FF', from: 'Troublemakers' });
}
function clearAll() {
  endReplay();
  for (const inc of T.inc) unperch(inc);
  T.byId.clear(); T.inc.length = 0; T.later.length = 0; T.fx.length = 0;
}
// "Troublemakers" switched off: everything goes home, nothing new happens
function goHome() {
  endReplay();
  for (const inc of T.inc) {
    if (inc.caught) continue;
    inc.caught = true; unperch(inc);
    for (const id of inc.ids) { const m = T.byId.get(id); if (m) sendHome(m); }
    later(1.6, () => dropInc(inc));
  }
  for (const m of T.byId.values()) sendHome(m);
}
const active = () => T.byId.size > 0 || T.inc.some((i) => !i.caught);

// ─────────── choosing mischief ───────────
const pdist = (it) => Math.hypot((it.sx || 0) - T.px, (it.sy || 0) - T.py);
function adjacent(a, b, sameRow) {
  const ca = a.cell, cb = b.cell;
  if (!ca || !cb || ca === cb) return false;
  if (sameRow ? ca.r !== cb.r : Math.abs(ca.r - cb.r) > 1) return false;
  return Math.abs(ca.cx - cb.cx) <= (ca.w + cb.w) / 2 + 0.2;
}
function pickMischief(kind) {
  const free = LUMEN.itemCells().map((c) => c.it).filter((it) => it && it.vis && !T.byId.has(it.data.id));
  if (free.length < 2) return null;
  const pairs = [];
  for (const a of free) for (const b of free) {
    if (a === b) continue;
    if (kind === 'swap') { if (a.gi > b.gi || !adjacent(a, b, false) || a.cell.span !== b.cell.span) continue; pairs.push({ a, b, s: Math.min(pdist(a), pdist(b)) + rnd() * 250 }); }
    else { if (!adjacent(a, b, true)) continue; pairs.push({ a, b, s: pdist(b) + rnd() * 250 + (isAward(b) ? 900 : 0) }); }   // a pushes b
  }
  pairs.sort((x, y) => y.s - x.s);
  return pairs[0] || null;
}
function act(force, kind) {
  if (!force && active()) return null;
  const first = kind || (rnd() < 0.4 ? 'shove' : 'swap');
  for (const k of [first, first === 'swap' ? 'shove' : 'swap']) {
    const pr = pickMischief(k);
    if (!pr) continue;
    const inc = k === 'swap' ? swap(pr.a.data.id, pr.b.data.id) : shove(pr.b.data.id, pr.a.data.id);
    if (inc) return inc;
  }
  return null;
}


// ─────────── security-cam replay ───────────
const NOISE = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";
const CSS = `
  .lumen-temper-bar { position: absolute; left: 50%; top: 72px; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .lumen-temper-btn, .lumen-temper-cam, .lumen-temper-find { border: 0; border-radius: 999px; padding: 9px 16px; font: 700 13px/1 inherit; font-family: inherit; color: #fff; background: #1d1d2b; box-shadow: 0 6px 18px rgba(29,29,43,.28); cursor: pointer; display: none; white-space: nowrap; }
  .lumen-temper-btn.on, .lumen-temper-cam.on { display: inline-flex; gap: 6px; align-items: center; animation: lumenPop .32s var(--spring); }
  .lumen-temper-cam { background: #fff; color: #1d1d2b; min-height: 36px; }
  .lumen-temper-find { position: absolute; left: 0; top: 0; min-height: 44px; background: #fff; color: #1d1d2b; }
  .lumen-temper-find.on { display: inline-flex; align-items: center; gap: 6px; animation: lumenPop .32s var(--spring); }
  .lumen-temper-btn:focus-visible, .lumen-temper-cam:focus-visible, .lumen-temper-find:focus-visible, .cctv-x:focus-visible { outline: 3px solid #ffb26b; outline-offset: 2px; }
  .lumen-temper-ring { position: absolute; left: 0; top: 0; width: 64px; height: 64px; margin: -32px 0 0 -32px; border: 3px solid #ff4f6d; border-radius: 50%; box-shadow: 0 0 0 2px #fff, 0 0 18px #ff4f6d; pointer-events: none !important; display: none; align-items: center; justify-content: center; font-size: 22px; color: #ff4f6d; text-shadow: 0 0 4px #fff; }
  .lumen-temper-ring.on { display: flex; animation: temperRing 1s ease-in-out infinite; }
  .lumen-temper-ring.still { animation: none; }
  @keyframes temperRing { 0% { scale: .8; opacity: 1; } 100% { scale: 1.35; opacity: .25; } }
  @media (max-width: 700px) { .lumen-temper-bar { top: 64px; } }
  .lumen-cctv { position: absolute; inset: 0; z-index: 30; cursor: pointer; color: #f1f1f1; font-family: ui-monospace, Menlo, Consolas, monospace; overflow: hidden; }
  .cctv-noise { position: absolute; inset: -20%; background-image: ${NOISE}; opacity: .16; mix-blend-mode: screen; pointer-events: none; animation: cctvNoise .5s steps(5) infinite; }
  .cctv-scan { position: absolute; inset: 0; background: repeating-linear-gradient(to bottom, rgba(0,0,0,.30) 0 1px, rgba(0,0,0,0) 1px 3px); pointer-events: none; }
  .cctv-vig { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(0,0,0,.6) 100%); pointer-events: none; }
  .cctv-roll { position: absolute; left: 0; right: 0; top: 0; height: 18%; background: linear-gradient(rgba(255,255,255,0), rgba(255,255,255,.08), rgba(255,255,255,0)); pointer-events: none; animation: cctvRoll 4s linear infinite; }
  .cctv-hud { position: absolute; left: 16px; right: 16px; top: 12px; display: flex; justify-content: space-between; gap: 10px; font-weight: 700; font-size: 15px; letter-spacing: .08em; text-shadow: 0 0 6px rgba(0,0,0,.9); pointer-events: none; }
  .cctv-rec i { display: inline-block; width: 11px; height: 11px; margin-right: 7px; border-radius: 50%; background: #ff2b2b; box-shadow: 0 0 8px #ff2b2b; animation: cctvBlink 1s steps(2) infinite; }
  .cctv-cap { position: absolute; left: 50%; bottom: 14%; transform: translateX(-50%); width: min(560px, 92vw); box-sizing: border-box; padding: 12px 16px; text-align: center; background: rgba(0,0,0,.76); border: 1px solid rgba(255,255,255,.6); font-size: 15px; line-height: 1.35; opacity: 0; transition: opacity .3s; pointer-events: none; }
  .cctv-cap.on { opacity: 1; }
  .cctv-cap small { display: block; letter-spacing: .12em; font-size: 11px; opacity: .7; margin-bottom: 4px; }
  .cctv-x { position: absolute; right: 14px; bottom: 14px; min-height: 44px; padding: 0 16px; border: 1px solid rgba(255,255,255,.7); border-radius: 6px; background: rgba(0,0,0,.6); color: #f1f1f1; font: 700 13px/1 inherit; font-family: inherit; cursor: pointer; }
  .lumen-cctv.calm .cctv-noise, .lumen-cctv.calm .cctv-roll, .lumen-cctv.calm .cctv-rec i { animation: none; }
  body.lumen-cctv-on .lumen-say { display: none !important; }
  /* real CCTV footage has no toolbar: hide the page chrome during the replay, like game mode does */
  body.lumen-cctv-on .mast, body.lumen-cctv-on .tools, body.lumen-cctv-on .index, body.lumen-cctv-on .showcase-rail, body.lumen-cctv-on .demo-badge,
  body.lumen-cctv-on .labels, body.lumen-cctv-on .hint, body.lumen-cctv-on .tip, body.lumen-cctv-on .fx, body.lumen-cctv-on #card { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; transition: opacity .25s, visibility 0s .25s; }
  @keyframes cctvNoise { 0% { transform: translate(0,0); } 25% { transform: translate(-6%,4%); } 50% { transform: translate(5%,-5%); } 75% { transform: translate(-3%,-6%); } 100% { transform: translate(4%,6%); } }
  @keyframes cctvRoll { 0% { transform: translateY(-120%); } 100% { transform: translateY(620%); } }
  @keyframes cctvBlink { 0% { opacity: 1; } 50% { opacity: .1; } }
`;
const rpTime = () => (T.rp ? cl((now() - T.rp.t0) * SLOW, 0, T.rp.len) : 0);
const hhmmss = (ms) => new Date(ms).toTimeString().slice(0, 8);

function startReplay(inc) {
  inc = inc || T.inc.find((i) => !i.caught && i.recDone);
  if (T.rp || !inc || !inc.recDone || !LUMEN.calm() || STATE.mode !== 'overview') return false;
  const A = byId(inc.a), B = byId(inc.b), cs = [A, B].filter((o) => o && o.cell).map((o) => o.cell);
  if (!cs.length) return false;
  const len = Math.max(0.5, ...Object.values(inc.rec).map((a) => (a.length ? a[a.length - 1][0] : 0))), fit = SC.fit ? SC.fit.dist : 14;
  const cx = cs.reduce((n, c) => n + c.cx, 0) / cs.length, cy = cs.reduce((n, c) => n + c.yf, 0) / cs.length + SH.H * 0.5;
  const shove2 = inc.kind === 'shove';
  const stageEl = document.getElementById('stage');
  const opener = document.activeElement;
  const node = el('div', { class: 'lumen-cctv' + (red() ? ' calm' : ''), role: 'dialog', 'aria-label': 'Security camera replay', on: { click: () => endReplay() } });
  const stampEl = el('span', { class: 'cctv-stamp', text: 'CAM 03 · ' + hhmmss(inc.wall) });
  const cap = el('div', { class: 'cctv-cap' });
  const x = el('button', { class: 'cctv-x', type: 'button', text: 'Close · Esc', on: { click: (e) => { e.stopPropagation(); endReplay(); } } });
  node.append(el('div', { class: 'cctv-noise' }), el('div', { class: 'cctv-roll' }), el('div', { class: 'cctv-scan' }), el('div', { class: 'cctv-vig' }),
    el('div', { class: 'cctv-hud' }, el('span', { class: 'cctv-rec' }, el('i'), 'REC'), stampEl), cap, x);
  T.rp = { inc, t0: now() + 0.5, len, frozen: 0, node, cap, stampEl, stageEl, prevFilter: stageEl ? stageEl.style.filter : '', opener, shown: '', culprit: byId(inc.a) };
  LUMEN.lock('tempers-cam');
  LUMEN.layer().append(node);
  if (stageEl) stageEl.style.filter = 'grayscale(1) contrast(1.4) brightness(.92)';
  document.body.classList.add('lumen-cctv-on');
  LUMEN.cam.set(cx, cy - (shove2 ? 0.7 : 0), Math.max(shove2 ? 8.5 : 7.5, fit * (shove2 ? 0.62 : 0.5)));
  window.addEventListener('keydown', onCamKey, true);
  sound('tick');
  x.focus({ preventScroll: true });
  return true;
}
function onCamKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); endReplay(); } }
function endReplay() {
  const R2 = T.rp;
  if (!R2) return;
  T.rp = null;
  window.removeEventListener('keydown', onCamKey, true);
  if (R2.stageEl) R2.stageEl.style.filter = R2.prevFilter || '';
  document.body.classList.remove('lumen-cctv-on');
  R2.node.remove();
  LUMEN.unlock('tempers-cam');
  LUMEN.cam.release();
  try { if (R2.opener && R2.opener.isConnected && R2.opener !== document.body) R2.opener.focus({ preventScroll: true }); } catch (e) { /* gone */ }
  if (now() - R2.t0 > 2 && !LUMEN.stickers.has('tempers-cam')) LUMEN.stickers.award('tempers-cam', { name: 'Blurry Witness', emoji: '📹', color: '#6B7A8F', from: 'Troublemakers' });
}
function alibiFor(inc) { return LUMEN.pick(rnd() < 0.3 && ALIBI_KIND[inc.kind] ? ALIBI_KIND[inc.kind] : ALIBI); }

// ─────────── hooks ───────────
function stamp() { T.lastMove = now(); }
window.addEventListener('pointermove', (e) => { T.px = e.clientX; T.py = e.clientY; stamp(); }, { passive: true, capture: true });
window.addEventListener('pointerdown', (e) => { T.px = e.clientX; T.py = e.clientY; stamp(); }, { passive: true, capture: true });
window.addEventListener('keydown', stamp, { passive: true, capture: true });
window.addEventListener('wheel', stamp, { passive: true, capture: true });

LUMEN.on('boot', () => {
  T.caught = Number(LUMEN.store.get('tempers.caught', 0)) || 0;
  T.need = 12 + rnd() * 13;
  T.firstWait = 6 + rnd() * 2;
  T.enabled = LUMEN.settings.get('troublemakers');
  LUMEN.style(CSS);
  const b = el('button', { class: 'lumen-temper-btn', type: 'button', 'aria-label': 'Send the loose ornaments home' });
  b.addEventListener('click', (e) => { e.stopPropagation(); const inc = T.inc.find((i) => !i.caught); if (inc) catchInc(inc, inc.a); });
  const c = el('button', { class: 'lumen-temper-cam', type: 'button', text: '📹 What happened?', 'aria-label': 'What happened? Watch the security camera replay' });
  c.addEventListener('click', (e) => { e.stopPropagation(); startReplay(); });
  const f = el('button', { class: 'lumen-temper-find', type: 'button', text: '📹 What happened?', 'aria-label': 'What happened? Watch the security camera replay', tabindex: '-1' });
  f.addEventListener('click', (e) => { e.stopPropagation(); startReplay(); });
  const r = el('div', { class: 'lumen-temper-ring', 'aria-hidden': 'true' }, el('span', { text: '!' }));
  const bar = el('div', { class: 'lumen-temper-bar' }, b, c);
  LUMEN.layer().append(bar, r, f);
  T.btn = b; T.cam = c; T.find = f; T.ring = r; T.bar = bar;
}, 'room');

LUMEN.on('built', () => { clearAll(); T.lastMove = now(); T.enabled = LUMEN.settings.get('troublemakers'); }, 'room');
LUMEN.on('settings', (k, v) => { if (k !== 'troublemakers') return; T.enabled = !!v; if (!v) goHome(); }, 'room');
// an arcade round is not "looking away": start the idle clock again when a game starts and when it ends
LUMEN.on('gameStart', () => { T.lastAct = now(); T.backAt = 0; }, 'always');
LUMEN.on('gameEnd', () => { T.lastAct = now(); T.backAt = 0; }, 'always');

LUMEN.on('shelf', (dt) => {
  const t = now();
  // finish returned members, run delayed jobs
  for (const [id, m] of T.byId) if (m.homeAt && t > m.homeAt) T.byId.delete(id);
  for (let i = T.later.length - 1; i >= 0; i--) if (t >= T.later[i].at) { const j = T.later.splice(i, 1)[0]; try { j.fn(); } catch (e) { console.error(e); } }
  // when to act
  const mode = STATE.mode, calm = mode === 'overview' && LUMEN.calm();
  if (T.prevMode !== 'overview' && mode === 'overview' && T.prevMode !== 'profile') T.backAt = t + 2.5 + rnd() * 2.5;
  if (mode !== 'overview') T.backAt = 0;
  T.prevMode = mode;
  if (calm) { if (T.calmSince < 0) T.calmSince = t; } else T.calmSince = -1;
  // tidy up after a long time nobody noticed (no counter)
  for (const inc of T.inc) if (!inc.caught && t - inc.born > 150) { inc.caught = true; unperch(inc); T.lastCatch = t; for (const id of inc.ids) { const m = T.byId.get(id); if (m) sendHome(m); } later(2, () => dropInc(inc)); }
  if (!T.enabled || !T.auto || !calm || active() || t - T.lastCatch < COOL) return;
  if (!T.opened) {
    // the first incident of a session: shortly after a calm look at the overview
    if (t - T.calmSince >= T.firstWait) { T.lastAct = t; if (!act(false)) T.calmSince = t - T.firstWait + 3; }
    return;
  }
  const idle = t - Math.max(T.lastMove, T.lastAct) >= T.need;
  if ((T.backAt && t >= T.backAt) || idle) {
    T.backAt = 0; T.lastAct = t; T.need = 12 + rnd() * 13;
    if (!act(false)) T.lastAct = t - T.need + 3;   // nothing suitable in view: look again in 3 s
  }
}, 'room');

LUMEN.on('place', (it, t) => {
  const id = it.data.id, rp = T.rp;
  if (rp && rp.inc.rec[id]) return sampleRec(rp.inc.rec[id], rpTime());
  const m = T.byId.get(id);
  if (!m) return null;
  const p = m.f(t) || m.rest;
  m.cur = p;
  if (m.inc) record(m.inc, id, p);
  return p;
}, 'room');

LUMEN.on('emit', (B, t) => {
  if ((!T.byId.size && !T.fx.length) || STATE.mode === 'item') return;
  const { box, sph, star, C, NONE, glow } = LUMEN.g;
  const tt = now();
  EP = null;
  for (const m of T.byId.values()) {
    const it = byId(m.id);
    if (!it || !it.ctr) continue;
    // wind-up: a ring of glowing stars round the culprit
    if (m.windFrom && tt >= m.windFrom && tt < m.windTo) {
      const k = (tt - m.windFrom) / (m.windTo - m.windFrom), r = 0.35 + it.bounds[1] * it.scale * 0.6;
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + (red() ? 0 : tt * 7); star(it.ctr[0] + Math.cos(a) * r, it.ctr[1] + Math.sin(a) * r * 0.8, Math.max(it.ctr[2], 0.4) + 0.3, 0.07 + 0.07 * k, C('#FFD27F', 1), glow(1.1 + k)); }
    }
    if (!m.mark || m.homeAt) continue;
    const bob = red() ? 0 : Math.abs(Math.sin(t * 6 + it.seed * 7)) * 0.07, k = 0.8 + 0.2 * Math.sin(t * 6);
    const x = it.ctr[0], y = Math.min(it.ctr[1] + it.bounds[1] * it.scale * 0.8 + 0.34 + bob, it.cell.yf + SH.H - 0.2), z = Math.max(it.ctr[2], 0.4) + 0.3;
    box(x, y + 0.09, z, 0.045, 0.12, 0.04, 0.025, C('#FF4F6D', 0.8), glow(0.6 + 0.5 * k));
    sph(x, y - 0.13, z, 0.055, 0.055, 0.055, C('#FF4F6D', 0.8), null, glow(0.6 + 0.5 * k));
  }
  for (let i = T.fx.length - 1; i >= 0; i--) {
    const f = T.fx[i], age = tt - f.at;
    if (age > 0.7) { T.fx.splice(i, 1); continue; }
    for (let j = 0; j < 8; j++) { const a = j * TAU / 8 + 0.3; star(f.p[0] + Math.cos(a) * age * 1.7, f.p[1] + Math.sin(a) * age * 1.5, f.p[2], 0.1 * (1 - age / 0.7), C(j % 2 ? '#FFD27F' : '#FF8FB1', 1), glow(1.4)); }
  }
}, 'room');

function catchAt(gi) {
  const it = LUMEN.item(gi);
  if (!it || STATE.mode === 'item') return false;
  const inc = incOf(it.data.id);
  return !!(inc && !inc.caught && catchInc(inc, it.data.id));
}
LUMEN.on('tapItem', (gi) => T.rp ? true : catchAt(gi), 'room');

LUMEN.on('tap', (x, y, scene) => {
  if (T.rp) return true;
  if (scene !== 'shelf' || STATE.mode === 'item' || !T.byId.size) return false;
  for (const m of T.byId.values()) {
    if (!m.floor || m.homeAt) continue;
    const it = byId(m.id);
    if (!it || !it.ctr) continue;
    const s = LUMEN.toScreen(it.ctr[0], it.ctr[1], it.ctr[2]);
    if (!s.ok) continue;
    const r = Math.max(34, it.bounds[1] * it.scale * LUMEN.pxPerUnit(s.w) * 1.15);
    if (Math.hypot(s.x - x, s.y - y) <= r) { const inc = incOf(m.id); if (inc && catchInc(inc, m.id)) return true; }
  }
  return false;
}, 'room');

LUMEN.on('frame', () => {
  if (!T.btn) return;
  // the replay clock
  const rp = T.rp;
  if (rp) {
    const rt = rpTime(), st = 'CAM 03 · ' + hhmmss(rp.inc.wall + Math.floor(rt) * 1000);
    if (rp.shown !== st) { rp.shown = st; rp.stampEl.textContent = st; }
    if (!rp.frozen && now() - rp.t0 >= rp.len / SLOW) {
      rp.frozen = now();
      const c = rp.culprit, line = alibiFor(rp.inc);
      rp.cap.replaceChildren(el('small', { text: 'STATEMENT · ' + (c ? c.data.title : 'THE SUSPECT') }), el('span', { text: '“' + line + '”' }));
      rp.cap.classList.add('on');
      sound('squeak');
    }
    if (rp.frozen && now() - rp.frozen > 3.8) endReplay();
  }
  // the pill, its camera button, and the pointer on the culprit
  const unc = T.inc.filter((i) => !i.caught), n = unc.length, inc = unc[0];
  const ok = T.enabled && n > 0 && LUMEN.calm() && STATE.mode === 'overview';
  T.btn.classList.toggle('on', ok);
  if (ok) { const txt = n === 1 ? 'Something is loose. Send it home' : 'Things are loose. Send them home'; if (T.btn.textContent !== txt) T.btn.textContent = txt; }
  const ready = ok && inc.recDone && inc.landed;
  T.cam.classList.toggle('on', ready);
  const cu = ok && byId(inc.a), s = cu && cu.ctr ? LUMEN.toScreen(cu.ctr[0], cu.ctr[1], cu.ctr[2]) : null;
  const W2 = R.cssW, H2 = R.cssH;
  if (s && s.ok) {
    const x = cl(s.x, 36, W2 - 36), y = cl(s.y, 100, H2 - 70), edge = x !== s.x || y !== s.y;
    T.ring.classList.add('on'); T.ring.classList.toggle('still', red());
    // position with `translate`, not `transform`: the pulse animates `scale`, which would otherwise scale the
    // position too (the ring drifted toward the top-left corner and back, a cubby or a row off the culprit)
    T.ring.style.translate = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
    T.ring.dataset.x = x.toFixed(1); T.ring.dataset.y = y.toFixed(1);
    const lab = T.ring.firstChild, want = edge ? '➤' : '!';
    if (lab.textContent !== want) lab.textContent = want;
    lab.style.transform = edge ? 'rotate(' + Math.atan2(s.y - y, s.x - x).toFixed(2) + 'rad)' : '';
    // only the pill's "What happened?": a second copy beside the ring looked busy on every screen size
    // (the ring already points at the culprit)
    const showFind = false;
    T.find.classList.toggle('on', showFind);
    T.find.tabIndex = showFind ? 0 : -1;
    if (showFind) T.find.style.translate = 'calc(' + cl(x, 80, W2 - 80).toFixed(1) + 'px - 50%) ' + Math.min(y + 46, H2 - 56).toFixed(1) + 'px';
  } else { T.ring.classList.remove('on'); T.find.classList.remove('on'); T.find.tabIndex = -1; }
}, 'room');

// ─────────── public API ───────────
// stage(): the opening incident on a first visit (core calls it once). actNow(): a normal incident right now.
const canAct = () => T.enabled && STATE.mode === 'overview' && LUMEN.calm() && !active() && !T.rp;
function stage() {
  if (!canAct() || !byId('prop-key') || !byId('prop-mug')) return false;
  const inc = swap('prop-key', 'prop-mug', false, 0.35, STAGE_LINE);
  if (!inc) return false;
  inc.stage = true; T.lastAct = now();
  return true;
}
function actNow() {
  if (!canAct()) return false;
  T.lastAct = now();
  return !!act(true);
}
LUMEN.api.tempers = { stage, actNow };

// ─────────── QA helpers ───────────
QA.tempers = {
  swap: (a, b) => !!swap(a, b),
  shove: (id, pusher) => !!shove(id, pusher),
  now: (kind) => !!act(true, kind),
  clear: () => { endReplay(); for (const m of T.byId.values()) m.homeAt = now() - 1; clearAll(); T.lastCatch = -1e9; },
  auto: (on) => { T.auto = !!on; },
  idle: (sec) => { T.need = sec; T.lastAct = now(); T.lastMove = now(); },
  caught: () => T.caught,
  lines: () => Object.values(LINES).reduce((n, a) => n + a.length, 0) - LINES.act.length - LINES.victim.length,
  alibis: () => ALIBI.length,
  firstWait: (sec) => { T.firstWait = sec; },
  fresh: () => { T.opened = false; T.calmSince = -1; T.lastCatch = -1e9; },
  replay: () => startReplay(),
  replayState: () => {
    const rp = T.rp, st = document.getElementById('stage');
    return { on: !!rp, frozen: !!(rp && rp.frozen), rt: +rpTime().toFixed(2), len: rp ? +rp.len.toFixed(2) : 0, filter: st ? st.style.filter : '', overlay: !!document.querySelector('.lumen-cctv'), scan: !!document.querySelector('.cctv-scan'),
      stamp: rp ? rp.stampEl.textContent : '', rec: !!document.querySelector('.cctv-rec'), cap: rp ? rp.cap.textContent : '', locked: LUMEN.locked('tempers-cam'), bodyClass: document.body.classList.contains('lumen-cctv-on') };
  },
  ui: () => ({ ring: T.ring.classList.contains('on'), cam: T.cam.classList.contains('on'), find: T.find.classList.contains('on'), btn: T.btn.classList.contains('on') }),
  where: (id) => {
    const it = byId(id), m = T.byId.get(id);
    if (!it) return null;
    const r = LUMEN.cellRect(it.cell), s = LUMEN.toScreen(it.ctr[0], it.ctr[1], it.ctr[2]);
    return { cell: r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null, item: s.ok ? { x: s.x, y: s.y } : null, floor: !!(m && m.floor) };
  },
  state: () => ({
    caught: T.caught, auto: T.auto, enabled: T.enabled, need: +T.need.toFixed(1), idleFor: +(now() - Math.max(T.lastMove, T.lastAct)).toFixed(1),
    sinceCatch: +Math.min(9999, now() - T.lastCatch).toFixed(1), opened: T.opened, calmFor: T.calmSince < 0 ? 0 : +(now() - T.calmSince).toFixed(1), firstWait: +T.firstWait.toFixed(1),
    incidents: T.inc.map((i) => ({ kind: i.kind, a: i.a, b: i.b, landed: !!i.landed, caught: !!i.caught, dangle: !!i.dangle, recDone: !!i.recDone, samples: Object.values(i.rec).map((a) => a.length), bub: !!i.bub, stage: !!i.stage })),
    members: [...T.byId.values()].map((m) => ({ id: m.id, mark: m.mark, floor: m.floor, homing: !!m.homeAt, done: now() >= m.doneAt, pose: m.cur.map((v) => +v.toFixed(2)) })),
  }),
};
