// 陪伴角色：换装包 / 定制伙伴（照片私有、交付后删除、主页专属模型）
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp, ADDONS, PRODUCT } from '../server/app.mjs';
import { assemble } from '../server/assemble.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const JPG = await readFile(join(ROOT, 'content/media/moon-echo-1.jpg'));
const photo = 'data:image/jpeg;base64,' + JPG.toString('base64');
const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
const slot = (html, id) => JSON.parse(html.match(new RegExp('<script\\b(?=[^>]*\\bid=["\']' + id + '["\'])[^>]*>([\\s\\S]*?)</script>', 'i'))[1]);
const content = (outfit = 'mint') => ({ version: 1, profile: { name: '伙伴测试' }, settings: { companions: { on: true, girlName: '小满', catName: '团子', outfitGirl: outfit, outfitCat: 'crown', bond: 12 } },
  sections: [{ id: 'projects', name: '项目', items: [{ id: 'a', title: '项目' }] }] });
async function start() {
  const app = await createApp({ paymentVerifier: async (p) => p }), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const req = (env, path, { cookie, body } = {}) => fetch(env.base + path, { method: body === undefined ? 'GET' : 'POST',
  headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function publish(env, cookie, c, addons) {
  const r = await req(env, '/api/orders', { cookie, body: { content: c, addons } });
  const order = await r.json();
  assert.equal(r.status, 201, JSON.stringify(order));
  await env.app.confirmPayment({ orderId: order.id, amount: order.amount, currency: 'CNY', paid: true, transactionId: 'TX-' + order.id });
  const page = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
  return { order, url: page.url, slug: page.url.slice(3) };
}
const glb = (tag) => { const json = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: tag } }).padEnd(48, ' ')); const b = Buffer.alloc(12 + 8 + json.length);
  b.writeUInt32LE(0x46546C67, 0); b.writeUInt32LE(2, 4); b.writeUInt32LE(b.length, 8); b.writeUInt32LE(json.length, 12); b.writeUInt32LE(0x4E4F534A, 16); json.copy(b, 20); return b; };

test('outfit pack is priced by the server; without it the published page falls back to the free outfits', async () => {
  const env = await start();
  try {
    assert.equal(ADDONS.outfits, 600); assert.equal(ADDONS.companion, 3500);
    const cookie = cookieOf(await req(env, '/api/product'));
    const free = await publish(env, cookie, content());
    assert.equal(free.order.amount, PRODUCT.amount);
    const html = await (await req(env, free.url)).text();
    const c = slot(html, 'orbit-content').settings.companions;
    assert.deepEqual([c.outfitGirl, c.outfitCat, c.girlName, c.catName, c.on], ['default', 'default', '小满', '团子', true]);
    const paid = await publish(env, cookie, content(), { outfits: true });
    assert.equal(paid.order.amount, PRODUCT.amount + ADDONS.outfits);
    const c2 = slot(await (await req(env, paid.url)).text(), 'orbit-content').settings.companions;
    assert.deepEqual([c2.outfitGirl, c2.outfitCat], ['mint', 'crown']);
    // 不认识的服装 id 被清洗掉
    const odd = await publish(env, cookie, content('<script>'), { outfits: true });
    assert.equal(slot(await (await req(env, odd.url)).text(), 'orbit-content').settings.companions.outfitGirl, 'default');
  } finally { await env.close(); }
});

test('custom companion: photos are private, never in the page, deleted on delivery; delivered models become page-specific', async () => {
  const env = await start();
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    // 校验：必须 1–3 张图片
    for (const photos of [[], [photo, photo, photo, photo], ['data:text/html;base64,PGI+']]) {
      const r = await req(env, '/api/orders', { cookie, body: { content: content(), addons: { companion: { photos } } } });
      assert.equal(r.status, 400, JSON.stringify(photos.length));
    }
    const { order, url, slug } = await publish(env, cookie, content(), { companion: { kind: 'pet', note: '橘猫，左耳有缺口', photos: [photo] } });
    assert.equal(order.amount, PRODUCT.amount + ADDONS.companion);
    let html = await (await req(env, url)).text();
    assert.ok(!html.includes('左耳有缺口'), 'note stays private');
    assert.deepEqual(slot(html, 'orbit-companions-page'), {});
    const queue = await env.app.companionQueue();
    assert.equal(queue.length, 1); assert.equal(queue[0].note, '橘猫，左耳有缺口'); assert.equal(queue[0].page, slug);
    const name = queue[0].photos[0];
    assert.ok(await env.app.media.has(name));
    assert.equal((await req(env, '/media/' + name)).status, 404, 'raw photo is not served publicly');
    await assert.rejects(env.app.deliverCompanion(order.id, { cat: Buffer.from('not a model') }), (e) => e.code === 'INVALID_MODEL');
    const r = await env.app.deliverCompanion(order.id, { cat: glb('cat-v1') });
    assert.match(r.companions.cat, /^[a-f0-9]{32}\.glb$/);
    assert.equal(await env.app.media.has(name), false, 'photos deleted after delivery');
    assert.equal((await env.app.companionQueue()).length, 0);
    html = await (await req(env, url)).text();
    const map = slot(html, 'orbit-companions-page');
    assert.equal(map.cat, '/media/' + r.companions.cat);
    const model = await req(env, map.cat);
    assert.equal(model.status, 200); assert.equal(model.headers.get('content-type'), 'model/gltf-binary');
    // 重新交付：旧模型回收
    const r2 = await env.app.deliverCompanion(order.id, { cat: glb('cat-v2') });
    assert.equal(await env.app.media.has(r.companions.cat), false);
    // 删除主页：模型一起删
    await env.app.deletePage(slug);
    assert.equal(await env.app.media.has(r2.companions.cat), false);
  } finally { await env.close(); }
});

test('offline build carries companion art (and models when present) in its slot', async () => {
  const { html } = await assemble({ demo: false }).catch(async () => ({ html: await readFile(join(ROOT, 'dist/index.html'), 'utf8') }));
  const data = slot(html, 'orbit-companions');
  assert.match(data.art.girl, /^data:image\/webp;base64,/); assert.match(data.art.cat, /^data:image\/webp;base64,/);
  assert.equal(typeof data.glb, 'object');
});
