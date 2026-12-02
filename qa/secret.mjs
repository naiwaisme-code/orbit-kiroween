// Collect by the normal sticker API, tap the real key and observe the actual scene and drawing hooks.
import { cabinetQA } from './stickers.mjs';

export default async function secret(p) {
  const { q, check, until, load, saveOriginal, cleanFixture, restore, shot, button, aim, tapItem } = cabinetQA(p);
  const original = await saveOriginal();
  const key = 'prop-key', mitten = 'prop-mitten';
  const waiting = 'Not yet. I need 12 stickers. Do not ask why. I do not know why. (8/12)';
  const ready = 'I feel... useful?';
  const keyAfter = 'The key to something, actually.';
  const mittenAfter = 'We are a pair now. Please stop calling us lone.';
  const state = () => q(L => L.qa.secret.state());
  const countLine = words => q((L, words) => window.cabinetTrace.lines.filter(s => s === words).length, words);
  const awardRange = (first, last) => q((L, first, last) => {
    for (let i = first; i <= last; i++) L.stickers.award('qa-secret-' + i, { name: 'Little Star ' + i, emoji: '🌟', color: '#FBCF78', from: 'Cabinet QA' });
    return L.stickers.count();
  }, first, last);
  const memory = id => q((L, id) => L.looking() === 'item' && L.item(window.__orbit.STATE.item)?.data.id === id, id);
  const returnHome = async id => {
    await q(L => { window.__orbitStats.goOverview(); L.cam.release(); });
    check(await until(() => q((L, id) => L.looking() === 'overview' && (L.itemById(id)?.take || 0) < 0.03 && L.calm(), id)), 'returned the ' + id + ' memory to its cubby');
  };
  const active = () => q(L => L.qa.secret.state().active && L.locked('secret') && !L.qa.micro.state().active);
  async function at(t) {
    await q((L, t) => L.qa.secret.holdAt(t), t);
    return check(await until(async () => { const s = await state(); return s.active && s.t === t && s.key && s; }), 'scene reached and held at ' + t + ' seconds');
  }
  const finish = () => until(() => q(L => !L.qa.secret.state().active && !L.locked('secret') && L.store.get('secret.open', false) && !document.querySelector('.secret-input')));
  const awardOnce = () => q(L => {
    const a = L.stickers.all().reunited;
    return a?.name === 'Reunited' && a.emoji === '🧤' && a.color === '#FF8FB4' && window.cabinetTrace.awards.filter(a => a.id === 'reunited').length === 1 && L.qa.secret.state().awards === 1;
  });
  try {
    await cleanFixture();
    const reduced = await q(L => L.reduced());
    check(await awardRange(1, 7) === 7, 'seven stickers earned through the sticker API');
    await q(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    check(!(await state()).keyhole, 'seven stickers leave the cabinet plinth bare');
    check(await awardRange(8, 8) === 8, 'eighth sticker earned');
    check(await until(async () => (await state()).keyhole), 'eighth sticker draws the brass keyhole');
    await q(L => {
      const [x,y] = L.qa.secret.state().hole;
      L.cam.set(x, y + 0.16, L.phone() ? 5.7 : 5.0, 0, 0.05); L.cam.snap();
    });
    check(await until(() => q(L => {
      const s = L.toScreen(...L.qa.secret.state().hole);
      return L.qa.secret.state().keyhole && s.ok && s.x > innerWidth * .25 && s.x < innerWidth * .75 && s.y > innerHeight * .25 && s.y < innerHeight * .75 && document.elementFromPoint(s.x,s.y)?.id === 'stage';
    })), 'visible brass keyhole sits on the front of the cabinet');
    await until(() => q(() => !document.querySelector('.lumen-slap:not(.off)')));
    await shot('secret-keyhole');

    await tapItem(key, () => q(L => L.qa.micro.state().active && L.locked('micro') && !L.qa.secret.state().active));
    check(await until(async () => await countLine(waiting) === 1), 'the eight-sticker key says the exact waiting line and starts its own cubby game');
    await p.key('Escape');
    check(await until(() => q(L => !L.qa.micro.state().active && !L.locked('micro') && L.calm())), 'Escape leaves the key cubby game');
    await q(L => L.settings.set('cubbyGames',false));
    await tapItem(key, () => memory(key));
    check(await countLine(waiting) === 1, 'the second pre-unlock key tap opens its normal memory without repeating the line');
    await returnHome(key);

    check(await awardRange(9, 12) === 12, 'twelve stickers earned');
    await aim('item',key);
    check(await until(async () => (await state()).glow && (await state()).ready && await countLine(ready) === 1), 'the on-screen key says its ready line once');
    // Arm the observation on a rendered frame so a slow input command cannot miss the two-turn key.
    await q((L, reduced) => {
      let armed = true;
      L.on('shelf', () => {
        if (armed && L.qa.secret.state().active) { armed = false; L.qa.secret.holdAt(reduced ? 1.4 : 2.45); }
      }, 'always');
    }, reduced);
    await tapItem(key, active);
    if (!reduced) {
      const turn = await at(2.45);
      check(turn.ticks === 1 && !turn.coin && !turn.drawer && Math.hypot(...turn.key.map((v,i)=>v-turn.hole[i])) < .32 && !turn.opened, 'the key is turning at the closed brass lock after its first tick');
      await shot('secret-key-turning');
    } else {
      await at(1.4);
      check(await q(() => { const node=document.querySelector('.secret-fade'); return node && Number(getComputedStyle(node).opacity)>0 && Number(getComputedStyle(node).opacity)<1; }), 'the real closed cabinet fades into the open reduced-motion drawer');
      const still = await at(1.9);
      check(still.still && still.drawer === 1 && still.mittens === 2, 'reduced motion reveals a stationary open drawer with both mittens');
    }
    const reunion = await at(5.3);
    check(reunion.ticks === 2 && reunion.coin && reunion.drawer > .99 && reunion.mittens === 2 && reunion.opened, 'two turns sound twice, then the drawer opens with the two mittens');
    check(await until(() => q(() => {
      const v = document.querySelector('.secret-verdict.on');
      return v && !v.hidden && Number(getComputedStyle(v).opacity) > .8 && v.querySelector('span').textContent === 'REUNITED' && v.querySelector('em').textContent === 'The key opened something. Everyone is as surprised as you are.';
    })), 'both lines of the reunion are on screen');
    check(await awardOnce(), 'the exact pink Reunited sticker is issued once');
    if (reduced) {
      const a = [reunion.key, reunion.drawer, reunion.mittens];
      const b = await at(5.75);
      check(b.still && JSON.stringify(a) === JSON.stringify([b.key,b.drawer,b.mittens]), 'advancing the reduced-motion scene keeps the key and both mittens still');
      await shot('secret-reduced-still');
    } else await shot('secret-drawer-reunion');
    await q(L => L.qa.secret.speed(5));
    check(await finish(), 'drawer closes and the scene releases its input lock');
    await aim('item',mitten,6.5);
    check(await until(async () => (await state()).pairDrawn === 2), 'the permanent cubby draw hook renders both mittens');
    await shot('secret-mitten-pair');
    check(await awardOnce() && await countLine(ready) === 1, 'finishing keeps one reward and one ready line');

    const oldDocument = await q(() => performance.timeOrigin), freshDocument = await load();
    check(freshDocument !== oldDocument, 'a real navigation creates a new document');
    await aim('item',mitten,6.5);
    check(await until(() => q(L => {
      const s = L.qa.secret.state();
      return s.opened && !s.ready && !s.glow && !s.active && s.pairDrawn === 2 && L.store.get('secret.open') === true && L.stickers.has('reunited') && !window.cabinetTrace.awards.length;
    })), 'reloading keeps both mittens, removes the ready glow and issues no new sticker');
    await q(L => L.settings.set('cubbyGames',false));
    for (const [id, words] of [[key,keyAfter],[mitten,mittenAfter]]) {
      await tapItem(id, () => memory(id));
      check(await until(async () => await countLine(words) === 1), 'opened memory says ' + words);
      await returnHome(id); await tapItem(id, () => memory(id));
      check(await countLine(words) === 1, 'second tap keeps the ' + id + ' line once per visit');
      await returnHome(id);
    }
    for (const skip of ['Escape','tap']) {
      await q(L => L.qa.secret.reset());
      await tapItem(key, active);
      if (skip === 'Escape') await p.key('Escape'); else await button('.secret-input');
      check(await finish(), skip + ' skips the scene and keeps its ending');
      check(await q(L => L.stickers.has('reunited') && !window.cabinetTrace.awards.length && L.qa.secret.state().awards === 0), skip + ' skips without issuing the earned sticker again');
    }
  } finally { await restore(original); }
}
