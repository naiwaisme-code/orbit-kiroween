// Stripe Checkout 适配器（美国版）—— 已实现，零依赖：直接调用 Stripe REST API。
//
// 流程：
//   1. 浏览器下单 → POST /api/orders/:id/checkout {channel:'stripe_checkout'} → 这里创建 Checkout Session（金额 = 服务端订单金额，美分）
//      → 返回 {type:'redirect', url}，浏览器跳到 Stripe 托管的付款页（银行卡、Apple Pay、Google Pay、Link 等，由 Stripe 后台“支付方式”决定）。
//   2. 付款成功：Stripe 调 POST /api/pay/notify/stripe（webhook）。这里用 Stripe-Signature 验签（HMAC-SHA256，时间容差 5 分钟），
//      只认 checkout.session.completed / async_payment_succeeded 且 payment_status === 'paid'，返回权威字段给服务端核对金额。
//   3. 补偿：webhook 没到（本地开发没有公网地址、或者延迟）时，浏览器轮询订单，服务端用 retrieve() 主动查一次 Session。
//   4. charge.refunded（全额）→ 主页下线；charge.dispute.created → 订单标记争议，交给人工处理。
// 密钥只从环境变量读：ORBIT_STRIPE_SECRET_KEY（sk_live_… / sk_test_… / 受限密钥 rk_…）、ORBIT_STRIPE_WEBHOOK_SECRET（whsec_…）。
import { createHmac, timingSafeEqual } from 'node:crypto';

const API = 'https://api.stripe.com/v1';
export const STRIPE_TOLERANCE_S = 300;

/** Stripe 的表单编码：嵌套对象写成 a[b][c]=v，数组写成 a[0][b]=v。 */
export function formEncode(value, prefix = '', out = []) {
  if (value === undefined || value === null) return prefix ? out : out.join('&');
  if (Array.isArray(value)) value.forEach((v, i) => formEncode(v, prefix + '[' + i + ']', out));
  else if (typeof value === 'object') for (const [k, v] of Object.entries(value)) formEncode(v, prefix ? prefix + '[' + k + ']' : k, out);
  else out.push(encodeURIComponent(prefix) + '=' + encodeURIComponent(String(value)));
  return prefix ? out : out.join('&');
}

/** 校验 Stripe-Signature 头：t=时间戳,v1=签名（密钥轮换期间可能有多个 v1）。rawBody 必须是原始字节。 */
export function verifyStripeSignature(rawBody, header, secret, nowSec, tolerance = STRIPE_TOLERANCE_S) {
  if (!secret || typeof header !== 'string' || header.length > 2048) return false;
  let t = '';
  const sigs = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') sigs.push(v);
  }
  if (!/^\d{1,12}$/.test(t) || !sigs.length) return false;
  if (Math.abs(nowSec - Number(t)) > tolerance) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = createHmac('sha256', secret).update(t + '.').update(body).digest();
  return sigs.some((s) => /^[0-9a-f]{64}$/.test(s) && timingSafeEqual(Buffer.from(s, 'hex'), expected));
}

/** 测试与本地联调用：按 Stripe 的规则给一段报文签名。 */
export function signStripePayload(rawBody, secret, timestampSec) {
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  return 't=' + timestampSec + ',v1=' + createHmac('sha256', secret).update(timestampSec + '.').update(body).digest('hex');
}

const idOf = (v) => (typeof v === 'string' ? v : v && typeof v.id === 'string' ? v.id : '');

/** 只有已付款的一次性 Checkout Session 才算数；返回服务端核对用的权威字段。 */
export function paidSession(session) {
  if (!session || session.object !== 'checkout.session' || session.payment_status !== 'paid' || session.mode !== 'payment') return null;
  const orderId = session.client_reference_id || (session.metadata && session.metadata.order_id) || '';
  // 金额按“税前小计”核对：开启 Stripe Tax 时，税额是在订单价之外另收的
  const amount = Number.isInteger(session.amount_subtotal) ? session.amount_subtotal : session.amount_total;
  return {
    orderId, amount, currency: String(session.currency || '').toUpperCase(), paid: true,
    transactionId: idOf(session.payment_intent) || session.id,
    sessionId: session.id,
    email: String((session.customer_details && session.customer_details.email) || session.customer_email || '').slice(0, 254),
  };
}

export function createStripeAdapter(config = {}) {
  const { secretKey = '', webhookSecret = '', publicOrigin = '', productName = 'ORBIT page', addonNames = {}, automaticTax = false,
    descriptorSuffix = '', fetchImpl = (...args) => fetch(...args), clock = Date.now } = config;
  const testKey = /^(sk|rk)_test_/.test(secretKey);
  const keyOk = /^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/.test(secretKey);
  const originOk = /^https:\/\/[^/\s]+$/.test(publicOrigin) || (testKey && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(publicOrigin));
  // 正式密钥必须配 webhook 密钥；测试密钥可以先不配（靠浏览器回来后服务端主动查单）
  const configured = keyOk && originOk && (Boolean(webhookSecret) || testKey);

  async function call(method, path, params, idempotencyKey) {
    const headers = { Authorization: 'Bearer ' + secretKey };
    if (params) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    let response;
    try { response = await fetchImpl(API + path, { method, headers, body: params ? formEncode(params) : undefined, signal: AbortSignal.timeout(20000) }); }
    catch (error) { const e = new Error('Stripe is unreachable: ' + (error && error.message)); e.code = 'PAYMENT_PROVIDER_ERROR'; throw e; }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const e = new Error('Stripe ' + response.status + ': ' + ((data.error && data.error.message) || 'request failed')); e.code = 'PAYMENT_PROVIDER_ERROR'; throw e; }
    return data;
  }

  return {
    id: 'stripe',
    implemented: true,
    configured,
    testMode: testKey,
    webhook: Boolean(webhookSecret),
    channels: ['stripe_checkout'],
    async createCheckout({ order }) {
      const extras = (order.addons || []).map((k) => addonNames[k] || k);
      const params = {
        mode: 'payment',
        submit_type: 'pay',
        client_reference_id: order.id,
        success_url: publicOrigin + '/?order=' + encodeURIComponent(order.id) + '&paid=1',
        cancel_url: publicOrigin + '/?order=' + encodeURIComponent(order.id) + '&canceled=1',
        line_items: [{
          quantity: 1,
          price_data: {
            currency: String(order.currency).toLowerCase(),
            unit_amount: order.amount,
            product_data: {
              name: (productName + (extras.length ? ' + ' + extras.join(' + ') : '')).slice(0, 200),
              description: 'One-time purchase. No subscription. Your link never expires.',
            },
          },
        }],
        metadata: { order_id: order.id },
        payment_intent_data: { description: productName, metadata: { order_id: order.id }, ...(descriptorSuffix ? { statement_descriptor_suffix: descriptorSuffix.slice(0, 22) } : {}) },
        ...(automaticTax ? { automatic_tax: { enabled: true } } : {}),
      };
      // 幂等键：同一个订单连点两次付款，只会有一个 Session
      const session = await call('POST', '/checkout/' + 'sessions', params, 'orbit-checkout-' + order.id + '-' + order.amount);
      if (!session || typeof session.url !== 'string' || !/^https:\/\//.test(session.url)) { const e = new Error('Stripe did not return a checkout URL'); e.code = 'PAYMENT_PROVIDER_ERROR'; throw e; }
      return { type: 'redirect', url: session.url, sessionId: session.id };
    },
    /** 主动查单：浏览器从 Stripe 回来时 webhook 可能还没到。只返回已付款的结果。 */
    async retrieve(sessionId) {
      if (typeof sessionId !== 'string' || !/^cs_(test|live)_[A-Za-z0-9]{8,200}$/.test(sessionId)) return null;
      return paidSession(await call('GET', '/checkout/' + 'sessions/' + encodeURIComponent(sessionId)));
    },
    async verifyNotify({ headers, rawBody }) {
      const plain = (status, body) => ({ ack: { status, body, contentType: 'text/plain; charset=utf-8' } });
      if (!webhookSecret) return plain(400, 'webhook secret not configured');
      if (!verifyStripeSignature(rawBody, headers['stripe-signature'], webhookSecret, Math.floor(clock() / 1000))) return plain(400, 'invalid signature');
      let event;
      try { event = JSON.parse(rawBody.toString('utf8')); } catch { return plain(400, 'invalid payload'); }
      const object = event && event.data && event.data.object;
      const ack = { status: 200, body: '{"received":true}', contentType: 'application/json' };
      if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
        const verified = paidSession(object);
        return verified ? { ack, verified } : { ack };
      }
      if (event.type === 'charge.refunded' && object) {
        const full = object.refunded === true || (Number.isInteger(object.amount_refunded) && object.amount_refunded >= object.amount);
        const transactionId = idOf(object.payment_intent);
        return transactionId ? { ack, flag: { kind: full ? 'refunded' : 'partially_refunded', transactionId } } : { ack };
      }
      if (event.type === 'charge.dispute.created' && object) {
        const transactionId = idOf(object.payment_intent);
        return transactionId ? { ack, flag: { kind: 'disputed', transactionId } } : { ack };
      }
      return { ack };
    },
  };
}
