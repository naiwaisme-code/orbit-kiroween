// Core layer smoke test: props on the shelf, companions, arcade panel, bubbles, stickers, result card.
export default async (p) => {
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(3000);
  p.assert(await p.eval(`!!window.__lumen && window.__lumen.version === 1`), 'LUMEN core is loaded');
  p.assert(await p.eval(`!!document.querySelector('#btnArcade')`), 'Arcade button is in the toolbar');
  const props = await p.eval(`window.__lumen.propIds().map((id) => id + ':' + !!window.__lumen.prop(id)).join(',')`);
  p.assert(props.split(',').length === 5 && !props.includes('false'), 'five Hi3D props loaded', props);
  const comps = await p.eval(`window.__orbitStats.companions().map((c) => c.id + (c.vis ? '+' : '-')).join(',')`);
  p.assert(comps.includes('cat') && comps.includes('girl'), 'cat and girl are on stage', comps);
  await p.shot('shelf-props');
  await p.eval(`window.__orbitStats.goSection('pocket')`);
  await p.sleep(2500);
  await p.shot('pocket-props');
  await p.eval(`(() => { const L = window.__lumen; const it = L.itemById('prop-mug'); L.say(it, 'I am not chipped. I am vintage.', { who: 'The enamel mug', ms: 6000, tone: 'sass' }); return true; })()`);
  await p.sleep(600);
  await p.shot('bubble');
  await p.eval(`window.__orbitStats.goOverview(); true`);
  await p.sleep(1500);
  await p.eval(`window.__lumen.stickers.award('qa-test', { name: 'Tested', emoji: '🧪', color: '#55A8FF' })`);
  await p.sleep(700);
  await p.shot('sticker');
  await p.click('#btnArcade');
  await p.sleep(800);
  await p.shot('arcade-panel');
  await p.eval(`(() => { const m = document.querySelector('.lumen-modal .lumen-x'); if (m) m.click(); return true; })()`);
  await p.sleep(500);
  await p.eval(`window.__lumen.card({ game: 'Dust Night', score: 1240, unit: 'pts', title: 'I lost 3 memories to dust bunnies.', verdict: 'The mug carried the team. The mitten slapped exactly once.', stats: [['waves', 6], ['bunnies', 88], ['memories left', 7]], stickers: ['qa-test'] }); true`);
  await p.sleep(2500);
  await p.shot('result-card');
  p.assert(await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'result card image is shown');
  await p.eval(`(() => { const d = document.querySelector('#recapDialog'); if (d && d.open) d.close(); return true; })()`);
  // a throwaway game: checks the arcade shell (HUD, input layer, keys, emit/place hooks, end → card)
  await p.eval(`(() => {
    const L = window.__lumen, Q = window.__qaGame = { taps: 0, keys: 0, frames: 0, started: 0, stopped: 0 };
    L.on('pointer', (type) => { if (type === 'down') Q.taps++; }, 'qa-dummy');
    L.on('key', (type, key) => { if (type === 'down' && key === ' ') Q.keys++; }, 'qa-dummy');
    L.on('shelf', () => { Q.frames++; }, 'qa-dummy');
    L.on('emit', () => { const g = L.g; g.box(0, L.floorY() + 0.5, 1.6, 0.4, 0.4, 0.4, 0.1, g.C('#FF6FA8', 0.6)); }, 'qa-dummy');
    L.on('place', (it) => it.data.id === 'prop-mug' ? [0, 0.8, 0.3, 0.5, 0] : null, 'qa-dummy');
    L.arcade.register({ id: 'qa-dummy', name: 'QA Dummy', line: 'Test only.', icon: '🧪', start(api) { Q.started++; api.hud({ score: 0, lives: '♥♥♥' }); L.cam.fitShelf(); L.exposure(0.6); Q.api = api; }, stop() { Q.stopped++; } });
    return L.arcade.play('qa-dummy');
  })()`);
  await p.sleep(1500);
  // two taps inside the real viewport (desktop 1280x800 and phone 390x844 alike)
  const vp = await p.eval(`({ w: innerWidth, h: innerHeight })`);
  await p.tap(Math.round(vp.w * 0.5), Math.round(vp.h * 0.52)); await p.sleep(200); await p.tap(Math.round(vp.w * 0.39), Math.round(vp.h * 0.38));
  await p.key(' ');
  await p.sleep(1200);
  await p.shot('dummy-game');
  const q = await p.eval(`({ taps: __qaGame.taps, keys: __qaGame.keys, frames: __qaGame.frames, started: __qaGame.started, hud: !!document.querySelector('.lumen-hud'), chromeHidden: getComputedStyle(document.querySelector('.tools')).visibility === 'hidden' })`);
  p.assert(q.started === 1 && q.hud && q.chromeHidden, 'game starts with a HUD and hides the page chrome', JSON.stringify(q));
  p.assert(q.taps >= 2 && q.keys >= 1 && q.frames > 3, 'game gets taps, keys and frames', JSON.stringify(q));
  await p.eval(`__qaGame.api.end({ score: 42, title: 'QA dummy finished.', verdict: 'Nothing was harmed.', stats: [['taps', __qaGame.taps]] }); true`);
  await p.sleep(3500);
  const after = await p.eval(`({ stopped: __qaGame.stopped, active: window.__lumen.active, card: !!document.querySelector('#recapDialog[open] img'), best: window.__lumen.arcade.best('qa-dummy') })`);
  p.assert(after.stopped === 1 && after.active === null && after.card && after.best === 42, 'end() tears down, saves best and shows the card', JSON.stringify(after));
  await p.shot('dummy-card');
  await p.eval(`(() => { const d = document.querySelector('#recapDialog'); if (d && d.open) d.close(); window.__lumen.store.del('best.qa-dummy'); return true; })()`);
  // clean up the QA sticker so it does not leak into later runs of the same profile
  await p.eval(`(() => { const L = window.__lumen; const all = L.stickers.all(); delete all['qa-test']; L.store.set('stickers', all); return true; })()`);
};
