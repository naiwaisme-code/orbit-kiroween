// The five Hi3D props float inside their galaxy bubbles.
export default async (p) => {
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(1500);
  await p.eval(`__orbitStats.setScene('galaxy'); true`);
  await p.sleep(2500);
  await p.eval(`__orbitStats.goSection('pocket')`);
  await p.sleep(3500);
  await p.shot('pocket-orbit');
  const n = await p.eval(`window.__lumen.propIds().filter((id) => window.__lumen.prop(id)).length`);
  p.assert(n === 5, 'props ready', n);
  await p.eval(`__orbitStats.goOverview(); __orbitStats.setScene('shelf'); true`);
};
