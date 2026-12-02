// Earned stickers live in the book. Placements belong to data items and section ids, never to grid indices.
const L = LUMEN;
const STORE = 'stickers.placed', LIMIT = 40, STICKER_RADIUS = 0.25;
const positions = new Map(), textures = new Map(), heads = new Map();
let tray = null, gesture = null, drawn = 0, wandered = false, announcement = null, nextWander = 0;
const bound = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const anchor = c => c.kind === 'item' ? { kind: 'item', id: c.it.data.id } : { kind: 'head', sec: c.sec.id };
const cellOf = on => on.kind === 'item' ? L.itemById(on.id)?.cell : heads.get(on.sec);
const coord = (c, u, v) => [c.cx + c.w * u, c.yf + (v + 0.5) * SH.H, SH.D + 0.055];

function read() {
  positions.clear();
  const saved = L.store.get(STORE, []);
  if (!Array.isArray(saved)) return;
  for (const p of saved) {
    if (positions.size >= LIMIT || !p || !L.stickers.has(p.id) || positions.has(p.id)) continue;
    const on = p.on;
    if (!(on?.kind === 'item' && typeof on.id === 'string' || on?.kind === 'head' && typeof on.sec === 'string')) continue;
    if (![p.u, p.v, p.rot].every(Number.isFinite)) continue;
    positions.set(p.id, { id: p.id, on, u: bound(p.u, -0.53, 0.53), v: bound(p.v, -0.63, 0.63), rot: bound(p.rot, -0.25, 0.25) });
  }
}
function save() {
  if (positions.size) L.store.set(STORE, [...positions.values()]);
  else L.store.del(STORE);
}
function place(id, c, u, v) {
  if (!L.stickers.has(id) || !c || !['item', 'head'].includes(c.kind) || !Number.isFinite(u) || !Number.isFinite(v) || (!positions.has(id) && positions.size >= LIMIT)) return false;
  const rot = positions.get(id)?.rot ?? (Math.random() - 0.5) * 0.36;
  positions.set(id, { id, on: anchor(c), u: bound(u, -0.53, 0.53), v: bound(v, -0.63, 0.63), rot });
  nextWander = L.now() + 14; save();
  return true;
}
function remove(id) {
  if (!positions.delete(id)) return false;
  save(); return true;
}

function texture(id, sticker) {
  if (textures.has(id)) return textures.get(id);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  g.shadowColor = 'rgba(38,24,62,.38)'; g.shadowBlur = 5; g.shadowOffsetY = 4;
  g.beginPath(); g.arc(64, 60, 50, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
  g.beginPath(); g.arc(64, 60, 43, 0, Math.PI * 2); g.fillStyle = sticker.color; g.fill();
  g.font = '58px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(sticker.emoji, 64, 63, 75);
  const tex = texFromCanvas(canvas);
  if (tex) {
    if (textures.size >= LIMIT) for (const [old, t] of textures) if (!positions.has(old)) { R.gl.deleteTexture(t); textures.delete(old); break; }
    textures.set(id, tex);
  }
  return tex;
}
function refreshHeads() {
  heads.clear();
  for (const c of L.cells('head')) heads.set(c.sec.id, c);
}
L.on('built', refreshHeads, 'room');
L.on('boot', () => {
  refreshHeads(); read();
  R.canvas?.addEventListener('webglcontextrestored', () => textures.clear());
}, 'room');
L.on('emit', () => {
  drawn = 0;
  for (const p of positions.values()) {
    if (gesture?.id === p.id && gesture.moved) continue;
    const c = cellOf(p.on), sticker = L.stickers.all()[p.id];
    if (!c || !sticker) continue;
    const at = coord(c, p.u, p.v);
    if (!L.onScreen(...at, 35)) continue;
    const tex = texture(p.id, sticker);
    if (tex) { gPrint(tex, ...at, STICKER_RADIUS, STICKER_RADIUS, 0.22, 0, 0, 0, p.rot); drawn++; }
  }
}, 'room');

function dropCell(x, y) {
  const picked = shelfPick(x, y, STATE);
  return picked?.kind === 'item' || picked?.kind === 'head' ? picked.cell : null;
}
// The opening is empty space. Place the centre of a sticker on its closest wooden rail or nameplate.
function framePoint(c, x, y) {
  const hit = L.groundAt(x,y);
  if (!hit) return null;
  const u = bound((hit[0]-c.cx)/c.w, -.5, .5), v = bound((hit[1]-c.yf)/SH.H-.5, -.5, .5);
  const bottom = -.5-SH.TB/(2*SH.H), top = -bottom;
  if (c.kind === 'head') return [u,bottom];
  const side = (u < 0 ? -1 : 1) * (.5+SH.TD/(2*c.w));
  const hor = v < 0 ? bottom : top;
  return Math.abs(hor-v)*SH.H <= Math.abs(side-u)*c.w ? [u,hor] : [side,v];
}
function placedAt(x, y) {
  let best = null, nearest = Infinity;
  for (const p of positions.values()) {
    const c = cellOf(p.on); if (!c) continue;
    const pt = L.toScreen(coord(c, p.u, p.v));
    const d = Math.hypot(x - pt.x, y - pt.y);
    if (pt.ok && d < Math.max(L.coarse() ? 18 : 11, L.pxPerUnit(pt.w) * STICKER_RADIUS) && d < nearest) { nearest = d; best = p.id; }
  }
  return best;
}
function pageButtons() {
  if (!tray) return;
  const { list, strip, previous, next } = tray;
  const overflow = list.scrollWidth > strip.clientWidth + 2;
  previous.hidden = next.hidden = !overflow;
  previous.disabled = list.scrollLeft < 2;
  next.disabled = list.scrollLeft >= list.scrollWidth - list.clientWidth - 2;
}
function stepPage(direction) {
  if (!tray) return;
  const list = tray.list;
  list.scrollBy({left:direction * Math.max(72,list.clientWidth - 24),behavior:'instant'});
  pageButtons();
}
function drawTray() {
  if (!tray) return;
  const savedScroll = tray.list.scrollLeft;
  tray.list.replaceChildren();
  const catalog = Object.entries(L.stickers.all());
  if (!catalog.length) tray.list.append(L.el('p', { class: 'note', text: 'No stickers yet. Win something first. The shelf can wait.' }));
  for (const [id, s] of catalog) {
    const checked = positions.has(id);
    const b = L.el('button', { type: 'button', class: 'stk-chip', 'data-sticker': id, 'aria-label': s.name, 'aria-pressed': String(checked), title: s.name, style: { '--stk-colour': s.color } },
      L.el('span', { text: s.emoji }), L.el('small', { text: s.name }), checked ? L.el('i', { 'aria-hidden': 'true', text: '✓' }) : null);
    tray.list.append(b);
  }
  tray.list.scrollLeft = savedScroll; pageButtons();
}
function overTray(x, y) {
  const r = tray.node.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
function move(e) {
  if (!gesture || gesture.pointer !== e.pointerId) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const d = gesture, x = e.clientX, y = e.clientY;
  if (!d.moved && Math.hypot(x - d.x, y - d.y) < 5) return;
  d.moved = true; d.ghost.hidden = false; d.ghost.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-55%) rotate(-7deg)';
  const c = !overTray(x, y) && dropCell(x, y), r = c && L.cellRect(c);
  tray.target.hidden = !r;
  if (r) {
    Object.assign(tray.target.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    const uv = framePoint(c,x,y);
    if (uv) {
      const at = L.toScreen(coord(c,...uv));
      tray.pin.style.left = (at.x-r.x) + 'px'; tray.pin.style.top = (at.y-r.y) + 'px';
    }
  }
}
function clearGesture() {
  if (!gesture) return;
  const d = gesture; gesture = null;
  try { d.surface.releasePointerCapture(d.pointer); } catch (_) {}
  d.ghost.remove(); if (tray) tray.target.hidden = true;
}
function finishDrag(e) {
  if (!gesture || gesture.pointer !== e.pointerId) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const d = gesture, x = e.clientX, y = e.clientY;
  clearGesture();
  if (e.type === 'pointercancel' || !d.moved) return;
  const c = !overTray(x, y) && dropCell(x, y), uv = c && framePoint(c,x,y);
  if (c && uv && place(d.id, c, ...uv)) {
    L.sfx('pop'); L.say(() => coord(c, positions.get(d.id)?.u || 0, positions.get(d.id)?.v || 0), L.pick(['Stuck.', 'That is staying there now.', 'Bold placement.']), { ms: 1750 });
  } else if (d.placed && remove(d.id)) { L.sfx('tick'); L.toast('Unstuck. It remembers.'); }
  drawTray();
}
function down(e) {
  if (!tray || gesture || e.button !== 0) return;
  const chip = e.target.closest?.('.stk-chip');
  const onStage = e.target === R.canvas;
  const id = chip?.dataset.sticker || (onStage && placedAt(e.clientX, e.clientY));
  if (!id) {
    // The core's spare cell opens the arcade before room taps are dispatched. Keep it closed while decorating.
    if (onStage && shelfPick(e.clientX, e.clientY, STATE)?.kind === 'spare') { e.stopImmediatePropagation(); e.preventDefault(); }
    return;
  }
  e.preventDefault(); e.stopImmediatePropagation();
  const sticker = L.stickers.all()[id], surface = chip || R.canvas;
  const ghost = L.el('div', { class: 'stk-ghost', hidden: true, 'aria-hidden': 'true', text: sticker.emoji, style: { '--stk-colour': sticker.color } });
  L.layer().append(ghost);
  gesture = { id, pointer: e.pointerId, surface, x: e.clientX, y: e.clientY, moved: false, placed: positions.has(id), ghost };
  try { surface.setPointerCapture(e.pointerId); } catch (_) {}
}
function key(e) {
  if (e.key === 'Escape' && tray) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
}
function close() {
  if (!tray) return;
  clearGesture(); tray.watch.disconnect(); tray.node.remove(); tray.target.remove(); tray = null;
  document.body.classList.remove('lumen-decorating'); L.unlock('stickers');
  window.removeEventListener('keydown', key, true);
  window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true);
  window.removeEventListener('pointerup', finishDrag, true); window.removeEventListener('pointercancel', finishDrag, true);
}
function open(panel) {
  if (tray || L.locked() || L.active) return;
  panel.close(); if (SCENE.name !== 'shelf') setScene('shelf'); if (L.looking() === 'item' || L.looking() === 'profile') goOverview();
  L.lock('stickers'); document.body.classList.add('lumen-decorating');
  const title = L.el('strong', { text: 'Stick them anywhere. They will stay. Mostly.' });
  const list = L.el('div', { class: 'stk-list', on:{scroll:pageButtons} });
  const arrow = (direction, label, mark) => L.el('button', { type:'button', class:'stk-page', 'aria-label':label, hidden:true, on:{click:()=>stepPage(direction)} }, mark);
  const previous = arrow(-1,'Previous stickers','‹'), next = arrow(1,'Next stickers','›');
  const strip = L.el('div',{class:'stk-strip'},previous,list,next);
  const node = L.el('section', { class: 'stk-tray', role: 'dialog', 'aria-label': 'Stick them on the shelf' },
    L.el('header', {}, title, L.el('button', { type: 'button', class: 'btn btn-main stk-done', text: 'Done', on: { click: close } })), strip);
  const pin = L.el('span', { class:'stk-pin' });
  const target = L.el('div', { class: 'stk-target', hidden: true, 'aria-hidden': 'true' },pin);
  const watch = new ResizeObserver(pageButtons);
  tray = { node, list, strip, previous, next, watch, target, pin }; L.layer().append(target, node); drawTray(); watch.observe(strip);
  window.addEventListener('keydown', key, true); window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move, { capture: true, passive: false }); window.addEventListener('pointerup', finishDrag, true); window.addEventListener('pointercancel', finishDrag, true);
}
L.on('arcadeOpen', panel => {
  const book = panel.node.querySelector('.lumen-book');
  if (book) book.append(L.el('button', { type: 'button', class: 'btn stk-entry', text: 'Stick them on the shelf', on: { click: () => open(panel) } }));
}, 'room');
L.on('tap', (x, y, scene) => !!tray && scene === 'shelf', 'room');
L.on('sticker', drawTray, 'room');

function adjacent(a, b) {
  const across = a.r === b.r && (a.c + a.span === b.c || b.c + b.span === a.c);
  return across || (Math.abs(a.r - b.r) === 1 && a.c < b.c + b.span && b.c < a.c + a.span);
}
function wander(force = false) {
  if (wandered || !positions.size || !L.calm() || !L.settings.get('troublemakers')) return false;
  for (const p of positions.values()) {
    const c = cellOf(p.on); if (!c) continue;
    const away = document.hidden || L.looking() === 'item' && STATE.item !== c.it?.gi || L.looking() === 'section' && STATE.sec !== c.si || !L.onScreen(...coord(c, p.u, p.v));
    if (!force && !away) continue;
    const choices = L.itemCells().filter(neighbour => adjacent(c, neighbour));
    if (!choices.length) continue;
    p.on = anchor(L.pick(choices)); save(); wandered = true; announcement = p.id; return true;
  }
  return false;
}
L.on('frame', () => {
  if (tray && (!L.inRoom() || L.active)) close();
  if (!positions.size || L.active || SCENE.name !== 'shelf') return;
  if (!wandered && L.now() > nextWander) { nextWander = L.now() + 2; wander(); }
  if (announcement && !document.hidden && L.calm() && L.looking() !== 'item') {
    const p = positions.get(announcement), c = p && cellOf(p.on);
    if (c) { const at = coord(c, p.u, p.v); L.say(L.onScreen(...at) ? at : [SC.fx, SC.fy, SH.D], 'A sticker moved. It wanted a better view.'); }
    announcement = null;
  }
}, 'room');
document.addEventListener('visibilitychange', () => { if (document.hidden && L.now() > nextWander - 2) wander(); });
L.style(`
body.lumen-decorating #labels { display:none!important; }
body.lumen-decorating :is(.mast,.tools,.index,.showcase-rail,.demo-badge,.labels,.hint,.tip,.fx,#card,.lumen-temper-bar) { visibility:hidden!important; pointer-events:none!important; }
.stk-entry { margin-top:12px; }
.stk-tray { position:absolute; bottom:calc(12px + var(--safe-b,0px)); left:50%; transform:translateX(-50%); width:min(700px,calc(100vw - 24px)); box-sizing:border-box; padding:12px 16px; border:1px solid #ffffffc9; border-radius:24px; color:var(--ink); background:rgba(255,250,248,.96); box-shadow:0 7px 28px #3123453d; pointer-events:auto; z-index:9; }
.stk-tray header { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.stk-tray header strong { font:800 clamp(14px,2vw,19px)/1.14 var(--font-display,sans-serif); }
.stk-tray .stk-done { min-height:44px; flex:none; }
.stk-strip { display:flex; align-items:center; gap:3px; }
.stk-page { display:grid; place-items:center; padding:0; width:36px; height:44px; flex:none; border:1px solid #e1d8e7; border-radius:16px; background:#fff; color:#65459b; font:700 23px/1 var(--font-ui,sans-serif); cursor:pointer; }
.stk-page:disabled { opacity:.4; cursor:default; }
.stk-page[hidden] { display:none; }
.stk-list { flex:1; min-width:0; display:flex; overflow:auto; gap:9px; padding:7px 3px 2px; align-items:center; }
.stk-list .note { margin:4px 0; }
.stk-chip { position:relative; display:flex; align-items:center; gap:5px; border:1px solid #d9cfde; border-radius:24px; background:white; color:var(--ink); min-height:45px; padding:2px 12px 2px 3px; cursor:grab; touch-action:pan-x; flex:none; font:700 13px/1.1 var(--font-ui,sans-serif); }
.stk-chip span,.stk-ghost { display:grid; place-items:center; color:var(--ink); background:var(--stk-colour); border:3px solid #fff; border-radius:50%; }
.stk-chip span { width:32px; height:32px; font-size:23px; }
.stk-chip i { font-style:normal; font-weight:900; color:#6142a2; }
.stk-ghost { position:absolute; left:0; top:0; width:44px; height:44px; font-size:30px; box-shadow:0 4px 12px #33254b55; pointer-events:none!important; z-index:11; }
.stk-target { position:absolute; box-sizing:border-box; border:2px dashed #754baf; box-shadow:inset 0 0 0 1px #fff; border-radius:7px; pointer-events:none!important; z-index:6; }
.stk-pin { position:absolute; width:9px; height:9px; border:2px solid white; border-radius:50%; background:#754baf; transform:translate(-50%,-50%); box-shadow:0 1px 4px #382d5470; }
.stk-ghost[hidden],.stk-target[hidden] { display:none; }
`);
L.qa.stickers = {
  state: () => ({ active: !!tray, dragging: gesture?.moved ? gesture.id : null, drawn, wandered, placed: [...positions.values()].map(p => ({ ...p, on: { ...p.on } })) }),
  placeAt: (id, itemId, u = 0, v = 0) => place(id, L.itemById(itemId)?.cell, u, v),
  wander: () => wander(true),
  clear: () => { close(); positions.clear(); save(); wandered = false; announcement = null; drawn = 0; },
};
