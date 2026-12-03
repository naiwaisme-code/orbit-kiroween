// Real taps on the real puzzle, including all nine changes, with a mid-round shelf rebuild.
export default async (p) => {
  const L = 'window.__lumen', Q = L + '.qa.spot';
  const ev = (expr) => p.eval(expr);
  const check = (ok, label, detail) => p.assert(ok, label, detail === undefined ? '' : JSON.stringify(detail));
  async function until(expr, label, timeout = 60000) {
    const stop = Date.now() + timeout;
    do {
      const value = await ev(expr);
      if (value) return value;
      await p.sleep(80);
    } while (Date.now() < stop);
    throw new Error('Timed out waiting for ' + label + ': ' + JSON.stringify(await ev(Q + '.state()')));
  }
  const state = () => ev(Q + '.state()');
  const speed = (n) => ev(Q + '.speed = ' + n + '; true');
  const onPhase = (phase, r, freeze = true) => until(Q + '.state().phase === ' + JSON.stringify(phase) + ' && ' + Q + '.state().round === ' + r + (freeze ? ' && (' + Q + '.speed = 0, true)' : ''), phase + ' in round ' + (r + 1));
  const shape = (s) => [s.block, s.changes.map((c) => [c.kind, c.ids, c.to])];
  async function start(daily) {
    await p.click('#btnArcade');
    const tile = daily ? '[data-daily=spot]' : '.lumen-game-tile[data-game=spot]';
    await until('document.querySelector(".lumen-modal.on ' + tile + '")', 'arcade tile');
    await p.click('.lumen-modal.on ' + tile);
    await onPhase('intro', 0);
  }
  async function framed(label) {
    const data = await until('(() => { const b = ' + Q + '.frame(), cap = document.querySelector(".sp-cap"), hud = document.querySelector(".lumen-hud"); if (!b || !cap || !hud) return null; const cr=cap.getBoundingClientRect(), hr=hud.getBoundingClientRect(), top = Math.max(cr.bottom, hr.bottom); return cr.top >= hr.bottom && b.left >= 0 && b.right <= innerWidth + 1 && b.top > top && b.bottom <= innerHeight + 1 ? { ...b, hudBottom: top } : null; })()', label);
    check(data.cols >= 2 && data.cols <= 3 && data.rows >= 2 && data.rows <= 3, label + ' keeps the entire compact block clear of the HUD and timer', data);
  }
  async function wrong(takeShot = false) {
    const before = await state(), spotList = await ev(Q + '.spots()'), view = await ev('({ w:innerWidth, h:innerHeight })');
    const all = spotList.flatMap((c) => c.at);
    let point;
    const frame = await ev(Q + '.frame()');
    for (let y = Math.min(view.h - 50, Math.max(view.h * .73, frame.bottom + 85)); y < view.h - 35 && !point; y += 26) {
      for (let x = Math.round(view.w * .33); x < view.w - 25; x += 26) {
        if (all.every((c) => Math.hypot(x - c.x, y - c.y) > c.px + 10)) { point = { x, y }; break; }
      }
    }
    if (!point) throw new Error('Could not locate a clear point on the shelf');
    await p.tap(Math.round(point.x), Math.round(point.y));
    await until(Q + '.state().wrong === ' + (before.wrong + 1), 'real wrong tap');
    const after = await state();
    if (takeShot) {
      const seen = await ev('(() => { const x=document.querySelector(".sp-cross"), f=Array.from(document.querySelectorAll(".sp-float")).some(n => n.textContent.includes("Nothing changed there. Rude.")); return { x:x?.textContent, color:x && getComputedStyle(x).color, f, found:!!document.querySelector(".sp-mark.on:not(.miss)") }; })()');
      check(Math.abs(before.time - after.time - 2) < .02 && seen.x === '✕' && seen.color === 'rgb(103, 98, 115)' && seen.f && seen.found, 'wrong tap deducts exactly two seconds and shows a grey cross with the found ring still present', seen);
      await p.shot('03-found-and-wrong');
    }
  }
  async function tapOne(offset = false) {
    const before = await state(), list = await ev(Q + '.spots()'), change = list.find((c) => !c.found);
    if (!change?.at.length) throw new Error('No projected hit point: ' + JSON.stringify(list));
    const c = change.at[0], x = Math.round(c.x + (offset ? Math.min(18, c.px / 2) : 0)), y = Math.round(c.y);
    await p.tap(x, y);
    await until(Q + '.state().found === ' + (before.found + 1), 'real tap on ' + change.kind);
    return change.kind;
  }
  async function finishAll(n, seen) {
    for (let i = 0; i < n; i++) seen.add(await tapOne(i === 0));
  }
  async function nextFind(round) {
    await speed(7); await onPhase('find', round);
  }
  async function endCard() {
    await speed(7);
    return until('document.querySelector("#recapDialog[open] img")?.naturalWidth && document.querySelector(".lumen-post-preview")?.textContent', 'poster and grid');
  }
  async function room() {
    await until(L + '?.propIds().length === 5 && ' + L + '.propIds().every(id=>' + L + '.prop(id))', 'five loaded Hi3D models');
    await ev('document.querySelector("#onboardSkip")?.click(); true');
    await until('document.querySelector("#onboard").hidden && document.querySelector("#btnArcade")', 'room');
  }
  const matrixExpr = 'Object.fromEntries(' + L + '.items().map(it => [it.data.id, [it.M[12]-it.cell.cx,it.M[13]-it.cell.yf,it.M[14],it.M[0],it.M[1],it.M[2],it.M[4],it.M[8]].map(v=>Number(v.toFixed(3)))]))';
  const matrix = () => ev(matrixExpr);
  const plaqueExpr = 'Object.fromEntries(' + L + '.items().map(it=>[it.data.id,it.cell.uv]))';
  const plaque = () => ev(plaqueExpr);
  await p.goto('/', 0); await room();
  const initialStorage = await ev('Object.fromEntries(Object.entries(localStorage))');
  const view = await ev('({ w: innerWidth, h: innerHeight, mobile: ' + L + '.phone() })');
  let baseline, originalPlaques;
  try {
    await ev(L + '.settings.set("troublemakers", false); true');
    await until(L + '.items().every(it => it.appear === 1 && it.take === 0)', 'settled shelf');
    baseline = await matrix(); originalPlaques = await plaque();
    await start(true);
    const rule = await ev('(() => { const h=document.querySelector(".sp-rule strong"); return [h.textContent, document.querySelector(".sp-rule em").textContent, parseFloat(getComputedStyle(h).fontSize)]; })()');
    check(rule[0] === 'Look. Blink. What changed?' && rule[1] === 'Tap everything that is different.' && rule[2] >= 36, 'three-second instruction uses both approved lines in large type', rule);
    await speed(2); await onPhase('look', 0);
    const first = await state(), trace = [shape(first)];
    check(!first.applied && first.block.length >= 6 && first.block.length <= 9 && first.changes.length === 3 && first.time === 30, 'LOOK starts with unchanged real ornaments and a 30-second find clock', first.block);
    await until('document.querySelector(".sp-cap.look b")?.textContent === "4"', 'large countdown');
    check(await ev('parseFloat(getComputedStyle(document.querySelector(".sp-cap b")).fontSize) >= 32'), 'LOOK countdown starts at four in large type');
    await framed('first LOOK');
    const correctNames = await ev('(() => { const labels = ' + JSON.stringify(originalPlaques) + ', shelf = ' + L + '; return ' + Q + '.state().block.every(id => { const item=shelf.itemById(id), at=shelf.itemCells().find(c=>Math.abs(c.cx-item.ctr[0]) < .03 && Math.abs(c.yf+item.bounds[0]*item.big-item.ctr[1]) < .07); return at && JSON.stringify(at.uv) === JSON.stringify(labels[id]); }); })()');
    check(correctNames, 'each framed original ornament carries its own real printed nameplate during LOOK');
    await p.shot('01-look');
    await speed(3);
    await until(Q + '.state().phase === "blink" && parseFloat(' + Q + '.state().lid) >= 58 && (' + Q + '.speed = 0, true)', 'closed felt eyelids');
    check(await ev(Q + '.state().elapsed <= .21 && ' + Q + '.state().applied && getComputedStyle(document.querySelector(".sp-lid")).visibility === "visible"'), 'the real changes appear behind the fully closed eyelids at half of a 0.4-second blink');
    await p.shot('02-felt-blink');
    await speed(1); await onPhase('find', 0);
    const touch = await ev(Q + '.spots()');
    check(touch.every((c) => c.at.length && c.at.every((p) => p.px >= (view.mobile ? 44 : 22))), 'all projected changes have an accessible tap radius', touch);
    await tapOne(true);
    check(await ev(Q + '.state().score >= 100 && ' + Q + '.state().marks.includes("found") && document.querySelector(".lumen-say")'), 'a real find scores, marks the ornament, and shows its reply');
    await wrong(true);
    const beforeResize = await state();
    await p.resize(view.mobile ? 844 : 390, view.mobile ? 390 : 844, !view.mobile);
    await until('innerWidth === ' + (view.mobile ? 844 : 390) + ' && window.__orbit.R.cssW === innerWidth && ' + L + '.S().cols ' + (view.mobile ? '> 3' : '<= 3'), 'real viewport change');
    await framed('reflowed FIND');
    const afterResize = await state();
    check(JSON.stringify(shape(beforeResize)) === JSON.stringify(shape(afterResize)) && afterResize.found === 1 && afterResize.wrong === 1 && afterResize.time === beforeResize.time && await ev('!' + L + '.qa.core.companionsOn()'), 'rotation preserves every item, known change, marker, penalty, clock and hidden companions');
    await p.resize(view.w, view.h, view.mobile);
    await until('innerWidth === ' + view.w + ' && window.__orbit.R.cssW === innerWidth && ' + L + '.S().cols ' + (view.mobile ? '<= 3' : '> 3'), 'original viewport');
    await framed('returned FIND');
    await speed(9); await onPhase('reveal', 0);
    const missed = await state();
    check(missed.grid === '🟨' && missed.changes.filter((c) => c.missed).length === 2 && await ev('Array.from(document.querySelectorAll(".sp-mark.miss")).every(n => getComputedStyle(n).borderTopStyle === "dashed")'), 'one of three gives yellow and shows dashed rings around every missed change');
    await until('document.querySelector(".sp-mark.miss.on")', 'visible missed rings');
    await p.shot('04-missed-reveal');
    await speed(1);
    await until(Q + '.state().phase === "reveal" && ' + Q + '.state().elapsed >= 1.7', 'two-second missed reveal');
    await nextFind(1); trace.push(shape(await state()));
    check((await state()).changes.length === 4, 'round two contains four real changes');
    await speed(9); await onPhase('reveal', 1);
    check((await state()).grid === '🟨🟥', 'no finds in round two gives red');
    await nextFind(2); trace.push(shape(await state()));
    check((await state()).changes.length === 5, 'round three contains five real changes');
    const seen = new Set();
    const seconds = Math.ceil((await state()).time);
    await finishAll(5, seen);
    const dailyPost = await endCard();
    const card = await ev(L + '.qa.core.lastCard()');
    check(JSON.stringify(card.stats) === JSON.stringify([['changes found','6/12'],['wrong taps',1],['time left',seconds+'s']]), 'the actual first result card retains all three game statistics', card.stats);
    check(dailyPost.includes('Daily #') && dailyPost.includes('🟨🟥🟩') && await ev(L + '.daily.result("spot").grid === "🟨🟥🟩"'), 'three rounds open the actual daily card with exactly one emoji per round');
    check(await ev('!' + L + '.active && !' + L + '.cam.goal.on && ' + L + '.qa.core.companionsOn() && !document.querySelector(".sp-lid,.sp-mark,.sp-frame,.sp-rule,.sp-cross") && ' + L + '.stickers.has("spot-first")'), 'the result restores the camera and companions, removes effects and awards Blink Twice');
    await p.click('#recapClose');
    await start(true);
    const repeat = [];
    for (let i = 0; i < 3; i++) {
      await nextFind(i); repeat.push(shape(await state()));
      if (i < 2) { await speed(12); await onPhase('reveal', i); }
    }
    check(JSON.stringify(trace) === JSON.stringify(repeat), 'the daily seed repeats all three blocks, object IDs, changes and replacement props');
    await p.click('.lumen-hud-btns button:last-child');
    await until('!' + L + '.active && !document.querySelector(".sp-frame") && ' + L + '.qa.core.companionsOn()', 'quit restores the room');
    await until(L + '.items().every(it => it.appear === 1 && it.take === 0)', 'shelf settles after quitting');
    const distance = '(() => { const initial = ' + JSON.stringify(baseline) + ', current = ' + matrixExpr + '; return Math.max(...Object.keys(initial).flatMap(k => initial[k].map((v,i) => Math.abs(v - current[k][i])))); })()';
    await until('(' + distance + ') < .025', 'every ornament painted in its original pose');
    const worst = await ev(distance);
    check(JSON.stringify(originalPlaques) === JSON.stringify(await plaque()), 'quitting restores all 36 original printed shelf labels');
    check(worst < .025 && !await ev(L + '.cam.goal.on'), 'quitting during active changes restores every ornament transform, even after rotating twice', worst);
    const seed = await ev('(() => { for(let n=1;n<=1500;n++) { const kinds = new Set(' + Q + '.plan(n).flatMap(r=>r.changes.map(c=>c.kind))); if(kinds.size === 9) return n; } return null; })()');
    if (seed == null) throw new Error('No practice seed covering all nine change types');
    await ev(Q + '.seed = ' + seed + '; true'); await start(false);
    for (let r = 0; r < 3; r++) {
      await nextFind(r);
      if (!r) for (let i = 0; i < 6; i++) await wrong();
      await finishAll(3 + r, seen);
    }
    const post = await endCard();
    check([...seen].sort().join(',') === 'cat,dup,gone,hat,prop,rot,star,swap,tilt' && post.includes('🟩🟩🟩'), 'real taps find all twelve changes and exercise all nine real ornament effects', [...seen]);
    check(/I spotted every change|Nothing got past me/.test(post), 'the complete find count selects an all-found result title', post);
    check(await ev('["spot-first","spot-all","spot-cat","spot-tap"].every(k => ' + L + '.stickers.has(k))'), 'full game awards Blink Twice, Nothing Gets Past Me, Cat Detector and Tap First Ask Later');
    await p.click('#recapClose');
  } finally {
    await ev(L + '.arcade.quit(); const prior = ' + JSON.stringify(initialStorage) + '; for(const key of Object.keys(localStorage)) if(!(key in prior)) localStorage.removeItem(key); for(const [key,v] of Object.entries(prior)) localStorage.setItem(key,v); true');
  }
  await p.goto('/', 0); await room();
  check(await ev('!Object.keys(' + L + '.stickers.all()).some(k=>k.startsWith("spot-")) && !' + L + '.daily.result("spot") && ' + L + '.arcade.best("spot") === null'), 'QA leaves no game stickers, best score or daily record');
};
