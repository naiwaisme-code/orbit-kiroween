// 市场包：同一套代码，按市场切换文案、价格、货币、支付、地图、法律页和功能开关。
//   markets/<id>/market.json   价格（最小货币单位）、货币、时区、功能开关、法律页地址
//   markets/<id>/strings.json  界面文案词典（中文原文 → 当地语言），构建时替换模板里的全部中文
//   markets/<id>/patches.json  语序不同、无法逐段替换的地方：对模板源码做精确替换（每条必须命中，防止源码改动后悄悄失效）
//   markets/<id>/messages.json 服务端提示语（按错误码）
//   markets/<id>/geo.json      足迹星图的地名坐标
//   markets/<id>/bgm.json      内置曲库的当地标题
// 中国市场（cn）是源码本身，不需要任何翻译文件。
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw new Error('Market file ' + path + ': ' + error.message); }
}

export const MARKET_IDS = Object.freeze(['cn', 'us']);

/** 读取一个市场包。id 不认识时报错（不悄悄回退成别的市场）。 */
export async function loadMarket(id = 'cn', { root = ROOT, fresh = false } = {}) {
  if (id && typeof id === 'object' && id.id) return id;            // 已经加载过的市场对象
  const key = root + '|' + id;
  if (!fresh && cache.has(key)) return cache.get(key);
  if (!MARKET_IDS.includes(id)) throw new Error('Unknown market "' + id + '" (expected one of ' + MARKET_IDS.join(', ') + ')');
  const dir = resolve(root, 'markets', id);
  const config = await readJson(resolve(dir, 'market.json'));
  if (config.id !== id) throw new Error('markets/' + id + '/market.json has id ' + config.id);
  const files = config.files || {};
  const market = {
    ...config,
    dir,
    product: Object.freeze({ ...config.product }),
    addons: Object.freeze({ ...(config.addons || {}) }),
    cap: Number.isInteger(config.cap) && config.cap > 0 ? config.cap : 0,
    features: Object.freeze({ ...(config.features || {}) }),
    strings: files.strings ? await readJson(resolve(dir, files.strings), null) : null,
    messages: files.messages ? await readJson(resolve(dir, files.messages), {}) : {},
    patches: files.patches ? await readJson(resolve(dir, files.patches), []) : [],
    geo: files.geo ? await readJson(resolve(dir, files.geo)) : null,
    bgm: files.bgm ? await readJson(resolve(dir, files.bgm), []) : [],
    demoPath: files.demo ? resolve(dir, files.demo) : null,
    legalDir: resolve(dir, 'legal'),
  };
  validatePricing(market);
  cache.set(key, market);
  return market;
}

function validatePricing(m) {
  const p = m.product;
  if (!p || !Number.isInteger(p.amount) || p.amount < 1 || !/^[A-Z]{3}$/.test(p.currency || '')) throw new Error('Market ' + m.id + ': product.amount must be an integer in minor units and currency a 3-letter code');
  for (const [k, v] of Object.entries(m.addons)) if (!/^[a-z]{2,20}$/.test(k) || !Number.isInteger(v) || v < 1) throw new Error('Market ' + m.id + ': bad add-on ' + k);
  if (m.cap && m.cap < p.amount) throw new Error('Market ' + m.id + ': cap is below the base price');
}

/** 订单金额：底价 + 加购，市场有封顶价时不超过封顶价（美国：$3 起，每项 +$1，最多 $5）。 */
export function priceOf(market, addons = []) {
  let total = market.product.amount;
  for (const key of addons) total += market.addons[key] || 0;
  return market.cap ? Math.min(total, market.cap) : total;
}

/** 给浏览器的市场配置（写进页面的 orbit-market 槽位）：只有展示用的公开信息，没有任何密钥。 */
export function clientMarket(market) {
  if (!market || market.id === 'cn') return {};
  return {
    id: market.id,
    locale: market.locale,
    currency: market.currency,
    symbol: market.symbol,
    timeZone: market.timeZone || '',
    price: { amount: market.product.amount, addons: { ...market.addons }, cap: market.cap },
    refundDays: market.refundDays || 0,
    features: { ...market.features },
    legal: { ...(market.legal || {}) },
    geo: market.geo ? { cities: market.geo.cities, regions: market.geo.regions, aliases: market.geo.aliases } : null,
  };
}

/** 服务端提示语：按错误码换成当地语言；没有译文时保留原文。 */
export function localMessage(market, code, fallback) {
  if (!market || market.id === 'cn') return fallback;
  const m = market.messages && Object.hasOwn(market.messages, code) ? market.messages[code] : '';
  return typeof m === 'string' && m ? m : fallback;
}
