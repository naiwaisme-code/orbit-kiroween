// Cross-feature check: real window resizes (the shelf rebuilds) while room features and every arcade game run,
// then quit and check the room is back. Run it also with --reduced (reduced motion).
export default async (p) => {
  const L = (expr) => p.eval(`(() => { const L = window.__lumen; return ${expr}; })()`);
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(2500);
  const cols0 = await p.eval(`__orbit.WORLD.shelf.cols`);
  // a troublemaker swap, then a resize to phone: the shelf rebuilds and everything goes home
  if (await L(`!!(L.qa.tempers && L.qa.tempers.swap)`)) {
    await L(`L.qa.tempers.swap('prop-mug', 'prop-key'), true`);
    await p.sleep(1500);
  }
  await p.resize(390, 844, true);
  await p.sleep(3000);
  const cols1 = await p.eval(`__orbit.WORLD.shelf.cols`);
  p.assert(cols1 !== cols0, 'a real resize rebuilt the shelf', cols0 + ' → ' + cols1);
  const loose = await L(`L.qa.tempers ? L.qa.tempers.state().incidents.filter((i) => !i.caught) : []`);
  p.assert(Array.isArray(loose) && !loose.length, 'troublemakers went home on rebuild', JSON.stringify(loose || null).slice(0, 160));
  await p.shot('phone-after-resize');
  await p.resize(1280, 800, false);
  await p.sleep(2500);
  // with cubby games ON, a tap on a misplaced ornament must catch it (troublemakers answer first), not start a game
  if (await L(`!!(L.qa.tempers && L.qa.micro)`)) {
    await L(`L.qa.tempers.auto(false), L.qa.tempers.clear(), L.qa.micro.off(false), true`);
    const c0 = await L(`L.qa.tempers.caught()`);
    await L(`L.qa.tempers.swap('prop-mug', 'prop-key'), true`);
    // wait until the swap has landed and settled (slow frames under load), instead of a fixed sleep
    for (let k = 0; k < 40; k++) { await p.sleep(250); if (await L(`L.qa.tempers.state().incidents.some((i) => i.landed) && L.qa.tempers.state().members.every((m) => m.done)`)) break; }
    // a CDP press can be held past the 600 ms tap limit on a loaded machine: tap again once if nothing was caught
    for (let k = 0; k < 2; k++) {
      const w = await L(`L.qa.tempers.where('prop-mug')`);
      await p.tap(Math.round(w.cell.x), Math.round(w.cell.y));
      for (let j = 0; j < 12; j++) { await p.sleep(250); if (await L(`L.qa.tempers.caught() === ${c0} + 1`)) break; }
      if (await L(`L.qa.tempers.caught() === ${c0} + 1 || L.qa.micro.state().active`)) break;
    }
    const m = await L(`({ caught: L.qa.tempers.caught(), micro: L.qa.micro.state(), mode: L.looking() })`);
    p.assert(m.caught === c0 + 1 && m.mode === 'overview' && !m.micro.active, 'a misplaced ornament is caught even with cubby games on', JSON.stringify(m).slice(0, 200));
    // and a normal ornament starts its 5-second game
    const gi = await L(`L.itemById('prop-seedling').gi`);
    await p.sleep(2500);
    await L(`(() => { const it = L.itemById('prop-seedling'); const c = it.cell; const r = L.cellRect(c); window.__seedTap = [r.x + r.w / 2, r.y + r.h / 2]; return true; })()`);
    const st = await p.eval(`window.__seedTap`);
    await p.tap(Math.round(st[0]), Math.round(st[1]));
    await p.sleep(900);
    const m2 = await L(`L.qa.micro.state()`);
    p.assert(!!m2.active, 'a normal ornament starts its cubby game', JSON.stringify(m2).slice(0, 200));
    await p.key('Escape');
    await p.sleep(1200);
    await L(`(() => { L.store.del('tempers.caught'); const all = L.stickers.all(); for (const k of Object.keys(all)) if (/^tempers-/.test(k)) delete all[k]; L.store.set('stickers', all); return true; })()`);
    void gi;
  }
  // every game: start, resize to phone and back mid-game, keep running, quit, room restored
  // round 2 adds games (Be the Cat, Merge Jar, What Changed? …): the round-1 four must be there, the rest are
  // exercised too, whatever their number
  const games = await L(`L.arcade.games.map((g) => g.id)`);
  const ROUND1 = ['td', 'run', 'match', 'claw'];
  p.assert(ROUND1.every((id) => games.includes(id)) && new Set(games).size === games.length, 'the round-1 arcade games are registered, ids unique (' + games.length + ' games)', games.join(','));
  for (const id of games) {
    await L(`L.arcade.play(${JSON.stringify(id)})`);
    await p.sleep(2500);
    await p.tap(640, 430);
    await p.key(' ');
    await p.sleep(800);
    await p.resize(390, 844, true);
    await p.sleep(2200);
    await p.shot(id + '-phone-midgame');
    if (id === 'run' || id === 'td' || id === 'cat') p.assert(!(await L(`L.qa.core.companionsOn()`)), id + ': the wandering cat and girl stay hidden after a rebuild');
    await p.resize(1280, 800, false);
    await p.sleep(2200);
    const still = await L(`L.active`);
    p.assert(still === id, id + ': still running after two resizes', String(still));
    await p.shot(id + '-desktop-midgame');
    await L(`L.arcade.quit(), true`);
    // exposure eases back over real frames; on a loaded machine frames are slow, so wait for it (up to 12 s)
    const read = () => p.eval(`(() => { const L = window.__lumen; let hud = !!document.querySelector('.lumen-hud'), chrome = getComputedStyle(document.querySelector('.tools')).visibility; return { active: L.active, hud, chrome, exposure: +L.exposureNow().toFixed(2), comps: __orbitStats.companions().length }; })()`);
    let r = null;
    for (let k = 0; k < 24; k++) { await p.sleep(500); r = await read(); if (r.exposure > 0.85 && r.chrome === 'visible' && !r.hud) break; }
    p.assert(r.active === null && !r.hud && r.chrome === 'visible' && r.exposure > 0.85, id + ': quit restores the room', JSON.stringify(r));
  }
  await p.shot('room-after-all-games');
  // leave no best scores, stickers or poses behind from this run
  await L(`(() => { for (const id of L.arcade.games.map((g) => g.id)) L.store.del('best.' + id); return true; })()`);
};
