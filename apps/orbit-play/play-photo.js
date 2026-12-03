// The same canvas artwork is used on the viewfinder and on the native-resolution PNG.
const L = LUMEN, E = L.el;
const FRAMES = ['Polaroid', 'Film strip', 'CCTV', 'Museum plaque', 'Magazine cover', 'Plain'];
const CAPTIONS = [
  'Nobody moved. Allegedly.', 'Shelf, 2026. Mixed feelings on wood.', 'Taken seconds before the key left.',
  'The mug did not agree to this photo.', 'Everyone look natural.', 'The lone mitten was asked to smile. It declined.',
  'Not pictured: the cat. The cat is responsible.', 'A year, sorted by size and mood.',
  'This is my good side. All my sides are shelves.', 'Thirty-six things. Zero of them sitting still.',
  'Photo taken. Memories unaware.', 'The paper boat insists this is a harbour.', 'Please do not water the seedling. It is acting.',
  'Behind every great shelf is a wall.', 'Fig. 1: things I could not throw away.', 'Everything here has a story. Most of them are short.',
  'Somewhere in this photo, something moved.', 'The key to nothing, photographed for no reason.', 'Live from the shelf. Nothing to report. Suspicious.',
  'Room tour, but the room is a shelf.', 'Proof that I tidy. Once.', 'Golden hour, indoor edition.', 'My life, on a shelf. It does not sit still.',
  'Captured in the wild: a shelf at rest.', 'Exhibit A: the mug. Exhibit B: also the mug.', 'No ornaments were harmed. Two were annoyed.',
  'The camera adds ten grams of dust.', 'Look closely. The trophy is judging you.', 'Composition by me. Chaos by the shelf.', 'Wish you were here. The shelf does not.',
];
const WRONG = 'Something in this photo is in the wrong cubby.';
const PLAQUE = 'Mixed media on pine. On loan from you.';
const LINES = ['The mug speaks out', 'Is your key a fraud?', '36 things to keep forever (probably)'];
const pad = n => String(n).padStart(2, '0');
const timeStamp = d => [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':');
const fileName = d => PLAY_FILE_BRAND.toLowerCase() + '-shelfie-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.png';
let photo = null, last = null;

function nextCaption() {
  const counted = L.items().length === 36;
  const choices = CAPTIONS.filter(s => counted || !s.startsWith('Thirty-six'));
  const saved = L.store.get('photo.captions', {}) || {};
  const bag = Array.isArray(saved.bag) ? saved.bag.filter(s => choices.includes(s)) : [];
  if (!bag.length) {
    bag.push(...L.shuffle(choices));
    if (bag[bag.length - 1] === saved.last) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
  }
  const caption = bag.pop();
  L.store.set('photo.captions', { bag, last: caption });
  return caption;
}
function format() {
  const landscape = R.cssW > R.cssH, w = landscape ? 1600 : 1080, h = landscape ? 1200 : 1350;
  const scale = Math.min(R.cssW / w, R.cssH / h);
  return { w, h, cw: w * scale, ch: h * scale, x: (R.cssW - w * scale) / 2, y: (R.cssH - h * scale) / 2 };
}
function canvas(w, h) { return E('canvas', { width: w, height: h }); }
function captionLines(g, caption, x, y, width, px, max, align = 'left', italic = false) {
  const display = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
  g.textAlign = align; g.textBaseline = 'middle';
  let lines;
  do {
    g.font = (italic ? 'italic ' : '') + '750 ' + px + 'px ' + display;
    lines = [''];
    for (const word of caption.split(' ')) {
      const i = lines.length - 1, add = (lines[i] ? lines[i] + ' ' : '') + word;
      if (lines[i] && g.measureText(add).width > width) lines.push(word); else lines[i] = add;
    }
    if (lines.length <= max || px <= 8) break;
    px *= .9;
  } while (true);
  lines.forEach((line, i) => g.fillText(line, x, y + (i - (lines.length - 1) / 2) * px * 1.13));
}
function drawFrame(g, w, h, frame, caption, date) {
  const u = Math.min(w, h);
  const border = (color, size) => { g.strokeStyle = color; g.lineWidth = size * 2; g.strokeRect(0, 0, w, h); };
  g.save();
  if (frame === 'Polaroid') {
    border('#fffcf2', u * .036); g.fillStyle = '#fffcf2'; g.fillRect(0, h * .862, w, h * .138);
    g.fillStyle = '#242035'; captionLines(g, caption, w / 2, h * .926, w * .87, u * .052, 2, 'center', true);
  } else if (frame === 'Film strip') {
    const edge = u * .067;
    g.fillStyle = '#17151a'; g.fillRect(0, 0, edge, h); g.fillRect(w - edge, 0, edge, h);
    for (let y = edge * .22; y < h - edge * .3; y += edge * .88) {
      g.fillStyle = '#e9e0cb';
      for (const x of [edge * .28, w - edge * .72]) { g.beginPath(); g.roundRect(x, y, edge * .44, edge * .34, edge * .08); g.fill(); }
    }
    g.translate(edge * .20, h * .84); g.rotate(-Math.PI / 2);
    g.fillStyle = '#ffc780'; g.font = '700 ' + u * .019 + 'px monospace'; g.fillText('24A', 0, 0);
  } else if (frame === 'CCTV') {
    g.fillStyle = 'rgba(0,0,0,.14)'; const gap = Math.max(3, h / 190);
    for (let y = 0; y < h; y += gap) g.fillRect(0, y, w, gap * .24);
    g.font = '700 ' + u * .032 + 'px monospace'; g.textBaseline = 'middle';
    const tag = 'CAM 03 · ' + timeStamp(date); const tw = g.measureText(tag).width;
    g.fillStyle = '#191c19'; g.fillRect(w * .035, h * .04, tw + u * .04, u * .065);
    g.fillStyle = '#daeed9'; g.fillText(tag, w * .035 + u * .02, h * .04 + u * .034);
    g.textAlign = 'right'; g.fillStyle = '#1b1b1b'; g.fillRect(w * .96 - u * .15, h * .04, u * .15, u * .065);
    g.fillStyle = '#ff625b'; g.fillText('● REC', w * .96 - u * .013, h * .04 + u * .034);
  } else if (frame === 'Museum plaque') {
    border('#46321c', u * .05); border('#b18b46', u * .037); border('#ecd08a', u * .019); border('#7f622c', u * .007);
    const pw = w * .78, ph = h * .16, x = (w - pw) / 2, y = h * .80;
    const brass = g.createLinearGradient(x, y, x + pw, y + ph); brass.addColorStop(0, '#b68b46'); brass.addColorStop(.46, '#f6dea1'); brass.addColorStop(1, '#c9a55e');
    g.fillStyle = '#4d3925'; g.fillRect(x - 2, y - 2, pw + 4, ph + 4); g.fillStyle = brass; g.fillRect(x, y, pw, ph);
    g.fillStyle = '#39291e'; for (const sx of [.028, .972]) { g.beginPath(); g.arc(x + pw * sx, y + ph * .5, u * .005, 0, Math.PI * 2); g.fill(); }
    captionLines(g, caption, w / 2, y + ph * .39, pw * .86, u * .034, 2, 'center');
    captionLines(g, PLAQUE, w / 2, y + ph * .77, pw * .9, u * .018, 1, 'center');
  } else if (frame === 'Magazine cover') {
    const shade = g.createLinearGradient(0, 0, 0, h); shade.addColorStop(0, 'rgba(31,14,52,.72)'); shade.addColorStop(.32, 'rgba(31,14,52,0)'); shade.addColorStop(.54, 'rgba(31,14,52,0)'); shade.addColorStop(1, 'rgba(30,12,46,.88)');
    g.fillStyle = shade; g.fillRect(0, 0, w, h); border('#ffed9f', u * .009);
    g.fillStyle = '#fff08e'; captionLines(g, 'SHELF MONTHLY', w / 2, h * .108, w * .91, u * .128, 1, 'center');
    g.fillStyle = '#fda8c7'; g.fillRect(w * .05, h * .18, w * .9, h * .007);
    LINES.forEach((line, i) => { g.fillStyle = i === 0 ? '#fff08e' : '#fff'; captionLines(g, line, w * .055, h * (.59 + .049 * i), w * .88, u * .030, 1); });
    g.fillStyle = '#fff5e9'; captionLines(g, caption, w * .055, h * .858, w * .89, u * .078, 3);
  }
  g.restore();
}
function overlay() {
  if (!photo) return;
  const p = photo, f = format(), date = new Date();
  const key = [p.frame, p.caption, f.cw, f.ch, p.frame === 'CCTV' ? timeStamp(date) : ''].join('|');
  if (p.viewKey === key) return;
  p.viewKey = key;
  Object.assign(p.art.style, { left: f.x + 'px', top: f.y + 'px', width: f.cw + 'px', height: f.ch + 'px' });
  p.art.width = Math.max(1, Math.round(f.cw * Math.min(devicePixelRatio, 2)));
  p.art.height = Math.max(1, Math.round(f.ch * Math.min(devicePixelRatio, 2)));
  drawFrame(p.art.getContext('2d'), p.art.width, p.art.height, p.frame, p.caption, date);
  document.body.classList.toggle('shelfie-mono', p.frame === 'CCTV');
}
function focusPoint(p, f) {
  const it = p.focus && L.itemById(p.focus);
  if (!it) return [.5, .5];
  const pos = L.toScreen(it.ctr[0], it.ctr[1], it.ctr[2]);
  return [clamp((pos.x - f.x) / f.cw, 0, 1), clamp((pos.y - f.y) / f.ch, 0, 1)];
}
function exposure(p, f, date, caption) {
  const shot = L.snap(f.w, f.h), result = canvas(f.w, f.h), g = result.getContext('2d');
  const u = Math.min(f.w, f.h);
  if (p.frame === 'CCTV') g.filter = 'grayscale(1)';
  g.drawImage(shot, 0, 0); g.filter = 'none';
  if (p.depth > 0) {
    const field = canvas(f.w, f.h), fg = field.getContext('2d'), radius = u * .018 * p.depth;
    fg.filter = 'blur(' + radius + 'px)'; fg.drawImage(result, 0, 0); fg.filter = 'none';
    const [fx, fy] = focusPoint(p, f), x = fx * f.w, y = fy * f.h;
    fg.globalCompositeOperation = 'destination-out';
    const mask = fg.createRadialGradient(x, y, u * .065, x, y, u * .36);
    mask.addColorStop(0, '#000'); mask.addColorStop(.22, 'rgba(0,0,0,.96)'); mask.addColorStop(1, 'transparent');
    fg.fillStyle = mask; fg.fillRect(0, 0, f.w, f.h); g.drawImage(field, 0, 0);
  }
  drawFrame(g, f.w, f.h, p.frame, caption, date);
  return result;
}
function applyCamera() {
  const p = photo, c = p.camera, shelf = L.S();
  c.x = clamp(c.x, shelf.left, shelf.right); c.y = clamp(c.y, shelf.bottom, shelf.top);
  c.dist = clamp(c.dist, p.min, p.max); c.yaw = clamp(c.yaw, -.6, .6); c.pitch = clamp(c.pitch, -.15, .35);
  L.cam.set(c.x, c.y, c.dist, c.yaw, c.pitch);
}
function focusAt(x, y) {
  const hit = shelfPick(x, y, STATE);
  if (!hit || hit.kind !== 'item') return;
  const it = L.item(hit.gi), p = photo; p.focus = it.data.id;
  Object.assign(p.camera, { x: it.cell.cx, y: it.cell.yf + SH.H * .48, dist: Math.min(p.camera.dist, Math.max(p.min + 1, p.max * .47)) });
  applyCamera();
}
function gestures(p) {
  const input = p.input, pts = new Map(); let start, multiple = false;
  function span() { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  input.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    e.preventDefault(); input.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { start = { x: e.clientX, y: e.clientY, moved: 0 }; multiple = false; } else multiple = true;
  });
  input.addEventListener('pointermove', e => {
    const point = pts.get(e.pointerId); if (!point) return;
    const dx = e.clientX - point.x, dy = e.clientY - point.y, old = pts.size === 2 ? span() : 0;
    point.x = e.clientX; point.y = e.clientY;
    if (pts.size === 1 && !multiple) { start.moved += Math.abs(dx) + Math.abs(dy); p.camera.yaw -= dx * .004; p.camera.pitch += dy * .003; }
    else if (old > 0 && span() > 0) p.camera.dist *= old / span();
    applyCamera();
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    if (e.type === 'pointerup' && !multiple && pts.size === 1 && start.moved < 8) {
      const rect = input.getBoundingClientRect(); focusAt(e.clientX - rect.left, e.clientY - rect.top);
    }
    pts.delete(e.pointerId);
  };
  input.addEventListener('pointerup', up); input.addEventListener('pointercancel', up);
  input.addEventListener('wheel', e => { e.preventDefault(); p.camera.dist *= Math.exp(clamp(e.deltaY * .0015, -.7, .7)); applyCamera(); }, { passive: false });
}
function key(e) {
  const p = photo; if (!p) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); leave(); return; }
  if (p.preview || e.target.matches('select,input')) return;
  const c = p.camera, d = c.dist * .055;
  switch (e.key) {
    case 'ArrowLeft': c.x -= d; break; case 'ArrowRight': c.x += d; break;
    case 'ArrowUp': c.y += d; break; case 'ArrowDown': c.y -= d; break;
    case '+': case '=': c.dist /= 1.17; break; case '-': case '_': c.dist *= 1.17; break;
    default: return;
  }
  e.preventDefault(); e.stopImmediatePropagation(); applyCamera();
}
function dismissPreview() {
  const p = photo; if (!p || !p.preview) return;
  p.preview.remove(); p.preview = null; URL.revokeObjectURL(p.url); p.url = ''; p.shutter.focus();
}
async function shutter() {
  const p = photo; if (!p || p.taking || p.preview) return;
  p.taking = true;
  try {
    const date = new Date(), f = format();
    const loose = L.qa.tempers?.state().incidents.some(i => !i.caught);
    const caption = loose ? WRONG : p.caption, frame = p.frame;
    L.sfx('tick');
    const result = exposure(p, f, date, caption);
    if (!L.reduced()) {
      const flash = E('div', { class: 'shelfie-flash' }); p.root.append(flash); flash.addEventListener('animationend', () => flash.remove(), { once: true });
    }
    const blob = await new Promise(done => result.toBlob(done, 'image/png'));
    if (!blob || photo !== p) return;
    const name = fileName(date), url = URL.createObjectURL(blob); p.url = url;
    last = { w: f.w, h: f.h, frame, caption, bytes: blob.size };
    const save = E('a', { class: 'shelfie-save', href: url, download: name, text: 'Save PNG' });
    const actions = E('div', { class: 'shelfie-actions' }, save);
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) actions.append(E('button', { type: 'button', text: 'Share', on: { click: () => navigator.share({ files: [file] }).catch(() => {}) } }));
    actions.append(E('button', { type: 'button', 'aria-label': 'Back to camera', text: '✕', on: { click: dismissPreview } }));
    p.preview = E('section', { class: 'shelfie-developed', role: 'dialog', 'aria-label': 'Shelfie' }, E('img', { src: url, alt: caption }), actions);
    p.root.append(p.preview); save.focus();
    if (!L.stickers.has('say-cheese')) L.stickers.award('say-cheese', { name: 'Say Cheese', emoji: '📸', color: '#f4b5bb', from: 'Shelfie' });
  } finally { p.taking = false; }
}
function leave() {
  if (!photo) return;
  if (photo.url) URL.revokeObjectURL(photo.url);
  photo.root.remove(); photo = null; document.body.classList.remove('shelfie-on', 'shelfie-mono');
  window.removeEventListener('keydown', key, true); if (!L.active) L.cam.release(); L.unlock('photo');
}
function enter() {
  if (photo || L.active || L.locked() || !L.S() || document.querySelector('.lumen-modal.on')) return;
  if (SCENE.name !== 'shelf') setScene('shelf', { silent: true, snap: true });
  if (!L.inRoom()) return;
  stopTour(); if (STATE.mode !== 'overview') goOverview();
  L.lock('photo'); L.hush();
  const fit = L.cam.fitShelf(), dist = Math.max(5, fit.dist * .82);
  const art = E('canvas', { class: 'shelfie-art', 'aria-hidden': 'true' }), input = E('div', { class: 'shelfie-input' });
  const picker = E('select', { class: 'shelfie-frames', 'aria-label': 'Frame' }, FRAMES.map(x => E('option', { value: x, text: x })));
  const words = E('output', { class: 'shelfie-caption' }), roll = E('button', { type: 'button', class: 'shelfie-roll', 'aria-label': 'Re-roll caption', text: '🎲' });
  const depth = E('input', { class: 'shelfie-depth', type: 'range', min: 0, max: 100, value: 48, 'aria-label': 'Depth' });
  const take = E('button', { type: 'button', class: 'shelfie-shutter', 'aria-label': 'Take photo', on: { click: shutter } });
  const exit = E('button', { type: 'button', class: 'shelfie-exit', 'aria-label': 'Exit photo mode', text: '✕', on: { click: leave } });
  const bar = E('div', { class: 'shelfie-bar', role: 'toolbar', 'aria-label': 'Shelfie' },
    E('label', {}, E('span', { text: 'Frame' }), picker), E('div', { class: 'shelfie-words' }, words, roll), E('label', {}, E('span', { text: 'Depth' }), depth), take, exit);
  const root = E('div', { class: 'shelfie-root' }, art, input, bar);
  photo = { root, art, input, bar, shutter: take, camera: { x: fit.cx, y: fit.cy, dist, yaw: 0, pitch: 0 }, min: Math.min(5, dist), max: Math.max(dist, fit.dist * 1.12), frame: FRAMES[0], caption: nextCaption(), depth: .48, focus: '', preview: null, url: '' };
  words.textContent = photo.caption;
  picker.addEventListener('change', () => { photo.frame = picker.value; overlay(); });
  roll.addEventListener('click', () => { words.textContent = photo.caption = nextCaption(); overlay(); });
  depth.addEventListener('input', () => { photo.depth = Number(depth.value) / 100; });
  L.layer().append(root); document.body.classList.add('shelfie-on'); gestures(photo); applyCamera(); overlay();
  window.addEventListener('keydown', key, true);
}
L.tools.add({ id: 'btnShelfie', icon: '📷', label: 'Shelfie', aria: 'Photo mode', run: enter });
L.on('arcadeOpen', panel => panel.node.append(E('button', { type: 'button', class: 'btn shelfie-arcade', text: '📷 Shelfie mode', on: { click: () => { panel.close(); enter(); } } })));
L.on('built', leave, 'always'); L.on('gameStart', leave, 'always');
L.on('frame', () => { if (!photo) return; if (SCENE.name !== 'shelf' || !L.inRoom()) leave(); else overlay(); }, 'always');
L.qa.photo = { last: () => last && { ...last }, state: () => photo && ({ camera: { ...photo.camera }, focus: photo.focus, frame: photo.frame, caption: photo.caption, depth: photo.depth, preview: !!photo.preview }) };
L.style(`
.shelfie-on :is(.mast,.tools,.index,.showcase-rail,.demo-badge,.labels,.hint,.tip,.fx,#card,.comp-ui), .shelfie-on .lumen-layer > :not(.shelfie-root,.lumen-slap) { opacity:0 !important; visibility:hidden !important; pointer-events:none !important; }
.shelfie-root { position:absolute; inset:0; overflow:hidden; color:#fcf6ea; }
.shelfie-mono #stage { filter:grayscale(1); }
.shelfie-art { position:absolute; pointer-events:none; box-shadow:0 0 0 200vmax rgba(22,18,28,.47); }
.shelfie-input { position:absolute; inset:0; touch-action:none; cursor:grab; }
.shelfie-input:active { cursor:grabbing; }
.shelfie-bar,.shelfie-actions { display:flex; align-items:center; gap:14px; padding:9px 13px; border:1px solid #756b74; border-radius:18px; background:#302b34; box-shadow:0 6px 25px #28203250; font-family:var(--font-ui); }
.shelfie-bar { position:absolute; bottom:max(14px,env(safe-area-inset-bottom)); left:50%; transform:translateX(-50%); max-width:calc(100% - 20px); width:max-content; }
.shelfie-bar label { display:flex; flex-direction:column; gap:2px; font-size:11px; font-weight:700; color:#e4d8c5; }
.shelfie-bar select { background:#433c47; color:#fff8eb; border:1px solid #706573; border-radius:7px; font:inherit; font-size:13px; padding:4px; }
.shelfie-depth { width:84px; accent-color:#f4bcab; }
.shelfie-words { display:flex; gap:6px; align-items:center; max-width:250px; font-size:13px; line-height:1.17; }
.shelfie-root button,.shelfie-actions a { cursor:pointer; }
.shelfie-roll,.shelfie-exit,.shelfie-actions button { border:0; color:#fff6ee; background:transparent; min-width:40px; min-height:42px; font:inherit; }
.shelfie-shutter { width:55px; height:55px; flex:none; border-radius:50%; border:3px solid #fff4df; background:#edb3a3; box-shadow:inset 0 0 0 3px #463940; }
.shelfie-flash { position:absolute; inset:0; z-index:4; background:white; pointer-events:none; animation:shelfieFlash .32s ease-out both; }
@keyframes shelfieFlash { to { opacity:0; } }
.shelfie-developed { position:absolute; inset:0; z-index:3; display:grid; grid-template-rows:minmax(0,1fr) auto; justify-items:center; gap:10px; padding:18px; background:rgba(29,25,34,.93); }
.shelfie-developed img { display:block; max-width:100%; max-height:100%; align-self:center; box-shadow:0 6px 28px #0008; animation:shelfieDevelop .45s ease-out; }
@keyframes shelfieDevelop { from { filter:brightness(1.35); opacity:.2; } }
.shelfie-actions { padding:3px 12px; gap:10px; }
.shelfie-save { text-decoration:none; background:#ffdfb0; color:#2f2831; font-weight:800; border-radius:9px; padding:10px 18px; }
.shelfie-arcade { margin-top:12px; }
@media(max-width:600px) { .shelfie-bar { display:grid; grid-template-columns:minmax(86px,1.2fr) minmax(58px,1fr) 52px 38px; gap:4px 8px; width:calc(100% - 20px); padding:7px 10px; }
.shelfie-words { grid-row:2; grid-column:1/-1; justify-content:space-between; max-width:none; }
.shelfie-bar label,.shelfie-depth { min-width:0; width:100%; }
.shelfie-shutter { width:49px; height:49px; } .shelfie-roll { min-height:36px; } }
@media(prefers-reduced-motion:reduce) { .shelfie-developed img { animation:none; } }
`);
