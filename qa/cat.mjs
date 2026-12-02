// The clock can be advanced between actual inputs so software WebGL renders the same instant on both layouts.
import { arcadeChecks } from './run.mjs';

export default async function beTheCat(p) {
  const { read, frame, wait, check, tap, setup, restore, tile, receipts, home, close } = arcadeChecks(p);
  const saved = await setup(), phone = await read(() => innerWidth < 700);
  const state = () => read(L => L.qa.cat.state());
  const step = seconds => read((L, seconds) => { L.qa.cat.advance(seconds); return L.qa.cat.state(); }, seconds);
  const buttons = { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', a: ' ' };
  const press = async k => {
    if (phone) await tap('.lumen-catpad [data-pad="' + k + '"]');
    else await p.key(buttons[k]);
  };
  const go = async (index, walk) => {
    if (!walk) {
      check(await read((L, i) => L.qa.cat.tp(i), index), 'target still exists for the next paw action');
      await step(0.25); return;
    }
    for (let i = 0; i < 60; i++) {
      const s = await state(), dest = s.tasks[index].target;
      if (!dest) throw Error('Task lost its target: ' + s.tasks[index].k);
      const dy = dest.row - s.row, dx = dest.x - s.x;
      if (dy) { await press(dy < 0 ? 'u' : 'd'); await step(0.48); }
      else if (Math.abs(dx) > 0.46) { await press(dx < 0 ? 'l' : 'r'); await step(0.27); }
      else return;
    }
    throw Error('Could not walk to task ' + index);
  };
  const rendered = id => read((L, id) => {
    const it = L.itemById(id);
    return [it.ctr[0] - it.cell.cx, it.ctr[1] - it.cell.yf - it.bounds[0] * it.big - it.hover * 0.05, it.ctr[2] - 0.40 - it.hover * 0.12];
  }, id);
  try {
    await read(L => {
      window.catNoteChanges = [];
      let last, button;
      const record = () => {
        const tab = document.querySelector('.lumen-catlist .cat-note-tab');
        if (!tab) { button = null; return; }
        const open = tab.getAttribute('aria-expanded') === 'true';
        if (tab === button && last === open) return;
        button = tab; last = open;
        const note = tab.parentNode, box = note.getBoundingClientRect();
        window.catNoteChanges.push({ open, label: tab.textContent, ms: performance.now(),
          hidden: note.querySelector('ul').hidden, w: box.width, h: box.height, x: box.x, y: box.y,
          tilted: getComputedStyle(note).transform !== 'none' });
      };
      new MutationObserver(record).observe(L.layer(), { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
    });
    const fixture = await read(L => {
      const q = L.qa.cat;
      const bottom = L.itemCells().filter(c => c.r === L.S().rows - 1).map(c => c.it.data.id);
      for (let seed = 1; seed <= 500; seed++) {
        const deck = q.deck(seed);
        const moved = deck.filter(t => ['knock', 'slide', 'shove', 'sit', 'nap', 'carry', 'twice'].includes(t.type));
        if (deck.length === 6 && moved.length >= 3 && moved.some(t => t.type === 'knock') &&
            bottom.some(id => deck.every(t => t.a !== id))) {
          q.manual = true; q.seed = seed; return { seed, pool: q.pool() };
        }
      }
      return null;
    });
    check(fixture && new Set(fixture.pool).size === 20, 'all twenty distinct authored chores are available', fixture?.pool.length);
    await tile('cat');
    let s = await state();
    const intro = await read(() => {
      const t = document.querySelector('.lumen-cat-intro strong');
      return t && [t.textContent, parseFloat(getComputedStyle(t).fontSize)];
    });
    check(intro?.[0].includes('You are the cat. Here is your list.') && intro[1] >= 25, 'the three-second introduction is large and readable', intro);
    check(s.on && s.tasks.length === 6 && s.time === 90 && !await read(L => L.qa.core.companionsOn()), 'six tasks, ninety seconds and the original wandering pair hidden');
    check((await step(2.9)).mode === 'ready' && (await step(0.14)).mode === 'play', 'the round clock starts after the full introduction');
    const note = await read(() => {
      const n = document.querySelector('.lumen-catlist'), pad = document.querySelector('.lumen-catpad');
      return { rows: n.querySelectorAll('li').length, tilted: getComputedStyle(n).transform !== 'none',
        pad: getComputedStyle(pad).display !== 'none', buttons: [...pad.querySelectorAll('button')].map(b => [b.offsetWidth, b.offsetHeight]) };
    });
    check(note.rows === 6 && note.tilted && note.pad === phone && (!phone || note.buttons.every(b => b[0] >= 44 && b[1] >= 44)), 'sticky note and appropriately sized device controls are visible', note);
    await frame(); await p.shot(phone ? 'phone-controls' : 'sticky-note');
    if (phone) {
      const changes = await wait(() => read(() => window.catNoteChanges.some(e => !e.open) && window.catNoteChanges.slice(0, 2)), 'first automatic fold');
      const [opened, folded] = changes;
      const firstDuration = folded.ms - opened.ms;
      check(opened.open && !opened.hidden && !folded.open && folded.hidden && firstDuration >= 3800 && firstDuration < 5700 &&
        folded.label === 'TO DO 0/6' && folded.tilted && folded.w < 140 && folded.h < 60 &&
        folded.x >= 0 && folded.x < 30 && Math.abs(folded.y - opened.y) < 10,
        'after four seconds the phone note becomes a tilted TO DO 0/6 tab in the same corner', { w: folded.w, h: folded.h, ms: Math.round(folded.ms - opened.ms) });
      await p.shot('phone-folded-tab');
      await tap('.cat-note-tab', () => read(() => !document.querySelector('#cat-chore-list').hidden));
      check(await read(() => document.querySelector('.cat-note-tab').getAttribute('aria-expanded') === 'true' &&
        [...document.querySelectorAll('#cat-chore-list li')].every(row => row.getBoundingClientRect().height > 0)), 'a real tab tap opens all six chores');
      await p.shot('phone-open-list');
      await tap('.cat-note-tab', () => read(() => document.querySelector('#cat-chore-list').hidden));
    }

    s = await state(); const x0 = s.x, row0 = s.row;
    await press('r'); const right = (await step(0.28)).x;
    await press('l'); const left = (await step(0.28)).x;
    check(right > x0 + 0.25 && left < right - 0.25, 'real ' + (phone ? 'pad taps' : 'arrow keys') + ' walk the cat both directions', [x0, right, left]);
    await p.key('d'); const d = (await step(0.28)).x;
    await p.key('a'); check((await step(0.28)).x < d - 0.25, 'A and D also walk the felt cat');
    await press('u'); check((await step(0.48)).row === row0 - 1, 'the real up control hops to the row above');
    await press('d'); check((await step(0.48)).row === row0, 'the real down control returns to the original row');

    const catchTarget = await read(L => L.qa.cat.patrol());
    check(!!catchTarget, 'a real bottom-row ornament is in the patrolling girl’s sightline');
    await frame();
    const timeBefore = (await state()).time;
    await press('a'); s = await step(0.05);
    const bubbles = await read(() => [...document.querySelectorAll('.lumen-say span')].map(n => n.textContent));
    check(s.caught === 1 && Math.abs(timeBefore - s.time - 5.05) < 0.03 && bubbles.includes('BAD CAT.') && bubbles.includes('Allegedly.'), 'a bottom-row crime costs exactly five seconds and both characters respond', [timeBefore, s.time, bubbles]);
    await frame(); await p.shot('caught');
    await step(3); await read(L => { L.qa.cat.noGirl = true; });

    let tasks = (await state()).tasks;
    const physical = t => ['knock','nap','shove','sit','slide','carry','twice'].includes(t.type);
    const indices = tasks.map((t, i) => i).filter(i => !tasks[i].done).sort((a, b) => {
      const rank = t => t.type === 'knock' ? 0 : physical(t) ? 1 : 2;
      return rank(tasks[a]) - rank(tasks[b]);
    });
    let displaced = 0, walkedTasks = 0, capturedFall = false;
    for (const index of indices) {
      let t = (await state()).tasks[index], realRoute = walkedTasks < 3 && physical(t);
      if (t.done) continue;
      const beforeCount = (await state()).done, targetId = t.a;
      for (let part = 0; part < 2; part++) {
        await go(index, realRoute); await frame(); await press('a');
        s = await step(0.55);
        if (phone && beforeCount === 0 && s.tasks[index].done) await p.shot('phone-chore-reopens');
        if (!capturedFall && t.type === 'knock' && s.tasks[index].done) {
          // The target has left the real board. Sample actual world transforms after a rendered frame.
          await frame();
          const delta = await rendered(targetId);
          check(Math.hypot(...delta) > 0.14, 'a real ornament is moving through space during its fall', delta);
          await p.shot('ornament-fall'); capturedFall = true;
        }
        s = await read(L => { L.qa.cat.settle(); return L.qa.cat.state(); }); t = s.tasks[index];
        if (t.done) break;
      }
      check(t.done && s.done === beforeCount + 1, 'paw completes ' + t.text, s.done);
      if (beforeCount === 0) {
        if (phone) {
          const pair = await wait(() => read(() => {
            const events = window.catNoteChanges, i = events.findIndex(e => e.open && e.label === 'TO DO 1/6');
            return i >= 0 && events[i + 1] && events.slice(i, i + 2);
          }), 'the checked chore to reopen and refold the note');
          const duration = pair[1].ms - pair[0].ms;
          check(!pair[0].hidden && !pair[1].open && pair[1].hidden && pair[1].label === 'TO DO 1/6' &&
            duration >= 1850 && duration < 3500, 'a real crossed-off chore reopens the list for two seconds and updates the folded tab', Math.round(duration));
        } else {
          check(await read(() => document.querySelector('.cat-note-tab').hidden && !document.querySelector('#cat-chore-list').hidden &&
            !window.catNoteChanges.some(e => !e.open)), 'desktop retains the full sticky note throughout the round');
        }
      }
      if (realRoute) walkedTasks++;
      if (physical(t) && t.type !== 'arcade') {
        await frame(); const delta = await rendered(targetId);
        if (Math.hypot(...delta) > 0.1) displaced++;
      }
      if (walkedTasks === 3 && s.done === 3) { await frame(); await p.shot('crossed-off'); }
      if (s.done === 6) break;
    }
    check(walkedTasks >= 3 && displaced >= 3, 'three tasks use real travel, paw actions and rendered ornament displacements', [walkedTasks, displaced]);
    const marked = await read(() => {
      const marks = [...document.querySelectorAll('.lumen-catlist li.done span')];
      return marks.length === 6 && marks.every(n => getComputedStyle(n).textDecorationLine.includes('line-through'));
    });
    check(marked, 'finished tasks are visibly scribbled out');
    await step(1.2); const post = await receipts();
    let result = await read(L => L.qa.cat.last);
    check(result.title === 'List complete. Shelf incomplete.' && result.grid === '✅'.repeat(6) && post.includes(result.grid) && result.score === 600 + result.stats[1][1] * 20, 'the all-six card shows the grid and scores only tasks plus still-displaced ornaments', result);
    check(result.stickers.includes('cat-first') && result.stickers.includes('cat-all') && !result.stickers.includes('cat-ninja'), 'Certified Menace and Perfectly Normal Cat are earned in the caught round');
    check(await home(), 'all rendered ornaments and both companions return home after the completed round');
    await close();

    const coverage = await read(async L => {
      const q = L.qa.cat, seen = new Set(), reactions = {};
      const nextFrame = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
      // Use normal six-task decks. Visit all authored targets and render the real actions before settling them.
      for (let seed = 1; seed <= 200 && seen.size < q.pool().length; seed++) {
        if (!q.deck(seed).some(t => !seen.has(t.k))) continue;
        q.manual = true; q.seed = seed; q.noGirl = true; L.arcade.play('cat'); q.advance(3.05);
        const tasks = q.state().tasks;
        for (const [i, t] of tasks.entries()) {
          if (seen.has(t.k)) continue;
          for (let part = 0; part < 2 && !q.state().tasks[i].done; part++) {
            if (!q.tp(i)) throw Error('No position for ' + t.k);
            q.act(); q.advance(0.16); await nextFrame(); q.settle();
          }
          if (q.state().tasks[i].done) {
            seen.add(t.k);
            const spoken = [...document.querySelectorAll('.lumen-say.tone-sass span')];
            reactions[t.k] = spoken.at(-1)?.textContent;
          }
        }
        L.arcade.quit();
      }
      return { seen: [...seen], reactions };
    });
    check(coverage.seen.length === 20, 'all twenty tasks complete at their own real shelf targets', coverage.seen);
    const replies = { medal: 'Second place. Now on the floor. Still second.', box: 'I am packaging. Not furniture.',
      cert: 'This certifies that a cat is lying on me.', weather: "Today's forecast: cat. Tomorrow: more cat.",
      clapper: 'Cut! Who let the cat on set?', badge: 'I was an intern. I am used to this.',
      cap: 'Congratulations. You have a degree in sitting.', gift: 'I am the gift. The ribbon is packaging. Please.',
      gacha: 'Out of capsules. Out of patience.', lick: 'I have been licked. I am filing a report.' };
    check(Object.entries(replies).every(([k, msg]) => coverage.reactions[k] === msg), 'all ten additional target ornaments speak their exact approved reactions', coverage.reactions);
    const endings = await read(L => [[6,2,0],[6,2,3],[5,2,3],[4,1,0],[5,2,0],[4,0,1],[3,2,0],[1,2,0]].map(args => L.qa.cat.title(...args)));
    const expected = ['Six chores. No witnesses. Perfectly normal cat.', 'List complete. Shelf incomplete.', 'BAD CAT. Allegedly. Repeatedly.',
      'I knocked 1 thing off a shelf and felt nothing.', 'I knocked 2 things off a shelf and felt nothing.',
      'I did 4 chores. The shelf looks fine. Suspiciously.', 'I did 3 chores and then I had a nap.', 'I was going to cause chaos. Then I saw a sunbeam.'];
    check(JSON.stringify(endings) === JSON.stringify(expected), 'all ending priorities and the singular chaos title use the approved copy');
    const decks = [];
    for (let i = 0; i < 2; i++) {
      await read(L => { const q = L.qa.cat; q.manual = true; L.arcade.play('cat', { daily: true }); });
      s = await state(); decks.push(s.tasks.map(t => t.k));
      await step(3.1);
      if (i === 0) {
        await read(L => { const q = L.qa.cat; q.time(0.08); q.advance(0.1); });
        const dailyPost = await receipts(); result = await read(L => L.qa.cat.last);
        check(result.title === 'I was going to cause chaos. Then I saw a sunbeam.' && result.grid === '❌'.repeat(6) && /Daily #\d+/i.test(dailyPost) && dailyPost.includes(result.grid), 'daily time-out renders a six-task grid even at zero points');
        const stickers = await read(L => Object.fromEntries(Object.entries(L.stickers.all()).filter(([id]) => id.startsWith('cat-')).map(([k, v]) => [k, v.name])));
        check(result.stickers.includes('cat-ninja') && stickers['cat-first'] === 'Certified Menace' && stickers['cat-all'] === 'Perfectly Normal Cat' && stickers['cat-ninja'] === 'Ninja Loaf', 'the uncaught round earns Ninja Loaf and all three authored sticker names are saved', stickers);
        await close();
      } else {
        await read(L => L.qa.cat.tp(0)); await press('a'); await step(0.14);
        const old = await read(L => ({ w: innerWidth, cols: L.S().cols }));
        await p.resize(old.w < 700 ? 1280 : 390, old.w < 700 ? 800 : 844, old.w >= 700);
        await wait(() => read((L, n) => L.S().cols !== n && L.active === 'cat', old.cols), 'shelf rebuilt while the paw was active');
        check(await wait(() => read(() => {
          const tab = document.querySelector('.cat-note-tab'), list = document.querySelector('#cat-chore-list');
          return innerWidth < 700 ? !tab.hidden : tab.hidden && !list.hidden;
        }), 'the resized checklist'), 'resizing mid-round switches the checklist between the phone tab and the full desktop note');
        check(!await read(L => L.qa.core.companionsOn()), 'the game survives a real resize without duplicating the companions');
        await tap('.lumen-hud-btns button:last-child', () => read(L => L.active === null));
        check(await home() && !await read(() => !!document.querySelector('#recapDialog[open], .lumen-catlist, .lumen-catpad')), 'quitting mid-action restores every ornament, removes the UI and leaves the card closed');
      }
    }
    check(JSON.stringify(decks[0]) === JSON.stringify(decks[1]) && new Set(decks[0]).size === 6, 'the same daily seed picks the same six distinct tasks twice', decks[0]);
  } finally { await restore(saved); }
}
