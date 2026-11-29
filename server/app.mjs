// ORBIT 星轨 · 商业版服务端（零依赖，Node.js ≥ 20）
//
// 能做的事：托管编辑器、创建 ¥1 订单、在“可信支付验证”确认到账后发布 /u/:slug 访客页。
// 不能做的事（刻意）：没有任何 HTTP 接口可以把订单标记为已支付。本地联调请用命令行
//   node server/cli.mjs dev:mark-paid <订单号>
// 支付渠道（微信支付 / 支付宝 / 抖音）在 server/payments/ 下，均为待实现骨架，默认不可用。
import http from 'node:http';
import { randomBytes, createHash, createHmac, timingSafeEqual, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, readdir, realpath } from 'node:fs/promises';
import { resolve, relative, extname, sep, isAbsolute, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import vm from 'node:vm';
import { PROJECT_ROOT, assemble, replaceContentSlot, fillBgmSlot, fillCompanionSlot, loadCompanionAssets, loadDemoContent, bgmTracks, MEDIA_TYPES } from './assemble.mjs';
import { createDiskMedia, createMemoryMedia, externalizeMedia, mediaRefs, resolveMediaUrls, inlineMediaRefs, MEDIA_NAME, MEDIA_REF, TYPE_BY_EXT } from './media.mjs';
import { createStore, freshState } from './store.mjs';
import { usableProviders, CHANNELS } from './payments/index.mjs';
import { AiError, AI_TASKS, buildPrompt, callTextModel, taskLabel } from './ai/index.mjs';
import { loadMarket, priceOf, localMessage } from './market.mjs';
import { emailOk, pageReadyEmail, recoveryEmail } from './email.mjs';
import { renderLegalPage } from './legal.mjs';

export { PROJECT_ROOT };
export const PRODUCT = Object.freeze({ amount: 100, currency: 'CNY', name: 'ORBIT 星轨 · 专属主页（一次性开通）' });
// 付费加购（单位：分）。最终金额永远由服务端按这里计算，前端传来的价格一律不信
// 加购（分）：访问密码、短网址；换装包（伙伴的全部服装，买一次这个主页永久有效）；定制伙伴（照着你的宠物 / 你自己做一只 Q 版伙伴，人工 + AI 制作后交付）
export const ADDONS = Object.freeze({ password: 300, slug: 500, outfits: 600, companion: 3500 });
const COMPANION_PHOTOS = 3, COMPANION_PHOTO_BYTES = 4 * 1024 * 1024;
export const RESERVED_SLUGS = new Set(['admin', 'api', 'app', 'assets', 'about', 'help', 'login', 'logout', 'pay', 'orbit', 'root', 'static', 'support', 'test', 'u', 'user', 'www', 'wechat', 'weixin', 'alipay', 'douyin', 'official', 'kefu', 'service']);
const VANITY = /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/;
const SLUG_HOLD_MS = 24 * 60 * 60 * 1000;     // 未支付订单为短网址保留 24 小时
const UNLOCK_WINDOW_MS = 10 * 60 * 1000, UNLOCK_TRIES = 10;
const scrypt = promisify(scryptCb);
async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFC'), salt, 32, { N: 16384, r: 8, p: 1 });
  return 'scrypt$16384$' + salt.toString('base64url') + '$' + key.toString('base64url');
}
async function checkPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt' || typeof password !== 'string' || password.length > 64) return false;
  const expected = Buffer.from(parts[3], 'base64url');
  const key = await scrypt(password.normalize('NFC'), Buffer.from(parts[2], 'base64url'), expected.length, { N: Number(parts[1]), r: 8, p: 1 });
  return key.length === expected.length && timingSafeEqual(key, expected);
}
export const MAX_REQUEST_BYTES = 96 * 1024 * 1024;
const NOTIFY_LIMIT = 64 * 1024;
const COOKIE_NAME = 'orbit_session';
const SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const TICKET_AGE_MS = 30 * 60 * 1000;
const ORDERS_PER_SESSION_PER_DAY = 20;
const ORDER_ID = /^ord_[A-Za-z0-9_-]{24}$/;
// 双人共享空间（情侣 / 好友一起编辑同一个星轨）：一个空间最多 2 位编辑者，邀请码可随时重置
const SPACE_ID = /^spc_[A-Za-z0-9_-]{24}$/;
export const MAX_EDITORS = 2;
const SPACES_PER_SESSION = 3;
const JOIN_WINDOW_MS = 10 * 60 * 1000, JOIN_TRIES = 20;
const ASSET_TYPES = new Map([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'],
  ['.avif', 'image/avif'], ['.svg', 'image/svg+xml'], ['.mp4', 'video/mp4'], ['.webm', 'video/webm'], ['.woff2', 'font/woff2'],
  ['.glb', 'model/gltf-binary'],
]);
// 页面只允许内联脚本和四家小程序（微信 / 抖音 / 支付宝 / 小红书）web-view JSSDK；不允许把页面嵌进别人的 iframe 以外的限制交给部署层
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' https://res.wx.qq.com https://lf-developer-cdn.open-douyin.com https://appx https://fe-static.xhscdn.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";
const clone = (value) => JSON.parse(JSON.stringify(value));
const token = () => randomBytes(18).toString('base64url');           // 24 字符
const digest = (value) => createHash('sha256').update(value).digest('hex');
const sameDigest = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class AppError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new AppError(status, code, message); };

// 直接执行浏览器端的净化函数，而不是在服务端维护第二份
export function loadContentFunctions(template) {
  const inline = [...template.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .find(([, attrs]) => !/\b(?:type|src)\s*=/i.test(attrs))?.[2];
  if (!inline) throw new Error('Application inline script not found');
  const clamp = inline.match(/^const clamp = .+;$/m)?.[0];
  const hashStart = inline.indexOf('function hashStr('), hashEnd = inline.indexOf('function rng(', hashStart);
  const dataStart = inline.indexOf('const LIMITS ='), dataEnd = inline.indexOf('function readEmbedded(', dataStart);
  const encoder = inline.match(/^function encodeJsonForHtmlScript\(value\) \{[\s\S]*?^\}/m)?.[0];
  if (!clamp || hashStart < 0 || hashEnd <= hashStart || dataStart < 0 || dataEnd <= dataStart || !encoder) {
    throw new Error('Application content function boundaries changed; review server extraction');
  }
  const context = vm.createContext({ URL, TextDecoder, TextEncoder, Uint8Array, atob, btoa });
  vm.runInContext([clamp, inline.slice(hashStart, hashEnd), inline.slice(dataStart, dataEnd), encoder,
    'globalThis.contentContract = {sanitizeContent, publicSafeContent, encodeJsonForHtmlScript, sealContent, todayStamp};'].join('\n'),
  context, { filename: 'orbit-shared-content.js', timeout: 1000 });
  return context.contentContract;
}

const within = (root, path) => { const rel = relative(root, path); return !rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel) && !rel.includes(':'); };
async function fileManifest(directory, urlPrefix, types) {
  const files = new Map();
  let root;
  try { root = await realpath(directory); } catch (error) { if (error.code === 'ENOENT') return files; throw error; }
  async function walk(path, prefix = '') {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const child = resolve(path, entry.name), key = prefix + entry.name;
      const actual = await realpath(child);
      if (!within(root, actual)) continue;
      if (entry.isDirectory()) await walk(actual, key + '/');
      else if (entry.isFile() && types.has(extname(entry.name).toLowerCase())) files.set(urlPrefix + key, { path: actual, root, type: types.get(extname(entry.name).toLowerCase()) });
    }
  }
  await walk(root);
  return files;
}

function pathnameOf(req) {
  const target = req.url || '/';
  if (!target.startsWith('/') || target.startsWith('//')) fail(400, 'INVALID_PATH', '请求路径无效');
  const rawPath = target.split('?')[0];
  if (/[\\\u0000]/.test(rawPath) || /%(?:2f|5c|00)/i.test(rawPath)) fail(400, 'INVALID_PATH', '请求路径无效');
  let pathname;
  try { pathname = decodeURIComponent(new URL(target, 'http://orbit.invalid').pathname); } catch { fail(400, 'INVALID_PATH', '请求路径无效'); }
  if (/[\\\u0000:]/.test(pathname)) fail(400, 'INVALID_PATH', '请求路径无效');
  return pathname;
}
function cookieValue(req) {
  const matches = String(req.headers.cookie || '').split(';').map((p) => p.trim()).filter((p) => p.startsWith(COOKIE_NAME + '='));
  if (matches.length !== 1) return '';
  const value = matches[0].slice(COOKIE_NAME.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : '';
}
const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
// HTML 用 gzip 压缩（4G 下首屏的大头就是这一个文件）；同一份内容的压缩结果缓存起来
const gzCache = new Map();
function gzipped(body) {
  const key = createHash('sha1').update(body).digest('base64');
  let gz = gzCache.get(key);
  if (!gz) { gz = gzipSync(body, { level: 6 }); gzCache.set(key, gz); if (gzCache.size > 48) gzCache.delete(gzCache.keys().next().value); }
  return gz;
}
const acceptsGzip = (req) => /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
function writeJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function writeHtml(req, res, html, extra = {}, status = 200) {
  const raw = Buffer.from(html, 'utf8'), gz = raw.length > 1024 && acceptsGzip(req);
  const body = gz ? gzipped(raw) : raw;
  res.writeHead(status, { ...BASE_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, 'Content-Security-Policy': CSP, Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), ...extra });
  res.end(req.method === 'HEAD' ? undefined : body);
}
// 媒体文件：内容哈希命名，可以一年强缓存；支持 Range（iOS Safari 播放视频必须）
function writeMedia(req, res, body, type, cache = 'public, max-age=31536000, immutable') {
  const head = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': cache, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    if (start >= body.length || start > end) { res.writeHead(416, { ...head, 'Content-Range': 'bytes */' + body.length }); return res.end(); }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Content-Length': end - start + 1 });
    return res.end(req.method === 'HEAD' ? undefined : body.subarray(start, end + 1));
  }
  res.writeHead(200, { ...head, 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
}
function writeDownload(res, body, type, filename) {
  const buf = Buffer.from(body, 'utf8');
  res.writeHead(200, { ...BASE_HEADERS, 'Content-Type': type, 'Content-Length': buf.length,
    'Content-Disposition': "attachment; filename=\"orbit-page." + filename.split('.').pop() + "\"; filename*=UTF-8''" + encodeURIComponent(filename) });
  res.end(buf);
}
function readRaw(req, limit) {
  const length = req.headers['content-length'];
  if (length && (!/^\d+$/.test(length) || Number(length) > limit)) { req.resume(); fail(413, 'REQUEST_TOO_LARGE', '请求内容超过上限'); }
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []; let total = 0, settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > limit) { settled = true; chunks.length = 0; rejectBody(new AppError(413, 'REQUEST_TOO_LARGE', '请求内容超过上限')); }
      else chunks.push(chunk);
    });
    req.once('error', (error) => { if (!settled) { settled = true; rejectBody(error); } });
    req.once('end', () => { if (!settled) { settled = true; resolveBody(Buffer.concat(chunks)); } });
  });
}
async function readJson(req, limit) {
  if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) fail(415, 'JSON_REQUIRED', '请使用 JSON 请求');
  const raw = await readRaw(req, limit);
  let data;
  try { data = JSON.parse(raw.toString('utf8')); } catch { fail(400, 'INVALID_JSON', 'JSON 内容无效'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'INVALID_JSON', '请求内容必须是对象');
  return data;
}

// 公开内容：去掉草稿（按设置）与所有私密记忆，资源路径改成站内绝对路径，“点击显示”的联系方式做编码
// today（YYYY.MM.DD，北京时间）给定时，时光胶囊未到期的条目只保留信封信息，正文和媒体不写进页面
export function publicContent(raw, contract, today, mediaBase = '/media/') {
  let content = clone(contract.sanitizeContent(raw));
  if (today && contract.sealContent) content = contract.sealContent(content, today);
  content.sections = content.sections.map((section) => ({ ...section, items: section.items.filter((item) => !item.private && (content.settings.showDrafts !== false || !item.draft)) }))
    .filter((section) => section.items.length);
  const assetUrl = (value) => (typeof value === 'string' && value.startsWith('assets/') ? '/' + value : value);
  for (const section of content.sections) for (const item of section.items) {
    delete item.private;
    for (const media of item.media) { media.src = assetUrl(media.src); media.poster = assetUrl(media.poster); }
  }
  for (const contact of content.profile.contacts) if (contact.reveal) {
    contact.enc = Buffer.from(Array.from(contact.value + '\u0001' + (contact.href || '')).reverse().join(''), 'utf8').toString('base64');
    delete contact.value; delete contact.href;
  }
  return resolveMediaUrls(content, mediaBase);
}
const escHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 公开主页的分享预览（iMessage、Instagram、X 都读 Open Graph）。礼物页不放照片，留一点惊喜
export function pageMeta(content, { origin = '', slug = '', listing = 'unlisted' } = {}) {
  const abs = (u) => (origin && u && u.startsWith('/') ? origin + u : u);
  const name = (content.profile && content.profile.name) || '';
  const gift = content.settings && content.settings.gift && content.settings.gift.on ? content.settings.gift : null;
  const title = gift ? (gift.to ? 'A gift for ' + gift.to : 'You got a gift') + (gift.from ? ' from ' + gift.from : '') : (name ? name + ' · ORBIT' : 'ORBIT');
  const description = gift ? 'Someone made you a little universe. Tap to unwrap it.' : (content.profile && (content.profile.role || content.profile.pitch) || 'A personal shelf of work and memories.').replace(/\s+/g, ' ').slice(0, 160);
  let image = gift ? '/assets/og/gift.jpg' : '';
  if (!image) for (const sec of content.sections || []) { for (const it of sec.items || []) { const m = (it.media || []).find((x) => x.type === 'image' && typeof x.src === 'string' && /^(\/media\/|https:\/\/)/.test(x.src)); if (m) { image = m.src; break; } } if (image) break; }
  if (!image) image = '/assets/og/default.jpg';
  const tags = [
    '<title>' + escHtml(title) + '</title>',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="ORBIT">',
    '<meta property="og:title" content="' + escHtml(title) + '">',
    '<meta property="og:description" content="' + escHtml(description) + '">',
    '<meta property="og:image" content="' + escHtml(abs(image)) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    origin && slug ? '<meta property="og:url" content="' + escHtml(origin + '/u/' + slug) + '">' : '',
    listing === 'public' ? '' : '<meta name="robots" content="noindex, nofollow">',
  ].filter(Boolean).join('');
  return { title, tags };
}
export function visitorHtml(template, raw, contract, slug, today, mediaBase, companions, extra = null) {
  let html = replaceContentSlot(template, publicContent(raw, contract, today, mediaBase));
  if (extra) {
    // 美国版：分享预览、默认不让搜索引擎收录、“用 ORBIT 制作”标记（主人买了去标记就不显示）
    const meta = pageMeta(publicContent(raw, contract, today, mediaBase), extra);
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<head>/i, '<head>' + meta.tags);
    if (extra.badge) html = html.replace(/<html\b/i, '<html data-orbit-badge="on"');
  }
  // 定制伙伴交付后：这个主页用专属模型
  if (companions && (companions.cat || companions.girl)) {
    const map = {};
    for (const id of ['cat', 'girl']) if (companions[id] && MEDIA_NAME.test(companions[id])) map[id] = (mediaBase || '/media/') + companions[id];
    html = html.replace(/(<script\b(?=[^>]*\bid\s*=\s*["']orbit-companions-page["'])[^>]*>)[\s\S]*?(<\/script\s*>)/i, (_, open, close) => open + JSON.stringify(map).replace(/</g, '\\u003c') + close);
  }
  html = html.replace(/<html\b([^>]*)>/i, (_, attributes) => '<html' + attributes
    .replace(/\sdata-orbit-mode\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\sdata-orbit-namespace\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '') + ' data-orbit-mode="visitor" data-orbit-namespace="orbit-page-' + slug + '">');
  // 媒体走 CDN 时提前建连（省一次 DNS + TLS 往返，4G 下约 300ms）
  if (mediaBase && /^https:/.test(mediaBase)) html = html.replace(/<head>/i, '<head><link rel="preconnect" href="' + new URL(mediaBase).origin + '" crossorigin>');
  // 访客页不需要编辑和付费按钮
  html = html.replace(/(<button\b[^>]*\bid="(?:btnStudio|btnExport|btnSavePage)"[^>]*?)(\s+hidden)?>/g, (_, open) => open + ' hidden>');
  return html;
}

// 主页不存在 / 已被主人删除：给访客一张好看的说明页，而不是一段 JSON
const PAGE_TEXT = {
  cn: { lang: 'zh-CN', goneTitle: '这颗星星暂时找不到了 · ORBIT 星轨', brand: 'ORBIT 星轨', goneH: '这颗星星暂时找不到了', goneP: '地址可能输错了，或者主人已经把这个主页收起来了。主人删除主页后，内容和图片会从服务器上清除。', goneCta: '做一个自己的星轨',
    lockTitle: '这个星轨上了锁 · ORBIT 星轨', lockEyebrow: 'ORBIT 星轨 · 私享主页', lockH: '这个星轨上了锁', lockP: '主人为它设置了访问密码。输入密码后，这台设备 30 天内不用再输。', lockPh: '输入访问密码', lockLabel: '访问密码', lockBtn: '打开星轨', lockErr: '暂时打不开，请稍后再试', lockNet: '网络不太好，请稍后再试' },
  us: { lang: 'en-US', goneTitle: 'This page can’t be found · ORBIT', brand: 'ORBIT', goneH: 'This little universe isn’t here', goneP: 'The link may be mistyped, or the owner has taken this page down. When an owner deletes a page, its words and photos are erased from our servers.', goneCta: 'Make your own ORBIT',
    lockTitle: 'This page is locked · ORBIT', lockEyebrow: 'ORBIT · PRIVATE PAGE', lockH: 'This page is locked', lockP: 'The owner set a password. Once you enter it, this device remembers it for 30 days.', lockPh: 'Enter the password', lockLabel: 'Password', lockBtn: 'Open', lockErr: 'Couldn’t open it. Please try again.', lockNet: 'Connection problem. Please try again.' },
};
const pageText = (market) => PAGE_TEXT[market && market.id === 'us' ? 'us' : 'cn'];
export function goneHtml(market) {
  const t = pageText(market);
  return `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${t.goneTitle}</title><meta name="robots" content="noindex">
<style>:root{--ink:#1d1d2b;--muted:#66667f;--violet:#6a4cff;--grad:linear-gradient(100deg,#4e8cff 0%,#9b72ff 40%,#ff6fa8 75%,#ffb26b 100%);--font-ui:"SF Pro Text",-apple-system,BlinkMacSystemFont,"PingFang SC","HarmonyOS Sans SC","MiSans","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",system-ui,sans-serif;--font-display:"Unbounded","SF Pro Rounded",ui-rounded,"Poppins","PingFang SC","HarmonyOS Sans SC","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;--shadow:0 18px 50px rgba(70,50,150,.18),0 2px 6px rgba(70,50,150,.08)}
*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;padding:24px;font-family:var(--font-ui);font-size:15px;line-height:1.55;color:var(--ink);-webkit-font-smoothing:antialiased;background:linear-gradient(180deg,#8fb4ff 0%,#c9c2ff 42%,#ffd3df 78%,#fff0d6 100%)}
.card{width:min(390px,100%);padding:28px;border-radius:28px;background:rgba(255,255,255,.74);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);border:1px solid rgba(255,255,255,.75);box-shadow:var(--shadow);text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px}
.eyebrow{font-size:11px;letter-spacing:.16em;font-weight:800;color:var(--violet)}h1{font-family:var(--font-display);font-size:25px;font-weight:900;line-height:1.2}p{color:var(--muted);font-size:13px}
.orb{width:46px;height:46px;border-radius:50%;background:#fff3e2;border:2.2px solid var(--ink);box-shadow:0 0 0 5px rgba(255,255,255,.75),0 0 0 8px rgba(106,76,255,.35)}
.btn{display:inline-flex;align-items:center;justify-content:center;height:44px;padding:0 19px;border:0;border-radius:999px;font:inherit;font-size:14px;font-weight:600;color:#fff;background:var(--grad);box-shadow:0 10px 26px rgba(120,90,255,.38);text-decoration:none;cursor:pointer}
</style></head>
<body><main class="card"><div class="orb" aria-hidden="true"></div><p class="eyebrow">${t.brand}</p><h1>${t.goneH}</h1>
<p>${t.goneP}</p><a class="btn" href="/">${t.goneCta}</a></main></body></html>`;
}

// 带访问密码的主页：先给一张只有输入框的小页面，内容快照在解锁前不会出现在响应里
export function lockHtml(slug, market) {
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const t = pageText(market);
  return `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${t.lockTitle}</title><meta name="robots" content="noindex">
<style>
:root{--ink:#1d1d2b;--muted:#66667f;--violet:#6a4cff;--grad:linear-gradient(100deg,#4e8cff 0%,#9b72ff 40%,#ff6fa8 75%,#ffb26b 100%);--font-ui:"SF Pro Text",-apple-system,BlinkMacSystemFont,"PingFang SC","HarmonyOS Sans SC","MiSans","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",system-ui,sans-serif;--font-display:"Unbounded","SF Pro Rounded",ui-rounded,"Poppins","PingFang SC","HarmonyOS Sans SC","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;--shadow:0 18px 50px rgba(70,50,150,.18),0 2px 6px rgba(70,50,150,.08)}
*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;padding:24px;font-family:var(--font-ui);font-size:15px;line-height:1.55;color:var(--ink);-webkit-font-smoothing:antialiased;background:linear-gradient(180deg,#8fb4ff 0%,#c9c2ff 42%,#ffd3df 78%,#fff0d6 100%)}
.card{width:min(390px,100%);padding:28px;border-radius:28px;background:rgba(255,255,255,.74);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);border:1px solid rgba(255,255,255,.75);box-shadow:var(--shadow);text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px}
.eyebrow{font-size:11px;letter-spacing:.16em;font-weight:800;color:var(--violet)}h1{font-family:var(--font-display);font-size:25px;font-weight:900;line-height:1.2}p{color:var(--muted);font-size:13px}
.orb{width:46px;height:46px;border-radius:50%;background:#fff3e2;border:2.2px solid var(--ink);box-shadow:0 0 0 5px rgba(255,255,255,.75),0 0 0 8px rgba(106,76,255,.35)}
.btn{display:inline-flex;align-items:center;justify-content:center;height:44px;padding:0 19px;border:0;border-radius:999px;font:inherit;font-size:14px;font-weight:600;color:#fff;background:var(--grad);box-shadow:0 10px 26px rgba(120,90,255,.38);text-decoration:none;cursor:pointer}
input{width:100%;height:44px;padding:9px 11px;border:1.5px solid rgba(40,30,90,.16);border-radius:11px;background:#fff;font:inherit;font-size:16px;text-align:center;color:var(--ink)}
form .btn{width:100%}.err{min-height:18px;color:#d2411a;font-size:12.5px}
</style></head><body><form class="card" id="f"><div class="orb" aria-hidden="true"></div><p class="eyebrow">${t.lockEyebrow}</p>
<h1>${t.lockH}</h1><p>${t.lockP}</p>
<input id="pw" type="password" autocomplete="current-password" maxlength="32" placeholder="${t.lockPh}" aria-label="${t.lockLabel}" required>
<button class="btn" type="submit">${t.lockBtn}</button><p class="err" id="err" role="alert"></p></form>
<script>
document.getElementById('f').addEventListener('submit', async function (e) {
  e.preventDefault(); var err = document.getElementById('err'); err.textContent = '';
  try {
    var r = await fetch('/u/${esc(slug)}/unlock', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('pw').value }) });
    var d = {}; try { d = await r.json(); } catch (x) {}
    if (r.ok) location.reload(); else err.textContent = d.message || ${JSON.stringify(t.lockErr)};
  } catch (x) { err.textContent = ${JSON.stringify(t.lockNet)}; }
});
</script></body></html>`;
}

/** options: { media（媒体存储，默认 stateFile 旁的 media/ 目录；测试为内存）, mediaBase（媒体根地址，默认 /media/）, aiConfig（见 server/ai/index.mjs，可为空）, aiFetch（测试注入）, imageConfig, stateFile, templatePath, paymentVerifier, paymentProviders, devPayments, allowedOrigins, cookieSecure, clock, maxRequestBytes, assetsDir, verifyDir, onError } */
export async function createApp(options = {}) {
  // 市场包：cn（默认，源码本身）或 us（英文界面、美元价格、Stripe、找回链接、“用 ORBIT 制作”标记……）
  const M = await loadMarket(options.market || 'cn');
  const PRODUCT_M = M.product, ADDONS_M = M.addons;
  const emailSender = options.emailSender || null;
  const templatePath = options.templatePath || resolve(PROJECT_ROOT, 'src/index.html');
  const contentPath = options.contentPath || M.demoPath || undefined;
  const built = await assemble({ templatePath, contentPath, market: M });
  const template = built.template, editorHtml = built.html;
  const contract = loadContentFunctions(template);
  const assets = await fileManifest(options.assetsDir || resolve(PROJECT_ROOT, 'assets'), '/assets/', ASSET_TYPES);
  // 小程序“业务域名”校验文件：放在 verify/ 目录下的 *.txt 会以 /文件名.txt 对外提供
  const verifyFiles = await fileManifest(options.verifyDir || resolve(PROJECT_ROOT, 'verify'), '/', new Map([['.txt', 'text/plain; charset=utf-8']]));
  const store = createStore(options.stateFile ? resolve(options.stateFile) : null);
  const media = options.media || (options.stateFile ? createDiskMedia(resolve(dirname(resolve(options.stateFile)), 'media')) : createMemoryMedia());
  const mediaBase = options.mediaBase || '/media/';
  if (!/^(?:\/|https:\/\/)[^\s]*\/$/.test(mediaBase)) throw new TypeError('mediaBase must be "/…/" or an https URL ending with /');
  // 发布页用的模板：内置曲库换成外链地址（编辑器和离线网页仍是自带音频的版本）
  const bgmFiles = new Map();
  try {
    for (const t of await bgmTracks(PROJECT_ROOT, M)) bgmFiles.set(t.id + '.mp3', { path: t.path, title: t.title, mood: t.mood, id: t.id });
  } catch { /* 没有曲库 */ }
  // 伙伴：托管站点不把 GLB 打包进页面，按需从 /assets/characters/ 下载
  const hostedCompanions = M.features.companions === false ? { art: {}, glb: {} } : await loadCompanionAssets(PROJECT_ROOT, { inlineGlb: false });
  const visitorTemplate = fillCompanionSlot(fillBgmSlot(template, [...bgmFiles.values()].map((t) => ({ id: t.id, title: t.title, mood: t.mood, src: mediaBase + 'bgm/' + t.id + '.mp3' }))), hostedCompanions);
  // 媒体在 CDN 上时，定制伙伴的模型要用 fetch 下载：放行这个来源
  const pageCsp = /^https:/.test(mediaBase) ? { 'Content-Security-Policy': CSP.replace("connect-src 'self'", "connect-src 'self' " + new URL(mediaBase).origin) } : {};
  // 托管的编辑器（/）：演示图片、视频、曲库都走同站外链，首屏只下 HTML；“保存网页”导出时由浏览器重新内联成单文件
  const demoDir = resolve(dirname(contentPath ? resolve(contentPath) : resolve(PROJECT_ROOT, 'content/demo.json')), 'media');
  const demoFiles = await fileManifest(demoDir, '/media/demo/', new Map(Object.entries(MEDIA_TYPES)));
  const hostedEditorHtml = options.inlineEditor ? editorHtml : replaceContentSlot(
    fillCompanionSlot(fillBgmSlot(template, [...bgmFiles.values()].map((t) => ({ id: t.id, title: t.title, mood: t.mood, src: '/media/bgm/' + t.id + '.mp3' }))), hostedCompanions),
    (await loadDemoContent({ contentPath, linkBase: '/media/demo/' })).content);
  const readDemo = async (path) => { const f = demoFiles.get(path); return f ? { bytes: await readFile(f.path), type: f.type } : null; };
  // 法律页（美国版）：markets/us/legal/*.md 渲染成和主页同一套样式的静态页
  const legalCache = new Map();
  async function legalPage(name) {
    if (M.id === 'cn') return null;
    if (legalCache.has(name)) return legalCache.get(name);
    let html = null;
    try { html = renderLegalPage(await readFile(resolve(M.legalDir, name + '.md'), 'utf8'), { lang: M.htmlLang }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    legalCache.set(name, html);
    return html;
  }
  const clock = options.clock || Date.now;
  let state = (await store.readDisk()) || freshState();
  let mutationTail = Promise.resolve();
  // 需求计数（只数次数，不读也不存请求头、IP、浏览器标识、姓名、邮箱）：先在内存里累加，下一次真正的写入或定时器再一并落盘
  // shortcut: 重启前最后一分钟内、没碰到写入的访问次数会丢；要精确再改成关机时落盘
  const REF_ALLOW = new Set(['badge', 'gift']);
  const dayOf = () => new Date(clock()).toISOString().slice(0, 10);
  const newDay = () => ({ ref: {}, opens: 0, created: 0, paid: 0 });
  let pendingStats = {};
  function bump(bag, field, ref) {
    const d = bag[dayOf()] || (bag[dayOf()] = newDay());
    if (ref) d.ref[ref] = (d.ref[ref] || 0) + 1; else d[field] += 1;
  }
  function mergeStats(target, add) {
    for (const [day, v] of Object.entries(add)) {
      const t = target[day] || (target[day] = newDay());
      for (const [k, n] of Object.entries(v.ref || {})) t.ref[k] = (t.ref[k] || 0) + n;
      for (const k of ['opens', 'created', 'paid']) t[k] = (t[k] || 0) + (v[k] || 0);
    }
  }
    const allowedOrigins = options.allowedOrigins ? new Set(options.allowedOrigins.map((v) => new URL(v).origin)) : null;
  // 对外的正式地址（分享预览、邮件里的链接、Stripe 回跳）。没配就只用相对地址
  const publicOrigin = options.publicOrigin ? new URL(options.publicOrigin).origin : allowedOrigins ? [...allowedOrigins][0] : '';
  const bodyLimit = Math.min(MAX_REQUEST_BYTES, options.maxRequestBytes ?? MAX_REQUEST_BYTES);
  if (!Number.isInteger(bodyLimit) || bodyLimit < 1) throw new TypeError('Invalid request body limit');
  const providers = usableProviders(options.paymentProviders || []);
  const channelMap = new Map();
  for (const p of providers) for (const c of p.channels) if (!channelMap.has(c)) channelMap.set(c, p);
  const devPayments = options.devPayments === true;
  if (devPayments && allowedOrigins) throw new Error('devPayments is only allowed for a localhost-only server');

  // AI 助手：不传 aiConfig 就完全关闭；每个会话每天有免费额度（文本模型每次成本不到 1 分钱，额度是为了防刷）
  const aiConfig = options.aiConfig || null;
  const aiUsage = new Map();
  function aiStatus() {
    return { text: aiConfig ? { available: true, provider: aiConfig.name, model: aiConfig.model, daily: aiConfig.daily, filing: aiConfig.filing || '', tasks: Object.fromEntries(Object.keys(AI_TASKS).map((k) => [k, taskLabel(k, M.locale)])) } : { available: false },
      image: { available: false, note: options.imageConfig ? '图片生成接口已预留，尚未实现' : '未开通' } };
  }
  function product() {
    const extra = M.id === 'cn' ? {} : { market: M.id, cap: M.cap, recovery: Boolean(emailSender) && M.features.recovery === true, refundDays: M.refundDays || 0,
      // 页面据此显示“测试付款”提示：Stripe 测试密钥或本地开发付款为 true，正式密钥为 false
      testPayments: devPayments || providers.some((p) => p.id === 'stripe' && p.testMode === true) };
    return { ...PRODUCT_M, addons: { ...ADDONS_M }, ...extra, paymentAvailable: channelMap.size > 0, channels: [...channelMap.keys()], devPayments, paymentMode: channelMap.size ? 'live' : devPayments ? 'local_dev' : 'not_configured' };
  }
  async function refresh() {
    if (await store.changedOnDisk()) state = await store.readDisk();
  }
  // 单写者队列 + 跨进程文件锁；先落盘再对外可见
  function mutate(operation) {
    const task = mutationTail.then(async () => {
      const release = await store.lock();
      try {
        const base = options.stateFile ? await store.readDisk() : state;
        const next = clone(base);
        const now = clock();
        for (const [key, s] of Object.entries(next.sessions)) if (s.expiresAt <= now) delete next.sessions[key];
        const result = await operation(next);
        const taken = pendingStats; pendingStats = {};
        mergeStats(next.stats, taken);
        for (const day of Object.keys(next.stats).sort().slice(0, -120)) delete next.stats[day];   // 只留最近 120 天
        try { await store.writeState(next); } catch (error) { mergeStats(pendingStats, taken); throw error; }
        state = next;
        return result;
      } finally { await release(); }
    });
    mutationTail = task.catch(() => {});
    return task;
  }
  function verifyOrigin(req) {
    if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') fail(403, 'ORIGIN_REJECTED', '不接受跨站修改请求');
    let expected;
    if (!allowedOrigins) {
      let host;
      try { host = new URL('http://' + req.headers.host); } catch { fail(400, 'INVALID_HOST', '服务地址无效'); }
      if (!['localhost', '127.0.0.1', '[::1]'].includes(host.hostname) || Number(host.port || 80) !== req.socket.localPort) fail(403, 'HOST_REJECTED', '仅接受本地服务地址');
      expected = host.origin;
    }
    const origin = req.headers.origin;
    if (!origin) return;
    let normalized;
    try { normalized = new URL(origin).origin; } catch { fail(403, 'ORIGIN_REJECTED', '请求来源无效'); }
    if (allowedOrigins ? !allowedOrigins.has(normalized) : normalized !== expected) fail(403, 'ORIGIN_REJECTED', '请求来源不匹配');
  }
  function currentOwner(req) {
    const value = cookieValue(req), owner = value ? digest(value) : '';
    return owner && Object.hasOwn(state.sessions, owner) && state.sessions[owner].expiresAt > clock() ? owner : '';
  }
  async function session(req, res) {
    const owner = currentOwner(req);
    if (owner) return owner;
    const nextToken = randomBytes(32).toString('base64url'), nextOwner = digest(nextToken);
    await mutate((next) => { next.sessions[nextOwner] = { createdAt: clock(), expiresAt: clock() + SESSION_AGE_MS }; });
    res.setHeader('Set-Cookie', COOKIE_NAME + '=' + nextToken + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + SESSION_AGE_MS / 1000 + (options.cookieSecure ? '; Secure' : ''));
    return nextOwner;
  }
  function findOrder(id, source = state) {
    if (!ORDER_ID.test(id) || !Object.hasOwn(source.orders, id)) fail(404, 'ORDER_NOT_FOUND', '未找到订单');
    return source.orders[id];
  }
  function ownedOrder(id, owner, source = state) {
    const order = ORDER_ID.test(id) && Object.hasOwn(source.orders, id) ? source.orders[id] : null;
    if (!order || !owns(order, owner)) fail(404, 'ORDER_NOT_FOUND', '未找到当前会话的订单');
    return order;
  }
  function summary(order) {
    const value = { id: order.id, amount: order.amount, currency: order.currency, status: order.status, paymentAvailable: channelMap.size > 0, createdAt: order.createdAt, addons: order.addons || [] };
    if (order.vanity) value.vanity = order.vanity;
    if (order.pageSlug) value.url = '/u/' + order.pageSlug;
    if (order.vanityFallback) value.vanityFallback = true;
    return value;
  }
  // 订单金额永远由服务端按市场价格表计算（美国版有封顶价：加购再多也不超过 $5）
  function orderAmount(addons) { return priceOf(M, addons || []); }
  // 主页的管理者：下单时的会话，加上用管理链接认领过的其他设备（最多 5 台）
  function owns(order, owner) { return !!owner && !!order && (order.owner === owner || (Array.isArray(order.coOwners) && order.coOwners.includes(owner))); }
  // 短网址是否可用：已有主页、已支付订单、24 小时内未支付订单的保留，都算占用
  function slugTaken(slug, source, exceptOrder) {
    if (Object.hasOwn(source.pages, slug)) return true;
    return Object.values(source.orders).some((o) => o.id !== exceptOrder && o.vanity === slug && (o.status !== 'pending' || o.createdAt > clock() - SLUG_HOLD_MS));
  }
  function unlockToken(page) { return createHmac('sha256', state.secret).update('unlock\n' + page.slug + '\n' + page.passwordHash).digest('base64url'); }
  function unlocked(req, page) {
    if (!page.passwordHash) return true;
    const name = 'orbit_unlock_' + page.slug.replace(/-/g, '_') + '=';
    const value = String(req.headers.cookie || '').split(';').map((p) => p.trim()).find((p) => p.startsWith(name));
    return !!value && sameDigest(value.slice(name.length), unlockToken(page));
  }
  const unlockTries = new Map();
  function unlockLimited(key) {
    const now = clock(), recent = (unlockTries.get(key) || []).filter((t) => t > now - UNLOCK_WINDOW_MS);
    if (unlockTries.size > 5000) unlockTries.clear();
    recent.push(now); unlockTries.set(key, recent);
    return recent.length > UNLOCK_TRIES;
  }
  // ── 双人共享空间 ──
  function spaceOf(id, source = state) {
    if (!SPACE_ID.test(id) || !Object.hasOwn(source.spaces, id)) fail(404, 'SPACE_NOT_FOUND', '共享空间不存在');
    return source.spaces[id];
  }
  function memberSpace(id, owner, source = state) {
    const space = SPACE_ID.test(id) && Object.hasOwn(source.spaces, id) ? source.spaces[id] : null;
    if (!space || !owner || !space.editors.includes(owner)) fail(404, 'SPACE_NOT_FOUND', '共享空间不存在，或你还不是这里的编辑者');
    return space;
  }
  function spaceView(space, owner) {
    return { id: space.id, version: space.version, role: space.owner === owner ? 'owner' : 'editor', editors: space.editors.length, maxEditors: MAX_EDITORS,
      updatedAt: space.updatedAt, updatedByMe: space.updatedBy === owner, createdAt: space.createdAt };
  }
  const joinTries = new Map();
  function joinLimited(key) {
    const now = clock(), recent = (joinTries.get(key) || []).filter((t) => t > now - JOIN_WINDOW_MS);
    if (joinTries.size > 5000) joinTries.clear();
    recent.push(now); joinTries.set(key, recent);
    return recent.length > JOIN_TRIES;
  }
  // 共享空间里保存的是“编辑稿”：保留私密记忆（只有两位编辑者能读到），发布时仍按 publicSafeContent 剔除
  function spaceContent(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.sections)) fail(400, 'CONTENT_REQUIRED', '需要完整的内容');
    return clone(contract.sanitizeContent(raw));
  }

  function pageBySlug(slug) { return Object.hasOwn(state.pages, slug) ? state.pages[slug] : null; }

  // 发布：把已支付订单的快照挂到一个地址上（在 mutate 里调用）。返回 { created, url, orderId }
  function publishInto(next, current) {
    if (current.pageSlug) return { created: false, url: '/u/' + current.pageSlug, orderId: current.id };
    let slug = current.vanity && !slugTaken(current.vanity, next, current.id) ? current.vanity : '';
    if (current.vanity && !slug) current.vanityFallback = true;   // 极少见：保留过期后被别人先付款占用，退回随机地址并在订单上标记，便于人工处理
    while (!slug || Object.hasOwn(next.pages, slug)) slug = token();
    next.pages[slug] = { slug, orderId: current.id, createdAt: clock(), dev: current.dev === true, passwordHash: current.passwordHash || null };
    current.pageSlug = slug; current.status = 'published';
    return { created: true, url: '/u/' + slug, orderId: current.id };
  }
  // 管理链接的钥匙：mk_ + 32 字节随机数。服务端只存摘要，每个订单最多留 5 把（新的挤掉最老的）
  const newManageKey = (order) => {
    const key = 'mk_' + randomBytes(32).toString('base64url');
    order.manageKeys = [...(Array.isArray(order.manageKeys) ? order.manageKeys : []), digest(key)].slice(-5);
    return key;
  };
  const emailDigest = (email) => createHmac('sha256', state.secret || 'orbit').update('email\n' + String(email).trim().toLowerCase()).digest('hex');
  const absolute = (path) => (publicOrigin ? publicOrigin + path : path);
  async function sendPageReady(orderId, email) {
    if (!emailSender || !emailOk(email) || !publicOrigin) return;
    const r = await mutate((next) => { const o = next.orders[orderId]; if (!o || !o.pageSlug || o.readyMailed) return null; o.readyMailed = clock(); return { slug: o.pageSlug, key: newManageKey(o) }; });
    if (!r) return;
    try { await emailSender.send({ to: email.trim(), ...pageReadyEmail({ pageUrl: absolute('/u/' + r.slug), manageUrl: absolute('/manage#' + r.key), refundDays: M.refundDays || 0 }) }); }
    catch (error) { if (typeof options.onError === 'function') options.onError(error); }
  }
  // 唯一的“到账”入口：只接受可信来源（支付平台回调验签后的结果、或进程内注入的验证器）给出的权威字段
  async function applyVerifiedPayment(verified, meta = {}) {
    if (!verified || (verified.paid !== true && verified.status !== 'paid') || !ORDER_ID.test(verified.orderId || '') ||
        !Number.isInteger(verified.amount) || verified.amount < PRODUCT_M.amount || verified.currency !== PRODUCT_M.currency || typeof verified.transactionId !== 'string' ||
        !verified.transactionId.trim() || verified.transactionId.length > 200 || /[\u0000-\u001f]/.test(verified.transactionId)) {
      fail(400, 'INVALID_PAYMENT', '可信支付结果不完整或金额币种不匹配');
    }
    return mutate((next) => {
      const order = next.orders[verified.orderId];
      if (!order || !Object.hasOwn(next.orders, verified.orderId)) fail(404, 'ORDER_NOT_FOUND', '支付订单不存在');
      if (order.amount !== orderAmount(order.addons) || order.currency !== PRODUCT_M.currency) fail(409, 'ORDER_PRICE_MISMATCH', '订单价格不匹配');
      if (verified.amount !== order.amount) fail(400, 'INVALID_PAYMENT', '实付金额与订单金额不一致');
      const transactionKey = digest(verified.transactionId);
      const prior = next.transactions[transactionKey];
      if (prior && prior.orderId !== order.id) fail(409, 'TRANSACTION_REUSED', '交易号已用于其他订单');
      if (order.transactionId && order.transactionId !== verified.transactionId) fail(409, 'ORDER_ALREADY_PAID', '该订单已由其他交易确认');
      if (!order.transactionId) {
        order.transactionId = verified.transactionId; order.paidAt = clock(); order.status = 'paid';
        mergeStats(next.stats, { [dayOf()]: { ...newDay(), paid: 1 } });
        if (meta.dev) order.dev = true;
        if (meta.provider) order.provider = meta.provider;
        order.ticket = null;
        next.transactions[transactionKey] = { orderId: order.id, transactionId: verified.transactionId };
        // 美国版：只存邮箱的摘要（用来找回管理链接），不存邮箱原文
        if (M.features.recovery && emailOk(verified.email)) order.emailDigest = emailDigest(verified.email);
      }
      // 美国版：付款确认后直接上线，不依赖浏览器回到我们的页面（付完款关掉标签页也不会丢）
      if (M.features.autoPublish && order.status === 'paid' && (!order.dev || devPayments)) publishInto(next, order);
      return summary(order);
    }).then(async (result) => {
      if (M.features.recovery && verified.email && result.url) await sendPageReady(verified.orderId, verified.email);
      return result;
    });
  }
  // 退款 / 争议：全额退款后主页下线（订单流水保留）；争议只做标记，交给人工
  async function flagPayment(flag) {
    const key = digest(String(flag.transactionId || ''));
    const hit = Object.hasOwn(state.transactions, key) ? state.transactions[key] : null;
    if (!hit) return;
    const slug = await mutate((next) => {
      const o = next.orders[hit.orderId];
      if (!o) return '';
      o.flags = { ...(o.flags || {}), [flag.kind]: clock() };
      return flag.kind === 'refunded' && o.pageSlug && Object.hasOwn(next.pages, o.pageSlug) ? o.pageSlug : '';
    });
    if (slug) await deletePage(slug, null);
  }
  // 浏览器轮询订单时的补偿查单（webhook 没到时）：同一个订单 4 秒内只查一次
  const checkoutChecks = new Map();
  async function syncCheckout(order) {
    if (!order || order.status !== 'pending' || !order.checkout || !order.checkout.session) return;
    const provider = providers.find((p) => p.id === order.checkout.provider && typeof p.retrieve === 'function');
    if (!provider) return;
    const last = checkoutChecks.get(order.id) || 0;
    if (clock() - last < 4000) return;
    checkoutChecks.set(order.id, clock());
    if (checkoutChecks.size > 2000) checkoutChecks.clear();
    try {
      const verified = await provider.retrieve(order.checkout.session);
      if (verified && verified.orderId === order.id) await applyVerifiedPayment(verified, { provider: provider.id });
    } catch (error) { if (typeof options.onError === 'function') options.onError(error); }
  }
  async function confirmPayment(proof, meta = {}) {
    if (typeof options.paymentVerifier !== 'function') fail(503, 'PAYMENT_NOT_CONFIGURED', '支付验证尚未配置');
    return applyVerifiedPayment(await options.paymentVerifier(proof), meta);
  }

  // 删除主页：owner 为空表示客服 / 运维从命令行处理用户的删除请求
  async function deletePage(slug, owner) {
    const result = await mutate(async (next) => {
      const p = Object.hasOwn(next.pages, slug) ? next.pages[slug] : null, o = p && Object.hasOwn(next.orders, p.orderId) ? next.orders[p.orderId] : null;
      if (!p || !o || (owner && !owns(o, owner))) fail(404, 'PAGE_NOT_FOUND', '主页不存在');
      const raw = await store.readSnapshot(o.id);
      const names = raw ? [...mediaRefs(raw)] : [];
      delete next.pages[slug];
      delete next.likes[slug];
      // 订单记录（金额、交易号）按财税要求保留；内容、地址、密码都清掉，短网址立即释放
      // 定制伙伴的照片、模型一起删掉
      if (o.companion) names.push(...(o.companion.photos || []));
      if (p.companions) for (const id of ['cat', 'girl']) if (p.companions[id]) names.push(p.companions[id]);
      Object.assign(o, { status: 'deleted', deletedAt: clock(), pageSlug: null, vanity: null, passwordHash: null, ticket: null, ...(o.companion ? { companion: { status: 'deleted' } } : {}) });
      next.media = next.media || {};
      const gone = [];
      for (const n of names) { const c = (next.media[n] || 1) - 1; if (c > 0) next.media[n] = c; else { delete next.media[n]; gone.push(n); if (next.mediaPrivate) delete next.mediaPrivate[n]; } }
      return { gone, orderId: o.id };
    });
    await store.dropSnapshot(result.orderId);
    snapshotCache.delete(result.orderId);
    for (const n of result.gone) await media.remove(n);
    return { slug, orderId: result.orderId, mediaRemoved: result.gone.length };
  }
  const snapshotCache = new Map();
  async function snapshot(orderId) {
    if (snapshotCache.has(orderId)) return snapshotCache.get(orderId);
    const value = await store.readSnapshot(orderId);
    if (value) { snapshotCache.set(orderId, value); if (snapshotCache.size > 64) snapshotCache.delete(snapshotCache.keys().next().value); }
    return value;
  }

  async function route(req, res) {
    const path = pathnameOf(req), method = req.method || 'GET';
    await refresh();
    if (path === '/' && method === 'GET') { const r = new URL(req.url, 'http://x').searchParams.get('ref'); bump(pendingStats, '', r === null ? 'none' : REF_ALLOW.has(r) ? r : 'other'); }
    if ((path === '/' || (path === '/manage' && M.features.recovery)) && (method === 'GET' || method === 'HEAD')) return writeHtml(req, res, hostedEditorHtml);
    const legalMatch = /^\/legal\/(terms|privacy|refunds|content-policy)$/.exec(path);
    if (legalMatch && (method === 'GET' || method === 'HEAD')) {
      const doc = await legalPage(legalMatch[1]);
      if (!doc) fail(404, 'NOT_FOUND', '资源不存在');
      return writeHtml(req, res, doc);
    }
    if (path === '/favicon.ico' && (method === 'GET' || method === 'HEAD')) {   // 页面自带内联图标；这里只避免浏览器的默认请求刷 404
      res.writeHead(204, { 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' }); return res.end();
    }
    if (path.startsWith('/assets/') && (method === 'GET' || method === 'HEAD')) {
      const asset = assets.get(path);
      if (!asset) fail(404, 'NOT_FOUND', '资源不存在');
      const actual = await realpath(asset.path);
      if (!within(asset.root, actual)) fail(404, 'NOT_FOUND', '资源不存在');
      const body = await readFile(actual);
      res.writeHead(200, { 'Content-Type': asset.type, 'Content-Length': body.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=300' });
      return res.end(method === 'HEAD' ? undefined : body);
    }
    if (path.startsWith('/media/demo/') && (method === 'GET' || method === 'HEAD')) {
      const f = demoFiles.get(path);
      if (!f) fail(404, 'NOT_FOUND', '资源不存在');
      return writeMedia(req, res, await readFile(f.path), f.type, 'public, max-age=3600');
    }
    const mediaMatch = /^\/media\/(bgm\/)?([a-z0-9.-]{1,48})$/.exec(path);
    if (mediaMatch && (method === 'GET' || method === 'HEAD')) {
      if (mediaMatch[1]) {
        const f = bgmFiles.get(mediaMatch[2]);
        if (!f) fail(404, 'NOT_FOUND', '资源不存在');
        return writeMedia(req, res, await readFile(f.path), 'audio/mpeg', 'public, max-age=86400');
      }
      if (!MEDIA_NAME.test(mediaMatch[2])) fail(404, 'NOT_FOUND', '资源不存在');
      // 定制伙伴的原始照片只给制作用，不对外提供
      if (state.mediaPrivate && Object.hasOwn(state.mediaPrivate, mediaMatch[2])) fail(404, 'NOT_FOUND', '资源不存在');
      const body = await media.get(mediaMatch[2]);
      if (!body) fail(404, 'NOT_FOUND', '资源不存在');
      return writeMedia(req, res, body, TYPE_BY_EXT[mediaMatch[2].split('.').pop()]);
    }
    if (/^\/[A-Za-z0-9_-]{1,64}\.txt$/.test(path) && (method === 'GET' || method === 'HEAD')) {
      const file = verifyFiles.get(path);
      if (!file) fail(404, 'NOT_FOUND', '资源不存在');
      const body = await readFile(file.path);
      res.writeHead(200, { 'Content-Type': file.type, 'Content-Length': body.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      return res.end(method === 'HEAD' ? undefined : body);
    }
    const publicMatch = /^\/u\/([A-Za-z0-9_-]{3,40})$/.exec(path);
    if (publicMatch && (method === 'GET' || method === 'HEAD')) {
      const page = pageBySlug(publicMatch[1]);
      if (!page) { return writeHtml(req, res, goneHtml(M), {}, 404); }
      if (!unlocked(req, page)) return writeHtml(req, res, lockHtml(page.slug, M));
      const content = await snapshot(page.orderId);
      if (!content) fail(404, 'PAGE_NOT_FOUND', '主页内容不存在');
      if (method === 'GET') bump(pendingStats, 'opens');
      // 时光胶囊按主人的时区开启（美国版内容里存了 IANA 时区；中国版按北京时间）
      const today = contract.todayStamp(clock(), (content.settings && content.settings.timezone) || M.timeZone || '');
      const order = Object.hasOwn(state.orders, page.orderId) ? state.orders[page.orderId] : null;
      const listing = content.settings && content.settings.listing === 'public' ? 'public' : 'unlisted';
      const extra = M.id === 'cn' ? null : { origin: publicOrigin, slug: page.slug, listing, badge: M.features.badge === true && !(order && (order.addons || []).includes('nobadge')) };
      const robots = extra && listing !== 'public' ? { 'X-Robots-Tag': 'noindex, nofollow' } : {};
      return writeHtml(req, res, visitorHtml(visitorTemplate, content, contract, page.slug, today, mediaBase, page.companions, extra), { ...pageCsp, ...robots });
    }
    const unlockMatch = /^\/u\/([A-Za-z0-9_-]{3,40})\/unlock$/.exec(path);
    if (unlockMatch && method === 'POST') {
      verifyOrigin(req);
      const page = pageBySlug(unlockMatch[1]);
      if (!page || !page.passwordHash) fail(404, 'PAGE_NOT_FOUND', '主页不存在');
      if (unlockLimited((req.socket.remoteAddress || '') + '|' + page.slug)) fail(429, 'TOO_MANY_ATTEMPTS', '尝试次数太多，请 10 分钟后再试');
      const input = await readJson(req, 4096);
      if (!await checkPassword(input.password, page.passwordHash)) fail(403, 'WRONG_PASSWORD', '密码不对，再想想？');
      res.setHeader('Set-Cookie', 'orbit_unlock_' + page.slug.replace(/-/g, '_') + '=' + unlockToken(page) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000' + (options.cookieSecure ? '; Secure' : ''));
      return writeJson(res, 200, { ok: true, url: '/u/' + page.slug });
    }
    // 支付平台异步通知：不带会话、不校验来源；只有已实现并配置的适配器才有入口
    const notifyMatch = /^\/api\/pay\/notify\/([a-z]{2,20})$/.exec(path);
    if (notifyMatch && method === 'POST') {
      const provider = providers.find((p) => p.id === notifyMatch[1]);
      if (!provider) fail(404, 'NOT_FOUND', '接口不存在');
      const rawBody = await readRaw(req, NOTIFY_LIMIT);
      const result = await provider.verifyNotify({ headers: req.headers, rawBody });
      if (result && result.verified) await applyVerifiedPayment(result.verified, { provider: provider.id });
      if (result && result.flag) await flagPayment(result.flag);
      const ack = (result && result.ack) || { status: 204, body: '', contentType: 'text/plain' };
      res.writeHead(ack.status || 200, { 'Content-Type': ack.contentType || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(ack.body || '');
    }
    if (!path.startsWith('/api/')) fail(404, 'NOT_FOUND', '资源不存在');
    if (method !== 'GET' && method !== 'POST') fail(405, 'METHOD_NOT_ALLOWED', '不支持该请求方法');
    verifyOrigin(req);

    // 小程序原生支付页没有网页 Cookie，凭下单时一次性下发的 ticket 访问自己的订单
    const checkoutMatch = /^\/api\/orders\/(ord_[A-Za-z0-9_-]{24})\/checkout$/.exec(path);
    if (checkoutMatch && method === 'POST') {
      const input = await readJson(req, 16 * 1024);
      const order = findOrder(checkoutMatch[1]);
      const owner = currentOwner(req);
      const ticketOk = typeof input.ticket === 'string' && /^[A-Za-z0-9_-]{32}$/.test(input.ticket) && order.ticket && order.ticket.expiresAt > clock() && sameDigest(digest(input.ticket), order.ticket.digest);
      if (!owns(order, owner) && !ticketOk) fail(404, 'ORDER_NOT_FOUND', '未找到订单');
      if (order.status !== 'pending') fail(409, 'ORDER_NOT_PENDING', '订单已支付或已发布');
      const channel = typeof input.channel === 'string' ? input.channel : '';
      if (!CHANNELS.includes(channel)) fail(400, 'INVALID_CHANNEL', '支付方式无效');
      const provider = channelMap.get(channel);
      if (!provider) fail(503, 'PAYMENT_NOT_CONFIGURED', '该支付方式尚未开通');
      const code = typeof input.code === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(input.code) ? input.code : '';
      const checkout = await provider.createCheckout({ order: { id: order.id, amount: order.amount, currency: order.currency, description: PRODUCT_M.name, addons: order.addons || [] }, channel, code, clientIp: req.socket.remoteAddress });
      // 记下付款页的会话号：webhook 没到时，订单轮询会用它主动查一次
      if (checkout && checkout.sessionId) await mutate((next) => { const o = next.orders[order.id]; if (o && o.status === 'pending') o.checkout = { provider: provider.id, session: String(checkout.sessionId).slice(0, 255) }; });
      const { sessionId, ...forClient } = checkout || {};
      return writeJson(res, 200, forClient);
    }

    const owner = await session(req, res);
    if (path === '/api/product' && method === 'GET') return writeJson(res, 200, product());
    if (path === '/api/orders' && method === 'POST') {
      const input = await readJson(req, bodyLimit);
      if (!input.content || typeof input.content !== 'object' || Array.isArray(input.content) || !Array.isArray(input.content.sections)) fail(400, 'CONTENT_REQUIRED', '订单需要完整的当前内容');
      // 不可变快照：下单这一刻净化后的公开内容。私密记忆在这里再剔除一次，服务器上不保留
      const content = clone(contract.publicSafeContent(contract.sanitizeContent(input.content)));
      // 图片、视频、音频拆成按哈希命名的文件，快照里只留引用（发布页按 mediaBase 拼出地址）
      await externalizeMedia(content, media, readDemo);
      const wanted = input.addons && typeof input.addons === 'object' && !Array.isArray(input.addons) ? input.addons : {};
      const addons = [];
      let passwordHash = null, vanity = null;
      if (wanted.password !== undefined) {
        if (typeof wanted.password !== 'string' || wanted.password.length < 4 || wanted.password.length > 32) fail(400, 'INVALID_PASSWORD', '访问密码请设置 4–32 位');
        passwordHash = await hashPassword(wanted.password); addons.push('password');
      }
      if (wanted.slug !== undefined) {
        vanity = typeof wanted.slug === 'string' ? wanted.slug.trim().toLowerCase() : '';
        if (!VANITY.test(vanity) || vanity.includes('--')) fail(400, 'INVALID_SLUG', '短网址请用 3–32 位小写字母、数字或 -，不能以 - 开头或结尾');
        if (RESERVED_SLUGS.has(vanity)) fail(409, 'SLUG_TAKEN', '这个短网址是保留词，换一个吧');
        addons.push('slug');
      }
      // 换装：没买换装包，发布出去的就是默认那一套（编辑器里可以随便试穿）
      if (wanted.nobadge === true && ADDONS_M.nobadge) addons.push('nobadge');
      if (wanted.outfits === true && ADDONS_M.outfits) addons.push('outfits');
      else if (content.settings && content.settings.companions) Object.assign(content.settings.companions, { outfitGirl: 'default', outfitCat: 'default' });
      // 定制伙伴：照片只用于制作，不进公开内容；交付后删除（companion:deliver）
      let companion = null;
      if (wanted.companion !== undefined && ADDONS_M.companion) {
        const w = wanted.companion && typeof wanted.companion === 'object' ? wanted.companion : {};
        const photos = Array.isArray(w.photos) ? w.photos.slice(0, COMPANION_PHOTOS + 1) : [];
        if (!photos.length || photos.length > COMPANION_PHOTOS) fail(400, 'COMPANION_PHOTOS', '定制伙伴请上传 1–3 张照片');
        const kinds = ['pet', 'self', 'both'];
        for (const p of photos) {
          if (typeof p !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(p)) fail(400, 'COMPANION_PHOTOS', '照片格式不支持，请用 JPG / PNG / WebP');
          if (p.length > Math.ceil(COMPANION_PHOTO_BYTES / 3) * 4 + 64) fail(413, 'COMPANION_PHOTO_TOO_LARGE', '每张照片请小于 4 MB');
        }
        const box = { photos: photos.slice() };
        await externalizeMedia(box, media);
        if (!box.photos.every((p) => MEDIA_REF.test(p))) fail(400, 'COMPANION_PHOTOS', '照片太小或已损坏，请换一张清晰的照片');
        companion = { kind: kinds.includes(w.kind) ? w.kind : 'pet', note: typeof w.note === 'string' ? w.note.trim().slice(0, 300) : '', photos: box.photos.map((p) => MEDIA_REF.exec(p)[1]), status: 'queued', requestedAt: clock() };
        addons.push('companion');
      }
      const recent = Object.values(state.orders).filter((o) => o.owner === owner && o.createdAt > clock() - 86400000).length;
      if (recent >= ORDERS_PER_SESSION_PER_DAY) fail(429, 'TOO_MANY_ORDERS', '今天创建的订单太多了，请稍后再试');
      const id = 'ord_' + token(), ticket = randomBytes(24).toString('base64url');
      await store.writeSnapshot(id, content);
      try {
        const created = await mutate((next) => {
          if (vanity && slugTaken(vanity, next)) fail(409, 'SLUG_TAKEN', '这个短网址已经被占用了，换一个吧');
          const value = { id, owner, amount: orderAmount(addons), currency: PRODUCT_M.currency, status: 'pending', createdAt: clock(), transactionId: null, pageSlug: null,
            addons, vanity, passwordHash, ticket: { digest: digest(ticket), expiresAt: clock() + TICKET_AGE_MS }, ...(companion ? { companion } : {}) };
          next.orders[id] = value;
          mergeStats(next.stats, { [dayOf()]: { ...newDay(), created: 1 } });
          next.media = next.media || {};
          for (const n of mediaRefs(content)) next.media[n] = (next.media[n] || 0) + 1;
          if (companion) {
            next.mediaPrivate = next.mediaPrivate || {};
            for (const n of companion.photos) { next.media[n] = (next.media[n] || 0) + 1; next.mediaPrivate[n] = 1; }
          }
          return summary(value);
        });
        return writeJson(res, 201, { ...created, ticket });
      } catch (error) { await store.dropSnapshot(id); throw error; }
    }
    const orderMatch = /^\/api\/orders\/(ord_[A-Za-z0-9_-]{24})$/.exec(path);
    if (orderMatch && method === 'GET') {
      await syncCheckout(ownedOrder(orderMatch[1], owner));
      return writeJson(res, 200, summary(ownedOrder(orderMatch[1], owner)));
    }
    if (path === '/api/pages' && method === 'POST') {
      const input = await readJson(req, 16 * 1024);
      const order = ownedOrder(typeof input.orderId === 'string' ? input.orderId : '', owner);
      if (order.status === 'deleted') fail(410, 'PAGE_DELETED', '这个主页已经删除；内容和地址都已清除');
      if (order.status !== 'paid' && order.status !== 'published') fail(403, 'PAYMENT_REQUIRED', '订单尚未由可信支付结果确认，暂不能生成独立主页');
      const result = await mutate((next) => {
        const current = ownedOrder(input.orderId, owner, next);
        if (current.status !== 'paid' && current.status !== 'published') fail(403, 'PAYMENT_REQUIRED', '订单尚未支付');
        // 用开发命令标记的订单只能在本地开发模式下发布，正式服务即使读到同一份数据也拒绝
        if (current.dev && !devPayments) fail(403, 'PAYMENT_REQUIRED', '测试订单不能在正式服务上发布');
        const published = publishInto(next, current);
        // 美国版：第一次把主页交给这位主人时，附上一把私人管理链接（只显示这一次）
        if (M.features.recovery && !current.manageShown) { current.manageShown = clock(); published.manage = '/manage#' + newManageKey(current); }
        return published;
      });
      return writeJson(res, result.created ? 201 : 200, { url: result.url, orderId: result.orderId, ...(result.manage ? { manage: result.manage } : {}) });
    }
    // ── 自助管理：我的主页列表、导出、删除（只认下单时的会话） ──
    if (path === '/api/pages/mine' && method === 'GET') {
      const mine = Object.values(state.orders).filter((o) => owns(o, owner) && o.pageSlug && Object.hasOwn(state.pages, o.pageSlug))
        .map((o) => ({ slug: o.pageSlug, url: '/u/' + o.pageSlug, orderId: o.id, createdAt: state.pages[o.pageSlug].createdAt, password: !!o.passwordHash }));
      return writeJson(res, 200, { pages: mine });
    }
    // 认领：用管理链接里的钥匙，把这台设备登记为主页的管理者（换手机、换浏览器）
    if (path === '/api/claim' && method === 'POST') {
      if (!M.features.recovery) fail(404, 'NOT_FOUND', '接口不存在');
      if (joinLimited('claim|' + (req.socket.remoteAddress || ''))) fail(429, 'TOO_MANY_ATTEMPTS', '尝试次数太多，请 10 分钟后再试');
      const input = await readJson(req, 4096);
      const key = typeof input.key === 'string' && /^mk_[A-Za-z0-9_-]{43}$/.test(input.key) ? input.key : '';
      if (!key) fail(400, 'MANAGE_KEY_INVALID', '这个管理链接不完整');
      const d = digest(key);
      const result = await mutate((next) => {
        const o = Object.values(next.orders).find((x) => Array.isArray(x.manageKeys) && x.manageKeys.includes(d));
        if (!o || o.status === 'deleted' || !o.pageSlug) fail(404, 'MANAGE_KEY_INVALID', '这个管理链接已经失效了');
        if (!owns(o, owner)) o.coOwners = [...(Array.isArray(o.coOwners) ? o.coOwners : []), owner].slice(-5);
        return { url: '/u/' + o.pageSlug };
      });
      return writeJson(res, 200, { ok: true, ...result });
    }
    // 找回：输入付款邮箱。邮箱只用来算摘要和发信，不落盘；有没有找到都回答同一句话，避免被用来探测别人的邮箱
    if (path === '/api/recover' && method === 'POST') {
      if (!M.features.recovery || !emailSender || !publicOrigin) fail(503, 'RECOVERY_UNAVAILABLE', '邮件找回还没有开通');
      const input = await readJson(req, 4096);
      const email = typeof input.email === 'string' ? input.email.trim() : '';
      if (!emailOk(email)) fail(400, 'EMAIL_INVALID', '请输入正确的邮箱');
      const d = emailDigest(email);
      if (unlockLimited('recover-ip|' + (req.socket.remoteAddress || '')) || unlockLimited('recover|' + d)) fail(429, 'TOO_MANY_ATTEMPTS', '尝试次数太多，请 10 分钟后再试');
      const found = await mutate((next) => Object.values(next.orders).filter((o) => o.emailDigest === d && o.pageSlug && Object.hasOwn(next.pages, o.pageSlug))
        .slice(0, 20).map((o) => ({ pageUrl: absolute('/u/' + o.pageSlug), manageUrl: absolute('/manage#' + newManageKey(o)) })));
      if (found.length) { try { await emailSender.send({ to: email, ...recoveryEmail(found) }); } catch (error) { if (typeof options.onError === 'function') options.onError(error); } }
      return writeJson(res, 200, { ok: true });
    }
    const manageMatch = /^\/api\/pages\/([A-Za-z0-9_-]{3,40})\/(export|delete|manage-link)$/.exec(path);
    if (manageMatch) {
      const page = pageBySlug(manageMatch[1]);
      const order = page && Object.hasOwn(state.orders, page.orderId) ? state.orders[page.orderId] : null;
      if (!page || !order || !owns(order, owner)) fail(404, 'PAGE_NOT_FOUND', '没有找到你在这台设备上发布的这个主页');
      if (manageMatch[2] === 'export' && method === 'GET') {
        const format = new URL(req.url, 'http://orbit.invalid').searchParams.get('format') === 'json' ? 'json' : 'html';
        const raw = await snapshot(page.orderId);
        if (!raw) fail(404, 'PAGE_NOT_FOUND', '主页内容不存在');
        // 导出的是你发布时的完整公开内容（含还没到期的时光胶囊），媒体重新内联，单文件离线可用
        const content = await inlineMediaRefs(clone(raw), media);
        const name = (String(content.profile && content.profile.name || '我的').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').slice(0, 24) || '我的') + '的星轨';
        if (format === 'json') return writeDownload(res, JSON.stringify({ format: 'orbit-page-export', version: 1, slug: page.slug, publishedAt: new Date(page.createdAt).toISOString(), exportedAt: new Date(clock()).toISOString(), content }, null, 2), 'application/json; charset=utf-8', name + '.json');
        return writeDownload(res, replaceContentSlot(template, content), 'text/html; charset=utf-8', name + '.html');
      }
      if (manageMatch[2] === 'manage-link' && method === 'POST') {
        if (!M.features.recovery) fail(404, 'NOT_FOUND', '接口不存在');
        const key = await mutate((next) => newManageKey(next.orders[order.id]));
        return writeJson(res, 200, { manage: '/manage#' + key });
      }
      if (manageMatch[2] === 'delete' && method === 'POST') {
        const input = await readJson(req, 4096);
        if (input.confirm !== page.slug) fail(400, 'CONFIRM_REQUIRED', '请确认要删除的主页地址');
        const removed = await deletePage(page.slug, owner);
        return writeJson(res, 200, { ok: true, deleted: page.slug, mediaRemoved: removed.mediaRemoved });
      }
      fail(405, 'METHOD_NOT_ALLOWED', '不支持该请求方法');
    }
    if (path === '/api/ai' && method === 'GET') return writeJson(res, 200, aiStatus());
    if (path === '/api/ai/write' && method === 'POST') {
      if (!aiConfig) fail(503, 'AI_NOT_CONFIGURED', 'AI 助手还没有开通（部署时未配置模型密钥）');
      const input = await readJson(req, 8 * 1024);
      const task = typeof input.task === 'string' ? input.task : '';
      const day = new Date(clock() + 8 * 3600000).toISOString().slice(0, 10), key = owner + '|' + day;
      if (aiUsage.size > 20000) aiUsage.clear();
      const used = aiUsage.get(key) || 0;
      if (used >= aiConfig.daily) fail(429, 'AI_DAILY_LIMIT', '今天的 AI 免费次数用完了，明天再来');
      let prompt;
      try { prompt = buildPrompt(task, input.input && typeof input.input === 'object' ? input.input : {}, M.locale); }
      catch (e) { if (e instanceof AiError) fail(e.status, e.code, e.message); throw e; }
      aiUsage.set(key, used + 1);
      let textOut;
      try { textOut = await callTextModel(aiConfig, prompt, options.aiFetch || fetch); }
      catch (e) { aiUsage.set(key, used); if (e instanceof AiError) fail(e.status, e.code, e.message); throw e; }
      return writeJson(res, 200, { task, text: textOut, model: aiConfig.name + ' · ' + aiConfig.model, generated: true, left: aiConfig.daily - used - 1,
        label: M.id === 'cn' ? '由 AI 生成，仅供参考；不会替换你自己写的内容' : 'AI-generated, for reference only. It never replaces what you wrote.' });
    }
    if (path === '/api/ai/cover' && method === 'POST') fail(503, 'AI_IMAGE_NOT_AVAILABLE', 'AI 封面生成还没有开通');
    if (path === '/api/spaces' && method === 'POST') {
      const input = await readJson(req, bodyLimit);
      const content = spaceContent(input.content);
      const invite = randomBytes(12).toString('base64url'), id = 'spc_' + token();
      const created = await mutate(async (next) => {
        const mine = Object.values(next.spaces).filter((sp) => sp.owner === owner).length;
        if (mine >= SPACES_PER_SESSION) fail(429, 'TOO_MANY_SPACES', '每个人最多创建 ' + SPACES_PER_SESSION + ' 个共享空间');
        await store.writeSpace(id, 1, content);
        const space = { id, owner, editors: [owner], inviteDigest: digest(invite), version: 1, createdAt: clock(), updatedAt: clock(), updatedBy: owner };
        next.spaces[id] = space;
        return spaceView(space, owner);
      });
      return writeJson(res, 201, { ...created, invite });
    }
    const spaceMatch = /^\/api\/spaces\/(spc_[A-Za-z0-9_-]{24})(?:\/(join|invite|leave))?$/.exec(path);
    if (spaceMatch) {
      const [, id, action] = spaceMatch;
      if (action === 'join' && method === 'POST') {
        if (joinLimited((req.socket.remoteAddress || '') + '|' + id)) fail(429, 'TOO_MANY_ATTEMPTS', '尝试次数太多，请 10 分钟后再试');
        const input = await readJson(req, 4096);
        const invite = typeof input.invite === 'string' && /^[A-Za-z0-9_-]{16}$/.test(input.invite) ? input.invite : '';
        const result = await mutate((next) => {
          const space = spaceOf(id, next);
          if (space.editors.includes(owner)) return spaceView(space, owner);
          if (!invite || !sameDigest(digest(invite), space.inviteDigest)) fail(403, 'INVITE_INVALID', '邀请链接无效或已被重置，请让对方重新发一次');
          // 过期会话占着的位置让出来（主人除外），然后才判断人数
          space.editors = space.editors.filter((e) => e === space.owner || Object.hasOwn(next.sessions, e));
          if (space.editors.length >= MAX_EDITORS) fail(409, 'SPACE_FULL', '这个共享空间已经有两位编辑者了');
          space.editors.push(owner);
          return spaceView(space, owner);
        });
        return writeJson(res, 200, result);
      }
      if (action === 'invite' && method === 'POST') {
        const input = await readJson(req, 4096);
        const invite = randomBytes(12).toString('base64url');
        const result = await mutate((next) => {
          const space = memberSpace(id, owner, next);
          if (space.owner !== owner) fail(403, 'OWNER_ONLY', '只有创建者可以重置邀请');
          space.inviteDigest = digest(invite);
          if (input.removeOthers === true) space.editors = [space.owner];
          return spaceView(space, owner);
        });
        return writeJson(res, 200, { ...result, invite });
      }
      if (action === 'leave' && method === 'POST') {
        await mutate((next) => {
          const space = memberSpace(id, owner, next);
          if (space.owner === owner) fail(409, 'OWNER_CANNOT_LEAVE', '创建者不能退出；可以重置邀请把对方移出');
          space.editors = space.editors.filter((e) => e !== owner);
        });
        return writeJson(res, 200, { ok: true });
      }
      if (!action && method === 'GET') {
        const space = memberSpace(id, owner);
        const since = Number(new URL(req.url, 'http://orbit.invalid').searchParams.get('since'));
        // 共享空间的编辑者常常隔很久才回来：访问时把会话续到 30 天，免得会话过期被挤出空间
        if (state.sessions[owner] && state.sessions[owner].expiresAt - clock() < SESSION_AGE_MS / 2) {
          await mutate((next) => { if (next.sessions[owner]) next.sessions[owner].expiresAt = clock() + SESSION_AGE_MS; });
          res.setHeader('Set-Cookie', COOKIE_NAME + '=' + cookieValue(req) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + SESSION_AGE_MS / 1000 + (options.cookieSecure ? '; Secure' : ''));
        }
        if (since === space.version) return writeJson(res, 200, { ...spaceView(space, owner), unchanged: true });
        const content = await store.readSpace(id, space.version);
        if (!content) fail(500, 'SPACE_CONTENT_MISSING', '共享空间内容读取失败');
        return writeJson(res, 200, { ...spaceView(space, owner), content });
      }
      if (!action && method === 'POST') {
        const input = await readJson(req, bodyLimit);
        const content = spaceContent(input.content);
        const base = Number(input.baseVersion);
        const result = await mutate(async (next) => {
          const space = memberSpace(id, owner, next);
          // 乐观并发：对方先保存了，就把最新版本还给客户端，由客户端按条目合并后再保存
          if (base !== space.version) return { conflict: true, space: spaceView(space, owner) };
          const version = space.version + 1;
          await store.writeSpace(id, version, content);
          space.version = version; space.updatedAt = clock(); space.updatedBy = owner;
          return { conflict: false, space: spaceView(space, owner) };
        });
        if (result.conflict) {
          const latest = await store.readSpace(id, result.space.version);
          return writeJson(res, 409, { error: 'SPACE_CONFLICT', message: localMessage(M, 'SPACE_CONFLICT', '对方刚刚也保存了，需要先合并'), ...result.space, content: latest });
        }
        return writeJson(res, 200, result.space);
      }
    }
    // 点亮：每个会话对每个主页只能点一次；只记数字，不收集任何文字（不做留言板，避免 UGC 审核责任）
    const likeMatch = /^\/api\/pages\/([A-Za-z0-9_-]{3,40})\/(likes|like)$/.exec(path);
    if (likeMatch) {
      const page = pageBySlug(likeMatch[1]);
      if (!page) fail(404, 'PAGE_NOT_FOUND', '主页不存在');
      if (!unlocked(req, page)) fail(403, 'PAGE_LOCKED', '需要先输入访问密码');
      const view = (src) => { const rec = src.likes[page.slug] || { count: 0, by: {} }; return { count: rec.count, liked: Object.hasOwn(rec.by, owner) }; };
      if (likeMatch[2] === 'likes' && method === 'GET') return writeJson(res, 200, view(state));
      if (likeMatch[2] === 'like' && method === 'POST') {
        const result = await mutate((next) => {
          const rec = next.likes[page.slug] || (next.likes[page.slug] = { count: 0, by: {} });
          if (!Object.hasOwn(rec.by, owner)) { rec.count += 1; if (Object.keys(rec.by).length < 50000) rec.by[owner] = 1; }
          return view(next);
        });
        return writeJson(res, 200, result);
      }
    }
    fail(404, 'NOT_FOUND', '接口不存在');
  }
  const handler = (req, res) => {
    route(req, res).catch((error) => {
      if (res.headersSent) return res.destroy();
      if (error instanceof AppError) return writeJson(res, error.status, { error: error.code, message: localMessage(M, error.code, error.message) });
      if (error && error.code === 'PAYMENT_NOT_IMPLEMENTED') return writeJson(res, 503, { error: 'PAYMENT_NOT_CONFIGURED', message: localMessage(M, 'PAYMENT_NOT_CONFIGURED', '该支付方式尚未开通') });
      if (error && error.code === 'PAYMENT_PROVIDER_ERROR') { if (typeof options.onError === 'function') options.onError(error); return writeJson(res, 502, { error: 'PAYMENT_PROVIDER_ERROR', message: localMessage(M, 'PAYMENT_PROVIDER_ERROR', '支付平台暂时没有响应，请稍后再试') }); }
      if (typeof options.onError === 'function') options.onError(error);
      writeJson(res, 500, { error: 'INTERNAL_ERROR', message: '服务暂时无法完成操作' });
    });
  };
  // 解锁 Cookie 的签名密钥：首次启动时生成，存在 state.json（文件权限 0600）里
  if (!state.secret) await mutate((next) => { if (!next.secret) next.secret = randomBytes(32).toString('hex'); });
  // 定制伙伴：待制作的订单（只给运营看：备注 + 照片文件名），以及交付（写入模型、删除照片）
  async function companionQueue() {
    await refresh();
    return Object.values(state.orders).filter((o) => o.companion && o.companion.status === 'queued' && o.status !== 'deleted')
      .map((o) => ({ id: o.id, status: o.status, page: o.pageSlug, kind: o.companion.kind, note: o.companion.note, photos: o.companion.photos.slice(), requestedAt: o.companion.requestedAt }));
  }
  async function deliverCompanion(orderId, files) {
    const put = {};
    for (const id of ['cat', 'girl']) {
      const b = files && files[id];
      if (!b) continue;
      if (!Buffer.isBuffer(b) || b.length < 20 || b.readUInt32LE(0) !== 0x46546C67 || b.readUInt32LE(4) !== 2) fail(400, 'INVALID_MODEL', id + ' 不是 glTF 2.0 二进制（.glb）文件');
      if (b.length > 24 * 1024 * 1024) fail(413, 'MODEL_TOO_LARGE', id + ' 模型超过 24 MB，请先压缩（如 gltf-transform / Draco 以外的方案）');
      const name = createHash('sha256').update(b).digest('hex').slice(0, 32) + '.glb';
      await media.put(name, b, 'model/gltf-binary');
      put[id] = name;
    }
    if (!put.cat && !put.girl) fail(400, 'MODEL_REQUIRED', '至少提供一个模型（--cat 或 --girl）');
    const result = await mutate((next) => {
      const o = Object.hasOwn(next.orders, orderId) ? next.orders[orderId] : null;
      if (!o || !o.companion || o.status === 'deleted') fail(404, 'ORDER_NOT_FOUND', '没有这个定制伙伴订单');
      if (o.status !== 'published' || !o.pageSlug || !Object.hasOwn(next.pages, o.pageSlug)) fail(409, 'ORDER_NOT_PUBLISHED', '订单还没有支付并发布主页');
      const page = next.pages[o.pageSlug], old = page.companions || {}, gone = [];
      next.media = next.media || {};
      const release = (n) => { const c = (next.media[n] || 1) - 1; if (c > 0) next.media[n] = c; else { delete next.media[n]; gone.push(n); } };
      for (const id of ['cat', 'girl']) if (put[id]) { if (old[id]) release(old[id]); next.media[put[id]] = (next.media[put[id]] || 0) + 1; }
      page.companions = { ...old, ...put };
      // 照片只为制作而存：交付即删除
      for (const n of o.companion.photos || []) { release(n); if (next.mediaPrivate) delete next.mediaPrivate[n]; }
      o.companion = { kind: o.companion.kind, status: 'delivered', deliveredAt: clock(), photos: [] };
      return { slug: o.pageSlug, gone, companions: page.companions };
    });
    for (const n of result.gone) await media.remove(n);
    return result;
  }
  return {
    handler, confirmPayment, applyVerifiedPayment, product, deletePage: (slug) => deletePage(slug, null), media, companionQueue, deliverCompanion,
    listOrders: async () => { await refresh(); return Object.values(state.orders).map((o) => ({ ...summary(o), dev: o.dev === true })); },
    stats: () => { const all = clone(state.stats || {}); mergeStats(all, pendingStats); return all; },
    idle: () => mutationTail,
    createServer: () => {
      const server = http.createServer(handler);
      // 每分钟把还没落盘的计数写一次（没有新计数就不写）
      const timer = setInterval(() => { if (Object.keys(pendingStats).length) mutate(() => {}).catch(() => {}); }, options.statsFlushMs || 60000);
      timer.unref();
      server.on('close', () => clearInterval(timer));
      return server;
    },
  };
}
