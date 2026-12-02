// Exercise the same full-screen input layer as the player. Both the daily draws and chained
// collisions are advanced on the game's own clock so software WebGL can inspect the actual frames.
export default async function jar(p) {
  const read = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen,...' + JSON.stringify(args) + ')');
  const wait = async (fn, label, ...args) => {
    const deadline = Date.now() + 15000;
    do { const value = await read(fn, ...args); if (value) return value; await p.sleep(85); } while (Date.now() < deadline);
    throw Error('Timed out waiting for ' + label);
  };
  const check = (test, label, detail = '') => { if (!p.assert(test, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label); };
  const state = () => read(L => L.qa.jar.state());
  const tap = async selector => {
    const pt = await wait((L, selector) => {
      const b = document.querySelector(selector);
      if (!b || b.disabled || b.closest('[hidden]')) return null;
      if (b.closest('.lumen-panel')) b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return b.contains(document.elementFromPoint(x, y)) && { x, y };
    }, selector, selector);
    await p.tap(pt.x, pt.y);
  };
  const play = async (daily = false) => {
    await tap('#btnArcade');
    await wait(() => !!document.querySelector('.lumen-games'), 'the arcade panel');
    await tap('.lumen-game-tile[data-game="jar"] ' + (daily ? '.lumen-daily-btn' : '.btn-main'));
    await wait(L => L.active === 'jar' && L.qa.jar.state()?.ladder === 9, 'Merge Jar launched from its tile');
  };
  const home = () => wait(L => !L.active && !L.qa.jar.state() && !document.querySelector('.jr-ladder,.jr-combo,.jr-finger,.jr-intro') && L.qa.core.companionsOn(), 'the room and companions restored');
  const close = async () => { await read(() => document.querySelector('#recapDialog[open]')?.close()); await home(); };
  const stage = (y, s, x, inset = 0) => ({ x: Math.max(inset, Math.min(s.vw - inset, s.px0 + x * s.ppu)), y });
  const proof = async name => { await p.shot(name); };
  const advance = t => read((L, t) => L.qa.jar.step(t), t);
  const pair = t => read((L, tier) => { const j = L.qa.jar; const x = tier === 7 ? .72 : -.62, y = tier === 7 ? 2.8 : .85; j.spawn(tier, x-.06, y); j.spawn(tier, x+.06, y); j.step(.07); }, t);
  const receipts = () => wait(L => {
    const d = document.querySelector('#recapDialog[open]'), img = d?.querySelector('img');
    const post = d?.querySelector('.lumen-post-preview');
    return img?.complete && img.naturalWidth > 0 && post?.textContent && { text: post.textContent, last: L.qa.jar.last() };
  }, 'the rendered card and share grid');
  const mugLine = 'I was made of keys? Nobody tells me anything.';
  const checkMug = async (expected, shot) => {
    const speech = await wait((L, line) => {
      const nodes = [...document.querySelectorAll('.lumen-say.tone-sass')].filter(n => n.querySelector('span')?.textContent === line);
      const n = nodes[0], mug = L.itemById('prop-mug');
      return n && getComputedStyle(n).visibility === 'visible' && Number(getComputedStyle(n).opacity) > .65 && {
        count: nodes.length, title: n.querySelector('strong')?.textContent, actualTitle: mug?.data.title,
        shelfVisible: L.onScreen(...mug.ctr, -6), speaker: L.qa.jar.state().lastSpeaker
      };
    }, 'the mug visibly saying its line', mugLine);
    check(speech.count === 1 && speech.title === speech.actualTitle && speech.speaker === (speech.shelfVisible ? 'shelf' : 'jar') && (!expected || speech.speaker === expected), 'exactly one visible ' + (expected || 'selected') + ' mug speaks under its real title', speech);
    if (speech.speaker === 'jar') {
      const lines=await read((L,line)=>window.__jarBubbles.filter(b=>b.text===line || b.text==='Two keys. One mug. Maths is hard.').map(b=>b.text),mugLine);
      check(lines.length===1 && lines[0]===mugLine,'the off-screen shelf mug gives the new jar mug exactly one bubble',lines);
    } else {
      check(await read(()=>[...document.querySelectorAll('.lumen-say span')].some(n=>n.textContent==='Two keys. One mug. Maths is hard.')),'when the real shelf mug talks the separate jar piece keeps its tier line');
    }
    await proof(shot);
  };

  await p.goto('/', 900);
  await wait(L => L?.qa?.jar && L.S()?.cells.length && L.prop('prop-key'), 'the shelf and registered game');
  const saved = await read(L => {
    const before = { local: { ...localStorage }, width: innerWidth, height: innerHeight, coarse: L.coarse(), stickers: { ...L.stickers.all() }, best: L.arcade.best('jar'), count: L.items().length };
    document.querySelector('#onboardSkip')?.click();
    const say = L.say;
    let firstRound = true;
    L.qa.jar.seed(1401);
    L.on('gameStart', id => {
      if (id === 'jar' && firstRound) { firstRound = false; L.qa.jar.manual(true); }
    }, 'always');
    window.__jarBubbles = [];
    L.say = (target, text, opts) => {
      if (L.active === 'jar') {
        const point = typeof target === 'function' ? target() : target;
        window.__jarBubbles.push({ text, visible: !!point && L.onScreen(...point) });
      }
      return say(target, text, opts);
    };
    return before;
  });
  const phone = saved.width < 700;
  try {
    await play();
    const intro = await wait(() => {
      const n = document.querySelector('.jr-intro'), f = document.querySelector('.jr-finger'), title = n?.querySelector('span');
      return n && f && Number(getComputedStyle(n).opacity) > .5 && { title: title.textContent, sub: n.querySelector('em').textContent, hand: f.textContent, points: parseFloat(getComputedStyle(title).fontSize) };
    }, 'visible instruction');
    check(intro.title === 'Drop. Match. Merge.' && intro.sub === 'Two the same make something sillier.' && intro.hand === '👆' && intro.points >= 28, 'instruction, sub-line and pointing hand are visible', intro);
    await proof('instruction');
    check(await read(()=>!!document.querySelector('.jr-intro.on') && !!document.querySelector('.jr-finger')), 'the instruction and finger remain in the captured frame');
    await read(L=>L.qa.jar.manual(false));
    await wait(() => !document.querySelector('.jr-intro,.jr-finger'), 'the three-second splash finishing');
    let s = await state();
    const shape = await read(L => {
      const s = L.qa.jar.state(), q = document.querySelector('.jr-ladder').getBoundingClientRect(), buttons = [...document.querySelectorAll('.lumen-hud button')].map(b => b.getBoundingClientRect());
      return { left: s.px0 - s.W * s.ppu / 2, right: s.px0 + s.W * s.ppu / 2, ladder: q.toJSON(), buttons: buttons.map(r => Math.min(r.width, r.height)), floor: { ...L.toScreen(0, L.floorY() + .25, 2) } };
    });
    check(shape.left > 5 && shape.right < s.vw - 5 && shape.floor.y < shape.ladder.top && s.dropY >= 25, 'the jar, rim guide and separate ladder fit on screen', shape);
    if (phone) check(shape.buttons.length >= 2 && shape.buttons.every(n => n >= 43.5), 'the phone game controls have at least 44 px targets', shape.buttons);

    // Use the viewport coordinates of the jar's real 3D plane. The callback runs before pointerup.
    await read(L => { L.qa.jar.manual(true); L.qa.jar.setNext(0); L.qa.jar.step(.45); });
    s = await state();
    const from = stage(s.dropY + 15, s, -.65, 12), to = stage(s.dropY + 18, s, .50, 12);
    const beforeDrops = s.drops;
    await p.drag(from.x, from.y, to.x, to.y, 8, async () => {
      const held = await wait((L, x) => { const s = L.qa.jar.state(); return Math.abs(s.aim - x) < .11 && s; }, 'guide under the held pointer', .50);
      check(held.drops === beforeDrops && held.held === 0, 'the held key tracks a real drag before release', { aim: held.aim, held: held.held });
      await proof('aim-and-guide');
    });
    await wait((L, n) => L.qa.jar.state().drops === n + 1, 'exactly one piece dropped on release', beforeDrops);
    await advance(1.45); s = await state();
    check(s.pieces.length === 1 && Math.abs(s.pieces[0].x - .50) < .13 && s.pieces[0].y < .20, 'the dropped key lands at the aimed x', s.pieces[0]);
    const cooled = await read(L => {
      const j = L.qa.jar; j.setNext(0); const first = j.drop(), immediate = j.drop(); j.step(.25); const early = j.drop(); j.step(.11);
      return { first, immediate, early, ready: j.state().cool <= 0 };
    });
    check(cooled.first && !cooled.immediate && !cooled.early && cooled.ready, 'release cooldown is about 0.35 s', cooled);
    const mug = await read(L => {
      const j = L.qa.jar; let rounds = 0;
      while (!j.state().made.includes(1) && rounds++ < 95) j.step(1/60);
      j.step(.08); return j.state();
    });
    check(mug.made.includes(1) && mug.merges >= 1 && mug.pieces.some(x => x.tier === 1), 'the two real keys become one mug and score', mug.score);
    check(await read(L => L.stickers.all()['jar-mug']?.name === 'Mug From Keys'), 'making a mug awards Mug From Keys');
    await checkMug(phone ? 'jar' : null, 'merge-mug');
    const a0 = mug.aim;
    await p.key('ArrowLeft'); check((await state()).aim < a0 - .1, 'left arrow moves the aim');
    await p.key('d'); check((await state()).aim > a0 - .08, 'D moves the aim right');
    const n0 = (await state()).drops;
    await p.key(' '); check((await state()).drops === n0 + 1, 'Space drops through the keyboard path');
    await advance(.5); await p.key('ArrowDown'); check((await state()).drops === n0 + 2, 'down arrow drops a second piece');
    await advance(.6); s = await state();
    const tapPt = stage(s.dropY + 24, s, -1.1, 12);
    await p.tap(tapPt.x, tapPt.y);
    check((await state()).drops === n0 + 3 && Math.abs((await state()).aim + 1.1) < .14, 'one real tap aims and drops at the touched position');

    // Make a real lineage: two keys create a mug, then that mug touches an existing mug.
    await read(L => { const j=L.qa.jar; j.spawn(1,-1,.183); j.spawn(0,-1.04,.65); j.spawn(0,-.96,.65); j.step(.37); });
    const combo = await wait(L => {
      const n=document.querySelector('.jr-combo:not([hidden])'), st=L.qa.jar.state();
      return n?.textContent?.startsWith('COMBO ×') && st.made.includes(2) && n.textContent;
    }, 'a causal merge chain');
    check(/^COMBO ×[2-9]/.test(combo), 'a newly merged piece makes a second match inside 0.6 s', combo);
    await proof('combo');

    const before = (await state()).pieces.map(x=>x.id);
    const wide = phone ? [760,390] : [920,620];
    await p.resize(wide[0], wide[1], saved.coarse);
    await wait((L, w, h) => { const s=L.qa.jar.state(); return s?.vw===w && s?.vh===h && s.px0 > 0 && s.dropY>24 && s.ppu*s.W<w-10; }, 'resized jar and rim', ...wide);
    const after = await state();
    check(before.some(id=>after.pieces.some(p=>p.id===id)) && after.drops === n0 + 3, 'resizing keeps the existing pile and drop count');
    await p.resize(saved.width,saved.height,saved.coarse);
    await wait((L,w,h)=>{const s=L.qa.jar.state();return s?.vw===w && s?.vh===h;},'original viewport returned',saved.width,saved.height);

    // Overflow must persist for two seconds. New drops cannot wall-clip below the floor.
    const pending = await read(L=>{const j=L.qa.jar; j.fill(26); j.step(1.8); return j.state();});
    check(!pending.ended && pending.over>0 && pending.over<2, 'the red rim grace period allows the pile to settle for two full seconds', pending.over);
    const loss = await read(L=>{
      // A slow screenshot can finish after the real card timer. Hold only the callbacks
      // created during this ending until the browser has captured the live overflow frame.
      const timer = window.setTimeout, pending = [];
      let captured = false;
      window.__jarReleaseEnd = () => { captured = true; pending.splice(0).forEach(f => f()); };
      window.setTimeout = (fn, ms, ...args) => timer(() => {
        const fire = () => fn(...args);
        if (captured) fire(); else pending.push(fire);
      }, ms);
      try { L.qa.jar.step(2.1); return L.qa.jar.last(); }
      finally { window.setTimeout = timer; }
    });
    await wait(() => [...document.querySelectorAll('.lumen-shout.on')].some(n => n.querySelector('span')?.textContent === 'The jar is full.' && Number(getComputedStyle(n).opacity) > .7), 'the visible overflow line');
    await proof('overflow');
    const overflowFrame = await read(() => {
      const seen = !document.querySelector('#recapDialog[open]') && [...document.querySelectorAll('.lumen-shout.on')].some(n=>n.querySelector('em')?.textContent === 'Pile above the line for two seconds.');
      window.__jarReleaseEnd(); return seen;
    });
    check(overflowFrame,'the photographed overflow frame contains the authored shout and its sub-line');
    check(loss.verdict === 'The jar is full. The jar was always going to be full.' && loss.grid.endsWith('💥') && loss.grid.startsWith('🔑☕🧤'), 'overflow chooses its exact verdict and ladder grid',loss);
    let card = await receipts();
    check(card.text.includes(loss.grid) && card.last.title===loss.title,'overflow renders a card containing the real grid',card.text);
    const cardStats=await read(L=>L.qa.core.lastCard());
    check(cardStats.game==='jar' && cardStats.stats.map(s=>s[0]).join('|')==='best thing|merges|time','the actual card retains all three jar statistics',cardStats);
    await read(()=>document.querySelector('.lumen-post-preview').scrollIntoView({block:'nearest',behavior:'instant'}));
    await proof('card-grid');
    await close();
    check(await read(L=>L.stickers.all()['jar-first']?.name==='First Merge'),'finishing the first round awards First Merge');

    const firstDaily = async () => { await play(true); return state(); };
    const d1 = await firstDaily();
    check(d1.daily?.seed>0 && d1.order.length===12,'the daily tile supplies a seed and twelve drop tiers');
    await pair(2); await pair(3); await pair(7);
    check(await read(L=>L.stickers.all()['jar-green']?.name==='Seedling In A Jar' && L.stickers.all()['jar-planet']?.name==='Allegedly A Planet'),'seedling and planet merges grant the specified stickers');
    await read(L=>L.arcade.quit()); await home();
    check(!await read(()=>document.querySelector('#recapDialog[open]')!==null),'quitting restores the room without a result card');
    const d2=await firstDaily();
    check(JSON.stringify(d1.order)===JSON.stringify(d2.order) && d2.daily.seed===d1.daily.seed,'the same daily has the identical first twelve pieces',d2.order);
    await pair(8); await advance(1.1);
    const won=await wait(L=>L.qa.jar.last()?.won && L.qa.jar.last(),'two real planets finish the round');
    check(won.verdict==='Two planets met in a jar. The jar is now a rumour.' && !won.grid.endsWith('💥'),'two planets win with the authored verdict and clean grid',won);
    await receipts(); await close();
    await play(); await read(L=>L.qa.jar.lose());
    const keyLoss=await receipts();
    check(keyLoss.last.title==='The jar is impressed anyway.' && keyLoss.last.verdict==='Keys everywhere. Not one mug. The jar is disappointed.','the no-mug loss has the authored title and verdict',keyLoss.last);
    await close();
    const ids=await read(L=>Object.keys(L.stickers.all()).filter(id=>id.startsWith('jar-')).sort());
    check(JSON.stringify(ids)===JSON.stringify(['jar-first','jar-green','jar-mug','jar-planet']),'exactly the four approved jar stickers exist',ids);
    const bubbles=await read(()=>window.__jarBubbles);
    check(bubbles.length >= 5 && bubbles.every(b=>b.visible), 'every jar bubble began at an on-screen anchor in the full cabinet', bubbles.length);
    const five = ['Dropped in a jar. Still opens nothing.', mugLine, 'Born from mugs. Still alone.', 'I came from mittens. I will not be taking questions.', 'Grown in a jar. From boats. Science.'];
    check(five.every(line=>bubbles.some(b=>b.text===line)), 'all five authored prop lines are reachable in the full cabinet');

    // Place the real mug in the outer cubby, where the jar glass cannot hide it. A phone
    // uses its normal landscape layout. The game camera and the item transforms stay untouched.
    if (phone) {
      await p.resize(saved.height,saved.width,true);
      await wait((L,w)=>innerWidth===w && L.S().cols>=4,'landscape cabinet rebuilt',saved.height);
    }
    // Exercise the editor's normal JSON import. Preserve its two draft records as well as browser storage.
    await read(async L => {
      L.store.set('jar-test-scope', true);
      const suffix = 'lumen.jar-test-scope';
      const prefix = Object.keys(localStorage).find(k => k.endsWith(suffix)).slice(0, -suffix.length);
      L.store.del('jar-test-scope');
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('orbit-resume-records-v1', 1);
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      const keys = [prefix + 'draft', prefix + 'recovery'];
      const previous = await Promise.all(keys.map(key => new Promise((resolve, reject) => {
        const req = db.transaction('records').objectStore('records').get(key);
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
      })));
      window.__jarRestoreDraft = () => new Promise((resolve, reject) => {
        const tx = db.transaction('records', 'readwrite'), records = tx.objectStore('records');
        keys.forEach((key, i) => previous[i] === undefined ? records.delete(key) : records.put(previous[i], key));
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      });
      document.querySelector('#btnStudio').click();
      document.querySelector('#studio .studio-tabs button:last-child').click();
    });
    await wait(()=>document.querySelector('#jsonBox') && document.querySelector('#saveStatus')?.dataset.state==='saved','the content import panel ready');
    await read(() => {
      const raw = JSON.parse(document.querySelector('#orbit-content').textContent);
      const pocket = raw.sections.find(s => s.items.some(it => it.id === 'prop-mug'));
      raw.sections = [{ ...pocket, items: ['prop-key','prop-mitten','prop-mug'].map(id => pocket.items.find(it => it.id === id)) }];
      const box = document.querySelector('#jsonBox');
      box.value = JSON.stringify(raw); box.nextElementSibling.click();
    });
    await wait(L => L.items().length === 3 && L.S().rows === 1 && document.querySelector('#saveStatus')?.dataset.state === 'saved','the one-shelf cabinet imported and saved');
    await read(() => document.querySelector('#studio .studio-top .icon-btn').click());
    await play();
    const outside = await wait(L => {
      const mug=L.itemById('prop-mug'), s=L.qa.jar.state(), px={...L.toScreen(mug.ctr)};
      return !document.querySelector('.jr-intro') && L.onScreen(...mug.ctr,-6) && Math.abs(px.x-s.px0) > s.W*s.ppu/2+8 && { x:px.x, y:px.y, row:mug.cell.r, col:mug.cell.c, rows:L.S().rows };
    },'the real shelf mug visible beside the glass after the instruction');
    check(outside.rows===1 && outside.row===0,'the staged shelf mug is visibly beside the jar',outside);
    await read(L => { const j=L.qa.jar; j.manual(true); j.spawn(0,-.26,.17); j.spawn(0,-.06,.17); j.step(.16); });
    await checkMug('shelf', 'one-shelf-mug');
    const spoken = await read((L,line)=>{
      const count=()=>window.__jarBubbles.filter(b=>b.text===line).length, before=count(), j=L.qa.jar;
      j.spawn(0,.62,.17); j.spawn(0,.83,.17); j.step(.16);
      return { before, after:count(), merges:j.state().merges };
    },mugLine);
    check(spoken.merges===2 && spoken.before===spoken.after,'the second mug in a round does not repeat the shelf line',spoken);
    await read(L => L.arcade.quit()); await home();
  } catch (e) { p.log('Jar state at failure '+JSON.stringify(await state())); await p.shot('failure-context'); throw e; }
  finally {
    await read(async (L,orig)=>{
      window.__jarReleaseEnd?.();
      if(L.active==='jar') L.arcade.quit();
      document.querySelector('#recapDialog[open]')?.close();
      if (window.__jarRestoreDraft) await window.__jarRestoreDraft();
      for(const k of Object.keys(localStorage)) if(!(k in orig)) localStorage.removeItem(k);
      for(const [k,v] of Object.entries(orig)) if(localStorage.getItem(k)!==v) localStorage.setItem(k,v);
    },saved.local);
    if (phone) await p.resize(saved.width,saved.height,saved.coarse);
    await p.goto('/',200);
    await wait(L=>L?.qa?.jar && L.S()?.cells.length,'reloaded original cabinet');
    const restored=await read(L=>({ count:L.items().length, best:L.arcade.best('jar'), stickers:L.stickers.all() }));
    check(restored.count===saved.count && restored.best===saved.best && JSON.stringify(restored.stickers)===JSON.stringify(saved.stickers),'original cabinet, stickers and best score restored after a fresh page load');
  }
}
