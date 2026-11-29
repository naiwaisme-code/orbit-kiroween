// 支付适配器注册表。
//
// 规则（务必保持）：
// 1. 只有 implemented === true 且配置齐全的适配器才算“可用”；本仓库里的三个适配器都是待实现的骨架，
//    因此默认情况下 paymentAvailable 永远是 false，服务端拒绝发布任何公开主页。
// 2. 不存在任何“模拟支付”的 HTTP 接口。本地联调只能用命令行：node server/cli.mjs dev:mark-paid <订单号>。
// 3. 适配器的 verifyNotify 必须自己完成验签/解密，并且只返回从支付平台拿到的权威字段：
//    { orderId, amount(分), currency:'CNY', paid:true, transactionId }，金额以服务端订单为准再核对一次。
import { createWechatPayAdapter } from './wechatpay.mjs';
import { createAlipayAdapter } from './alipay.mjs';
import { createDouyinPayAdapter } from './douyinpay.mjs';
import { createStripeAdapter } from './stripe.mjs';

export const CHANNELS = Object.freeze([
  'wechat_native',       // PC 扫码（微信支付 Native）
  'wechat_h5',           // 手机浏览器（微信支付 H5，需单独申请开通）
  'wechat_jsapi',        // 微信内置浏览器 / 公众号网页（JSAPI，需公众号 appid 与 openid）
  'wechat_miniprogram',  // 微信小程序（JSAPI 下单 + wx.requestPayment）
  'alipay_page',         // 电脑网站支付
  'alipay_wap',          // 手机网站支付
  'alipay_miniprogram',  // 支付宝小程序（my.tradePay）
  'douyin_miniprogram',  // 抖音小程序（担保交易 / 通用交易系统）
  'stripe_checkout',     // 美国版：Stripe 托管付款页（银行卡、Apple Pay、Google Pay、Link……）
]);

/** 按环境变量创建适配器。没有任何变量时返回空列表。options: { market, publicOrigin }（Stripe 需要回跳地址和商品名） */
export function providersFromEnv(env = process.env, options = {}) {
  const list = [];
  if (env.ORBIT_STRIPE_SECRET_KEY) {
    const market = options.market || {};
    list.push(createStripeAdapter({
      secretKey: env.ORBIT_STRIPE_SECRET_KEY, webhookSecret: env.ORBIT_STRIPE_WEBHOOK_SECRET || '',
      publicOrigin: String(options.publicOrigin || env.ORBIT_PUBLIC_ORIGIN || '').split(',')[0].trim().replace(/\/+$/, ''),
      productName: (market.product && market.product.name) || 'ORBIT page', addonNames: market.addonNames || {},
      automaticTax: env.ORBIT_STRIPE_TAX === '1', descriptorSuffix: env.ORBIT_STRIPE_DESCRIPTOR_SUFFIX || '',
    }));
  }
  if (env.ORBIT_WECHATPAY_MCHID) list.push(createWechatPayAdapter({
    mchId: env.ORBIT_WECHATPAY_MCHID, appId: env.ORBIT_WECHATPAY_APPID, miniAppId: env.ORBIT_WECHAT_MINI_APPID,
    apiV3KeyFile: env.ORBIT_WECHATPAY_APIV3_KEY_FILE, privateKeyFile: env.ORBIT_WECHATPAY_PRIVATE_KEY_FILE,
    serialNo: env.ORBIT_WECHATPAY_SERIAL_NO, platformPublicKeyFile: env.ORBIT_WECHATPAY_PLATFORM_PUBLIC_KEY_FILE,
    notifyUrl: env.ORBIT_WECHATPAY_NOTIFY_URL,
  }));
  if (env.ORBIT_ALIPAY_APPID) list.push(createAlipayAdapter({
    appId: env.ORBIT_ALIPAY_APPID, privateKeyFile: env.ORBIT_ALIPAY_PRIVATE_KEY_FILE,
    alipayPublicKeyFile: env.ORBIT_ALIPAY_PUBLIC_KEY_FILE, notifyUrl: env.ORBIT_ALIPAY_NOTIFY_URL, returnUrl: env.ORBIT_ALIPAY_RETURN_URL,
  }));
  if (env.ORBIT_DOUYIN_APPID) list.push(createDouyinPayAdapter({
    appId: env.ORBIT_DOUYIN_APPID, privateKeyFile: env.ORBIT_DOUYIN_PRIVATE_KEY_FILE,
    platformPublicKeyFile: env.ORBIT_DOUYIN_PLATFORM_PUBLIC_KEY_FILE, keyVersion: env.ORBIT_DOUYIN_KEY_VERSION, notifyUrl: env.ORBIT_DOUYIN_NOTIFY_URL,
  }));
  return list;
}

/** 校验适配器形状，并只保留真正实现且配置齐全的那些。 */
export function usableProviders(providers = []) {
  const out = [];
  for (const p of providers) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^[a-z]{2,20}$/.test(p.id)) throw new TypeError('Invalid payment provider');
    if (p.implemented !== true || p.configured !== true) continue;
    if (typeof p.createCheckout !== 'function' || typeof p.verifyNotify !== 'function') throw new TypeError('Payment provider ' + p.id + ' is missing createCheckout/verifyNotify');
    const channels = (p.channels || []).filter((c) => CHANNELS.includes(c));
    if (channels.length) out.push({ ...p, channels });
  }
  return out;
}

export { NotImplementedPayment } from './errors.mjs';
