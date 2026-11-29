// 美国版市场包：英文界面、美元价格（$3 起，加购 +$1，封顶 $5）、Stripe、管理链接与邮箱找回、公开页预览与收录、按主人时区开启时光胶囊
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, loadContentFunctions } from '../server/app.mjs';
import { assemble } from '../server/assemble.mjs';
import { collectStrings } from '../server/i18n.mjs';
import { createStripeAdapter, signStripePayload } from '../server/payments/stripe.mjs';

const WHSEC = 'whsec_' + 'test_secret';
const ORIGIN = 'https://orbit.example';
const cookieOf = (r) => r.headers.get('set-cookie')?.split(';')[0] || '';
const content = (extra = {}) => ({ version: 1, profile: { name: 'Mia Lin', role: 'Product designer' }, settings: { showDrafts: true, world: 'shelf', ...extra },
  sections: [{ id: 'projects', name: 'Projects', items: [{ id: 'p1', title: 'Moon Mail', summary: 'A tiny game about letters.' }] },
    { id: 'memories', name: 'Memories', kind: 'memory', items: [{ id: 'm1', title: 'Rooftop', date: '2019.07.04', place: 'Seattle, WA', mood: 'Joyful' }, { id: 'm2', title: 'PRIVATE_SENTINEL', private: true }] }] });

function fakeStripe(sessions = new Map()) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (init.method === 'POST' && url.endsWith('/v1/checkout/sessions')) {
      const p = new URLSearchParams(init.body), id = 'cs_test_' + 'a'.repeat(10) + sessions.size;
      sessions.set(id, { id, object: 'checkout.session', mode: 'payment', payment_status: 'unpaid', client_reference_id: p.get('client_reference_id'), amount_subtotal: Number(p.get('line_items[0][price_data][unit_amount]')), amount_total: Number(p.get('line_items[0][price_data][unit_amount]')), currency: p.get('line_items[0][price_data][currency]'), payment_intent: 'pi_' + sessions.size, customer_details: { email: 'mia@example.com' } });
      return new Response(JSON.stringify({ id, url: 'https://checkout.stripe.com/c/pay/' + id }), { status: 200 });
    }
    const m = /\/v1\/checkout\/sessions\/([^/?]+)$/.exec(url);
    if (init.method === 'GET' && m && sessions.has(m[1])) return new Response(JSON.stringify(sessions.get(m[1])), { status: 200 });
    return new Response(JSON.stringify({ error: { message: 'not found' } }), { status: 404 });
  };
  const provider = createStripeAdapter({ secretKey: 'sk_' + 'test_' + 'abcdefghijkl', webhookSecret: WHSEC, publicOrigin: ORIGIN, productName: 'ORBIT page', addonNames: { slug: 'Custom link' }, fetchImpl });
  return { provider, calls, sessions };
}
async function start(options = {}) {
  const app = await createApp({ market: 'us', publicOrigin: ORIGIN, ...options }), server = app.createServer();
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  return { app, base, close: async () => { await app.idle(); server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}
const req = (env, path, { cookie, body, headers = {}, raw } = {}) => fetch(env.base + path, { method: body === undefined && raw === undefined ? 'GET' : 'POST',
  headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
  ...(raw !== undefined ? { body: raw } : body === undefined ? {} : { body: JSON.stringify(body) }) });
async function webhook(env, type, object, secret = WHSEC) {
  const raw = JSON.stringify({ id: 'evt_' + Math.random().toString(36).slice(2), type, data: { object } });
  return req(env, '/api/pay/notify/stripe', { raw, headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signStripePayload(raw, secret, Math.floor(Date.now() / 1000)) } });
}

test('the US template has no Chinese UI text left and is tagged en-US', async () => {
  const { template, content: demo } = await assemble({ market: 'us' });
  assert.deepEqual(collectStrings(template).map((e) => e.key), [], 'every UI string is translated');
  assert.match(template, /<html\b[^>]*lang="en-US"[^>]*data-orbit-market="us"/);
  const slot = JSON.parse(template.match(/<script\b(?=[^>]*\bid="orbit-market")[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(slot.currency, 'USD'); assert.equal(slot.price.amount, 300); assert.equal(slot.price.cap, 500); assert.equal(slot.features.companions, false);
  assert.equal(JSON.stringify(demo).match(/[\u4e00-\u9fff]/), null, 'US demo content is English');
});

test('US pricing: $3 page, +$1 add-ons, never more than $5; companion add-ons are not sold', async () => {
  const env = await start();
  try {
    const product = await (await req(env, '/api/product')).json();
    assert.equal(product.amount, 300); assert.equal(product.currency, 'USD'); assert.equal(product.cap, 500);
    assert.deepEqual(product.addons, { password: 100, slug: 100, nobadge: 100 });
    const cookie = cookieOf(await req(env, '/api/product'));
    const price = async (addons) => (await (await req(env, '/api/orders', { cookie, body: { content: content(), addons } })).json()).amount;
    assert.equal(await price({}), 300);
    assert.equal(await price({ nobadge: true }), 400);
    assert.equal(await price({ nobadge: true, password: 'sunset' }), 500);
    assert.equal(await price({ nobadge: true, password: 'sunset', slug: 'mia-lin' }), 500, 'capped at $5');
    assert.equal(await price({ outfits: true, companion: { photos: [] } }), 300, 'companion add-ons ignored in the US');
    const bad = await (await req(env, '/api/orders', { cookie, body: { content: content(), addons: { password: 'x' } } })).json();
    assert.equal(bad.message, 'Use a password with 4 to 32 characters.', 'server messages are English');
  } finally { await env.close(); }
});

test('Stripe Checkout uses the server price; a signed webhook publishes the page automatically', async () => {
  const stripe = fakeStripe();
  const env = await start({ paymentProviders: [stripe.provider] });
  try {
    const p = await (await req(env, '/api/product')).json();
    assert.deepEqual(p.channels, ['stripe_checkout']); assert.equal(p.paymentAvailable, true);
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content(), addons: { slug: 'mia-lin' }, amount: 1 } })).json();
    assert.equal(order.amount, 400);
    const pay = await (await req(env, '/api/orders/' + order.id + '/checkout', { cookie, body: { channel: 'stripe_checkout' } })).json();
    assert.equal(pay.type, 'redirect'); assert.match(pay.url, /^https:\/\/checkout\.stripe\.com\//); assert.equal(pay.sessionId, undefined, 'session id stays on the server');
    const sent = new URLSearchParams(stripe.calls[0].init.body);
    assert.equal(sent.get('line_items[0][price_data][unit_amount]'), '400'); assert.equal(sent.get('line_items[0][price_data][currency]'), 'usd');
    assert.equal(sent.get('client_reference_id'), order.id); assert.equal(sent.get('mode'), 'payment');
    assert.equal(sent.get('success_url'), ORIGIN + '/?order=' + order.id + '&paid=1');
    assert.match(sent.get('line_items[0][price_data][product_data][name]'), /Custom link/);
    assert.equal(stripe.calls[0].init.headers['Idempotency-Key'], 'orbit-checkout-' + order.id + '-400');
    const session = [...stripe.sessions.values()][0];
    // 签名错了：拒绝，订单不动
    assert.equal((await webhook(env, 'checkout.session.completed', { ...session, payment_status: 'paid' }, 'whsec_' + 'wrong')).status, 400);
    // 金额不对：拒绝
    await webhook(env, 'checkout.session.completed', { ...session, payment_status: 'paid', amount_subtotal: 100 });
    assert.equal((await (await req(env, '/api/orders/' + order.id, { cookie })).json()).status, 'pending');
    // 正确：自动发布到短网址
    const ok = await webhook(env, 'checkout.session.completed', { ...session, payment_status: 'paid' });
    assert.equal(ok.status, 200);
    const after = await (await req(env, '/api/orders/' + order.id, { cookie })).json();
    assert.equal(after.status, 'published'); assert.equal(after.url, '/u/mia-lin');
    const html = await (await req(env, '/u/mia-lin')).text();
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/, 'unlisted by default');
    assert.match(html, /<meta property="og:image" content="https:\/\/orbit\.example\//);
    assert.match(html, /data-orbit-badge="on"/, 'Made with ORBIT badge unless removed');
    assert.equal(html.includes('PRIVATE_SENTINEL'), false);
    // 首次领取主页时附带一把管理链接，只给一次
    const page = await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json();
    assert.match(page.manage, /^\/manage#mk_[A-Za-z0-9_-]{43}$/);
    assert.equal((await (await req(env, '/api/pages', { cookie, body: { orderId: order.id } })).json()).manage, undefined);
  } finally { await env.close(); }
});

test('without a webhook, polling the order checks the Stripe session; a full refund takes the page down', async () => {
  const stripe = fakeStripe();
  const env = await start({ paymentProviders: [stripe.provider] });
  try {
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content({ listing: 'public' }), addons: { nobadge: true } } })).json();
    await req(env, '/api/orders/' + order.id + '/checkout', { cookie, body: { channel: 'stripe_checkout' } });
    const session = [...stripe.sessions.values()][0];
    assert.equal((await (await req(env, '/api/orders/' + order.id, { cookie })).json()).status, 'pending', 'unpaid session does not count');
    session.payment_status = 'paid';
    await new Promise((r) => setTimeout(r, 4100));   // 同一订单 4 秒内只查一次
    const after = await (await req(env, '/api/orders/' + order.id, { cookie })).json();
    assert.equal(after.status, 'published');
    const html = await (await req(env, after.url)).text();
    assert.equal(/name="robots"/.test(html), false, 'owner chose Public');
    assert.equal(/data-orbit-badge/.test(html), false, 'badge removed for $1');
    assert.equal((await webhook(env, 'charge.dispute.created', { object: 'dispute', payment_intent: session.payment_intent })).status, 200);
    assert.equal((await req(env, after.url)).status, 200, 'a dispute only flags the order');
    await webhook(env, 'charge.refunded', { object: 'charge', payment_intent: session.payment_intent, amount: 400, amount_refunded: 400, refunded: true });
    assert.equal((await req(env, after.url)).status, 404, 'full refund unpublishes the page');
  } finally { await env.close(); }
});

test('a manage link moves a page to a new device; email recovery never reveals whether an email exists', async () => {
  const stripe = fakeStripe(), mail = [], dir = await mkdtemp(join(tmpdir(), 'orbit-us-')), stateFile = join(dir, 'state.json');
  const env = await start({ stateFile, paymentProviders: [stripe.provider], emailSender: { id: 'fake', send: async (m) => { mail.push(m); return true; } } });
  try {
    assert.equal((await (await req(env, '/api/product')).json()).recovery, true);
    const cookie = cookieOf(await req(env, '/api/product'));
    const order = await (await req(env, '/api/orders', { cookie, body: { content: content() } })).json();
    await req(env, '/api/orders/' + order.id + '/checkout', { cookie, body: { channel: 'stripe_checkout' } });
    const session = [...stripe.sessions.values()][0];
    await webhook(env, 'checkout.session.completed', { ...session, payment_status: 'paid' });
    assert.equal(mail.length, 1); assert.equal(mail[0].to, 'mia@example.com'); assert.match(mail[0].subject, /live/);
    const key = /\/manage#(mk_[A-Za-z0-9_-]{43})/.exec(mail[0].text)[1];
    // 新设备：认领前看不到，认领后能看到、能导出
    const other = cookieOf(await req(env, '/api/product'));
    assert.deepEqual((await (await req(env, '/api/pages/mine', { cookie: other })).json()).pages, []);
    assert.equal((await req(env, '/api/claim', { cookie: other, body: { key } })).status, 200);
    const mine = (await (await req(env, '/api/pages/mine', { cookie: other })).json()).pages;
    assert.equal(mine.length, 1);
    assert.equal((await req(env, '/api/pages/' + mine[0].slug + '/export?format=json', { cookie: other })).status, 200);
    assert.equal((await req(env, '/api/claim', { cookie: other, body: { key: 'mk_' + 'x'.repeat(43) } })).status, 404);
    // 找回：查不到也回答 ok，不发信；查到就发一封新的管理链接
    assert.equal((await (await req(env, '/api/recover', { cookie: other, body: { email: 'nobody@example.com' } })).json()).ok, true);
    assert.equal(mail.length, 1);
    assert.equal((await (await req(env, '/api/recover', { cookie: other, body: { email: 'MIA@example.com ' } })).json()).ok, true);
    assert.equal(mail.length, 2); assert.match(mail[1].text, /\/manage#mk_/);
    await env.app.idle();
    const disk = await readFile(stateFile, 'utf8');
    assert.equal(disk.toLowerCase().includes('mia@example.com'), false, 'the email address itself is never stored');
    assert.match(disk, /"emailDigest":"[0-9a-f]{64}"/);
  } finally { await env.close(); await rm(dir, { recursive: true, force: true }); }
});

test('time capsules open in the owner\'s time zone, and US dates parse', async () => {
  const { template } = await assemble({ market: 'us' });
  const c = loadContentFunctions(template);
  const t = Date.UTC(2026, 5, 6, 5, 0);   // 6 月 6 日 05:00 UTC = 洛杉矶 6 月 5 日 22:00
  assert.equal(c.todayStamp(t, 'America/Los_Angeles'), '2026.06.05');
  assert.equal(c.todayStamp(t), '2026.06.06', 'default stays Beijing time for the China market');
  const sealed = c.sealContent({ sections: [{ items: [{ id: 'z', title: 't', sealUntil: '2026.06.06', summary: 's', body: 'SECRET', points: [], tags: [], media: [], links: [] }] }] }, c.todayStamp(t, 'America/Los_Angeles'));
  assert.equal(sealed.sections[0].items[0].body, '');
  const clean = c.sanitizeContent({ settings: { timezone: 'America/Los_Angeles' }, sections: [{ name: 'Memories', items: [{ title: 'x', sealUntil: '06/06/2027' }, { title: 'y', sealUntil: 'Jun 6, 2027' }] }] });
  assert.equal(clean.settings.timezone, 'America/Los_Angeles');
  assert.equal(clean.sections[0].items.map((i) => i.sealUntil).join(','), '2027.06.06,2027.06.06');
  assert.equal(c.sanitizeContent({ settings: { timezone: 'Not/AZone' } }).settings.timezone, undefined);
});

test('US legal pages, English gone page and the manage route are served', async () => {
  const env = await start();
  try {
    const terms = await req(env, '/legal/terms');
    assert.equal(terms.status, 200); assert.match(await terms.text(), /<h1>[^<]*Terms/);
    assert.equal((await req(env, '/legal/privacy')).status, 200);
    assert.equal((await req(env, '/legal/nope')).status, 404);
    const gone = await req(env, '/u/nobody-here');
    assert.equal(gone.status, 404); assert.match(await gone.text(), /lang="en-US"[\s\S]*Make your own ORBIT/);
    assert.equal((await req(env, '/manage')).status, 200);
    assert.equal((await req(env, '/assets/og/gift.jpg')).status, 200);
  } finally { await env.close(); }
});
