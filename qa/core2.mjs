// Core round 2: music and sound start on the first gesture, settings, the ⋯ menu, phone bar, the arcade machine
// in the spare cubby, daily helpers, result card (two-line title, Again with R), welcome-card choices.
// Optional: run with --init "window.__lumenStage = true" to also check the first-visit camera lean-in.
export default async (p) => {
  const L = (expr) => p.eval(`(() => { const L = window.__lumen; return ${expr}; })()`);
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b && !document.querySelector('#onboard').hidden) b.click(); return true; })()`);
  await p.sleep(1500);
  const phone = (await p.eval('innerWidth')) < 700;
  // ── audio: nothing before a gesture (unless the browser allows it), on after the first tap ──
  const a0 = await L(`L.qa.audio.state()`);
  p.assert(a0.musicSrc, 'background music is loaded', JSON.stringify(a0));
  await p.tap(Math.round((await p.eval('innerWidth')) * 0.5), 12);    // a harmless tap near the top edge
  await p.sleep(1500);
  const a1 = await L(`L.qa.audio.state()`);
  p.assert(a1.gestured && a1.music && a1.sound, 'music and sound are on after the first tap', JSON.stringify(a1));
  // ── settings: switch music off from the ⋯ menu, it stays off ──
  await p.click('#btnMore');
  await p.sleep(600);
  await p.shot('more-menu');
  p.assert(await p.eval(`document.querySelectorAll('.lumen-set-row').length === 4`), 'the ⋯ menu shows four settings');
  await p.click('.lumen-set-row[data-set="music"] .lumen-set-btn');
  await p.sleep(500);
  const a2 = await L(`L.qa.audio.state()`);
  p.assert(!a2.music && a2.want.music === false, 'music can be switched off', JSON.stringify(a2));
  await p.eval(`(() => { const x = document.querySelector('.lumen-modal .lumen-x'); if (x) x.click(); return true; })()`);
  await p.sleep(400);
  await p.goto('/', 6000);
  await p.tap(Math.round((await p.eval('innerWidth')) * 0.5), 12);
  await p.sleep(1500);
  const a3 = await L(`L.qa.audio.state()`);
  p.assert(!a3.music && a3.sound, 'after a reload music stays off, sound stays on', JSON.stringify(a3));
  await L(`(L.settings.set('music', true), true)`);
  await p.sleep(800);
  p.assert((await L(`L.qa.audio.state()`)).music, 'music back on');
  // ── phone bar ──
  if (phone) {
    const vis = await p.eval(`['#btnSheet','#btnTour','#btnTimeline','#btnExport','#btnArcade','#btnMore','#btnScene'].map((s) => { const e = document.querySelector(s); return s + ':' + (e && getComputedStyle(e).display !== 'none' && !e.hidden ? 'shown' : 'hidden'); }).join(' ')`);
    p.assert(/#btnArcade:shown/.test(vis) && /#btnMore:shown/.test(vis) && /#btnSheet:hidden/.test(vis) && /#btnTimeline:hidden/.test(vis), 'phone bar keeps only scene, Arcade and ⋯', vis);
    await p.shot('phone-bar');
  }
  // ── the MIT notice travels with the page and can be read from the ⋯ menu ──
  await p.click('#btnMore');
  await p.sleep(500);
  await p.click('.lumen-license .lumen-linkbtn');
  await p.sleep(700);
  p.assert(await p.eval(`/Permission is hereby granted/.test((document.querySelector('.lumen-license-text') || {}).textContent || '') && [...document.querySelectorAll('.lumen-modal .lumen-title')].some((t) => t.textContent === 'MIT License')`), 'the ⋯ menu shows the MIT license');
  await p.eval(`(() => { for (const x of document.querySelectorAll('.lumen-modal .lumen-x')) x.click(); return true; })()`);
  await p.sleep(500);
  // ── a page overlay (the memory timeline) stops the engine's frames: the room's floating UI must hide under it ──
  await L(`(L.say([0, 2, 1], 'QA bubble', { ms: 60000 }), true)`);
  await p.sleep(400);
  await p.click('#btnTimeline');
  // the watcher flips on its next animation frame; a slow software-WebGL frame under load can delay that
  for (let k = 0; k < 20; k++) { await p.sleep(300); if (await p.eval(`!!window.__orbit.STATE.timeline && window.__lumen.qa.core.covered()`)) break; }
  const cv = await p.eval(`(() => { const L = window.__lumen, b = [...document.querySelectorAll('.lumen-layer > .lumen-say')].find((n) => /QA bubble/.test(n.textContent)); return { covered: L.qa.core.covered(), timeline: !document.querySelector('#timeline').hidden, vis: b ? getComputedStyle(b).visibility : 'none' }; })()`);
  p.assert(cv.covered && cv.timeline && cv.vis === 'hidden', 'the memory timeline hides the room\u2019s floating UI', JSON.stringify(cv));
  await p.click('#btnTimeline');
  // wait for the page to close and the watcher to notice (slow headless frames under load)
  for (let k = 0; k < 20; k++) { await p.sleep(300); if (await p.eval(`!window.__orbit.STATE.timeline && !window.__lumen.qa.core.covered()`)) break; }
  const cv2 = await p.eval(`(() => { const b = [...document.querySelectorAll('.lumen-layer > .lumen-say')].find((n) => /QA bubble/.test(n.textContent)); return { covered: window.__lumen.qa.core.covered(), timeline: window.__orbit.STATE.timeline, vis: b ? getComputedStyle(b).visibility : 'none' }; })()`);
  p.assert(!cv2.covered && cv2.vis !== 'hidden', 'closing the timeline gives the room its UI back', JSON.stringify(cv2));
  await p.eval(`(() => { for (const n of document.querySelectorAll('.lumen-layer > .lumen-say')) if (/QA bubble/.test(n.textContent)) n.remove(); return true; })()`);
  // ── module buttons (L.tools.add): a toolbar pill before ⋯ on desktop, a ⋯ menu entry on phones ──
  await L(`(() => { window.__qaTool = 0; L.tools.add({ id: 'btnQaTool', icon: '🧪', label: 'QA tool', run() { window.__qaTool++; } }); return true; })()`);
  await p.sleep(200);
  const tl = await p.eval(`(() => { const b = document.querySelector('#btnQaTool'), more = document.querySelector('#btnMore'); return { has: !!b, shown: !!b && getComputedStyle(b).display !== 'none', beforeMore: !!(b && more && b.nextElementSibling === more) }; })()`);
  if (phone) {
    p.assert(tl.has && !tl.shown, 'phone: a module button stays out of the bar', JSON.stringify(tl));
    await p.click('#btnMore');
    await p.sleep(500);
    const inMenu = await p.eval(`(() => { const b = [...document.querySelectorAll('.lumen-more-acts .btn')].find((x) => /QA tool/.test(x.textContent)); if (!b) return false; b.click(); return true; })()`);
    await p.sleep(500);
    p.assert(inMenu && (await p.eval('window.__qaTool')) === 1, 'phone: the module button is in the ⋯ menu and works');
  } else {
    p.assert(tl.shown && tl.beforeMore, 'desktop: a module button sits in the toolbar just before ⋯', JSON.stringify(tl));
    await p.click('#btnQaTool');
    await p.sleep(200);
    p.assert((await p.eval('window.__qaTool')) === 1, 'desktop: the module button works');
  }
  await p.eval(`(() => { const b = document.querySelector('#btnQaTool'); if (b) b.remove(); return true; })()`);
  // ── the spare cubby is an arcade machine; tapping it opens the arcade ──
  const r = await L(`(() => { const c = __orbit.WORLD.shelf.cells.find((c) => c.kind === 'spare'); if (!c) return null; window.__orbitStats.goOverview(); return true; })()`);
  await p.sleep(1500);
  const rect = await L(`(() => { const c = __orbit.WORLD.shelf.cells.find((c) => c.kind === 'spare'); const r = c && L.cellRect(c); return r && { x: r.x + r.w / 2, y: r.y + r.h / 2, on: r.x > 0 && r.y > 0 && r.x + r.w < innerWidth && r.y + r.h < innerHeight }; })()`);
  if (r && rect && rect.on) {
    await p.shot('arcade-machine');
    await p.tap(Math.round(rect.x), Math.round(rect.y));
    await p.sleep(700);
    p.assert(await p.eval(`!!document.querySelector('.lumen-games')`), 'tapping the arcade machine opens the arcade');
    const at = await p.eval(`(() => { const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']; const n = document.querySelectorAll('.lumen-game-tile').length, t = (document.querySelector('.lumen-modal .lumen-title') || {}).textContent || ''; return { n, t, ok: t.startsWith((NUM[n] || n) + ' tiny game') }; })()`);
    p.assert(at.ok, 'the arcade title counts the games', JSON.stringify(at));
    await p.eval(`(() => { const x = document.querySelector('.lumen-modal .lumen-x'); if (x) x.click(); return true; })()`);
    await p.sleep(400);
  } else p.log('spare cubby not on screen here; skipped the machine tap', JSON.stringify(rect));
  // ── daily helpers ──
  const d = await L(`({ n: L.daily.number(), same: L.daily.seed('x') === L.daily.seed('x'), diff: L.daily.seed('x') !== L.daily.seed('y'), date: L.daily.date() })`);
  p.assert(d.n >= 1 && d.same && d.diff && /^\d{4}-\d\d-\d\d$/.test(d.date), 'daily numbers and seeds', JSON.stringify(d));
  // ── result card: long title wraps, Again (R) replays ──
  await L(`(() => { const Q = window.__qaGame2 = { started: 0 }; L.arcade.register({ id: 'qa-two', name: 'QA Two', line: 'Test only.', icon: '🧪', daily: true, start(api) { Q.started++; Q.api = api; Q.daily = api.daily; }, stop() {} }); return true; })()`);
  await L(`L.arcade.play('qa-two', { daily: true })`);
  await p.sleep(800);
  p.assert(await p.eval(`!!(__qaGame2.daily && __qaGame2.daily.n >= 1 && __qaGame2.daily.seed)`), 'a daily round gets the daily seed');
  await p.eval(`__qaGame2.api.end({ score: 7, title: 'I dropped five memories into a shelf-shaped hole and called it a career.', verdict: 'The claw would like a word. Several words. Mostly about you.', grid: '🟩🟩🟨🟥🟩' }); true`);
  await p.sleep(3500);
  await p.shot('card-two-lines');
  const c = await p.eval(`({ card: !!document.querySelector('#recapDialog[open] img'), again: !!document.querySelector('.lumen-again'), post: (document.querySelector('.lumen-post-preview') || {}).textContent || '' })`);
  p.assert(c.card && c.again && /Daily #\d+/.test(c.post) && /🟩🟩🟨🟥🟩/.test(c.post), 'card with Again and a daily post text', JSON.stringify(c).slice(0, 220));
  p.assert(await L(`L.qa.core.lastCard().newBest === false`), 'a first score is not called a new best');
  p.assert(await L(`L.qa.core.lastCard().gridDrawn === '🟩🟩🟨🟥🟩'`), 'the card image itself shows the emoji grid', JSON.stringify(await L(`L.qa.core.lastCard()`)));
  await p.key('r');
  await p.sleep(900);
  p.assert(await p.eval(`__qaGame2.started === 2 && window.__lumen.active === 'qa-two'`), 'R plays again');
  // beating it: all three of the game's stats stay, and the card gets a NEW BEST ribbon instead
  await p.eval(`__qaGame2.api.end({ score: 9, title: 'Better.', stats: [['found', '4/5'], ['wrong taps', 2], ['time left', '7 s']] }); true`);
  for (let k = 0; k < 20; k++) { await p.sleep(400); if (await p.eval(`!!document.querySelector('#recapDialog[open] img')`)) break; }
  await p.shot('card-new-best');
  const lc = await L(`L.qa.core.lastCard()`);
  p.assert(lc && lc.newBest === true && lc.stats.length === 3 && lc.stats[0][0] === 'found', 'a new best keeps all three stats and adds the ribbon', JSON.stringify(lc));
  await p.eval(`(() => { const d = document.querySelector('#recapDialog'); if (d && d.open) d.close(); return true; })()`);
  await L(`(L.arcade.quit(), true)`);
  await p.sleep(500);
  // ── welcome card choices ──
  await p.eval(`(() => { document.querySelector('#onboard').hidden = false; return true; })()`);
  await p.sleep(300);
  p.assert(await p.eval(`document.querySelectorAll('#onboard .lumen-ob .btn').length === 2`), 'welcome card has the two plain choices');
  await p.shot('welcome');
  await p.eval(`document.querySelectorAll('#onboard .lumen-ob .btn')[1].click(), true`);
  await p.sleep(500);
  p.assert(await L(`!L.settings.get('cubbyGames') && !L.settings.get('troublemakers') && document.querySelector('#onboard').hidden`), '"Just let me look" turns games and troublemakers off and closes the card');
  // ── first-visit lean-in (only when run with --init "window.__lumenStage = true") ──
  if (await p.eval(`!!window.__lumenStage`)) p.assert(await L(`L.qa.stage.state().done`), 'first-visit staging ran');
  // clean up
  await L(`(() => { for (const k of ['set.music', 'set.sound', 'set.troublemakers', 'micro.off', 'best.qa-two', 'daily.streak.qa-two', 'daily.qa-two.' + L.daily.date()]) L.store.del(k); return true; })()`);
};
