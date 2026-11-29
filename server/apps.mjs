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

async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { throw new Error('App file ' + path + ': ' + error.message); }
}

/** 读取一个应用。id 不认识时报错并列出已有的应用（不回退成别的应用）。 */
export async function loadApp(id, { root = ROOT, fresh = false } = {}) {
  if (id && typeof id === 'object' && id.id) return id;
  if (!APP_IDS.includes(id)) throw new Error('Unknown app "' + id + '" (expected one of ' + APP_IDS.join(', ') + ')');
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
  };
  cache.set(key, app);
  return app;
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
  const drop = new Set(Array.isArray(overlay.dropSections) ? overlay.dropSections : []);
  if (drop.size) out.sections = (content.sections || []).filter((s) => !drop.has(s.id));
  return out;
}
