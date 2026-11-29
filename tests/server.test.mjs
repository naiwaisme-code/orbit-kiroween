import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, PRODUCT, ADDONS, MAX_REQUEST_BYTES } from '../server/app.mjs';

const content = (name = '测试主页') => ({ version: 1, profile: { name, role: '测试设计师' }, settings: { showDrafts: true, world: 'shelf' }, sections: [{ id: 'projects', name: '项目', hue: 'sky', shape: 'cube', items: [{ id: 'project-a', title: '测试项目', summary: '只用于自动测试' }] }] });
const cookieOf = response => response.headers.get('set-cookie')?.split(';')[0] || '';
async function start(options = {}) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, server, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}
async function request(env, path, { cookie, body, headers = {}, method = body === undefined ? 'GET' : 'POST' } = {}) {
  return fetch(env.base + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
async function user(env) { const response = await request(env, '/api/product'); assert.equal(response.status, 200); return cookieOf(response); }
async function order(env, cookie, raw = content(), extra = {}) {
  const response = await request(env, '/api/orders', { cookie, body: { content: raw, ...extra } });
  assert.equal(response.status, 201); return response.json();
}
const embedded = html => JSON.parse(html.match(/<script\b(?=[^>]*\bid=["']orbit-content["'])[^>]*>([\s\S]*?)<\/script>/i)[1]);

test('product price is server-owned and unconfigured payment cannot create a public page', async () => {
  const env = await start();
  try {
    const productResponse = await request(env, '/api/product');
    assert.deepEqual(await productResponse.json(), { ...PRODUCT, addons: { ...ADDONS }, paymentAvailable: false, channels: [], devPayments: false, paymentMode: 'not_configured' });
    const cookie = cookieOf(productResponse);
    assert.match(productResponse.headers.get('set-cookie'), /HttpOnly/);
    assert.match(productResponse.headers.get('set-cookie'), /SameSite=Lax/);
    const created = await order(env, cookie, content(), { amount: 1, currency: 'USD', paid: true, status: 'paid', owner: 'someone-else' });
    assert.equal(created.amount, 100); assert.equal(created.currency, 'CNY'); assert.equal(created.status, 'pending');
    const result = await request(env, '/api/pages', { cookie, body: { orderId: created.id, paid: true, amount: 100, content: content('伪造') } });
    assert.equal(result.status, 403); assert.equal((await result.json()).error, 'PAYMENT_REQUIRED');
    await assert.rejects(env.app.confirmPayment({ orderId: created.id, amount: 100, currency: 'CNY', paid: true, transactionId: 'forged' }), error => error.code === 'PAYMENT_NOT_CONFIGURED');
    for (const path of ['/api/mock-pay', '/api/confirm-payment', '/api/payments/confirm']) {
      assert.equal((await request(env, path, { cookie, body: { orderId: created.id, paid: true } })).status, 404);
    }
  } finally { await env.close(); }
});

test('only the owning anonymous session can read or publish an order', async () => {
  const env = await start();
  try {
    const owner = await user(env), stranger = await user(env), created = await order(env, owner);
    assert.notEqual(owner, stranger);
    assert.equal((await request(env, '/api/orders/' + created.id, { cookie: owner })).status, 200);
    assert.equal((await request(env, '/api/orders/' + created.id, { cookie: stranger })).status, 404);
    assert.equal((await request(env, '/api/pages', { cookie: stranger, body: { orderId: created.id } })).status, 404);
    assert.equal((await request(env, '/api/orders/' + created.id)).status, 404);
    const forged = 'orbit_session=' + 'A'.repeat(43);
    const response = await request(env, '/api/orders/' + created.id, { cookie: forged });
    assert.equal(response.status, 404); assert.notEqual(cookieOf(response), forged);
  } finally { await env.close(); }
});

test('verified payment allows one immutable page and concurrent creation is idempotent', async () => {
  const receipts = new Map();
  const env = await start({ paymentVerifier: async proof => receipts.get(proof) });
  try {
    const owner = await user(env), stranger = await user(env), initial = content('订单中的名字'), created = await order(env, owner, initial);
    receipts.set('paid-proof', { orderId: created.id, amount: 100, currency: 'CNY', paid: true, transactionId: 'provider:transaction-1' });
    assert.equal((await env.app.confirmPayment('paid-proof')).status, 'paid');
    const results = await Promise.all(Array.from({ length: 4 }, () => request(env, '/api/pages', { cookie: owner, body: { orderId: created.id, content: content('发布时伪造'), slug: 'attacker' } })));
    assert.equal(results.filter(response => response.status === 201).length, 1);
    assert.equal(results.filter(response => response.status === 200).length, 3);
    const values = await Promise.all(results.map(response => response.json()));
    assert.equal(new Set(values.map(value => value.url)).size, 1);
    assert.match(values[0].url, /^\/u\/[A-Za-z0-9_-]{24}$/);
    const html = await (await request(env, values[0].url)).text();
    assert.equal(embedded(html).profile.name, '订单中的名字');
    assert.match(html, /<html\b[^>]*data-orbit-mode="visitor"/i);
    assert.equal((await request(env, '/api/pages', { cookie: stranger, body: { orderId: created.id } })).status, 404);
    assert.equal((await request(env, values[0].url, { cookie: stranger })).status, 200);
    assert.equal((await env.app.confirmPayment('paid-proof')).status, 'published');
    const status = await (await request(env, '/api/orders/' + created.id, { cookie: owner })).json();
    assert.equal(status.url, values[0].url); assert.equal(status.status, 'published');
  } finally { await env.close(); }
});

test('trusted confirmations still require exact amount, currency, success and unique transaction', async () => {
  const env = await start({ paymentVerifier: async proof => proof });
  try {
    const owner = await user(env), first = await order(env, owner), second = await order(env, owner);
    const valid = { orderId: first.id, amount: 100, currency: 'CNY', paid: true, transactionId: 'unique-provider-transaction' };
    for (const changed of [{ amount: 1 }, { amount: '100' }, { currency: 'USD' }, { paid: false }, { transactionId: '' }]) {
      await assert.rejects(env.app.confirmPayment({ ...valid, ...changed }), error => error.code === 'INVALID_PAYMENT');
    }
    await env.app.confirmPayment(valid);
    await assert.rejects(env.app.confirmPayment({ ...valid, orderId: second.id }), error => error.code === 'TRANSACTION_REUSED');
    await assert.rejects(env.app.confirmPayment({ ...valid, transactionId: 'another-transaction' }), error => error.code === 'ORDER_ALREADY_PAID');
    assert.equal((await request(env, '/api/pages', { cookie: owner, body: { orderId: second.id } })).status, 403);
  } finally { await env.close(); }
});

test('published payload safely encodes script delimiters and removes hidden drafts', async () => {
  const env = await start({ paymentVerifier: async proof => proof });
  try {
    const owner = await user(env), raw = content('安全展示');
    raw.settings.showDrafts = false;
    raw.sections[0].items[0].body = '</ScRiPt><script>globalThis.ORBIT_ATTACK=true</script><!-- & >';
    raw.sections[0].items[0].links = [{ label: 'bad', href: 'javascript:alert(1)' }];
    raw.sections[0].items[0].media = [{ type: 'image', src: 'assets/cover.svg', alt: '封面' }];
    raw.sections[0].items.push({ title: 'HIDDEN_DRAFT_SENTINEL', draft: true });
    const created = await order(env, owner, raw);
    await env.app.confirmPayment({ orderId: created.id, amount: 100, currency: 'CNY', paid: true, transactionId: 'escape-test' });
    const page = await (await request(env, '/api/pages', { cookie: owner, body: { orderId: created.id } })).json();
    const html = await (await request(env, page.url)).text();
    assert.equal(html.includes('HIDDEN_DRAFT_SENTINEL'), false);
    const payloadText = html.match(/<script\b(?=[^>]*\bid=["']orbit-content["'])[^>]*>([\s\S]*?)<\/script>/i)[1];
    assert.equal(/[<>&\u2028\u2029]/.test(payloadText), false);
    const item = embedded(html).sections[0].items[0];
    assert.equal(item.body, raw.sections[0].items[0].body); assert.deepEqual(item.links, []);
    assert.equal(item.media[0].src, '/assets/cover.svg');
    assert.equal([...html.matchAll(/<script\b/gi)].length, 7);   // 内置曲库 + 伙伴资源 + 主页专属伙伴（JSON）+ 市场配置（JSON）+ 内容（JSON）+ 页面脚本 + 横竖屏档
  } finally { await env.close(); }
});

test('static paths, JSON content type, cross-site requests and byte limits are protected', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orbit-assets-'));
  await mkdir(join(directory, 'assets')); await writeFile(join(directory, 'assets', 'cover.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(directory, 'assets', '.private.svg'), 'private'); await writeFile(join(directory, 'assets', 'secret.json'), '{"secret":true}');
  const env = await start({ assetsDir: join(directory, 'assets'), maxRequestBytes: 2048 });
  try {
    const owner = await user(env);
    assert.equal(MAX_REQUEST_BYTES, 96 * 1024 * 1024);
    assert.equal((await request(env, '/')).status, 200); assert.equal((await request(env, '/assets/cover.svg')).status, 200);
    for (const path of ['/server/app.mjs', '/src/index.html', '/.runtime/state.json', '/package.json', '/assets/secret.json', '/assets/.private.svg', '/assets/../server/app.mjs', '/assets/%2e%2e/server/app.mjs', '/assets/%252e%252e/server/app.mjs']) {
      assert.equal((await request(env, path)).status, 404, path);
    }
    for (const path of ['/assets/%2f..%2fserver/app.mjs', '/assets/%5cserver/app.mjs', '/assets/%00cover.svg']) assert.equal((await request(env, path)).status, 400);
    assert.equal((await request(env, '/api/orders', { cookie: owner, body: { content: content() }, headers: { Origin: 'https://evil.invalid' } })).status, 403);
    assert.equal((await request(env, '/api/orders', { cookie: owner, body: { content: content() }, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await request(env, '/api/orders', { cookie: owner, body: { content: content() }, headers: { 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await request(env, '/api/orders', { cookie: owner, body: { content: content(), padding: 'x'.repeat(3000) } })).status, 413);
    const chunkedStatus = await new Promise((resolveStatus, reject) => {
      const req = http.request(env.base + '/api/orders', { method: 'POST', headers: { Cookie: owner, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, res => { res.resume(); res.on('end', () => resolveStatus(res.statusCode)); });
      req.on('error', reject); req.write('{"padding":"' + 'x'.repeat(3000)); req.end('"}');
    });
    assert.equal(chunkedStatus, 413);
  } finally { await env.close(); await rm(directory, { recursive: true, force: true }); }
});

test('CLI-style atomic persistence survives factory restart without granting another session ownership', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orbit-state-')), stateFile = join(directory, '.runtime', 'state.json');
  const receipt = new Map();
  let env = await start({ stateFile, paymentVerifier: async proof => receipt.get(proof) });
  try {
    const owner = await user(env), created = await order(env, owner, content('持久化主页'));
    receipt.set('receipt', { orderId: created.id, amount: 100, currency: 'CNY', paid: true, transactionId: 'restart-transaction' });
    await env.app.confirmPayment('receipt');
    const page = await (await request(env, '/api/pages', { cookie: owner, body: { orderId: created.id } })).json();
    const disk = JSON.parse(await readFile(stateFile, 'utf8'));
    assert.equal(disk.orders[created.id].status, 'published');
    assert.equal(JSON.stringify(disk).includes(owner.split('=')[1]), false, 'Store only hashes of session bearer tokens');
    await env.close(); env = await start({ stateFile });
    assert.equal((await request(env, '/api/orders/' + created.id, { cookie: owner })).status, 200);
    assert.equal(embedded(await (await request(env, page.url)).text()).profile.name, '持久化主页');
    assert.equal((await request(env, '/api/orders/' + created.id, { cookie: await user(env) })).status, 404);
  } finally { await env.close(); await rm(directory, { recursive: true, force: true }); }
});
