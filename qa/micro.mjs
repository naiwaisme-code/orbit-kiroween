// Run once at 1280×800 and once at 390×844 with --mobile. Shelf and choice taps use the real stage.
export default async function micro(p) {
  const q = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen, ...' + JSON.stringify(args) + ')');
  const state = () => q(L => L.qa.micro.state());
  const frame = () => q(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const speed = (v) => q((L, v) => L.qa.micro.speed(v), v);
  const until = async (test, ms = 7000) => {
    const deadline = Date.now() + ms;
    do { const result = await test(); if (result) return result; await p.sleep(85); } while (Date.now() < deadline);
    return null;
  };
  function check(value, label, detail = '') {
    if (!p.assert(value, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label);
    return value;
  }
  const phase = (name) => until(async () => { const s = await state(); return s.phase === name && s; });
  // a fail plays 2.8 s of game time before the memory opens; under load headless frames run slower than the wall
  // clock (dt is capped at 0.3 s), so give it 20 s instead of the default 7 s
  const memory = (id) => until(() => q((L, id) => L.looking() === 'item' && L.item(window.__orbit.STATE.item).data.id === id && !L.locked('micro'), id), 20000);
  const back = async () => {
    await q(L => { if (L.looking() === 'item') L.back(); L.cam.release(); });
    await until(() => q(L => L.calm() && L.looking() !== 'item'));
  };
  const hasSticker = (id) => q((L, id) => L.stickers.has(id), id);
  const buttonPoint = async (selector) => {
    let previous;
    return until(async () => {
      await frame();
      const pt = await q((L, selector) => {
        const b = document.querySelector(selector);
        if (!b || b.disabled || b.closest('[hidden]')) return null;
        if (b.closest('.lumen-panel')) b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        return b.contains(document.elementFromPoint(x, y)) && { x, y, w: r.width, h: r.height };
      }, selector);
      const stable = pt && previous && Math.hypot(pt.x - previous.x, pt.y - previous.y) < 4;
      previous = pt;
      return stable && pt;
    });
  };
  const tapButton = async (selector) => {
    const pt = check(await buttonPoint(selector), 'visible input target ' + selector);
    await p.tap(pt.x, pt.y); return pt;
  };
  // Frame an item, like panning the shelf, before sending a real input. Checking the DOM hit avoids toolbar buttons.
  const aim = async (id) => {
    await q((L, id) => { const c = L.itemById(id).cell, f = L.cam.fitShelf(); L.cam.set(c.cx, c.yf + L.SH.H / 2, f.dist * 0.65); L.cam.snap(); }, id);
    let previous;
    return check(await until(async () => {
      await frame();
      const pt = await q((L, id) => {
      const c = L.itemById(id).cell, r = L.cellRect(c);
      if (!r) return null;
      for (const v of [0.5, 0.35, 0.65]) {
        const x = r.x + r.w / 2, y = r.y + r.h * v;
        const hit = document.elementFromPoint(x, y);
        if (x < 16 || y < 60 || x > innerWidth - 16 || y > innerHeight - 36 || hit?.id !== 'stage') continue;
        hit.dispatchEvent(new PointerEvent('pointermove', { pointerId: 23, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true }));
        if (window.__orbit.STATE.hoverItem === c.it.gi) return { x, y };
      }
      return null;
      }, id);
      const stable = pt && previous && Math.hypot(pt.x - previous.x, pt.y - previous.y) < 3;
      previous = pt;
      return stable && pt;
    }), 'unobstructed shelf target for ' + id);
  };
  const tapCubby = async (id) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const pt = await aim(id);
      await p.tap(pt.x, pt.y);
      // Software WebGL can hold the CDP press past the stage's 600 ms tap threshold.
      // Retry a measured long press only while the shelf is still idle.
      const longPress = await q(L => window.microStageHold >= 600 && L.looking() === 'overview' && !L.qa.micro.state().active);
      if (!longPress) return;
      p.log('Stage received a long press on ' + id + ', repeating the tap.');
    }
  };
  const start = (id, game) => q((L, id, game) => L.qa.micro.start(L.itemById(id).gi, game), id, game);
  const pickButton = async (win, unseen = false) => {
    const idx = await q((L, win, unseen) => {
      const found = L.store.get('micro.fails', {});
      return L.qa.micro.state().choices.findIndex(c => c.win === win && (!unseen || !found[c.id]));
    }, win, unseen);
    check(idx >= 0, 'requested choice is available');
    await tapButton('.lumen-mc-btn[data-i="' + idx + '"]');
  };
  const replay = '.lumen-mreplay';
  const reset = () => q(L => {
    const all = L.stickers.all();
    for (const k of Object.keys(all)) if (k.startsWith('cubby-')) delete all[k];
    L.store.set('stickers', all);
    for (const k of ['micro.played', 'micro.off', 'micro.fails']) L.store.del(k);
    L.qa.micro.setStreak(0); L.qa.micro.speed(1);
  });
  const checkMemory = async (id) => check(await memory(id), id + ' opened its own memory and released the lock');
  const assertDirect = async (id) => { await tapCubby(id); await checkMemory(id); };
  const closePanel = async () => { await p.click('.lumen-modal .lumen-x'); await until(() => q(L => L.calm())); };

  await p.goto('/', 3200);
  const saved = await q(() => Object.fromEntries(Object.entries(localStorage)));
  const view = await q(L => ({ w: innerWidth, h: innerHeight, phone: L.phone() }));
  try {
    await q(L => {
      document.querySelector('#onboardSkip')?.click(); L.qa.tempers.auto(false); L.qa.tempers.clear(); L.companions(false);
      window.microInputs = [];
      for (const type of ['pointerdown', 'pointerup', 'click']) window.addEventListener(type, e => {
        const st = window.__orbit.STATE;
        const now = performance.now();
        if (e.target.id === 'stage' && type === 'pointerdown') { window.microStageDown = now; window.microStageHold = 0; }
        if (e.target.id === 'stage' && type === 'pointerup') window.microStageHold = now - window.microStageDown;
        window.microInputs.push([type, e.target.id || e.target.className, Math.round(e.clientX), Math.round(e.clientY), st.mode, st.hoverItem, Math.round(now)]);
        if (window.microInputs.length > 9) window.microInputs.shift();
      }, true);
    });
    await reset();
    const layout = await q(L => ({ marked: L.qa.micro.marked(), choice: L.qa.micro.choiceIds(), all: L.itemCells().map(c => c.it.data.id) }));
    const props = ['prop-key', 'prop-mug', 'prop-mitten', 'prop-boat', 'prop-seedling'];
    check(layout.marked.length === Math.round(layout.all.length / 3) && props.every(id => layout.marked.includes(id)), 'one third marked including all five Hi3D props', layout.marked.length + '/' + layout.all.length);
    check(layout.choice.length === 8, 'eight choice cubbies');
    await p.shot('marked-shelf');
    const plain = layout.all.find(id => !layout.marked.includes(id));
    await assertDirect(plain);
    check(!await buttonPointFast(), 'unmarked memory has no replay pill');
    await back();
    const games = layout.marked.filter(id => !layout.choice.includes(id));
    const [first, second, third] = games;
    await q((L, id) => L.open(L.itemById(id).gi), first);
    await checkMemory(first);
    check(!await buttonPointFast(), 'unplayed marked memory has no replay pill');
    await back();

    const pt = await aim(first);
    await q((L, pt) => {
      document.getElementById('stage').dispatchEvent(new PointerEvent('pointermove', { pointerId: 23, pointerType: 'mouse', isPrimary: true, clientX: pt.x, clientY: pt.y, bubbles: true }));
    }, pt);
    check(await until(() => q((L, id) => { const tip = window.__orbit.UI.tip; return window.__orbit.STATE.hoverItem === L.itemById(id).gi && tip.classList.contains('on') && tip.querySelector('.tip-hint').textContent.includes('This one has a game'); }, first)), 'visible hover tip names the game');
    await speed(0);
    await tapCubby(first);
    check(await phase('rule'), 'marked shelf tap starts the rule');
    const splash = await q(() => { const b = document.querySelector('.lumen-msplash b'), n = b.parentNode; return { font: parseFloat(getComputedStyle(b).fontSize), color: getComputedStyle(b).color, bg: getComputedStyle(n).backgroundColor, w: n.offsetWidth, h: n.offsetHeight }; });
    check(splash.font >= 40 && splash.font <= 56 && splash.w >= 160 && splash.h >= 60 && splash.color === 'rgb(255, 255, 255)' && splash.bg === 'rgb(29, 29, 43)', 'legible 40–56 px rule splash', splash);
    await p.sleep(420); await p.shot('splash');
    await speed(1); const ruleStart = Date.now();
    check(await phase('play'), 'five-second timer begins after the splash');
    check(Date.now() - ruleStart >= 950, 'rule remained up for its reading time');
    await speed(0.2);
    const timer = await q(() => { const b = document.querySelector('.lumen-mt-skip').getBoundingClientRect(), t = document.querySelector('.lumen-mt .bar').getBoundingClientRect(); return { w: b.width, h: b.height, bar: t.height }; });
    check(timer.bar >= 14 && timer.w >= 44 && timer.h >= (view.phone ? 44 : 28), 'timer and skip meet target size', timer);
    await p.shot('timer');
    await tapButton('.lumen-mt-skip');
    await checkMemory(first);
    check(await q((L, id) => L.qa.micro.played(id) === 'skip', first), 'skipped game recorded');
    check(await buttonPoint(replay), 'played five-second game exposes its replay pill');
    await tapButton(replay); check(await phase('rule'), 'five-second game replays from its memory');
    await p.key('Escape');
    check(!(await state()).locked && !(await state()).active, 'Escape releases the game');
    await assertDirect(first); await back(); await speed(1);

    for (const [id, win] of [[props[0], true], [props[1], false], [props[2], false]]) {
      await tapCubby(id); check(await phase('choose'), id + ' shows choices from a shelf tap');
      const buttons = await q(() => [...document.querySelectorAll('.lumen-mc-btn')].map(b => { const r = b.getBoundingClientRect(); return { visible: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1, h: r.height }; }));
      const s = await state();
      check(buttons.length === 3 && buttons.every(b => b.visible && b.h >= (view.phone ? 44 : 30)) && s.choices.filter(c => c.win).length === 1, 'all three choices fit in viewport and exactly one wins', buttons);
      if (id === props[0]) await p.shot('choices-key');
      const before = await q(L => L.qa.micro.fails().n);
      await pickButton(win); check((await state()).won === win, id + ' choice resolved as expected');
      if (!win) {
        const caption = await q(() => document.querySelector('.lumen-mcap').textContent);
        check(caption.startsWith('FAIL ' + (before + 1) + '/24') && caption.length > 20, 'live fail count and caption', caption);
        await p.sleep(620); await p.shot(id === props[1] ? 'fail-mug' : 'fail-mitten');
      }
      await checkMemory(id);
      check(await hasSticker('cubby-' + id) === win, id + ' awards a sticker only for the working choice');
      await back(); await assertDirect(id);
      if (id === props[1]) {
        const pill = check(await buttonPoint(replay), 'played choice shows the replay control');
        check(pill.h >= 44, 'replay pill is at least 44 px tall');
        await p.shot('memory-replay');
        await tapButton(replay); check(await phase('choose'), 'memory replay opens choices');
        await pickButton(false, true); await checkMemory(id);
        check(await q(L => L.qa.micro.fails().n) === before + 2, 'real memory replay collects an unseen fail');
      }
      await back();
    }
    check(await q(L => L.qa.micro.fails().n) === 3, 'three unique failures persisted');
    await q(L => L.qa.micro.setStreak(0));
    for (const [i, id] of [second, third, props[3]].entries()) {
      await tapCubby(id);
      if (i === 2) { check(await phase('choose'), 'third win starts at the paper boat'); await pickButton(true); }
      else { check(await phase('rule'), 'streak game started'); await q(L => L.qa.micro.win()); }
      if (i === 2) {
        check(await until(() => q(() => [...document.querySelectorAll('.lumen-shout span')].some(n => n.textContent === 'HOT STREAK'))), 'third win raises HOT STREAK');
        await p.shot('hot-streak'); check(await hasSticker('cubby-hot-streak'), 'streak sticker awarded');
      }
      await checkMemory(id); await back();
    }
    await p.click('#btnArcade');
    check(await until(() => q(() => document.querySelectorAll('.lumen-mslot').length === 24 && document.querySelectorAll('.lumen-mcollection-item').length === 8)), 'arcade lists all 24 slots and eight items');
    await tapButton('.lumen-mslot.seen'); check(await q(() => document.querySelector('.lumen-mcaption').textContent.length) > 6, 'seen slot reveals its caption on tap');
    await q(() => document.querySelector('.lumen-mcollection').scrollIntoView({ block: 'end', behavior: 'instant' }));
    await frame(); await p.shot('fail-collection');
    await tapButton('.lumen-mcollection-item[data-item="prop-seedling"]');
    check(await phase('choose'), 'arcade brings the selected cubby into the choice screen');
    await p.key('2'); check((await state()).picked, 'digit key selects a real option'); await checkMemory('prop-seedling'); await back();
    check(await q(L => L.qa.micro.streak()) === 3, 'optional collection play preserves the streak');

    await reset();
    const collected = await q(L => {
      const M = L.qa.micro, awards = {};
      L.on('sticker', id => { awards[id] = (awards[id] || 0) + 1; }, 'room');
      const leave = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      let unseenFirst = true;
      for (const id of M.choiceIds()) {
        const gi = L.itemById(id).gi;
        for (let i = 0; i < 3; i++) {
          if (!M.choose(gi, true)) return { error: 'start ' + id };
          const found = L.store.get('micro.fails', {});
          const choices = M.state().choices;
          const unseen = choices.filter(c => !c.win && !found[c.id]);
          unseenFirst &&= unseen.length === Math.min(2, 3 - i);
          if (!unseen.length || !M.pick(choices.indexOf(unseen[0]))) return { error: 'missing outcome ' + id };
          leave();
        }
        for (let j = 0; j < 2; j++) {
          if (!M.choose(gi, true)) return { error: 'repeat ' + id };
          M.pick(M.state().choices.findIndex(c => c.win)); leave();
        }
      }
      return { ...M.fails(), awards, unseenFirst, streak: M.streak() };
    });
    check(collected.n === 24 && collected.total === 24 && collected.unseenFirst, 'every distinct authored fail is reachable with unseen choices first', collected);
    check([5,12,24].every(n => collected.awards['cubby-fails-' + n] === 1), '5, 12 and 24 milestones each award exactly once');
    check(layout.choice.every(id => collected.awards['cubby-' + id] === 1) && collected.streak === 0, 'replay never repeats a sticker or increments the streak');
    await p.click('#btnArcade');
    check(await q(() => document.querySelector('.lumen-mtotal').textContent === 'FAIL 24/24' && document.querySelectorAll('.lumen-mslot.seen').length === 24), 'full collection displayed as FAIL 24/24');
    await tapButton('.lumen-micro-toggle');
    check((await state()).off && await q(L => !L.settings.get('cubbyGames')), 'arcade toggle disables games');
    await closePanel(); await assertDirect(first);
    check(!await buttonPointFast(), 'games off hides replay'); await back();
    check(!await q(L => L.api.micro.demo()), 'games off disables the demo');
    await q(L => L.settings.set('cubbyGames', true));
    await reset();
    check(await q(L => L.api.micro.demo()) && !await q(L => L.api.micro.demo()), 'demo starts only when calm');
    check(await until(async () => { const s = await state(); return s.demo && s.over && s.won; }, 12000), 'the demo bot wins on the paper boat');
    check(await until(async () => !(await state()).active) && !await hasSticker('cubby-prop-boat') && !await q(L => L.qa.micro.played('prop-boat')) && !await q(L => L.looking() === 'item'), 'demo releases lock without changing visitor progress');

    await start(first, 'dust');
    await p.resize(view.w === 390 ? 440 : 1030, view.h - 55, view.phone);
    check(await until(async () => !(await state()).locked && !(await state()).active), 'real viewport resize releases lock');
    await p.resize(view.w, view.h, view.phone); await p.sleep(400);
    check(JSON.stringify(layout.marked.slice().sort()) === JSON.stringify((await q(L => L.qa.micro.marked())).sort()), 'marked IDs survive a real resize');
    await start(first, 'dust'); await q(L => L.emit('built'));
    check(!(await state()).locked, 'shelf rebuild releases lock');
    await start(first, 'dust'); await p.click('#btnArcade');
    check(await until(async () => !(await state()).locked), 'arcade panel releases lock'); await closePanel();
    await start(first, 'dust'); await q(() => window.__orbitStats.setScene('galaxy'));
    check(await until(async () => !(await state()).locked), 'scene switch releases lock');
    await q(() => window.__orbitStats.setScene('shelf')); await p.sleep(500);

    const allGames = await q(L => L.qa.micro.games());
    check(allGames.length === 11, 'all eleven original games are registered', allGames);
    for (const id of allGames) {
      await speed(3); check(await start(first, id), id + ' starts');
      check(await phase('play'), id + ' enters play');
      if (id === 'wind') {
        await speed(0.05);
        for (let i = 0; i < 10; i++) await p.key(' ');
        check((await state()).won, 'ten real Space presses wind it up');
      } else if (id === 'dust') {
        await speed(0.04);
        await q(L => L.cam.snap()); await p.sleep(200);
        for (let row = 0; row < 6 && !(await state()).over; row++) {
          const r = (await state()).rect, y = r.y + r.h * (0.09 + row * 0.16);
          await p.drag(r.x + r.w * 0.04, y, r.x + r.w * 0.96, y + 4, 10);
        }
        check((await state()).won, 'real drag strokes clean the cubby');
      } else if (id === 'cat') {
        await speed(0.1); await q(L => L.cam.snap()); await frame();
        const target = check(await until(() => q(L => {
          const { ip, rect } = L.qa.micro.state();
          if (!ip || !rect) return null;
          for (const pt of [ip, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 3 }]) {
            if (document.elementFromPoint(pt.x, pt.y)?.matches('.lumen-micro-in')) return pt;
          }
          return null;
        })), 'sleeping cubby receives stage input');
        await p.tap(target.x, target.y);
        check((await state()).over && !(await state()).won, 'touching the sleeping cat loses');
      } else if (id === 'hold') {
        await speed(0.2);
        await q(() => document.querySelector('.lumen-micro-in').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: 100, clientY: 100, bubbles: true })));
        await speed(3); check(await until(async () => (await state()).won), 'a sustained hold wins');
      } else { await q(L => L.qa.micro.win()); }
      await speed(3); await checkMemory(first); await back();
    }
  } catch (error) {
    p.log('Input state at failure', JSON.stringify(await q(L => ({ mode: L.looking(), item: L.item(window.__orbit.STATE.item)?.data?.id, game: L.qa.micro.state(), inputs: window.microInputs }))));
    await p.shot('failure-context');
    throw error;
  } finally {
    await q((L, saved) => {
      L.qa.micro.speed(1); L.qa.tempers.auto(true); L.companions(true);
      for (const k of Object.keys(localStorage)) if (!(k in saved)) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(saved)) if (localStorage.getItem(k) !== v) localStorage.setItem(k, v);
    }, saved);
  }
  function buttonPointFast() { return q(() => !!document.querySelector('.lumen-mreplay')); }
}
