# ORBIT 星轨 · 小程序壳（微信 / 抖音 / 支付宝，附小红书说明）

> 状态：**代码已写好，但没有在真实小程序里跑过**。我们没有任何平台的 AppID，开发者工具里的真机预览、web-view 业务域名校验、支付都需要你用自己的主体申请后才能验证。下面每一步都标出了哪里需要你替换、哪里需要平台审核。

## 为什么是“壳 + H5”

ORBIT 的 3D 星系、陈列架、拍立得和动画全部在一个 H5 页面里（WebGL + Canvas）。小程序原生组件没法 1:1 复刻这些效果，所以四个平台都用同一个思路：

```
小程序首页 (web-view) ──加载──▶ https://你的域名/        ← 和浏览器里看到的完全一样
        │                                   │
        │   用户点“生成我的专属主页”          │ H5 先向服务端下单，拿到一次性 ticket（30 分钟有效）
        ▼                                   ▼
小程序原生“支付桥”页  ◀── navigateTo('/pages/pay/pay?orderId&ticket&amount')
        │  登录拿 code → POST /api/orders/:id/checkout {channel, ticket, code}
        │  调起平台支付（微信虚拟支付 / 抖音通用交易 / 支付宝 tradePay）
        ▼
navigateBack 回到 web-view → H5 立刻查订单（visibilitychange）→ 服务端收到支付平台通知后才发布主页
```

* 视觉：web-view 里跑的就是同一个 H5，所以效果不变。H5 会识别小程序环境（UA / `__wxjs_environment`），自动降一档画质、限制像素比和贴图尺寸，低端机或没有 WebGL 时退回“速览简历”版式。
* 安全：支付桥页拿到的只有订单号和一次性 ticket；服务端只存 ticket 的 sha256 摘要，付款后即作废。**支付成功回调≠到账**，主页只在服务端验签支付通知后生成。
* 不做的事：没有任何“模拟支付”接口；不在 web-view 里直接调支付（各平台都不允许或不支持）。

## 目录

| 目录 | 平台 | 支付桥调用 | 需要替换的占位 |
| --- | --- | --- | --- |
| `wechat/` | 微信小程序 | `wx.requestVirtualPayment`（虚拟支付，见下）；兼容保留 `wx.requestPayment` 分支 | `project.config.json` 的 `appid`（`wxYOUR_APPID_HERE`）、`config.js` 的 `SITE_ORIGIN` |
| `douyin/` | 抖音小程序 | `tt.requestOrder` → `tt.getOrderPayment`（通用交易系统，`package.json` 里 `industrySDK: true`） | `project.config.json` 的 `appid`（`ttYOUR_APPID_HERE`）、`config.js` |
| `alipay/` | 支付宝小程序 | `my.tradePay({ tradeNO })` | `mini.project.json` 的 `appid`（`2021YOUR_APPID_HERE`）、`config.js` |

小红书：没有提供代码壳。小红书小程序只支持境内企业主体，交易需要接“交易组件”（商品同步到小红书商品库 + 服务商直连支付）。本版本的 H5 已经能识别小红书 web-view（UA 含 `xhsminiapp`），在里面可以完整浏览和编辑，但“开通专属主页”会提示用户去微信或浏览器完成。详见 `docs/商业化上架指南.md` 第 7 节。

## 上线前逐项检查

1. **域名**：HTTPS、已 ICP 备案（小程序本身也要做小程序备案）。把同一个域名配置为：
   * 业务域名（web-view 用）：下载平台给的校验文件（如 `xxxx.txt`），放到项目的 `verify/` 目录，服务端会以 `https://你的域名/xxxx.txt` 提供。微信要求新备案域名 24 小时后才能配置。
   * request 合法域名（支付桥页调用 `/api/...` 用）。
2. **服务端**：`node server/cli.mjs serve --host 0.0.0.0 --port 8080 --origin https://你的域名`，前面放 Nginx/云负载均衡做 HTTPS。`--origin` 必须与访问域名一致，否则下单接口会拒绝跨站请求。
3. **支付适配器**：`server/payments/` 下三个适配器目前是**骨架**（`implemented: false`），服务端会拒绝任何支付和发布。你需要按各平台文档把 `createCheckout` 和 `verifyNotify` 写完、配好环境变量（见 `server/payments/index.mjs` 的 `providersFromEnv`），再把 `implemented` 改成 `true`。
4. **替换占位**：appid、`SITE_ORIGIN`。`ENTRY_PATH` 默认 `/`（编辑器）。分享出去的访客页走 `?p=/u/<短网址>`，壳只允许打开 `/` 和 `/u/<3–40 位字母数字>`，防止被分享参数带到别的站点。
5. **审核材料**：类目选“工具 → 效率/办公”一类（以平台当时可选为准），准备测试账号说明（微信 3.3.4：有账号体系要提供测试账号；ORBIT 不需要登录即可使用，在备注里说明“无需登录”）。不要自动播放音乐（微信 3.5.2），ORBIT 的背景音乐默认不播。

## 各平台关键差异（详细出处见 docs/商业化上架指南.md）

* **微信**：个人主体的小程序不能用 web-view；小程序内卖“解锁功能/付费功能”属于虚拟商品，须开通“小程序虚拟支付”（企业/个体户，已认证）。iOS 走 Apple 支付：最低 1 元、iOS 15+、微信 8.0.68+，需配置小程序简称。服务端在 `wechat_miniprogram` 渠道应返回 `{ type: 'virtual', mode: 'short_series_goods', signData, paySig, signature }`。
* **抖音**：个人主体不能用 web-view；web-view 内的 H5 不支持直接支付，必须跳回原生页。通用交易系统由服务端生成 `data` 与 `byteAuthorization` 签名；`errNo 9` 表示结果未知，要以服务端查询为准；iOS 需用 `currency: 'DIAMOND'`（以平台规则为准）。
* **支付宝**：web-view 需要企业主体；H5 里引入 `https://appx/web-view.min.js`（只在支付宝客户端可用），`my.tradePay` 的 `resultCode 9000` 也只是客户端结果，到账仍以异步通知为准，`6001` 是用户取消。

## 本地能验证什么

* `npm test` 会检查三个壳的路径白名单、支付桥是否走 ticket 下单、平台特定 API 是否在位。
* 在浏览器里用开发者工具把 UA 改成含 `miniProgram`（配合 `MicroMessenger`）、`ToutiaoMicroApp`、`AlipayClient … MiniProgram`、`xhsminiapp`，可以看到 H5 识别环境、加载对应 JSSDK（只在 https 下）并切换开通流程。
* 真正的跳转、登录 code、支付弹窗，**只能在拿到 AppID 后用各平台开发者工具或真机验证**。
