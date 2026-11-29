// 市场包文案工具（零依赖）
//   node scripts/i18n.mjs report [--market us]            列出模板里还没有译文的中文（补丁之后），以及词典里已经用不到的键
//   node scripts/i18n.mjs extract [--market us] > a.json   导出待翻译清单（键 + 上下文），交给译者
//   node scripts/i18n.mjs merge [--market us] a.json b.json  把译文并进 markets/<市场>/strings.json（后面的文件覆盖前面的）
// 中文没有词间空格，代码里拼接的片段在英文里常常需要首尾空格；译者交来的不换行空格（U+00A0）在首尾统一换成普通空格。
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PROJECT_ROOT, applyPatches } from '../server/assemble.mjs';
import { loadMarket } from '../server/market.mjs';
import { collectStrings, hasCjk } from '../server/i18n.mjs';

const argv = process.argv.slice(2);
const command = argv[0] || 'report';
const mi = argv.indexOf('--market');
const marketId = mi >= 0 ? argv[mi + 1] : 'us';
const files = argv.slice(1).filter((a, i, all) => a !== '--market' && all[i - 1] !== '--market');

const market = await loadMarket(marketId, { fresh: true });
const dictPath = resolve(market.dir, 'strings.json');
const source = applyPatches(await readFile(resolve(PROJECT_ROOT, 'src/index.html'), 'utf8'), market.patches);
const list = collectStrings(source);

const tidy = (v) => v.replace(/^\u00a0+/, (m) => ' '.repeat(m.length)).replace(/\u00a0+$/, (m) => ' '.repeat(m.length));

if (command === 'extract') {
  const dict = market.strings || {};
  process.stdout.write(JSON.stringify(list.filter((e) => !Object.hasOwn(dict, e.key)), null, 1) + '\n');
} else if (command === 'merge') {
  const dict = { ...(market.strings || {}) };
  for (const f of files) {
    const add = JSON.parse(await readFile(resolve(f), 'utf8'));
    for (const [k, v] of Object.entries(add)) {
      if (typeof v !== 'string') throw new Error(f + ': value for ' + JSON.stringify(k) + ' is not a string');
      if (hasCjk(v)) throw new Error(f + ': value for ' + JSON.stringify(k) + ' still contains Chinese: ' + JSON.stringify(v));
      dict[k] = tidy(v);
    }
  }
  const sorted = Object.fromEntries(Object.keys(dict).sort().map((k) => [k, dict[k]]));
  await writeFile(dictPath, JSON.stringify(sorted, null, 1) + '\n');
  console.log('Wrote ' + Object.keys(sorted).length + ' strings to ' + dictPath);
} else {
  const dict = market.strings || {};
  const keys = new Set(list.map((e) => e.key));
  const missing = list.filter((e) => !Object.hasOwn(dict, e.key));
  const unused = Object.keys(dict).filter((k) => !keys.has(k));
  for (const e of missing) console.log('MISSING  L' + e.uses[0].line + '  ' + JSON.stringify(e.key));
  console.log(missing.length + ' missing, ' + unused.length + ' unused, ' + keys.size + ' keys in template (market ' + market.id + ')');
  if (missing.length) process.exitCode = 1;
}
