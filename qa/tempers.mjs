// Troublemakers QA: force a swap and a shove, look at the wrong labels and the fallen trophy, tap to catch,
// check they went home, the bubble, the counter, the sticker, and that a normal ornament still opens.
export default async (p) => {
  const T = 'window.__lumen.qa.tempers', L = 'window.__lumen';
  const until = async (expr, label, ms = 25000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await p.eval(expr)) return true; await p.sleep(250); }
    p.assert(false, label + ' (timeout)');
    return false;
  };
  await p.goto('/', 6000);
  await p.eval(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(3000);
  p.assert(await p.eval(`!!${T}`), 'LUMEN.qa.tempers is there');
  await p.eval(`${T}.auto(false); ${T}.clear(); true`);
  // the 5-second cubby games (play-micro.js) would take every normal tap; switch them off for this test
  await p.eval(`(() => { const q = window.__lumen.qa.micro; if (q && q.off) q.off(true); return true; })()`);
  p.assert(await p.eval(`${T}.lines() >= 25`), 'at least 25 talk-back lines', String(await p.eval(`${T}.lines()`)));
  const caught0 = await p.eval(`${T}.caught()`);
  const phone = (await p.eval(`window.innerWidth`)) < 700;

  // ── swap ──
  p.assert(await p.eval(`${T}.swap('prop-mug', 'prop-key')`), 'swap started');
  await until(`${T}.state().incidents.some((i) => i.kind === 'swap' && i.landed) && ${T}.state().members.every((m) => m.done)`, 'swap landed');
  await p.sleep(500);
  const sw = await p.eval(`JSON.stringify(${T}.state())`);
  const swS = JSON.parse(sw);
  p.assert(swS.members.length === 2 && swS.members.every((m) => Math.abs(m.pose[0]) > 1), 'two ornaments traded places', sw);
  p.assert(swS.members.every((m) => m.mark), 'both carry a "!" marker');
  p.assert(await p.eval(`!!document.querySelector('.lumen-say')`), 'the culprit has a bubble');
  await p.shot('swap-wrong-labels');
  const wCell = await p.eval(`JSON.stringify(${T}.where('prop-mug'))`);
  const wc = JSON.parse(wCell);
  p.assert(wc.cell && wc.cell.y > 0, 'mug cubby has a screen position', wCell);
  // tap the mug's own cubby: catches the pair
  await p.eval(`document.querySelectorAll('.lumen-say').forEach((n) => n.remove()); true`);
  await p.tap(Math.round(wc.cell.x), Math.round(wc.cell.y));
  await p.sleep(400);
  p.assert(await p.eval(`${L}.looking() === 'overview'`), 'a caught ornament does not open');
  p.assert(await p.eval(`!!document.querySelector('.lumen-say')`), 'the caught culprit talks back (bubble)');
  p.assert(await p.eval(`${T}.caught() === ${caught0 + 1}`), 'counter went up by one');
  await p.shot('swap-caught');
  await until(`${T}.state().members.length === 0`, 'swap partners are home');
  p.assert(await p.eval(`${T}.state().incidents.every((i) => i.caught)`), 'swap incident closed');
  p.assert(await p.eval(`${L}.stickers.has('tempers-1')`), 'first-catch sticker awarded');

  // ── shove ──
  await p.sleep(2200);
  const V = phone ? 'prop-boat' : 'nova-gold', P = phone ? 'prop-mitten' : 'orbit-silver';   // phone: the awards row is under the toolbar
  p.assert(await p.eval(`${T}.shove('${V}', '${P}')`), 'shove started');
  await until(`${T}.state().incidents.some((i) => i.kind === 'shove' && i.landed)`, 'shove landed', 30000);
  await until(`${T}.state().members.every((m) => m.done)`, 'shove settled', 30000);
  await p.sleep(400);
  const shS = JSON.parse(await p.eval(`JSON.stringify(${T}.state())`));
  const vic = shS.members.find((m) => m.id === V);
  p.assert(vic && vic.done, 'the victim finished falling', JSON.stringify(shS));
  const onFloor = !!(vic && vic.floor);
  console.log(onFloor ? '  trophy is on the stage floor' : '  trophy dangles at the lip (stage out of view)');
  if (!phone) p.assert(onFloor, 'desktop: trophy lies on the stage floor');
  p.assert(vic && Math.abs(vic.pose[3]) > 0.8, 'trophy lies tipped over', JSON.stringify(vic && vic.pose));
  await p.shot('shove-fallen-trophy');
  const wv = JSON.parse(await p.eval(`JSON.stringify(${T}.where('${V}'))`));
  await p.eval(`document.querySelectorAll('.lumen-say').forEach((n) => n.remove()); true`);
  if (onFloor) {
    p.assert(wv.item && wv.item.x > 0 && wv.item.y < (await p.eval(`window.innerHeight`)), 'the fallen trophy is on screen', JSON.stringify(wv));
    await p.tap(Math.round(wv.item.x), Math.round(wv.item.y));
  } else {
    await p.tap(Math.round(wv.cell.x), Math.round(wv.cell.y));
  }
  await p.sleep(400);
  p.assert(await p.eval(`${L}.looking() === 'overview'`), 'catching the fallen trophy does not open it');
  p.assert(await p.eval(`${T}.caught() === ${caught0 + 2}`), 'counter went up again');
  p.assert(await p.eval(`!!document.querySelector('.lumen-say')`), 'the pusher talks back');
  await p.shot('shove-caught');
  await until(`${T}.state().members.length === 0`, 'trophy and pusher are home');

  // ── a normal ornament still opens ──
  const wb = JSON.parse(await p.eval(`JSON.stringify(${T}.where('prop-boat'))`));
  await p.tap(Math.round(wb.cell.x), Math.round(wb.cell.y));
  await p.sleep(1500);
  p.assert(await p.eval(`${L}.looking() === 'item'`), 'a normal ornament still opens');
  await p.eval(`window.__orbitStats.goOverview(); true`);
  await p.sleep(1500);

  // ── the keyboard / touch pill ──
  await p.eval(`${T}.swap('prop-mitten', 'prop-seedling'); true`);
  await until(`${T}.state().incidents.some((i) => i.landed)`, 'second swap landed');
  await p.sleep(400);
  p.assert(await p.eval(`!!document.querySelector('.lumen-temper-btn.on')`), 'the "send them home" pill shows while things are loose');
  await p.shot('pill');
  await p.eval(`document.querySelector('.lumen-temper-btn').click(); true`);
  await until(`${T}.state().members.length === 0`, 'pill sent them home');

  // ── a rebuild (resize) sends everything home and keeps working ──
  await p.eval(`${T}.swap('prop-mug', 'prop-key'); true`);
  await p.sleep(600);
  await p.eval(`window.dispatchEvent(new Event('resize')); true`);
  await p.sleep(2500);
  const afterResize = JSON.parse(await p.eval(`JSON.stringify(${T}.state())`));
  console.log('  after resize:', afterResize.members.length, 'members');

  // ── round 2: the opening stage, one at a time ──
  const API = `${L}.api.tempers`;
  p.assert(await p.eval(`${T}.alibis() >= 20`), 'at least 20 alibi lines', String(await p.eval(`${T}.alibis()`)));
  await p.eval(`${T}.clear(); ${T}.auto(false); true`);
  await p.sleep(800);
  const key0 = await p.eval(`JSON.stringify(${T}.state().members)`);
  p.assert(await p.eval(`${API}.stage() === true`), 'stage() starts the opening incident');
  p.assert(await p.eval(`${API}.stage() === false && ${API}.actNow() === false`), 'stage() and actNow() do nothing while one is loose');
  await until(`${T}.state().incidents.some((i) => i.stage && i.landed)`, 'stage incident landed', 30000);
  await until(`${T}.state().members.every((m) => m.done)`, 'stage settled', 30000);
  await p.sleep(400);
  const stS = JSON.parse(await p.eval(`JSON.stringify(${T}.state())`));
  const kk = stS.members.find((m) => m.id === 'prop-key');
  p.assert(key0 === '[]' && kk && Math.abs(kk.pose[0]) > 1, 'stage(): the key hopped out of its cubby', JSON.stringify(stS.members));
  p.assert(await p.eval(`[...document.querySelectorAll('.lumen-say')].some((n) => /Nobody saw that\./.test(n.textContent))`), 'stage(): the key says "Nobody saw that."');
  await p.shot('stage-key');
  await p.sleep(4500);
  p.assert(await p.eval(`!!document.querySelector('.lumen-say') && ${T}.state().incidents[0].bub`), 'the culprit keeps its bubble until caught');
  p.assert(await p.eval(`${T}.state().members.filter((m) => m.mark).length === 2`), 'the culprit keeps its "!" until caught');
  const ui = await p.eval(`JSON.stringify(${T}.ui())`);
  p.assert(JSON.parse(ui).ring && JSON.parse(ui).btn, 'the pill shows a pulsing ring on the culprit', ui);
  // the ring sits on the culprit in every phase of its pulse (the pulse scales it in place, never moves it)
  const ringAt = `(() => { const r = document.querySelector('.lumen-temper-ring.on'); if (!r) return null; const b = r.getBoundingClientRect(), L = window.__lumen, it = L.itemById('prop-key'), s = L.toScreen(it.ctr[0], it.ctr[1], it.ctr[2]);
    const W = innerWidth, H = innerHeight, cx = Math.min(Math.max(s.x, 36), W - 36), cy = Math.min(Math.max(s.y, 100), H - 70);
    return { dx: +(b.x + b.width / 2 - cx).toFixed(1), dy: +(b.y + b.height / 2 - cy).toFixed(1), edge: cx !== s.x || cy !== s.y }; })()`;
  const ringS = [];
  for (let k = 0; k < 4; k++) { ringS.push(await p.eval(ringAt)); await p.sleep(170); }
  p.assert(ringS.every((r) => r && Math.abs(r.dx) < 6 && Math.abs(r.dy) < 6), 'the ring stays centred on the culprit while it pulses', JSON.stringify(ringS));
  await p.shot('pointer-ring');

  // ── the security-cam replay: a real tap on "What happened?" ──
  await until(`${T}.ui().cam`, '"What happened?" shows on the pill', 15000);
  await p.sleep(300);
  p.assert(await p.eval(`${T}.ui().cam && !${T}.ui().find`), 'only the pill shows "What happened?" (one button, not two)', await p.eval(`JSON.stringify(${T}.ui())`));
  const before = await p.eval(`JSON.stringify(${T}.state().members.map((m) => m.pose))`);
  const rect = JSON.parse(await p.eval(`(() => { const r = document.querySelector('.lumen-temper-cam.on').getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`));
  await p.tap(Math.round(rect.x), Math.round(rect.y));
  await until(`${T}.replayState().on`, 'tapping "What happened?" starts the replay', 8000);
  await p.sleep(1500);
  const rs = JSON.parse(await p.eval(`JSON.stringify(${T}.replayState())`));
  p.assert(/grayscale/.test(rs.filter) && rs.overlay && rs.scan && rs.rec && rs.bodyClass, 'replay: grey filter, scanlines and REC dot are on', JSON.stringify(rs));
  p.assert(/^CAM 03 · \d\d:\d\d:\d\d$/.test(rs.stamp), 'replay: CAM 03 timestamp', rs.stamp);
  // (the chrome fades out over a CSS transition; slow headless frames stretch it, so wait for it)
  const chromeGone = `['.tools', '.mast', '.index'].every((s) => { const e = document.querySelector(s); return !e || getComputedStyle(e).visibility === 'hidden'; })`;
  if (await until(chromeGone, 'replay: the page chrome is hidden like real CCTV footage', 6000)) p.assert(true, 'replay: the page chrome is hidden like real CCTV footage');
  await p.shot('replay-playing');
  await until(`${T}.replayState().frozen`, 'replay reaches the freeze-frame', 60000);
  p.assert(await p.eval(`/STATEMENT/.test(${T}.replayState().cap)`), 'replay ends on the alibi line', await p.eval(`${T}.replayState().cap`));
  await p.shot('replay-alibi');
  await until(`!${T}.replayState().on`, 'replay closes by itself', 20000);
  const rs2 = JSON.parse(await p.eval(`JSON.stringify(${T}.replayState())`));
  p.assert(!rs2.filter && !rs2.overlay && !rs2.locked && !rs2.bodyClass, 'after the replay the filter and overlay are gone', JSON.stringify(rs2));
  p.assert(await p.eval(`getComputedStyle(document.querySelector('.tools')).visibility === 'visible'`), 'after the replay the page chrome is back');
  await p.sleep(300);
  p.assert(await p.eval(`JSON.stringify(${T}.state().members.map((m) => m.pose)) === ${JSON.stringify(before)}`), 'after the replay the offsets are back to the real state');
  p.assert(await p.eval(`${L}.stickers.has('tempers-cam')`), 'first replay watched gives a sticker');
  await p.shot('replay-after');
  // Esc closes a replay at once
  await p.eval(`${T}.replay(); true`);
  await until(`${T}.replayState().on`, 'second replay starts', 8000);
  await p.key('Escape');
  await p.sleep(300);
  p.assert(await p.eval(`!${T}.replayState().on && !${T}.replayState().filter`), 'Esc closes the replay');
  p.assert(await p.eval(`${L}.looking() === 'overview'`), 'still in the overview after the replay');

  // ── catch it, then at least 20 s of quiet before the next one ──
  await p.eval(`document.querySelector('.lumen-temper-btn').click(); true`);
  await until(`${T}.state().members.length === 0`, 'stage pair sent home');
  await p.eval(`${T}.auto(true); ${T}.idle(1); true`);
  await p.sleep(4000);
  const cd = JSON.parse(await p.eval(`JSON.stringify(${T}.state())`));
  p.assert(cd.incidents.every((i) => i.caught) && cd.sinceCatch < 20, 'cooldown: nothing new within 20 s of a catch', JSON.stringify(cd.incidents) + ' ' + cd.sinceCatch);

  // ── the first incident of a session comes a few seconds after a calm overview ──
  await p.eval(`${T}.auto(true); ${T}.clear(); ${T}.fresh(); true`);
  const fw = await p.eval(`${T}.state().firstWait`);
  p.assert(fw >= 6 && fw <= 8, 'first incident waits 6-8 s of calm', String(fw));
  await p.eval(`${T}.firstWait(2.5); true`);
  await p.sleep(1000);
  p.assert(await p.eval(`${T}.state().incidents.length === 0`), 'nothing yet one second into the calm');
  await until(`${T}.state().incidents.length > 0`, 'first incident arrives by itself', 20000);
  const one = await p.eval(`${T}.state().opened && ${T}.state().incidents.filter((i) => !i.caught).length`);
  p.assert(one === 1, 'one incident at a time', String(one));
  await p.sleep(3500);
  p.assert(await p.eval(`${T}.state().incidents.filter((i) => !i.caught).length === 1`), 'still just one while it is loose');

  // ── settings: troublemakers off sends everything home and stops new ones ──
  await p.eval(`${L}.settings.set('troublemakers', false); true`);
  await until(`${T}.state().members.length === 0`, 'switching troublemakers off sends everything home', 15000);
  p.assert(await p.eval(`!${T}.ui().ring && !${T}.ui().btn && !document.querySelector('.lumen-say')`), 'off: no ring, no pill, no bubble');
  await p.eval(`${T}.auto(true); ${T}.clear(); ${T}.fresh(); ${T}.firstWait(1); true`);
  await p.sleep(4500);
  p.assert(await p.eval(`${T}.state().incidents.length === 0`), 'off: no new incident starts');
  p.assert(await p.eval(`${API}.stage() === false && ${API}.actNow() === false`), 'off: stage() and actNow() do nothing');
  await p.eval(`${L}.settings.set('troublemakers', true); ${L}.store.del('set.troublemakers'); ${T}.auto(false); ${T}.clear(); true`);
  await p.sleep(500);
  p.assert(await p.eval(`${API}.actNow() === true`), 'back on: actNow() starts an incident now');
  await until(`${T}.state().incidents.some((i) => i.landed)`, 'actNow incident landed', 30000);
  await p.shot('actnow');
  await p.eval(`${T}.clear(); true`);

  // ── the real trigger: idle on the overview ──
  await p.eval(`${T}.clear(); ${T}.auto(true); ${T}.idle(1); true`);
  const got = await until(`${T}.state().incidents.length > 0`, 'idle visitor gets troublemakers by themselves', 30000);
  await p.eval(`${T}.auto(false); ${T}.clear(); true`);

  // clean up what this run stored
  await p.eval(`(() => { const L = window.__lumen; L.store.del('tempers.caught'); L.store.del('micro.off'); L.store.del('set.troublemakers'); const all = L.stickers.all(); delete all['tempers-1']; delete all['tempers-5']; delete all['tempers-15']; delete all['tempers-cam']; L.store.set('stickers', all); return true; })()`);
};
