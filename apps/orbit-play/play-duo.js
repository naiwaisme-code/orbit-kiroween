// ORBIT Play · One reader, one finder, and the actual ornaments on the shelf.
const ID = 'duo', NAME = 'Two People, One Phone', LINE = 'One reads. One finds. Nobody says the title.';
const FIXED = {
  'product-design': 'A figure from the toolkit. It turns "it is complicated" into one button.',
  'three-d': 'Modeling and lighting. It makes flat things round, then argues about shadows.',
  'prop-key': 'It opens no door anyone has found. It came out of a second-hand coat.',
  'prop-mug': 'Chipped on a camping trip. Holds coffee and grudges.',
  'prop-mitten': 'Winter. It is missing someone.',
  'prop-boat': 'Folded, not built. Undefeated in puddles since 2019.',
  'prop-seedling': 'Small, green, lives on a windowsill. Slow drama.',
};
const FORMS = { frame: 'a photo', box: 'a box', trophy: 'a trophy', medal: 'a medal', badge: 'a badge', certificate: 'a certificate', book: 'a book', screen: 'a screen', cap: 'a cap', cake: 'a cake', figure: 'a figure', gacha: 'a capsule machine', giftbox: 'a gift box', clapper: 'a clapperboard' };
const WRONG = ['Not me.', 'Wrong cubby. Lovely aim, though.', 'I am flattered. I am not it.'];
const FOUND = 'You found me. I was not hiding. Much.', MISSED = 'I was right here. The whole time.';
const DEFAULTS = ['Player 1', 'Player 2'], STORE = 'duo.names';
const STICKERS = {
  team: ['duo-team', 'Team Effort', '🤝', '#ffb75c'],
  quick: ['duo-telepathy', 'Telepathy', '🔮', '#a28bf4'],
  full: ['duo-taboo', 'Taboo Master', '🤐', '#59baac'],
};
const tokens = (v) => String(v || '').match(/[\p{L}\p{N}]+/gu) || [];
const taboo = (title) => {
  const seen = new Set();
  return tokens(title).filter((w) => {
    const k = w.toLocaleLowerCase();
    if (w.length < 4 || seen.has(k)) return false;
    seen.add(k); return true;
  });
};
function makeClue(it) {
  const d = it.data, forbidden = taboo(d.title);
  const banned = new Set(forbidden.map((w) => w.toLocaleLowerCase()));
  const safe = (s) => !tokens(s).some((w) => banned.has(w.toLocaleLowerCase()));
  if (FIXED[d.id] && safe(FIXED[d.id])) return { text: FIXED[d.id], taboo: forbidden };
  const titleWords = new Set(tokens(d.title).map((w) => w.toLocaleLowerCase()));
  const tags = (d.tags || []).filter((t) => t && !tokens(t).some((w) => titleWords.has(w.toLocaleLowerCase()))).slice(0, 2);
  const year = String(d.date || '').match(/\b(?:19|20)\d{2}\b/)?.[0], form = FORMS[it.form];
  const candidates = [];
  const offer = (parts) => {
    const filled = parts.filter(([field]) => field);
    if (!filled.length) return;
    const text = filled.map(([, line]) => line).join(' ');
    if (safe(text)) candidates.push({ text, complete: filled.length === parts.length, fields: filled.length });
  };
  if (year || tags.length || d.mood) {
    offer([[year, 'It is from ' + year + '.'], [form, 'It is ' + form + '.'], [tags[0], 'Think: ' + tags[0] + '.']]);
    offer([[year && form, form && form[0].toUpperCase() + form.slice(1) + ' from ' + year + '.'], [d.mood, 'Mood: ' + d.mood + '.']]);
    if (tags.length === 2) offer([[true, 'Tags: ' + tags[0] + ', ' + tags[1] + '. It is not the mug.']]);
    offer([[year, 'It happened in ' + year + '.'], [tags[0], 'It involves ' + tags[0] + '.']]);
  }
  const full = candidates.filter((c) => c.complete);
  const best = full.length ? full : candidates.filter((c) => c.fields === Math.max(...candidates.map((v) => v.fields)));
  if (best.length) return { text: best[(hashStr(d.id) >>> 0) % best.length].text, taboo: forbidden };
  const last = 'That is all we know. Good luck.';
  const location = form && safe(form) ? 'It is ' + form + '.' : 'It is on this shelf.';
  const fallback = [location, ...last.match(/[^.]+\./g).map((s) => s.trim())].filter(safe).join(' ');
  return { text: fallback || '…', taboo: forbidden };
}

const Q = LUMEN.qa.duo = { speed: 1 };
let G = null;
const num = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const button = (text, key, fn) => el('button', { class: 'btn btn-main duo-button', type: 'button', 'data-duo': key, text, on: { click: fn } });
const current = () => G && LUMEN.itemById(G.order[G.round]);
const reader = () => G.round % 2, finder = () => 1 - reader();
function privateCard(kind, ...children) {
  G.phase = kind; G.pointer = null; G.speech = null;
  LUMEN.hush();
  G.view.className = 'duo-private';
  G.view.dataset.phase = kind;
  G.view.replaceChildren(el('div', { class: 'duo-sheet' }, ...children));
  const focus = G.view.querySelector('button');
  if (focus) focus.focus({ preventScroll: true });
}
const kicker = (s) => el('p', { class: 'duo-kicker', text: s });
const roundLabel = () => 'Round ' + (G.round + 1) + ' / 6';
function setup() {
  const saved = LUMEN.store.get(STORE, []);
  const inputs = DEFAULTS.map((fallback, i) => el('input', { 'data-duo': 'name-' + i, type: 'text', maxlength: '24', value: Array.isArray(saved) && saved[i] || fallback, 'aria-label': fallback, autocomplete: 'off' }));
  privateCard('setup', kicker(NAME), el('h2', { text: LINE }), el('div', { class: 'duo-names' }, inputs.map((input, i) => el('label', {}, el('span', { text: DEFAULTS[i] }), input))),
    button('Start', 'start', () => {
      const ids = LUMEN.itemCells().map((c) => c.it.data.id);
      if (!ids.length) { G.api.quit(); return; }
      G.names = inputs.map((n, i) => n.value.trim().slice(0, 24) || DEFAULTS[i]);
      LUMEN.store.set(STORE, G.names);
      while (G.order.length < 6) G.order.push(...LUMEN.shuffle(ids.slice(), Math.random));
      G.order.length = 6; showPass();
    }));
}
function showPass() {
  G.left = 20; G.elapsed = 0; G.wait = 0; G.last = null;
  G.flash.hidden = true; G.hudKey = '';
  privateCard('pass', kicker(roundLabel()), el('h2', { text: 'Give the phone to ' + G.names[reader()] + '. ' + G.names[finder()] + ', look away.' }),
    button('I am the reader', 'read', showClue));
  hud();
}
function showClue() {
  if (G.phase !== 'pass') return;
  const clue = makeClue(current());
  privateCard('clue', kicker(roundLabel() + ' · ' + G.names[reader()]), el('h2', { class: 'duo-clue', text: clue.text }),
    el('div', { class: 'duo-taboo' }, el('strong', { text: 'Do not say:' }), el('div', {}, clue.taboo.map((w) => el('span', { text: w })))),
    button('Hide the clue', 'hide', () => {
      G.count = 3;
      privateCard('countdown', kicker(G.names[finder()]), el('strong', { class: 'duo-count', text: '3' }));
    }));
}

function fit(reset) {
  const shelf = LUMEN.S();
  if (!shelf || !G) return;
  const w = R.cssW, h = R.cssH, hudBottom = LUMEN.arcade.run.hud.getBoundingClientRect().bottom;
  const top = Math.min(h * .34, Math.max(54, hudBottom + 12)), bottom = 16, pad = 12;
  const pw = Math.max(1, w - 2 * pad), ph = Math.max(1, h - top - bottom);
  const width = shelf.right - shelf.left, height = shelf.top - shelf.bottom;
  let scale = Math.min(pw / width, ph / height);
  if (w < 700) scale = Math.max(scale, 60 / Math.min(SH.W, SH.H));
  const rangeX = Math.max(0, (width - pw / scale) / 2), rangeY = Math.max(0, (height - ph / scale) / 2);
  const midX = (shelf.left + shelf.right) / 2, midY = (shelf.bottom + shelf.top) / 2;
  const old = G.board;
  G.board = { w, h, top, bottom, scale, midX, midY, rangeX, rangeY, x: 0, y: 0 };
  G.board.x = reset || !old ? midX : num(old.x, midX - rangeX, midX + rangeX);
  G.board.y = reset || !old ? midY : num(old.y, midY - rangeY, midY + rangeY);
  camera();
}
function camera() {
  const b = G.board;
  const focal = b.h / (2 * Math.tan(CAM.fov / 2));
  LUMEN.cam.set(b.x + CAM.g.shiftX * b.w / (2 * b.scale), b.y + (b.top - b.bottom + CAM.g.shiftY * b.h) / (2 * b.scale), focal / b.scale + SH.D);
  LUMEN.cam.snap();
}
function pan(dx, dy) {
  const b = G.board;
  b.x = num(b.x - dx / b.scale, b.midX - b.rangeX, b.midX + b.rangeX);
  b.y = num(b.y + dy / b.scale, b.midY - b.rangeY, b.midY + b.rangeY);
  camera();
}
function rect(it) {
  if (!it || !it.cell) return null;
  const r = LUMEN.cellRect(it.cell);
  return r && { id: it.data.id, x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h };
}
function pointAt(x, y) {
  let winner = null, distance = Infinity;
  for (const c of LUMEN.itemCells()) {
    const r = rect(c.it); if (!r) continue;
    const dx = Math.abs(x - r.x), dy = Math.abs(y - r.y);
    if (dx <= Math.max(44, r.w) / 2 && dy <= Math.max(44, r.h) / 2 && dx * dx + dy * dy < distance) { distance = dx * dx + dy * dy; winner = c.it; }
  }
  return winner;
}
function beginFind() {
  G.phase = 'find'; G.view.className = 'duo-clear'; G.view.dataset.phase = 'find'; G.view.replaceChildren();
  hud(); fit(true);
}
function hud() {
  const sec = Math.ceil(Math.max(0, G.left)), key = G.round + '/' + sec + '/' + G.phase;
  if (G.hudKey === key) return;
  G.hudKey = key;
  G.api.hud(G.phase === 'find' || G.phase === 'found' || G.phase === 'timeout' ? { finder: G.names[finder()], round: (G.round + 1) + '/6', time: sec + ' s' } : {});
}
function award(key) {
  const [id, name, emoji, color] = STICKERS[key];
  if (G.earned.includes(id)) return;
  G.earned.push(id);
  if (!LUMEN.stickers.has(id)) LUMEN.stickers.award(id, { name, emoji, color, from: NAME });
}
function markCell() {
  const r = rect(current());
  if (!r) return;
  Object.assign(G.flash.style, { left: (r.x - r.w / 2) + 'px', top: (r.y - r.h / 2) + 'px', width: r.w + 'px', height: r.h + 'px' });
}
function speak(it, message, options) {
  const id = it.data.id;
  const bubble = G.api.say(() => { const c = LUMEN.itemById(id)?.cell; return c && LUMEN.cellMid(c); }, message, { who: it.data.title, ...options });
  G.speech = { bubble, id };
  placeSpeech();
}
function placeSpeech() {
  const speech = G.speech;
  if (!speech) return;
  const node = speech.bubble.node, it = LUMEN.itemById(speech.id);
  if (!node.isConnected || !it?.cell) { G.speech = null; return; }
  const center = LUMEN.toScreen(LUMEN.cellMid(it.cell)), opening = rect(it);
  if (!center.ok || !opening) return;
  const h = node.offsetHeight, above = num(center.y - h - 12, 6, R.cssH - h - 6);
  const head = LUMEN.arcade.run.hud.getBoundingClientRect().bottom + 7;
  const below = above < head;
  const y = below ? Math.min(R.cssH - h - 6, Math.max(head, opening.y + opening.h / 2 + 9)) : above;
  node.classList.toggle('duo-below', below);
  node.style.translate = '0 ' + (y - above) + 'px';
}
function resolve(found) {
  const it = current(), b = G.board;
  G.pointer = null; G.phase = found ? 'found' : 'timeout'; G.wait = 0;
  if (found) {
    const points = 100 + 10 * Math.ceil(Math.max(0, G.left));
    G.scores[finder()] += points; G.finds++;
    G.fastest = G.fastest === null ? G.elapsed : Math.min(G.fastest, G.elapsed);
    if (G.elapsed < 3) G.telepathy = true;
    LUMEN.sfx('win');
  } else {
    b.x = num(it.cell.cx, b.midX - b.rangeX, b.midX + b.rangeX);
    b.y = num(it.cell.yf + SH.H / 2, b.midY - b.rangeY, b.midY + b.rangeY); camera();
  }
  G.view.dataset.phase = G.phase; G.flash.hidden = false;
  G.flash.className = 'duo-flash ' + (found ? 'duo-found' : 'duo-timeout');
  G.flash.replaceChildren();
  if (found && !LUMEN.reduced()) {
    for (let i = 0; i < 14; i++) {
      const angle = 2 * Math.PI * i / 14;
      G.flash.append(el('i', { style: { '--x': Math.cos(angle) * (30 + i % 3 * 14) + 'px', '--y': Math.sin(angle) * 42 - 14 + 'px', '--c': ['#f5995a', '#55c3ac', '#ab8cff'][i % 3] } }));
    }
  }
  markCell(); LUMEN.hush();
  G.last = found ? FOUND : MISSED;
  speak(it, G.last, { ms: 3400, tone: found ? 'good' : '' });
  hud();
}
function pick(it) {
  if (!it || G.phase !== 'find') return;
  if (it.data.id === current().data.id) { resolve(true); return; }
  G.wrongs++; G.left = Math.max(0, G.left - 3); G.last = LUMEN.pick(WRONG);
  LUMEN.hush(); speak(it, G.last, { ms: 1500 });
  LUMEN.sfx('bonk');
  if (G.left <= 0) resolve(false); else hud();
}
function endGame() {
  G.phase = 'end'; award('team'); if (G.telepathy) award('quick'); if (G.finds === 6) award('full');
  const [a, b] = G.scores, win = a > b ? 0 : 1;
  const title = a === b ? 'A tie. The shelf refuses to pick a favourite.' : G.names[win] + ' wins. ' + G.names[1 - win] + ' blames the clues.';
  G.api.end({ score: Math.max(a, b), unit: 'pts', title, post: title,
    stats: [[G.names[0], a], [G.names[1], b], ['fastest find', G.fastest === null ? '—' : G.fastest.toFixed(1) + ' s']], stickers: G.earned, delay: 180 });
}
LUMEN.on('pointer', (type, x, y, e) => {
  if (G.phase !== 'find') return;
  if (type === 'down') { if (!G.pointer) G.pointer = { id: e.pointerId, sx: x, sy: y, x, y, moved: false }; return; }
  const p = G.pointer; if (!p || p.id !== e.pointerId) return;
  if (type === 'cancel') { G.pointer = null; return; }
  if (Math.hypot(x - p.sx, y - p.sy) >= 7) p.moved = true;
  if (p.moved && (type === 'move' || type === 'up')) pan(x - p.x, y - p.y);
  p.x = x; p.y = y;
  if (type === 'up') { G.pointer = null; if (!p.moved) pick(pointAt(x, y)); }
}, ID);
LUMEN.on('key', (type, key, e) => {
  if (type !== 'down' || e.repeat) return;
  if ((key === ' ' || key === 'Enter') && G.view.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON') { document.activeElement.click(); return; }
  if (G.phase === 'find' && key.startsWith('Arrow')) pan(key === 'ArrowLeft' ? 70 : key === 'ArrowRight' ? -70 : 0, key === 'ArrowUp' ? 70 : key === 'ArrowDown' ? -70 : 0);
}, ID);
LUMEN.on('built', () => { if (G && G.board) fit(false); }, ID);
LUMEN.on('frame', (dt) => {
  if (!G || G.api.paused()) return;
  const h = dt * Q.speed;
  if (G.speech) placeSpeech();
  if (G.phase === 'countdown') {
    G.count -= h;
    if (G.count <= 0) beginFind();
    else G.view.querySelector('.duo-count').textContent = Math.ceil(G.count);
  } else if (G.phase === 'find') {
    if (G.board.w !== R.cssW || G.board.h !== R.cssH) fit(false);
    G.elapsed += h; G.left = Math.max(0, G.left - h);
    if (!G.left) resolve(false); else hud();
  } else if (G.phase === 'found' || G.phase === 'timeout') {
    markCell(); G.wait += h;
    if (G.wait >= 2.5) { if (G.round === 5) endGame(); else { G.round++; showPass(); } }
  }
}, ID);
LUMEN.arcade.register({
  id: ID, name: NAME, line: LINE, icon: '👥', color: '#79beba', unit: 'pts', better: 'high',
  start(api) {
    G = { api, view: el('div'), flash: el('div', { class: 'duo-flash', hidden: true }), round: 0, order: [], names: DEFAULTS.slice(), scores: [0, 0], finds: 0, wrongs: 0, fastest: null, earned: [], telepathy: false, left: 20 };
    LUMEN.companions(false); LUMEN.layer().append(G.flash, G.view); setup();
  },
  stop() { if (G) { G.view.remove(); G.flash.remove(); G = null; } },
});
Q.clue = (id) => { const it = LUMEN.itemById(id); return it ? makeClue(it).text : null; };
Q.target = () => rect(current());
Q.skipPass = () => { if (G && G.phase === 'pass') showClue(); };
Q.state = () => G ? { phase: G.phase, round: G.round + 1, reader: G.names[reader()], finder: G.names[finder()], scores: G.scores.slice(), finds: G.finds, wrongs: G.wrongs, left: G.left, elapsed: G.elapsed, fastest: G.fastest, last: G.last, pan: G.board && [G.board.x, G.board.y], pointer: !!G.pointer, moved: !!G.pointer?.moved } : { phase: 'off' };
LUMEN.style(`
.duo-private { position:absolute; inset:0; z-index:2; display:grid; place-items:center; overflow:auto; padding:76px 20px 24px; background:#f1ede5; color:#242c30; }
.duo-private::before { content:''; position:absolute; inset:0; pointer-events:none; background:repeating-linear-gradient(0deg,transparent 0 26px,rgba(80,100,110,.055) 27px,transparent 28px); }
.lumen-game-duo .lumen-hud { z-index:3; }
.duo-sheet { position:relative; width:min(100%,520px); padding:clamp(24px,5vw,44px); border:1px solid #c9c5bb; border-top:7px solid #337d78; border-radius:15px; box-shadow:4px 7px 0 #d9d4c7; display:grid; gap:22px; background:#fffdf7; }
.duo-kicker { color:#336b68; font-size:12px; line-height:1.5; font-weight:800; letter-spacing:.12em; text-transform:uppercase; overflow-wrap:anywhere; }
.duo-sheet h2 { margin:0; font:800 clamp(27px,5vw,41px)/1.12 var(--font-display); letter-spacing:-.035em; text-wrap:balance; overflow-wrap:anywhere; }
.duo-names { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.duo-names label { display:grid; gap:4px; font-size:12px; font-weight:800; color:#41615f; }
.duo-names input { min-width:0; width:100%; height:46px; padding:0 10px; border-radius:9px; border:1px solid #b8c7bf; font:inherit; font-size:16px; color:#242c30; background:#fff; }
.duo-button { min-height:48px; padding:9px 22px; justify-self:start; background:#276663; color:white; border:1px solid #205450; }
.duo-taboo { padding:13px 15px; border:1px solid #d8b396; border-radius:10px; background:#fff1e5; }
.duo-taboo strong { font-size:13px; color:#7d432c; } .duo-taboo div { display:flex; flex-wrap:wrap; gap:7px; margin-top:6px; }
.duo-taboo span { padding:3px 9px; border-radius:5px; background:#fffaf5; color:#6a3d2a; font-weight:750; }
.duo-count { font:900 clamp(90px,20vw,150px)/1 var(--font-display); color:#276663; }
.duo-clear { display:none; } .duo-flash { position:absolute; border:3px solid #ffd375; border-radius:9px; background:rgba(255,205,84,.16); box-shadow:0 0 15px #ffd676,inset 0 0 10px #ffd788; pointer-events:none!important; }
.duo-flash[hidden] { display:none; } .duo-found { border-color:#86ead0; background:rgba(104,246,196,.12); box-shadow:0 0 12px #76e3cd; }
.duo-flash i { position:absolute; left:50%; top:50%; background:var(--c); width:7px; height:9px; border-radius:2px; animation:duo-confetti .95s ease-out both; }
.lumen-game-duo .lumen-say { z-index:1; pointer-events:none; }
.lumen-game-duo .lumen-say.duo-below::after { top:-6px; bottom:auto; }
@keyframes duo-confetti { to { transform:translate(var(--x),var(--y)) rotate(130deg); opacity:0; } }
@media(max-width:699px) { .duo-private { padding-inline:18px; } .duo-sheet { gap:18px; } .lumen-game-duo .lumen-hud-btns .pill { min-width:44px; min-height:44px; } }
`);
