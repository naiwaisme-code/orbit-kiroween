// 支付桥（支付宝）：web-view 里的网页不要外跳支付，跳到这里由 my.tradePay 唤起收银台（JSAPI 支付，tradeNO 由服务端 alipay.trade.create 生成）。
// 注意：tradePay 回调 resultCode 9000 不作为到账依据，以服务端异步通知 TRADE_SUCCESS 为准。
const { SITE_ORIGIN } = require('../../config.js');

const ORDER = /^ord_[A-Za-z0-9_-]{24}$/;
const TICKET = /^[A-Za-z0-9_-]{32}$/;

function request(path, data) {
  return new Promise((resolve, reject) => {
    my.request({
      url: SITE_ORIGIN + path, method: 'POST', data: JSON.stringify(data), headers: { 'Content-Type': 'application/json' }, dataType: 'json',
      success: (res) => (res.status >= 200 && res.status < 300 ? resolve(res.data) : reject(Object.assign(new Error((res.data && res.data.message) || ('服务返回 ' + res.status)), { code: res.data && res.data.error }))),
      fail: (err) => reject(Object.assign(new Error(err.errorMessage || '网络错误'), { code: err.data && err.data.error })),
    });
  });
}
const authCode = () => new Promise((resolve, reject) => my.getAuthCode({ scopes: 'auth_base', success: (r) => resolve(r.authCode), fail: () => reject(new Error('授权失败')) }));

Page({
  data: { priceText: '1', busy: false, done: false, msg: '', msgKind: '' },
  onLoad(query) {
    this.orderId = ORDER.test(query.orderId || '') ? query.orderId : '';
    this.ticket = TICKET.test(query.ticket || '') ? query.ticket : '';
    // 金额只用于显示（¥1 + 已选加购），实际扣款金额由服务端按订单计算
    const fen = /^\d{3,5}$/.test(query.amount || '') ? Number(query.amount) : 100;
    this.setData({ priceText: fen % 100 ? (fen / 100).toFixed(2) : String(fen / 100) });
    if (!this.orderId || !this.ticket) this.setData({ msg: '订单信息不完整，请返回网页重新发起。', msgKind: 'warn', done: true });
  },
  async pay() {
    if (this.data.busy || this.data.done) return;
    this.setData({ busy: true, msg: '', msgKind: '' });
    try {
      const code = await authCode();
      const checkout = await request('/api/orders/' + this.orderId + '/checkout', { channel: 'alipay_miniprogram', ticket: this.ticket, code });
      if (!checkout || checkout.type !== 'alipay' || !checkout.tradeNO) throw new Error('支付参数无效');
      const res = await new Promise((resolve, reject) => my.tradePay({ tradeNO: checkout.tradeNO, success: resolve, fail: reject }));
      if (res.resultCode === '6001') throw Object.assign(new Error('已取消支付'), { cancelled: true });
      this.setData({ done: true, msg: '支付已提交，正在返回并生成主页…', msgKind: 'ok' });
      setTimeout(() => this.back(), 900);
    } catch (e) {
      this.setData({ msg: e.cancelled ? '已取消支付' : (e.code === 'PAYMENT_NOT_CONFIGURED' ? '支付暂未开通，请稍后再试' : (e.message || '支付失败')), msgKind: 'warn' });
    } finally { this.setData({ busy: false }); }
  },
  back() { my.navigateBack({ fail: () => my.reLaunch({ url: '/pages/index/index' }) }); },
});
