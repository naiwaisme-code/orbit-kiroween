import { roomQA } from './photo.mjs';
export default async function nightDoor(p) {
  const { q, wait, frame, check, boot, button, tap, restore } = roomQA(p);
  const original = await boot();
  const state = () => q(L => L.qa.visitors.state());
  const panel = () => q(() => document.querySelector('.lumen-modal.on .lumen-title')?.textContent);
  const close = async () => {
    await button('.lumen-modal.on .lumen-x');
    await wait(() => q(L => L.calm()));
  };
  const aim = async (id = '') => {
    await q((L, id) => {
      const c = id ? L.itemById(id).cell : L.cells('decor')[0], fit = L.cam.fitShelf();
      L.cam.set(c.cx, c.yf + L.SH.H * .48, Math.min(6.2, fit.dist * .7));
      L.cam.snap();
    }, id);
    return () => q((L, id) => {
      const c = id ? L.itemById(id).cell : L.cells('decor')[0], r = L.cellRect(c);
      if (!r) return null;
      for (const frac of [.49, .63, .36]) {
        const x = r.x + r.w * .53, y = r.y + r.h * frac, node = document.elementFromPoint(x, y), hit = L.groundAt(x, y);
        if (node?.matches('#stage') && hit && hit[0] > c.x0 && hit[0] < c.x0 + c.w && hit[1] > c.yf && hit[1] < c.yf + L.SH.H) return { x, y };
      }
      return null;
    }, id);
  };
  const doorTap = async (accepted, label) => check(await tap(await aim(), accepted, label), label);
  const matView = async () => {
    await q(L => {
      const c = L.cells('decor')[0];
      L.cam.set(c.cx, c.yf + .50, 5.4, -.10, .32);
      L.cam.snap();
    });
    await wait(() => q(() => Math.abs(window.__orbit.SC.pitch - .32) < .015));
    await frame();
  };
  const note = () => q(() => document.querySelector('.night-letter p')?.textContent);
  const offer = async id => {
    await doorTap(async () => (await panel()) === 'Leave something in the bowl', 'a real door tap opens the offering choice');
    const n = await q(() => document.querySelectorAll('.night-offerings .lumen-choice').length);
    check(n === 8, 'the bowl offers eight pictured choices', n);
    await button('.night-offerings .lumen-choice', id);
    await wait(() => q(L => !!L.qa.visitors.state().bowl));
  };
  const selectTime = async (kind, visitor, offering) => {
    const left = await q((L, kind, visitor, offering) => {
      const v = L.qa.visitors;
      if (!v.force(visitor, offering)) throw Error('illegal pairing');
      const stamp = v.state().bowl.leftAt;
      for (let i = 0; i < 4000; i++) {
        const target = stamp - 7 * 3600000 - i, r = L.rng(L.hash(String(target)));
        r();
        const roll = r();
        if ((kind === 'rare' && roll < .1) || (kind === 'general' && roll >= .1 && roll < .4) || (kind === 'own' && roll >= .4)) {
          v.timeTravel((stamp - target) / 3600000);
          return target;
        }
      }
    }, kind, visitor, offering);
    check(Number.isFinite(left), kind + ' is reached through an ordinary elapsed offering');
    await boot();
    return (await state()).note;
  };
  try {
    const s = await state();
    check(s.drawn && s.sign === 'VISITORS WELCOME (AT NIGHT)' && await q(L => {
      const c = L.cells('decor')[0], s = L.qa.visitors.state().coords;
      return c.r === s.row && c.c === s.col;
    }), 'the Night Door replaces the first decor cubby');
    check(s.allNotes === 30 && s.offerings.length === 8, 'thirty notes and eight offerings are available');
    await aim();
    await frame();
    await p.shot('night-door');
    await offer('Sock');
    const planted = (await state()).bowl;
    check(planted.offering === 'sock' && Math.abs(Date.now() - planted.leftAt) < 10000, 'a real sock choice stores its offering and real timestamp');
    check(await wait(() => q(() => [...document.querySelectorAll('.lumen-say')].some(n => n.textContent.includes('Now close the page. Visitors are shy.')))), 'the new offering gives the shy-visitors line');
    await wait(() => q(() => ![...document.querySelectorAll('.lumen-say.on')].some(n => n.textContent.includes('Visitors are shy.'))));
    await matView();
    await p.shot('sock-in-bowl');
    await boot();
    check((await state()).bowl?.leftAt === planted.leftAt, 'the same offering survives a reload');
    await doorTap(() => q(() => [...document.querySelectorAll('.lumen-say')].some(n => n.textContent.includes('Nobody yet. Visitors come when you are not looking. For about six hours.'))), 'a real early tap gives the full six-hour message');
    await q(L => L.qa.visitors.timeTravel(5.95));
    await boot();
    check((await state()).bowl?.offering === 'sock' && !(await state()).note, 'less than six hours leaves the bowl untouched');
    await q(L => L.qa.visitors.timeTravel(1.05));
    await boot();
    const visit = (await state()).note;
    check(visit && ['hedgehog', 'raccoon'].includes(visit.visitor) && visit.noteId === visit.visitor + '/sock' && !(await state()).bowl, 'seven offline hours create an offering-specific first note from a legal visitor', visit);
    check((await state()).prints.visitor === visit.visitor && (await state()).printsLevel === 1, 'the unopened note has the visitor’s tracks');
    await boot();
    check(JSON.stringify((await state()).note) === JSON.stringify(visit), 'another reload preserves the visitor, signature and note');
    await matView();
    await p.shot('prints-and-folded-note');
    await doorTap(note, 'a real tap unfolds the note');
    check(await q((L, v) => document.querySelector('.night-seal').getAttribute('aria-label').includes(v), visit.visitor), 'the lined letter bears the actual visitor’s seal');
    check((await note()).includes(visit.visitor === 'hedgehog' ? 'Slept in the sock.' : 'Took the sock.'), 'the letter carries the final authored sock text');
    await p.shot('open-note');
    const opened = await state();
    check(!opened.note && !opened.bowl && opened.notes.length === 1 && opened.seen.includes(visit.noteId) && opened.prints.readAt > 0 && opened.printsLevel > 0, 'opening empties the bowl, keeps the note and starts the one-minute fade');
    const fade = await q(L => {
      const clock = Date.now, start = L.qa.visitors.state().prints.readAt;
      try { return [30000, 60000].map(ms => { Date.now = () => start + ms; return L.qa.visitors.state().printsLevel; }); }
      finally { Date.now = clock; }
    });
    check(fade[0] === .5 && fade[1] === 0, 'the read tracks fade halfway at 30 seconds and vanish at one minute', fade);
    check(await q((L, v) => L.stickers.has('night-visitor-' + v) && window.roomInput.award.some(([id, fresh]) => id === 'night-visitor-' + v && fresh), visit.visitor), 'the first visit of this kind awards its sticker');
    await close();
    await button('#btnArcade');
    check(await wait(() => q(() => document.querySelector('.night-log strong')?.textContent === 'Night visitors · 1/8')), 'the arcade row counts the visitor');
    await button('.night-log');
    check(await wait(() => q(() => document.querySelectorAll('.night-kept').length === 1)), 'the arcade opens the kept note');
    await close();
    const general = await selectTime('general', 'snail', 'sugar');
    check(/^snail\/general/.test(general.noteId), 'the seeded general branch delivers a snail general note', general.noteId);
    await doorTap(note, 'the ordinary door opens the general letter');
    await close();
    const general2 = await selectTime('general', 'snail', 'sugar');
    check(/^snail\/general/.test(general2.noteId) && general2.noteId !== general.noteId, 'the snail prioritises its other unread general letter', general2.noteId);
    await doorTap(note, 'the other snail letter can be read');
    await close();
    const rare = await selectTime('rare', 'moth', 'hat');
    check(rare.visitor === 'moth' && rare.noteId.startsWith('rare/'), 'a seeded rare note retains the actual visitor', rare);
    await doorTap(note, 'the ordinary door opens the rare letter');
    check(await q(() => document.querySelector('.night-seal').textContent === '🦋') && /— (everyone|the visitors)$/.test(await note()), 'the rare letter has a moth seal and its own rare signature');
    await close();
    const rare2 = await selectTime('rare', 'raccoon', 'marble');
    check(rare2.noteId.startsWith('rare/') && rare2.noteId !== rare.noteId, 'the second rare letter is unseen first');
    await doorTap(note, 'the second rare note can be kept');
    await close();
    await button('#btnArcade');
    await button('.night-log');
    check(await q(() => document.querySelectorAll('.night-kept').length === 5 && document.querySelector('.night-kept span').textContent === '🦝'), 'the archive shows the newest real visitor first');
    await close();
    const plain = await q(L => L.itemCells().find(c => !L.qa.micro.marked().includes(c.it.data.id)).it.data.id);
    check(await tap(await aim(plain), () => q((L, id) => L.looking() === 'item' && L.item(window.__orbit.STATE.item).data.id === id, plain), plain), 'an ordinary item cubby opens its own memory');
    await q(L => {
      L.qa.visitors.reset();
      L.cam.release();
    });
    const end = await state();
    check(!end.bowl && !end.note && !end.prints && !end.notes.length && !end.seen.length, 'reset leaves no visitor state');
  } finally {
    await q(L => L.qa.visitors.reset());
    await restore(original);
  }
}
