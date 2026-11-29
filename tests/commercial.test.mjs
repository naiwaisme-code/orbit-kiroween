import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createApp } from '../server/app.mjs';
import { providersFromEnv, usableProviders } from '../server/payments/index.mjs';

const run = promisify(execFile);
const CLI = new URL('../server/cli.mjs', import.meta.url).pathname;
const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
const embedded = (html) => JSON.parse(html.match(/<script\b(?=[^>]*\bid=["']orbit-content["'])[^>]*>([\s\S]*?)<\/script>/i)[1]);
const content = () => ({ version: 1, profile: { name: '记忆测试' }, settings: { showDrafts: false },
  sections: [
    { id: 'projects', name: '项目', items: [{ id: 'p1', title: '公开项目' }] },
    { id: 'memories', name: '记忆柜', kind: 'memory', items: [
      { id: 'm1', title: '公开的记忆', date: '2024.05.01', place: '大理', mood: '平静' },
      { id: 'm2', title: 'PRIVATE_SENTINEL', private: true, body: '只有我知道', date: '2025.01.01' },
    ] },
  ] });
async function start(options) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const req = (env, path, { cookie, body, headers = {} } = {}) => fetch(env.base + path, { method: body === undefined ? 'GET' : 'POST',
  headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

test('private memories are stripped before the order snapshot is stored and never reach the public page', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-priv-')), stateFile = join(dir, 'state.json');
  const env = await start({ stateFile, paymentVerifier: async (p) => p });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content() } })).json();
    assert.match(order.ticket, /^[A-Za-z0-9_-]{32}$/);
    const files = await readdir(join(dir, 'snapshots'));
    assert.deepEqual(files, [order.id + '.json']);
    const snap = await readFile(join(dir, 'snapshots', files[0]), 'utf8');
    assert.equal(snap.includes('PRIVATE_SENTINEL'), false); assert.equal(snap.includes('只有我知道'), false);
    assert.equal((await readFile(stateFile, 'utf8')).includes(order.ticket), false, 'only the ticket digest is stored');
    await env.app.confirmPayment({ orderId: order.id, amount: 100, currency: 'CNY', paid: true, transactionId: 'priv-1' });
    const page = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
    const html = await (await req(env, page.url)).text();
    assert.equal(html.includes('PRIVATE_SENTINEL'), false);
    const data = embedded(html);
    assert.deepEqual(data.sections[1].items.map((i) => i.title), ['公开的记忆']);
    assert.equal(data.sections[1].kind, 'memory');
    assert.match(html, /id="btnSavePage"[^>]*hidden/); assert.match(html, /id="btnStudio"[^>]*hidden/);
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});

test('checkout needs a configured provider; ticket authorizes the mini-program pay page; notify has no default route', async () => {
  const env = await start({});
  try {
    const owner = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie: owner, body: { content: content() } })).json();
    // 没有会话、没有 ticket → 404；错误 ticket → 404
    assert.equal((await req(env, `/api/orders/${order.id}/checkout`, { body: { channel: 'wechat_miniprogram' } })).status, 404);
    assert.equal((await req(env, `/api/orders/${order.id}/checkout`, { body: { channel: 'wechat_miniprogram', ticket: 'A'.repeat(32) } })).status, 404);
    // 正确 ticket（小程序原生页没有网页 Cookie）→ 通过鉴权，但因为没有可用支付渠道 → 503
    const viaTicket = await req(env, `/api/orders/${order.id}/checkout`, { body: { channel: 'wechat_miniprogram', ticket: order.ticket, code: 'abc' } });
    assert.equal(viaTicket.status, 503); assert.equal((await viaTicket.json()).error, 'PAYMENT_NOT_CONFIGURED');
    assert.equal((await req(env, `/api/orders/${order.id}/checkout`, { cookie: owner, body: { channel: 'alipay_wap' } })).status, 503);
    assert.equal((await req(env, `/api/orders/${order.id}/checkout`, { cookie: owner, body: { channel: 'bank_transfer' } })).status, 400);
    for (const p of ['wechatpay', 'alipay', 'douyin', 'dev', 'mock']) assert.equal((await req(env, '/api/pay/notify/' + p, { body: { orderId: order.id, paid: true } })).status, 404);
    assert.equal((await (await req(env, '/api/orders/' + order.id, { cookie: owner })).json()).status, 'pending');
  } finally { await env.close(); }
});

test('payment adapters are stubs: even fully configured, they are not usable until implemented', () => {
  const env = { ORBIT_WECHATPAY_MCHID: '1', ORBIT_WECHATPAY_PRIVATE_KEY_FILE: '/x', ORBIT_WECHATPAY_SERIAL_NO: 's', ORBIT_WECHATPAY_APIV3_KEY_FILE: '/y', ORBIT_WECHATPAY_NOTIFY_URL: 'https://e/n', ORBIT_WECHATPAY_APPID: 'wx1',
    ORBIT_ALIPAY_APPID: '2021', ORBIT_ALIPAY_PRIVATE_KEY_FILE: '/a', ORBIT_ALIPAY_PUBLIC_KEY_FILE: '/b', ORBIT_ALIPAY_NOTIFY_URL: 'https://e/a',
    ORBIT_DOUYIN_APPID: 'tt1', ORBIT_DOUYIN_PRIVATE_KEY_FILE: '/c', ORBIT_DOUYIN_PLATFORM_PUBLIC_KEY_FILE: '/d', ORBIT_DOUYIN_KEY_VERSION: '1', ORBIT_DOUYIN_NOTIFY_URL: 'https://e/d' };
  const providers = providersFromEnv(env);
  assert.equal(providers.length, 3);
  assert.equal(providers[0].configured, true, 'wechat adapter sees complete config');
  assert.ok(providers.every((p) => p.implemented === false));
  assert.deepEqual(providersFromEnv({}), []);
  assert.deepEqual(usableProviders(providers), []);
});

test('a fake provider that is implemented gets a notify route whose verified result publishes exactly once', async () => {
  const fake = { id: 'fakepay', implemented: true, configured: true, channels: ['wechat_native'],
    async createCheckout({ order }) { return { type: 'qrcode', codeUrl: 'weixin://wxpay/bizpayurl?pr=' + order.id }; },
    async verifyNotify({ rawBody }) { const b = JSON.parse(rawBody); return b.sig === 'ok' ? { verified: { orderId: b.id, paid: true, amount: 100, currency: 'CNY', transactionId: 'tx-' + b.id }, ack: { status: 200, body: 'SUCCESS' } } : { ack: { status: 401, body: 'FAIL' } }; } };
  const env = await start({ paymentProviders: [fake] });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    assert.deepEqual((await (await req(env, '/api/product', { cookie })).json()).channels, ['wechat_native']);
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content() } })).json();
    assert.equal((await (await req(env, `/api/orders/${order.id}/checkout`, { cookie, body: { channel: 'wechat_native' } })).json()).type, 'qrcode');
    assert.equal((await req(env, '/api/pay/notify/fakepay', { body: { id: order.id, sig: 'bad' } })).status, 401);
    assert.equal((await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).status, 403);
    for (let i = 0; i < 2; i++) assert.equal((await req(env, '/api/pay/notify/fakepay', { body: { id: order.id, sig: 'ok' } })).status, 200);
    assert.equal((await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).status, 201);
    assert.equal((await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).status, 200);
    assert.equal((await req(env, `/api/orders/${order.id}/checkout`, { cookie, body: { channel: 'wechat_native' } })).status, 409);
  } finally { await env.close(); }
});

test('dev CLI marks an order paid across processes; dev orders cannot be published by a non-dev server', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-cli-')), stateFile = join(dir, 'state.json');
  const devEnv = await start({ stateFile, devPayments: true });
  try {
    const product = await req(devEnv, '/api/product'), cookie = cookieOf(product);
    assert.equal((await product.json()).devPayments, true);
    const order = await (await req(devEnv, '/api/orders', { cookie, body: { content: content() } })).json();
    assert.equal((await req(devEnv, '/api/pages', { cookie, body: { orderId: order.id } })).status, 403);
    await assert.rejects(run(process.execPath, [CLI, 'dev:mark-paid', order.id], { env: { ...process.env, ORBIT_STATE_FILE: stateFile, NODE_ENV: 'production' } }), /NODE_ENV=production/);
    await assert.rejects(run(process.execPath, [CLI, 'dev:mark-paid', '../../etc/passwd'], { env: { ...process.env, ORBIT_STATE_FILE: stateFile } }));
    const out = await run(process.execPath, [CLI, 'dev:mark-paid', order.id], { env: { ...process.env, ORBIT_STATE_FILE: stateFile, NODE_ENV: 'development' } });
    assert.match(out.stdout, /已标记/); assert.match(out.stdout, /不会扣款/);
    // 正在运行的服务进程读取到磁盘上的变化
    assert.equal((await (await req(devEnv, '/api/orders/' + order.id, { cookie })).json()).status, 'paid');
    const prodEnv = await start({ stateFile });
    try { assert.equal((await req(prodEnv, '/api/pages', { cookie, body: { orderId: order.id } })).status, 403); } finally { await prodEnv.close(); }
    const results = await Promise.all([1, 2, 3].map(() => req(devEnv, '/api/pages', { cookie, body: { orderId: order.id } })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 201]);
    const again = await run(process.execPath, [CLI, 'dev:mark-paid', order.id], { env: { ...process.env, ORBIT_STATE_FILE: stateFile, NODE_ENV: 'development' } });
    assert.match(again.stdout, /published/, 'idempotent');
    const list = await run(process.execPath, [CLI, 'orders', '--dev'], { env: { ...process.env, ORBIT_STATE_FILE: stateFile } });
    assert.match(list.stdout, new RegExp(order.id + '.*published.*\\[dev\\]'));
  } finally { await devEnv.close(); await rm(dir, { recursive: true, force: true }); }
});

test('devPayments cannot be combined with a public origin; serve refuses unsafe flags', async () => {
  await assert.rejects(createApp({ devPayments: true, allowedOrigins: ['https://orbit.example'] }), /localhost/);
  await assert.rejects(run(process.execPath, [CLI, 'serve', '--host', '0.0.0.0']), /--origin/);
  await assert.rejects(run(process.execPath, [CLI, 'serve', '--dev', '--origin', 'https://orbit.example']), /--dev/);
  await assert.rejects(run(process.execPath, [CLI, 'serve', '--host', '0.0.0.0', '--origin', 'http://orbit.example']), /https/);
});

test('editor root serves the assembled demo; verify files are served only from verify/ and only as plain .txt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-verify-'));
  await mkdir(join(dir, 'v')); await writeFile(join(dir, 'v', 'MP_verify_abc123.txt'), 'abc123'); await writeFile(join(dir, 'v', 'evil.html'), '<script>');
  const env = await start({ verifyDir: join(dir, 'v') });
  try {
    const root = await req(env, '/');
    assert.match(root.headers.get('content-security-policy'), /object-src 'none'/);
    const html = await root.text();
    assert.equal(embedded(html).profile.name, '林予星');
    const v = await req(env, '/MP_verify_abc123.txt');
    assert.equal(v.status, 200); assert.equal(await v.text(), 'abc123'); assert.match(v.headers.get('content-type'), /text\/plain/);
    for (const p of ['/evil.html', '/missing.txt', '/../v/MP_verify_abc123.txt', '/%2e%2e/package.json']) assert.ok([400, 404].includes((await req(env, p)).status), p);
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});
