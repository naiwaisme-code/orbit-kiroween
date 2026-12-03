// One stored record links the bowl, the unopened letter, the keepsakes and the fading tracks.
const L = LUMEN, E = L.el, HOUR = 3600000, STORE = 'visitors.night';
const SIGN = 'VISITORS WELCOME (AT NIGHT)';
const OFFERINGS = {
  sugar: ['Sugar cube', '🧊', ['snail', 'mouse', 'ghost']], button: ['Button', '🔘', ['mouse', 'pigeon']],
  sock: ['Sock', '🧦', ['hedgehog', 'raccoon']], crumb: ['Crumb', '🍪', ['pigeon', 'mouse', 'dust-bunny']],
  star: ['Paper star', '⭐', ['moth', 'ghost']], marble: ['Shiny marble', '🔵', ['hedgehog', 'raccoon']],
  hat: ['Tiny hat', '🎩', ['moth', 'raccoon']], coin: ['Coin', '🪙', ['pigeon', 'hedgehog', 'dust-bunny']],
};
const VISITORS = {
  mouse: ['a felt mouse', '🐭'], hedgehog: ['a hedgehog', '🦔'], moth: ['a moth dressed as a butterfly', '🦋'],
  snail: ['a snail', '🐌'], pigeon: ['a pigeon', '🐦'], raccoon: ['a raccoon', '🦝'],
  ghost: ['a very small ghost', '👻'], 'dust-bunny': ['a dust bunny (reformed)', '🐰'],
};
const LETTERS = {
  mouse: { sugar: 'Took the sugar cube. Left nothing. This is a note, so technically I left this. — M.', button: 'Thank you for the button. I have made it a table. — M.', crumb: 'One crumb. I counted it twice. Still one. Thank you. — M.', general: 'Your shelf is very tall. I did not go up. I am not brave at night. — M.' },
  hedgehog: { sock: 'Slept in the sock. It is mine now. That is how socks work. — H.', marble: 'I rolled the marble all night. I am not tired. I am a hedgehog. — H.', coin: 'I do not know what this is for. I have hidden it from myself. — H.', general: 'Walked across your stage. Sorry about the tiny holes. — H.' },
  moth: { star: 'I thought the star was the moon. We had a nice evening. — a moth', hat: 'Wore the hat. Felt important. Flew into the window. — a moth', general: 'I was here for the lamp. Your lamp is very good. I am not a butterfly. — a moth' },
  snail: { sugar: 'Arrived for the sugar cube. It took me the whole six hours. Worth it. — S.', general: 'Please excuse the shiny trail. That is just how I say hello. — S.', general2: 'I left on Tuesday. I am still in your cubby. Do not wait up. — S.' },
  pigeon: { crumb: 'CRUMB. — P.', coin: 'Took the coin. I will not be telling you what for. — P.', button: 'Is this food. It is not food. I have taken it anyway. — P.', general: 'I looked at all your memories. I understood none of them. Lovely. — P.' },
  raccoon: { sock: 'Took the sock. You have another one. Probably. — R.', hat: 'The hat fits. I am keeping the hat. Do not look for the hat. — R.', marble: 'Washed the marble. It is very clean now. Also, it is mine now. — R.', general: 'Went through everything. Found nothing to eat. Five stars. — R.' },
  ghost: { star: 'I held the star all night. It did not go through me. Best night in years. — boo', sugar: 'I cannot eat. I looked at the sugar cube for a long time. Thank you. — boo', general: 'boo. (quietly. you were asleep.) — a very small ghost' },
  'dust-bunny': { crumb: 'One crumb. My cousins would have eaten your whole year. I am different. — a dust bunny (reformed)', coin: 'I am saving up for a vacuum. To understand my enemy. — a dust bunny (reformed)', general: 'I no longer eat memories. I came for the snacks. Growth. — a dust bunny (reformed)' },
  rare: { one: 'We came, we saw, we did not move anything. The key did. — everyone', two: 'Someone left the arcade on. We played one round. You are still the high score. — the visitors' },
};
const fresh = () => ({ bowl: null, note: null, prints: null, notes: [], seen: [] });
const read = () => Object.assign(fresh(), L.store.get(STORE, null) || {});
let book = read(), arrival = performance.now(), door = null, drawn = false, choosing = false, plate = null;
function save(s) { book = s; L.store.set(STORE, book); }
function noteText(id) { const [v, slot] = id.split('/'); return LETTERS[v][slot]; }
function visitorList(s) { return [...new Set(s.notes.map(n => n.visitor))]; }
function rotating(ids, s, r) {
  const unseen = ids.filter(id => !s.seen.includes(id));
  if (unseen.length) return L.pick(unseen, r);
  const previous = s.notes.find(n => ids.includes(n.noteId));
  return ids.length > 1 && previous ? ids[(ids.indexOf(previous.noteId) + 1) % ids.length] : ids[0];
}
function pickNote(s, visitor, offering, r) {
  const own = visitor + '/' + offering, general = [visitor + '/general'];
  if (visitor === 'snail') general.push('snail/general2');
  if (!s.notes.length) return own;
  const roll = r();
  let chosen = roll < .1 ? rotating(['rare/one', 'rare/two'], s, r) : roll < .4 ? rotating(general, s, r) : own;
  if (s.seen.includes(chosen)) {
    const unread = [own, ...general].filter(id => !s.seen.includes(id));
    if (unread.length) chosen = L.pick(unread, r);
  }
  return chosen;
}
function settle() {
  const s = read(), bowl = s.bowl; book = s;
  if (!bowl || !OFFERINGS[bowl.offering] || Date.now() - bowl.leftAt < 6 * HOUR) return;
  const r = L.rng(L.hash(String(bowl.leftAt))), pool = OFFERINGS[bowl.offering][2];
  const selected = L.pick(pool, r), visitor = pool.includes(bowl.force) ? bowl.force : selected;
  s.note = { visitor, offering: bowl.offering, leftAt: bowl.leftAt, noteId: pickNote(s, visitor, bowl.offering, r) };
  s.bowl = null; s.prints = { visitor, readAt: 0 }; arrival = performance.now(); save(s);
}
function place(offering, force) {
  const s = read();
  if (s.bowl || s.note || !OFFERINGS[offering]) return false;
  s.bowl = { offering, leftAt: Date.now() }; if (force) s.bowl.force = force;
  save(s); return true;
}
function openingNote(entry) {
  const [name, emoji] = VISITORS[entry.visitor];
  const letter = E('article', { class: 'night-letter' }, E('span', { class: 'night-seal', 'aria-label': name, text: emoji }), E('p', { text: noteText(entry.noteId) }));
  const panel = L.panel({ title: 'Night visitors', body: letter });
  panel.node.classList.add('night-paper');
}
function doorTap() {
  const s = read(); book = s;
  if (s.note) {
    const entry = s.note, first = !s.notes.some(n => n.visitor === entry.visitor);
    s.notes.unshift(entry); if (!s.seen.includes(entry.noteId)) s.seen.push(entry.noteId);
    s.note = null; s.prints = { visitor: entry.visitor, readAt: Date.now() }; save(s); openingNote(entry);
    const [name, emoji] = VISITORS[entry.visitor], id = 'night-visitor-' + entry.visitor;
    if (first && !L.stickers.has(id)) L.stickers.award(id, { name: 'Visited by ' + name, emoji, color: '#bdccae', from: 'Night visitors' });
    return;
  }
  if (s.bowl) { L.say([door.cx, door.yf + SH.H * .65, .7], 'Nobody yet. Visitors come when you are not looking. For about six hours.', { ms: 4300 }); return; }
  if (choosing) return;
  choosing = true;
  const options = Object.entries(OFFERINGS).map(([id, [title, icon]]) => ({ id, title, text: '', icon }));
  const choice = L.choose({ eyebrow: 'The Night Door', title: 'Leave something in the bowl', options });
  const grids = document.querySelectorAll('.lumen-choices'), grid = grids[grids.length - 1];
  let picked = false;
  grid.classList.add('night-offerings');
  grid.addEventListener('click', e => { if (e.target.closest('.lumen-choice')) picked = true; }, true);
  choice.then(o => {
    choosing = false;
    if (!picked || SCENE.name !== 'shelf' || !place(o.id)) return;
    L.sfx('tick'); L.say([door.cx, door.yf + SH.H * .65, .7], 'Now close the page. Visitors are shy.', { ms: 4000 });
  });
}
function keptNotes() {
  book = read();
  const list = E('div', { class: 'night-archive' });
  for (const note of book.notes) {
    const [name, emoji] = VISITORS[note.visitor];
    list.append(E('div', { class: 'night-kept' }, E('span', { 'aria-label': name, text: emoji }), E('p', { text: noteText(note.noteId) })));
  }
  if (!book.notes.length) list.append(E('p', { class: 'note', text: 'Leave something in the bowl' }));
  L.panel({ title: 'Night visitors · ' + visitorList(book).length + '/8', body: list });
}
L.on('arcadeOpen', panel => {
  book = read(); const met = visitorList(book);
  const row = E('button', { class: 'btn night-log', type: 'button', on: { click: () => { panel.close(); keptNotes(); } } },
    E('strong', { text: 'Night visitors · ' + met.length + '/8' }), E('span', { text: met.map(v => VISITORS[v][1]).join(' ') }));
  panel.node.append(row);
});
const { box, cyl, sph, tor, star, C, FELT, MATTE, NONE } = L.g;
const felt = color => C(color, .4);
function doorPlate() {
  if (plate && plate.gl === R.gl && plate.tex) return plate.tex;
  const canvas = E('canvas', { width: 512, height: 180 }), g = canvas.getContext('2d');
  g.fillStyle = '#ffe6ba'; g.fillRect(0, 0, 512, 180); g.strokeStyle = '#92724b'; g.lineWidth = 6; g.strokeRect(9, 9, 494, 162);
  g.fillStyle = '#443828'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 56px ' + (PRINT.fontD || 'sans-serif'); g.fillText('VISITORS WELCOME', 256, 68, 473);
  g.font = 'bold 43px ' + (PRINT.fontU || 'sans-serif'); g.fillText('(AT NIGHT)', 256, 126, 445);
  plate = { gl: R.gl, tex: texFromCanvas(canvas) }; return plate.tex;
}
function offeringModel(id, x, y, z) {
  const wool = (a, b, c, sx, sy, sz, col) => sph(x + a, y + b, z + c, sx, sy, sz, felt(col), NONE, FELT);
  if (id === 'sugar') box(x, y + .075, z, .10, .095, .09, .025, felt('#e9f5f4'), NONE, FELT, 0, .25, .1);
  if (id === 'button' || id === 'coin') {
    const button = id === 'button'; cyl(x, y + .04, z, .136, .035, .018, 1, felt(button ? '#afabec' : '#e5ad42'), NONE, MATTE, .19);
    if (button) for (const i of [-1, 1]) for (const j of [-1, 1]) wool(i * .038, .076, j * .035, .014, .009, .014, '#5a5688');
    else tor(x, y + .073, z, .085, .009, felt('#ffdb79'), MATTE);
  } else if (id === 'sock') {
    box(x - .037, y + .12, z, .073, .135, .057, .045, felt('#da8f92'), NONE, FELT, -.1, 0, -.22);
    wool(.043, .032, .014, .13, .065, .065, '#da8f92');
    box(x - .061, y + .22, z, .082, .035, .063, .022, felt('#fff0c9'), NONE, FELT, -.1, 0, -.22);
  } else if (id === 'crumb') {
    wool(0, .043, 0, .12, .065, .083, '#bc8150'); wool(-.08, .03, .057, .052, .035, .041, '#e5b276');
    wool(.043, .097, .035, .027, .018, .022, '#775343');
  } else if (id === 'star') star(x, y + .13, z, .14, felt('#f7cf69'), MATTE, -.16, 0, -.1);
  else if (id === 'marble') { wool(0, .095, 0, .109, .109, .109, '#4f9bd1'); wool(-.033, .146, .081, .032, .017, .011, '#c4f2f0'); }
  else if (id === 'hat') { cyl(x, y + .02, z, .15, .025, .014, 1, felt('#3d344c'), NONE, FELT); cyl(x, y + .111, z, .093, .088, .009, 1.03, felt('#50435d'), NONE, FELT); cyl(x, y + .064, z, .096, .022, .009, 1, felt('#c79884')); }
}
function trail(visitor, x, y, z, k, side) {
  const color = { mouse:'#a18d9d', hedgehog:'#997f83', snail:'#b9d9cf', pigeon:'#9f8793', raccoon:'#806f83', ghost:'#c7e9db', moth:'#d5b667', 'dust-bunny':'#a29aaf' }[visitor];
  const c = felt(color), ground = z > SH.D ? PAL.stage : felt('#c2a77e'), fade = Math.min(1, k);
  for (let i = 0; i < 3; i++) c[i] = ground[i] + (c[i] - ground[i]) * fade;
  const ink = visitor === 'snail' || visitor === 'moth' ? L.g.glow(.4 * fade) : FELT;
  const dot = (u, v, a, b) => sph(x + u * k, y, z + v * k, a * k, .012 * k, b * k, c, NONE, ink);
  if (visitor === 'mouse') { dot(0, 0, .03, .044); dot(.049 * side, .07, .022, .033); }
  if (visitor === 'hedgehog' || visitor === 'raccoon') {
    dot(0, 0, .052, .063);
    const hand = visitor === 'raccoon'; for (let i = 0; i < (hand ? 5 : 3); i++) dot((i - (hand ? 2 : 1)) * .033, -.064 - Math.sin(i * .9) * .022, hand ? .013 : .018, hand ? .043 : .021);
  }
  if (visitor === 'pigeon') for (let i = -1; i <= 1; i++) sph(x + i * .024 * k, y, z, .011 * k, .011 * k, .075 * k, c, NONE, FELT, 0, i * .49);
  if (visitor === 'snail') dot(0, 0, .037, .19);
  if (visitor === 'moth') { star(x, y + .03, z, .045 * k, c, ink, -1.05, 0, side * .2); dot(.06, .025, .016, .016); }
  if (visitor === 'dust-bunny') { dot(0, 0, .08, .06); dot(-.045, .027, .044, .031); dot(.048, -.035, .027, .025); }
}
function printLevel() {
  if (!book.prints) return 0;
  return book.prints.readAt ? Math.max(0, 1 - (Date.now() - book.prints.readAt) / 60000) : 1;
}
function revealPrint(i, count) { return L.reduced() || !!book.prints.readAt || (performance.now() - arrival) / 1100 >= i / count; }
L.on('built', () => { door = null; drawn = false; }, 'always');
L.on('drawCell', (c, t) => {
  if (c.kind !== 'decor') return false;
  door = door || L.cells('decor')[0]; if (c !== door) return false;
  drawn = true; EP = null;
  const x = c.cx, y = c.yf, rot = L.reduced() ? 0 : .012 * Math.sin(t * 1.3);
  const mint = felt('#799589'), cream = felt('#f5ddaf'), brown = felt('#77564a'), indigo = felt('#4f5a70');
  cyl(x - .12, y + .48, .15, .445, .054, .021, 1, brown, NONE, FELT, Math.PI / 2);
  cyl(x - .12, y + .48, .213, .388, .040, .018, 1, mint, NONE, FELT, Math.PI / 2, rot);
  for (const i of [-2,-1,0,1,2]) { const xx = i * .107, hh = Math.sqrt(.35 * .35 - xx * xx); box(x - .12 + xx, y + .48, .253, .005, hh, .005, .004, felt('#627c73'), NONE, FELT); }
  sph(x + .105, y + .46, .282, .05, .05, .042, felt('#e0b864'), NONE, MATTE);
  box(x - .10, y + .022, .61, .46, .021, .19, .02, brown, NONE, FELT);
  for (const dx of [-.38,-.29,-.20,-.11,-.02,.07,.16,.25,.34]) box(x - .10 + dx, y + .043, .62, .009, .005, .152, .004, cream, NONE, FELT);
  box(x, y + 1.075, .19, .48, .176, .035, .033, brown, NONE, FELT); gPrint(doorPlate(), x, y + 1.075, .227, .453, .156, .09, .1);
  const bx = x + .39, bz = .69;
  cyl(bx, y + .087, bz, .191, .079, .035, 1.32, indigo, NONE, FELT);
  tor(bx, y + .16, bz, .168, .026, cream, MATTE); cyl(bx, y + .156, bz, .146, .006, .003, 1, felt('#554651'));
  if (book.bowl) offeringModel(book.bowl.offering, bx, y + .162, bz);
  if (book.note) {
    box(x - .175, y + .082, .69, .20, .12, .019, .011, felt('#fff0c4'), NONE, MATTE, -.39, .1, -.11);
    for (const side of [-1,1]) box(x - .175 + side * .075, y + .111, .722, .096, .008, .005, .002, felt('#b69773'), NONE, MATTE, 0, 0, side * .52);
    sph(x - .175, y + .077, .738, .039, .035, .012, felt('#ba7469'), NONE, FELT);
  }
  const k = printLevel();
  if (k > 0 && book.prints.visitor === 'ghost') {
    tor(x - .12, y + .48, .262, .397, .009 * k, felt('#c5eeda'), L.g.glow(.76 * k), Math.PI / 2);
  } else if (k > 0) for (let i = 0; i < 6; i++) if (revealPrint(i + 6, 12)) trail(book.prints.visitor, x - .42 + i * .058, y + .048, .90 - i * .072 + (i % 2 ? .047 : -.035), k, i % 2 ? 1 : -1);
  return true;
});
L.on('emit', () => {
  const k = printLevel(); if (!door || !k || !L.S() || book.prints.visitor === 'ghost') return; EP = null;
  for (let i = 0; i < 14; i++) {
    if (!revealPrint(i, 18)) continue;
    const f = i / 13, side = i % 2 ? 1 : -1;
    trail(book.prints.visitor, door.cx - 2.5 * (1 - f) + Math.sin(f * 5) * .18, L.floorY() + .018, SH.D + .11 + (1 - f) * 1.63 + side * .075, k * 1.24, side);
  }
});
L.on('tap', (x, y, scene) => {
  if (scene !== 'shelf' || !door || !L.calm() || !['overview','section'].includes(L.looking())) return false;
  const h = L.groundAt(x, y);
  if (!h || h[0] < door.x0 || h[0] > door.x0 + door.w || h[1] < door.yf || h[1] > door.yf + SH.H) return false;
  doorTap(); return true;
});
L.on('boot', () => { settle(); R.canvas.addEventListener('webglcontextrestored', () => { plate = null; }); }, 'always');
window.addEventListener('storage', () => { book = read(); });
L.qa.visitors = {
  timeTravel(hours) { const s = read(); if (s.bowl && Number.isFinite(hours)) { s.bowl.leftAt -= hours * HOUR; save(s); } return s.bowl?.leftAt; },
  force(visitor, offering) { if (!OFFERINGS[offering]?.[2].includes(visitor)) return false; const s = read(); s.bowl = null; s.note = null; save(s); return place(offering, visitor); },
  reset() { book = fresh(); L.store.del(STORE); },
  state() { return { ...structuredClone(book), drawn, coords: door && { row: door.r, col: door.c, x: door.cx, y: door.yf + SH.H / 2, z: SH.D }, printsLevel: printLevel(), reduced: L.reduced(), sign: SIGN, offerings: Object.keys(OFFERINGS), allNotes: Object.values(LETTERS).reduce((n, v) => n + Object.keys(v).length, 0) }; },
};
L.style(`
.night-offerings { grid-template-columns:repeat(4,minmax(0,1fr)); gap:9px; }
.night-offerings .lumen-choice { min-height:83px; text-align:center; align-items:center; }
.night-offerings .lumen-choice span:last-child { display:none; }
.night-paper { border:2px solid #c7b18c; background:#f8edce; }
.night-paper .lumen-title { color:#594739; }
.night-letter,.night-kept { color:#423d41; background:repeating-linear-gradient(to bottom,#fff8df 0,#fff8df 28px,#c7d7d2 29px,#fff8df 30px); border:1px solid #d8c6a1; box-shadow:0 4px 10px #51412b20; }
.night-letter { padding:20px 24px 22px; border-radius:3px 8px 5px 4px; }
.night-seal { display:block; width:fit-content; padding:5px 10px; border:2px dashed #b99882; border-radius:50%; background:#fff2d3; font-size:34px; transform:rotate(-7deg); }
.night-letter p,.night-kept p { font-family:var(--font-display); font-weight:650; font-style:italic; }
.night-letter p { margin:13px 0 4px; font-size:clamp(21px,3.5vw,29px); line-height:1.4; }
.night-log { margin-top:10px; gap:9px; }
.night-archive { display:grid; gap:12px; }
.night-kept { display:flex; align-items:center; gap:12px; padding:10px 14px; border-radius:5px; }
.night-kept span { font-size:25px; }
@media(max-width:560px) { .night-offerings { grid-template-columns:repeat(2,minmax(0,1fr)); } .night-offerings .lumen-choice { min-height:64px; padding:6px; } }
`);
