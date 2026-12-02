// 应用层：同一个模板（src/index.html + 构建脚本）加一个 apps/<id>/ 文件夹，就是一个独立的应用。
//   apps/<id>/app.json      名称、用途、标题、描述、模板清单、分享图
//   apps/<id>/content.json  演示内容的覆盖层：settings 深度合并，dropSections 删掉的板块
//   apps/<id>/patches.json  对“已翻译成英文的页面”做的精确替换（每条必须命中，和市场包的补丁同一格式）
// 应用清单和市场清单是两张分开的表（MARKET_IDS 不变）。应用只在美国市场上存在。
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();

export const APP_IDS = Object.freeze(['personal-shelf', 'gift-unwrap']);
// Apps with a play layer (a "play" block in apps/<id>/app.json). They are built from the same template and join the
// static site next to the two apps above (scripts/build-site.mjs).
export const SPINOFF_IDS = Object.freeze(['orbit-play']);

async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { throw new Error('App file ' + path + ': ' + error.message); }
}

/** 读取一个应用。id 不认识时报错并列出已有的应用（不回退成别的应用）。 */
export async function loadApp(id, { root = ROOT, fresh = false } = {}) {
  if (id && typeof id === 'object' && id.id) return id;
  if (!APP_IDS.includes(id) && !SPINOFF_IDS.includes(id)) throw new Error('Unknown app "' + id + '" (expected one of ' + [...APP_IDS, ...SPINOFF_IDS].join(', ') + ')');
  const key = root + '|' + id;
  if (!fresh && cache.has(key)) return cache.get(key);
  const dir = resolve(root, 'apps', id);
  const config = await readJson(resolve(dir, 'app.json'));
  if (config.id !== id) throw new Error('apps/' + id + '/app.json has id ' + config.id);
  if (config.market !== 'us') throw new Error('App ' + id + ': apps exist only on the "us" market (got "' + config.market + '")');
  for (const k of ['name', 'title', 'description', 'shareImage']) if (typeof config[k] !== 'string' || !config[k]) throw new Error('App ' + id + ': missing ' + k);
  if (!Array.isArray(config.templates) || !config.templates.length || config.templates.some((t) => typeof t !== 'string')) throw new Error('App ' + id + ': templates must be a non-empty list of ids');
  const files = config.files || {};
  const app = {
    ...config,
    dir,
    overlay: files.content ? await readJson(resolve(dir, files.content)) : {},
    patches: files.patches ? await readJson(resolve(dir, files.patches)) : [],
    play: config.play ? await loadPlay(dir, id, config.play) : null,
  };
  cache.set(key, app);
  return app;
}

/** Play layer: styles, scripts (joined in order) and the small models packed into the page. File names must be plain names inside the app folder. */
async function loadPlay(dir, id, play) {
  const plain = (name) => { if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,60}$/i.test(name)) throw new Error('App ' + id + ': bad play file name ' + name); return resolve(dir, name); };
  if (typeof play.brand !== 'string' || !play.brand) throw new Error('App ' + id + ': play.brand is missing');
  const cssList = Array.isArray(play.css) ? play.css : play.css ? [play.css] : [];
  const css = (await Promise.all(cssList.map((name) => readFile(plain(name), 'utf8')))).join('\n');
  // the first script is the core and runs directly in the template's closure (it defines LUMEN); every later module gets its own function scope
  const js = [];
  for (const [k, name] of (Array.isArray(play.js) ? play.js : []).entries()) {
    const code = await readFile(plain(name), 'utf8');
    // a broken module only loses itself and the page still boots (the error still reaches the console, so the QA run catches it)
    js.push(k === 0 ? '// ── ' + name + ' ──\n' + code : '// ── ' + name + ' ──\n(() => { try {\n' + code + '\n} catch (e) { console.error(' + JSON.stringify('[lumen] ' + name + ' failed to load:') + ', e); } })();');
  }
  const props = [];
  for (const p of Array.isArray(play.props) ? play.props : []) {
    if (!p || !/^[a-z0-9-]{1,40}$/.test(p.id) || !(p.h > 0.05 && p.h < 3)) throw new Error('App ' + id + ': bad play prop');
    const bytes = await readFile(plain(p.file));
    if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546C67) throw new Error('App ' + id + ': ' + p.file + ' is not a GLB');
    props.push({ id: p.id, h: p.h, data: bytes.toString('base64') });
  }
  const phrases = (Array.isArray(play.phrases) ? play.phrases : []).filter((x) => Array.isArray(x) && typeof x[0] === 'string' && x[0] && typeof x[1] === 'string');
  const tag = typeof play.tag === 'string' && /^(#[A-Za-z0-9_]{1,30})?$/.test(play.tag) ? play.tag : '';
  return { brand: play.brand, fileBrand: play.brand.replace(/[^A-Za-z0-9]+/g, '-'), tag, css, js: js.join('\n'), props, phrases };
}

function isObject(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function merge(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra)) out[k] = isObject(v) && isObject(out[k]) ? merge(out[k], v) : v;
  return out;
}

/** 演示内容的覆盖层：settings 深度合并；dropSections 里的板块 id 被删掉。不增加任何媒体。 */
export function overlayContent(content, overlay = {}) {
  const out = { ...content };
  if (isObject(overlay.settings)) out.settings = merge(content.settings || {}, overlay.settings);
  // profile: an app can change a few lines of the demo profile (for example the headline on the left)
  if (isObject(overlay.profile)) out.profile = { ...(content.profile || {}), ...overlay.profile };
  const drop = new Set(Array.isArray(overlay.dropSections) ? overlay.dropSections : []);
  if (drop.size) out.sections = (content.sections || []).filter((s) => !drop.has(s.id));
  // addSections: insert whole sections at a given position (ORBIT Play puts its small models on the shelf this way)
  if (Array.isArray(overlay.addSections) && overlay.addSections.length) {
    const list = [...(out.sections || content.sections || [])];
    for (const add of overlay.addSections) if (add && isObject(add.section)) list.splice(clampIndex(add.at, list.length), 0, JSON.parse(JSON.stringify(add.section)));
    out.sections = list;
  }
  // rename: replace brand words in the demo content (inline images and audio are left alone)
  if (Array.isArray(overlay.rename) && overlay.rename.length) return renameText(out, overlay.rename);
  return out;
}

function clampIndex(at, length) { return Number.isInteger(at) ? Math.min(Math.max(at, 0), length) : length; }
/** Replace text everywhere, recursively (data: addresses are skipped). pairs is [[from, to], …]. */
export function renameText(value, pairs = []) {
  if (typeof value === 'string') { if (/^data:/.test(value)) return value; let out = value; for (const [from, to] of pairs) out = out.split(from).join(to); return out; }
  if (Array.isArray(value)) return value.map((v) => renameText(v, pairs));
  if (isObject(value)) { const out = {}; for (const [k, v] of Object.entries(value)) out[k] = renameText(v, pairs); return out; }
  return value;
}
