// 支付桥（抖音）：web-view 内不支持 H5 支付，网页创建订单后跳到这里。
// 抖音“通用交易系统”：服务端生成 data + byteAuthorization → tt.requestOrder 预下单 → tt.getOrderPayment 拉起收银台。
// 注意：success 回调不代表支付成功，以服务端支付结果回调为准；errNo === 9 时需服务端查单兜底。
// iOS 端虚拟商品：下单 data 中 currency 须为 DIAMOND（服务端负责），见 docs/商业化上架指南.md。
const { SITE_ORIGIN } = require('../../config.js');

const ORDER = /^ord_[A-Za-z0-9_-]{24}$/;
const TICKET = /^[A-Za-z0-9_-]{32}$/;

function request(path, data) {
  return new Promise((resolve, reject) => {
    tt.request({
      url: SITE_ORIGIN + path, method: 'POST', data, header: { 'Content-Type': 'application/json' },
      success: (res) => (res.statusCode >= 200 && res.statusCode < 300 ? resolve(res.data) : reject(Object.assign(new Error((res.data && res.data.message) || ('服务返回 ' + res.statusCode)), { code: res.data && res.data.error }))),
      fail: (err) => reject(new Error(err.errMsg || '网络错误')),
    });
  });
}
const login = () => new Promise((resolve, reject) => tt.login({ force: false, success: (r) => resolve(r.code || r.anonymousCode || ''), fail: () => reject(new Error('登录失败')) }));
const call = (fn, options) => new Promise((resolve, reject) => fn(Object.assign({}, options, { success: resolve, fail: reject })));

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
      if (!tt.canIUse('requestOrder') || !tt.canIUse('getOrderPayment')) throw new Error('当前抖音版本不支持支付，请升级后再试');
      const code = await login();
      const checkout = await request('/api/orders/' + this.orderId + '/checkout', { channel: 'douyin_miniprogram', ticket: this.ticket, code });
      if (!checkout || checkout.type !== 'douyin' || !checkout.data || !checkout.byteAuthorization) throw new Error('支付参数无效');
      const order = await call(tt.requestOrder, { data: checkout.data, byteAuthorization: checkout.byteAuthorization });
      try { await call(tt.getOrderPayment, { orderId: order.orderId }); }
      catch (e) { if (String(e.errNo) !== '9') throw e; }   // 9：结果未知，交给服务端查单
      this.setData({ done: true, msg: '支付已提交，正在返回并生成主页…', msgKind: 'ok' });
      setTimeout(() => this.back(), 900);
    } catch (e) {
      const cancelled = String(e.errNo) === '4' || /cancel/i.test(e.errMsg || '');
      this.setData({ msg: cancelled ? '已取消支付' : (e.code === 'PAYMENT_NOT_CONFIGURED' ? '支付暂未开通，请稍后再试' : (e.message || e.errMsg || '支付失败')), msgKind: 'warn' });
    } finally { this.setData({ busy: false }); }
  },
  back() { tt.navigateBack({ fail: () => tt.reLaunch({ url: '/pages/index/index' }) }); },
});
