#!/usr/bin/env node
// ORBIT 星轨 · 商业版命令行
//   node server/cli.mjs serve [--market cn|us] [--port 8787] [--host 127.0.0.1] [--origin https://你的域名] [--dev]
//     美国版：--market us（或 ORBIT_MARKET=us）。Stripe：ORBIT_STRIPE_SECRET_KEY、ORBIT_STRIPE_WEBHOOK_SECRET；发信：ORBIT_EMAIL_PROVIDER/KEY/FROM
//   node server/cli.mjs orders [--dev]
//   node server/cli.mjs page:delete <地址> [--dev]   ← 客服处理用户的删除请求：删除主页内容、释放地址、回收媒体文件（订单流水保留）
//   node server/cli.mjs companion:list [--dev]        ← 定制伙伴：待制作的订单（备注、照片文件名）
//   node server/cli.mjs companion:deliver <订单号> [--cat 猫.glb] [--girl 女孩.glb] [--dev]  ← 交付模型：写进这个主页，删除原始照片
//   node server/cli.mjs dev:mark-paid <订单号>      ← 仅限本地开发：把一个测试订单标记为“已支付”（不经过任何支付渠道，不扣款）
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createApp, PROJECT_ROOT } from './app.mjs';
import { providersFromEnv } from './payments/index.mjs';
import { loadMarket } from './market.mjs';
import { emailConfigFromEnv, createEmailSender } from './email.mjs';
import { aiConfigFromEnv, imageConfigFromEnv } from './ai/index.mjs';
import { mediaBaseFromEnv } from './media.mjs';

const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '::1'];
const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'serve';
function option(name, fallback) {
  const i = argv.indexOf('--' + name);
  if (i < 0) return fallback;
  const value = argv[i + 1];
  if (!value || value.startsWith('--')) throw new Error('--' + name + ' 需要一个值');
  return value;
}
const flag = (name) => argv.includes('--' + name);
// 位置参数：跳过 --market us、--port 8787 这类选项和它们的值
const VALUED = new Set(['--market', '--port', '--host', '--origin', '--cat', '--girl']);
const positional = () => argv.filter((v, i) => !v.startsWith('--') && !VALUED.has(argv[i - 1]));
const marketId = () => option('market', process.env.ORBIT_MARKET || 'cn');
// 每个市场一份独立的状态文件（中国版沿用原来的文件名）
const stateFileFor = (dev) => { const m = marketId(); const tag = m === 'cn' ? '' : '-' + m; return resolve(process.env.ORBIT_STATE_FILE || resolve(PROJECT_ROOT, '.runtime', (dev ? 'dev-state' : 'state') + tag + '.json')); };

async function serve() {
  const dev = flag('dev');
  const port = Number(option('port', process.env.PORT || 8787));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口必须在 1–65535 之间');
  const host = option('host', process.env.HOST || '127.0.0.1');
  const origins = (option('origin', process.env.ORBIT_PUBLIC_ORIGIN || '')).split(',').map((v) => v.trim()).filter(Boolean);
  const local = LOCAL_HOSTS.includes(host);
  if (dev && (!local || origins.length)) throw new Error('--dev 只能在本机地址上运行，且不能与 --origin 同时使用');
  if (dev && process.env.NODE_ENV === 'production') throw new Error('NODE_ENV=production 时禁止 --dev');
  if (!local && !origins.length) throw new Error('对外监听（--host ' + host + '）时必须用 --origin 指定公开的 HTTPS 地址');
  for (const o of origins) if (!/^https:\/\//.test(o) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) throw new Error('--origin 必须是 https:// 地址：' + o);
  const market = await loadMarket(marketId());
  // Stripe 回跳地址：正式服务用 --origin；本地开发用本机地址（只有测试密钥才接受 http://127.0.0.1）
  const publicOrigin = origins[0] || 'http://' + (host === '::1' ? '[::1]' : host) + ':' + port;
  const emailConfig = emailConfigFromEnv(process.env);
  const providers = providersFromEnv(process.env, { market, publicOrigin });
  const app = await createApp({
    market,
    publicOrigin: origins[0] || undefined,
    emailSender: createEmailSender(emailConfig),
    stateFile: stateFileFor(dev),
    devPayments: dev,
    allowedOrigins: origins.length ? origins : undefined,
    cookieSecure: origins.some((o) => o.startsWith('https://')),
    paymentProviders: providers,
    aiConfig: aiConfigFromEnv(process.env, market.id),
    imageConfig: imageConfigFromEnv(process.env),
    mediaBase: mediaBaseFromEnv(process.env),
    onError: (error) => console.error('[orbit-server]', error && (error.code || error.name), error && error.message),
  });
  const server = app.createServer();
  server.requestTimeout = 120000;
  server.listen(port, host, () => {
    const p = app.product();
    console.log('ORBIT 星轨 · 商业版服务已启动：http://' + (host === '::1' ? '[::1]' : host) + ':' + port);
    console.log('市场：' + market.id + '（' + market.name + '）  价格：' + market.symbol + (p.amount / 100).toFixed(2) + (market.cap ? '，加购封顶 ' + market.symbol + (market.cap / 100).toFixed(2) : '') + '（服务端固定）');
    if (market.id !== 'cn') console.log('发信（找回管理链接）：' + (emailConfig ? emailConfig.id : '未配置（ORBIT_EMAIL_PROVIDER / ORBIT_EMAIL_KEY / ORBIT_EMAIL_FROM）'));
    const stripe = providers.find((x) => x.id === 'stripe');
    if (stripe && !stripe.configured) console.warn('⚠ Stripe 配置不完整：正式密钥需要 ORBIT_STRIPE_WEBHOOK_SECRET 和 https 的 --origin，已保持关闭。');
    if (stripe && stripe.configured) console.log('Stripe：' + (stripe.testMode ? '测试模式' : '正式模式') + (stripe.webhook ? '，webhook 地址 ' + publicOrigin + '/api/pay/notify/stripe' : '，未配置 webhook（只靠回跳后主动查单；正式上线前必须配置）'));
    if (p.paymentAvailable) console.log('已启用支付方式：' + p.channels.join(', '));
    else console.log('支付渠道：未配置 —— 生成独立主页功能处于锁定状态（这是预期行为，不是故障）。');
    const ai = aiConfigFromEnv(process.env, market.id);
    if (!ai && (process.env.ORBIT_AI_PROVIDER || process.env.ORBIT_AI_KEY)) console.warn('⚠ AI 助手配置不完整或无效（需要 ORBIT_AI_PROVIDER=glm|deepseek|kimi、ORBIT_AI_KEY、ORBIT_AI_MODEL；ORBIT_AI_EXTRA_BODY 必须是 JSON 对象），已保持关闭。');
    console.log(ai ? 'AI 助手：已开通（' + ai.name + ' · ' + ai.model + '，每个会话每天 ' + ai.daily + ' 次）' : 'AI 助手：未配置（ORBIT_AI_PROVIDER / ORBIT_AI_KEY / ORBIT_AI_MODEL），编辑器里不显示 AI 按钮。');
    console.log('发布页媒体地址：' + mediaBaseFromEnv(process.env) + '（ORBIT_MEDIA_BASE_URL 可改成 CDN / 对象存储域名）');
    if (dev) console.log('【开发模式】可创建测试订单，然后在另一个终端运行：npm run dev:mark-paid -- <订单号>');
  });
  const shutdown = async () => { server.close(); await app.idle(); process.exit(0); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

async function markPaid() {
  const orderId = positional()[0];
  if (process.env.NODE_ENV === 'production') throw new Error('dev:mark-paid 仅用于本地开发，NODE_ENV=production 时禁止使用');
  if (!orderId || !/^ord_[A-Za-z0-9_-]{24}$/.test(orderId)) throw new Error('用法：npm run dev:mark-paid -- <订单号 ord_xxx>');
  console.log('⚠ 开发命令：不经过任何支付渠道、不会扣款，仅把本地测试订单标记为已支付。订单会带 dev 标记，正式服务拒绝发布。');
  // 进程内的“开发验证器”：只在这个命令里存在，没有对应的 HTTP 接口
  const market = await loadMarket(marketId());
  const app = await createApp({
    market,
    stateFile: stateFileFor(true),
    // 金额取订单自身的金额（¥1 + 已选加购），与真实支付平台回传“实付金额”的做法一致；固定交易号让重复执行保持幂等
    paymentVerifier: async (id) => {
      const order = (await app.listOrders()).find((o) => o.id === id);
      return { orderId: id, paid: true, amount: order ? order.amount : market.product.amount, currency: market.product.currency, transactionId: 'DEV-' + id };
    },
  });
  const result = await app.confirmPayment(orderId, { dev: true });
  await app.idle();
  console.log('已标记：' + result.id + ' → ' + result.status);
}

async function orders() {
  const market = await loadMarket(marketId());
  const app = await createApp({ market, stateFile: stateFileFor(flag('dev')) });
  const list = await app.listOrders();
  if (!list.length) return console.log('（暂无订单）');
  for (const o of list) console.log([o.id, o.status, market.symbol + (o.amount / 100).toFixed(2), new Date(o.createdAt).toLocaleString(market.locale), o.url || '', o.dev ? '[dev]' : '', o.flags ? Object.keys(o.flags).join(',') : ''].join('  '));
}

async function pageDelete() {
  const slug = positional()[0];
  if (!slug || !/^[A-Za-z0-9_-]{3,40}$/.test(slug)) throw new Error('用法：node server/cli.mjs page:delete <主页地址里 /u/ 后面那段> [--dev]');
  const app = await createApp({ market: await loadMarket(marketId()), stateFile: stateFileFor(flag('dev')) });
  const r = await app.deletePage(slug);
  await app.idle();
  console.log('已删除主页 /u/' + r.slug + '（订单 ' + r.orderId + ' 的流水保留），回收媒体文件 ' + r.mediaRemoved + ' 个');
}

async function companionList() {
  const app = await createApp({ stateFile: stateFileFor(flag('dev')) });
  const list = await app.companionQueue();
  if (!list.length) return console.log('没有待制作的定制伙伴订单');
  for (const o of list) console.log([o.id, o.status, o.page ? '/u/' + o.page : '(未发布)', o.kind, new Date(o.requestedAt).toISOString(), o.note || '-', o.photos.join(',')].join('\t'));
  console.log('照片在媒体目录里（按文件名前两位分目录）；只用于制作，交付后会删除。');
}
async function companionDeliver() {
  const id = argv.find((a) => /^ord_/.test(a));
  if (!id) throw new Error('用法：node server/cli.mjs companion:deliver <订单号> [--cat 猫.glb] [--girl 女孩.glb] [--dev]');
  const files = {};
  for (const k of ['cat', 'girl']) { const f = option(k, ''); if (f) files[k] = await readFile(resolve(f)); }
  const app = await createApp({ stateFile: stateFileFor(flag('dev')) });
  const r = await app.deliverCompanion(id, files);
  await app.idle();
  console.log('已交付到 /u/' + r.slug + '：' + Object.entries(r.companions).map(([k, v]) => k + '=' + v).join('，') + '；原始照片已删除');
}

async function stats() {
  const app = await createApp({ market: await loadMarket(marketId()), stateFile: stateFileFor(flag('dev')) });
  const days = Object.entries(app.stats()).sort();
  if (!days.length) return console.log('(no counts yet)');
  for (const [day, v] of days) console.log(day + '  refs ' + (Object.entries(v.ref).map(([k, n]) => k + '=' + n).join(' ') || '-') + '  opens=' + v.opens + '  orders=' + v.created + '  paid=' + v.paid);
}

const commands = { serve, stats, 'dev:mark-paid': markPaid, orders, 'page:delete': pageDelete, 'companion:list': companionList, 'companion:deliver': companionDeliver };
if (!commands[command]) { console.error('未知命令：' + command + '\n可用：serve | orders | page:delete <地址> | companion:list | companion:deliver <订单号> | dev:mark-paid <订单号> | stats'); process.exit(2); }
commands[command]().catch((error) => { console.error('✖ ' + (error.message || error)); process.exit(1); });
