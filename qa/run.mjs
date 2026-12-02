// Shared by the two shelf games. All taps go through CDP at a verified, visible DOM target.
export function arcadeChecks(p) {
  const read = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen, ...' + JSON.stringify(args) + ')');
  const frame = () => read(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  const wait = async (readValue, label, ms = 22000) => {
    const until = Date.now() + ms;
    do {
      const value = await readValue();
      if (value) return value;
      await p.sleep(75);
    } while (Date.now() < until);
    throw Error('Timed out waiting for ' + label);
  };
  const check = (value, label, detail = '') => {
    if (!p.assert(value, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label);
    return value;
  };
  const tap = async (selector, received = null) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const point = await wait(() => read((L, selector) => {
        const node = document.querySelector(selector);
        if (!node || node.disabled || node.closest('[hidden]')) return false;
        if (node.closest('.lumen-panel')) node.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const r = node.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        return x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && node.contains(document.elementFromPoint(x, y)) && { x, y };
      }, selector), selector);
      await p.tap(point.x, point.y);
      if (!received) return;
      await frame();
      if (await received()) return;
      if (await read(() => window.shelfPressMs < 600)) break;
      p.log('Repeating a measured long press on', selector);
    }
    throw Error('Tap did not reach ' + selector);
  };
  const setup = async () => {
    await p.goto('/', 0);
    await wait(() => read(L => L?.S()?.cells.length && L.prop('prop-seedling') && document.querySelector('#btnArcade')), 'loaded shelf');
    const saved = await read(() => Object.fromEntries(Object.entries(localStorage)));
    await read(L => {
      document.querySelector('#onboardSkip')?.click(); L.qa.tempers.auto(false); L.qa.tempers.clear();
      let down = 0; window.shelfPressMs = 0;
      document.addEventListener('pointerdown', () => { down = performance.now(); }, true);
      document.addEventListener('pointerup', () => { window.shelfPressMs = performance.now() - down; }, true);
    });
    return saved;
  };
  const restore = saved => read((L, saved) => {
    L.arcade.quit(); document.querySelector('#recapDialog[open]')?.close();
    for (const key of Object.keys(localStorage)) if (!(key in saved)) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value);
  }, saved);
  const tile = async id => {
    await tap('#btnArcade', () => read(() => !!document.querySelector('.lumen-games')));
    const selector = '.lumen-game-tile[data-game="' + id + '"]';
    check(await read((L, sel) => !!document.querySelector(sel + ' .lumen-daily-btn'), selector), id + ' has an Arcade tile and Daily button');
    await tap(selector + ' .btn-main', () => read((L, id) => L.active === id, id));
  };
  const receipts = () => wait(() => read(L => {
    const img = document.querySelector('#recapDialog[open] img'), post = document.querySelector('#recapDialog[open] .lumen-post-preview');
    return L.active === null && img?.complete && img.naturalWidth > 0 && post && post.textContent;
  }), 'rendered card and share grid');
  const home = () => wait(() => read(L => L.active === null && L.qa.core.companionsOn() &&
    L.itemCells().every(({ it, cx, yf }) => Math.abs(it.ctr[0] - cx) < 0.07
      && Math.abs(it.ctr[1] - yf - it.bounds[0] * it.big - it.hover * 0.05) < 0.07
      && Math.abs(it.ctr[2] - 0.4 - it.hover * 0.12) < 0.07)), 'all rendered ornaments and companions at home');
  const close = async () => {
    await read(() => document.querySelector('#recapDialog[open]')?.close());
    await wait(() => read(L => L.calm()), 'room after card');
  };
  return { read, frame, wait, check, tap, setup, restore, tile, receipts, home, close };
}

export default async function shelfRun(p) {
  const { read, frame, wait, check, tap, setup, restore, tile, receipts, home, close } = arcadeChecks(p);
  const saved = await setup(), state = () => read(L => L.qa.run.state());
  const step = s => read((L, s) => { L.qa.run.advance(s); return L.qa.run.state(); }, s);
  const start = (daily = false, assist = false) => read((L, daily, assist) => {
    const q = L.qa.run; q.manual = true; q.pick = 'girl'; q.assist = assist;
    L.arcade.play('run', { daily });
  }, daily, assist);
  const lossLines = {
    bunny: 'Tripped on a dust bunny. It apologised. Nobody believed it.', mug: 'Run over by a mug.',
    boat: 'Sunk by a paper boat. On dry land.', tower: 'Lost to a tower of books. The books are fine.',
    orn: 'Tripped over a memory. It has not moved in years.', fall: 'Fell off the shelf. Shelves are tall, apparently.',
  };
  try {
    await read(L => { L.store.del('run.last'); L.store.del('run.assist'); L.qa.run.manual = true; });
    await tile('run');
    const pick = await read(() => [...document.querySelectorAll('.lumen-runpick-b')].map(b => [b.innerText.trim(), b.offsetWidth, b.offsetHeight]));
    check(pick.length === 2 && pick[0][0].endsWith('Girl') && pick[1][0].endsWith('Cat') && pick.every(b => b[1] >= 60 && b[2] >= 60), 'Girl and Cat are large, separate targets', pick);
    await frame(); await p.shot('buddy-pick');
    await tap('.lumen-runpick-a', () => read(L => L.qa.run.state().assist));
    await tap('.lumen-runpick-b[data-kind="cat"]', () => read(L => L.qa.run.state().kind === 'cat' && L.qa.run.state().mode === 'ready'));
    let s = await state();
    check(s.lives === 4 && s.maxLives === 4 && Math.abs(s.speed / (3.3 * s.laneK) - 0.85) < 0.00001, 'Assist grants four hearts and exactly 15% less speed', s.speed);
    const rule = await read(L => {
      const node = document.querySelector('.lumen-run-message.tutorial');
      return { line: node.querySelector('strong').textContent, font: parseFloat(getComputedStyle(node).fontSize), pulse: getComputedStyle(node.querySelector('.run-hand')).animationName, reduced: L.reduced() };
    });
    check(rule.line === 'Tap to jump. Tap again in the air to double jump.' && rule.font >= 24 && (rule.reduced ? rule.pulse === 'none' : rule.pulse !== 'none'), 'large tutorial gives both instructions and pulses the finger', rule);
    await frame(); await p.shot('jump-tutorial');
    check((await step(2.9)).mode === 'ready' && (await step(0.12)).mode === 'run', 'tutorial lasts three seconds before movement');
    await read(L => { L.qa.run.invincible = true; L.qa.run.clearPeak(); });
    await p.key(' '); s = await step(0.26);
    check(s.jumps === 1 && s.peak > 1 && s.dist > 0.2, 'a real Space press jumps while the runner travels', [s.peak, s.dist]);
    await tap('.lumen-input'); s = await step(0.3);
    check(s.jumps === 2 && s.peak > 2.1, 'a real stage tap in the air produces a higher second jump', s.peak);
    await step(1);
    await read(L => { L.qa.run.end(); L.qa.run.advance(0.3); });
    let post = await receipts(), last = await read(L => L.qa.run.last);
    check(last.won && last.grid && post.includes(last.grid) && await home(), 'time cap shows the rendered card and grid, restores every ornament and the companions', last.grid);
    check(await read(L => typeof L.arcade.best('run') === 'number' && L.stickers.has('run-first')), 'best distance and the first-run sticker are saved');
    await close();

    await read(L => { L.qa.run.manual = true; L.arcade.play('run'); });
    check((await state()).assist, 'the next round remembers Assist');
    await tap('.lumen-runpick-a', () => read(L => !L.qa.run.state().assist));
    check((await step(3.9)).mode === 'pick', 'both buddy choices are still available just before four seconds');
    s = await step(0.13);
    check(s.mode === 'ready' && s.kind === 'girl' && s.lives === 3 && Math.abs(s.speed / (3.3 * s.laneK) - 1) < 0.00001, 'at four seconds the other buddy starts with normal hearts and speed', [s.kind, s.lives]);
    await read(L => L.arcade.quit());
    await read(L => { L.qa.run.manual = true; L.arcade.play('run'); });
    check((await step(4.02)).kind === 'cat', 'a second automatic start alternates back to Cat');
    await read(L => L.arcade.quit());

    for (const [cause, title] of Object.entries(lossLines)) {
      await start(); await step(3.02);
      if (cause === 'bunny') {
        await read(L => { L.qa.run.spawn('bunny', 0.82); L.qa.run.advance(0.24); });
        s = await state(); check(s.lives === 2 && s.hits === 1, 'a real obstacle collision costs one heart', [s.lives, s.hits]);
        await read(L => { L.qa.run.invincible = true; L.qa.run.advance(9); });
        check((await state()).grid.startsWith('🟨'), 'a completed row with a lost heart stays yellow');
        await read(L => L.arcade.quit()); await start(); await step(3.02);
      }
      await read((L, cause) => {
        const q = L.qa.run; q.lives(1);
        if (cause === 'fall') { q.edge(); q.advance(0.05); }
        else if (cause === 'bunny') { q.spawn('bunny', 0.82); q.advance(0.24); }
        else q.impact(cause);
      }, cause);
      s = await state();
      const label = await read(() => document.querySelector('.lumen-run-message strong')?.textContent);
      check(s.mode === 'over' && s.cause === cause && label === title, cause + ' displays its exact line during the last tumble', label);
      if (cause === 'bunny') { await step(0.30); await frame(); await p.shot('final-tumble'); }
      await step(2.2); post = await receipts(); last = await read(L => L.qa.run.last);
      check(last.title === title && last.grid.endsWith('🟥') && post.includes(title) && post.includes(last.grid), cause + ' game-over opens its matching card and red row grid', last.grid);
      check(await home(), cause + ' ending restores the shelf');
      await close();
    }

    const patterns = [];
    for (let k = 0; k < 2; k++) {
      await start(true);
      const pattern = await read(L => {
        const q = L.qa.run; q.bot = true; q.advance(3.02);
        const before = q.state(); q.advance(15); const after = q.state();
        q.invincible = true; q.advance(26);
        return { before, after, log: q.spawnLog.slice(), seed: L.arcade.run.daily.seed };
      });
      if (!k) {
        check(pattern.after.row !== pattern.before.row && pattern.after.hurdles > 0 && pattern.after.hits === 0, 'single jumps clear the first 15 seconds and a full row without a heart loss', [pattern.after.row, pattern.after.hurdles, pattern.after.hits]);
        const early = pattern.log.filter(o => o.t < 15);
        check(early.length > 1 && early.every(o => o.type !== 'tower' && o.height < 1.6), 'every spawned obstacle in the first 15 seconds is within single-jump height', early.map(o => o.type));
      }
      patterns.push([pattern.seed, pattern.log.map(o => [o.type, o.x, o.row])]);
      await read(L => { L.qa.run.end(); L.qa.run.advance(0.3); });
      post = await receipts(); last = await read(L => L.qa.run.last);
      check(/Daily #\d+/i.test(post) && /^[🟩🟨]+$/u.test(last.grid) && post.includes(last.grid), 'daily time-up displays each row in the shared grid', last.grid);
      await close();
    }
    check(patterns[0][1].length >= 5 && JSON.stringify(patterns[0]) === JSON.stringify(patterns[1]), 'two daily rounds repeat every logged obstacle type, coordinate and row', patterns[0][1].length);

    await start(true, true);
    s = await read(L => { const q = L.qa.run; q.bot = true; q.advance(18.04); return q.state(); });
    check(s.assist && s.rt >= 15 && s.hits === 0 && s.hurdles > 1, 'Assist preserves single-jump clearance for the full first 15 seconds', [s.hurdles, s.hits]);
    await read(L => L.arcade.quit());

    await start(); await step(3.02);
    const size = await read(L => ({ w: innerWidth, h: innerHeight, cols: L.S().cols }));
    await p.resize(size.w < 700 ? 1280 : 390, size.w < 700 ? 800 : 844, size.w >= 700);
    await wait(() => read((L, n) => L.S().cols !== n && L.active === 'run', size.cols), 'real shelf rebuild');
    check((await state()).on && !await read(L => L.qa.core.companionsOn()), 'a real resize preserves play and keeps the wandering pair hidden');
    await read(L => { const q = L.qa.run; q.lives(1); q.impact('mug'); });
    await tap('.lumen-hud-btns button:last-child', () => read(L => L.active === null));
    await frame();
    check(await home() && !await read(() => !!document.querySelector('#recapDialog[open], .lumen-run-message')), 'quitting during the final tumble restores the room without opening a result card');
  } finally { await restore(saved); }
}
