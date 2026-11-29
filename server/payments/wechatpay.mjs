// 微信支付 API v3 适配器 —— 骨架（implemented: false）。
//
// 需要实现的内容（官方文档见 docs/商业化上架指南.md 第 5 节的链接）：
//   createCheckout({ order, channel, code, clientIp }):
//     - wechat_native      → POST /v3/pay/transactions/native  → 返回 { type:'qrcode', codeUrl }
//     - wechat_h5          → POST /v3/pay/transactions/h5      → 返回 { type:'redirect', url: h5_url }
//     - wechat_jsapi       → POST /v3/pay/transactions/jsapi   （需要公众号 appid + 用户 openid）
//     - wechat_miniprogram → 先用 code 调 jscode2session 换 openid，再 POST /v3/pay/transactions/jsapi（appid = 小程序 appid），
//                            用商户私钥对 appId\ntimeStamp\nnonceStr\nprepay_id=xxx\n 签名，
//                            返回 { type:'miniprogram', params:{ timeStamp, nonceStr, package, signType:'RSA', paySign } }
//     请求需带 Authorization: WECHATPAY2-SHA256-RSA2048（商户私钥签名），amount.total 固定 = order.amount（分），
//     out_trade_no = order.id，notify_url = 配置的 HTTPS 回调地址。
//     ⚠ 重要（2026-11 核实）：微信规定小程序内售卖“虚拟商品（解锁功能、付费功能等）”必须接入【小程序虚拟支付】，
//       ¥1 开通独立主页属于此类。因此 wechat_miniprogram 渠道应优先实现虚拟支付（道具直购 short_series_goods）：
//       服务端用 session_key 计算用户态签名 signature、用 AppKey 计算 paySig = hmac_sha256(appKey, 'requestVirtualPayment&' + signData)，
//       返回 { type:'virtual', mode:'short_series_goods', signData, paySig, signature }，由 miniprogram/wechat/pages/pay 调用 wx.requestVirtualPayment；
//       发货以“道具发货推送”或 /xpay/query_order 轮询为准。iOS 端由 Apple 支付结算（最低 1 元，需微信 8.0.68+）。
//       文档：https://developers.weixin.qq.com/miniprogram/dev/platform-capabilities/business-capabilities/virtual-payment.html
//   verifyNotify({ headers, rawBody }):
//     - 用微信支付平台证书/公钥验证 Wechatpay-Signature（时间戳 + 随机串 + 报文体）；
//     - 用 APIv3 密钥对 resource 做 AEAD_AES_256_GCM 解密；
//     - trade_state === 'SUCCESS' 才返回 { orderId: out_trade_no, amount: amount.total, currency: 'CNY', paid: true, transactionId: transaction_id }；
//     - ack: HTTP 200/204 空包体（失败时返回 4xx/5xx，平台会重试）。
//   建议同时实现主动查单（GET /v3/pay/transactions/out-trade-no/{id}），用于回调丢失时的补偿。
import { NotImplementedPayment } from './errors.mjs';

export function createWechatPayAdapter(config = {}) {
  const configured = Boolean(config.mchId && config.privateKeyFile && config.serialNo && config.apiV3KeyFile && config.notifyUrl && (config.appId || config.miniAppId));
  return {
    id: 'wechatpay',
    implemented: false,
    configured,
    channels: ['wechat_native', 'wechat_h5', 'wechat_jsapi', 'wechat_miniprogram'],
    async createCheckout() { throw new NotImplementedPayment('wechatpay', 'createCheckout'); },
    async verifyNotify() { throw new NotImplementedPayment('wechatpay', 'verifyNotify'); },
  };
}
