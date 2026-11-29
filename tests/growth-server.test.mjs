// R4 lane S: product.testPayments (M1-S) and demand counters (U4)
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.mjs';
import { createStripeAdapter } from '../server/payments/stripe.mjs';

const ORIGIN = 'https://orbit.example';
async function start(options = {}) {
  const app = await createApp(options), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const stripe = (secretKey) => createStripeAdapter({ secretKey, webhookSecret: 'whsec_' + 'x', publicOrigin: ORIGIN });
const productOf = async (env) => (await fetch(env.base + '/api/product')).json();

test('testPayments is true for an sk_test_ key', async () => {
  const env = await start({ market: 'us', publicOrigin: ORIGIN, paymentProviders: [stripe('sk_' + 'test_' + 'abcdefghijkl')] });
  try { assert.equal((await productOf(env)).testPayments, true); } finally { await env.close(); }
});
test('testPayments is false for an sk_live_ key', async () => {
  const env = await start({ market: 'us', publicOrigin: ORIGIN, paymentProviders: [stripe('sk_' + 'live_' + 'abcdefghijkl')] });
  try { const p = await productOf(env); assert.equal(p.paymentAvailable, true); assert.equal(p.testPayments, false); } finally { await env.close(); }
});
test('testPayments is true for dev payments and false with no payments', async () => {
  const dev = await start({ market: 'us', devPayments: true });
  const none = await start({ market: 'us' });
  try { assert.equal((await productOf(dev)).testPayments, true); assert.equal((await productOf(none)).testPayments, false); }
  finally { await dev.close(); await none.close(); }
});
test('the CN product has no testPayments field', async () => {
  const env = await start({ devPayments: true });
  try { assert.equal('testPayments' in await productOf(env), false); } finally { await env.close(); }
});

test('demand counters: refs, orders, paid; no request data stored; old state loads', async () => {
  const { mkdtemp, writeFile, readFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const dir = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'orbit-stats-'));
  const stateFile = join(dir, 'state.json');
  // an old state file without counters must load
  await writeFile(stateFile, JSON.stringify({ version: 2, sessions: {}, orders: {}, pages: {}, transactions: {} }));
  const env = await start({ market: 'us', devPayments: true, stateFile, paymentVerifier: async (id) => ({ orderId: id, paid: true, amount: 300, currency: 'USD', transactionId: 'DEV-' + id }) });
  try {
    const hit = (q) => fetch(env.base + '/' + q, { headers: { 'User-Agent': 'SECRET-UA', Referer: 'https://secret.example/' } });
    for (const q of ['?ref=badge', '?ref=badge', '?ref=gift', '?ref=zzz', '']) assert.equal((await hit(q)).status, 200);
    const first = await fetch(env.base + '/api/product'), cookie = first.headers.get('set-cookie').split(';')[0];
    const content = { version: 1, profile: { name: 'Mia', role: 'Designer' }, settings: { showDrafts: true, world: 'shelf' }, sections: [{ id: 'p', name: 'P', items: [{ id: 'a', title: 'A', summary: 'b' }] }] };
    const r = await fetch(env.base + '/api/orders', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) });
    assert.equal(r.status, 201);
    const day = Object.keys(env.app.stats())[0], d = env.app.stats()[day];
    assert.deepEqual(d.ref, { badge: 2, gift: 1, other: 1, none: 1 });
    assert.equal(d.created, 1);
    await env.app.confirmPayment((await r.clone().json()).id, { dev: true });
    assert.equal(env.app.stats()[day].paid, 1);
    await env.app.idle();
    const disk = JSON.parse(await readFile(stateFile, 'utf8'));
    assert.equal(disk.stats[day].created, 1);
    assert.ok(!/SECRET-UA|secret\.example|127\.0\.0\.1/.test(JSON.stringify(disk.stats)));
  } finally { await env.close(); }
});
