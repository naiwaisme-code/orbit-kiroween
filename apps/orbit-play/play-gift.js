// ORBIT Play · Play for it: the recipient has to win the gift's memories back before the gift opens.
// Hooks: giftSteps adds a 'play' step just before the last step, giftStage builds it inside the gift overlay.
// Three challenges (random): catch 5 falling memories, find the gift in three shuffled boxes, rub the dust off the letter.
// Also: the Gift Corner's 3D gift box opens the challenge as a standalone stage.
// Settings: LUMEN.store 'gift.play' (default on), toggled from the arcade panel.
const KEY = 'gift.play';
const KINDS = ['catch', 'boxes', 'dust'];
const isOn = () => LUMEN.store.get(KEY, true) !== false;
const giftBox = () => document.getElementById('gift');
let FORCE = null, SPEED = 1, RUN = null;

// ───────────── copy ─────────────
const DEF = {
  catch: { icon: '🧺', title: 'Catch 5 falling memories', rule: 'Drag to move the basket, or use the arrow keys. Dust bunnies do not count. They try anyway.', go: 'CATCH 5!', time: 18, short: 'Catch 5' },
  boxes: { icon: '🎁', title: 'Find the gift in the three boxes', rule: 'Watch the gift. Then watch the boxes. Then doubt everything.', go: 'WATCH THE GIFT!', time: 15, short: 'Three boxes' },
  dust: { icon: '🌬️', title: 'Blow the dust off the letter', rule: 'Rub the dust away with a finger, or press Blow. Be polite about it.', go: 'BLOW!', time: 16, short: 'Dusty letter' },
};
const WIN = 'You won your memories back.';
const LOSE_HEAD = 'You lost, but it is a gift. Rules are rules.';
const LOSE_SUB = [
  'The memories won this round. They are petty like that.',
  'The gift opens anyway. It was never going to stay shut.',
  'Please enjoy your free memories. The basket has filed a complaint.',
  'Skill issue. Gift unlocked by mercy.',
];
const BUNNY = ['A dust bunny. Minus one. It looks smug.', 'You caught a dust bunny. It is not a memory. It is lint with ambition.', 'Bunny in the basket. A memory fell out in protest.'];
const DROP = ['One landed on the floor. It has seen worse.', 'Dropped one. It bounced with dignity.', 'That one is now a floor memory.'];
const BOX_MISS = ['Empty. Just air and regret.', 'Nothing. The box is as surprised as you are.', 'A box of pure disappointment.'];
const DUST_PUFF = ['Pfff.', 'Fwoosh.', 'Cough.', 'Pff. Very polite.'];

const mn = Math.min;

// ───────────── hooks ─────────────
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest && e.target.closest('#card .gift-object-btn');
  if (!b) return;
  const it = WORLD.items[STATE.item];
  if (it && it.form === 'giftbox') {
    e.stopImmediatePropagation();
    showGift(true, 'play');
  }
}, true);

LUMEN.on('giftSteps', (steps) => {
  if (!isOn() || !steps.length || steps.includes('play')) return;
  const s = steps.slice();
  s.splice(s.length - 1, 0, 'play');
  return s;
});
LUMEN.on('giftStage', (name, g, i) => (name === 'play' ? buildPlay(g, i) : null));

LUMEN.on('arcadeOpen', (panel) => {
  const row = el('div', { class: 'lumen-gift-row', 'data-gift': 'play-row' });
  const paint = () => {
    const on = isOn();
    row.replaceChildren(
      el('span', { class: 'lumen-gift-txt' }, el('strong', { text: 'Make them play for it' }), el('em', { text: on ? 'On. Whoever opens a gift has to win it first.' : 'Off. Gifts open politely. How dull.' })),
      el('button', { class: 'btn lumen-gift-toggle', type: 'button', 'aria-pressed': String(on), 'data-gift': 'play-toggle', text: on ? 'Turn off' : 'Turn on', on: { click: () => { LUMEN.store.set(KEY, !isOn()); paint(); LUMEN.toast(isOn() ? 'Gifts must be earned. Wrapping paper is tough.' : 'Gifts open for free. Nobody earned anything.'); } } }));
  };
  paint();
  panel.node.append(row);
}, 'room');

// ───────────── the stage ─────────────
function buildPlay(g, i) {
  if (RUN) RUN.dead = true;
  const kind = FORCE && DEF[FORCE] ? FORCE : LUMEN.pick(KINDS);
  FORCE = null;
  const def = DEF[kind];
  const run = RUN = { kind, def, g, i, phase: 'intro', t: 0, left: def.time, total: def.time, won: null, secs: 0, dead: false, line: '', detail: '' };
  const field = el('div', { class: 'gp-field gp-' + kind });
  const splash = el('div', { class: 'gp-splash', role: 'status' }, el('b', { text: def.icon }), el('span', { text: def.go }), el('em', { text: '3' }));
  const bar = el('i');
  const time = el('b', { text: def.time + ' s' });
  const status = el('p', { class: 'gp-status', 'aria-live': 'polite', text: def.rule });
  const result = el('div', { class: 'gp-result', hidden: true });
  const stage = el('div', { class: 'gift-stage gift-play', 'data-kind': kind },
    el('p', { class: 'gift-eyebrow', text: 'PLAY FOR IT' }),
    el('h2', { class: 'gift-title', text: def.title }),
    el('div', { class: 'gp-timer', 'aria-hidden': 'true' }, el('span', {}, bar), time),
    field, status, result);
  Object.assign(run, { stage, field, splash, bar, time, status, result });
  field.append(splash);
  ({ catch: setupCatch, boxes: setupBoxes, dust: setupDust })[kind](run);
  run.draw();
  let last = performance.now();
  const tick = (now) => {
    if (run.dead) return;
    if (!stage.isConnected || giftBox().hidden) { run.dead = true; return; }
    let dt = mn(0.25, (now - last) / 1000) * SPEED; last = now;
    while (dt > 1e-6) { const h = mn(dt, 1 / 30); advance(run, h); dt -= h; }
    run.draw();
    if (run.phase !== 'done') requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return stage;
}

function advance(run, h) {
  if (run.phase === 'intro') { run.t += h; if (run.t >= 3) begin(run); else run.splash.lastChild.textContent = Math.ceil(3 - run.t); return; }
  if (run.phase !== 'play') return;
  run.left -= h;
  run.step(h);
  if (run.phase === 'play' && run.left <= 0) { run.left = 0; finish(run, false); }
}
function begin(run) {
  if (run.phase !== 'intro') return;
  run.phase = 'play';
  run.splash.classList.add('off');
  setTimeout(() => run.splash.remove(), 300);
  if (run.begin) run.begin();
}

function finish(run, won) {
  if (run.phase === 'done' || run.dead) return false;
  run.phase = 'done'; run.won = !!won;
  run.secs = Math.round((run.total - run.left) * 10) / 10;
  run.stage.classList.add(won ? 'gp-won' : 'gp-lost');
  run.splash.remove();
  if (run.reveal) run.reveal(!!won);
  LUMEN.sfx(won ? 'win' : 'lose');
  run.line = won ? WIN : LOSE_HEAD;
  if (!won) run.detail = (run.detail ? run.detail + ' ' : '') + LUMEN.pick(LOSE_SUB);
  if (won) confetti(run.field);
  const next = giftNext(run);
  const go = el('button', { class: 'btn btn-main gift-next gift-focus', type: 'button', 'data-gp': 'next', text: next ? 'Open the gift →' : 'Done', on: { click: () => giftGo(run.i + 1) } });
  const card = el('button', { class: 'btn', type: 'button', 'data-gp': 'card', text: 'Send a card back', on: { click: () => sendCard(run) } });
  run.result.append(el('h3', { class: 'gp-line', text: run.line }), el('p', { class: 'gp-detail', text: run.detail }), el('div', { class: 'btn-row gp-actions' }, go, card));
  run.result.hidden = false;
  run.status.hidden = true;
  setTimeout(() => { if (!run.dead) { try { go.focus({ preventScroll: true }); go.scrollIntoView({ block: 'nearest' }); } catch (e) { /* fine */ } } }, 60);
  return true;
}
const giftNext = (run) => !!GIFT.steps[run.i + 1];

function confetti(field) {
  if (LUMEN.reduced()) return;
  const cols = ['#FF78B4', '#FFC83D', '#9F86FF', '#55A8FF', '#3FD3AE'];
  for (let k = 0; k < 18; k++) {
    const a = Math.random() * 6.283, d = 70 + Math.random() * 110;
    const c = el('i', { class: 'gp-conf', style: { '--dx': Math.cos(a) * d + 'px', '--dy': Math.sin(a) * d - 40 + 'px', '--c': cols[k % cols.length] } });
    field.append(c);
    setTimeout(() => c.remove(), 1300);
  }
}

function cardLine(g, won, seconds) {
  const recipient = String(g.to || '').trim() || 'Someone', sender = String(g.from || '').trim() || 'you';
  return won ? recipient + ' won the memories back in ' + seconds + ' s. ' + sender + ' owes them a snack.' : recipient + ' lost and opened it anyway. Classic.';
}
function sendCard(run) {
  const sender = String(run.g.from || '').trim() || 'you', line = cardLine(run.g, run.won, run.secs);
  const replay = () => { const at = GIFT.steps.indexOf('play'); if (!giftBox().hidden && at >= 0) giftGo(at); else showGift(true, 'play'); };
  LUMEN.card({
    game: 'Play for it', dialogTitle: 'A card for ' + sender, title: line, post: line,
    score: run.won ? 'WON' : 'LOST', unit: run.def.short, stats: [['game', run.def.short], ['time', run.secs + ' s']], replay,
  });
  const dialog = document.getElementById('recapDialog');
  // Use the same rendered PNG for saving and for native file sharing, retaining the user's activation.
  const shareImage = (e) => {
    const button = e.target.closest('.lumen-card-row button');
    if (!button || button.textContent !== 'Share' || typeof navigator.canShare !== 'function') return;
    const link = dialog.querySelector('a[download]');
    if (!link) return;
    const bytes = Uint8Array.from(atob(link.href.split(',')[1]), (ch) => ch.charCodeAt(0));
    const file = new File([bytes], link.download, { type: 'image/png' });
    if (!navigator.canShare({ files: [file] })) return;
    e.stopImmediatePropagation();
    navigator.share({ title: 'Play for it', text: line, files: [file] }).catch(() => {});
  };
  dialog.addEventListener('click', shareImage, true);
  dialog.addEventListener('close', () => dialog.removeEventListener('click', shareImage, true), { once: true });
}

// ───────────── shared drawing ─────────────
function drawTimer(run) {
  run.bar.style.width = Math.max(0, run.left / run.total * 100).toFixed(1) + '%';
  run.time.textContent = Math.ceil(Math.max(0, run.left)) + ' s';
  run.stage.classList.toggle('gp-low', run.phase === 'play' && run.left < 5);
}
const tile = (m) => (m && m.img ? el('img', { src: m.img, alt: '', draggable: 'false', referrerpolicy: 'no-referrer' }) : el('span', { text: m && m.date ? '💭' : '💌' }));

// ───────────── 1. catch five falling memories ─────────────
function setupCatch(run) {
  const pool = LUMEN.shuffle(gachaPool(), Math.random);
  const mem = [...pool.filter((m) => m.img), ...pool.filter((m) => !m.img)];
  const S = run.s = { bx: 0.5, tx: 0.5, dir: 0, cards: [], spawn: 0.1, caught: [], goal: 5, n: 0, bad: 0, drop: 0 };
  const basket = el('div', { class: 'gp-basket' }, el('span', { text: '🧺' }));
  const pips = el('div', { class: 'gp-pips', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map(() => el('i')));
  run.field.append(basket, pips);
  const setTx = (e) => { const r = run.field.getBoundingClientRect(); S.tx = Math.max(0.08, Math.min(0.92, (e.clientX - r.left) / Math.max(r.width, 1))); };
  run.field.addEventListener('pointerdown', (e) => { if (run.phase === 'play') { setTx(e); try { run.field.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } } });
  run.field.addEventListener('pointermove', (e) => { if (run.phase === 'play' && (e.buttons || e.pointerType === 'mouse')) setTx(e); });
  const paintPips = () => pips.querySelectorAll('i').forEach((p, k) => { p.replaceChildren(); p.classList.toggle('on', k < S.caught.length); if (S.caught[k]) p.append(tile(S.caught[k])); });
  const spawn = () => {
    const bad = S.n > 1 && Math.random() < 0.26;
    const m = bad ? null : (mem.length ? mem[S.n % mem.length] : null);
    const node = el('div', { class: 'gp-card' + (bad ? ' bad' : '') }, bad ? el('span', { class: 'gp-bunny' }, el('i'), el('i')) : tile(m));
    run.field.append(node);
    const c = { x: 0.1 + Math.random() * 0.8, y: -0.1, vy: LUMEN.reduced() ? 0.42 : 0.4 + Math.random() * 0.14 + (run.total - run.left > 8 ? 0.12 : 0), rot: (Math.random() - 0.5) * 30, bad, m, node };
    S.cards.push(c); S.n++;
  };
  run.step = (h) => {
    if (S.dir) S.tx = Math.max(0.08, Math.min(0.92, S.tx + S.dir * 0.95 * h));
    S.bx += (S.tx - S.bx) * mn(1, h * 14);
    S.spawn -= h;
    if (S.spawn <= 0) { spawn(); S.spawn = 0.62 + Math.random() * 0.3; }
    for (let k = S.cards.length - 1; k >= 0; k--) {
      const c = S.cards[k];
      c.y += c.vy * h;
      if (c.y >= 0.74 && c.y <= 0.96 && Math.abs(c.x - S.bx) <= 0.17) {
        c.node.remove(); S.cards.splice(k, 1);
        if (c.bad) {
          S.bad++; LUMEN.sfx('bonk');
          if (S.caught.length) S.caught.pop();
          run.status.textContent = LUMEN.pick(BUNNY);
        } else {
          S.caught.push(c.m || { text: '' }); LUMEN.sfx('coin');
          run.status.textContent = c.m && c.m.title ? 'Caught: ' + c.m.title + '.' : 'Caught one. It was shy.';
        }
        paintPips();
        run.field.classList.remove('hit'); void run.field.offsetWidth; run.field.classList.add('hit');
        if (S.caught.length >= S.goal) { run.detail = 'You caught ' + S.caught.map((m) => m.title).filter(Boolean).slice(0, 3).join(', ') + (S.caught.length > 3 ? ' and more.' : '.'); finish(run, true); return; }
      } else if (c.y > 1.08) {
        c.node.remove(); S.cards.splice(k, 1);
        if (!c.bad) { S.drop++; if (S.drop % 2 === 1) run.status.textContent = LUMEN.pick(DROP); }
      }
    }
  };
  run.draw = () => {
    drawTimer(run);
    basket.style.left = (S.bx * 100).toFixed(2) + '%';
    for (const c of S.cards) { c.node.style.left = (c.x * 100).toFixed(2) + '%'; c.node.style.top = (c.y * 100).toFixed(2) + '%'; c.node.style.transform = 'translate(-50%,-50%) rotate(' + (LUMEN.reduced() ? 0 : c.rot + c.y * 40).toFixed(0) + 'deg)'; }
  };
  run.reveal = (won) => { if (!won) run.detail = 'You caught ' + S.caught.length + ' of ' + S.goal + '.'; };
  run.info = () => ({ caught: S.caught.length, goal: S.goal, bunnies: S.bad, bx: S.bx, cards: S.cards.map((c) => { const f = run.field.getBoundingClientRect(); return { x: f.left + c.x * f.width, y: f.top + c.y * f.height, vy: c.vy, bad: c.bad }; }) });
}
window.addEventListener('keydown', (e) => {
  const r = RUN;
  if (!r || r.phase !== 'play' || r.dead || !r.stage.isConnected || giftBox().hidden) return;
  if (r.kind === 'catch' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    r.s.dir = e.key === 'ArrowLeft' ? -1 : 1;
    if (!e.repeat) r.s.tx = Math.max(0.08, Math.min(0.92, r.s.tx + r.s.dir * 0.09));
    e.preventDefault();
  } else if (r.kind === 'boxes' && /^[1-3]$/.test(e.key)) {
    r.s.boxes.find((b) => b.slot === Number(e.key) - 1).node.click(); e.preventDefault();
  } else if (r.kind === 'dust' && e.key === ' ' && !e.target.closest('button')) {
    r.stage.querySelector('.gp-blow').click(); e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => { if (RUN && RUN.kind === 'catch' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) RUN.s.dir = 0; });

// ───────────── 2. find the gift among three shuffled boxes ─────────────
function setupBoxes(run) {
  const X = [0.2, 0.5, 0.8], red = LUMEN.reduced();
  const S = run.s = { phase: 'wait', pt: 0, swaps: 0, swap: null, last: '', target: Math.floor(Math.random() * 3), picked: -1, boxes: [] };
  S.boxes = X.map((x, k) => {
    const node = el('button', { class: 'gp-box', type: 'button', disabled: true, 'aria-label': 'Box ' + (k + 1), data: { box: String(k) } }, el('span', { class: 'gp-gem', text: '✨' }), wrapCube(GIFT.wrap));
    node.addEventListener('click', () => choose(k));
    run.field.append(node);
    return { node, x, y: 0, slot: k, home: k };
  });
  const choose = (k) => {
    if (run.phase !== 'play' || S.phase !== 'pick') return;
    S.picked = k; S.phase = 'over';
    const right = S.boxes[k].home === S.target;
    if (!right) run.detail = LUMEN.pick(BOX_MISS);
    finish(run, right);
  };
  run.begin = () => { S.phase = 'peek'; S.pt = 0; run.status.textContent = 'Watch the gift.'; };
  const swap = () => {
    let a, b, key;
    do { a = Math.floor(Math.random() * 3); b = (a + 1 + Math.floor(Math.random() * 2)) % 3; key = Math.min(a, b) + '' + Math.max(a, b); } while (key === S.last);
    S.last = key;
    const A = S.boxes.find((x) => x.slot === a), B = S.boxes.find((x) => x.slot === b);
    S.swap = { A, B, ax: X[a], bx: X[b], k: 0, dur: red ? 0.46 : Math.max(0.3, 0.46 - S.swaps * 0.02) };
    A.slot = b; B.slot = a;
  };
  run.step = (h) => {
    S.pt += h;
    if (S.phase === 'peek' && S.pt >= 1.3) { S.phase = 'shuffle'; S.pt = 0; run.status.textContent = 'Shuffling. Keep your eyes on the gift.'; swap(); }
    else if (S.phase === 'shuffle' && S.swap) {
      const w = S.swap; w.k = mn(1, w.k + h / w.dur);
      if (w.k >= 1) {
        S.swaps++; S.swap = null;
        if (S.swaps >= 8) { S.phase = 'pick'; S.pt = 0; run.status.textContent = 'Which one?'; S.boxes.forEach((b) => { b.node.disabled = false; }); try { S.boxes[1].node.focus({ preventScroll: true }); } catch (e) { /* fine */ } }
        else swap();
      }
    }
  };
  run.draw = () => {
    drawTimer(run);
    const w = S.swap, e = w ? LUMEN.ease.inOut(w.k) : 1;
    for (const b of S.boxes) {
      let x = X[b.slot], y = 0, opacity = 1;
      if (w && (b === w.A || b === w.B)) {
        const x0 = b === w.A ? w.ax : w.bx;
        if (red) { x = e < 0.5 ? x0 : X[b.slot]; opacity = Math.abs(2 * e - 1); }
        else { x = x0 + (X[b.slot] - x0) * e; y = (b === w.A ? -1 : 1) * Math.sin(e * Math.PI) * 0.1; }
      }
      b.x = x; b.y = y;
      b.node.style.opacity = opacity < 1 ? String(opacity) : '';
      b.node.setAttribute('aria-label', 'Box ' + (b.slot + 1));
      b.node.style.left = (x * 100).toFixed(2) + '%';
      b.node.style.top = (60 + y * 100).toFixed(2) + '%';
      const showGem = (S.phase === 'peek' && b.home === S.target) || (S.phase === 'over' && b.home === S.target);
      b.node.classList.toggle('gem', showGem);
      b.node.classList.toggle('up', S.phase === 'peek' && b.home === S.target);
      b.node.classList.toggle('empty', S.phase === 'over' && S.picked === b.home && b.home !== S.target);
      if (S.phase === 'over' && b.home !== S.target) b.node.classList.add('gp-dim');
    }
  };
  run.reveal = (won) => { S.boxes.forEach((b) => { b.node.disabled = true; }); if (!won && !run.detail) run.detail = 'Time ran out. The boxes enjoyed that.'; S.phase = 'over'; };
  run.info = () => { const f = run.field.getBoundingClientRect(); return { phase: S.phase, swaps: S.swaps, target: S.target, boxes: S.boxes.map((b) => ({ home: b.home, slot: b.slot, x: f.left + b.x * f.width, y: f.top + (0.6 + b.y) * f.height, gift: b.home === S.target })) }; };
}

// ───────────── 3. rub the dust off the letter ─────────────
function setupDust(run) {
  const W = 330, H = 220, CW = 10, GW = Math.ceil(W / CW), GH = Math.ceil(H / CW);
  const S = run.s = { cleared: new Uint8Array(GW * GH), n: 0, total: GW * GH, goal: 0.8, blows: 0 };
  const canvas = el('canvas', { class: 'gp-dust-canvas', width: String(W), height: String(H), 'aria-hidden': 'true' });
  const ctx = canvas.getContext('2d');
  const paper = el('div', { class: 'gp-letter', style: { '--c': GIFT.wrap.color } }, envelopeArt(GIFT.wrap.color, '✦'));
  const pct = el('span', { class: 'gp-pct', text: 'Dust: 100%' });
  const blow = el('button', { class: 'btn gp-blow gift-focus', type: 'button', 'data-gp': 'blow', text: 'Blow 💨', on: { click: () => puff() } });
  run.field.append(paper, canvas, pct);
  run.field.after(el('div', { class: 'gp-blowrow' }, blow));
  // dust: beige haze, speckles, a few bunnies
  ctx.fillStyle = '#d8cfc2'; ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 420; k++) { ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(120,105,90,.28)'; ctx.beginPath(); ctx.arc(Math.random() * W, Math.random() * H, 0.8 + Math.random() * 2.6, 0, 6.283); ctx.fill(); }
  for (let k = 0; k < 9; k++) {
    const x = 20 + Math.random() * (W - 40), y = 20 + Math.random() * (H - 40), r = 9 + Math.random() * 9;
    ctx.fillStyle = 'rgba(150,140,160,.8)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#2b2b3a'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.1, 1.6, 0, 6.283); ctx.arc(x + r * 0.35, y - r * 0.1, 1.6, 0, 6.283); ctx.fill();
  }
  const wipe = (x, y, r) => {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    for (let gy = Math.max(0, Math.floor((y - r) / CW)); gy <= Math.min(GH - 1, Math.floor((y + r) / CW)); gy++) {
      for (let gx = Math.max(0, Math.floor((x - r) / CW)); gx <= Math.min(GW - 1, Math.floor((x + r) / CW)); gx++) {
        const dx = gx * CW + CW / 2 - x, dy = gy * CW + CW / 2 - y;
        if (dx * dx + dy * dy <= r * r && !S.cleared[gy * GW + gx]) { S.cleared[gy * GW + gx] = 1; S.n++; }
      }
    }
    check();
  };
  const check = () => {
    const left = 1 - S.n / S.total;
    pct.textContent = 'Dust: ' + Math.max(0, Math.round(left * 100)) + '%';
    if (run.phase === 'play' && 1 - left >= S.goal) { run.detail = 'The letter is clean. It was never that dusty. It was dramatic.'; finish(run, true); }
  };
  function puff() {
    if (run.phase !== 'play') return;
    S.blows++;
    wipe(40 + Math.random() * (W - 80), 30 + Math.random() * (H - 60), 62 + Math.random() * 14);
    run.status.textContent = LUMEN.pick(DUST_PUFF);
    LUMEN.sfx('squeak');
  }
  let last = null, down = false;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / Math.max(r.width, 1), (e.clientY - r.top) * H / Math.max(r.height, 1)]; };
  const rub = (e) => {
    if (run.phase !== 'play') return;
    const [x, y] = pos(e);
    if (last) { const d = Math.hypot(x - last[0], y - last[1]), n = Math.max(1, Math.ceil(d / 8)); for (let k = 1; k <= n; k++) wipe(last[0] + (x - last[0]) * k / n, last[1] + (y - last[1]) * k / n, 22); }
    else wipe(x, y, 22);
    last = [x, y];
  };
  canvas.addEventListener('pointerdown', (e) => { down = true; last = null; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } rub(e); e.preventDefault(); });
  canvas.addEventListener('pointermove', (e) => { if (down) rub(e); });
  const up = () => { down = false; last = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  run.step = () => {};
  run.draw = () => drawTimer(run);
  run.reveal = (won) => { if (won) canvas.classList.add('clean'); else run.detail = 'Dust left: ' + Math.round((1 - S.n / S.total) * 100) + '%.'; blow.disabled = true; };
  run.info = () => { const f = canvas.getBoundingClientRect(); return { cleared: S.n / S.total, blows: S.blows, rect: { x: f.left, y: f.top, w: f.width, h: f.height } }; };
}

// ───────────── QA ─────────────
LUMEN.qa.gift = {
  kinds: () => KINDS.slice(),
  cardText: cardLine,
  force: (k) => { FORCE = k; },
  speed: (v) => { SPEED = v; },
  on: (v) => { LUMEN.store.set(KEY, !!v); },
  clear: () => { LUMEN.store.del(KEY); FORCE = null; SPEED = 1; },
  win: () => (RUN ? finish(RUN, true) : false),
  lose: () => (RUN ? finish(RUN, false) : false),
  state: () => (RUN ? { kind: RUN.kind, phase: RUN.phase, left: RUN.left, won: RUN.won, line: RUN.line, detail: RUN.detail, secs: RUN.secs, info: RUN.info ? RUN.info() : null } : null),
};

// ───────────── CSS ─────────────
LUMEN.style(`
.lumen-gift-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; padding: 12px 14px; border-radius: 16px; background: #f6f4ff; }
.lumen-gift-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; text-align: left; }
.lumen-gift-txt strong { font-size: 14px; font-weight: 900; color: var(--ink); }
.lumen-gift-txt em { font-style: normal; font-size: 12.5px; color: var(--muted); }
#gift[data-stage="play"] .gift-preview-note { display: none; }
.gp-actions .btn, .gp-blow, .lumen-gift-toggle, #gift[data-stage="play"] .gift-skip { min-height: 44px; min-width: 44px; }
.gift-play { width: min(460px, 100%); gap: 12px; }
.gp-timer { width: 100%; display: flex; align-items: center; gap: 10px; }
.gp-timer span { flex: 1; height: 10px; border-radius: 99px; background: rgba(255,255,255,.7); overflow: hidden; box-shadow: inset 0 0 0 1px rgba(120,100,180,.18); }
.gp-timer i { display: block; height: 100%; width: 100%; border-radius: 99px; background: var(--grad, linear-gradient(90deg, #55A8FF, #9F86FF)); }
.gp-timer b { font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums; min-width: 38px; text-align: right; color: var(--ink); }
.gp-low .gp-timer i { background: #FF6F6F; }
.gp-low .gp-timer b { color: #E04545; }
.gp-field { position: relative; width: 100%; height: 250px; border-radius: 20px; overflow: hidden; background: var(--wrap-bg, #eef); box-shadow: inset 0 0 0 2px rgba(255,255,255,.7), 0 8px 22px rgba(70,50,150,.18); touch-action: none; user-select: none; -webkit-user-select: none; }
.gp-field.hit { animation: gpHit .25s ease; }
@keyframes gpHit { 50% { filter: brightness(1.12); } }
.gp-splash { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border: 0; background: rgba(40,30,90,.5); color: #fff; font: inherit; transition: opacity .3s, transform .3s; }
.gp-splash.off { opacity: 0; transform: scale(1.15); pointer-events: none; }
.gp-splash b { font-size: 54px; line-height: 1; animation: gpBob .9s ease-in-out infinite alternate; }
.gp-splash span { font-family: var(--font-display); font-size: 30px; font-weight: 900; letter-spacing: -.01em; }
.gp-splash em { font-style: normal; font-size: 21px; font-weight: 800; font-variant-numeric: tabular-nums; }
@keyframes gpBob { to { transform: translateY(-6px) rotate(6deg); } }
.gp-status { min-height: 2.6em; font-size: 13px; color: var(--muted); display: flex; align-items: center; justify-content: center; }
.gp-status[hidden] { display: none; }
.gp-basket { position: absolute; left: 50%; bottom: 4%; width: 22%; transform: translateX(-50%); text-align: center; font-size: 56px; line-height: 1; filter: drop-shadow(0 6px 6px rgba(70,50,150,.3)); pointer-events: none; }
.gp-card { position: absolute; width: 46px; height: 46px; border-radius: 12px; overflow: hidden; background: #fff; display: grid; place-items: center; font-size: 24px; box-shadow: 0 4px 10px rgba(70,50,150,.28), 0 0 0 3px #fff; pointer-events: none; will-change: transform; }
.gp-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
.gp-card.bad { background: #cfc6d6; border-radius: 50%; box-shadow: 0 4px 10px rgba(70,50,150,.28); }
.gp-bunny { position: relative; display: block; width: 100%; height: 100%; }
.gp-bunny i { position: absolute; top: 40%; width: 6px; height: 6px; border-radius: 50%; background: #2b2b3a; }
.gp-bunny i:first-child { left: 28%; } .gp-bunny i:last-child { right: 28%; }
.gp-pips { position: absolute; left: 8px; top: 8px; display: flex; gap: 5px; pointer-events: none; }
.gp-pips i { width: 26px; height: 26px; border-radius: 8px; background: rgba(255,255,255,.55); box-shadow: inset 0 0 0 2px rgba(255,255,255,.9); overflow: hidden; display: grid; place-items: center; font-size: 14px; font-style: normal; }
.gp-pips i.on { background: #fff; box-shadow: 0 0 0 2px #FFC83D; }
.gp-pips img { width: 100%; height: 100%; object-fit: cover; }
.gp-box { position: absolute; width: 86px; height: 86px; transform: translate(-50%, -50%); border: 0; background: transparent; padding: 0; cursor: pointer; display: grid; place-items: center }
.gp-box:disabled { cursor: default; }
.gp-box:focus-visible { outline: 3px solid #9F86FF; outline-offset: 4px; border-radius: 16px; }
.gp-box .wrap-cube { --s: 56px; animation: none; }
.gp-box .gp-gem { position: absolute; left: 50%; top: -4px; transform: translateX(-50%) scale(0); font-size: 34px; transition: transform .25s var(--spring, ease); pointer-events: none; z-index: 2; }
.gp-box.gem .gp-gem { transform: translateX(-50%) scale(1); }
.gp-box.up .wrap-cube { transform: translateY(14px) rotateX(-22deg) rotateY(-34deg); }
.gp-box.empty { animation: gpShake .4s; }
.gp-box.gp-dim { opacity: .55; }
@keyframes gpShake { 25% { translate: -6px 0; } 75% { translate: 6px 0; } }
.gp-letter { position: absolute; inset: 0; display: grid; place-items: center; background: var(--wrap-bg, #eef); }
.gp-dust-canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; transition: opacity .6s; }
.gp-dust-canvas.clean { opacity: 0; pointer-events: none; }
.gp-pct { position: absolute; right: 8px; top: 8px; padding: 3px 10px; border-radius: 99px; background: rgba(255,255,255,.85); font-size: 12px; font-weight: 800; color: var(--ink); pointer-events: none; }
.gp-blowrow { display: flex; justify-content: center; }
.gp-result { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.gp-result[hidden] { display: none; }
.gp-line { font-family: var(--font-display); font-size: clamp(18px, 4.6vw, 22px); font-weight: 900; line-height: 1.2; text-wrap: balance; }
.gp-detail { font-size: 13px; color: var(--muted); }
.gp-actions { justify-content: center; }
.gp-won .gp-line { color: #1f9d6b; }
.gp-conf { position: absolute; left: 50%; top: 45%; width: 9px; height: 9px; border-radius: 2px; background: var(--c); animation: gpConf 1.2s ease-out forwards; pointer-events: none; z-index: 5; }
@keyframes gpConf { to { transform: translate(var(--dx), var(--dy)) rotate(540deg); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .gp-splash b, .gp-field.hit, .gp-box.empty { animation: none; } }
@media (max-width: 430px) { .gift-play { padding: 22px 16px; } .gp-field { height: 232px; } }
`);
