// Quick look: shelf overview, the Pocket Things section, galaxy.
export default async (p) => {
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(2500);
  await p.shot('shelf');
  const ok = await p.eval(`window.__orbitStats.goSection('pocket')`);
  p.assert(ok, 'Pocket Things section exists');
  await p.sleep(2500);
  await p.shot('pocket');
  await p.eval(`window.__orbitStats.goOverview(); window.__orbitStats.setScene('galaxy'); true`);
  await p.sleep(3500);
  await p.shot('galaxy');
};
