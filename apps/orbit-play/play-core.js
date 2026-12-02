// ═══════════════════════════════════════════════════════════════════════════
// ORBIT Play · play layer · core (its API object is called LUMEN)
// Runs inside the page script's closure, right before boot(). It can see every
// engine function and constant (WORLD, STATE, SC, CAM, R, gBox, project, el ...).
// Feature modules come after this file; the build wraps each of them in its own
// function scope, so they share only what is put on LUMEN.
// API notes for module authors: docs/play/PLAY_API.md
// ═══════════════════════════════════════════════════════════════════════════
const LUMEN = (() => {
  const L = { version: 1, active: null, qa: {} };
  const QA = window.__orbitPin !== undefined;

  // ───────────── hook bus ─────────────
  // owner 'always' = core, 'room' = cabinet features (paused while a game runs), any other string = a game id
  // (runs only while that game is active). Order when several answer: game, then room, then always.
  const HOOKS = Object.create(null), LISTS = Object.create(null);
  let listKey = '';
  L.on = (hook, fn, owner = 'room') => {
    if (typeof fn !== 'function') throw new Error('LUMEN.on(' + hook + '): fn is not a function');
    (HOOKS[hook] || (HOOKS[hook] = [])).push({ fn, owner, dead: false, hook });
    listKey = '';
  };
  function live(name) {
    const key = String(L.active);
    if (listKey !== key) { for (const k in LISTS) delete LISTS[k]; listKey = key; }
    let list = LISTS[name];
    if (!list) {
      const all = HOOKS[name] || [];
      const ok = (h) => h.owner === 'always' || (h.owner === 'room' ? !L.active : h.owner === L.active);
      list = LISTS[name] = [...all.filter((h) => h.owner !== 'room' && h.owner !== 'always'), ...all.filter((h) => h.owner === 'room'), ...all.filter((h) => h.owner === 'always')].filter(ok);
    }
    return list;
  }
  function call(h, args) {
    if (h.dead) return undefined;
    try { return h.fn(...args); }
    catch (e) { h.dead = true; console.error('[lumen] a "' + h.hook + '" hook (' + h.owner + ') failed and was switched off:', e); return undefined; }
  }
  L.emit = (name, ...args) => { for (const h of live(name)) call(h, args); };
  L.first = (name, ...args) => { for (const h of live(name)) { const v = call(h, args); if (v) return v; } return null; };

  const OFF = [0, 0, 0, 0, 0], CARGS = [null, 0], PARGS = [null, 0];   // reused argument lists for the per-item hooks
  PLAY.lumen = true;
  PLAY.boot = () => L.emit('boot');
  PLAY.built = () => L.emit('built');
  PLAY.shelf = (dt, st) => L.emit('shelf', dt, st);
  PLAY.frame = (dt) => L.emit('frame', dt);
  PLAY.emit = (B, t) => L.emit('emit', B, t);
  PLAY.emitGalaxy = (B, t) => L.emit('emitGalaxy', B, t);
  PLAY.galaxyItem = (it, dt) => L.emit('galaxyItem', it, dt);
  PLAY.hint = (node) => L.emit('hint', node);
  PLAY.drawItem = (it, t) => !!L.first('drawItem', it, t);
  PLAY.tapItem = (gi) => !!L.first('tapItem', gi);
  PLAY.tap = (x, y, scene) => !!L.first('tap', x, y, scene);
  PLAY.dblclick = (x, y, scene) => !!L.first('dblclick', x, y, scene);
  // shelf cells that are not items (section plaques, the spare cubby, decor): return true when you drew it yourself
  PLAY.drawCell = (c, t) => !!L.first('drawCell', c, t);
  // gift unwrap: 'giftSteps' hooks may return a new list of step names (add your own), 'giftStage' builds the
  // element for a step name the page does not know (return null to let the page handle it)
  PLAY.giftSteps = (steps, g) => { let s = steps; for (const h of live('giftSteps')) { const v = call(h, [s, g]); if (Array.isArray(v)) s = v; } return s; };
  PLAY.giftStage = (name, g, i) => L.first('giftStage', name, g, i);
  // galaxy bubbles: a 'charm' hook may draw its own thing inside an item's bubble (return true to skip the toy charm)
  PLAY.charm = (it, x, y, z, s, rx, ry) => !!L.first('charm', it, x, y, z, s, rx, ry);
  PLAY.cell = (c, goal) => { let g = goal; for (const h of live('cell')) { CARGS[0] = c; CARGS[1] = g; const v = call(h, CARGS); if (typeof v === 'number') g = v; } return g; };
  // place: offsets from every hook are added up → [dx, dy, dz, roll (about z), yaw (about y)]
  PLAY.place = (it, t) => {
    let any = false;
    OFF[0] = OFF[1] = OFF[2] = OFF[3] = OFF[4] = 0;
    for (const h of live('place')) {
      PARGS[0] = it; PARGS[1] = t; const o = call(h, PARGS);
      if (o) { any = true; for (let i = 0; i < 5; i++) OFF[i] += o[i] || 0; }
    }
    return any ? OFF : null;
  };
  // galaxy drag: a 'grab' hook returns an object { drag(x, y), drop(x, y, moved) } or nothing
  PLAY.grab = (x, y) => L.first('grab', x, y);
  PLAY.drag = (g, x, y) => { if (g && g.drag) { try { g.drag(x, y); } catch (e) { console.error('[lumen] drag failed', e); } } };
  PLAY.drop = (g, x, y, moved) => { if (g && g.drop) { try { g.drop(x, y, moved); } catch (e) { console.error('[lumen] drop failed', e); } } };

  // ───────────── small utilities ─────────────
  L.rng = rng;                                   // rng(seed) → () => 0..1 (engine's)
  L.hash = hashStr;
  L.pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length) % arr.length];
  L.shuffle = (arr, r = Math.random) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  L.ease = { out: (x) => 1 - Math.pow(1 - x, 3), inOut: (x) => x * x * (3 - 2 * x), back: (x) => backOut(clamp(x, 0, 1)), elastic: (x) => x === 0 || x === 1 ? x : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1 };
  L.stepDt = (dt) => Math.min(dt, 1 / 30);      // physics: substep with this; frames can be 0.3 s in QA
  L.now = () => WORLD.t;
  L.reduced = () => ENV.reduced;
  L.coarse = () => ENV.coarse;
  L.phone = () => chromeMode() === 'phone';
  L.store = {
    get: (k, fallback) => store.get('lumen.' + k, fallback),
    set: (k, v) => store.set('lumen.' + k, v),
    del: (k) => store.del('lumen.' + k),
  };

  // ───────────── decorations travel with a saved file ─────────────
  // Save offline copies the page as it was at load (PORTABLE_TEMPLATE). Just before either export button runs, a
  // versioned snapshot of the earned stickers, the stickers stuck on the shelf and the opened drawer goes into a
  // JSON slot in that template. A file that carries a snapshot imports it once (marker per snapshot id), before
  // the sticker book and the feature modules read their state; removing a sticker later stays removed.
  const CARRY_V = 1;
  const carryClean = (x) => {
    if (!x || x.v !== CARRY_V || typeof x.id !== 'string' || x.id.length > 40) return null;
    const str = (s, n = 80) => typeof s === 'string' && s.length && s.length <= n;
    const stickers = {};
    for (const [k, s] of Object.entries(x.stickers || {}).slice(0, 200)) if (str(k) && s && str(s.name, 60) && str(s.emoji, 16)) stickers[k] = { id: k, name: s.name, emoji: s.emoji, color: /^#[0-9a-f]{3,8}$/i.test(s.color || '') ? s.color : '#9b72ff', from: str(s.from, 40) ? s.from : '' };
    const placed = (Array.isArray(x.placed) ? x.placed : []).filter((p) => p && str(p.id) && stickers[p.id] && p.on && (p.on.kind === 'item' ? str(p.on.id) : p.on.kind === 'head' && str(p.on.sec)) && [p.u, p.v, p.rot].every(Number.isFinite)).slice(0, 40)
      .map((p) => ({ id: p.id, on: p.on.kind === 'item' ? { kind: 'item', id: p.on.id } : { kind: 'head', sec: p.on.sec }, u: p.u, v: p.v, rot: p.rot }));
    return { v: CARRY_V, id: x.id, stickers, placed, secret: x.secret === true };
  };
  (() => {
    const slot = document.getElementById('lumen-carry');
    if (!slot || !slot.textContent.trim()) return;
    let x = null;
    try { x = carryClean(JSON.parse(slot.textContent)); } catch (e) { x = null; }
    if (!x || L.store.get('carry.in.' + x.id, false)) return;
    const mine = L.store.get('stickers', {}) || {};
    for (const [k, s] of Object.entries(x.stickers)) if (!mine[k]) mine[k] = s;
    L.store.set('stickers', mine);
    if (x.placed.length && !(L.store.get('stickers.placed', []) || []).length) L.store.set('stickers.placed', x.placed);
    if (x.secret) L.store.set('secret.open', true);
    L.store.set('carry.in.' + x.id, 1);
  })();
  const carryOut = () => {
    try {
      let slot = PORTABLE_TEMPLATE.querySelector('#lumen-carry');
      if (!slot) { slot = document.createElement('script'); slot.type = 'application/json'; slot.id = 'lumen-carry'; (PORTABLE_TEMPLATE.querySelector('head') || PORTABLE_TEMPLATE).append(slot); }
      const x = carryClean({ v: CARRY_V, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), stickers: L.store.get('stickers', {}) || {}, placed: L.store.get('stickers.placed', []) || [], secret: !!L.store.get('secret.open', false) });
      slot.textContent = x && (Object.keys(x.stickers).length || x.secret) ? encodeJsonForHtmlScript(x) : '';
      return x;
    } catch (e) { console.warn('[lumen] carry', e); return null; }
  };
  document.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('#exportEditable, #exportVisitor, #exportDialog .btn'); if (b) carryOut(); }, true);
  L.carry = { out: carryOut, clean: carryClean };
  L.toast = (msg) => toast(msg);

  // ───────────── world helpers ─────────────
  L.SH = SH;
  L.S = () => WORLD.shelf;
  L.items = () => WORLD.items;
  L.item = (gi) => WORLD.items[gi] || null;
  L.itemById = (id) => WORLD.items.find((it) => it.data && it.data.id === id) || null;
  L.itemCells = () => (WORLD.shelf ? WORLD.shelf.cells.filter((c) => c.kind === 'item' && c.it) : []);
  L.cells = (kind) => (WORLD.shelf ? WORLD.shelf.cells.filter((c) => !kind || c.kind === kind) : []);
  L.cellBase = (c) => [c.cx, c.yf, 0.40];                       // where an ornament stands in its cubby (base centre)
  L.cellMid = (c) => [c.cx, c.yf + SH.H / 2, SH.D * 0.55];      // middle of the cubby opening
  L.floorY = () => (WORLD.shelf ? WORLD.shelf.bottom : 0);      // top of the round stage in front of the cabinet
  L.inRoom = () => SCENE.name === 'shelf' && !L.active && !STATE.sheet && !STATE.studio && !STATE.timeline && !GIFT_OPEN.v && $('#wizard').hidden;
  // busy locks: a module that is in the middle of something (a 5-second game, a merge animation) takes a lock,
  // and other room features wait until no lock is held. calm() = in the room, nothing running, no panel open.
  const LOCKS = new Set();
  L.lock = (name) => { LOCKS.add(name); };
  L.unlock = (name) => { LOCKS.delete(name); };
  L.locked = (name) => (name ? LOCKS.has(name) : LOCKS.size > 0);
  L.calm = () => L.inRoom() && !LOCKS.size && !document.querySelector('.lumen-modal') && !($('#recapDialog') && $('#recapDialog').open);
  L.open = (gi) => goItem(gi);                 // open an item for real (skips the tapItem hooks)
  L.back = () => back();
  L.looking = () => STATE.mode;                                  // 'overview' | 'section' | 'item' | 'profile'
  const P3 = { x: 0, y: 0, w: 0, ok: false };
  L.toScreen = (x, y, z) => { if (Array.isArray(x)) { z = x[2]; y = x[1]; x = x[0]; } P3.ok = project(x, y, z); P3.x = projOut.x; P3.y = projOut.y; P3.w = projOut.w; return P3; };
  L.pxPerUnit = (w) => ((R.cssH / 2) / Math.tan(CAM.fov / 2)) / Math.max(w, 1e-3);
  L.cellRect = (c) => { const r = cellRectPx(c); if (!r) return null; const xs = [r[0], r[2], r[4], r[6]], ys = [r[1], r[3], r[5], r[7]]; const x0 = Math.min(...xs), y0 = Math.min(...ys); return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 }; };
  L.onScreen = (x, y, z, pad = 0) => { const p = L.toScreen(x, y, z); return p.ok && p.x > -pad && p.x < R.cssW + pad && p.y > -pad && p.y < R.cssH + pad; };
  L.groundAt = (sx, sy) => { const h = planeHit(sx, sy, SH.D); return h ? [h[0], h[1]] : null; };   // screen → cabinet front plane

  // drawing kit (engine primitives). Set EP to a parent matrix or leave it null for world space.
  L.g = { box: gBox, cyl: gCyl, sph: gSph, tor: gTor, star: gStar, cap: gCap, gem: gGem, charm: drawCharm, C, PAL, NONE, FELT, METAL: MT_METAL, MATTE: MT_MATTE, M4, Q };
  const EMC = new Map();
  L.g.glow = (k) => { k = Math.round(k * 20) / 20; let a = EMC.get(k); if (!a) { a = [k, 0, 0, 0]; EMC.set(k, a); } return a; };   // emission strength → material array

  // ───────────── camera (shelf) ─────────────
  // A game sets a goal once; core re-applies it every frame so window resizes and aimShelf() don't undo it.
  const CAMGOAL = { on: false, x: 0, y: 0, dist: 10, yaw: 0, pitch: 0 };
  L.cam = {
    set(x, y, dist, yaw = 0, pitch = 0) { Object.assign(CAMGOAL, { on: true, x, y, dist, yaw, pitch }); },
    snap() { SC.fx = SC.g.fx = CAMGOAL.x; SC.fy = SC.g.fy = CAMGOAL.y; SC.dist = SC.g.dist = CAMGOAL.dist; },
    fitShelf() { const f = SC.fit || shelfFit(); L.cam.set(f.cx, f.cy, f.dist); return f; },
    release() { CAMGOAL.on = false; if (WORLD.shelf) aimCamera(STATE); },
    goal: CAMGOAL,
  };
  L.on('shelf', () => {
    if (!CAMGOAL.on) return;
    const g = SC.g; g.fx = CAMGOAL.x; g.fy = CAMGOAL.y; g.dist = CAMGOAL.dist; g.yaw = CAMGOAL.yaw; g.pitch = CAMGOAL.pitch;
    SC.parG[0] = 0; SC.parG[1] = 0;
  }, 'always');

  // night / exposure (1 = normal). Damped toward the goal.
  let expoGoal = 1;
  L.exposure = (v) => { expoGoal = clamp(v, 0.15, 1.6); };
  L.exposureNow = () => PLAY.exposure;
  L.on('frame', (dt) => { PLAY.exposure = damp(PLAY.exposure, expoGoal, 3, dt || 0.016); }, 'always');

  // ───────────── sound ─────────────
  // Uses the page's own synth; silent unless the visitor switched sound on.
  L.sfx = (name) => {
    if (!Sound.on || !Sound.ctx) return;
    if (name === 'pop' || name === 'tick' || name === 'place') return Sound.play(name);
    const ctx = Sound.ctx, t = ctx.currentTime, g = ctx.createGain();
    g.connect(Sound.master);
    const tone = (type, f0, f1, dur, vol, at = 0) => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + at + dur);
      const gg = ctx.createGain(); gg.gain.setValueAtTime(0.0001, t + at); gg.gain.exponentialRampToValueAtTime(vol, t + at + 0.012); gg.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      o.connect(gg); gg.connect(Sound.master); o.start(t + at); o.stop(t + at + dur + 0.02);
    };
    switch (name) {
      case 'jump': tone('square', 300, 720, 0.16, 0.05); break;
      case 'coin': tone('triangle', 988, 988, 0.08, 0.08); tone('triangle', 1318, 1318, 0.22, 0.08, 0.07); break;
      case 'bonk': tone('sine', 180, 60, 0.18, 0.2); break;
      case 'splat': tone('sawtooth', 220, 40, 0.22, 0.06); break;
      case 'squeak': tone('sine', 1200, 1900, 0.09, 0.07); break;
      case 'boing': tone('sine', 140, 520, 0.28, 0.14); break;
      case 'zap': tone('sawtooth', 1600, 200, 0.14, 0.04); break;
      case 'win': [523, 659, 784, 1046].forEach((f, k) => tone('triangle', f, f, 0.22, 0.08, k * 0.09)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, k) => tone('triangle', f, f * 0.98, 0.26, 0.07, k * 0.13)); break;
      default: Sound.play(name);
    }
  };

  // ───────────── props: the five Hi3D models ─────────────
  // The build puts the models in the JSON slot #orbit-props: {"items":[{id,h,data(base64)}]}.
  // (Never write the closing script tag in this file: the page would end the script there.)
  const PROPS = { list: [], byId: new Map(), ready: false };
  const PROP_C = { id: 'prop', walk: 0, ph: 0, h: 1 };
  L.propIds = () => PROPS.list.map((p) => p.id);
  L.prop = (id) => { const p = PROPS.byId.get(id); return p && p.model && p.model.ready ? p.model : null; };
  L.propHeight = (id) => { const p = PROPS.byId.get(id); return p ? p.h : 0; };
  const PM = M4.create();
  // draw a prop: M is a world matrix whose origin is the prop's base centre (y up, +z toward the viewer).
  // The model is already scaled to its catalogue height (about 0.3–0.8 cabinet units).
  L.drawProp = (id, M) => { const m = L.prop(id); if (!m) return false; queueGlb(m, M, PROP_C); return true; };
  L.drawPropAt = (id, x, y, z, yaw = 0, scale = 1, roll = 0, pitch = 0) => { M4.trs(PM, x, y, z, pitch, yaw, roll, scale, scale, scale); return L.drawProp(id, PM); };
  async function loadProps() {
    let slot = null;
    try { const n = document.getElementById('orbit-props'); slot = n ? JSON.parse(n.textContent || 'null') : null; } catch (e) { slot = null; }
    const items = slot && Array.isArray(slot.items) ? slot.items : [];
    if (!items.length || !R.ok) return;
    try { if (!GLB.prog) GLB.prog = glProgram(R.gl, GLB_VS, GLB_FS); } catch (e) { console.warn('[lumen] GLB shader failed', e); return; }
    for (const p of items) {
      const rec = { id: p.id, h: p.h, model: null };
      PROPS.list.push(rec); PROPS.byId.set(p.id, rec);
      try {
        const bin = atob(p.data), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        rec.model = await glbBuild(R.gl, bytes.buffer, p.h);
      } catch (e) { console.warn('[lumen] prop ' + p.id + ' did not load', e); }
    }
    PROPS.ready = true;
    L.emit('propsReady');
  }
  // On the shelf: an item whose id is a prop id is drawn as the Hi3D model on a little round base.
  const BM = M4.create();
  L.on('drawItem', (it, t) => {
    const m = L.prop(it.data.id);
    if (!m) return false;
    EP = it.M;
    gCyl(0, 0.045, 0, 0.33, 0.045, 0.02, 0.94, PAL.white);
    gTor(0, 0.092, 0, 0.295, 0.016, it.c ? it.c.hue : PAL.white, null);
    EP = null;
    M4.trs(BM, 0, 0.09, 0, 0, 0, 0, 1, 1, 1);
    M4.mul(BM, it.M, BM);
    queueGlb(m, BM, PROP_C);
    return true;
  }, 'always');

  // In the galaxy: the props float inside their own bubbles instead of the default toy charm.
  const GM = M4.create();
  L.on('charm', (it, x, y, z, s, rx, ry) => {
    const id = it.data && it.data.id, h = L.propHeight(id);
    if (!h || !L.prop(id)) return false;
    const k = (s * 1.75) / h;
    M4.trs(GM, x, y - s * 0.85, z, rx * 0.5, ry, 0, k, k, k);
    return L.drawProp(id, GM);
  }, 'always');

  // ───────────── felt characters (the original cat and girl) ─────────────
  // make('cat' | 'girl') → a state object; set c.p (feet position), c.fwd (facing), c.s (scale), c.walk (0 stand … 1 walk),
  // advance c.ph for the walk cycle, then draw(c) inside an 'emit' hook.
  const CHM = M4.create();
  L.char = {
    make(id) { const c = makeCompanion(id); c.up = [0, 1, 0]; c.fwd = [1, 0, 0]; c.s = 0.5; return c; },
    draw(c) {
      const pal = compPalettes(compSettings());
      compMatrix(CHM, c);
      const ep = EP;
      if (c.id === 'cat') emitCat(CHM, c, WORLD.t, pal, R.tier >= 2); else emitGirl(CHM, c, WORLD.t, pal, R.tier >= 2);
      EP = ep;
    },
    height: (c) => c.h * c.s,
  };
  // Hide the wandering companions (for example while a game borrows them): L.companions(false)
  // The choice sticks across shelf rebuilds (a rebuild would otherwise switch them back on mid-game).
  let compOff = false;
  L.companions = (on) => { compOff = !on; COMP.on = !!on && compSettings().on !== false; };
  L.on('built', () => { if (compOff) COMP.on = false; }, 'always');
  L.qa.core = { companionsOn: () => !!COMP.on };

  // ───────────── DOM helpers ─────────────
  let layer = null;
  L.layer = () => {
    if (layer) return layer;
    layer = el('div', { class: 'lumen-layer', 'aria-live': 'polite' });
    (document.querySelector('.app') || document.body).append(layer);
    return layer;
  };
  L.el = el;
  // modules bring their own CSS: LUMEN.style('.my-thing { ... }')
  L.style = (css) => { const s = document.createElement('style'); s.textContent = String(css); document.head.append(s); return s; };

  // world-anchored speech bubbles. at: [x,y,z] | item | () => [x,y,z]
  const BUBBLES = [];
  L.say = (at, text, opts = {}) => {
    const node = el('div', { class: 'lumen-say' + (opts.tone ? ' tone-' + opts.tone : '') }, opts.who ? el('strong', { text: opts.who }) : null, el('span', { text }));
    L.layer().append(node);
    const b = { at, node, until: WORLD.t + (opts.ms || 2600) / 1000, w: 0, h: 0, lift: opts.lift || 0 };
    BUBBLES.push(b);
    while (BUBBLES.length > 5) { const old = BUBBLES.shift(); old.node.remove(); }
    requestAnimationFrame(() => node.classList.add('on'));
    return b;
  };
  function bubblePos(b) {
    const a = b.at;
    if (typeof a === 'function') return a();
    if (Array.isArray(a)) return a;
    if (a && a.ctr) return [a.ctr[0], a.ctr[1] + (a.bounds ? a.bounds[1] * (a.scale || 1) * 0.9 : 0.6), a.ctr[2]];
    return null;
  }
  L.on('frame', () => {
    for (let i = BUBBLES.length - 1; i >= 0; i--) {
      const b = BUBBLES[i];
      if (WORLD.t > b.until) { b.node.classList.remove('on'); const n = b.node; setTimeout(() => n.remove(), 300); BUBBLES.splice(i, 1); continue; }
      const p = bubblePos(b), s = p && L.toScreen(p[0], p[1] + b.lift, p[2]);
      if (!s || !s.ok) { b.node.style.visibility = 'hidden'; continue; }
      if (!b.w) { b.w = b.node.offsetWidth || 160; b.h = b.node.offsetHeight || 40; }
      const x = clamp(s.x - b.w / 2, 6, R.cssW - b.w - 6), y = clamp(s.y - b.h - 12, 6, R.cssH - b.h - 6);
      b.node.style.visibility = '';
      b.node.style.setProperty('--tail', clamp(s.x - x, 12, b.w - 12).toFixed(0) + 'px');
      b.node.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    }
  }, 'always');
  L.hush = () => { for (const b of BUBBLES) b.until = 0; };

  // big centre text ("WAVE 2", "GO?"). Returns a promise that resolves when it is gone.
  L.shout = (text, opts = {}) => new Promise((done) => {
    const node = el('div', { class: 'lumen-shout' + (opts.small ? ' small' : '') }, el('span', { text }), opts.sub ? el('em', { text: opts.sub }) : null);
    L.layer().append(node);
    requestAnimationFrame(() => node.classList.add('on'));
    setTimeout(() => { node.classList.remove('on'); node.classList.add('off'); setTimeout(() => { node.remove(); done(); }, 320); }, opts.ms || 1100);
  });

  // one-line rule card (WarioWare style) over a screen rect or the centre. Returns the node.
  L.ruleCard = (text, rect, opts = {}) => {
    const node = el('div', { class: 'lumen-rule' }, el('span', { class: 'lumen-rule-text', text }), opts.sub ? el('em', { text: opts.sub }) : null);
    L.layer().append(node);
    const w = Math.min(340, R.cssW - 24);
    node.style.width = w + 'px';
    const x = rect ? clamp(rect.x + rect.w / 2 - w / 2, 12, R.cssW - w - 12) : (R.cssW - w) / 2;
    const y = rect ? clamp(rect.y - 76, 12, R.cssH - 90) : R.cssH * 0.36;
    node.style.transform = 'translate3d(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px,0)';
    requestAnimationFrame(() => node.classList.add('on'));
    node.close = () => { node.classList.remove('on'); setTimeout(() => node.remove(), 250); };
    return node;
  };

  // a modal glass panel. actions: [[label, fn, main?]]. Returns { node, close }.
  L.panel = ({ eyebrow, title, body, actions = [], wide = false, onClose } = {}) => {
    const back = el('div', { class: 'lumen-modal' });
    const card = el('div', { class: 'lumen-panel glass' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || PLAY_BRAND });
    const close = () => { back.classList.remove('on'); setTimeout(() => back.remove(), 220); document.removeEventListener('keydown', esc, true); if (onClose) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); } };
    // (Element.append turns null into the text "null", so empty parts are filtered out first)
    card.append(...[
      el('button', { class: 'lumen-x', type: 'button', 'aria-label': 'Close', text: '✕', on: { click: close } }),
      eyebrow ? el('p', { class: 'lumen-eyebrow', text: eyebrow }) : null,
      title ? el('h2', { class: 'lumen-title', text: title }) : null,
      body || null,
      actions.length ? el('div', { class: 'btn-row lumen-actions' }, actions.map(([label, fn, main]) => el('button', { class: 'btn' + (main ? ' btn-main' : ''), type: 'button', text: label, on: { click: () => { const keep = fn && fn(close); if (keep !== true) close(); } } }))) : null,
    ].filter(Boolean));
    back.append(card);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    L.layer().append(back);
    document.addEventListener('keydown', esc, true);
    requestAnimationFrame(() => back.classList.add('on'));
    return { node: card, close };
  };

  // pick one of three (roguelike upgrades). options: [{ id, title, text, icon }] → Promise<option>
  L.choose = ({ eyebrow = 'PICK ONE', title = 'Choose an upgrade', options }) => new Promise((done) => {
    let picked = false;
    const grid = el('div', { class: 'lumen-choices' }, options.map((o) => el('button', { class: 'lumen-choice', type: 'button', on: { click: () => { picked = true; p.close(); done(o); } } },
      el('span', { class: 'lumen-choice-icon', text: o.icon || '✦' }), el('strong', { text: o.title }), el('span', { text: o.text || '' }))));
    const p = L.panel({ eyebrow, title, body: grid, wide: true, onClose: () => { if (!picked) done(options[0]); } });
  });

  // ───────────── stickers ─────────────
  // award(id, { name, emoji, color, from }) → true when it is new. Saved on this device only.
  const STICK = { all: L.store.get('stickers', {}) || {} };
  L.stickers = {
    all: () => STICK.all,
    count: () => Object.keys(STICK.all).length,
    has: (id) => !!STICK.all[id],
    award(id, info = {}) {
      if (!/^[a-z0-9-]{1,40}$/.test(id)) return false;
      const fresh = !STICK.all[id];
      if (fresh) { STICK.all[id] = { name: String(info.name || id).slice(0, 40), emoji: String(info.emoji || '✦').slice(0, 4), color: info.color || '#9b72ff', from: String(info.from || '').slice(0, 30), at: Date.now() }; L.store.set('stickers', STICK.all); }
      slap(STICK.all[id], fresh);
      L.emit('sticker', id, fresh);
      syncArcadeButton();
      return fresh;
    },
    node(s, small) { return el('span', { class: 'lumen-sticker' + (small ? ' small' : ''), title: s.name, style: { '--c': s.color } }, el('b', { text: s.emoji }), small ? null : el('i', { text: s.name })); },
  };
  function slap(s, fresh) {
    const node = el('div', { class: 'lumen-slap' + (fresh ? '' : ' again') }, L.stickers.node(s), el('em', { text: fresh ? 'New sticker' : 'Already got this one. Greedy.' }));
    L.layer().append(node);
    requestAnimationFrame(() => node.classList.add('on'));
    L.sfx(fresh ? 'coin' : 'tick');
    setTimeout(() => { node.classList.add('off'); setTimeout(() => node.remove(), 400); }, fresh ? 2200 : 1500);
  }

  // ───────────── snapshot of the 3D view (for result cards) ─────────────
  // Renders one frame and copies it in the same task (the WebGL buffer is not preserved).
  L.snap = (w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    if (!R.ok) return c;
    try {
      renderFrame(STATE, 0);
      const src = R.canvas, sw = src.width, sh = src.height, a = w / h;
      let cw = sw, ch = sw / a; if (ch > sh) { ch = sh; cw = sh * a; }
      c.getContext('2d').drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h);
    } catch (e) { console.warn('[lumen] snapshot failed', e); }
    return c;
  };

  // ───────────── result card (reuses the page's poster dialog) ─────────────
  // card({ game, title, score, unit, verdict, stats: [[label, value]], stickers: [ids], replay, site })
  const SITE = (() => { try { const u = new URL(location.href); return /^https?:$/.test(u.protocol) && !/^(127\.|localhost)/.test(u.hostname) ? u.origin + u.pathname : ''; } catch (e) { return ''; } })();
  L.siteUrl = () => SITE;
  function cardCanvas(o, shot) {
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#8fb4ff'); bg.addColorStop(0.42, '#c9c2ff'); bg.addColorStop(0.78, '#ffd3df'); bg.addColorStop(1, '#fff0d6');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const rnd = rng(hashStr(String(o.game) + String(o.score)));
    for (let k = 0; k < 60; k++) { g.fillStyle = ['#FF9A76', '#FF78B4', '#9F86FF', '#55A8FF', '#FFC83D'][k % 5] + '55'; g.beginPath(); g.arc(rnd() * W, rnd() * H, 1.5 + rnd() * 4, 0, TAU); g.fill(); }
    const F = (w, px) => w + ' ' + px + 'px ' + HAND;
    // the room, as a framed photo
    const px = 70, py = 150, pw = W - 140, ph = 610;
    g.save(); g.shadowColor = 'rgba(70,50,150,.25)'; g.shadowBlur = 40; g.shadowOffsetY = 16;
    g.fillStyle = '#fff'; roundRect(g, px - 14, py - 14, pw + 28, ph + 28, 34); g.fill(); g.restore();
    g.save(); roundRect(g, px, py, pw, ph, 24); g.clip();
    if (shot) g.drawImage(shot, px, py, pw, ph); else { g.fillStyle = '#e4dcff'; g.fillRect(px, py, pw, ph); }
    g.restore();
    // the emoji grid (daily rounds and games that report one) sits on the photo's bottom-left corner like a label
    if (o.grid) {
      const grid = String(o.grid), max = pw - 96;
      g.save(); g.textBaseline = 'middle';
      let fs = 44; g.font = fs + 'px sans-serif';
      const w0 = g.measureText(grid).width;
      if (w0 > max) { fs = Math.max(20, Math.floor(fs * max / w0)); g.font = fs + 'px sans-serif'; }
      const gw = Math.min(g.measureText(grid).width, max), gh = fs + 28, gx = px + 28, gy = py + ph - 28 - gh;
      g.fillStyle = 'rgba(255,255,255,.92)'; roundRect(g, gx, gy, gw + 48, gh, gh / 2); g.fill();
      g.fillStyle = '#1d1d2b'; g.fillText(grid, gx + 24, gy + gh / 2 + 2);
      g.restore();
      if (LASTCARD) LASTCARD.gridDrawn = grid;
    }
    g.fillStyle = '#6a4cff'; g.font = F(800, 30); g.fillText(fitLine(g, PLAY_BRAND + ' · ' + (o.daily ? 'DAILY #' + o.daily.n + ' · ' : '') + String(o.game || 'Arcade').toUpperCase(), o.newBest ? W - 144 - 250 : W - 144), 72, 100);
    if (o.newBest) {   // a pink ribbon in the top-right corner, so the game keeps all three of its stats
      const label = 'NEW BEST', bw = 236, bx = W - 72 - bw, by = 54;
      g.save(); g.translate(bx + bw / 2, by + 32); g.rotate(0.04);
      g.fillStyle = '#FF4F8B'; roundRect(g, -bw / 2, -32, bw, 64, 32); g.fill();
      g.fillStyle = '#fff'; g.font = F(900, 32); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★ ' + label, 0, 2);
      g.restore(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
    // score
    let y = py + ph + 110;
    g.fillStyle = '#1d1d2b'; g.font = F(900, 120);
    const score = String(o.score === undefined ? '' : o.score);
    g.fillText(score, 72, y);
    const sw = g.measureText(score).width;
    if (o.unit) { g.fillStyle = '#66667f'; g.font = F(700, 40); g.fillText(o.unit, 72 + sw + 18, y); }
    y += 70;
    // the title is the joke: up to two lines, shrinking the type before anything gets cut
    g.fillStyle = '#1d1d2b';
    let tsize = 46, tl = [];
    for (; tsize >= 34; tsize -= 4) { g.font = F(800, tsize); tl = wrapCard(g, o.title || '', W - 144); if (tl.length <= 2) break; }
    if (tl.length > 2) tl = [tl[0], fitLine(g, tl.slice(1).join(' '), W - 144)];
    tl.forEach((line, k) => { if (k) y += tsize + 8; g.fillText(line, 72, y); });
    if (o.verdict) {
      y += 56; g.fillStyle = '#44445c'; g.font = F(500, 34);
      const vl = wrapCard(g, o.verdict, W - 144), room = tl.length > 1 ? 1 : 2;
      (vl.length > room ? [...vl.slice(0, room - 1), fitLine(g, vl.slice(room - 1).join(' '), W - 144)] : vl).forEach((line) => { g.fillText(line, 72, y); y += 44; });
    }
    // stats chips
    const stats = (o.stats || []).slice(0, 3);
    let sx = 72; const sy = H - 268;
    for (const [label, value] of stats) {
      g.font = F(900, 40); const vw = g.measureText(String(value)).width; g.font = F(600, 24); const lw = g.measureText(String(label)).width;
      const bw = Math.max(vw, lw) + 48;
      if (sx + bw > W - 72) break;
      g.fillStyle = 'rgba(255,255,255,.82)'; roundRect(g, sx, sy, bw, 108, 24); g.fill();
      g.fillStyle = '#6a4cff'; g.font = F(900, 40); g.fillText(String(value), sx + 24, sy + 52);
      g.fillStyle = '#66667f'; g.font = F(600, 24); g.fillText(String(label), sx + 24, sy + 88);
      sx += bw + 16;
    }
    // stickers earned this run
    const st = (o.stickers || []).map((id) => STICK.all[id]).filter(Boolean).slice(0, 4);
    st.forEach((s, k) => {
      const cx = W - 120 - k * 112, cy = py + ph + 40;
      g.save(); g.translate(cx, cy); g.rotate((k % 2 ? 1 : -1) * 0.14);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill();
      g.fillStyle = s.color || '#9b72ff'; g.beginPath(); g.arc(0, 0, 42, 0, TAU); g.fill();
      g.font = '44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.emoji, 0, 2);
      g.restore();
    });
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const site = o.site || SITE;
    g.fillStyle = '#6a4cff'; g.font = F(800, 28); g.fillText('Your life, on a shelf. It does not sit still.', 72, H - 70);
    if (site && drawQr(g, site, W - 72 - 150, H - 72 - 150 - 40, 150)) { g.fillStyle = '#66667f'; g.font = F(600, 22); g.fillText(fitLine(g, site.replace(/^https?:\/\//, ''), 520), 72, H - 110); }
    else { g.fillStyle = '#66667f'; g.font = F(600, 22); g.fillText(PLAY_BRAND + ' · fictional demo content', 72, H - 110); }
    return c;
  }
  function wrapCard(g, text, max) {
    const words = String(text).split(/\s+/), out = []; let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    return out;
  }
  L.cardCanvas = (o) => cardCanvas(o, L.snap(940, 610));
  L.postText = (o) => {
    const site = o.site || SITE;
    return [o.post || ((o.title || 'I played ' + PLAY_BRAND) + (o.score !== undefined ? ' · ' + o.score + (o.unit ? ' ' + o.unit : '') : '')), site, PLAY_TAG].filter(Boolean).join('\n');
  };
  L.card = (o) => {
    const shot = L.snap(940, 610);               // take it now, while the final moment is still on screen
    openImageDialog({ title: o.dialogTitle || 'Your result card', eyebrow: PLAY_BRAND + ' · ' + String(o.game || 'ARCADE').toUpperCase(), make: async () => cardCanvas(o, shot), filename: PLAY_FILE_BRAND + '-' + String(o.game || 'arcade').replace(/[^A-Za-z0-9]+/g, '-') + '.png',
      note: 'The image is made in your browser. Nothing is uploaded.' }).then(() => {
      const body = $('#recapBody');
      if (!body) return;
      const d = $('#recapDialog');
      const again = () => { if (d && d.open) d.close(); o.replay(); };
      const row = el('div', { class: 'btn-row lumen-card-row' },
        o.replay ? el('button', { class: 'btn btn-main lumen-again', type: 'button', text: 'Again (R)', on: { click: again } }) : null,
        el('button', { class: 'btn', type: 'button', text: 'Copy post text', on: { click: async () => { try { await navigator.clipboard.writeText(L.postText(o)); toast('Copied. Go be insufferable about it.'); } catch (e) { toast('Copy did not work here. Long-press to copy instead.'); } } } }),
        typeof navigator.share === 'function' ? el('button', { class: 'btn', type: 'button', text: 'Share', on: { click: async () => { try { await navigator.share({ title: PLAY_BRAND, text: L.postText(o) }); } catch (e) { /* cancelled */ } } } }) : null,
        el('button', { class: 'btn', type: 'button', text: 'Back to the room', on: { click: () => { if (d && d.open) d.close(); } } }));
      body.append(row);
      if (o.post) body.append(el('pre', { class: 'lumen-post-preview', text: L.postText(o) }));
      // R plays again while the card is open
      if (o.replay && d) {
        const onR = (e) => { if (!d.open) { document.removeEventListener('keydown', onR, true); return; } if (e.key === 'r' || e.key === 'R') { e.preventDefault(); e.stopImmediatePropagation(); document.removeEventListener('keydown', onR, true); again(); } };
        document.addEventListener('keydown', onR, true);
        d.addEventListener('close', () => document.removeEventListener('keydown', onR, true), { once: true });
      }
    });
  };

  // ───────────── arcade shell ─────────────
  // register({ id, name, line, icon, color, unit, better: 'high'|'low', start(api), stop() })
  // api: { hud(fields), shout, say, end(result), quit(), paused() , bestScore }
  const GAMES = [];
  const RUN = { game: null, paused: false, hud: null, input: null, keys: null, ended: false };
  let LASTCARD = null;                          // QA: the stats and ribbon of the last result card
  L.qa.core.lastCard = () => LASTCARD;
  L.arcade = { games: GAMES, run: RUN };
  L.arcade.register = (g) => {
    if (!g || !/^[a-z0-9-]{2,24}$/.test(g.id) || typeof g.start !== 'function') throw new Error('arcade.register: needs id and start()');
    GAMES.push({ better: 'high', unit: 'pts', icon: '🕹', color: '#9b72ff', ...g });
    syncArcadeButton();
  };
  L.arcade.best = (id) => L.store.get('best.' + id, null);
  // → { better: a new best was saved, first: there was no best before }
  function saveBest(g, score) {
    if (typeof score !== 'number' || !isFinite(score)) return { better: false, first: false };
    const old = L.arcade.best(g.id);
    const better = old === null || (g.better === 'low' ? score < old : score > old);
    if (better) L.store.set('best.' + g.id, score);
    return { better, first: old === null };
  }
  function pointerXY(e) { const r = R.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function makeInput() {
    const node = el('div', { class: 'lumen-input', 'aria-hidden': 'true' });
    const send = (type) => (e) => {
      if (!RUN.game || RUN.paused) return;
      if (type === 'down') { try { node.setPointerCapture(e.pointerId); } catch (err) { /* fine */ } }
      const [x, y] = pointerXY(e);
      L.emit('pointer', type, x, y, e);
      e.preventDefault();
    };
    node.addEventListener('pointerdown', send('down'));
    node.addEventListener('pointermove', send('move'));
    node.addEventListener('pointerup', send('up'));
    node.addEventListener('pointercancel', send('cancel'));
    node.addEventListener('contextmenu', (e) => e.preventDefault());
    return node;
  }
  function onKey(e) {
    if (!RUN.game) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (document.querySelector('.lumen-modal') || ($('#recapDialog') && $('#recapDialog').open)) return;   // a panel is up: let it have the keys
    if (e.type === 'keydown' && e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); togglePause(); return; }
    if (RUN.paused) return;
    L.emit('key', e.type === 'keydown' ? 'down' : 'up', e.key, e);
    e.stopImmediatePropagation();
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) e.preventDefault();
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  function makeHud(g) {
    const fields = el('div', { class: 'lumen-hud-fields' });
    const hud = el('div', { class: 'lumen-hud' },
      el('div', { class: 'lumen-hud-name glass' }, el('span', { class: 'lumen-hud-icon', text: g.icon }), el('strong', { text: g.name }), fields),
      el('div', { class: 'lumen-hud-btns' },
        el('button', { class: 'pill glass', type: 'button', text: 'Pause', on: { click: () => togglePause() } }),
        el('button', { class: 'pill glass', type: 'button', text: 'Quit', on: { click: () => L.arcade.quit() } })));
    hud.fields = fields;
    return hud;
  }
  function setHud(obj) {
    if (!RUN.hud) return;
    const f = RUN.hud.fields; clear(f);
    for (const [k, v] of Object.entries(obj || {})) f.append(el('span', { class: 'lumen-hud-f' }, el('i', { text: k }), el('b', { text: String(v) })));
  }
  function togglePause() {
    if (!RUN.game || RUN.ended) return;
    RUN.paused = !RUN.paused;
    PLAY.busy = RUN.paused;
    document.body.classList.toggle('lumen-paused', RUN.paused);
    if (RUN.paused) {
      L.panel({ eyebrow: 'PAUSED', title: 'The dust bunnies are also on break.', actions: [['Resume', () => {}, true], ['Quit', () => { RUN.paused = false; PLAY.busy = false; L.arcade.quit(); }]],
        onClose: () => { if (RUN.paused) { RUN.paused = false; PLAY.busy = false; document.body.classList.remove('lumen-paused'); } } });
    }
  }
  L.arcade.play = (id, opts = {}) => {
    const g = GAMES.find((x) => x.id === id);
    if (!g || !R.ok) return false;
    if (RUN.game) L.arcade.quit(true);
    RUN.daily = opts.daily && g.daily ? { n: L.daily.number(), seed: L.daily.seed(g.id), date: L.daily.date() } : null;
    // leave whatever the visitor was doing
    stopTour();
    if (SCENE.name !== 'shelf') setScene('shelf', { silent: true, snap: true });
    if (STATE.mode !== 'overview') goOverview();
    closeCard();
    L.hush();
    RUN.game = g; RUN.paused = false; RUN.ended = false;
    L.active = g.id;
    document.body.classList.add('lumen-game', 'lumen-game-' + g.id);
    RUN.input = makeInput(); RUN.hud = makeHud(g);
    L.layer().append(RUN.input, RUN.hud);
    const api = {
      hud: setHud,
      shout: L.shout,
      say: L.say,
      daily: RUN.daily,                         // { n, seed, date } in a daily round, otherwise null: use daily.seed for your RNG
      bestScore: L.arcade.best(g.id),
      paused: () => RUN.paused,
      quit: () => L.arcade.quit(),
      end: (res) => finish(g, res || {}),
    };
    try { g.start(api); } catch (e) { console.error('[lumen] ' + g.id + ' failed to start', e); L.arcade.quit(); return false; }
    L.emit('gameStart', g.id);
    return true;
  };
  function teardown() {
    const g = RUN.game;
    if (!g) return;
    try { if (g.stop) g.stop(); } catch (e) { console.error('[lumen] ' + g.id + ' failed to stop', e); }
    document.body.classList.remove('lumen-game', 'lumen-game-' + g.id, 'lumen-paused');
    if (RUN.input) RUN.input.remove();
    if (RUN.hud) RUN.hud.remove();
    RUN.input = RUN.hud = null; RUN.game = null; RUN.paused = false; PLAY.busy = false;
    L.active = null;
    L.exposure(1);
    L.cam.release();
    L.companions(true);
    L.hush();
    L.emit('gameEnd', g.id);
  }
  L.arcade.quit = () => teardown();
  function finish(g, res) {
    if (RUN.ended || RUN.game !== g) return;
    RUN.ended = true;
    const sb = saveBest(g, res.score);
    L.sfx(res.won === false ? 'lose' : 'win');
    const daily = RUN.daily;
    if (daily) L.daily.record(g.id, res);
    // the game's own stats (up to 3) stay as they are; beating an earlier best adds a NEW BEST ribbon instead
    const card = { game: g.name, unit: res.unit || g.unit, ...res, best: sb.better, newBest: sb.better && !sb.first, daily, replay: () => L.arcade.play(g.id, daily ? {} : {}) };
    if (daily) card.post = L.daily.share(g, res);
    LASTCARD = { game: g.id, stats: (card.stats || []).map((s) => s.slice()), newBest: card.newBest, grid: card.grid || '', gridDrawn: '' };
    // let the last frame breathe, then tear down and show the card
    setTimeout(() => { L.card(card); teardown(); }, res.delay === undefined ? 900 : res.delay);
  }

  // the Arcade button in the toolbar + the arcade panel
  let arcadeBtn = null;
  function syncArcadeButton() {
    if (!arcadeBtn) return;
    const n = L.stickers.count();
    arcadeBtn.querySelector('.lumen-badge').textContent = n ? String(n) : '';
    arcadeBtn.querySelector('.lumen-badge').hidden = !n;
  }
  L.arcade.open = () => {
    const go = (id, opts) => { p.close(); setTimeout(() => L.arcade.play(id, opts), 60); };
    const tiles = el('div', { class: 'lumen-games' }, GAMES.map((g) => {
      const best = L.arcade.best(g.id), today = g.daily ? L.daily.result(g.id) : null, streak = g.daily ? L.daily.streak(g.id) : 0;
      return el('div', { class: 'lumen-game-tile', style: { '--c': g.color }, 'data-game': g.id, on: { click: () => go(g.id) } },
        el('span', { class: 'lumen-game-icon', text: g.icon }),
        el('strong', { text: g.name }),
        el('span', { class: 'lumen-game-line', text: g.line || '' }),
        el('span', { class: 'lumen-game-best', text: best === null ? 'Not played yet' : 'Best: ' + best + ' ' + (g.unit || '') }),
        el('span', { class: 'lumen-tile-btns' },
          el('button', { class: 'btn btn-main', type: 'button', text: 'Play', on: { click: (e) => { e.stopPropagation(); go(g.id); } } }),
          g.daily ? el('button', { class: 'btn lumen-daily-btn', type: 'button', 'data-daily': g.id, text: 'Daily #' + L.daily.number() + (today ? ' ✓' : '') + (streak > 1 ? ' · ' + streak + '🔥' : ''), on: { click: (e) => { e.stopPropagation(); go(g.id, { daily: true }); } } }) : null));
    }));
    const all = Object.values(STICK.all);
    const book = el('div', { class: 'lumen-book' },
      el('p', { class: 'lumen-eyebrow', text: 'STICKER BOOK · ' + all.length }),
      all.length ? el('div', { class: 'lumen-book-row' }, all.slice(-24).map((s) => L.stickers.node(s, true))) : el('p', { class: 'note', text: 'No stickers yet. Win a cubby game or an arcade round.' }));
    const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
    const n = GAMES.length, many = (NUM[n] || String(n)) + ' tiny game' + (n === 1 ? '' : 's') + ' starring your stuff.';
    const p = L.panel({ eyebrow: PLAY_BRAND + ' ARCADE', title: many, body: el('div', {}, GAMES.length ? tiles : el('p', { class: 'note', text: 'The arcade is still being plugged in.' }), book), wide: true });
    L.emit('arcadeOpen', p);
    return p;
  };
  function addArcadeButton() {
    const tools = $('#tools');
    if (!tools || arcadeBtn) return;
    arcadeBtn = el('button', { class: 'pill glass lumen-arcade-btn', id: 'btnArcade', type: 'button', 'aria-label': 'Arcade', on: { click: () => L.arcade.open() } },
      el('span', { class: 'lumen-joy', 'aria-hidden': 'true', text: '🕹' }), el('span', { text: 'Arcade' }), el('span', { class: 'lumen-badge', hidden: true }));
    const after = $('#btnScene');
    if (after && after.nextSibling) tools.insertBefore(arcadeBtn, after.nextSibling); else tools.append(arcadeBtn);
    syncArcadeButton();
  }

  // ───────────── module APIs ─────────────
  // Modules publish small public APIs here so others (and core) can call them without reaching into each other:
  // L.api.tempers = { stage(), actNow() }, L.api.micro = { demo() }, …  Always check before calling: L.api.x && L.api.x.y && L.api.x.y()
  L.api = {};

  // ───────────── settings (one place for every on/off) ─────────────
  const SET_DEF = { music: true, sound: true, cubbyGames: true, troublemakers: true };
  const SET_TXT = {
    music: ['Music', 'On. The room hums.', 'Off. The room sulks quietly.'],
    sound: ['Sound effects', 'On. Everything goes boop.', 'Off. Boops are imaginary now.'],
    cubbyGames: ['Cubby games', 'On. Some cubbies make you earn it.', 'Off. Cubbies open politely.'],
    troublemakers: ['Troublemakers', 'On. Things move when you look away.', 'Off. Everyone behaves. It is eerie.'],
  };
  L.settings = {
    get(k) { if (k === 'cubbyGames') return !L.store.get('micro.off', false); const v = L.store.get('set.' + k, null); return v === null ? !!SET_DEF[k] : !!v; },
    set(k, v) { if (k === 'cubbyGames') L.store.set('micro.off', !v); else L.store.set('set.' + k, !!v); L.emit('settings', k, !!v); applyAudio(); },
    calm(on) { L.settings.set('cubbyGames', !on); L.settings.set('troublemakers', !on); },   // "Just let me look"
    rows() {
      return el('div', { class: 'lumen-settings' }, Object.keys(SET_TXT).map((k) => {
        const row = el('div', { class: 'lumen-set-row', 'data-set': k });
        const paint = () => {
          const on = L.settings.get(k), t = SET_TXT[k];
          clear(row);
          row.append(el('span', { class: 'lumen-set-txt' }, el('strong', { text: t[0] }), el('em', { text: on ? t[1] : t[2] })),
            el('button', { class: 'btn lumen-set-btn' + (on ? '' : ' btn-main'), type: 'button', 'aria-pressed': String(on), text: on ? 'Turn off' : 'Turn on', on: { click: () => { L.settings.set(k, !L.settings.get(k)); paint(); } } }));
        };
        paint();
        return row;
      }));
    },
  };

  // ───────────── music and sound start on their own ─────────────
  // Browsers only allow sound after the visitor's first tap, click or key, so it starts on that first gesture
  // (closing the welcome card counts). If the visitor switches music or sound off, that choice is remembered.
  let gestured = false;
  function applyAudio() {
    if (!gestured) return;
    if (BGM.el) {
      const on = L.settings.get('music'), btn = $('#btnMusic');
      if (on && BGM.el.paused) BGM.el.play().then(() => btn && btn.setAttribute('aria-pressed', 'true')).catch(() => {});
      else if (!on && !BGM.el.paused) { BGM.el.pause(); if (btn) btn.setAttribute('aria-pressed', 'false'); }
    }
    const s = L.settings.get('sound');
    if (s !== !!Sound.on) { try { Sound.toggle(); } catch (e) { /* no audio here */ } }
    else if (s && Sound.ctx && Sound.ctx.state === 'suspended') Sound.ctx.resume().catch(() => {});
  }
  function onGesture(e) {
    if (gestured) return;
    // the visitor's own click on the music or sound button decides by itself
    if (e && e.target && e.target.closest && e.target.closest('#btnMusic, #btnSound')) { gestured = true; return; }
    gestured = true;
    for (const ev of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(ev, onGesture, true);
    setTimeout(applyAudio, 0);
  }
  function wireAudio() {
    for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, onGesture, true);
    const mb = $('#btnMusic'), sb = $('#btnSound');
    if (mb) mb.addEventListener('click', () => { gestured = true; L.store.set('set.music', !!(BGM.el && BGM.el.paused)); }, true);   // paused now → the page is about to start it
    if (sb) sb.addEventListener('click', () => { gestured = true; L.store.set('set.sound', !Sound.on); }, true);
    // some browsers allow sound right away (for example a file the visitor opened before): try once, quietly
    setTimeout(() => { if (!gestured && BGM.el && L.settings.get('music')) BGM.el.play().then(() => { const b = $('#btnMusic'); if (b) b.setAttribute('aria-pressed', 'true'); }).catch(() => {}); }, 600);
  }
  L.qa.audio = { state: () => ({ gestured, music: !!(BGM.el && !BGM.el.paused), musicSrc: !!(BGM.el && BGM.el.src), sound: !!Sound.on, want: { music: L.settings.get('music'), sound: L.settings.get('sound') } }) };

  // ───────────── daily rounds (everyone gets the same one today) ─────────────
  const DAY0 = Date.UTC(2026, 11, 1);                                      // Daily #1 = 1 Dec 2026
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  L.daily = {
    date: () => ymd(new Date()),
    number() { const d = new Date(); return Math.max(1, Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAY0) / 86400000) + 1); },
    seed: (id) => hashStr('lumen-daily:' + id + ':' + ymd(new Date())),
    result: (id) => L.store.get('daily.' + id + '.' + ymd(new Date()), null),
    streak(id) { const s = L.store.get('daily.streak.' + id, null); if (!s) return 0; const y = new Date(); y.setDate(y.getDate() - 1); return s.last === ymd(new Date()) || s.last === ymd(y) ? s.n : 0; },
    record(id, res) {
      const today = ymd(new Date()), first = !L.daily.result(id);
      L.store.set('daily.' + id + '.' + today, { score: res.score, won: res.won !== false, grid: res.grid || '' });
      if (first) { const y = new Date(); y.setDate(y.getDate() - 1); const s = L.store.get('daily.streak.' + id, null); L.store.set('daily.streak.' + id, { last: today, n: s && s.last === ymd(y) ? s.n + 1 : 1 }); }
    },
    // the text people paste on X: game, number, an emoji row (res.grid), one line
    share(g, res) {
      const streak = L.daily.streak(g.id);
      return [PLAY_BRAND + ' Daily #' + L.daily.number() + ' · ' + g.name, res.grid || '', (res.title || '') + (res.score !== undefined ? ' (' + res.score + (res.unit || g.unit ? ' ' + (res.unit || g.unit) : '') + ')' : ''), streak > 1 ? 'Streak: ' + streak + ' days' : ''].filter(Boolean).join('\n');
    },
  };

  // ───────────── the "⋯" menu: settings everywhere, plus the crowded buttons on phones ─────────────
  const MORE_ACTIONS = [['#btnSheet', 'Reader view'], ['#btnTour', 'Auto tour'], ['#btnTimeline', 'Memory timeline'], ['#btnStudio', 'Edit'], ['#btnExport', 'Save offline']];

  // ───────────── module buttons: a pill in the toolbar on desktop, a button in the ⋯ menu on phones ─────────────
  // L.tools.add({ id: 'btnShelfie', icon: '📷', label: 'Shelfie', aria: 'Photo mode', run() { … } })
  const TOOLS = [];
  function placeTool(o) {
    const tools = $('#tools');
    if (!tools) return;
    let b = $('#' + o.id);
    if (!b) {
      b = el('button', { class: 'pill glass lumen-tool-btn', id: o.id, type: 'button', 'aria-label': o.aria || o.label, 'data-tool': o.id, on: { click: () => o.run() } },
        el('span', { class: 'lumen-joy', 'aria-hidden': 'true', text: o.icon || '' }), el('span', { text: o.label }));
    }
    const more = $('#btnMore');
    if (more) tools.insertBefore(b, more); else if (!b.parentNode) tools.append(b);
  }
  L.tools = {
    add(o) {
      if (!o || !o.id || typeof o.run !== 'function' || TOOLS.some((x) => x.id === o.id)) return null;
      TOOLS.push(o);
      placeTool(o);
      return o;
    },
    list: () => TOOLS.map((o) => o.id),
  };
  // the code is MIT licensed: the notice travels inside every copy of the page and can be read from the ⋯ menu
  const LICENSE = 'MIT License\n\nCopyright (c) 2026 diexiewang-del\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n';
  L.license = () => LICENSE;
  L.more = () => {
    const phone = chromeMode() === 'phone';
    const acts = phone ? MORE_ACTIONS.filter(([sel]) => { const b = $(sel); return b && !b.hidden; }).concat(TOOLS.map((o) => ['#' + o.id, (o.icon ? o.icon + ' ' : '') + o.label])) : [];
    const readLicense = () => { p.close(); setTimeout(() => L.panel({ eyebrow: PLAY_BRAND, title: 'MIT License', body: el('pre', { class: 'lumen-license-text', text: LICENSE }) }), 80); };
    const p = L.panel({ eyebrow: PLAY_BRAND, title: 'Settings, mostly.', body: el('div', {},
      acts.length ? el('div', { class: 'btn-row lumen-more-acts' }, acts.map(([sel, label]) => el('button', { class: 'btn', type: 'button', text: label, on: { click: () => { p.close(); setTimeout(() => { const b = $(sel); if (b) b.click(); }, 80); } } }))) : null,
      L.settings.rows(),
      el('p', { class: 'lumen-license' }, 'Made with five Hi3D models. The code is MIT licensed. ',
        el('button', { class: 'lumen-linkbtn', type: 'button', text: 'Read the license', on: { click: readLicense } }))) });
    return p;
  };
  function addMoreButton() {
    const tools = $('#tools');
    if (!tools || $('#btnMore')) return;
    tools.append(el('button', { class: 'pill pill-round glass lumen-more-btn', id: 'btnMore', type: 'button', 'aria-label': 'More and settings', text: '⋯', on: { click: () => L.more() } }));
  }

  // ───────────── first visit: something misbehaves right away ─────────────
  // When the welcome card is gone, the key hops out and the camera leans in on the five Hi3D models for a moment.
  // (QA runs skip it unless the step file sets window.__lumenStage = true, so camera-sensitive checks stay stable)
  const STAGE = { done: false, since: -1, camAt: -1 };
  const firstThisSession = () => { try { return !sessionStorage.getItem('lumen.staged'); } catch (e) { return true; } };
  L.qa.stage = { state: () => ({ ...STAGE }) };
  L.on('frame', () => {
    if (STAGE.done && STAGE.camAt < 0) return;
    if (QA && !window.__lumenStage) { STAGE.done = true; return; }
    const ob = $('#onboard'), welcome = ob && !ob.hidden;
    if (welcome || !L.calm() || STATE.mode !== 'overview') { STAGE.since = -1; return; }
    if (STAGE.since < 0) STAGE.since = WORLD.t;
    if (!STAGE.done && WORLD.t - STAGE.since > 1.6) {
      STAGE.done = true;
      if (!firstThisSession() || !L.settings.get('troublemakers')) return;
      try { sessionStorage.setItem('lumen.staged', '1'); } catch (e) { /* private mode */ }
      const key = L.itemById('prop-key');
      if (key && key.cell) { L.cam.set(key.cell.cx + SH.PX * 0.5, key.cell.yf + SH.H * 0.55, Math.max(7.5, (SC.fit ? SC.fit.dist : 14) * 0.5)); STAGE.camAt = WORLD.t; }
      if (L.api.tempers && L.api.tempers.stage) L.api.tempers.stage();
    }
    if (STAGE.camAt >= 0 && WORLD.t - STAGE.camAt > 3.2) { STAGE.camAt = -1; L.cam.release(); }
  }, 'room');

  // ───────────── the spare cubby is now a tiny arcade machine ─────────────
  let arcadeCell = null;
  L.on('built', () => { arcadeCell = null; }, 'always');
  L.on('drawCell', (c, t) => {
    if (c.kind !== 'spare') return false;
    if (!arcadeCell) arcadeCell = c;
    if (c !== arcadeCell) return false;
    const { box, sph, cyl, C, NONE, MATTE } = L.g, glow = L.g.glow;
    const x = c.cx, y = c.yf, z = 0.42, bob = ENV.reduced ? 0 : Math.sin(t * 2.2) * 0.012;
    EP = null;
    box(x, y + 0.34, z, 0.28, 0.34, 0.24, 0.06, C('#9F86FF', 0.7));                       // body
    box(x, y + 0.86, z - 0.02, 0.3, 0.2, 0.22, 0.07, C('#FF6FA8', 0.7));                  // top
    box(x, y + 0.82, z + 0.215, 0.2, 0.13, 0.01, 0.02, C('#1d1d2b', 0.4), NONE, glow(0.9 + 0.4 * Math.abs(Math.sin(t * 1.7))));   // glowing screen
    box(x, y + 0.5, z + 0.25, 0.26, 0.06, 0.05, 0.03, C('#FFF7E8', 0.5), NONE, MATTE);   // control panel
    cyl(x - 0.1, y + 0.6 + bob, z + 0.26, 0.022, 0.06, 0.01, 1, C('#55A8FF', 0.6));       // joystick
    sph(x - 0.1, y + 0.67 + bob, z + 0.26, 0.04, 0.04, 0.04, C('#FFC83D', 0.9));
    sph(x + 0.06, y + 0.57, z + 0.29, 0.03, 0.02, 0.03, C('#FF6FA8', 0.9), NONE, glow(0.6));
    sph(x + 0.14, y + 0.57, z + 0.29, 0.03, 0.02, 0.03, C('#4FCFA6', 0.9), NONE, glow(0.6));
    cyl(x, y + 0.02, z, 0.3, 0.02, 0.01, 1, PAL.white);
    return true;
  }, 'always');
  L.on('tap', (x, y, scene) => {
    if (scene !== 'shelf' || STATE.mode === 'item' || !arcadeCell) return false;
    const p = shelfPick(x, y, STATE);
    if (p && p.kind === 'spare' && p.cell === arcadeCell) { L.sfx('pop'); L.arcade.open(); return true; }
    return false;
  }, 'room');

  // ───────────── page overlays cover the room ─────────────
  // Reader view, the memory timeline and the gift stop the engine's frame loop, so frame hooks stop too and the
  // play layer's floating room UI (bubbles, cubby badges, the troublemaker pill and ring) would freeze on top of
  // the page and catch its clicks. A tiny loop of its own marks the body while a page covers the stage; CSS hides
  // that UI (panels and sticker toasts stay). The frame hooks put everything back once the room shows again.
  const coveredNow = () => !!(STATE.sheet || STATE.timeline || STATE.studio || GIFT_OPEN.v || ($('#wizard') && !$('#wizard').hidden));
  let covered = false;
  const watchCover = () => {
    const c = coveredNow();
    if (c !== covered) { covered = c; document.body.classList.toggle('lumen-covered', c); }
    requestAnimationFrame(watchCover);
  };
  L.qa.core.covered = () => covered;

  // ───────────── small fixes to the page's own screens (no engine change) ─────────────
  // 1. The memory timeline opens at the top every time: remember where the reader was and go back there.
  // 2. The capsule machine on its own showed two "Close" buttons, and the only way to start was the unlabelled
  //    knob: hide the second Close and add a plain "Turn the knob" button next to the first.
  function pageFixes() {
    const tl = $('#timeline');
    if (tl) {
      let top = 0, restoring = false;
      // the page resets scrollTop to 0 on every open (and fires a scroll event for it): ignore scrolls while we
      // put the reader back
      tl.addEventListener('scroll', () => { if (!tl.hidden && !restoring) top = tl.scrollTop; }, { passive: true });
      new MutationObserver(() => {
        if (tl.hidden || !top) return;
        restoring = true;
        const want = top;
        // the page has already built the list and reset it to the top, so put the reader back now, before the next
        // paint (no visible jump, and no wait for a frame); once more on the next frame in case the layout moved
        tl.scrollTop = want;
        requestAnimationFrame(() => { tl.scrollTop = want; setTimeout(() => { restoring = false; }, 120); });
      }).observe(tl, { attributes: true, attributeFilter: ['hidden'] });
      L.qa.core.timelineTop = () => top;
    }
    const gift = $('#gift');
    if (gift) {
      const fix = () => {
        const acts = gift.querySelector('.gacha-actions'), knob = gift.querySelector('.gacha-knob');
        if (!acts || !knob) return;
        const close = acts.querySelector('.btn'), skip = gift.querySelector('.gift-skip');
        if (close && skip && skip.textContent.trim() === close.textContent.trim()) skip.hidden = true;
        let turn = acts.querySelector('.lumen-gacha-turn');
        if (!turn) {
          turn = el('button', { class: 'btn btn-main lumen-gacha-turn', type: 'button', text: 'Turn the knob', on: { click: () => knob.click() } });
          acts.prepend(turn);
        }
        if (turn.disabled !== knob.disabled) turn.disabled = knob.disabled;
      };
      new MutationObserver(fix).observe(gift, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    }
  }

  // ───────────── boot ─────────────
  L.on('boot', () => {
    watchCover();
    pageFixes();
    addArcadeButton();
    addMoreButton();
    for (const o of TOOLS) placeTool(o);   // module buttons registered before boot go just before the ⋯ menu
    L.layer();
    wireAudio();
    loadProps().catch((e) => console.warn('[lumen] props', e));
    // the long hint pill gets out of the way quickly on phones
    if (chromeMode() === 'phone') setTimeout(() => { const h = $('#hint'); if (h) h.classList.add('off'); }, 3500);
    // welcome card: two plain choices on top of the editor buttons
    const acts = document.querySelector('#onboard .onboard-actions');
    if (acts && !acts.querySelector('.lumen-ob')) {
      const close = () => { const s = $('#onboardSkip'); if (s) s.click(); else closeOnboard(); };
      acts.prepend(el('div', { class: 'btn-row lumen-ob' },
        el('button', { class: 'btn btn-main', type: 'button', text: 'Let them misbehave', on: { click: () => { L.settings.calm(false); close(); } } }),
        el('button', { class: 'btn', type: 'button', text: 'Just let me look', on: { click: () => { L.settings.calm(true); close(); } } })));
      // making your own room is the second, quieter choice (one main button on the card, not two)
      const start = $('#onboardStart');
      if (start) { start.classList.remove('btn-main'); start.before(el('p', { class: 'lumen-ob-or', text: 'Want one of your own?' })); }
    }
    // the long toolbar labels turn into icons on narrower desktops (play.css): keep their names for tooltips and screen readers
    for (const [sel, name] of [['#btnTour', 'Auto tour'], ['#btnTimeline', 'Memory timeline'], ['#btnShelfie', 'Shelfie']]) {
      const b = $(sel);
      if (b && !b.title) b.title = name;
      if (b && !b.getAttribute('aria-label')) b.setAttribute('aria-label', name);
    }
    if (QA) window.__lumen = L;
  }, 'always');

  return L;
})();
