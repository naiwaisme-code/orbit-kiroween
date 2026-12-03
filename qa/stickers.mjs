// Browser input, visibility and persistence helpers shared by the two cabinet features.
import { readFile } from 'node:fs/promises';

export function cabinetQA(p) {
  const q = (fn, ...args) => p.eval('(' + fn.toString() + ')(window.__lumen, ...' + JSON.stringify(args) + ')');
  const check = (value, label, detail = '') => {
    if (!p.assert(value, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label);
    return value;
  };
  const until = async (read, ms = 15000) => {
    const end = Date.now() + ms;
    do { const value = await read(); if (value) return value; await p.sleep(55); } while (Date.now() < end);
    return null;
  };
  let visit = 0;
  async function load() {
    const search = '?cabinet-qa=' + ++visit;
    await p.goto('/' + search + '#shelf', 0);
    check(await until(() => p.eval('location.search === ' + JSON.stringify(search) + ' && !!window.__lumen?.qa?.secret && !!window.__lumen?.qa?.stickers && !!window.__orbit?.R.ok && !!window.__lumen.itemCells().length && document.querySelector("#loader")?.classList.contains("done")')), 'fresh cabinet document ' + visit + ' is ready');
    await q(L => {
      document.querySelector('#onboardSkip')?.click(); L.qa.tempers.auto(false); L.qa.tempers.clear(); L.companions(false);
      const a = window.cabinetTrace = { press: null, serial: 0, lines: [], awards: [] };
      window.addEventListener('pointerdown', e => {
        if (e.isTrusted) {
          const h = L.groundAt(e.clientX,e.clientY);
          const hit = h && L.itemCells().find(c => h[0] >= c.x0-L.SH.TD/2 && h[0] <= c.x0+c.w+L.SH.TD/2 && h[1] >= c.yf-L.SH.TB && h[1] <= c.yf+L.SH.H);
          a.press = { serial: ++a.serial, down: performance.now(), stage: e.target.id === 'stage', target: e.target.closest('[data-sticker]')?.dataset.sticker || null, x:e.clientX, y:e.clientY, hit:hit?.it.data.id, hover:L.item(window.__orbit.STATE.hoverItem)?.data.id };
        }
      }, true);
      window.addEventListener('pointerup', e => { if (e.isTrusted && a.press) a.press.up = performance.now(); }, true);
      L.on('sticker', (id, fresh) => a.awards.push({ id, fresh }), 'always');
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.matches('.lumen-say')) a.lines.push(node.querySelector('span').textContent);
        }
      }).observe(L.layer(), { childList: true });
    });
    return q(() => performance.timeOrigin);
  }
  async function saveOriginal() {
    await load();
    return q(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  }
  async function cleanFixture() {
    await q(L => {
      L.qa.stickers.clear(); L.qa.secret.reset(); L.store.del('stickers'); L.store.del('micro.played');
      L.settings.set('troublemakers', false); L.settings.set('cubbyGames', true);
    });
    await load();
  }
  async function restore(original) {
    await q((L, original) => {
      L.qa.stickers.clear(); L.qa.secret.reset(); L.qa.micro.abort?.(); L.cam.release();
      for (const [storage, values] of [[localStorage, original.local], [sessionStorage, original.session]]) {
        for (const k of Object.keys(storage)) if (!(k in values)) storage.removeItem(k);
        for (const [k, v] of Object.entries(values)) if (storage.getItem(k) !== v) storage.setItem(k, v);
      }
    }, original);
    check(await q((L, original) => {
      const keys = [...new Set([...Object.keys(localStorage), ...Object.keys(original.local)])].filter(k => /\.lumen\.(?:stickers(?:\.placed)?|secret\.open)$/.test(k));
      return keys.every(k => (localStorage.getItem(k) ?? null) === (original.local[k] ?? null));
    }, original), 'cleanup restores the original stickers, placements and secret state in storage');
    await load();
    check(await q(L => {
      const stored = L.store.get('stickers', {}) || {};
      return JSON.stringify(L.stickers.all()) === JSON.stringify(stored) && L.qa.secret.state().opened === !!L.store.get('secret.open',false) &&
        L.qa.stickers.state().placed.length === (L.store.get('stickers.placed',[]) || []).length;
    }), 'fresh page uses the restored collection, placements and cubby state');
  }
  async function shot(name) {
    const path = await p.shot(name), b = await readFile(path);
    check(b.length > 1024 && b[0] === 255 && b[1] === 216 && b.at(-1) === 217, 'saved JPEG ' + name);
  }
  async function button(selector, tap = true) {
    const pt = check(await until(() => q((L, selector) => {
      const e = document.querySelector(selector); if (!e || e.disabled || e.closest('[hidden]')) return null;
      if (e.closest('.lumen-modal, .stk-list')) e.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return e.contains(document.elementFromPoint(x, y)) && { x, y, h: r.height };
    }, selector)), 'visible input target ' + selector);
    if (tap) await p.tap(pt.x, pt.y);
    return pt;
  }
  async function aim(kind, id, distance = 9) {
    check(await q((L, kind, id, dist) => {
      const c = kind === 'head' ? L.cells('head').find(c => c.sec.id === id) : L.itemById(id)?.cell;
      if (!c) return false;
      L.cam.set(c.cx, c.yf + L.SH.H / 2, dist, 0, 0); L.cam.snap(); return true;
    }, kind, id, distance), 'camera aimed at ' + id);
    let previous, stable = 0;
    check(await until(async () => {
      const at = await q((L,kind,id) => {
        const cell=kind==='head' ? L.cells('head').find(c=>c.sec.id===id) : L.itemById(id)?.cell;
        if (!cell) return null;
        const p=L.toScreen(cell.cx,cell.yf+L.SH.H/2,L.SH.D);
        return p.ok && {x:p.x,y:p.y,t:L.now()};
      },kind,id);
      if (!at || at.t === previous?.t) return false;
      stable = previous && Math.hypot(at.x-previous.x,at.y-previous.y) < 1.25 ? stable + 1 : 0;
      previous = at; return stable >= 2;
    }), 'camera settled on ' + id + ' across rendered frames');
  }
  async function point(kind, id, u = 0, v = 0) {
    let prev;
    return check(await until(async () => {
      const now = await q((L, kind, id, u, v) => {
        const c = kind === 'head' ? L.cells('head').find(c => c.sec.id === id) : L.itemById(id)?.cell;
        if (!c) return null;
        const s = { ...L.toScreen(c.cx + u * c.w, c.yf + (0.5 + v) * L.SH.H, L.SH.D + 0.025) };
        if (!s.ok || s.x < 8 || s.x > innerWidth - 8 || s.y < 12 || s.y > innerHeight - 12) return null;
        const stage = document.elementFromPoint(s.x, s.y);
        if (stage?.id !== 'stage') return null;
        stage.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: s.x, clientY: s.y }));
        const st = window.__orbit.STATE;
        if (kind === 'item' ? st.hoverItem !== c.it.gi : st.hoverSec !== c.si) return null;
        return { x: s.x, y: s.y, t:L.now() };
      }, kind, id, u, v);
      if (now && now.t === prev?.t) return null;
      const stable = now && prev && Math.hypot(now.x-prev.x, now.y-prev.y) < 1.5; prev = now; return stable && now;
    }), 'stable, unobstructed ' + kind + ' target ' + id);
  }
  async function tapItem(id, accepted) {
    await aim('item', id);
    for (let attempt = 0; attempt < 3; attempt++) {
      const at = await point('item', id), serial = await q(() => window.cabinetTrace.serial);
      if (!attempt) await p.tap(at.x, at.y); else await p.drag(at.x, at.y, at.x, at.y, 0);
      const press = await q(() => window.cabinetTrace.press);
      check(press?.stage && press.serial === serial + 1 && press.up, 'received a real stage press and release on ' + id, press);
      if (press.up - press.down >= 600) { p.log('Measured ' + Math.round(press.up - press.down) + ' ms while tapping ' + id); continue; }
      const result = await until(accepted);
      if (!result) p.log('Tap outcome', JSON.stringify(await q(L=>({press:window.cabinetTrace.press, mode:L.looking(), item:L.item(window.__orbit.STATE.item)?.data.id, calm:L.calm(), locks:['micro','tempers','clean','secret','stickers','visitors'].filter(k=>L.locked(k)), speech:L.qa.secret.state().lastLine, lines:window.cabinetTrace.lines, modal:document.querySelector('.lumen-modal')?.textContent.slice(0,120)}))));
      check(result, 'short real tap reaches the expected interaction for ' + id); return;
    }
    check(false, 'received a tap shorter than 600 ms on ' + id);
  }
  return { q, check, until, load, saveOriginal, cleanFixture, restore, shot, button, aim, point, tapItem };
}

export default async function stickers(p) {
  const { q, check, until, saveOriginal, cleanFixture, restore, load, shot, button, aim, point, tapItem } = cabinetQA(p);
  const saved = await saveOriginal(), catalog = [['qa-octopus','Eight Arms','🐙','#EB9CB3'],['qa-comet','Little Comet','☄️','#98A9EE'],['qa-pear','Pear Review','🍐','#A7CD8A']];
  const state = () => q(L => L.qa.stickers.state());
  const enter = async () => {
    await button('#btnArcade'); await button('.lumen-book .stk-entry');
    check(await until(() => q(L => L.qa.stickers.state().active && L.locked('stickers') && document.body.classList.contains('lumen-decorating') && getComputedStyle(document.querySelector('.tools')).visibility === 'hidden')), 'real book entry locks the cabinet and hides the page chrome');
  };
  const leave = async () => { await button('.stk-done'); check(await until(() => q(L => !L.qa.stickers.state().active && !L.locked('stickers') && !document.querySelector('.stk-tray'))), 'Done closes the tray and releases its lock'); };
  const placedPoint = async id => check(await until(() => q((L, id) => {
    const p = L.qa.stickers.state().placed.find(p => p.id === id);
    if (!p) return null;
    const c = p.on.kind === 'item' ? L.itemById(p.on.id)?.cell : L.cells('head').find(c=>c.sec.id===p.on.sec);
    if (!c) return null;
    const s=L.toScreen(c.cx+p.u*c.w,c.yf+(0.5+p.v)*L.SH.H,L.SH.D+0.055);
    return s.ok && document.elementFromPoint(s.x,s.y)?.id === 'stage' && {x:s.x,y:s.y};
  },id)), 'placed sticker is available as a real drag source');
  const written = (id, kind, target) => until(() => q((L, id, kind, target) => {
    const s = L.qa.stickers.state(), store = L.store.get('stickers.placed', []), rec = store.find(e=>e.id===id);
    return s.drawn > 0 && rec?.on.kind === kind && (rec.on.id || rec.on.sec) === target && Number.isFinite(rec.u) && Number.isFinite(rec.v) && Math.abs(rec.rot)<=0.25 && rec;
  }, id,kind,target));
  try {
    await cleanFixture(); await enter();
    check(await q(() => document.querySelector('.stk-list').textContent === 'No stickers yet. Win something first. The shelf can wait.'), 'empty tray has the final empty-state line');
    await leave();
    await q((L, list) => list.forEach(([id,name,emoji,color])=>L.stickers.award(id,{name,emoji,color,from:'Cabinet QA'})), catalog);
    await enter();
    check(await q(() => document.querySelector('.stk-tray strong').textContent === 'Stick them anywhere. They will stay. Mostly.' && document.querySelectorAll('.stk-chip').length === 3 && document.querySelectorAll('.stk-chip[aria-pressed="true"]').length === 0), 'tray shows all three earned stickers and the final title');
    if (await q(L => L.phone())) {
      await button('.stk-page[aria-label="Next stickers"]');
      check(await until(() => q(() => {
        const list=document.querySelector('.stk-list'), e=list.querySelector('[data-sticker="qa-pear"]'), r=e.getBoundingClientRect(), view=list.getBoundingClientRect();
        return list.scrollLeft>0 && r.left>=view.left-1 && r.right<=view.right+1 && e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      })), 'paging on a narrow tray exposes the last earned sticker for dragging');
      await button('.stk-page[aria-label="Previous stickers"]');
      check(await until(() => q(() => document.querySelector('.stk-list').scrollLeft<2)), 'the previous control returns to the first earned sticker');
    }
    await until(() => q(() => !document.querySelector('.lumen-slap:not(.off)'))); await shot('sticker-tray');
    const id = catalog[0][0], a = 'prop-mug';
    await aim('item', a);
    let from = await button('[data-sticker="' + id + '"]', false), to = await point('item', a, 0.28, -0.33);
    await p.drag(from.x,from.y,to.x,to.y,10,async () => {
      const held = await until(() => q((L,id)=>L.qa.stickers.state().dragging===id && !document.querySelector('.stk-ghost')?.hidden && document.querySelector('.stk-target')?.hidden===false, id));
      const evidence = await q((L,from,to)=>({ drag:L.qa.stickers.state().dragging, press:window.cabinetTrace.press, ghost:document.querySelector('.stk-ghost')?.outerHTML, target:document.querySelector('.stk-target')?.outerHTML, from:document.elementFromPoint(from.x,from.y)?.outerHTML.slice(0,90), to, hit:document.elementFromPoint(to.x,to.y)?.id, cupboard:L.groundAt(to.x,to.y) }), from,to);
      if (!held) p.log('Held drag', JSON.stringify(evidence));
      check(held,'real held drag shows the lifted sticker and its cubby target');
      await shot('sticker-drag-held');
    });
    const first = check(await written(id,'item',a), 'real tray drag stores and draws the sticker on the selected cubby');
    check(await q((L,id)=>document.querySelector('[data-sticker="'+id+'"] i').textContent==='✓',id), 'tray checks the placed sticker');
    const b = check(await q((L,a) => {
      const origin=L.itemById(a).cell, tr=document.querySelector('.stk-tray').getBoundingClientRect();
      const options=L.itemCells().filter(c=>c!==origin).map(c=>{const s=L.toScreen(c.cx+c.w*.2,c.yf+L.SH.H*.3,L.SH.D);return {id:c.it.data.id,x:s.x,y:s.y,ok:s.ok,d:Math.hypot(c.cx-origin.cx,c.yf-origin.yf)};});
      return options.filter(s=>s.ok && s.y>50 && s.y<tr.top-15 && document.elementFromPoint(s.x,s.y)?.id==='stage').sort((a,b)=>a.d-b.d)[0]?.id;
    },a), 'second cubby is visible beside the first');
    from=await placedPoint(id); to=await point('item',b,.20,-.2); await p.drag(from.x,from.y,to.x,to.y,10);
    const moved=check(await written(id,'item',b),'second real drag moves the existing sticker to another cubby');
    check((await state()).placed.length===1 && moved.rot===first.rot,'moving keeps one placement and its tilt');
    check(Math.abs(moved.u)>=.5 || Math.abs(moved.v)>=.5, 'the physical decal anchors on the wood frame of the second cubby');
    const view=await q(L=>({w:innerWidth,h:innerHeight,phone:L.phone(),cols:L.S().cols}));
    await p.resize(view.phone?1050:390,view.phone?750:844,!view.phone);
    check(await until(()=>q((L,v)=>L.S().cols!==v.cols && L.qa.stickers.state().placed[0]?.on.id!==undefined,view)), 'real resize rebuilds the cabinet grid');
    await aim('item',b); check(await written(id,'item',b),'resize keeps the sticker on the same data id and draws it');
    await p.resize(view.w,view.h,view.phone); check(await until(()=>q((L,v)=>L.S().cols===v.cols,view)), 'original cabinet dimensions restored');
    await aim('item',b); await shot('decorated-cubby-close-up');
    await leave(); await load(); await aim('item',b);
    check(JSON.stringify(await written(id,'item',b))===JSON.stringify(moved),'fresh page restores the exact item id, offsets and tilt');
    await enter(); await aim('item',b);
    from=await placedPoint(id); to=await button('.stk-done',false); await p.drag(from.x,from.y,to.x,to.y,10);
    check(await until(()=>q(L=>!L.qa.stickers.state().placed.length && L.store.get('stickers.placed',null)===null && document.querySelector('.stk-chip i')===null)), 'dragging the placed sticker onto the tray unsticks it and removes its saved record');
    const head=await q(L=>L.cells('head')[0].sec.id), other=catalog[1][0];
    await aim('head',head); from=await button('[data-sticker="'+other+'"]',false); to=await point('head',head,.18,-.36);
    await p.drag(from.x,from.y,to.x,to.y,8); check(await written(other,'head',head),'section labels save their stable section id and draw a sticker');
    await leave(); await q(L=>L.settings.set('troublemakers',true));
    const walk=await q((L,head)=>{
      const origin=L.cells('head').find(c=>c.sec.id===head), first=L.qa.stickers.wander(), p=L.qa.stickers.state().placed[0], dest=L.itemById(p?.on.id)?.cell;
      const adjacent=dest && (origin.r===dest.r && (origin.c+origin.span===dest.c||dest.c+dest.span===origin.c) || Math.abs(origin.r-dest.r)===1 && origin.c<dest.c+dest.span && dest.c<origin.c+origin.span);
      return {first,adjacent,again:L.qa.stickers.wander(),id:p?.on.id};
    },head);
    check(walk.first && walk.adjacent && !walk.again,'one troublemaking sticker moves to an adjacent cubby only once per visit',walk);
    check(await until(()=>q(()=>window.cabinetTrace.lines.includes('A sticker moved. It wanted a better view.'))),'wandering sticker says its final line');
    await q(L=>{L.settings.set('troublemakers',false);L.settings.set('cubbyGames',false);});
    await tapItem(a,()=>q((L,id)=>L.looking()==='item' && L.item(window.__orbit.STATE.item)?.data.id===id,a));
    check(!(await state()).active,'tap outside decorate mode reaches the ordinary memory');
  } finally { await restore(saved); }
}
