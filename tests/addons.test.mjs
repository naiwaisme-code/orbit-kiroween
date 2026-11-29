import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createApp, ADDONS, PRODUCT } from '../server/app.mjs';

const run = promisify(execFile);
const CLI = new URL('../server/cli.mjs', import.meta.url).pathname;
const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
const embedded = (html) => JSON.parse(html.match(/<script\b(?=[^>]*\bid=["']orbit-content["'])[^>]*>([\s\S]*?)<\/script>/i)[1]);
const content = () => ({ version: 1, profile: { name: '加购测试', anniversaries: [{ name: '毕业', date: '2025.06.20', yearly: true }] },
  settings: { showDrafts: false, gift: { on: true, to: '小满', from: '予星', message: 'GIFT_MESSAGE' } },
  sections: [
    { id: 'projects', name: '项目', items: [{ id: 'p1', title: 'PUBLIC_PROJECT', body: 'PROJECT_BODY' }] },
    { id: 'memories', name: '记忆柜', kind: 'memory', items: [
      { id: 'm1', title: '写给 2099 年的自己', date: '2026.01.01', letter: true, sealUntil: '2099.01.01', body: 'CAPSULE_SECRET', media: [{ type: 'image', src: 'https://example.com/capsule.jpg' }] },
      { id: 'm2', title: '已经拆开的胶囊', date: '2019.01.01', sealUntil: '2020.01.01', body: 'OPENED_TEXT', first: true },
    ] },
  ] });
async function start(options) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const req = (env, path, { cookie, body } = {}) => fetch(env.base + path, { method: body === undefined ? 'GET' : 'POST',
  headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const paid = (order, amount, tx) => ({ orderId: order.id, amount, currency: 'CNY', paid: true, transactionId: tx });

test('add-on prices are computed by the server and the paid amount must match the order', async () => {
  const env = await start({ paymentVerifier: async (p) => p });
  try {
    const product = await (await req(env, '/api/product')).json();
    assert.deepEqual(product.addons, ADDONS);
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content(), addons: { password: 'xingxing', slug: 'lin-yuxing' }, amount: 1 } })).json();
    assert.equal(order.amount, PRODUCT.amount + ADDONS.password + ADDONS.slug);
    assert.deepEqual(order.addons, ['password', 'slug']);
    await assert.rejects(env.app.confirmPayment(paid(order, 100, 'tx-short')), (e) => e.code === 'INVALID_PAYMENT');
    const ok = await env.app.confirmPayment(paid(order, order.amount, 'tx-full'));
    assert.equal(ok.status, 'paid');
    const page = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
    assert.equal(page.url, '/u/lin-yuxing');
  } finally { await env.close(); }
});

test('vanity slugs are validated, reserved words refused and a pending reservation blocks others', async () => {
  const env = await start({});
  try {
    const a = cookieOf(await req(env, '/api/product')), b = cookieOf(await req(env, '/api/product'));
    for (const slug of ['ab', 'Lin_Yuxing', '-abc', 'abc-', 'a--b', '../x', 'x'.repeat(33)]) {
      const r = await req(env, '/api/orders', { cookie: a, body: { content: content(), addons: { slug } } });
      assert.equal(r.status, 400, slug);
    }
    assert.equal((await req(env, '/api/orders', { cookie: a, body: { content: content(), addons: { slug: 'admin' } } })).status, 409);
    assert.equal((await req(env, '/api/orders', { cookie: a, body: { content: content(), addons: { slug: 'xiaoman' } } })).status, 201);
    const taken = await req(env, '/api/orders', { cookie: b, body: { content: content(), addons: { slug: 'xiaoman' } } });
    assert.equal(taken.status, 409); assert.equal((await taken.json()).error, 'SLUG_TAKEN');
    for (const password of ['abc', 'x'.repeat(33), 1234]) assert.equal((await req(env, '/api/orders', { cookie: a, body: { content: content(), addons: { password } } })).status, 400);
  } finally { await env.close(); }
});

test('password pages show only a lock screen until unlocked; wrong passwords are rate limited', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-lock-')), stateFile = join(dir, 'state.json');
  const env = await start({ stateFile, paymentVerifier: async (p) => p });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content(), addons: { password: '星星-2026' } } })).json();
    await env.app.confirmPayment(paid(order, PRODUCT.amount + ADDONS.password, 'tx-lock'));
    const { url } = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
    assert.match(url, /^\/u\/[A-Za-z0-9_-]{24}$/);
    const state = await readFile(stateFile, 'utf8');
    assert.equal(state.includes('星星-2026'), false, 'only a scrypt hash is stored');
    assert.match(state, /scrypt\$16384\$/);
    const locked = await (await req(env, url)).text();
    assert.match(locked, /这个星轨上了锁/);
    assert.equal(locked.includes('PUBLIC_PROJECT'), false);
    assert.equal((await req(env, '/api/pages/' + url.slice(3) + '/likes')).status, 403);
    const wrong = await req(env, url + '/unlock', { body: { password: 'nope' } });
    assert.equal(wrong.status, 403);
    const good = await req(env, url + '/unlock', { body: { password: '星星-2026' } });
    assert.equal(good.status, 200);
    const unlock = cookieOf(good);
    assert.match(unlock, /^orbit_unlock_/);
    const html = await (await req(env, url, { cookie: unlock })).text();
    assert.equal(embedded(html).sections[0].items[0].title, 'PUBLIC_PROJECT');
    assert.equal((await req(env, url, { cookie: unlock.replace(/=.*/, '=forged') })).status, 200);
    assert.match(await (await req(env, url, { cookie: unlock.replace(/=.*/, '=forged') })).text(), /这个星轨上了锁/);
    let last;
    for (let i = 0; i < 10; i++) last = await req(env, url + '/unlock', { body: { password: 'nope' + i } });
    assert.equal(last.status, 429);
    assert.equal((await req(env, url + '/unlock', { body: { password: '星星-2026' } })).status, 429, 'limit applies even to the right password');
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});

test('time capsules stay sealed on the public page until the server date, but the snapshot keeps them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-seal-')), stateFile = join(dir, 'state.json');
  let now = Date.UTC(2026, 10, 14, 12);
  const env = await start({ stateFile, paymentVerifier: async (p) => p, clock: () => now });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content() } })).json();
    await env.app.confirmPayment(paid(order, 100, 'tx-seal'));
    const { url } = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
    const html = await (await req(env, url)).text();
    assert.equal(html.includes('CAPSULE_SECRET'), false);
    assert.equal(html.includes('capsule.jpg'), false);
    assert.equal(html.includes('OPENED_TEXT'), true);
    const data = embedded(html), capsule = data.sections[1].items.find((i) => i.id === 'm1');
    assert.equal(capsule.sealed, true); assert.equal(capsule.sealUntil, '2099.01.01'); assert.equal(capsule.letter, true);
    assert.equal(data.settings.gift.message, 'GIFT_MESSAGE');
    assert.equal(data.profile.anniversaries[0].name, '毕业');
    const snap = await readFile(join(dir, 'snapshots', order.id + '.json'), 'utf8');
    assert.equal(snap.includes('CAPSULE_SECRET'), true);
    now = Date.UTC(2099, 0, 1, 0);   // 北京时间 2099.01.01 08:00
    const opened = await (await req(env, url)).text();
    assert.equal(opened.includes('CAPSULE_SECRET'), true);
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});

test('likes count once per session and never accept text', async () => {
  const env = await start({ paymentVerifier: async (p) => p });
  try {
    const a = cookieOf(await req(env, '/api/product')), b = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie: a, body: { content: content() } })).json();
    await env.app.confirmPayment(paid(order, 100, 'tx-like'));
    const { url } = await (await req(env, '/api/pages', { cookie: a, body: { orderId: order.id } })).json();
    const slug = url.slice(3);
    assert.deepEqual(await (await req(env, '/api/pages/' + slug + '/likes', { cookie: a })).json(), { count: 0, liked: false });
    assert.deepEqual(await (await req(env, '/api/pages/' + slug + '/like', { cookie: a, body: { text: '<script>' } })).json(), { count: 1, liked: true });
    assert.deepEqual(await (await req(env, '/api/pages/' + slug + '/like', { cookie: a, body: {} })).json(), { count: 1, liked: true });
    assert.deepEqual(await (await req(env, '/api/pages/' + slug + '/like', { cookie: b, body: {} })).json(), { count: 2, liked: true });
    assert.equal((await req(env, '/api/pages/nope-nope/likes', { cookie: a })).status, 404);
  } finally { await env.close(); }
});

test('dev CLI marks an add-on order paid with the order amount and the vanity slug is published', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-cli-addon-')), stateFile = join(dir, 'dev-state.json');
  const env = await start({ stateFile, devPayments: true });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content(), channel: 'dev', addons: { slug: 'star-gift' } } })).json();
    assert.equal(order.amount, 600);
    const out = await run(process.execPath, [CLI, 'dev:mark-paid', order.id], { env: { ...process.env, ORBIT_STATE_FILE: stateFile, NODE_ENV: 'development' } });
    assert.match(out.stdout, /已标记/);
    const page = await req(env, '/api/pages', { cookie, body: { orderId: order.id } });
    assert.equal(page.status, 201);
    assert.equal((await page.json()).url, '/u/star-gift');
    assert.equal((await req(env, '/u/star-gift')).status, 200);
    assert.deepEqual((await readdir(join(dir, 'snapshots'))).length, 1);
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});
