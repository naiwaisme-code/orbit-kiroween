// 支付桥：网页（web-view）不能直接调起支付，所以网页创建订单后跳到这里，
// 由原生页面换取支付参数并调起微信的支付能力，结束后返回网页，网页自己轮询订单状态并生成主页。
//
// 微信规定：小程序内售卖虚拟商品（解锁功能、付费功能等）须接入“小程序虚拟支付”(wx.requestVirtualPayment)。
// 本页优先处理服务端返回的 { type:'virtual' }；{ type:'miniprogram' }（wx.requestPayment）仅作兼容保留，
// 是否可用于你的商品请以微信官方审核为准，详见 docs/商业化上架指南.md。
const { SITE_ORIGIN } = require('../../config.js');

const ORDER = /^ord_[A-Za-z0-9_-]{24}$/;
const TICKET = /^[A-Za-z0-9_-]{32}$/;

function request(path, data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: SITE_ORIGIN + path, method: 'POST', data, header: { 'Content-Type': 'application/json' }, timeout: 15000,
      success: (res) => (res.statusCode >= 200 && res.statusCode < 300 ? resolve(res.data) : reject(Object.assign(new Error((res.data && res.data.message) || ('服务返回 ' + res.statusCode)), { code: res.data && res.data.error }))),
      fail: (err) => reject(new Error(err.errMsg || '网络错误')),
    });
  });
}
const login = () => new Promise((resolve, reject) => wx.login({ success: (r) => (r.code ? resolve(r.code) : reject(new Error('登录失败'))), fail: () => reject(new Error('登录失败')) }));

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
      const code = await login();
      const checkout = await request('/api/orders/' + this.orderId + '/checkout', { channel: 'wechat_miniprogram', ticket: this.ticket, code });
      await this.invoke(checkout);
      // 回调成功不等于到账：最终以服务端收到的支付通知为准，网页会自动轮询
      this.setData({ done: true, msg: '支付已提交，正在返回并生成主页…', msgKind: 'ok' });
      setTimeout(() => this.back(), 900);
    } catch (e) {
      const cancelled = /cancel/i.test(e.errMsg || e.message || '') || e.errCode === -2;
      this.setData({ msg: cancelled ? '已取消支付' : (e.code === 'PAYMENT_NOT_CONFIGURED' ? '支付暂未开通，请稍后再试' : (e.message || '支付失败')), msgKind: 'warn' });
    } finally { this.setData({ busy: false }); }
  },
  invoke(checkout) {
    return new Promise((resolve, reject) => {
      if (checkout && checkout.type === 'virtual' && wx.canIUse('requestVirtualPayment')) {
        wx.requestVirtualPayment({ signData: checkout.signData, paySig: checkout.paySig, signature: checkout.signature, mode: checkout.mode || 'short_series_goods', success: resolve, fail: reject });
      } else if (checkout && checkout.type === 'miniprogram' && checkout.params) {
        const p = checkout.params;
        wx.requestPayment({ timeStamp: p.timeStamp, nonceStr: p.nonceStr, package: p.package, signType: p.signType || 'RSA', paySign: p.paySign, success: resolve, fail: reject });
      } else reject(new Error('当前微信版本不支持该支付方式，请升级微信后再试'));
    });
  },
  back() { wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) }); },
});
