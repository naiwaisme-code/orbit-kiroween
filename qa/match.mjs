// Put It Back (arcade game 3): start from the Arcade panel, real taps, covered pieces, triples, bot, lose, restore.
export default async (p) => {
  const Q = 'window.__lumen.qa.match';
  const st = async () => JSON.parse(await p.eval(`JSON.stringify(${Q}.state())`));
  const phone = await p.eval(`innerWidth < innerHeight`);
  const tag = phone ? 'phone-' : '';
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(3000);
  p.assert(await p.eval(`window.__lumen.propIds().every((id) => !!window.__lumen.prop(id))`), 'the five props are loaded');
  const compsBefore = await p.eval(`window.__orbitStats.companions().map((c) => c.id + (c.vis ? '+' : '-')).join(',')`);

  async function startFromPanel(seed) {
    await p.eval(`${Q}.seed(${seed})`);
    await p.click('#btnArcade');
    await p.sleep(700);
    p.assert(await p.eval(`!!document.querySelector('.lumen-game-tile[data-game="match"]')`), 'Put It Back has a tile in the Arcade panel');
    await p.click('.lumen-game-tile[data-game="match"]');
    await p.sleep(3200);
  }
  const closeCard = async () => { await p.eval(`(() => { const d = document.querySelector('#recapDialog'); if (d && d.open) d.close(); return true; })()`); await p.sleep(300); };

  // 1. real taps: pick, covered, triple
  await startFromPanel(1234);
  let s = await st();
  p.assert(await p.eval(`window.__lumen.active === 'match'`), 'the game is running');
  p.assert(s.pieces.length >= 30 && s.pieces.length <= 45 && s.pieces.length % 3 === 0, 'heap has 30-45 pieces in threes', String(s.pieces.length));
  p.assert(s.counts.filter((c) => c > 0).length >= 7 && s.counts.every((c) => c % 3 === 0), 'at least 7 kinds, every count a multiple of 3', s.counts.join(','));
  p.assert(s.pieces.some((x) => !x.free) && s.pieces.some((x) => x.free), 'some pieces are covered, some are free');
  const small = Math.min(...s.pieces.map((x) => x.r));
  const vis = Math.min(...s.pieces.map((x) => x.vis));
  p.assert(small * 2 >= 44 && vis >= 44, 'every piece is at least 44 px to see and tap', 'hit ' + (small * 2).toFixed(1) + ' drawn ' + vis.toFixed(1));
  p.assert(new Set(s.shape).size === s.kinds, 'every kind has its own plate shape + symbol (not only colour)', s.shape.join(' '));
  p.assert(s.badges === s.left, 'a symbol badge sits on every piece in the heap', s.badges + ' vs ' + s.left);
  p.assert(s.pieces.every((x) => x.x > 0 && x.x < s.vw && x.y > 0 && x.y < s.vh), 'whole heap is on screen', '');
  p.assert(s.slots.every((x) => x.x > 10 && x.x < s.vw - 10 && x.y > 0 && x.y < s.vh), 'all 7 tray slots are on screen', JSON.stringify(s.slots.map((x) => Math.round(x.x))));
  await p.shot(tag + 'heap');

  // a covered piece whose own spot is not under another piece's hit circle: a tap there must do nothing
  const cov = await p.eval(`(() => { const s = ${Q}.state(); const c = s.pieces.filter((x) => x.mode === 'heap' && !x.free).find((a) => !s.pieces.some((b) => b !== a && b.mode === 'heap' && b.layer > a.layer && Math.hypot(a.x - b.x, a.y - b.y) < b.r)); return c ? JSON.stringify(c) : ''; })()`);
  p.assert(!!cov, 'found a covered piece that can be tapped on its own');
  if (cov) {
    const c = JSON.parse(cov);
    await p.tap(c.x, c.y);
    await p.sleep(400);
    const a = await st();
    p.assert(a.trayLen === 0 && a.pieces[c.i].mode === 'heap', 'a covered piece cannot be picked', 'tray ' + a.trayLen);
    await p.shot(tag + 'covered');
  }
  p.assert((await p.eval(`${Q}.pick(${(cov && JSON.parse(cov).i) || 0}) === false`)), 'pick() refuses a covered piece');

  // three of a kind: the solved order starts with a triple
  const plan = await p.eval(`${Q}.plan()`);
  for (let n = 0; n < 3; n++) {
    s = await st();
    const t = s.pieces[plan[n]];
    p.assert(t.free, 'planned piece ' + n + ' is free', JSON.stringify(t));
    await p.tap(t.x, t.y);
    await p.sleep(700);
    const a = await st();
    p.assert(a.pieces[plan[n]].mode !== 'heap', 'tap ' + (n + 1) + ' picked the piece', a.pieces[plan[n]].mode);
    if (n < 2) p.assert(a.trayLen === n + 1, 'it sits in the tray', 'tray ' + a.trayLen);
    if (n === 1) await p.shot(tag + 'tray-two');
  }
  const mid = await st();
  p.assert(mid.trayLen === 0, 'a triple left the tray and freed the slots', 'tray ' + mid.trayLen);
  await p.shot(tag + 'flying');
  let maxB = 0;
  for (let k = 0; k < 10; k++) { await p.sleep(250); maxB = Math.max(maxB, (await st()).bounces); }
  const done = await st();
  done.bounces = maxB;
  p.assert(done.placed === 3 && done.pieces.filter((x) => x.mode === 'gone').length === 3 && done.bounces >= 1, 'three pieces landed in the cabinet and an ornament bounced', JSON.stringify({ placed: done.placed, b: done.bounces }));
  await p.shot(tag + 'landed');
  // keyboard: arrows + Enter pick a free piece
  await p.key('ArrowRight'); await p.key('Enter'); await p.sleep(600);
  p.assert((await st()).trayLen === 1, 'keyboard: arrow + Enter picks a piece');
  // resize: the game keeps going
  await p.eval(`window.dispatchEvent(new Event('resize')); true`);
  await p.sleep(1500);
  p.assert((await st()).left > 0, 'the game survives a resize');

  // 2. helpers: second thoughts, shake (still solvable)
  await p.eval(`window.__lumen.arcade.quit(); true`);
  await p.sleep(500);
  await startFromPanel(777);
  const pl = await p.eval(`${Q}.plan()`);
  await p.eval(`${Q}.pick(${pl[0]})`);
  p.assert((await st()).trayLen === 1, 'one piece in the tray');
  await p.eval(`${Q}.undo()`);
  s = await st();
  p.assert(s.trayLen === 0 && s.pieces[pl[0]].mode === 'heap' && s.uses.undo === 2, 'Second Thoughts puts the piece back');
  await p.eval(`${Q}.shake()`);
  await p.sleep(1200);
  s = await st();
  p.assert(s.uses.shake === 1 && s.counts.every((c) => c % 3 === 0), 'Shake the Heap keeps counts in threes');
  await p.shot(tag + 'helpers');
  await p.eval(`${Q}.bot(true)`);
  await p.sleep(1500);
  const lastH = await p.eval(`${Q}.last()`);
  p.assert(lastH && lastH.won === true && lastH.placed === 36 && lastH.usedHelper, 'after a shake the heap can still be cleared', JSON.stringify(lastH));
  await p.sleep(3500);
  p.assert(await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'result card after a helper win');
  await closeCard();

  // 3. the bot clears a full heap on the normal clock and the run ends with a result card
  await startFromPanel(2024);
  await p.eval(`${Q}.bot(false)`);
  let last = null;
  for (let k = 0; k < 120 && !last; k++) { await p.sleep(1000); last = await p.eval(`${Q}.last()`); if (k === 6) await p.shot(tag + 'bot-midway'); }
  p.assert(last && last.won === true && last.placed === 36, 'the bot cleared the whole heap', JSON.stringify(last));
  p.assert(last && last.score > 360 && !last.usedHelper && last.stickers.includes('match-solo') && last.stickers.includes('match-tidy'), 'score = pieces + time bonus, stickers awarded', JSON.stringify(last));
  await p.sleep(3500);
  p.assert(await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'result card is shown after the win');
  await p.shot(tag + 'win-card');
  await closeCard();

  // 4. a full tray loses
  await startFromPanel(99);
  const lost = await p.eval(`(() => { const Q = ${Q}; let guard = 0; for (;;) { const s = Q.state(); if (s.trayLen >= 7 || guard++ > 60) return s.trayLen; const cnt = {}; s.tray.forEach((k) => { cnt[k] = (cnt[k] || 0) + 1; }); const c = s.pieces.find((x) => x.free && (cnt[x.kind] || 0) < 2); if (!c) return -s.trayLen; Q.pick(c.i); } })()`);
  p.assert(lost === 7, 'filled the tray with 7 mixed pieces', String(lost));
  await p.sleep(800);
  await p.shot(tag + 'tray-full');
  await p.sleep(2500);
  const lostLast = await p.eval(`${Q}.last()`);
  p.assert(lostLast && lostLast.won === false, 'a full tray loses', JSON.stringify(lostLast));
  p.assert(await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'result card is shown after the loss');
  await p.shot(tag + 'lose-card');
  await closeCard();

  // 4b. each way to lose has its own line, and every ending has a grid
  const loseCase = async (why, seed) => {
    await startFromPanel(seed);
    await p.eval(`${Q}.lose(${JSON.stringify(why)})`);
    await p.sleep(3500);
    const l = await p.eval(`${Q}.last()`);
    p.assert(l && l.cause === why && l.grid.endsWith('🟥') && !l.won, 'lose by ' + why + ' ends with a red square', JSON.stringify(l));
    p.assert(await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'card shown after losing by ' + why);
    await closeCard();
    return l;
  };
  const ls = [await loseCase('mixed', 11), await loseCase('pairs', 12), await loseCase('spent', 13)];
  p.assert(new Set(ls.map((l) => l.cause)).size === 3, 'three different losing lines');

  // 4c. daily round: same seed gives the same heap twice; grid is a short emoji row
  const dailyHeap = async () => {
    await p.eval(`window.__lumen.arcade.play('match', { daily: true })`);
    await p.sleep(1200);
    const d = await st();
    return d;
  };
  const d1 = await dailyHeap();
  p.assert(d1.daily && d1.daily.seed > 0, 'daily round gets api.daily.seed', JSON.stringify(d1.daily));
  await p.eval(`window.__lumen.arcade.quit()`); await p.sleep(400);
  const d2 = await dailyHeap();
  p.assert(d1.heap === d2.heap && d1.heap.length === 36 && d1.daily.seed === d2.daily.seed, 'the daily seed gives the same heap twice', d1.heap + ' / ' + d2.heap);
  await p.eval(`${Q}.pick(${(await p.eval(`${Q}.plan()`))[0]}); ${Q}.undo(); true`);
  await p.eval(`${Q}.bot(true)`);
  await p.sleep(1200);
  const dl = await p.eval(`${Q}.last()`);
  p.assert(dl && dl.won && /^🧺{4}🟨$/u.test(dl.grid), 'grid: 4 baskets + 1 helper square, no spoilers', JSON.stringify(dl));
  await p.sleep(3500);
  const cardTxt = await p.eval(`document.querySelector('#recapDialog[open]') ? document.querySelector('#recapDialog').innerText : ''`);
  p.assert(/DAILY|Daily/.test(cardTxt) || await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'daily card is shown', cardTxt.slice(0, 80));
  const share = await p.eval(`window.__lumen.daily.share({ name: 'Put It Back', unit: 'pts' }, { grid: '${dl ? dl.grid : ''}', title: 'x', score: 1 })`);
  p.assert(share.includes('🧺🧺🧺🧺🟨'), 'share text carries the grid', share);
  await closeCard();
  await p.eval(`(() => { const L = window.__lumen; L.store.del('daily.match.' + L.daily.date()); L.store.del('daily.streak.match'); return true; })()`);

  // 5. the room is restored
  const rest = await p.eval(`({ active: window.__lumen.active, cls: document.body.className, bar: !!document.querySelector('.mt-helpers'), state: window.__lumen.qa.match.state(), comps: window.__orbitStats.companions().map((c) => c.id + (c.vis ? '+' : '-')).join(',') })`);
  p.assert(rest.active === null && !/lumen-game/.test(rest.cls) && !rest.bar && rest.state === null, 'game torn down: no HUD, no helper buttons, no state', JSON.stringify(rest));
  p.assert(rest.comps === compsBefore, 'the cat and girl are back', rest.comps + ' vs ' + compsBefore);
  await p.sleep(800);
  await p.shot(tag + 'restored');

  // clean up what the runs stored
  await p.eval(`(() => { const L = window.__lumen; L.store.del('best.match'); const all = L.stickers.all(); for (const k of Object.keys(all)) if (k.startsWith('match-')) delete all[k]; L.store.set('stickers', all); return true; })()`);
};
