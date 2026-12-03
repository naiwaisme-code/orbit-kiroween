// Shared by the two dust QA runs. Stage taps use the engine's measured 600 ms click limit.
export function dustRoomQA(p) {
  const q = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen, ...' + JSON.stringify(args) + ')');
  const frame = () => q(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const until = async (read, ms = 15000) => {
    const end = Date.now() + ms;
    do { const value = await read(); if (value) return value; await p.sleep(75); } while (Date.now() < end);
    return null;
  };
  const check = (value, label, detail = '') => {
    if (!p.assert(value, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label);
    return value;
  };
  const boot = async () => {
    await p.goto('/', 0);
    await until(() => q(L => !!L?.qa.clean && !!L.itemCells().length && !!window.__orbitStats), 40000);
    const original = await q(() => Object.fromEntries(Object.entries(localStorage)));
    await q(L => {
      document.querySelector('#onboardSkip')?.click();
      L.qa.tempers.auto(false); L.qa.tempers.clear(); L.companions(false);
      const trace = window.dustQA = { down: null, hold: 0, serial: 0, mark: {}, card: [], shouts: [], reminders: 0 };
      for (const type of ['pointerdown', 'pointerup']) window.addEventListener(type, e => {
        if (!e.target.matches('#stage, .lumen-input')) return;
        if (type === 'pointerdown') { trace.down = performance.now(); trace.hold = 0; }
        else if (trace.down !== null) { trace.hold = performance.now() - trace.down; trace.down = null; trace.serial++; }
      }, true);
      new MutationObserver(records => {
        for (const record of records) for (const n of record.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.matches('.lumen-shout')) {
            trace.shouts.push(n.textContent);
            const state = L.qa.td.state();
            if (state?.over) trace.endSeconds = state.t;
          }
          if (n.matches('.lumen-say') && n.textContent.includes('Still asleep. Out of protest.')) trace.reminders++;
        }
        for (const [key, selector] of [['pick', '.td-pick'], ['intro', '.td-tut'], ['wave', '.td-wave']]) {
          if (!trace.mark[key] && document.querySelector(selector)) trace.mark[key] = performance.now();
        }
      }).observe(document.querySelector('.app'), { childList: true, subtree: true });
      const draw = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (txt, ...rest) {
        if (this.canvas.width === 1080 && this.canvas.height === 1350) trace.card.push(txt);
        return draw.call(this, txt, ...rest);
      };
    });
    await until(() => q(L => L.calm()));
    return original;
  };
  const button = async selector => {
    let prev;
    const pt = await until(async () => {
      await frame();
      const next = await q((_, selector) => {
        const b = document.querySelector(selector);
        if (!b || b.disabled || b.closest('[hidden]')) return null;
        if (b.closest('.lumen-modal')) b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        return b.contains(document.elementFromPoint(x, y)) && { x, y, h: r.height };
      }, selector);
      const steady = next && prev && Math.hypot(next.x - prev.x, next.y - prev.y) < 2;
      prev = next; return steady && next;
    });
    if (!pt) throw Error('Unreachable button: ' + selector);
    await p.tap(pt.x, pt.y);
    return pt;
  };
  const aim = async (id, arcade = false) => {
    await q((L, id) => {
      const c = L.itemById(id).cell, fit = L.cam.fitShelf();
      if (!L.active) L.companions(false);
      L.cam.set(c.cx, c.yf + L.SH.H / 2, Math.min(fit.dist * .7, 11)); L.cam.snap();
    }, id);
    let prior;
    const stable = await until(async () => {
      await frame();
      const pt = await q((L, id, arcade) => {
        const c = L.itemById(id).cell, r = L.cellRect(c);
        if (!r) return null;
        for (const v of [.5, .36, .64]) {
          const x = r.x + r.w / 2, y = r.y + r.h * v, hit = document.elementFromPoint(x, y);
          if (!hit?.matches(arcade ? '.lumen-input' : '#stage') || y < 45) continue;
          if (!arcade) {
            hit.dispatchEvent(new PointerEvent('pointermove', { pointerId: 22, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true }));
            if (window.__orbit.STATE.hoverItem !== c.it.gi) continue;
          }
          return { x, y };
        }
        return null;
      }, id, arcade);
      const result = pt && prior && Math.hypot(pt.x - prior.x, pt.y - prior.y) < 3;
      prior = pt; return result && pt;
    });
    if (!stable) throw Error('No visible cubby target: ' + id);
    return stable;
  };
  const tapItem = async (id, accepted, arcade = false) => {
    for (let i = 0; i < 4; i++) {
      const pt = await aim(id, arcade), before = await q(() => window.dustQA.serial);
      await p.tap(pt.x, pt.y);
      if (await until(accepted, 1600)) return true;
      const measurement = await q(() => ({ n: window.dustQA.serial, ms: window.dustQA.hold }));
      if (measurement.n <= before || measurement.ms < 600) {
        p.log('Cubby input state', await q(L => ({ mode: L.looking(), target: window.__orbit.STATE.hoverItem, micro: L.qa.micro.state(), clean: L.qa.clean.state().phase, td: L.qa.td.state(), take: L.itemById('prop-key')?.take, hold: window.dustQA.hold })));
        return false;
      }
      p.log('Measured ' + Math.round(measurement.ms) + ' ms hold on ' + id + ', retrying the tap.');
    }
    return false;
  };
  const restore = saved => q((L, saved) => {
    L.qa.td.holdPresentation(false); L.qa.td.speed(1); L.qa.td.bot(false); L.qa.clean.abort(); L.qa.clean.speed(1); L.cam.release();
    for (const k of Object.keys(localStorage)) if (!(k in saved)) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
  }, saved);
  return { q, until, check, boot, button, aim, tapItem, frame, restore };
}

export default async function dustNight(p) {
  const { q, until, check, boot, button, tapItem, restore } = dustRoomQA(p);
  const saved = await boot();
  const state = () => q(L => L.qa.td.state());
  const phase = name => until(async () => { const s = await state(); return s?.phase === name && s; });
  const go = (daily, hold = false) => q((L, daily, hold) => {
    window.dustQA.card = []; window.dustQA.shouts = []; L.qa.td.holdPresentation(hold); L.arcade.play('td', { daily });
  }, !!daily, hold);
  const close = async () => {
    await q(() => { const d = document.querySelector('#recapDialog'); if (d.open) d.close(); });
    await until(() => q(L => !L.active && L.calm()));
  };
  const restored = () => until(() => q(L => {
    const r = L.qa.td.restored(); return r.active === null && r.exposure > .93 && r.offsets === 0 && r.dimmed === 0 && !document.querySelector('.td-tap') && r;
  }));
  const card = async (label, line) => {
    const rendered = await until(() => q(() => document.querySelector('#recapDialog[open] img') && window.dustQA.card.join(' ')), 25000);
    const candidates = Array.isArray(line) ? line : [line];
    const observed = await q(() => window.dustQA.shouts);
    check(rendered && candidates.some(text => rendered.includes(text) && observed.some(s => s.startsWith(text))), label + ' displays its verdict on the final moment and result card', rendered);
    return rendered;
  };
  const rate = () => q(L => new Promise(resolve => {
    const run = { start: L.qa.td.state().t, dt: 0 };
    L.on('shelf', dt => {
      if (run.done) return; run.dt += dt;
      if (run.dt >= 1) { run.done = true; resolve((L.qa.td.state().t - run.start) / run.dt); }
    }, 'always');
  }));
  const choice = async wave => {
    const options = await until(() => q(() => {
      const list = document.querySelector('.lumen-modal.on .lumen-choices');
      return list?.children.length === 3;
    }), 50000);
    check(options, 'three upgrade choices after wave ' + wave);
    await button('.lumen-modal.on .lumen-choice');
    await until(() => q((L, wave) => L.qa.td.state()?.wave === wave + 1, wave));
  };
  const captureBoss = async (kind, shoot) => {
    const boss = await until(async () => {
      const s = await state(); return s?.boss === kind && s;
    }, 40000);
    check(boss, 'the final wave spawns the ' + (kind === 'prince' ? 'Lint Prince' : 'Lint King'));
    if (!shoot) return;
    await q((L, pos) => { L.qa.td.speed(.1); L.cam.set(pos[0], pos[1], 8); L.cam.snap(); }, boss.bossPos);
    await until(() => q(L => {
      const b = L.qa.td.state()?.bossPos;
      if (!b) return null;
      const pt = L.toScreen(b);
      return pt.ok && Math.abs(pt.x - innerWidth / 2) < innerWidth * .16 && Math.abs(pt.y - innerHeight / 2) < innerHeight * .16;
    }));
    await p.shot('lint-prince');
    await q(L => { L.cam.fitShelf(); L.cam.snap(); L.qa.td.speed(24); });
  };
  try {
    check(await restored(), 'the cabinet starts at normal exposure without offsets or dimmed cells');
    await p.click('#btnArcade');
    check(await until(() => q(() => document.querySelector('.lumen-game-tile[data-game="td"] .lumen-daily-btn')?.textContent)), 'the Arcade offers a Dust Night daily');
    await p.click('.lumen-game-tile[data-game="td"]');
    const times = await until(() => q(() => window.dustQA.mark.wave && window.dustQA.mark), 22000);
    check(times && times.pick && times.intro && times.wave, 'the chooser, tutorial and first wave appear without input');
    check(times.intro - times.pick >= 3800 && times.intro - times.pick < 6800 && times.wave - times.intro >= 2700 && times.wave - times.intro < 5700, 'four-second automatic start and three-second tutorial', times);
    check((await state()).mode === 'short', 'the default starts the short night');
    if ((await state()).panning) {
      const before = (await state()).cameraY;
      const screen = await q(() => ({ w: innerWidth, h: innerHeight }));
      await p.drag(screen.w * .5, screen.h * .68, screen.w * .5, screen.h * .38, 4);
      check(await until(async () => Math.abs((await state()).cameraY - before) > .1), 'dragging the phone shelf pans the active camera');
    }
    await q(L => L.qa.td.speed(5));
    check(await until(() => q(() => window.dustQA.reminders === 1), 25000), 'the sleeping mug gives a single eight-second reminder');
    await q(L => L.qa.td.speed(1));
    // Repeat the visuals at a readable pace for the screenshots. The first run measured the unmodified clock.
    await q(L => { L.arcade.quit(); L.qa.td.holdPresentation(true); L.arcade.play('td'); });
    check(await phase('pick'), 'the length chooser opens first');
    check(await q(() => [...document.querySelectorAll('.td-pickbtn')].every(b => b.getBoundingClientRect().height >= 56) && document.querySelector('.td-pickbtn.main b')?.textContent === 'Short night (90 s)' && document.querySelector('.td-pickbtn[data-mode="long"] b')?.textContent === 'Long night (3 min)'), 'both large buttons show their lengths and Short is selected');
    await p.shot('start-screen');
    await button('.td-pickbtn[data-mode="short"]');
    const intro = check(await phase('intro'), 'the Short button starts its tutorial');
    check(intro.W === 3 && intro.mode === 'short' && intro.crumbs === 6 && intro.cost === 3 && intro.awake.length === 4 && !intro.awake.includes('prop-mug'), 'short night starts with four awake props, six crumbs and a sleeping mug');
    const anchor = await until(() => q(L => {
      const text = document.querySelector('.td-tut.on b'), finger = document.querySelector('.td-tap'), r = L.cellRect(L.itemById('prop-mug').cell);
      if (!text || !finger || !r) return null;
      const x = parseFloat(finger.style.left), y = parseFloat(finger.style.top);
      return x >= Math.max(0, r.x) && x <= Math.min(innerWidth, r.x + r.w) && y >= Math.max(0, r.y) && y <= Math.min(innerHeight, r.y + r.h) && { text: text.textContent, size: parseFloat(getComputedStyle(text).fontSize) };
    }), 3500);
    check(anchor && anchor.text === 'Tap an ornament to wake it.' && anchor.size >= 32 && await q(() => document.querySelector('.td-tut em').textContent === 'The mug is asleep. Waking costs 3 crumbs. You have 6.'), 'the large tutorial points directly at the visible enamel mug', anchor);
    await p.shot('tutorial');
    const first = await state();
    const id = 'prop-mug';
    check(await tapItem(id, () => q((L, id) => L.qa.td.state()?.awake.includes(id), id), true), 'a real tap wakes the sleeping tower');
    check((await state()).crumbs === first.crumbs - first.cost, 'waking the tower spends the displayed crumb price');
    const info = id => q((L, id) => [...document.querySelectorAll('.lumen-say.on')].find(n => n.querySelector('strong')?.textContent === L.itemById(id).data.title + ' · Lv 1')?.textContent, id);
    check(await tapItem(id, () => info(id), true), 'a second real tap displays the same tower name, level and ability');
    check((await info('prop-mug')).includes('Splashes coffee.'), 'the enamel mug explains its slowing effect');
    await p.shot('tower-info');
    await q(L => L.qa.td.skipToWave(1));
    check(await phase('wave'), 'wave one opens');
    const title = await q(() => {
      const hud = document.querySelector('.lumen-hud').getBoundingClientRect(), pill = document.querySelector('.td-wave');
      if (!pill) return null;
      const r = pill.getBoundingClientRect();
      return { gap: r.top - hud.bottom, bg: getComputedStyle(pill).backgroundColor, visible: r.left >= 0 && r.right <= innerWidth, text: pill.textContent };
    });
    check(title && title.gap >= 3 && title.gap <= 12 && title.visible && title.bg === 'rgb(250, 247, 255)' && title.text.includes('Light Dusting'), 'the opaque wave pill sits immediately below the actual HUD', title);
    await p.shot('wave-title');
    await q(L => L.qa.td.holdPresentation(false));
    const plan = (await state()).firstWave;
    check(plan.length === 4 && plan.every(s => s.startsWith('normal@')), 'wave one has four slow dust bunnies', plan);
    const normal = await rate(); await button('.td-ff'); const fast = await rate();
    check(normal > .85 && normal < 1.15 && fast > 1.8 && fast < 2.2 && await q(() => document.querySelector('.td-ff').getAttribute('aria-pressed') === 'true'), 'the 2× control doubles simulated wave time', [normal, fast]);
    await p.key(' '); check(!(await state()).ff, 'Space switches speed when no tower is selected');
    await q(L => L.qa.td.crumbs(9)); await p.key('ArrowRight');
    for (let n = 0; n < 8; n++) { const s = await state(); if (!s.awake.includes(s.cursor)) break; await p.key('ArrowDown'); }
    const cursor = (await state()).cursor;
    await p.key(' '); check((await state()).awake.includes(cursor) && !(await state()).ff, 'arrow selection keeps Space available to wake a tower');
    check(await until(() => q(L => { const x = L.qa.td.restored(); return x.exposure < .65 && x.dimmed > 10; })), 'night exposure and dimming are active');
    await q(L => { L.qa.td.wakeAll(); L.qa.td.speed(24); });
    await choice(1);
    await q(L => L.qa.td.speed(5)); await choice(2);
    await captureBoss('prince', !(await q(L => L.phone())));
    await q(L => L.qa.td.speed(24));
    await card('short win', 'The Lint Prince went home to tell his uncle.');
    const seconds = await q(() => window.dustQA.endSeconds);
    check(seconds >= 78 && seconds <= 115, 'the full short night runs about 90 unaccelerated simulation seconds', seconds);
    await close(); check(await restored(), 'winning restores exposure, offsets and every cubby');
    // Walk the original long night through all six waves, including both tier choices and the original boss.
    await go(false, true);
    const long = await button('.td-pickbtn[data-mode="long"]');
    const longIntro = await state();
    check(long.h >= 56 && longIntro.W === 6 && longIntro.awake.length === 5, 'the Long night button starts six waves with all five props awake');
    check(await q(L => {
      const cue = document.querySelector('.td-tap'), r = cue?.getBoundingClientRect();
      return document.querySelector('.td-tut b')?.textContent === 'Tap a sleeping ornament to wake it.' && r && r.top >= 0 && r.left >= 0 && r.top < innerHeight && r.left < innerWidth;
    }), 'the long tutorial points to an on-screen sleeping ornament');
    await q(L => { L.qa.td.holdPresentation(false); L.qa.td.wakeAll(); L.qa.td.speed(30); });
    for (let wave = 1; wave < 6; wave++) await choice(wave);
    await captureBoss('king', false);
    await card('long win', ['The Lint King has been vacuumed into legend.', 'The Lint King fell to a lone mitten.']); await close();
    const dailyFirst = async () => {
      await go(true);
      await q(L => { L.qa.td.wakeAll(); L.qa.td.speed(24); });
      const s = await until(async () => { const x = await state(); return x?.spawnLog.length >= 4 && x; }, 40000);
      check(s && s.daily && s.W === 3, 'daily plays the same short format');
      return [s.firstWave, s.spawnLog.slice(0, 4)];
    };
    const a = await dailyFirst();
    await q(L => L.arcade.quit()); check(await restored(), 'quitting restores the room');
    const b = await dailyFirst();
    check(JSON.stringify(a) === JSON.stringify(b), 'two dailies reproduce all four scheduled times, types, lanes and entry sides', b);
    await choice(1);
    await q(L => L.qa.td.bite('prop-key', .5));
    await choice(2);
    await q(L => L.qa.td.bite('prop-mitten', 1));
    const post = await until(() => q(() => document.querySelector('#recapDialog[open] .lumen-post-preview')?.textContent), 50000);
    const daily = await q(L => L.daily.result('td'));
    check(daily && /^[🟩🟨🟥]{3}$/u.test(daily.grid) && [...daily.grid][1] === '🟨' && [...daily.grid][2] === '🟥' && post.includes(daily.grid), 'the daily card displays the three observed wave results', daily?.grid);
    await close();
    for (const [mode, wave, boss, name, line] of [
      ['short', 1, '', 'early loss', 'The bunnies did not even need the whole night.'],
      ['short', 3, '', 'last-wave loss', 'Dawn was right there. So was the dust.'],
      ['short', 3, 'prince', 'Prince loss', 'Beaten by the Lint Prince. He is still learning.'],
      ['long', 6, 'king', 'King loss', 'The Lint King sends his regards. Also a small cough.'],
    ]) {
      await go(false);
      await q((L, mode, wave, boss) => {
        const td = L.qa.td; td.mode(mode); td.skipToWave(wave); td.speed(1);
        if (boss) td.spawn(boss);
        const count = mode === 'short' ? 8 : 10;
        for (const c of L.itemCells().slice(0, count)) td.bite(c.it.data.id, 1);
      }, mode, wave, boss);
      await card(name, line); await close();
    }
    check(await restored(), 'losing restores exposure, offsets and every cubby');
  } finally { await restore(saved); }
}
