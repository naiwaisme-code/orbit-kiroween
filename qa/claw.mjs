// Butterfingers through the arcade, the real drop input, real cards and the public gallery.
export default async (p) => {
  const L = 'window.__lumen', Q = L + '.qa.claw';
  const ev = (expr) => p.eval(expr);
  const check = (value, label, detail) => p.assert(value, label, detail === undefined ? '' : JSON.stringify(detail));
  async function until(expr, label, timeout = 65000) {
    const stop = Date.now() + timeout;
    do {
      const value = await ev(expr);
      if (value) return value;
      await p.sleep(100);
    } while (Date.now() < stop);
    throw new Error('Timed out waiting for ' + label + ': ' + JSON.stringify(await ev(Q + '.state()')));
  }
  const phase = (name) => Q + '.state().phase === ' + JSON.stringify(name);
  const openCard = () => until('document.querySelector("#recapDialog[open] img")?.naturalWidth && document.querySelector(".lumen-post-preview")?.textContent', 'result poster and post');
  async function room() {
    await until(L + '?.propIds().length === 5 && ' + L + '.propIds().every(id => ' + L + '.prop(id))', 'the five Hi3D models');
    await ev('document.querySelector("#onboardSkip")?.click(); true');
    await until('document.querySelector("#onboard").hidden && document.querySelector("#btnArcade")', 'the arcade');
  }
  async function hall() {
    await p.click('#btnArcade');
    await until('document.querySelector(".lumen-modal.on [data-claw=fame-open]")', 'gallery button');
    await p.click('.lumen-modal.on [data-claw=fame-open]');
    await until('document.querySelector(".lumen-modal.on .lumen-eyebrow")?.textContent === "CROOKED HALL OF FAME"', 'open gallery');
  }
  async function closePanel() {
    await p.click('.lumen-modal.on .lumen-x');
    await until('!document.querySelector(".lumen-modal")', 'close panel');
  }
  async function nextDrop(i, value) {
    await until(phase('swing') + ' && ' + Q + '.state().drop === ' + i, 'memory ' + (i + 1));
    await ev(Q + '.aim(' + JSON.stringify(value) + '); true');
    const loc = typeof value === 'number' ? value : value.land;
    await until(Q + '.state().time > .32 && Math.abs(' + Q + '.outcome().land - (' + loc + ')) < .002' +
      (typeof value === 'object' ? ' && (' + Q + '.outcome().flip || ' + Q + '.outcome().facing)' : ''), 'settled release position');
    return ev(Q + '.pattern()');
  }
  const tapDrop = () => p.tap(Math.round(view.w / 2), Math.round(view.h * .72));
  async function scored(n) {
    return until(Q + '.state().results.length >= ' + n, 'scored drop ' + n);
  }
  async function fiveStraight(firstSpin = false) {
    const patterns = [];
    for (let i = 0; i < 5; i++) {
      patterns.push(await nextDrop(i, firstSpin && !i ? { land: 0, vx: -7.5 } : 0));
      await tapDrop(); await scored(i + 1);
    }
    return patterns;
  }
  await p.goto('/', 0); await room();
  const initialStorage = await ev('Object.fromEntries(Object.entries(localStorage))');
  const view = await ev('({ w: innerWidth, h: innerHeight })');
  const titles = await ev(Q + '.titles()');
  const expected = (key, post) => titles.special[key].some((t) => post.includes(t));
  try {
    await hall();
    check(await ev('document.querySelector(".lumen-modal.on h2").textContent === "Nothing is crooked yet. Give it time."'), 'empty gallery can be opened and has its caption');
    await closePanel();
    await p.click('#btnArcade');
    await until('document.querySelector(".lumen-modal.on [data-daily=claw]")', 'daily tile');
    await p.click('.lumen-modal.on [data-daily=claw]');
    await until(phase('intro') + ' && document.querySelector(".claw-rule")', 'introduction');
    const rule = await ev('(() => { const s = document.querySelector(".claw-rule strong"), f = document.querySelector(".claw-finger"); return [s.textContent, +parseFloat(getComputedStyle(s).fontSize), f.textContent, getComputedStyle(f).animationName, matchMedia("(prefers-reduced-motion: reduce)").matches]; })()');
    check(rule[0] === 'Tap to drop. The claw does the rest. Badly.' && rule[1] >= 34 && rule[2] === '👆' && rule[3] === (rule[4] ? 'none' : 'claw-point'), 'three-second instruction has large text and the correct motion preference', rule);
    await p.shot('01-claw-instruction');
    await ev(Q + '.speed = 4; true');
    const patterns = [];
    patterns.push(await nextDrop(0, .55));
    const id = await ev(Q + '.state().cur');
    check(await ev(Q + '.state().hidden === ' + JSON.stringify(id) + ' && !document.querySelector(".claw-rule")'), 'the claw holds the real memory after the instruction');
    await ev(Q + '.speed = 1; true');
    await p.key(' ');
    await until(Q + '.state().results.length === 1 && (' + Q + '.speed = 0, true)', 'crooked landing');
    const pose = await ev(Q + '.state().poses[' + JSON.stringify(id) + ']');
    check(Math.abs(pose[3]) > .3 && (await ev(Q + '.state().results[0]')) < 70, 'real Space drop leans on the cubby divider', pose);
    await until('document.querySelector(".lumen-shout.on")', 'neatness caption');
    await p.shot('02-crooked-drop');
    await ev(Q + '.speed = 4; true');
    patterns.push(await nextDrop(1, 0)); await tapDrop(); await scored(2);
    check((await ev(Q + '.state().results[1]')) === 100, 'real stage tap drops a perfectly centred memory');
    patterns.push(await nextDrop(2, { land: 0, vx: -7.5 })); await tapDrop(); await scored(3);
    check(await ev(Q + '.state().flags.flip'), 'a high-spin drop lands upside down');
    patterns.push(await nextDrop(3, 1));
    for (let hit = 0; hit < 3; hit++) {
      if (hit) await nextDrop(3, 1);
      await tapDrop();
      await until(Q + '.state().bonks >= ' + (hit + 1) + ' || ' + Q + '.state().results.length >= 4', 'floor bounce ' + (hit + 1));
    }
    await scored(4);
    patterns.push(await nextDrop(4, { land: 0, vx: 7.5 })); await tapDrop(); await scored(5);
    const floorPost = await openCard(), grid = await ev(Q + '.grid()');
    check(expected('floor', floorPost), 'three floor bonks show the floor ending on the actual card', floorPost);
    check(grid === '🟨🟩🟧🟥🟧' && floorPost.includes(grid) && floorPost.includes('Daily #') && (await ev(L + '.daily.result("claw").grid')) === grid, 'daily card and stored grid distinguish lean, straight, upside down, floor and wall-facing drops', grid);
    check(await ev(L + '.stickers.has("claw-first") && ' + L + '.stickers.has("claw-flip") && ' + L + '.stickers.has("claw-bonk") && ' + L + '.active === null && !' + Q + '.state().hidden'), 'card saves the score and earned stickers, releases the held memory');
    await p.click('#recapClose');
    const saved = await ev(Q + '.state().poses');
    await p.goto('/', 0); await room();
    await until('Math.abs(' + Q + '.roll(' + JSON.stringify(id) + ')) > .3', 'saved roll after reload');
    check(await ev(Q + '.state().crooked === 4') && Object.keys(saved).length === 4, 'the four crooked memories persist, the straight memory is omitted');
    await ev(L + '.settings.set("cubbyGames", false); ' + L + '.settings.set("troublemakers", false); window.__orbitStats.goSection("pocket"); true');
    await until(L + '.looking() === "section"', 'pocket shelf');
    const opened = await ev('(() => { const it = ' + L + '.itemById(' + JSON.stringify(id) + '); ' + L + '.open(it.gi); return true; })()');
    check(opened && await until('Array.from(document.querySelectorAll(".lumen-say")).some(n => /stays crooked|claw is not sorry|It has plans|Still tilted/.test(n.textContent))', 'crooked memory speech'), 'opening the persisted crooked memory speaks its original sass');
    await ev('window.__orbitStats.goOverview(); true');
    await hall();
    const ranked = await ev(Q + '.fame()'), rows = await ev('Array.from(document.querySelectorAll("[data-claw=fame] li"), n => [n.dataset.id, n.querySelector("strong").textContent, n.querySelector("i").textContent])');
    check(rows.length === 4 && ranked.every((r, i) => r.id === rows[i][0] && r.title === rows[i][1] && rows[i][2].includes(r.pct + '%') && (i === 0 || r.pct <= ranked[i - 1].pct)), 'gallery ranks only crooked memories and shows their titles and percentages', rows);
    await p.shot('03-hall-of-fame');
    await p.click('.lumen-modal.on .lumen-actions .btn-main');
    await until(Q + '.tour()?.stops.length >= 1 && !document.querySelector(".lumen-modal") && document.querySelector(".lumen-say.on")', 'first tour stop');
    check(await ev('document.querySelector(".claw-tour").textContent.includes("#1") && Array.from(document.querySelectorAll(".lumen-say")).some(n => n.textContent.includes("#1")) && ' + L + '.stickers.has("claw-tour")'), 'first tour awards Gallery Opening and the ornament says its rank');
    await p.shot('04-crooked-tour');
    await ev(Q + '.tourSpeed = 3; true');
    await until('!' + Q + '.tour()', 'tour finishes');
    check(JSON.stringify(await ev(Q + '.tourStops()')) === JSON.stringify(ranked.map((r) => r.id)) && await ev('!' + L + '.cam.goal.on'), 'the camera visits every memory in order and releases afterwards');
    await hall(); await p.click('.lumen-modal.on .lumen-actions .btn-main');
    await until(Q + '.tour()?.stops.length', 'second tour');
    await p.key('Escape');
    check(await until('!' + Q + '.tour() && !' + L + '.locked() && !document.querySelector(".claw-tour")', 'Escape releases the tour'), 'Escape stops the tour and unlocks the room');
    await ev(Q + '.startTour(); true'); await until(Q + '.tour()?.stops.length', 'tap-to-stop tour');
    await p.tap(Math.round(view.w*.5), Math.round(view.h*.5));
    check(await until('!' + Q + '.tour() && !' + L + '.locked()', 'real tap releases the tour'), 'a real tap also stops the tour');
    if (rule[4]) check(await ev(Q + '.tourCut()'), 'reduced-motion tour snapped to the exact goal before rendering its stop');
    await hall(); await p.click('.lumen-modal.on .lumen-actions button:nth-child(2)');
    await until('document.querySelector(".lumen-modal.on h2")?.textContent === "Are you sure? They worked hard on those angles."', 'confirm straighten');
    check((await ev(Q + '.state().crooked')) === 4, 'opening the confirmation leaves every crooked pose intact');
    await p.click('.lumen-modal.on .lumen-actions button:nth-child(2)');
    await until('document.querySelector(".lumen-modal.on [data-claw=fame]")', 'cancel confirmation');
    check((await ev(Q + '.state().crooked')) === 4, 'cancelling keeps every pose');
    await p.click('.lumen-modal.on .lumen-actions button:nth-child(2)');
    await until('document.querySelector(".lumen-modal.on h2")?.textContent.startsWith("Are you sure?")', 'second confirmation');
    await p.click('.lumen-modal.on .lumen-actions .btn-main');
    await until('document.querySelector(".lumen-modal.on h2")?.textContent.startsWith("Nothing is crooked")', 'empty gallery');
    check(await ev(Q + '.state().crooked === 0 && ' + L + '.store.get("claw.poses", null) === null'), 'confirm clears the live and persisted poses');
    await closePanel();
    await ev(Q + '.speed = 8; ' + L + '.arcade.play("claw", { daily: true }); true');
    const repeat = await fiveStraight();
    const perfectPost = await openCard();
    check(JSON.stringify(repeat) === JSON.stringify(patterns), 'all five memory IDs, swing parameters and sampled trajectories repeat for the daily seed');
    check(expected('perfect', perfectPost) && perfectPost.includes('🟩🟩🟩🟩🟩'), 'five straight physical drops show the perfect ending');
    await p.click('#recapClose');
    await ev(L + '.arcade.play("claw"); true');
    await fiveStraight(true);
    const flipPost = await openCard();
    check(expected('flip', flipPost) && flipPost.includes('🟧🟩🟩🟩🟩'), 'an upside-down physical drop shows the flip ending and regular-round grid');
    const fit = await ev('(() => { const titles = ' + JSON.stringify([...titles.bands, ...Object.values(titles.special).flat(), 'I tried to play Butterfingers. The memories were out to lunch.']) + '; const result = []; const ctx = CanvasRenderingContext2D.prototype, orig = ctx.fillText; try { for (const title of titles) { const lines = []; ctx.fillText = function(t,x,y,...rest) { if (this.canvas.width === 1080 && this.canvas.height === 1350 && x === 72 && y >= 930 && y < 1010) lines.push(t); return orig.call(this,t,x,y,...rest); }; ' + L + '.cardCanvas({title, score: 50}); result.push({ n: lines.length, ok: lines.join(" ") === title }); } } finally { ctx.fillText = orig; } return result; })()');
    check(fit.length === 11 && fit.every((t) => t.ok && t.n <= 2), 'all eleven titles render in at most two complete lines on the real poster canvas', fit);
    await p.click('#recapClose');
  } finally {
    await ev(Q + '.straighten(); ' + L + '.arcade.quit(); const prior = ' + JSON.stringify(initialStorage) + '; for (const key of Object.keys(localStorage)) if (!(key in prior)) localStorage.removeItem(key); for (const [key,v] of Object.entries(prior)) localStorage.setItem(key,v); true');
  }
  await p.goto('/', 0); await room();
  check(await ev('!' + Q + '.state().crooked && !Object.keys(' + L + '.stickers.all()).some(k=>k.startsWith("claw-")) && !' + L + '.daily.result("claw")'), 'QA leaves no saved crooked poses, stickers or daily result');
};
