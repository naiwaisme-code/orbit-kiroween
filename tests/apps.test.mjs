import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_IDS, loadApp } from '../server/apps.mjs';
import { MARKET_IDS } from '../server/market.mjs';

test('apps: the app list is separate from the market list, and both apps load', async () => {
  assert.deepEqual([...APP_IDS], ['personal-shelf', 'gift-unwrap']);
  assert.deepEqual([...MARKET_IDS], ['cn', 'us']);
  assert.equal(Object.isFrozen(APP_IDS), true);
  for (const id of APP_IDS) {
    const app = await loadApp(id);
    assert.equal(app.id, id);
    assert.equal(app.market, 'us');
    assert.ok(app.title.startsWith('ORBIT '));
    assert.ok(app.templates.length >= 2);
  }
});

test('apps: an unknown id fails and names the known ids; no fallback', async () => {
  await assert.rejects(() => loadApp('portfolio'), /Unknown app "portfolio".*personal-shelf, gift-unwrap/);
  await assert.rejects(() => loadApp(''), /Unknown app/);
  await assert.rejects(() => loadApp(undefined), /Unknown app/);
});

test('apps: the template splits follow the approved rulings', async () => {
  assert.deepEqual((await loadApp('personal-shelf')).templates, ['resume', 'memorial']);
  assert.deepEqual((await loadApp('gift-unwrap')).templates, ['birthday', 'anniversary', 'confession', 'longdistance', 'holidays', 'graduation', 'mothersday']);
});

import { assemble } from '../server/assemble.mjs';
import { overlayContent } from '../server/apps.mjs';

function slot(html) {
  const m = /<script\b[^>]*\bid="orbit-market"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  return JSON.parse(m[1]);
}

test('apps: without app the output is inert (same text twice, no static or app key in the slot)', async () => {
  const a = await assemble({ market: 'us' });
  const b = await assemble({ market: 'us' });
  assert.equal(a.html, b.html);
  assert.equal(a.app, null);
  const s = slot(a.html);
  assert.equal('app' in s, false);
  assert.equal('static' in s.features, false);
  assert.equal('templates' in s.features, false);
  assert.equal('hideGift' in s.features, false);
  const cn = await assemble({});
  assert.equal(cn.app, null);
});

test('apps: --static needs an app, and an app needs the us market', async () => {
  await assert.rejects(() => assemble({ market: 'us', static: true }), /--static needs --app/);
  await assert.rejects(() => assemble({ app: 'gift-unwrap' }), /needs --market us/);
  await assert.rejects(() => assemble({ market: 'cn', app: 'gift-unwrap' }), /needs --market us/);
  await assert.rejects(() => assemble({ market: 'us', app: 'nope' }), /Unknown app/);
});

test('apps: an app build puts its template list and name in the slot; static stays off', async () => {
  const g = await assemble({ market: 'us', app: 'gift-unwrap' });
  const s = slot(g.html);
  assert.equal(s.app.id, 'gift-unwrap');
  assert.deepEqual(s.features.templates, g.app.templates);
  assert.equal('static' in s.features, false);
  assert.equal('hideGift' in s.features, false);
  const p = await assemble({ market: 'us', app: 'personal-shelf' });
  assert.equal(slot(p.html).features.hideGift, true);
});

test('apps: overlayContent merges settings deeply and drops sections; media is not touched', () => {
  const base = { settings: { world: 'galaxy', gift: { on: true, to: 'Sam' } }, sections: [{ id: 'a' }, { id: 'gifts' }] };
  const out = overlayContent(base, { settings: { gift: { on: false } }, dropSections: ['gifts'] });
  assert.deepEqual(out.settings, { world: 'galaxy', gift: { on: false, to: 'Sam' } });
  assert.deepEqual(out.sections, [{ id: 'a' }]);
  assert.deepEqual(base.sections.length, 2, 'the input is not changed');
  assert.deepEqual(overlayContent(base, {}), base);
});

test('apps: the demo overlays keep the shared demo content (no new media) and differ per app', async () => {
  const base = (await assemble({ market: 'us' })).content;
  const p = (await assemble({ market: 'us', app: 'personal-shelf' })).content;
  const g = (await assemble({ market: 'us', app: 'gift-unwrap' })).content;
  assert.equal(base.sections.some((s) => s.id === 'gifts'), true);
  assert.equal(p.sections.some((s) => s.id === 'gifts'), false);
  assert.equal(g.sections.some((s) => s.id === 'gifts'), true);
  assert.equal(p.settings.gift.on, false);
  assert.equal(g.settings.gift.on, true);
  const media = (c) => JSON.stringify(c.sections.flatMap((s) => s.items.flatMap((i) => i.media || [])));
  const mediaIds = (c) => new Set(c.sections.flatMap((s) => s.items.flatMap((i) => (i.media || []).map((m) => m.src.slice(0, 40)))));
  for (const id of mediaIds(p)) assert.ok(mediaIds(base).has(id));
  assert.ok(media(g).length >= media(p).length);
});

import { readFile } from 'node:fs/promises';
import { shareImageUrl } from '../server/app-patches.mjs';

test('apps: each app has its own title, description, welcome card and share tags', async () => {
  const p = (await assemble({ market: 'us', app: 'personal-shelf' })).html;
  const g = (await assemble({ market: 'us', app: 'gift-unwrap' })).html;
  assert.match(p, /<title>ORBIT Personal Shelf<\/title>/);
  assert.match(g, /<title>ORBIT Gift Unwrap<\/title>/);
  assert.match(p, /<meta property="og:title" content="ORBIT Personal Shelf">/);
  assert.match(g, /<meta name="description" content="Forgot a gift\? Make one in 3 minutes/);
  assert.match(p, /<p class="onboard-eyebrow">ORBIT Personal Shelf · your own memory cabinet<\/p>/);
  assert.match(g, /<h2>Make a gift they open<br>like a present, in 3 minutes\.<\/h2>/);
  assert.ok(g.includes('Forgot a gift? Make one in 3 minutes and send it by text.'));
  assert.equal(p.includes('Forgot a gift? Make one in 3 minutes and send it by text.</p>'), false, 'the shelf app does not pitch a gift');
  assert.ok(p.includes('This is my work or In memory.'));
  assert.ok(g.includes('Birthday gift, Anniversary, Valentine, Long distance, Happy Holidays, Graduation or Mother’s Day.'));
  assert.ok(g.includes('Choose how it opens'));
  for (const html of [p, g]) {
    assert.equal(html.split('<title>').length - 1, 1);
    assert.ok(html.includes('document.title = p.name ? p.name + '), 'the runtime title keeps the app name');
  }
  assert.ok(p.includes('document.title = p.name ? p.name + " · ORBIT Personal Shelf" : "ORBIT Personal Shelf";'));
});

test('apps: the template filter and the gift-controls patch are in both app builds', async () => {
  for (const id of ['personal-shelf', 'gift-unwrap']) {
    const html = (await assemble({ market: 'us', app: id })).html;
    assert.ok(html.includes('(!FEATURES.templates || FEATURES.templates.includes(x.id))'));
    assert.ok(html.includes('FEATURES.hideGift ? null : studioGift(),'));
  }
  const plain = (await assemble({ market: 'us' })).html;
  assert.equal(plain.includes('FEATURES.templates'), false);
  assert.equal(plain.includes('hideGift'), false);
});

test('apps: the share image is absolute with ORBIT_SITE_URL and relative without it', async () => {
  const app = await loadApp('gift-unwrap');
  assert.equal(shareImageUrl(app, ''), 'share.jpg');
  assert.equal(shareImageUrl(app, 'https://owner.github.io/repo/'), 'https://owner.github.io/repo/gift-unwrap/share.jpg');
  assert.equal(shareImageUrl(app, 'https://owner.github.io/repo'), 'https://owner.github.io/repo/gift-unwrap/share.jpg');
  const rel = (await assemble({ market: 'us', app: 'gift-unwrap' })).html;
  assert.ok(rel.includes('<meta property="og:image" content="share.jpg">'));
  const abs = (await assemble({ market: 'us', app: 'personal-shelf', siteUrl: 'https://owner.github.io/repo/' })).html;
  assert.ok(abs.includes('<meta property="og:image" content="https://owner.github.io/repo/personal-shelf/share.jpg">'));
  for (const id of ['personal-shelf', 'gift-unwrap']) {
    const a = await loadApp(id);
    assert.ok((await readFile(new URL('../' + a.shareImage, import.meta.url))).length > 1000, 'the share image file exists');
  }
});
