// 发布页媒体外置、导出、自助删除
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createApp } from '../server/app.mjs';
import { assemble } from '../server/assemble.mjs';
import { mediaBaseFromEnv, externalizeMedia, createMemoryMedia, mediaRefs, inlineMediaRefs } from '../server/media.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
const embedded = (html) => JSON.parse(html.match(/<script\b(?=[^>]*\bid=["']orbit-content["'])[^>]*>([\s\S]*?)<\/script>/i)[1]);
const bgmSlot = (html) => JSON.parse(html.match(/<script\b(?=[^>]*\bid=["']orbit-bgm["'])[^>]*>([\s\S]*?)<\/script>/i)[1]);
const JPG = await readFile(join(ROOT, 'content/media/moon-echo-1.jpg'));
const JPG2 = await readFile(join(ROOT, 'content/media/slow-market-1.jpg'));
const MP4 = await readFile(join(ROOT, 'content/media/lumi-walkthrough.mp4'));
const POSTER = await readFile(join(ROOT, 'content/media/lumi-walkthrough-poster.jpg'));
const uri = (type, buf) => 'data:' + type + ';base64,' + buf.toString('base64');
const content = (extra = '') => ({ version: 1, profile: { name: '媒体测试' + extra }, settings: { music: { src: 'bgm:music-box', title: '八音盒' } },
  sections: [{ id: 'projects', name: '项目', items: [
    { id: 'p1', title: 'PHOTO_ITEM', media: [{ type: 'image', src: uri('image/jpeg', JPG), alt: '照片' }] },
    { id: 'p2', title: 'VIDEO_ITEM', media: [{ type: 'video', src: uri('video/mp4', MP4), poster: uri('image/jpeg', POSTER) }] },
    { id: 'p3', title: 'SECOND_PHOTO', media: [{ type: 'image', src: uri('image/jpeg', JPG2) }] },
  ] }] });
async function start(options) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const req = (env, path, { cookie, body, headers = {} } = {}) => fetch(env.base + path, { method: body === undefined ? 'GET' : 'POST',
  headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function publish(env, cookie, c, addons) {
  const order = await (await req(env, '/api/orders', { cookie, body: { content: c, addons } })).json();
  assert.ok(order.id, JSON.stringify(order));
  await env.app.confirmPayment({ orderId: order.id, amount: order.amount, currency: 'CNY', paid: true, transactionId: 'TX-' + order.id });
  const page = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
  return { order, url: page.url, slug: page.url.slice(3) };
}

test('published pages reference hashed media files instead of inlining them; files are served with long cache and Range', async () => {
  const env = await start({ paymentVerifier: async (p) => p });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const { url } = await publish(env, cookie, content());
    const html = await (await req(env, url)).text();
    assert.ok(!/data:(image|video)\//.test(html.match(/id="orbit-content"[^>]*>([\s\S]*?)<\/script>/)[1]), 'no inline photos or videos in the published page');
    const items = embedded(html).sections[0].items;
    const photo = items[0].media[0].src, video = items[1].media[0], photo2 = items[2].media[0].src;
    assert.match(photo, /^\/media\/[a-f0-9]{32}\.jpg$/); assert.match(video.src, /^\/media\/[a-f0-9]{32}\.mp4$/); assert.match(video.poster, /^\/media\/[a-f0-9]{32}\.jpg$/);
    assert.notEqual(photo, photo2);
    // 发布页的内置曲库也是外链，且能取到
    const lib = bgmSlot(html);
    assert.ok(lib.length >= 1 && lib.every((t) => /^\/media\/bgm\/[a-z0-9-]+\.mp3$/.test(t.src)), JSON.stringify(lib.map((t) => t.src)));
    const mp3 = await req(env, lib[0].src);
    assert.equal(mp3.status, 200); assert.equal(mp3.headers.get('content-type'), 'audio/mpeg');
    // 图片原样返回，强缓存
    const r = await req(env, photo);
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.match(r.headers.get('cache-control'), /immutable/);
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(JPG));
    // 视频支持 Range（iOS Safari 需要）
    const part = await req(env, video.src, { headers: { Range: 'bytes=0-99' } });
    assert.equal(part.status, 206); assert.equal(part.headers.get('content-range'), 'bytes 0-99/' + MP4.length);
    assert.ok(Buffer.from(await part.arrayBuffer()).equals(MP4.subarray(0, 100)));
    assert.equal((await req(env, video.src, { headers: { Range: 'bytes=' + MP4.length + '-' } })).status, 416);
    // 不存在的、不合规的文件名
    assert.equal((await req(env, '/media/' + 'a'.repeat(32) + '.jpg')).status, 404);
    assert.equal((await req(env, '/media/../state.json')).status, 404);
    assert.equal((await req(env, '/media/bgm/nope.mp3')).status, 404);
    // 发布页、托管编辑器都比离线单文件小得多，并且 gzip 传输
    const offline = (await assemble()).html;
    assert.ok(html.length * 5 < offline.length, html.length + ' vs ' + offline.length);
    const editor = await (await req(env, '/')).text();
    assert.ok(editor.length * 5 < offline.length, 'hosted editor ' + editor.length);
    const demo = embedded(editor).sections.flatMap((s) => s.items.flatMap((i) => (i.media || []).map((m) => m.src)));
    assert.ok(demo.length > 10 && demo.every((u) => /^\/media\/demo\/[a-z0-9.-]+$/.test(u)), demo.join(','));
    assert.equal((await req(env, demo[0])).status, 200);
    assert.ok(bgmSlot(editor).every((t) => t.src.startsWith('/media/bgm/')));
    const gz = await fetch(env.base + url, { headers: { 'Accept-Encoding': 'gzip' }, decompress: false });
    assert.equal(gz.headers.get('content-encoding'), 'gzip');
  } finally { await env.close(); }
});

test('a CDN / object-storage base is used for published media when configured; invalid bases are rejected', async () => {
  const env = await start({ paymentVerifier: async (p) => p, mediaBase: 'https://cdn.example.com/orbit/media/' });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const { url } = await publish(env, cookie, content());
    const html = await (await req(env, url)).text();
    const items = embedded(html).sections[0].items;
    assert.match(items[0].media[0].src, /^https:\/\/cdn\.example\.com\/orbit\/media\/[a-f0-9]{32}\.jpg$/);
    assert.ok(bgmSlot(html).every((t) => t.src.startsWith('https://cdn.example.com/orbit/media/bgm/')));
  } finally { await env.close(); }
  assert.equal(mediaBaseFromEnv({}), '/media/');
  assert.equal(mediaBaseFromEnv({ ORBIT_MEDIA_BASE_URL: 'https://cdn.example.com/m' }), 'https://cdn.example.com/m/');
  for (const bad of ['http://cdn.example.com/', 'https://u:p@cdn.example.com/', 'javascript:alert(1)', 'https://cdn.example.com/?x=1']) assert.throws(() => mediaBaseFromEnv({ ORBIT_MEDIA_BASE_URL: bad }), bad);
});

test('the offline build stays self-contained, and externalize → inline round-trips byte-for-byte', async () => {
  const { html } = await assemble();
  const c = embedded(html);
  const srcs = c.sections.flatMap((s) => s.items.flatMap((i) => (i.media || []).flatMap((m) => [m.src, m.poster].filter(Boolean))));
  assert.ok(srcs.length > 10 && srcs.every((s) => s.startsWith('data:')), 'every demo media in the offline file is a data URI');
  assert.ok(bgmSlot(html).every((t) => t.src.startsWith('data:audio/')));
  const media = createMemoryMedia(), copy = content();
  const { names } = await externalizeMedia(copy, media);
  assert.equal(names.size, 4);
  assert.deepEqual([...mediaRefs(copy)].sort(), [...names].sort());
  await inlineMediaRefs(copy, media);
  assert.deepEqual(copy, content());
});

test('publishing from the hosted editor copies demo media (/media/demo/…) into hashed files', async () => {
  const env = await start({ paymentVerifier: async (p) => p });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const demo = embedded(await (await req(env, '/')).text());
    const { url } = await publish(env, cookie, demo);
    const srcs = embedded(await (await req(env, url)).text()).sections.flatMap((s) => s.items.flatMap((i) => (i.media || []).flatMap((m) => [m.src, m.poster].filter(Boolean))));
    assert.ok(srcs.length > 5 && srcs.every((u) => /^\/media\/[a-f0-9]{32}\.(jpg|mp4)$/.test(u)), srcs.join(','));
  } finally { await env.close(); }
});

test('the owner can export the published page (offline HTML or JSON) and delete it; media is reclaimed only when unused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-media-'));
  const env = await start({ stateFile: join(dir, 'state.json'), paymentVerifier: async (p) => p });
  try {
    const owner = cookieOf(await req(env, '/api/product')), stranger = cookieOf(await req(env, '/api/product'));
    const a = await publish(env, owner, content(), { slug: 'my-little-orbit', password: 'xingxing' });
    const b = await publish(env, owner, content('二'));          // 同样的照片，第二个主页
    const files = async () => (await readdir(join(dir, 'media'), { recursive: true })).filter((f) => /\.(jpg|mp4)$/.test(f));
    assert.equal((await files()).length, 4, 'identical media is stored once');
    // 我的主页列表只给下单的会话
    const mine = await (await req(env, '/api/pages/mine', { cookie: owner })).json();
    assert.deepEqual(mine.pages.map((p) => p.slug).sort(), [a.slug, b.slug].sort());
    assert.equal(mine.pages.find((p) => p.slug === a.slug).password, true);
    assert.deepEqual((await (await req(env, '/api/pages/mine', { cookie: stranger })).json()).pages, []);
    // 导出离线网页：媒体重新内联，没有外链；带密码的主页内容也能导出给主人
    const ex = await req(env, '/api/pages/' + a.slug + '/export', { cookie: owner });
    assert.equal(ex.status, 200);
    assert.match(ex.headers.get('content-disposition'), /attachment/);
    const exHtml = await ex.text(), exContent = embedded(exHtml);
    assert.ok(exContent.sections[0].items[0].media[0].src.startsWith('data:image/jpeg;base64,'));
    assert.ok(!/\/media\//.test(JSON.stringify(exContent)) && bgmSlot(exHtml).every((t) => t.src.startsWith('data:audio/')), 'no external media references in the offline export');
    assert.ok(!/data-orbit-mode="visitor"/.test(exHtml), 'exported file opens as an editable offline page');
    const js = await (await req(env, '/api/pages/' + a.slug + '/export?format=json', { cookie: owner })).json();
    assert.equal(js.format, 'orbit-page-export'); assert.equal(js.slug, a.slug);
    assert.equal(js.content.sections[0].items[1].media[0].src, 'data:video/mp4;base64,' + MP4.toString('base64'));
    // 别人不能导出、不能删除
    assert.equal((await req(env, '/api/pages/' + a.slug + '/export', { cookie: stranger })).status, 404);
    assert.equal((await req(env, '/api/pages/' + a.slug + '/delete', { cookie: stranger, body: { confirm: a.slug } })).status, 404);
    assert.equal((await req(env, '/api/pages/' + a.slug + '/delete', { cookie: owner, body: { confirm: 'nope' } })).status, 400);
    // 删除第一个：共享的媒体还在被第二个主页引用，不能删
    const photo = embedded(await (await req(env, b.url)).text()).sections[0].items[0].media[0].src;
    const del = await (await req(env, '/api/pages/' + a.slug + '/delete', { cookie: owner, body: { confirm: a.slug } })).json();
    assert.equal(del.ok, true); assert.equal(del.mediaRemoved, 0);
    const gone = await req(env, a.url);
    assert.equal(gone.status, 404); assert.match(await gone.text(), /找不到了/);
    assert.equal((await req(env, photo)).status, 200);
    assert.equal((await req(env, '/api/pages', { cookie: owner, body: { orderId: a.order.id } })).status, 410, 'a deleted page cannot be silently re-created');
    const order = await (await req(env, '/api/orders/' + a.order.id, { cookie: owner })).json();
    assert.equal(order.status, 'deleted'); assert.equal(order.url, undefined);
    // 短网址立即释放，别人可以用
    const other = await publish(env, stranger, { version: 1, profile: { name: '别人' }, sections: [{ id: 's', name: 'S', items: [{ id: 'x', title: 'X' }] }] }, { slug: 'my-little-orbit' });
    assert.equal(other.slug, 'my-little-orbit');
    // 删除第二个：媒体没人用了，文件回收
    const del2 = await (await req(env, '/api/pages/' + b.slug + '/delete', { cookie: owner, body: { confirm: b.slug } })).json();
    assert.equal(del2.mediaRemoved, 4);
    assert.equal((await files()).length, 0);
    assert.equal((await req(env, photo)).status, 404);
    const snaps = await readdir(join(dir, 'snapshots'));
    assert.ok(!snaps.includes(a.order.id + '.json') && !snaps.includes(b.order.id + '.json'), 'snapshots are removed');
    const state = JSON.parse(await readFile(join(dir, 'state.json'), 'utf8'));
    assert.equal(state.orders[a.order.id].transactionId, 'TX-' + a.order.id, 'the payment record is kept');
    assert.equal(state.orders[a.order.id].passwordHash, null);
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});
