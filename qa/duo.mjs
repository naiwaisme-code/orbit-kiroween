// Two People, One Phone: real buttons, real shelf taps and a held drag, with no synthetic scoring.
export default async (p) => {
  const ev = p.eval, L = 'window.__lumen', Q = L + '.qa.duo';
  const state = () => ev(Q + '.state()');
  const until = async (expr, label, ms = 20000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await ev(expr)) return; await p.sleep(60); }
    const detail = await ev('({phase:window.__lumen?.qa.duo.state().phase,bubbles:[...document.querySelectorAll(".lumen-say")].map(n=>n.innerText),active:window.__lumen?.active})');
    throw Error('Timed out: ' + label + ' ' + JSON.stringify(detail) + ' ' + expr);
  };
  const tap = async (s) => {
    const sel = JSON.stringify(s);
    await until('document.querySelector(' + sel + ')', s);
    await ev('document.querySelector(' + sel + ').scrollIntoView({block:"nearest",behavior:"instant",container:"nearest"})');
    const point = '(()=>{const n=document.querySelector(' + sel + '),r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return n.contains(document.elementFromPoint(x,y))?{x,y}:null})()';
    await until(point, s + ' on screen'); const xy = await ev(point); await p.tap(xy.x, xy.y);
  };
  const phase = (s) => until(Q + '.state().phase===' + JSON.stringify(s), s);
  const speed = (v) => ev(Q + '.speed=' + v);
  const stopAt = async (s, rate) => {
    const ok = await ev('new Promise(done=>{const q=' + Q + ',end=performance.now()+20000;q.speed=' + rate + ';function tick(){if(q.state().phase===' + JSON.stringify(s) + '){q.speed=0;done(true)}else if(performance.now()>end){q.speed=0;done(false)}else requestAnimationFrame(tick)}tick()})');
    if (!ok) throw Error('Duo did not reach ' + s);
  };
  const clean = () => ev('(()=>{const l=' + L + ';l.store.del("duo.names");l.store.del("best.duo");const all=l.stickers.all();for(const k of Object.keys(all))if(k.startsWith("duo-"))delete all[k];l.store.set("stickers",all);return true})()');
  const start = async () => {
    await tap('#btnArcade');
    await until('document.querySelector(".lumen-modal.on [data-game=duo]")', 'arcade game');
    p.assert(await ev('document.querySelector("[data-game=duo]").textContent.includes("One reads. One finds. Nobody says the title.") && !document.querySelector("[data-daily=duo]")'), 'arcade tile has the approved line and is a local two-player game');
    await tap('.lumen-game-tile[data-game=duo]'); await phase('setup'); await speed(0);
  };
  const next = async () => { await stopAt('pass', 12); };
  const target = () => ev(Q + '.target()');
  const rendered = () => ev('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
  const bounds = () => ev('({x:innerWidth/2,y:(document.querySelector(".lumen-hud").getBoundingClientRect().bottom+innerHeight)/2,top:document.querySelector(".lumen-hud").getBoundingClientRect().bottom+12,w:innerWidth,h:innerHeight})');
  const bringIntoView = async () => {
    await rendered();
    const a = await bounds();
    for (let i = 0; i < 12; i++) {
      const t = await target();
      if (t.x > 14 && t.x < a.w - 14 && t.y > a.top + 8 && t.y < a.h - 14 && await ev('document.elementFromPoint(' + t.x + ',' + t.y + ')?.classList.contains("lumen-input")')) return t;
      const dx = Math.max(-a.w * .32, Math.min(a.w * .32, a.x - t.x));
      const dy = Math.max(-a.h * .31, Math.min(a.h * .31, a.y - t.y));
      await p.drag(a.x, a.y, a.x + dx, a.y + dy, 7); await rendered();
    }
    throw Error('Target could not be panned into view: ' + JSON.stringify(await target()));
  };
  const round = async (idx, names, shots) => {
    const s = await state(), f = idx % 2, r = 1 - f;
    const exact = 'Give the phone to ' + names[r] + '. ' + names[f] + ', look away.';
    p.assert(s.round === idx && s.reader === names[r] && s.finder === names[f] && await ev('document.querySelector(".duo-sheet h2").textContent===' + JSON.stringify(exact)), 'round ' + idx + ' assigns the reader and finder');
    if (shots) await p.shot('duo-pass');
    await tap('[data-duo=read]'); await phase('clue');
    const info = await ev('(()=>{const g=' + Q + ',it=' + L + '.itemById(g.target().id);return {title:it.data.title,clue:g.clue(it.data.id),shown:document.querySelector(".duo-clue").textContent,taboo:[...document.querySelectorAll(".duo-taboo span")].map(x=>x.textContent),label:document.querySelector(".duo-taboo strong").textContent}})()');
    const words = [...new Set((info.title.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((v) => v.length > 3))];
    p.assert(info.shown === info.clue && info.label === 'Do not say:' && words.every((v) => info.taboo.some((w) => w.toLowerCase() === v)), 'reader sees the clue and the title words longer than three letters');
    if (shots) await p.shot('duo-clue');
    await tap('[data-duo=hide]'); await phase('countdown');
    p.assert(await ev('document.querySelector(".duo-count").textContent==="3" && !document.querySelector(".duo-clue,.duo-taboo")'), 'Hide removes the private clue and taboo words before displaying 3');
    if (shots) {
      await speed(1.5);
      for (const n of ['2', '1']) await until('document.querySelector(".duo-count")?.textContent===' + JSON.stringify(n), 'countdown ' + n);
      p.assert(true, 'countdown subsequently displays 2 and 1');
    }
    await stopAt('find', 6);
    const fstate = await state();
    p.assert(fstate.left > 19 && fstate.left <= 20 && await ev('!document.querySelector(".duo-clue,.duo-taboo,.duo-count")'), 'finder receives twenty seconds and no private text');
  };
  const hit = async (photograph) => {
    const before = await state();
    let t = await bringIntoView();
    if (phone && photograph) {
      const a = await bounds(), goalY = a.top + 20;
      await p.drag(a.x, a.y, a.x, a.y + goalY - t.y, 9); await rendered();
      t = await target();
    }
    await p.tap(t.x, t.y); const s = await state();
    if (s.phase !== 'found') throw Error('Target tap missed: ' + JSON.stringify({tap:t, now:await target(), before, after:s, surface:await ev('document.elementFromPoint('+t.x+','+t.y+')?.className')}));
    const j = before.round % 2;
    p.assert(s.finds === before.finds + 1 && s.scores[j] - before.scores[j] === 100 + 10 * Math.ceil(before.left) && s.last === 'You found me. I was not hiding. Much.', 'tapping the physical target awards the finder 100 + 10 per second left');
    if (photograph) {
      await until('[...document.querySelectorAll(".lumen-say")].some(n=>n.textContent.includes("You found me."))', 'ornament speaks');
      await until('(()=>{const n=[...document.querySelectorAll(".lumen-say.on")].find(x=>x.textContent.includes("You found me."));if(!n)return false;const r=n.getBoundingClientRect();return r.top>=document.querySelector(".lumen-hud").getBoundingClientRect().bottom && r.bottom<=innerHeight})()', 'the visible answer clears the timer and controls');
      p.assert(!phone || await ev('!!document.querySelector(".lumen-say.duo-below.on")'), 'the complete answer stays below the HUD; a high phone target points up from below');
      await p.shot('duo-found');
    }
  };
  const card = async (names, perfect, previous) => {
    const s = await state();
    const scores = s.scores, title = scores[0] === scores[1] ? 'A tie. The shelf refuses to pick a favourite.' : names[scores[0] > scores[1] ? 0 : 1] + ' wins. ' + names[scores[0] > scores[1] ? 1 : 0] + ' blames the clues.';
    await speed(14);
    await until('document.querySelector("#recapDialog[open] img")?.naturalWidth && document.querySelector(".lumen-post-preview") && !'+L+'.active', 'six-round card');
    const data = await ev('({stats:'+L+'.qa.core.lastCard().stats,post:document.querySelector(".lumen-post-preview").textContent,ids:Object.keys('+L+'.stickers.all()),url:document.querySelector("#recapDialog a[download]").href.slice(0,20)})');
    p.assert(data.post.split('\n')[0] === title && data.url.startsWith('data:image/png') && data.stats.length === 3 && data.stats[0][0] === names[0] && data.stats[0][1] === scores[0] && data.stats[1][0] === names[1] && data.stats[1][1] === scores[1] && data.stats[2][0] === 'fastest find' && data.stats[2][1] === s.fastest.toFixed(1) + ' s', 'six rounds make the actual result PNG with both scores, fastest find, and ' + (scores[0] === scores[1] ? 'tie' : 'winner') + ' copy', JSON.stringify(data.stats));
    p.assert(data.ids.includes('duo-team') && data.ids.includes('duo-telepathy') && data.ids.includes('duo-taboo') === perfect, 'sticker book records Team Effort, Telepathy, and Taboo Master only for 6/6');
    if (!previous) await p.shot('duo-end');
    await tap('#recapClose');
  };

  await p.goto('/', 1000); await until('window.__orbitQA && '+L+'?.qa?.duo && document.querySelector("#btnArcade")','room boot');
  await ev('if(!document.querySelector("#onboard").hidden)document.querySelector("#onboardSkip").click();true');
  await clean();
  const phone = await ev('innerWidth < 700');
  const clues = await ev(L + '.items().map(it=>({id:it.data.id,title:it.data.title,clue:' + Q + '.clue(it.data.id)}))');
  p.log('Clue catalogue ' + JSON.stringify(clues));
  const matches = clues.filter((v) => !v.clue || (v.title.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((t) => t.length > 3).some((t) => (v.clue.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).includes(t)));
  p.assert(clues.length >= 36 && !matches.length, 'every demo item has a clue with zero forbidden words', clues.length + ' items, ' + matches.length + ' leaks');
  const fixed = ['It opens no door anyone has found. It came out of a second-hand coat.','Chipped on a camping trip. Holds coffee and grudges.','Winter. It is missing someone.','Folded, not built. Undefeated in puddles since 2019.','Small, green, lives on a windowsill. Slow drama.'];
  p.assert(fixed.every((f) => clues.some((d) => d.clue === f)), 'all five prop clues match the approved wording');
  const extras = ['A figure from the toolkit. It turns "it is complicated" into one button.', 'Modeling and lighting. It makes flat things round, then argues about shadows.'];
  p.assert(extras.every(v => clues.some(d => d.clue === v)) && clues.every(v => !v.clue.includes('—')), 'the two additional approved clues are exact and missing fields never appear as dashes');
  const custom = await ev('(()=>{const items=' + L + '.items(),item={form:"box",data:{id:"qa-duo-custom",title:"Quiet lantern",date:"",mood:"",tags:["Quiet wood","Lantern light"]}};items.push(item);try{const first=' + Q + '.clue(item.data.id);item.form="unknown";return [first,' + Q + '.clue(item.data.id)]}finally{items.pop()}})()');
  p.assert(custom[0] === 'It is a box. That is all we know. Good luck.' && custom[1] === 'It is on this shelf. That is all we know. Good luck.', 'a custom entry with no date or mood and only forbidden tags receives the approved known- and unknown-form fallbacks');
  const names = ['River', 'June'];
  await start();
  p.assert(await ev('[...document.querySelectorAll(".duo-names input")].map(n=>n.value).join("|")==="Player 1|Player 2"'), 'two editable names start as Player 1 and Player 2');
  await ev('[...document.querySelectorAll(".duo-names input")].forEach((n,i)=>{n.value=' + JSON.stringify(names) + '[i];n.dispatchEvent(new Event("input",{bubbles:true}))});true');
  // Repeat the top-cubby/HUD overlap with an actual enamel-mug tap on the phone.
  if (phone) await ev('(()=>{const l=' + L + ',original=l.shuffle;l.shuffle=(...args)=>{const result=original(...args);if(result.includes("prop-mug")){l.shuffle=original;result.splice(result.indexOf("prop-mug"),1);result.unshift("prop-mug")}return result};return true})()');
  await tap('[data-duo=start]');
  for (let i = 1; i <= 6; i++) {
    await round(i, names, i === 1);
    if (i === 1 || i === 2) {
      const a = await bounds();
      if (phone && i === 1) {
        const before = await state();
        await p.drag(a.x, a.y, a.x, a.y + 135, 9, async () => {
          const s = await state(); p.assert(s.pointer && s.moved && s.pan[1] !== before.pan[1] && s.wrongs === before.wrongs && s.finds === before.finds, 'phone pan moves the shelf during a real held drag');
        });
        const after = await state(), t = await target();
        p.assert(!after.pointer && after.wrongs === before.wrongs && after.left === before.left && after.finds === before.finds && Math.min(t.w, t.h) >= 44, 'releasing the drag is not a tap and projected cubbies are at least 44 px');
      }
      if (i === 1) {
        const wrong = await ev('(()=>{const q=' + Q + ',l=' + L + ',id=q.target().id;for(const c of l.itemCells()){if(c.it.data.id===id)continue;const r=l.cellRect(c);if(!r)continue;const x=r.x+r.w/2,y=r.y+r.h/2;if(document.elementFromPoint(x,y)?.classList.contains("lumen-input"))return{x,y}}return null})()');
        if (!wrong) throw Error('No visible wrong cubby');
        const before = await state(); await p.tap(wrong.x, wrong.y);
        const after = await state();
        p.assert(after.left === before.left - 3 && after.wrongs === before.wrongs + 1 && ['Not me.','Wrong cubby. Lovely aim, though.','I am flattered. I am not it.'].includes(after.last), 'a real wrong cubby speaks and costs exactly three seconds');
      }
    }
    if (i === 2) {
      await stopAt('timeout', 70);
      const s = await state(); p.assert(s.left === 0 && s.last === 'I was right here. The whole time.' && await ev('!document.querySelector(".duo-timeout").hidden'), 'timeout brings the glowing answer into view and the ornament speaks');
    } else await hit(i === 1);
    if (i < 6) await next();
  }
  await card(names, false, false);
  await p.goto('/', 1200); await until('window.__orbitQA && ' + Q + ' && document.querySelector("#btnArcade")', 'reloaded room');
  await start(); p.assert(await ev('[...document.querySelectorAll(".duo-names input")].map(n=>n.value).join("|")==="River|June"'), 'a full page reload remembers both player names'); await tap('[data-duo=start]');
  for (let i = 1; i <= 6; i++) { await round(i, names, false); await hit(false); if (i < 6) await next(); }
  await card(names, true, true);
  await start(); await tap('[data-duo=start]'); await tap('[data-duo=read]'); await tap('.lumen-hud-btns button:last-child');
  p.assert(await ev('!'+L+'.active && !'+L+'.cam.goal.on && !document.querySelector(".duo-private,.duo-flash,.lumen-input") && '+L+'.looking()==="overview"'), 'quitting from a private clue restores room input, camera, and overview');
  await clean(); await speed(1);
};
