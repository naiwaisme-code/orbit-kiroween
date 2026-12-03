// Decorations travel with a saved file: stickers, stickers stuck on the shelf and the opened secret drawer go into
// the exported HTML, are imported once when that file is opened, and a later removal stays removed after a reload.
// Also: the memory timeline keeps its scroll position, and the capsule machine has one Close and a "Turn the knob".
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export default async (p) => {
  const ev = p.eval, L = (expr) => ev(`(() => { const L = window.__lumen; return ${expr}; })()`);
  const until = async (expr, label, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return true; await p.sleep(150); } p.assert(false, label + ' (timeout)'); return false; };
  await p.goto('/', 6000);
  await ev(`(() => { const b = document.querySelector('#onboardSkip'); if (b) b.click(); return true; })()`);
  await p.sleep(1500);

  // ── the timeline remembers where you were ──
  await p.click('#btnTimeline');
  await until(`!document.querySelector('#timeline').hidden`, 'timeline opens');
  await ev(`(() => { const t = document.querySelector('#timeline'); t.scrollTop = Math.min(600, t.scrollHeight - t.clientHeight); t.dispatchEvent(new Event('scroll')); return true; })()`);
  await p.sleep(300);
  const top0 = await ev(`document.querySelector('#timeline').scrollTop`);
  await p.click('#btnTimeline');
  await until(`document.querySelector('#timeline').hidden`, 'timeline closes');
  await p.click('#btnTimeline');
  await until(`!document.querySelector('#timeline').hidden`, 'timeline opens again');
  await p.sleep(500);
  const top1 = await ev(`document.querySelector('#timeline').scrollTop`);
  p.assert(top0 > 100 && Math.abs(top1 - top0) < 4, 'the timeline reopens where the reader left it', top0 + ' → ' + top1);
  await p.click('#btnTimeline');
  await until(`document.querySelector('#timeline').hidden`, 'timeline closes');

  // ── the capsule machine on its own: one Close, a plain Turn button ──
  await L(`(() => { window.__orbitStats.goOverview(); L.open(L.items().find((it) => it.form === 'gacha').gi); return true; })()`);
  await until(`!!document.querySelector('#card .gift-object-btn')`, 'capsule card');
  await p.click('#card .gift-object-btn');
  await until(`!!document.querySelector('#gift .gacha-actions .lumen-gacha-turn')`, 'Turn the knob button');
  const g = await ev(`(() => { const vis = (n) => n && !n.hidden && getComputedStyle(n).display !== 'none'; const closes = [...document.querySelectorAll('#gift button')].filter((b) => vis(b) && /^Close$/.test(b.textContent.trim())); return { closes: closes.length, turn: vis(document.querySelector('.lumen-gacha-turn')) }; })()`);
  p.assert(g.closes === 1 && g.turn, 'the capsule machine shows one Close and a Turn the knob button', JSON.stringify(g));
  await p.click('.lumen-gacha-turn');
  await until(`!!document.querySelector('#gift .gacha-cap, #gift .gacha-card')`, 'a capsule drops');
  p.assert(true, 'Turn the knob drops a capsule');
  await p.shot('gacha');
  await ev(`(() => { const b = document.querySelector('#gift .gacha-actions .btn:not(.lumen-gacha-turn)'); if (b) b.click(); return true; })()`);
  await until(`document.querySelector('#gift').hidden`, 'capsule machine closes');

  // ── decorations go into the saved file ──
  await L(`(() => {
    L.stickers.award('qa-carry-a', { name: 'Carry A', emoji: '🧳', color: '#FF8FB4', from: 'QA' });
    L.stickers.award('qa-carry-b', { name: 'Carry B', emoji: '🎒', color: '#7BA7FF', from: 'QA' });
    L.store.set('stickers.placed', [{ id: 'qa-carry-a', on: { kind: 'item', id: 'prop-mug' }, u: 0.2, v: -0.1, rot: 0.1 }]);
    L.store.set('secret.open', true);
    return true; })()`);
  await ev('window.__blob=null;window.__dl=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download && this.href.startsWith("blob:")){window.__blob=fetch(this.href).then(r=>r.text());return}return window.__dl.call(this)};true');
  await p.click('#exportVisitor');
  await until('window.__blob !== null', 'visitor export');
  const pieces = await ev('window.__blob.then((t) => { const out = []; let i = 0; while (i < t.length) { let j = Math.min(t.length, i + 524288); if (j < t.length && /[\\uD800-\\uDBFF]/.test(t[j - 1])) j--; out.push(t.slice(i, j)); i = j; } window.__pieces = out; return out.length; })');
  let html = '';
  for (let k = 0; k < pieces; k++) html += await ev('window.__pieces[' + k + ']');
  await ev('HTMLAnchorElement.prototype.click=window.__dl;window.__pieces=null;true');
  const m = /<script type="application\/json" id="lumen-carry">([^<]*)</.exec(html);
  let carried = null; try { carried = m && JSON.parse(m[1]); } catch (e) { carried = null; }
  p.assert(!!carried && carried.v === 1 && carried.stickers['qa-carry-a'] && carried.placed.length === 1 && carried.secret === true, 'the saved file carries stickers, the placement and the open drawer', JSON.stringify(carried || null).slice(0, 200));
  // clean the serving origin's state again
  await L(`(() => { const all = L.stickers.all(); for (const k of ['qa-carry-a', 'qa-carry-b']) delete all[k]; L.store.set('stickers', all); L.store.del('stickers.placed'); L.store.del('secret.open'); return true; })()`);

  // ── the saved file imports them once; a removal survives the next reload ──
  const siteFlag = process.argv.indexOf('--site');
  const site = resolve(siteFlag >= 0 ? process.argv[siteFlag + 1] : 'site');
  const dir = await mkdtemp(join(site, 'carry-qa-')), file = join(dir, 'room.html');
  await writeFile(file, html);
  try {
    const url = pathToFileURL(file).href;
    await p.goto(url, 7000);
    await until(`!!window.__lumen`, 'saved file boots');
    const s1 = await L(`({ a: L.stickers.has('qa-carry-a'), b: L.stickers.has('qa-carry-b'), placed: (L.store.get('stickers.placed', []) || []).length, secret: !!L.store.get('secret.open', false) })`);
    p.assert(s1.a && s1.b && s1.placed === 1 && s1.secret, 'opening the saved file brings the stickers, the placement and the drawer', JSON.stringify(s1));
    await L(`(L.store.del('stickers.placed'), L.store.del('secret.open'), true)`);
    await p.goto(url, 7000);
    await until(`!!window.__lumen`, 'saved file boots again');
    const s2 = await L(`({ placed: (L.store.get('stickers.placed', []) || []).length, secret: !!L.store.get('secret.open', false) })`);
    p.assert(s2.placed === 0 && !s2.secret, 'a removal stays removed after reopening the file (imported once)', JSON.stringify(s2));
    await L(`(() => { const all = L.stickers.all(); for (const k of ['qa-carry-a', 'qa-carry-b']) delete all[k]; L.store.set('stickers', all); for (const k of Object.keys(localStorage)) if (/carry\\.in\\./.test(k)) localStorage.removeItem(k); return true; })()`);
  } finally { await unlink(file); await rmdir(dir); }
};
