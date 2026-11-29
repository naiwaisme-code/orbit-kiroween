const { SITE_ORIGIN, ENTRY_PATH } = require('../../config.js');

// 只允许打开自己域名下的路径，防止通过分享参数把 web-view 指到别处
function safePath(raw) {
  let p = '';
  try { p = decodeURIComponent(raw || ''); } catch (e) { return ENTRY_PATH; }
  return /^\/(u\/[A-Za-z0-9_-]{3,40})?$/.test(p) ? p : ENTRY_PATH;
}

Page({
  data: { src: '' },
  onLoad(query) {
    // 分享出去的访客页：?p=/u/xxxx
    const path = safePath(query && query.p);
    this.setData({ src: SITE_ORIGIN + path });
  },
  onWebLoad() {},
  onError(e) {
    tt.showModal({ title: '页面没有打开', content: '请检查网络，或确认业务域名已在小程序后台配置。', showCancel: false });
    console.error('web-view error', e && e.detail);
  },
  // web-view 的分享：把当前网页路径带回小程序首页
  onShareAppMessage(options) {
    let p = ENTRY_PATH;
    try { const u = options.webViewUrl || ''; if (u.indexOf(SITE_ORIGIN) === 0) p = safePath(u.slice(SITE_ORIGIN.length).split(/[?#]/)[0]); } catch (e) {}
    return { title: p === ENTRY_PATH ? 'ORBIT 星轨 · 把作品和记忆放进一个星系' : '来看看我的星轨主页', path: '/pages/index/index?p=' + encodeURIComponent(p) };
  },
});
