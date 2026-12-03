// Does LUMEN.exposure() make it night?
export default async (p) => {
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(2000);
  await p.eval(`window.__lumen.exposure(0.35); window.__lumen.on('cell', () => 0.25, 'room'); true`);
  await p.sleep(3500);
  await p.shot('night');
};
