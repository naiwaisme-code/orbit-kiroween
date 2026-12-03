// A real Dust Night ending dirties the live room. Stage taps, rubs and reloads exercise its normal entry points.
import { dustRoomQA } from './td.mjs';

export default async function springCleaning(p) {
  const { q, until, check, boot, button, aim, tapItem, frame, restore } = dustRoomQA(p);
  const saved = await boot();
  const view = await q(L => ({ w: innerWidth, h: innerHeight, cols: window.__orbit.WORLD.shelf.cols, phone: L.phone(), reduced: L.reduced() }));
  const state = () => q(L => L.qa.clean.state());
  const memory = id => q((L, id) => L.looking() === 'item' && L.item(window.__orbit.STATE.item)?.data.id === id && !L.locked('clean'), id);
  const back = async () => {
    await q(L => { if (L.looking() === 'item') L.back(); L.cam.release(); });
    await until(() => q(L => L.calm() && L.looking() === 'overview' && L.items().every(it => it.take < .01)), 20000);
  };
  const start = async id => {
    const ok = await tapItem(id, () => q((L, id) => L.qa.clean.state().id === id && L.locked('clean'), id));
    check(ok, 'a real shelf tap starts cleaning ' + id);
  };
  const board = async () => {
    let previous;
    return until(async () => {
      await frame();
      const s = await state(), r = s.rect;
      const hit = r && await q((_, r) => document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2)?.matches('.lumen-clean-in'), r);
      const settled = s.phase === 'play' && hit && previous && Math.abs(previous.w - r.w) < 1 && Math.abs(previous.x - r.x) < 2 && Math.abs(previous.y - r.y) < 2;
      previous = r; return settled && r;
    });
  };
  const setupCapture = () => q(L => {
    const t = window.dustQA; t.stickers = []; t.dustFreeToasts = 0; t.shouts = []; t.rules = []; t.bubbles = []; t.squeaks = 0; t.maxSparkles = 0;
    L.on('sticker', (id, fresh) => { if (id === 'spring-clean') t.stickers.push(fresh); }, 'always');
    const original = L.sfx;
    L.sfx = name => { if (name === 'squeak') t.squeaks++; return original(name); };
    L.on('frame', () => { t.maxSparkles = Math.max(t.maxSparkles, L.qa.clean.state().sparkles); }, 'always');
    new MutationObserver(records => {
      for (const r of records) for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches('.lumen-slap:not(.again)') && n.querySelector('.lumen-sticker')?.textContent === '🧽Dust-Free Certified' &&
            n.querySelector('em')?.textContent === 'New sticker') t.dustFreeToasts++;
        if (n.matches('.lumen-shout')) t.shouts.push(n.textContent);
        if (n.matches('.lumen-clean-rule, .lumen-rule')) t.rules.push(n.textContent);
        if (n.matches('.lumen-say')) t.bubbles.push(n.textContent);
      }
    }).observe(L.layer(), { childList: true, subtree: true });
  });
  const rub = async (id, evidence) => {
    const r = check(await board(), 'the cleaning surface is visible and settled for ' + id);
    // The observer retains the insertion even if the toast finishes animating between slow frames.
    const stickerShot = evidence && until(() => q(() => window.dustQA.dustFreeToasts > 0), 90000).then(async added => {
      if (added) { await p.sleep(250); await p.shot('dust-free-sticker'); }
    });
    for (const [i, v] of [.1, .28, .47, .65, .83, .95].entries()) {
      if (!(await state()).active || (await state()).phase === 'done') break;
      const from = i % 2 ? .95 : .05, to = 1 - from;
      const inspect = i === 1 && evidence ? async () => {
        const s = await state(), visible = await q(() => document.querySelector('.lumen-clean-bar b').textContent);
        check(s.pct > 15 && s.pct < 90 && visible === s.pct + '%', 'real drags wipe visible tracks and raise the progress percentage', s.pct);
        await p.shot('mid-rub');
      } : undefined;
      await p.drag(r.x + from * r.w, r.y + v * r.h, r.x + to * r.w, r.y + v * r.h, 6, inspect);
    }
    check(await until(() => q((L, id) => L.qa.clean.get(id) === 0 && window.dustQA.shouts.includes('Spotless. Suspiciously.'), id)), 'finishing reveals the spotless verdict');
    if (evidence) {
      check(await until(() => q(L => window.dustQA.dustFreeToasts === 1 && L.stickers.has('spring-clean'))), 'the first clean adds the Dust-Free Certified toast and saves its sticker');
      await stickerShot;
    }
    check(await until(() => memory(id)), 'cleaning opens the correct memory and releases the lock');
    check(await q((L, id) => L.qa.clean.get(id) === 0 && !(id in L.store.get('clean.dust', {})), id), 'the cleaned item is removed from persistent dust');
  };
  try {
    await setupCapture();
    await q(L => L.settings.set('cubbyGames', true));
    check(await q(L => !Object.keys(L.qa.clean.all()).length), 'a fresh room starts with clean ornaments');
    await q(L => {
      L.arcade.play('td'); const td = L.qa.td; td.mode('short'); td.skipToWave(1);
      td.bite('prop-key', 1); td.bite('prop-mug', .55);
      td.lose();
    });
    await until(() => q(() => document.querySelector('#recapDialog[open] img')?.complete), 25000);
    await q(() => document.querySelector('#recapDialog').close());
    check(await until(() => q(L => L.qa.clean.get('prop-key') === 1 && L.qa.clean.get('prop-mug') === .55 && L.store.get('clean.dust', {})['prop-mug'] === .55)), 'a Dust Night loss leaves both eaten and partially bitten ornaments dusty');
    await aim('prop-mug');
    check(await until(() => q(() => window.dustQA.bubbles.some(s => s.includes('I am not dusty. I am vintage.')))), 'the dusty Hi3D mug speaks when it returns to the room');
    await p.shot('dusty-cubbies');
    await start('prop-key');
    check(await q(L => !L.qa.micro.state().active && !L.qa.micro.played('prop-key')), 'cleaning takes the dusty game cubby before its cubby game');
    check(await until(() => q(() => window.dustQA.rules.some(s => s.includes('Rub it clean!') && s.includes('It has been a long night.')))), 'the splash gives the rub instruction and the long-night subtitle');
    await rub('prop-key', true);
    check(await q(() => window.dustQA.squeaks > 1), 'rubbing triggers the squeak sound');
    const sparkles = await q(() => window.dustQA.maxSparkles);
    check(view.reduced ? sparkles === 0 : sparkles > 0, view.reduced ? 'reduced motion uses a fade without sparkle particles' : 'pastel sparkles appear while rubbing', sparkles);
    await back();
    check(await tapItem('prop-key', () => q(L => L.qa.micro.state().active)), 'the next real tap starts the deferred cubby game');
    await p.key('Escape'); await until(() => q(L => !L.locked('micro'))); await back();
    await start('prop-mug');
    check(await board(), 'the skip control follows the settled cleaning surface');
    check((await button('.lumen-clean-skip')).h >= 44, 'the leave-it-dusty link has a 44 px tap target');
    check(await until(() => memory('prop-mug')), 'leaving it dusty opens the right memory');
    check(await q(L => L.qa.clean.get('prop-mug') === .55), 'leaving the dust keeps its exact amount');
    await boot(); await setupCapture();
    check(await q(L => L.qa.clean.get('prop-mug') === .55 && L.qa.clean.get('prop-key') === 0 && L.stickers.has('spring-clean')), 'dust, a full clean and its sticker survive a reload');
    await start('prop-mug'); await p.key('Escape');
    check(await until(() => q(L => !L.qa.clean.state().active && !L.locked('clean') && L.qa.clean.get('prop-mug') === .55)), 'Escape releases the cleaning lock and preserves the dust');
    await start('prop-mug');
    await p.resize(view.phone ? 1024 : 390, view.phone ? 720 : 844, !view.phone);
    check(await until(() => q(L => !L.locked('clean') && !L.qa.clean.state().active && L.qa.clean.get('prop-mug') === .55)), 'a real shelf rebuild aborts cleaning and preserves the dust');
    await p.resize(view.w, view.h, view.phone);
    check(await until(() => q((L, view) => {
      const { R, WORLD } = window.__orbit;
      return R.cssW === view.w && R.cssH === view.h && WORLD.shelf.cols === view.cols && L.calm();
    }, view)), 'the renderer rebuilds the original shelf layout before the next tap');
    await start('prop-mug'); await q(() => window.__orbitStats.setScene('galaxy'));
    check(await until(() => q(L => !L.locked('clean') && !L.qa.clean.state().active)), 'switching scenes releases the cleaning lock');
    await q(() => window.__orbitStats.setScene('shelf')); await until(() => q(L => L.calm()));
    const plain = await q(L => L.itemCells().find(c => !L.qa.micro.marked().includes(c.it.data.id)).it.data.id);
    check(await tapItem(plain, () => memory(plain)), 'a clean, unmarked cubby opens its memory directly');
    await back(); await start('prop-mug');
    await rub('prop-mug', false);
    check(await q(L => window.dustQA.dustFreeToasts === 0 && window.dustQA.stickers.length === 0 && L.stickers.has('spring-clean')), 'a later full clean keeps the sticker and awards it only once');
  } finally { await restore(saved); }
}
