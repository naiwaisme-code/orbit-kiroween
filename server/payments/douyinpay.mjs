// 抖音开放平台（小程序交易系统）适配器 —— 骨架（implemented: false）。
//
//   createCheckout({ order, channel: 'douyin_miniprogram', code }):
//     - 抖音小程序的虚拟商品支付需按平台当前规则接入（通用交易系统：服务端生成下单参数并签名，
//       小程序端调用 tt.requestOrder → tt.getOrderPayment；旧的担保交易为 tt.pay）。具体以
//       docs/商业化上架指南.md 第 7 节链接的官方文档为准；
//     - 金额固定 100 分，外部订单号 = order.id，回调地址 = 配置的 HTTPS 地址；
//     - 返回 { type:'miniprogram', params:{ ... 平台要求的参数与签名 ... } }。
//   verifyNotify({ headers, rawBody }):
//     - 按平台文档用平台公钥验签（Byte-Signature 等头部），确认支付成功状态；
//     - 返回 { orderId, amount: 100, currency: 'CNY', paid: true, transactionId }；ack 以平台要求为准。
import { NotImplementedPayment } from './errors.mjs';

export function createDouyinPayAdapter(config = {}) {
  const configured = Boolean(config.appId && config.privateKeyFile && config.platformPublicKeyFile && config.notifyUrl);
  return {
    id: 'douyin',
    implemented: false,
    configured,
    channels: ['douyin_miniprogram'],
    async createCheckout() { throw new NotImplementedPayment('douyin', 'createCheckout'); },
    async verifyNotify() { throw new NotImplementedPayment('douyin', 'verifyNotify'); },
  };
}
