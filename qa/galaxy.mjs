// Run this step on desktop and on a 390 x 844 mobile viewport. All input coordinates are CSS pixels.
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// Read the saved JPEG with macOS Vision. Its fast local recognizer also runs on hosts without
// a neural accelerator. Enlarging in memory helps with the small type in desktop captures.
export async function readDemoPhoto(file, expectedName) {
  const program = `ObjC.import('Foundation'); ObjC.import('Vision'); ObjC.import('CoreImage'); ObjC.import('CoreGraphics');
    function run(args) {
      const image = $.CIImage.imageWithContentsOfURL($.NSURL.fileURLWithPath(args[0]));
      const normalize = text => text.toLowerCase().replace(/×/g, 'x').replace(/[^a-z0-9]/g, '');
      const result = { coach: false, x2: false, name: false };
      for (const scale of [1, 3]) {
        const request = $.VNRecognizeTextRequest.alloc.init;
        request.recognitionLevel = 1;
        request.usesLanguageCorrection = false;
        request.recognitionLanguages = $.NSArray.arrayWithObject('en-US');
        const surface = image.imageByApplyingTransform($.CGAffineTransformMakeScale(scale, scale));
        const reader = $.VNImageRequestHandler.alloc.initWithCIImageOptions(surface, $.NSDictionary.dictionary);
        if (!reader.performRequestsError($.NSArray.arrayWithObject(request), null)) throw Error('Vision could not read the saved JPEG');
        const lines = [];
        for (let i = 0; i < request.results.count; i++) lines.push(request.results.objectAtIndex(i).topCandidates(1).firstObject.string.js);
        const text = normalize(lines.join(' '));
        result.coach = result.coach || text.includes(normalize('Drag one onto another'));
        result.x2 = result.x2 || lines.some(line => normalize(line) === 'x2');
        result.name = result.name || text.includes(normalize(args[1]));
        if (result.coach && result.x2 && result.name) break;
      }
      return JSON.stringify(result);
    }`;
  const { stdout } = await promisify(execFile)('/usr/bin/osascript', ['-l', 'JavaScript', '-e', program, file, expectedName], { timeout: 15000 });
  return JSON.parse(stdout);
}

export default async function galaxy(p) {
  const q = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen, window.__lumen.qa.galaxy, window.__orbit, window.galaxyProbe, ...' + JSON.stringify(args) + ')');
  const state = () => q((L, G) => G.state());
  const until = async (test, ms = 15000) => {
    const end = Date.now() + ms;
    do { const found = await test(); if (found) return found; await p.sleep(45); } while (Date.now() < end);
    return null;
  };
  function check(value, label, detail = '') {
    if (!p.assert(value, label, typeof detail === 'string' ? detail : JSON.stringify(detail))) throw Error(label);
    return value;
  }
  async function shot(name) {
    const file = await p.shot(name), bytes = await readFile(file);
    check(bytes.length > 1024 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-1) === 0xd9, 'saved JPEG ' + name);
    return file;
  }
  let visit = 0;
  async function openDocument() {
    const search = '?galaxy-qa=' + ++visit;
    await p.goto('/' + search + '#shelf', 0);
    check(await until(() => p.eval(`location.search === ${JSON.stringify(search)} && !!window.__orbit?.R.ok && !!window.__lumen?.qa?.galaxy && window.__orbitStats?.scene() === 'shelf' && document.querySelector('#loader')?.classList.contains('done')`)), 'fresh document ready for galaxy visit ' + visit);
    await q(installProbe);
    return q(() => performance.timeOrigin);
  }
  async function enter(section) {
    await q((L, G, O, P, section) => {
      G.speed(0); window.__orbitStats.setScene('galaxy');
      if (section) window.__orbitStats.goSection(section);
    }, section);
    check(await until(() => q((L, G, O, P) => P.scene === 'galaxy' && P.cameraReady() && P.points().length > 1)), 'galaxy camera settled over interactive bubbles');
  }
  const speed = n => q((L, G, O, P, n) => G.speed(n), n);
  const sessionKey = 'lumen.galaxy.demo';
  const emptyGroups = () => until(() => q((L, G) => !G.state().groups.length && !G.state().gone.length));
  const groups = () => q((L, G) => G.state().groups);
  const setSection = async (id) => {
    await q((L, G, O, P, id) => window.__orbitStats.goSection(id), id);
    check(await until(() => q((L, G, O, P) => O.STATE.mode === 'section' && P.cameraReady())), 'section camera settled');
  };
  async function undoButton() {
    const pt = check(await until(() => q(() => {
      const b = document.querySelector('button.gx-undo:not([hidden])');
      if (b?.textContent !== 'Unmerge everything') return null;
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return b.contains(document.elementFromPoint(x, y)) && { x, y };
    })), 'Unmerge everything is a visible, hittable button');
    await p.tap(pt.x, pt.y);
    check(await emptyGroups() && await q((L, G, O, P) => document.querySelector('.gx-undo').hidden && !P.storageKey() && L.store.get('galaxy.merges', null) === null), 'Unmerge everything restores every bubble and removes the storage key');
  }
  async function dragPair(kind, teach = false) {
    const pair = check(await until(() => q((L, G, O, P, kind) => {
      const pair = P.pair(kind);
      if (pair) { P.expectedDrop = pair[1].id; P.press = null; }
      return pair;
    }, kind)), 'two unobstructed bubbles for a real ' + kind + ' drag');
    const [a, b] = pair;
    const steps = 12;
    const liveTarget = () => q((L, G, O, P, kind, id) => {
      const s = G.state(), n = document.querySelector('.gx-glow:not([hidden])');
      if (!P.press?.trusted || P.press.up || !s.dragging || s.target !== id || n?.dataset.target !== id || n.dataset.kind !== kind) return null;
      const it = L.itemById(id), source = L.itemById(P.press.id), glow = n.getBoundingClientRect();
      if (Math.hypot(glow.x + glow.width / 2 - it.sx, glow.y + glow.height / 2 - it.sy) > 3) return null;
      return { color: n.style.getPropertyValue('--gx-color').toUpperCase(), cursor: getComputedStyle(document.getElementById('stage')).cursor, frame: P.frame, source: [source.sx, source.sy], target: [it.sx, it.sy] };
    }, kind, b.id);
    let held = false, seen, stillLit, captureError;
    // The runner awaits this callback after its last real move and before its real release.
    // Keep verification on both sides of the potentially slow compositor capture.
    await p.drag(a.x, a.y, b.endX, b.endY, steps, async () => {
      held = true;
      try {
        const initial = await until(liveTarget);
        if (!initial) return;
        seen = await until(async () => { const s = await liveTarget(); return s && s.frame > initial.frame && s; });
        if (!seen) return;
        await shot('drag-' + kind + '-target');
        stillLit = await liveTarget();
      } catch (error) { captureError = error; }
    });
    if (captureError) throw captureError;
    check(held, 'runner held the real mouse button for the ' + kind + ' screenshot');
    const s = await state(), input = await q((L, G, O, P) => P.press);
    p.log('Drag geometry', JSON.stringify({ start: a, target: b, steps, exposure: seen, release: input?.release, heldMs: input && Math.round(input.up - input.down) }));
    check(seen && seen.color === (kind === 'merge' ? '#FFD27F' : '#FF6FA8') && seen.cursor === 'grabbing', 'live ' + kind + ' drag lights the intended target in ' + (kind === 'merge' ? 'gold' : 'pink'), { a: a.id, b: b.id, seen });
    check(input?.trusted && input.id === a.id && input.drag && input.up, 'trusted stage drag starts on ' + a.id + ' and reaches pointerup');
    if (teach) {
      check(input.coachDown, 'pressing the bubble alone keeps the coach visible');
      check(!input.drag.coach && input.drag.fading && input.drag.at - input.coachSince < 6000, 'the first real drag starts the coach fade before its timeout');
      check(await until(() => q(() => !document.querySelector('.gx-coach'))), 'drag-dismissed coach leaves the screen');
    }
    if (kind === 'merge') check(s.lastMerge?.main === b.id && s.lastMerge.members.includes(a.id), 'real drag merges the exact two bubbles', s.lastMerge);
    else check(s.lastBump?.a === a.id && s.lastBump?.b === b.id && s.lastBump.name, 'real mixed-orbit drag produces a named bump on the intended pair', s.lastBump);
    check(stillLit && stillLit.color === seen.color && stillLit.cursor === 'grabbing', 'JPEG completed while the same ' + kind + ' target was still lit and held');
    return { a, b, s };
  }
  async function tapBubble(id) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const pt = check(await until(() => q((L, G, O, P, id) => P.cameraReady() && P.steady(id) && P.tapPoint(id), id)), 'stage and item hit tests agree at a stable position for ' + id);
      await p.tap(pt.x, pt.y);
      const press = await q((L, G, O, P) => P.press);
      check(press?.trusted && press.serial === pt.serial + 1 && press.up && !press.drag, 'stage received one real press and release', press);
      if (press.up - press.down >= 600) {
        p.log('Measured stage press of ' + Math.round(press.up - press.down) + ' ms while aiming at ' + id);
        continue;
      }
      check(press.id === id, 'short real tap landed on ' + id, press);
      return;
    }
    check(false, 'received a stage tap shorter than 600 ms');
  }
  async function doubleTapBubble(id, section) {
    const windowMs = 3000;
    for (let attempt = 0; attempt < 3; attempt++) {
      const pt = check(await until(() => q((L, G, O, P, id, ms) => {
        if (O.STATE.mode !== 'section' || !P.cameraReady() || !P.steady(id)) return null;
        const point = P.tapPoint(id);
        if (!point) return null;
        G.tapMs(ms); P.splitAt = G.state().splits; P.veto = null; P.tapPair = [];
        return point;
      }, id, windowMs)), 'stage and item hit tests agree at a stable double-tap position for ' + id);
      // A retry only follows a measured long press. With zero steps the runner sends a real
      // down/up and no move while held, without p.tap's 60 ms sleep spanning a compositor frame.
      const tap = attempt === 0 ? () => p.tap(pt.x, pt.y) : () => p.drag(pt.x, pt.y, pt.x, pt.y, 0);
      await tap(); await tap();
      const presses = await q((L, G, O, P) => { const pair = P.tapPair; P.tapPair = null; return pair; });
      check(presses.length === 2 && presses.every((e, i) => e.trusted && e.serial === pt.serial + i + 1 && e.up && !e.drag), 'stage received both real presses and releases of the double tap', presses);
      const short = presses.filter(e => e.up - e.down < 600);
      check(short.every(e => e.id === id), 'each short tap landed on ' + id, presses);
      if (short.length === 2) {
        check(presses[1].up - presses[0].up < windowMs, 'both short releases arrived within the double-tap window', Math.round(presses[1].up - presses[0].up) + ' ms');
        return;
      }
      p.log('Measured double-tap press durations: ' + presses.map(e => Math.round(e.up - e.down) + ' ms').join(', '));
      if (attempt < 2 && short.length === 1) {
        // The one accepted tap must finish its normal single-item navigation. Start the next
        // full pair only after returning, so no pending tap can carry between attempts.
        check(await until(() => q((L, G, O, P, id) => O.STATE.mode === 'item' && L.item(O.STATE.item)?.data.id === id, id)), 'interrupted pair opens its single tapped main item');
        await setSection(section);
      }
    }
    check(false, 'received a complete pair of stage taps shorter than 600 ms');
  }
  async function arrow(step) {
    await p.key(step.key);
    const focus = await q((L, G) => G.kb().focus);
    check(focus === step.id, step.key + ' focuses the nearest bubble in its direction', { expected: step.id, actual: focus });
  }
  const armShow = (kind, time, rate = 3) => q((L, G, O, P, kind, time, rate) => {
    P.pause = { kind, time }; G.speed(rate);
  }, kind, time, rate);
  const frozen = (kind) => until(() => q((L, G, O, P, kind) => P.frozen?.kind === kind && P.frozen, kind));

  const firstOrigin = await openDocument();
  const original = await q((L, G, O, P, k) => ({ local: { ...localStorage }, seen: sessionStorage.getItem(k) }), sessionKey);
  try {
    await enter();
    check(await q(() => document.querySelector('.gx-undo').hidden && document.querySelector('#hint').textContent.includes('M to merge')), 'empty galaxy hides Unmerge and explains M to merge');
    // The coach uses a six-second wall clock. Start the screenshot directly from the first
    // merged frame, without another CDP poll that can consume seconds in a software compositor.
    const demo = check(await q((L, G, O, P) => new Promise(resolve => {
      const deadline = setTimeout(() => { P.onFreeze = null; resolve(null); }, 15000);
      P.onFreeze = record => { clearTimeout(deadline); resolve(record); };
      P.pause = { kind: 'demo', time: 0 }; G.speed(40);
    })), 'first visit automatically merges two bubbles with the coach and the merged name on screen');
    const shotStart = Date.now(), file = await shot('first-visit-demo-and-coach');
    p.log('First demo exposure: merged frame after ' + demo.coachAge + ' ms, capture completed in ' + (Date.now() - shotStart) + ' ms');
    const exposure = await readDemoPhoto(file, demo.name);
    check(exposure.coach && exposure.x2 && exposure.name, 'saved demo JPEG shows the coach text, x2 and the exact merged name', { ...exposure, nameRead: demo.name });
    check(demo.same && demo.count === 2 && demo.name && demo.coach === 'Drag one onto another', 'demonstration teaches a same-orbit merge', demo);
    check(await q((L, G, O, P) => G.state().merges === 0 && !P.storageKey() && !L.stickers.has('planet-builder') && document.querySelector('.gx-undo').hidden), 'demo leaves visitor progress, stickers and Unmerge untouched');
    await speed(4);
    check(await until(() => q((L, G) => G.state().demo === 'done' && !G.state().groups.length && !G.state().gone.length)), 'demo splits both bubbles back onto their orbits');
    const fadeMs = await until(() => q((L, G, O, P) => !document.querySelector('.gx-coach') && Math.round(P.coachOff - P.coachSince)));
    check(fadeMs >= 5000 && fadeMs <= 9000, 'idle coach fades after about six seconds', fadeMs + ' ms');
    await q(() => window.__orbitStats.setScene('shelf'));
    check(await until(() => q((L, G, O, P) => P.scene === 'shelf')), 'left the galaxy after the demonstration');
    await enter();
    const revisit = await q((L, G) => { G.speed(8); return L.now(); });
    check(await until(() => q((L, G, O, P, t) => L.now() - t > 1 && G.state().demoMerges === 1 && G.state().demo === 'done' && !G.state().coach, revisit)), 'returning to the galaxy in the same session does not start a second demo');

    // A different document with an unused session marker exercises the drag dismissal from a fresh visit.
    await q((L, G, O, P, k) => sessionStorage.removeItem(k), sessionKey);
    check(await openDocument() !== firstOrigin, 'second first visit uses a real page navigation');
    await enter('memories');
    const reach = check(await until(() => q((L, G, O, P) => P.hoverEdge())), 'grab reaches 1.4 bubble radii, with a 32 px minimum on a phone');
    check(await until(() => q((L, G, O, P, id) => document.querySelector('.gx-glow:not([hidden])')?.dataset.target === id && document.querySelector('.gx-glow').dataset.kind === 'hover' && getComputedStyle(document.getElementById('stage')).cursor === 'grab', reach)), 'hover shows both the glow and the grab cursor');
    await armShow('coach', 0, 5);
    check(await frozen('coach'), 'fresh session coach is active before the user touches a bubble');
    const merged = await dragPair('merge', true), firstGroup = merged.s.groups[0];
    check(merged.s.merges === 1 && firstGroup.count === 2 && firstGroup.name.length > 3 && await until(() => q((L, G, O, P, id, name) => G.state().gone.length === 1 && G.state().sizes[id] > 1.2 && [...document.querySelectorAll('.gx-badge:not([hidden])')].some(n => n.querySelector('b').textContent === 'x2' && n.querySelector('span').textContent === name), firstGroup.main, firstGroup.name)), 'merge grows the surviving planet and displays its x2 badge and name');
    check(await q((L, G, O, P) => L.stickers.has('planet-builder') && P.awards.filter(a => a.id === 'planet-builder' && a.fresh).length === 1), 'first real merge awards Planet Builder once');
    const stored = await q((L, G, O, P) => P.storageKey());
    check(stored, 'real merge wrote a storage key');
    await openDocument(); await enter('memories');
    check(await until(() => q((L, G, O, P, expected) => JSON.stringify(G.state().groups) === JSON.stringify([expected]) && G.state().gone.length === 1 && !document.querySelector('.gx-undo').hidden, firstGroup)), 'page navigation restores the exact main id, members, count and name');
    check(await q((L, G) => G.state().demo === 'idle' && !G.state().demoMerges && !G.state().coach), 'reloading saved progress does not replay the first-visit demo');
    await q(L => L.store.set('galaxy.merges', [
      { main: 'removed-id', members: ['removed-id', 'prop-key'] },
      { main: 'prop-mug', members: ['prop-key', 'prop-key', 'prop-mug', 'removed-id', 'creative-code'], name: 'Restored Mug' },
      { main: 'prop-key', members: ['prop-mug', 'prop-key', 'prop-key'] },
    ]));
    await openDocument(); await enter('memories');
    const repaired = await q((L, G) => ({ groups: G.state().groups, saved: L.store.get('galaxy.merges', null) }));
    check(repaired.groups.length === 1 && repaired.groups[0].name === 'Restored Mug' && repaired.groups[0].main === 'prop-mug' && repaired.groups[0].count === 2 && repaired.saved?.length === 1 && JSON.stringify(repaired.saved[0].members) === JSON.stringify(['prop-key', 'prop-mug']), 'reload discards missing, repeated, already-owned and cross-orbit ids from storage', repaired);
    await undoButton();

    const prior = await state();
    await q((L, G, O, P) => { P.press = null; });
    const bump = await dragPair('bump');
    check(bump.s.bumps === prior.bumps + 1 && bump.s.merges === prior.merges && !bump.s.groups.length, 'mixed drag bounces the bubbles without merging');
    check(await until(() => q((L, G, O, P, name) => [...document.querySelectorAll('.lumen-say.on span')].some(n => n.textContent === name && getComputedStyle(n).visibility !== 'hidden'), bump.s.lastBump.name)), 'bump shows its generated combo name', bump.s.lastBump.name);
    await shot('bump-combo-name');

    await p.key('m');
    const started = await q((L, G) => G.kb());
    check(started.on && started.focus && !started.hold, 'M enters merge mode with a focused bubble');
    await p.key('Enter');
    check(await until(() => q((L, G) => G.kb().hold === G.kb().focus && !!document.querySelector('.gx-ring.hold:not([hidden])'))), 'Enter picks up the focused bubble and shows its carrying ring');
    const cancel = await state();
    await p.key('Escape');
    check(await until(() => q((L, G, O) => !G.kb().on && !G.kb().focus && !G.kb().hold && document.querySelector('.gx-ring').hidden && O.STATE.mode === 'section')) && (await state()).merges === cancel.merges && (await state()).bumps === cancel.bumps, 'one Escape while carrying leaves merge mode without dropping or navigating back');
    const az = await q((L, G, O) => O.CAM.g.az);
    await p.key('ArrowRight');
    check(await q((L, G, O, P, az) => Math.abs(O.CAM.g.az - az) > 0.2, az), 'outside merge mode an arrow rotates the camera again');
    check(await until(() => q((L, G, O) => Math.abs(O.CAM.az - O.CAM.g.az) < 0.015)), 'camera settled after keyboard rotation');
    await p.key('m');
    let route;
    for (let n = 0; n < 16; n++) {
      route = check(await until(() => q((L, G, O, P) => P.arrowRoute())), 'directional route to an unobstructed same-orbit pair');
      if (!route.path.length) break;
      await arrow(route.path[0]);
    }
    check(route && !route.path.length, 'arrow navigation reaches the first bubble');
    const source = await q((L, G) => G.kb().focus);
    await p.key('Enter');
    const goal = check(await until(() => q((L, G, O, P) => { const r = P.arrowRoute(); return r && !r.path.length && r.drop; })), 'a same-orbit neighbour is reachable by an arrow while carrying');
    const cam = await q((L, G, O) => [O.CAM.g.az, O.CAM.g.el]);
    await arrow(goal);
    check(await until(() => q((L, G, O, P, source, target, cam) => G.kb().hold === source && G.kb().focus === target && !!document.querySelector('.gx-ring.hold:not([hidden])') && Math.abs(O.CAM.g.az - cam[0]) < 0.02 && Math.abs(O.CAM.g.el - cam[1]) < 0.02, source, goal.id, cam)), 'arrows move the visible ring to the drop target while the camera stays still');
    await shot('keyboard-carrying-focus');
    const keyboardBefore = await state();
    await p.key('Enter');
    const keyboard = await state();
    check(keyboard.merges === keyboardBefore.merges + 1 && keyboard.lastMerge.main === goal.id && keyboard.lastMerge.members.includes(source), 'M, arrows and Enter merge the selected pair');
    await p.key('m');
    const carried = await q((L, G) => G.kb().hold);
    check(carried === goal.id, 'M also picks up the focused planet');
    let other;
    for (let n = 0; n < 45; n++) {
      await p.key('Tab');
      other = await q((L, G, O, P, carried) => { const k = G.kb(); return k.hold === carried && L.itemById(k.focus).si !== L.itemById(carried).si && k.focus; }, carried);
      if (other) break;
    }
    check(other, 'Tab still cycles through bubbles while carrying');
    await p.key('m');
    check(await q((L, G, O, P, a, b, before) => G.state().bumps === before + 1 && G.state().lastBump.a === a && G.state().lastBump.b === b, carried, other, keyboard.bumps), 'M drops onto another orbit and bumps it');
    await p.key('Escape'); await undoButton();

    const [tapA, tapB] = check(await until(() => q((L, G, O, P) => P.pair('merge'))), 'visible pair for the tap checks');
    await q((L, G, O, P, a, b) => G.merge(a, b), tapA.id, tapB.id);
    check(await until(() => q((L, G, O, P, a) => G.state().gone.includes(a), tapA.id)), 'merged main ready for a single tap');
    await tapBubble(tapB.id);
    check(await until(() => q((L, G, O, P, id) => O.STATE.mode === 'item' && L.item(O.STATE.item)?.data.id === id, tapB.id)), 'one real tap opens the merged planet\'s main item');
    await setSection(tapB.si);
    await q((L, G) => G.unmergeAll());
    check(await emptyGroups(), 'single-tap fixture has been cleared');
    const [splitA, splitB] = check(await until(() => q((L, G, O, P) => P.pair('merge'))), 'found a fresh double-tap pair after returning from the item view');
    await q((L, G, O, P, a, b) => G.merge(a, b), splitA.id, splitB.id);
    check(await until(() => q((L, G, O, P, id) => G.state().gone.includes(id), splitA.id)), 'double-tap fixture is on its orbit');
    // Only the interval between two different taps is widened for software rendering. Each press
    // still has to satisfy the engine's normal 600 ms tap limit. The single-tap check used 450 ms.
    await doubleTapBubble(splitB.id, splitB.si);
    check(await until(() => q((L, G, O, P) => G.state().splits === P.splitAt + 1 && !G.state().groups.length && !G.state().gone.length && [...document.querySelectorAll('.lumen-say span')].some(n => n.textContent === 'They need space.'))), 'two real taps split the planet, return its members and show “They need space.”');
    check(await q((L, G, O, P) => P.veto === 'section' && O.STATE.mode === 'section'), 'the stage double-click handler keeps the current section after a split');
    await q((L, G, O, P) => { G.tapMs(450); P.splitAt = null; });
    const plain = check(await until(() => q((L, G, O, P) => P.points().find(i => P.tapPoint(i.id))?.id)), 'an ordinary planet is unobstructed');
    await tapBubble(plain);
    check(await until(() => q((L, G, O, P, id) => O.STATE.mode === 'item' && L.item(O.STATE.item)?.data.id === id, plain)), 'one real tap opens the selected ordinary item');
    await setSection('memories');
    const empty = check(await until(() => q((L, G, O, P) => P.emptyDrag())), 'found open stage space clear of all grab areas');
    const idle = await state();
    await p.drag(empty.x, empty.y, empty.x + empty.dx, empty.y, 8);
    check(await q((L, G, O, P, start, merges, bumps) => Math.abs(O.CAM.g.az - start) > 0.2 && G.state().merges === merges && G.state().bumps === bumps && !G.state().dragging && P.press?.id === null, empty.az, idle.merges, idle.bumps), 'dragging empty space rotates the camera without grabbing a planet');
    check(await until(() => q((L, G, O) => Math.abs(O.CAM.az - O.CAM.g.az) < 0.02)), 'camera settled after the empty-space drag');
    check(await until(() => q(L => ['prop-key', 'prop-mug', 'prop-mitten', 'prop-boat', 'prop-seedling'].every(id => L.itemById(id) && L.prop(id)))), 'all five Hi3D prop models are available for their galaxy bubbles');

    const orbits = check(await until(() => q((L, G, O, P) => {
      const visible = P.points(), eligible = O.WORLD.orbits.filter(o => !o.room && o.items.length >= 2);
      const w = O.R.cssW, h = O.R.cssH;
      const framing = pt => Math.hypot((pt.x - 0.55 * w) / w, (pt.y - 0.62 * h) / h);
      visible.sort((a, b) => framing(a) - framing(b));
      const first = eligible.find(o => o.sec.id === 'memories' && o.items.length >= 5 && visible.some(pt => pt.si === o.si));
      if (!first || eligible.length < 3) return null;
      return [first, ...eligible.filter(o => o !== first).slice(0, 2)].map(o => {
        const main = visible.find(pt => pt.si === o.si)?.id || o.items[0].data.id;
        return { main, ids: o.items.map(it => it.data.id).filter(id => id !== main) };
      });
    })), 'three complete orbits selected, with the first main planet in view');
    const [first, second, third] = orbits;
    const join = (main, ids) => q((L, G, O, P, main, ids) => ids.map(id => G.merge(id, main)), main, ids);
    await speed(0);
    await join(first.main, first.ids.slice(0, 1));
    const x2 = check(await until(() => q((L, G, O, P, id) => { const size = G.state().sizes[id], base = L.itemById(id).data.star ? 1.28 : 1; return G.state().gone.length === 1 && Math.abs(size / base - 1.32) < 0.045 && size; }, first.main)), 'x2 planet has grown after its merge pulse');
    const added = await join(first.main, first.ids.slice(1, 2));
    check(added[0] && await until(() => q((L, G, O, P, id, x2) => G.state().groups[0].count === 3 && G.state().sizes[id] > x2 + 0.08, first.main, x2)), 'a third distinct member grows the merged planet again');
    check(!((await join(first.main, first.ids.slice(1, 2)))[0]), 'merging the same member twice has no effect');
    await join(first.main, first.ids.slice(2, 3));
    check((await groups())[0].count === 4, 'a fourth member joins the same planet');
    await join(first.main, first.ids.slice(3));
    const whole = (await groups())[0];
    check(whole.count === first.ids.length + 1 && await q((L, G) => L.stickers.has('big-bang-small-room') && G.state().bb?.egg === 1), 'completing an orbit starts Big Bang and awards the whole-orbit sticker', whole.name);
    await armShow('pop', 1.45);
    const pop = check(await frozen('pop'), 'Big Bang reaches its visible mid-burst phase');
    check(pop.shout === 'BIG BANG (SMALL ROOM)' && pop.sub === 'The whole orbit is now one planet.' && pop.popped && !pop.formed && (pop.reduced ? pop.opacity < 1 && pop.swell < 1.05 : pop.swell > 1.12), 'Big Bang shows the shout and its motion-appropriate burst', pop);
    await shot('big-bang-mid-burst');
    await speed(4);
    check(await until(() => q((L, G, O, P, id, name) => !G.state().bb && G.state().sizes[id] > 1.5 && G.state().groups.some(g => g.main === id && g.name === name) && P.reformed === name, first.main, whole.name)), 'shiny planet reforms with the same merged name');

    await speed(0); await join(second.main, second.ids);
    check(await q((L, G) => G.state().bb?.egg === 1 && !L.stickers.has('galaxy-band')), 'two full orbits still have only the ordinary Big Bang');
    const beforeBand = (await state()).bangs;
    await join(third.main, third.ids);
    const members = await groups(), band = (await state()).bb;
    check(band?.egg === 2 && band.band.length === 3 && orbits.every(o => band.band.includes(o.main)) && (await state()).bangs === beforeBand + 1, 'third complete orbit triggers exactly one three-planet band');
    const sticker = await q(L => L.stickers.all()['galaxy-band']);
    check(sticker?.name === 'Opening Act' && sticker.emoji === '🕶️' && sticker.color === '#9F86FF' && await q((L, G, O, P) => P.awards.filter(a => a.id === 'galaxy-band').length === 1 && P.awards.find(a => a.id === 'galaxy-band').fresh), 'band awards Opening Act once, with its sunglasses and specified colour');
    await armShow('band', 1.35);
    const playing = check(await frozen('band'), 'band reaches its three-planet sunglasses shot');
    check(playing.row && playing.shout === 'THE PLANETS FORMED A BAND' && playing.sub === 'Nobody asked.' && playing.quote === 'We are called The Small Room.' && (playing.reduced ? !playing.notes : playing.notes && !playing.ending), 'three aligned planets play above the centre with the shout, sub-line and speech bubble', playing);
    await shot('band-performing');
    await armShow('ending', playing.reduced ? 2.15 : 3.2);
    const ending = check(await frozen('ending'), 'band reaches its break-up shot');
    check(ending.formed && ending.ending === 'They broke up. Creative differences.' && (ending.reduced || !ending.quote), 'the break-up caption is visible in the right phase', ending);
    await shot('band-breakup');
    await speed(4);
    check(await until(() => q((L, G, O, P, members) => !G.state().bb && !document.querySelector('.gx-band') && JSON.stringify(G.state().groups) === JSON.stringify(members) && members.every(g => G.orbitError(g.main) < 0.035 && !L.itemById(g.main).gone && g.members.every(id => id === g.main || L.itemById(id).gone)), members)), 'all three merged planets return to their own moving orbits with their original members');

    await openDocument(); await enter();
    const restoreTime = await q((L, G) => { G.speed(8); return L.now(); });
    check(await until(() => q((L, G, O, P, members, t) => L.now() - t > 1 && !G.state().bb && !G.state().bangs && !G.state().demoMerges && !document.querySelector('.gx-band') && JSON.stringify(G.state().groups) === JSON.stringify(members) && members.every(g => G.orbitError(g.main) < 0.035), members, restoreTime)), 'reloading three stored orbits restores their exact groups and never starts either show');
    check(await q((L, G, O, P, sticker) => P.awards.length === 0 && L.stickers.all()['galaxy-band'].at === sticker.at, sticker), 'restore preserves the original sticker without an award event');
    check(await q((L, G, O, P, id) => G.split(id), third.ids[0]), 'a member id can split a whole orbit');
    await speed(0); await join(third.main, third.ids);
    check(await q((L, G, O, P, sticker) => G.state().bb?.egg === 2 && G.state().bangs === 1 && P.awards.filter(a => a.id === 'galaxy-band').length === 0 && L.stickers.all()['galaxy-band'].at === sticker.at, sticker), 'forming the band a second time awards no duplicate Opening Act');
    await undoButton();
    const names = await q((L, G) => {
      const items = L.items().filter(it => !it.orbit.room), names = new Set();
      for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) {
        if (items[i].si !== items[j].si && (i * 7 + j) % 9 === 0) names.add(G.bump(items[i].data.id, items[j].data.id));
      }
      return [...names];
    });
    check(names.length >= 15 && names.every(n => typeof n === 'string' && n.length > 2 && n.length < 90 && !n.includes('${')), 'bump name pool produces distinct names with no unfilled placeholders', names.length + ' names');
    p.log('Sample names: ' + names.slice(0, 6).join(' | '));
  } catch (error) {
    p.log('Galaxy input and show at failure', JSON.stringify(await q((L, G, O, P) => ({ mode: O.STATE.mode, kb: G.kb(), input: P.press, frozen: P.frozen, popFrames: P.popFrames, state: G.state() }))));
    await p.shot('failure-context'); throw error;
  } finally {
    await q((L, G, O, P, saved, key) => {
      G.speed(1); G.tapMs(450); G.unmergeAll(); window.__orbitStats.setScene('shelf');
      for (const k of Object.keys(localStorage)) if (!(k in saved.local)) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(saved.local)) if (localStorage.getItem(k) !== v) localStorage.setItem(k, v);
      if (saved.seen === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, saved.seen);
    }, original, sessionKey);
  }
  // The runner always checks all page errors and all request URLs, including those before a navigation.
}

// Installed afresh in each document. Observers read the actual stage and events; only the demo/show
// clock is paused for exposure. The real camera, hit testing, orbit positions and input remain live.
function installProbe(L, G, O) {
  const P = window.galaxyProbe = { awards: [], scene: '', frame: 0, press: null, serial: 0, pause: null, frozen: null, swell: 1, splitAt: null };
  const stage = document.getElementById('stage');
  if (!document.querySelector('#onboard')?.hidden) document.querySelector('#onboardSkip')?.click();
  const onStage = (x, y) => document.elementFromPoint(x, y)?.id === 'stage';
  const itemPoint = it => ({ id: it.data.id, gi: it.gi, si: it.si, x: it.sx, y: it.sy, r: it.sr });
  const previous = new Map();
  P.steady = id => (previous.get(id)?.steady || 0) >= 2;
  P.cameraReady = () => {
    const c = O.CAM, g = c.g, da = c.az - g.az;
    return Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < 0.02 && Math.abs(c.el - g.el) < 0.012 && Math.abs(c.dist - g.dist) < 0.25 &&
      Math.hypot(c.tx - g.tx, c.ty - g.ty, c.tz - g.tz) < 0.09 && Math.hypot(c.shiftX - g.shiftX, c.shiftY - g.shiftY) < 0.015;
  };
  P.storageKey = () => Object.keys(localStorage).find(k => k.endsWith('.lumen.galaxy.merges')) || null;
  P.points = () => L.items().filter(it => it.vis && !it.gone && !it.orbit.room && it.sx > 12 && it.sx < O.R.cssW - 12 && it.sy > 55 && it.sy < O.R.cssH - 20 && onStage(it.sx, it.sy) && G.hitAt(it.sx, it.sy) === it.data.id).map(itemPoint).sort((a, b) => b.r - a.r);
  P.pair = kind => {
    const points = P.points().filter(pt => G.orbitError(pt.id) < 0.18 && P.steady(pt.id));
    const phone = L.coarse() || O.R.cssW < 600;
    let pair = null, best = Infinity;
    for (const a of points) for (const b of points) {
      if (a.id === b.id || (a.si === b.si) !== (kind === 'merge')) continue;
      if (kind === 'merge' && L.itemById(a.id).orbit.items.length < 3) continue;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const reach = Math.max(b.r * 1.4, phone ? 32 : 18);
      if (distance < Math.max(a.r + b.r + 4, reach * 1.1, 28)) continue;
      const edge = Math.min(b.x, O.R.cssW - b.x, b.y - 40, O.R.cssH - 70 - b.y);
      if (edge < Math.max(reach * 1.3, 30)) continue;
      const dx = (b.x - a.x) / distance, dy = (b.y - a.y) / distance;
      for (const overshoot of [0.55, 0.4, 0.25]) {
        const endX = b.x + dx * reach * overshoot, endY = b.y + dy * reach * overshoot;
        if (!onStage(endX, endY) || G.hitAt(endX, endY) !== b.id) continue;
        // A short path across an isolated target leaves time to capture the lit ring. Avoid the
        // viewport edge and prefer a planet that has barely moved over the preceding frames.
        const cost = distance / reach - overshoot + Math.max(0, 75 - edge) / 18 + previous.get(b.id).drift * 1.5;
        if (cost < best) { best = cost; pair = [a, { ...b, endX, endY }]; }
        break;
      }
    }
    return pair;
  };
  P.hoverEdge = () => {
    const mobile = L.coarse() || O.R.cssW < 600;
    const points = P.points();
    if (mobile) points.sort((a, b) => a.r - b.r);
    for (const pt of points) {
      const reach = Math.max(pt.r * 1.4, mobile ? 32 : 0) - 0.15;
      for (let i = 0; i < 20; i++) {
        const theta = i * Math.PI / 10, x = pt.x + reach * Math.cos(theta), y = pt.y + reach * Math.sin(theta);
        if (!onStage(x, y) || G.hitAt(x, y) !== pt.id) continue;
        stage.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
        return pt.id;
      }
    }
    return null;
  };
  P.tapPoint = id => {
    const it = L.itemById(id);
    if (!it?.vis || it.gone || !onStage(it.sx, it.sy) || G.hitAt(it.sx, it.sy) !== id) return null;
    stage.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: it.sx, clientY: it.sy }));
    return O.STATE.hoverItem === it.gi && { ...itemPoint(it), serial: P.serial };
  };
  P.emptyDrag = () => {
    const w = O.R.cssW, h = O.R.cssH, dx = Math.min(110, w * 0.28);
    for (let y = h * 0.75; y > 70; y -= 24) for (let x = 20; x + dx < w - 12; x += 26) {
      if ([0, 0.5, 1].every(f => onStage(x + dx * f, y) && !G.hitAt(x + dx * f, y))) return { x, y, dx, az: O.CAM.g.az };
    }
    return null;
  };
  P.arrowRoute = () => {
    const items = L.items().filter(it => it.vis && !it.gone && !it.orbit.room && it.sx > 0 && it.sx < O.R.cssW && it.sy > 0 && it.sy < O.R.cssH).map(itemPoint);
    const clear = new Set(P.points().map(pt => pt.id));
    const dirs = [['ArrowRight', 1, 0], ['ArrowLeft', -1, 0], ['ArrowDown', 0, 1], ['ArrowUp', 0, -1]];
    const neighbors = pt => dirs.flatMap(([key, dx, dy]) => {
      const candidates = [];
      for (const v of items) {
        const x = v.x - pt.x, y = v.y - pt.y, along = x * dx + y * dy, side = Math.abs(x * dy - y * dx);
        if (along > 0 && side <= along) candidates.push({ pt: v, key, id: v.id, d: Math.hypot(x, y), angleMargin: along - side });
      }
      candidates.sort((a, b) => a.d - b.d);
      if (!candidates.length) return [];
      const a = candidates[0];
      a.margin = Math.min(a.angleMargin, (candidates[1]?.d ?? 1000) - a.d);
      return [a];
    }).sort((a, b) => b.margin - a.margin);
    const k = G.kb(), start = items.find(pt => pt.id === k.focus);
    if (!start) return null;
    const queue = [{ pt: start, path: [] }], seen = new Set([start.id]);
    for (const { pt, path } of queue) {
      const next = neighbors(pt);
      const drop = next.find(e => clear.has(pt.id) && clear.has(e.id) && e.pt.si === pt.si && L.itemById(pt.id).orbit.items.length > 2 && e.margin > 2);
      if (drop) return { path, drop: { key: drop.key, id: drop.id } };
      for (const e of next) if (!seen.has(e.id) && e.margin > 1) {
        seen.add(e.id); queue.push({ pt: e.pt, path: [...path, { key: e.key, id: e.id }] });
      }
    }
    return null;
  };

  L.on('sticker', (id, fresh) => P.awards.push({ id, fresh }), 'always');
  window.addEventListener('pointerdown', e => {
    if (!e.isTrusted || e.target !== stage) return;
    P.press = { trusted: true, serial: ++P.serial, down: performance.now(), id: G.hitAt(e.clientX, e.clientY), coachDown: G.state().coach && !!document.querySelector('.gx-coach:not(.off)'), coachSince: P.coachSince };
    if (P.tapPair) P.tapPair.push(P.press);
  });
  window.addEventListener('pointermove', e => {
    if (!e.isTrusted || e.target !== stage || !P.press || P.press.up || P.press.drag || !G.state().dragging) return;
    P.press.drag = { at: performance.now(), coach: G.state().coach, fading: !!document.querySelector('.gx-coach.off') };
  });
  window.addEventListener('pointerup', e => {
    if (!e.isTrusted || e.target !== stage || !P.press?.drag || !P.expectedDrop) return;
    const it = L.itemById(P.expectedDrop);
    P.press.release = { x: e.clientX, y: e.clientY, target: itemPoint(it), visible: it.vis, lit: G.state().target, at: G.hitAt(e.clientX, e.clientY) };
  }, true);
  window.addEventListener('pointerup', e => {
    if (!e.isTrusted || e.target !== stage || !P.press) return;
    P.press.up = performance.now();
    if (P.splitAt !== null && G.state().splits === P.splitAt + 1 && !P.veto) {
      // The runner sends clickCount 1 for each real tap. Deliver the browser's separate dblclick
      // notification at the second release to exercise the stage's navigation veto as well.
      stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2, clientX: e.clientX, clientY: e.clientY }));
      P.veto = O.STATE.mode;
    }
  });
  const visibleText = (root, selector) => {
    const n = root?.querySelector(selector);
    return n && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden' ? n.textContent : '';
  };
  L.on('frame', () => {
    P.frame++;
    P.scene = O.SCENE.name;
    if (P.scene === 'galaxy') for (const it of L.items()) {
      const id = it.data.id, last = previous.get(id);
      if (!it.vis || it.gone || it.orbit.room) { previous.delete(id); continue; }
      const drift = last ? Math.hypot(it.sx - last.x, it.sy - last.y) : Infinity;
      previous.set(id, { x: it.sx, y: it.sy, drift, steady: drift < 1.8 ? last.steady + 1 : 0 });
    }
    const coach = document.querySelector('.gx-coach:not(.off)');
    if (coach && P.coachSince === undefined) {
      P.coachSince = performance.now();
      const watch = new MutationObserver(() => {
        if (coach.classList.contains('off')) { P.coachOff = performance.now(); watch.disconnect(); }
      });
      watch.observe(coach, { attributes: true, attributeFilter: ['class'] });
    }
    if (!coach && P.coachSince !== undefined && P.coachOff === undefined) P.coachOff = performance.now();
    if (!P.reformed) {
      const line = [...document.querySelectorAll('.lumen-say')].find(n => n.querySelector('strong')?.textContent === 'Shiny. Tiny. Done.');
      if (line) P.reformed = line.querySelector('span').textContent;
    }
    const clock = P.pause;
    if (!clock) return;
    const s = G.state(), reduced = L.reduced(), bb = s.bb;
    let record;
    if (clock.kind === 'coach' && s.coach && coach && s.demo === 'move') record = { coach: coach.textContent };
    if (clock.kind === 'demo' && s.demo === 'hold' && s.coach && coach && s.demoMerges === 1) {
      const g = s.groups[0], badge = document.querySelector('.gx-badge:not([hidden]) span');
      if (g && badge?.textContent === g.name) record = { name: g.name, count: g.count, same: g.members.every(id => L.itemById(id).si === L.itemById(g.main).si), coach: coach.querySelector('span').textContent, coachAge: Math.round(performance.now() - P.coachSince) };
    }
    if (clock.kind === 'pop' && bb?.egg === 1) {
      const it = L.itemById(bb.id), g = s.groups.find(x => x.main === bb.id);
      const regularSize = (it.data.star ? 1.28 : 1) * Math.min(1.9, 1 + 0.32 * (g.count - 1) ** 0.8);
      if (!bb.popped) P.swell = Math.max(P.swell, it.size / regularSize);
      if (bb.t >= clock.time && bb.popped && !bb.formed) {
        G.speed(0);
        const n = [...document.querySelectorAll('.lumen-shout')].find(node => node.querySelector('span')?.textContent === 'BIG BANG (SMALL ROOM)');
        const opacity = n ? Number(getComputedStyle(n).opacity) : 0;
        const snapshot = [n?.className || 'absent', opacity, Math.round(performance.now())];
        P.popFrames ||= [];
        if (P.popFrames.at(-1)?.[0] !== snapshot[0] || P.popFrames.at(-1)?.[1] !== opacity) P.popFrames.push(snapshot);
        if (n?.classList.contains('on') && opacity > 0.5) record = { ...bb, reduced, swell: P.swell, opacity: Number(getComputedStyle(stage).opacity), shout: visibleText(n, 'span'), sub: visibleText(n, 'em') };
      }
    }
    if ((clock.kind === 'band' || clock.kind === 'ending') && bb?.band && bb.t >= clock.time && bb.popped) {
      G.speed(0);
      const node = document.querySelector('.gx-band:not([hidden])');
      if (node) {
        const row = bb.band.map(id => L.itemById(id)), centerY = L.toScreen(0, 0, 0).y;
        const aligned = row.every(it => it.vis && it.sx - it.sr > 0 && it.sx + it.sr < O.R.cssW && it.sy < centerY - 10) && Math.max(...row.map(it => it.sy)) - Math.min(...row.map(it => it.sy)) < 5 && row.slice(1).every((it, i) => it.sx - row[i].sx > it.sr + row[i].sr);
        const notes = [...node.querySelectorAll('i')].some(n => n.textContent === '♪' && Number(getComputedStyle(n).opacity) > 0.2);
        record = { ...bb, reduced, row: aligned, notes, shout: visibleText(node, 'strong'), sub: visibleText(node, 'em'), quote: visibleText(node, '.gx-quote'), ending: visibleText(node, '.gx-ending') };
      }
    }
    if (record) {
      G.speed(0); P.frozen = { ...record, kind: clock.kind }; P.pause = null;
      if (P.onFreeze) { P.onFreeze(P.frozen); P.onFreeze = null; }
    }
  }, 'always');
}
