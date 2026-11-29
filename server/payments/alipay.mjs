// 支付宝开放平台适配器 —— 骨架（implemented: false）。
//
//   createCheckout({ order, channel }):
//     - alipay_page        → alipay.trade.page.pay（电脑网站支付），返回 { type:'redirect', url }
//     - alipay_wap         → alipay.trade.wap.pay（手机网站支付），返回 { type:'redirect', url }
//     - alipay_miniprogram → alipay.trade.create（需要用户 buyer_open_id / buyer_id），返回 { type:'miniprogram', params:{ tradeNO } }
//       小程序端调用 my.tradePay({ tradeNO })。
//     total_amount 固定为 (order.amount / 100).toFixed(2) = '1.00'，out_trade_no = order.id，RSA2 签名。
//   verifyNotify({ headers, rawBody }):
//     - 解析 application/x-www-form-urlencoded，去掉 sign/sign_type 后按字典序拼接，用支付宝公钥 RSA2 验签；
//     - 校验 app_id、trade_status ∈ {TRADE_SUCCESS, TRADE_FINISHED}、total_amount === '1.00'；
//     - 返回 { orderId: out_trade_no, amount: 100, currency: 'CNY', paid: true, transactionId: trade_no }；
//     - ack: 纯文本 'success'。
import { NotImplementedPayment } from './errors.mjs';

export function createAlipayAdapter(config = {}) {
  const configured = Boolean(config.appId && config.privateKeyFile && config.alipayPublicKeyFile && config.notifyUrl);
  return {
    id: 'alipay',
    implemented: false,
    configured,
    channels: ['alipay_page', 'alipay_wap', 'alipay_miniprogram'],
    async createCheckout() { throw new NotImplementedPayment('alipay', 'createCheckout'); },
    async verifyNotify() { throw new NotImplementedPayment('alipay', 'verifyNotify'); },
  };
}
