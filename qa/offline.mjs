// The single offline file works when opened straight from disk (file://): props, arcade, one game round.
// Usage: node scripts/play-qa.mjs --site <any dir> --steps qa/offline.mjs --pin 1 -- with LUMEN_FILE=/abs/path/ORBIT_Play.html
//        and optionally LUMEN_GAMES=td,run,cat,… for the exact set of arcade games the build must register
export default async (p) => {
  const file = process.env.LUMEN_FILE;
  p.assert(!!file, 'LUMEN_FILE is set', file);
  await p.goto('file://' + file, 7000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(3000);
  p.assert(await p.eval(`location.protocol === 'file:'`), 'opened from disk');
  p.assert(await p.eval(`window.__lumen.propIds().filter((id) => window.__lumen.prop(id)).length === 5`), 'five Hi3D props load offline');
  // LUMEN_GAMES=td,run,… pins the exact set (the final delivery passes the full list); otherwise the round-1 four
  // must be there and every id must be unique
  const games = await p.eval(`window.__lumen.arcade.games.map((g) => g.id)`);
  const want = (process.env.LUMEN_GAMES || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (want.length) p.assert(want.length === games.length && want.every((id) => games.includes(id)), 'exactly the intended arcade games: ' + want.join(','), games.join(','));
  else p.assert(['td', 'run', 'match', 'claw'].every((id) => games.includes(id)) && new Set(games).size === games.length, 'the round-1 arcade games are there, ids unique (' + games.length + ' games)', games.join(','));
  await p.shot('offline-room');
  await p.eval(`window.__lumen.arcade.play('match')`);
  await p.sleep(2500);
  await p.shot('offline-match');
  await p.eval(`window.__lumen.qa.match.lose(); true`);
  await p.sleep(4000);
  p.assert(await p.eval(`!!document.querySelector('#recapDialog[open] img')`), 'result card works offline');
  await p.eval(`(() => { const d = document.querySelector('#recapDialog'); if (d && d.open) d.close(); const L = window.__lumen; L.store.del('best.match'); const all = L.stickers.all(); for (const k of Object.keys(all)) if (/^match-/.test(k)) delete all[k]; L.store.set('stickers', all); return true; })()`);
};
