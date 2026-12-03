// 把 src/index.html（模板）和 content/demo.json（演示内容）+ content/media（图片、视频）
// 组装成一个完全离线可用的单文件网页。构建脚本和服务端共用这一份逻辑。
import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, extname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateTemplate, stripCodeComments } from './i18n.mjs';
import { loadMarket, clientMarket } from './market.mjs';
import { loadApp, overlayContent, renameText } from './apps.mjs';
import { sharedPatches } from './app-patches.mjs';

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 市场包的源码补丁：每条 find 必须恰好命中 count 次（默认 1），否则构建失败，避免源码改了以后补丁悄悄失效。 */
export function applyPatches(source, patches = []) {
  let out = source;
  for (const [i, p] of patches.entries()) {
    if (!p || typeof p.find !== 'string' || (typeof p.replace !== 'string' && typeof p.replace !== 'function') || !p.find) throw new Error('Patch #' + i + ' needs find/replace strings');
    const want = Number.isInteger(p.count) ? p.count : 1;
    const parts = out.split(p.find);
    if (parts.length - 1 !== want) throw new Error('Patch #' + i + ' (' + (p.why || p.find.slice(0, 60)) + ') matched ' + (parts.length - 1) + ' time(s), expected ' + want);
    out = parts.join(typeof p.replace === 'function' ? p.replace() : p.replace);
  }
  return out;
}

/** 把中文源码模板变成某个市场的模板：补丁 → 逐段替换文案（严格：缺一条就报错）→ 语言标记 → 市场配置槽位。 */
export function localizeTemplate(source, market, { strict = true } = {}) {
  if (!market || market.id === 'cn') return fillMarketSlot(source, {});
  if (!market.strings) throw new Error('Market ' + market.id + ' has no strings.json');
  const patched = applyPatches(source, market.patches);
  const { html: translated } = translateTemplate(patched, market.strings, { strict });
  // 源码注释是写给开发者的（中文），市场版本不带出去
  const html = stripCodeComments(translated);
  const tagged = html.replace(/<html\b([^>]*)>/i, (_, attrs) => '<html' + attrs.replace(/\slang="[^"]*"/i, '').replace(/\sdata-orbit-market="[^"]*"/i, '') + ' lang="' + market.htmlLang + '" data-orbit-market="' + market.id + '">');
  return fillMarketSlot(tagged, clientMarket(market));
}

export function fillMarketSlot(template, data) {
  let count = 0;
  const html = template.replace(/(<script\b(?=[^>]*\bid\s*=\s*["']orbit-market["'])[^>]*>)[\s\S]*?(<\/script\s*>)/gi, (_, open, close) => { count++; return open + encodeJsonForHtmlScript(data) + close; });
  return count === 1 ? html : template;
}
const MEDIA_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };
const IMAGE_DATA_LIMIT = 200000;          // 与前端 safeUrl 的图片 data URI 上限一致
const VIDEO_BYTES_LIMIT = 20 * 1024 * 1024; // 与前端 LIMITS.videoBytes 一致

export function encodeJsonForHtmlScript(value) {
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError('JSON.stringify returned undefined');
  return json.replace(/[<>&\u2028\u2029]/g, (ch) => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' })[ch]);
}

export function replaceContentSlot(template, content) {
  let count = 0;
  const html = template.replace(/(<script\b(?=[^>]*\bid\s*=\s*["']orbit-content["'])[^>]*>)[\s\S]*?(<\/script\s*>)/gi, (_, open, close) => {
    count++;
    return open + encodeJsonForHtmlScript(content) + close;
  });
  if (count !== 1) throw new Error('Expected exactly one orbit-content slot, found ' + count);
  return html;
}

async function inlineMedia(value, mediaRoot, report, linkBase) {
  if (typeof value !== 'string' || !/^media\//.test(value)) return value;
  // 托管的编辑器：演示媒体走 /media/demo/ 外链（首屏只下载 HTML），离线文件和导出仍然内联
  if (linkBase) { const name = value.slice('media/'.length); if (!/^[a-z0-9][a-z0-9.-]{0,60}$/.test(name) || !MEDIA_TYPES[extname(name).toLowerCase()]) throw new Error('Unsupported media path: ' + value); return linkBase + name; }
  const file = resolve(mediaRoot, value.slice('media/'.length));
  const rel = relative(mediaRoot, file);
  if (!rel || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel)) throw new Error('Media path escapes media directory: ' + value);
  const type = MEDIA_TYPES[extname(file).toLowerCase()];
  if (!type) throw new Error('Unsupported media type: ' + value);
  const info = await stat(file);
  if (type.startsWith('video/') && info.size > VIDEO_BYTES_LIMIT) throw new Error('Video exceeds 20 MB: ' + value);
  const uri = 'data:' + type + ';base64,' + (await readFile(file)).toString('base64');
  if (type.startsWith('image/') && uri.length > IMAGE_DATA_LIMIT) throw new Error('Image too large after base64 (' + uri.length + ' chars > ' + IMAGE_DATA_LIMIT + '): ' + value);
  report.files++; report.bytes += info.size;
  return uri;
}

export async function loadDemoContent(options = {}) {
  const root = options.projectRoot || PROJECT_ROOT;
  const contentPath = options.contentPath || resolve(root, 'content/demo.json');
  const mediaRoot = options.mediaRoot || resolve(dirname(contentPath), 'media');
  const content = JSON.parse(await readFile(contentPath, 'utf8'));
  const report = { files: 0, bytes: 0 };
  for (const section of content.sections || []) for (const item of section.items || []) for (const media of item.media || []) {
    media.src = await inlineMedia(media.src, mediaRoot, report, options.linkBase);
    if (media.poster) media.poster = await inlineMedia(media.poster, mediaRoot, report, options.linkBase);
  }
  if (content.settings && content.settings.music && content.settings.music.src && !/^bgm:/.test(content.settings.music.src)) content.settings.music.src = await inlineMedia(content.settings.music.src, mediaRoot, report, options.linkBase);
  return { content, report };
}

// 内置背景音乐库：content/bgm/bgm.json + 同名 mp3，全部为本项目自制合成音轨（scripts/make-bgm.mjs），无第三方版权。
// 填进模板里的 orbit-bgm 槽位；用户选内置曲目时内容里只存 "bgm:<id>"，导出的离线网页自带这几首。
// 曲目表：content/bgm/bgm.json；市场包里的 bgm.json 只覆盖标题和说明（同一个 id）
export async function bgmTracks(root = PROJECT_ROOT, market = null) {
  let list;
  try { list = JSON.parse(await readFile(resolve(root, 'content/bgm/bgm.json'), 'utf8')); } catch { return []; }
  const local = new Map(((market && market.bgm) || []).filter((t) => t && t.id).map((t) => [t.id, t]));
  return list.filter((t) => t && /^[a-z0-9-]{1,24}$/.test(t.id)).map((t) => {
    const l = local.get(t.id) || {};
    return { id: t.id, title: String(l.title || t.title || t.id).slice(0, 20), mood: String(l.mood || t.mood || '').slice(0, 40), path: resolve(root, 'content/bgm', t.id + '.mp3') };
  });
}
export async function loadBgmLibrary(root = PROJECT_ROOT, market = null) {
  const out = [];
  for (const t of await bgmTracks(root, market)) {
    const bytes = await readFile(t.path);
    out.push({ id: t.id, title: t.title, mood: t.mood, src: 'data:audio/mpeg;base64,' + bytes.toString('base64') });
  }
  return out;
}

export function fillBgmSlot(template, library) {
  let count = 0;
  const html = template.replace(/(<script\b(?=[^>]*\bid\s*=\s*["']orbit-bgm["'])[^>]*>)[\s\S]*?(<\/script\s*>)/gi, (_, open, close) => { count++; return open + encodeJsonForHtmlScript(library) + close; });
  return count === 1 ? html : template;
}

// 伙伴（布偶猫、小女孩）：assets/characters/ 下的立绘（礼物仪式里出场用）和可选的 GLB 模型。
// 离线网页把 GLB 直接打包进去（不超过 maxGlb）；托管站点只给地址（/assets/characters/<id>.glb），按需下载。
export const GLB_MAX_INLINE = 6 * 1024 * 1024;
export async function loadCompanionAssets(root = PROJECT_ROOT, { inlineGlb = true, maxGlb = GLB_MAX_INLINE } = {}) {
  const dir = resolve(root, 'assets/characters'), out = { art: {}, glb: {} };
  for (const id of ['girl', 'cat']) {
    try { out.art[id] = 'data:image/webp;base64,' + (await readFile(resolve(dir, id + '-front.webp'))).toString('base64'); } catch { /* 没有立绘 */ }
    try {
      const b = await readFile(resolve(dir, id + '.glb'));
      if (b.length < 20 || b.readUInt32LE(0) !== 0x46546C67) continue;
      // 离线网页：小于上限就打包进去；托管站点：只写地址，按需下载（有缓存）
      if (!inlineGlb) out.glb[id] = '/assets/characters/' + id + '.glb';
      else if (b.length <= maxGlb) out.glb[id] = 'data:model/gltf-binary;base64,' + b.toString('base64');
    } catch { /* 还没有模型：用图元拼的版本 */ }
  }
  return out;
}
export function fillCompanionSlot(template, data) {
  let count = 0;
  const html = template.replace(/(<script\b(?=[^>]*\bid\s*=\s*["']orbit-companions["'])[^>]*>)[\s\S]*?(<\/script\s*>)/gi, (_, open, close) => { count++; return open + encodeJsonForHtmlScript(data) + close; });
  return count === 1 ? html : template;
}

export { MEDIA_TYPES };
/** 应用层（只在 options.app 给出时才会运行）：对已翻译成英文的页面做精确替换，再把应用信息写进市场槽位。 */
export function applyApp(html, app, market, { static: isStatic = false, repoUrl = '', siteUrl = '' } = {}) {
  const features = { ...clientMarket(market).features, ...(app.features || {}), templates: app.templates, ...(app.hideGift ? { hideGift: true } : {}), ...(isStatic ? { static: true } : {}) };
  let patched = applyPatches(html, [...sharedPatches(app, { static: isStatic, repoUrl, siteUrl }), ...app.patches]);
  if (app.play) patched = applyPlay(patched, app.play);
  // 静态构建没有服务端，所以也不给页面法律页地址（那些页面是服务端渲染的）
  return fillMarketSlot(patched, { ...clientMarket(market), ...(isStatic ? { legal: {} } : {}), features, app: { id: app.id, name: app.name } });
}

/** Play layer: brand name → the small-model slot → styles and scripts at the end of the template. The scripts run in the template's closure and plug in through the PLAY hooks. */
export function applyPlay(html, play) {
  let out = applyPatches(html, [{ why: 'play: the export file name carries the brand without spaces', find: "filename:safeName+'-ORBIT-'+", replace: "filename:safeName+'-" + play.fileBrand + "-'+" }]);
  for (const [from, to] of play.phrases || []) out = out.split(from).join(to);
  out = out.split('ORBIT').join(play.brand);
  out = applyPatches(out, [{ why: 'play: the bundled models get their own data slot', find: '<script type="application/json" id="orbit-companions-page">{}</script>', replace: () => '<script type="application/json" id="orbit-companions-page">{}</script>\n<script type="application/json" id="orbit-props">' + encodeJsonForHtmlScript({ items: play.props }) + '</script>' }]);
  // the play scripts read the app's brand (cards, panels, file names) and its share tag from these three constants
  const head = '\nconst PLAY_BRAND = ' + JSON.stringify(play.brand) + ', PLAY_FILE_BRAND = ' + JSON.stringify(play.fileBrand) + ', PLAY_TAG = ' + JSON.stringify(play.tag || '') + ';\n';
  return applyPatches(out, [
    { why: 'play: styles go at the end of the style sheet', find: '</style>', replace: () => play.css + '\n</style>' },
    { why: 'play: the script goes right before the page boots', find: "\nif (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);", replace: () => head + play.js + "\nif (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);" },
  ]);
}

export async function assemble(options = {}) {
  const root = options.projectRoot || PROJECT_ROOT;
  const market = options.market ? await loadMarket(options.market, { root }) : null;
  const app = options.app ? await loadApp(options.app, { root }) : null;
  if (app && (!market || market.id !== app.market)) throw new Error('App ' + app.id + ' needs --market ' + app.market);
  if (options.static && !app) throw new Error('--static needs --app');
  // ORBIT_I18N_LAX=1 只用于开发中途预览：缺译文时保留中文而不报错。正式构建和测试一律严格
  let source = localizeTemplate(await readFile(options.templatePath || resolve(root, 'src/index.html'), 'utf8'), market, { strict: process.env.ORBIT_I18N_LAX !== '1' });
  if (app) source = applyApp(source, app, market, { static: !!options.static, repoUrl: options.repoUrl || process.env.ORBIT_REPO_URL || '', siteUrl: options.siteUrl || process.env.ORBIT_SITE_URL || '' });
  // 不卖陪伴伙伴的市场（美国）：不把伙伴立绘和模型打包进页面
  // an app can switch the companions on by itself (ORBIT Play casts the felt cat and girl)
  const companionsOn = app && app.features && typeof app.features.companions === 'boolean' ? app.features.companions : !(market && market.features.companions === false);
  const companions = !companionsOn ? { art: {}, glb: {} } : await loadCompanionAssets(root, { inlineGlb: options.inlineGlb !== false });
  const rename = app && app.overlay && Array.isArray(app.overlay.rename) ? app.overlay.rename : null;
  const library = await loadBgmLibrary(root, market);
  const template = fillCompanionSlot(fillBgmSlot(source, rename ? library.map((t) => ({ ...t, title: renameText(t.title, rename) })) : library), companions);
  const contentPath = options.contentPath || (market && market.demoPath) || undefined;
  const loaded = await loadDemoContent({ ...options, contentPath });
  const content = app ? overlayContent(loaded.content, app.overlay) : loaded.content;
  const report = loaded.report;
  return { html: replaceContentSlot(template, content), template, content, report, market, app };
}
