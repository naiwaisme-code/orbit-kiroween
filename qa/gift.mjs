import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { resolve, join, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

// Exercise the unmodified gift pages, all challenge outcomes, and the browser's actual visitor export.
export default async (p) => {
  const ev = p.eval, Q = 'window.__lumen.qa.gift', state = () => ev(Q + '.state()');
  const until = async (expr, label, ms = 26000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await ev(expr)) return; await p.sleep(65); }
    const details = await ev('({stage:document.querySelector("#gift")?.dataset.stage,overlay:!document.querySelector("#gift")?.hidden,card:!document.querySelector("#card")?.hidden,mode:document.documentElement.dataset.orbitMode,button:[...document.querySelectorAll(".gift-object-btn")].map(n=>[n.closest("[id]")?.id,n.getBoundingClientRect().toJSON(),(()=>{const r=n.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML?.slice(0,150)})()])})');
    throw Error('Timed out: ' + label + ' ' + JSON.stringify(details) + ' ' + expr);
  };
  const tap = async (selector) => {
    const s = JSON.stringify(selector);
    await until('document.querySelector(' + s + ')', 'control ' + selector);
    await ev('document.querySelector(' + s + ').scrollIntoView({block:"nearest",behavior:"instant",container:"nearest"})');
    const pos = '(()=>{const n=document.querySelector(' + s + '),r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return r.width&&r.height&&n.contains(document.elementFromPoint(x,y))?{x,y}:null})()';
    try { await until(pos, 'visible control ' + selector); }
    catch (error) {
      const reason = await ev('(()=>{const n=document.querySelector(' + s + '),r=n.getBoundingClientRect(),above=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {box:r.toJSON(),above:above?.outerHTML.slice(0,220),open:[...document.querySelectorAll("dialog[open],.lumen-modal.on")].map(x=>x.id||x.textContent.slice(0,55))}})()');
      throw Error(error.message + ' ' + JSON.stringify(reason));
    }
    const xy = await ev(pos); await p.tap(xy.x, xy.y);
  };
  const setSpeed = (n) => ev(Q + '.speed(' + n + ')');
  const phase = (name) => until(Q + '.state()?.phase===' + JSON.stringify(name), name);
  const stopAt = async (condition, speed = 8) => {
    await ev(Q + '.speed(' + speed + ')');
    await until('(()=>{if(!(' + condition + '))return false;' + Q + '.speed(0);return true})()', condition);
  };
  const step = (v) => until('document.querySelector("#gift")?.hidden===false && document.querySelector("#gift").dataset.stage === ' + JSON.stringify(v), v);
  const skip = async () => { await tap('#gift .gift-skip'); await until('document.querySelector("#gift").hidden', 'close the gift'); };
  const unwrap = async (on) => {
    await step('wrap'); await tap('.wrap-opt'); await step('letter');
    await tap('.gift-open'); await tap('.gift-letter .gift-next'); await step('cake');
    await tap('.cake ~ .btn-row .btn'); await until('!document.querySelector(".cake-done").hidden', 'candles out');
    await tap('.cake-done .gift-next'); await step(on ? 'play' : 'gacha');
  };
  const start = async (kind) => {
    await ev(Q + '.force(' + JSON.stringify(kind) + ');' + Q + '.speed(0);window.__orbitQA.gift(true);true');
    await unwrap(true);
    const intro = await ev(Q + '.state().phase==="intro" && document.querySelector(".gp-splash b").textContent && document.querySelector(".gp-splash em").textContent==="3"');
    p.assert(intro, kind + ' starts with its icon and three-second instruction immediately before the last step');
  };
  const ready = async () => { await stopAt(Q + '.state().phase==="play"', 4); };
  const final = async (kind, won) => {
    const s = await state(), line = won ? 'You won your memories back.' : 'You lost, but it is a gift. Rules are rules.';
    p.assert(s.phase === 'done' && s.won === won && (await ev('document.querySelector(".gp-line").textContent')) === line, kind + ' shows its exact ' + (won ? 'win' : 'loss') + ' line');
    await tap('[data-gp=next]'); await step('gacha'); p.assert(true, kind + ' ' + (won ? 'win' : 'loss') + ' continues the actual unwrap to the capsule machine'); await skip();
  };
  const checkCard = async (won) => {
    const s = await state();
    const g = await ev('window.__orbitQA.content().settings.gift');
    const a = g.to.trim() || 'Someone', b = g.from.trim() || 'you';
    const expected = won ? a + ' won the memories back in ' + s.secs + ' s. ' + b + ' owes them a snack.' : a + ' lost and opened it anyway. Classic.';
    // Capture a native share/clipboard operation locally, without invoking an external share destination.
    await ev('Object.defineProperty(navigator,"share",{configurable:true,value:async d=>{window.__giftShare={text:d.text,type:d.files?.[0]?.type,size:d.files?.[0]?.size}}});Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>true});Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async t=>{window.__giftCopy=t}}});true');
    await tap('[data-gp=card]');
    await until('document.querySelector("#recapDialog[open] img")?.naturalWidth && document.querySelector(".lumen-post-preview")', 'poster and actions');
    const details = await ev('(()=>{const n=document.querySelector("#recapDialog img"),d=document.querySelector("#recapDialog a[download]");return {text:document.querySelector(".lumen-post-preview").textContent.split("\\n")[0],w:n.naturalWidth,h:n.naturalHeight,png:d.href.startsWith("data:image/png;base64,"),count:document.querySelectorAll(".lumen-card-row button").length}})()');
    p.assert(details.w === 1080 && details.h === 1350 && details.png && details.text === expected, 'actual PNG card and its text use the gift names and ' + (won ? 'winning time' : 'loss copy'), JSON.stringify({ ...details, text: expected }));
    if (won) await p.shot('gift-card-back');
    await tap('.lumen-card-row button:nth-child(2)'); await tap('.lumen-card-row button:nth-child(3)');
    p.assert(await ev('window.__giftCopy?.startsWith(' + JSON.stringify(expected) + ') && window.__giftShare?.text===' + JSON.stringify(expected) + ' && window.__giftShare.type==="image/png" && window.__giftShare.size>2500'), 'Copy text and native file sharing receive the same result');
    await tap('#recapDialog .dialog-close, #recapClose');
    await ev('delete navigator.share;delete navigator.canShare;delete navigator.clipboard;true');
  };

  await p.goto('/', 1000); await until('window.__orbitQA && window.__lumen?.qa.gift && document.querySelector("#btnArcade")', 'room boot');
  await ev('if(!document.querySelector("#onboard").hidden) document.querySelector("#onboardSkip").click();'+Q+'.clear();true');
  const phone = await ev('innerWidth < 700'), reduced = await ev('matchMedia("(prefers-reduced-motion: reduce)").matches');
  p.assert(await ev(Q + '.cardText({},true,5)==="Someone won the memories back in 5 s. you owes them a snack." && ' + Q + '.cardText({to:"  "},false,16)==="Someone lost and opened it anyway. Classic."'), 'missing and blank gift names use Someone and you');
  await tap('#btnArcade'); await until('document.querySelector(".lumen-modal.on [data-gift=play-toggle]")', 'arcade panel');
  p.assert(await ev('document.querySelector("[data-gift=play-row] strong").textContent === "Make them play for it" && document.querySelector("[data-gift=play-toggle]").getAttribute("aria-pressed")==="true"'), 'Make them play for it defaults on in the Arcade');
  await tap('[data-gift=play-toggle]'); p.assert(await ev('window.__lumen.store.get("gift.play")===false'), 'the actual switch persists Off');
  await tap('[data-gift=play-toggle]'); p.assert(await ev('window.__lumen.store.get("gift.play")===true'), 'the actual switch persists On');
  await tap('[data-gift=play-toggle]'); await tap('.lumen-modal .lumen-x'); await ev('window.__orbitQA.gift(true);true'); await unwrap(false);
  p.assert(true, 'Off goes directly from cake to the capsule machine'); await skip();
  await ev(Q + '.on(true);true');

  for (const won of [true, false]) {
    await start('boxes'); await ready();
    if (won) {
      await p.shot('gift-boxes-peek');
      const r = await ev('document.querySelector(".gp-box").getBoundingClientRect().height');
      p.assert(r >= 44, 'three physical box buttons meet the 44 px target');
    }
    if (reduced && won) {
      await stopAt('[...document.querySelectorAll(".gp-box")].some(n=>n.style.opacity && Number(n.style.opacity)<.95)', 1);
      p.assert(await ev('[...document.querySelectorAll(".gp-box")].every(n=>[20,50,80].includes(parseFloat(n.style.left)) && parseFloat(n.style.top)===60)'), 'reduced-motion boxes fade at fixed positions with no sliding or vertical arcs');
    }
    await stopAt(Q + '.state().info.phase==="pick"');
    const box = (await state()).info.boxes.find((b) => b.gift === won);
    if (won) await p.tap(box.x, box.y); else await p.key(String(box.slot + 1));
    await phase('done'); await checkCard(won); await final('boxes', won);
  }

  for (const won of [true, false]) {
    await start('catch'); await ready();
    const bounds = await ev('(()=>{const r=document.querySelector(".gp-field").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()');
    const bx = (await state()).info.bx; await p.key('ArrowRight'); await setSpeed(1);
    await until(Q + '.state().info.bx>' + (bx + .02), 'keyboard moves the basket');
    p.assert(true, 'arrow keys move the basket'); let inputs = 0, photographed = false;
    const limit = Date.now() + 50000;
    while (Date.now() < limit) {
      const s = await state(); if (s.phase === 'done') break;
      const good = s.info.cards.filter((c) => !c.bad && c.y < bounds.y + bounds.h * .94).sort((a, b) => b.y - a.y)[0];
      if (good) {
        const x = won ? good.x : bounds.x + (good.x > bounds.x + bounds.w / 2 ? .02 : .98) * bounds.w;
        await p.tap(x, bounds.y + bounds.h * .82); inputs++;
      }
      if (won && !photographed && s.info.caught >= 2 && reduced) p.assert(s.info.cards.every(c => c.vy === .42) && await ev('[...document.querySelectorAll(".gp-card")].every(n=>n.style.transform.includes("rotate(0deg)"))'), 'reduced-motion falling cards keep a constant speed and zero rotation');
      if (won && !photographed && s.info.caught >= 2) { await setSpeed(0); await p.shot('gift-catch'); photographed = true; await setSpeed(1); }
      await p.sleep(60);
    }
    const s = await state();
    p.assert(inputs > 0 && s.won === won && (won ? s.info.caught === 5 : s.left === 0), 'basket ' + (won ? 'catches five via pointer positioning' : 'times out after real dodges'), JSON.stringify({ inputs, caught: s.info.caught }));
    await final('catch', won);
  }
  for (const won of [true, false]) {
    await start('dust'); await ready(); await tap('.gp-blow');
    const after = await state(); p.assert(after.info.blows === 1 && after.info.cleared > 0, 'Blow clears real dust');
    await p.key(' '); p.assert((await state()).info.blows === 2, 'Space activates Blow');
    const r = after.info.rect;
    const pX = (n) => r.x + n * r.w, pY = (n) => r.y + n * r.h;
    await p.drag(pX(.05), pY(.18), pX(.95), pY(.18), 10, async () => {
      p.assert((await state()).info.cleared > after.info.cleared, 'dust clears while the pointer remains held');
      if (won) await p.shot('gift-dust-held');
    });
    if (won) {
      for (let row = 0; row < 13 && (await state()).phase === 'play'; row++) {
        const y = pY(.025 + row * .078); await p.drag(pX(row % 2 ? .97 : .03), y, pX(row % 2 ? .03 : .97), y, 10);
      }
    } else await stopAt(Q + '.state().phase==="done"', 20);
    await final('dust', won);
  }

  // Revisit the room before opening the physical item, independent of the six unwrap sessions.
  await p.goto('/', 1200); await until('window.__orbitQA && window.__lumen?.qa?.gift', 'gift corner room');
  await ev('window.__orbitStats.goOverview();window.__lumen.open(window.__lumen.items().find(it=>it.form==="giftbox").gi);'+Q+'.force("boxes");true');
  await tap('#card .gift-object-btn'); await step('play'); await stopAt(Q + '.state().info.phase==="pick"');
  const b = (await state()).info.boxes.find((v) => v.gift); await p.tap(b.x, b.y);
  p.assert(await ev('document.querySelector("[data-gp=next]").textContent === "Done" && document.querySelector("#gift .gift-preview-note")===null'), 'Gift Corner opens just the challenge with its own Done button');
  await tap('[data-gp=next]'); await until('document.querySelector("#gift").hidden', 'standalone done');
  await ev('window.__orbitStats.goOverview();true');
  const siteFlag = process.argv.indexOf('--site');
  const site = resolve(siteFlag >= 0 ? process.argv[siteFlag + 1] : 'site');
  const dir = await mkdtemp(join(site, 'gift-qa-')), file = join(dir, 'gift.html');
  let written = false;
  try {
    // Capture the visitor file produced by the page's own export button, keeping the HTML bytes intact.
    await ev('window.__giftBlob=null;window.__giftDownload=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download && this.href.startsWith("blob:")){window.__giftBlob=fetch(this.href).then(r=>r.text());return}return window.__giftDownload.call(this)};true');
    await p.click('#exportVisitor'); await until('window.__giftBlob !== null', 'visitor export');
    // One CDP message cannot carry the whole ~8 MB file on every Node version (the runner hangs above a few MB), so
    // read it in 512 KB pieces, never splitting a surrogate pair.
    const pieces = await ev('window.__giftBlob.then((t) => { const out = []; let i = 0; while (i < t.length) { let j = Math.min(t.length, i + 524288); if (j < t.length && /[\\uD800-\\uDBFF]/.test(t[j - 1])) j--; out.push(t.slice(i, j)); i = j; } window.__giftPieces = out; return out.length; })');
    let html = '';
    for (let k = 0; k < pieces; k++) html += await ev('window.__giftPieces[' + k + ']');
    await ev('HTMLAnchorElement.prototype.click=window.__giftDownload;window.__giftPieces=null;true');
    await writeFile(file, html); written = true;
    for (const [mode, url] of [['public gift link', '/' + basename(dir) + '/gift.html'], ['offline gift', pathToFileURL(file).href]]) {
      await p.goto(url, 1200); await step('wrap');
      await ev(Q + '.on(false);for(const k of Object.keys(sessionStorage))if(k.endsWith(".giftOpened"))sessionStorage.removeItem(k);true'); await p.goto(url, 1200);
      await unwrap(false);
      p.assert(await ev('document.documentElement.dataset.orbitMode==="visitor" && !document.querySelector(".gift-play") && location.protocol===' + JSON.stringify(mode === 'offline gift' ? 'file:' : 'http:')), mode + ' opens automatically with Off and follows the original four stages');
      await skip(); await ev(Q + '.clear();true');
    }
  } finally { if (written) await unlink(file); await rmdir(dir); }
  p.log(phone ? '390 px phone gift flow' : 'desktop gift flow');
};
