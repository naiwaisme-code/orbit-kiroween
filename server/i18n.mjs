// 界面文案的“市场包”翻译（零依赖）。
//
// 源码（src/index.html）里的界面文字一律用中文书写，它同时是翻译的“键”。
// 构建美国版时，扫描模板里的三类文字并按词典替换：
//   1. 内联脚本里的字符串字面量和模板字符串片段（注释、正则字面量不动）；
//   2. HTML 文本节点和属性值；
//   3. <style> 里的 CSS 字符串（content: '…'）。
// 词典缺词时严格模式直接报错，保证美国版界面里不会漏出中文。
const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;
export const hasCjk = (s) => CJK.test(s);

const REGEX_BEFORE = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_KEYWORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'yield', 'await', 'instanceof']);

function cook(raw) {
  // 把源码里的转义序列还原成真实字符（只处理本项目用得到的几种）
  return raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (_, e) => {
    if (e[0] === 'u' && e[1] === '{') return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
    if (e[0] === 'u' && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === 'x' && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
    return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', '\n': '' }[e] ?? e;
  });
}
function escapeFor(value, quote) {
  // 模板字符串里可以直接换行，只转义反斜杠、反引号和 ${
  if (quote === '`') return value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  const out = value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return out.split(quote).join('\\' + quote);
}
// 着色器源码（GLSL）写在模板字符串里，里面的中文是代码注释，不是界面文字
const GLSL = /#version|\buniform\b|\bvoid main\b|\bgl_Position\b|\bprecision\s+(?:high|medium|low)p\b|\bvec[234]\s*\(/;
export const isCodeString = (seg) => seg.kind === 'js' && seg.quote === '`' && GLSL.test(seg.raw);

/**
 * 扫描一段 JavaScript，回调每个字符串片段：{ kind:'js', quote, start, end, raw }。
 * start/end 指向引号内部（不含引号）；模板字符串的每个文字片段单独回调。
 */
export function scanJs(code, onString, from = 0, to = code.length, onComment = null) {
  let i = from, last = null;
  const isIdent = (c) => /[A-Za-z0-9_$\u0080-\uffff]/.test(c);
  function scanQuoted(q) {
    const s = i + 1; let j = s;
    while (j < to && code[j] !== q) { if (code[j] === '\\') j++; else if (code[j] === '\n') throw new Error('Unterminated string at ' + s); j++; }
    onString({ kind: 'js', quote: q, start: s, end: j, raw: code.slice(s, j) });
    i = j + 1; last = 'str';
  }
  function scanTemplate() {
    let j = i + 1, s = j;
    for (;;) {
      if (j >= to) throw new Error('Unterminated template at ' + s);
      const c = code[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '`') { onString({ kind: 'js', quote: '`', start: s, end: j, raw: code.slice(s, j) }); i = j + 1; last = 'str'; return; }
      if (c === '$' && code[j + 1] === '{') {
        onString({ kind: 'js', quote: '`', start: s, end: j, raw: code.slice(s, j) });
        j = scanExpr(j + 2);           // 返回右花括号之后的位置
        s = j; continue;
      }
      j++;
    }
  }
  function scanExpr(p) {
    // 模板里的 ${ … }：递归扫描，直到配对的右花括号
    const saveI = i, saveLast = last; let depth = 0;
    i = p; last = '(';
    while (i < to) {
      const c = code[i];
      if (c === '{') { depth++; i++; last = '{'; continue; }
      if (c === '}') { if (depth === 0) { const end = i + 1; i = saveI; last = saveLast; return end; } depth--; i++; last = '}'; continue; }
      step();
    }
    throw new Error('Unterminated template expression at ' + p);
  }
  function scanRegex() {
    let j = i + 1, inClass = false;
    while (j < to) {
      const c = code[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '\n') throw new Error('Unterminated regex at ' + i);
      if (inClass) { if (c === ']') inClass = false; }
      else if (c === '[') inClass = true;
      else if (c === '/') break;
      j++;
    }
    j++;
    while (j < to && /[a-z]/i.test(code[j])) j++;
    i = j; last = 'regex';
  }
  function step() {
    const c = code[i];
    if (/\s/.test(c)) { i++; return; }
    if (c === '/' && code[i + 1] === '/') { const e = code.indexOf('\n', i); const end = e < 0 || e > to ? to : e; if (onComment) onComment({ kind: 'line', start: i, end }); i = end; return; }
    if (c === '/' && code[i + 1] === '*') { const e = code.indexOf('*/', i + 2); if (e < 0) throw new Error('Unterminated comment at ' + i); if (onComment) onComment({ kind: 'block', start: i, end: e + 2 }); i = e + 2; return; }
    if (c === "'" || c === '"') return scanQuoted(c);
    if (c === '`') return scanTemplate();
    if (c === '/') {
      if (last === null || REGEX_BEFORE.has(last) || REGEX_KEYWORDS.has(last)) return scanRegex();
      i++; last = '/'; return;
    }
    if (isIdent(c)) { let j = i; while (j < to && isIdent(code[j])) j++; last = code.slice(i, j); i = j; return; }
    last = c; i++;
  }
  while (i < to) step();
}

/** 扫描 CSS 里的字符串（跳过注释）。 */
export function scanCss(css, onString, base = 0, onComment = null) {
  let i = 0;
  while (i < css.length) {
    if (css.startsWith('/*', i)) { const e = css.indexOf('*/', i + 2), end = e < 0 ? css.length : e + 2; if (onComment) onComment({ kind: 'block', start: base + i, end: base + end }); i = end; continue; }
    const c = css[i];
    if (c === '"' || c === "'") {
      let j = i + 1; while (j < css.length && css[j] !== c) { if (css[j] === '\\') j++; j++; }
      onString({ kind: 'css', quote: c, start: base + i + 1, end: base + j, raw: css.slice(i + 1, j) });
      i = j + 1; continue;
    }
    i++;
  }
}

/** 扫描整份 HTML 模板：脚本、样式、文本节点、属性值。 */
export function scanTemplate(html, onSegment, onComment = null) {
  const re = /<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>|<style\b[^>]*>([\s\S]*?)<\/style\s*>|<[A-Za-z][^>]*>|<\/[A-Za-z][^>]*>/g;
  let pos = 0, m;
  const text = (from, to) => {
    const chunk = html.slice(from, to);
    if (!hasCjk(chunk)) return;
    // 文本节点：去掉首尾空白再作为键，替换时保留原来的空白
    const lead = chunk.match(/^\s*/)[0].length, trail = chunk.match(/\s*$/)[0].length;
    onSegment({ kind: 'html', start: from + lead, end: to - trail, raw: chunk.slice(lead, chunk.length - trail) });
  };
  while ((m = re.exec(html))) {
    text(pos, m.index);
    const tag = m[0];
    if (tag.startsWith('<!--')) { if (onComment) onComment({ kind: 'html', start: m.index, end: m.index + tag.length }); }
    else if (m[2] !== undefined) {
      const attrs = m[1] || '';
      const type = /\btype\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase();
      if (!type || type === 'text/javascript' || type === 'application/javascript' || type === 'module') {
        const bodyStart = m.index + tag.indexOf('>') + 1;
        scanJs(html, onSegment, bodyStart, bodyStart + m[2].length, onComment);
      }
    } else if (m[3] !== undefined) {
      const bodyStart = m.index + tag.indexOf('>') + 1;
      scanCss(m[3], onSegment, bodyStart, onComment);
    } else {
      // 属性值
      const attrRe = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let a;
      while ((a = attrRe.exec(tag))) {
        const val = a[3] !== undefined ? a[3] : a[4];
        if (!hasCjk(val)) continue;
        const s = m.index + a.index + a[0].length - val.length - 1;
        onSegment({ kind: 'attr', quote: a[3] !== undefined ? '"' : "'", start: s, end: s + val.length, raw: val });
      }
    }
    pos = m.index + tag.length;
  }
  text(pos, html.length);
}

const decodeEntities = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' })[e]);
const encodeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encodeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** 片段的“键”：脚本和样式用还原转义后的文字，HTML 用解码实体后的文字。 */
export function segmentKey(seg) {
  if (seg.kind === 'js' || seg.kind === 'css') return cook(seg.raw);
  return decodeEntities(seg.raw.replace(/\s+/g, ' '));
}

/** 列出模板里所有含中文的文字片段（翻译清单用）。 */
export function collectStrings(html) {
  const found = new Map();
  scanTemplate(html, (seg) => {
    if (!hasCjk(seg.raw) || isCodeString(seg)) return;
    const key = segmentKey(seg);
    const lineNo = html.slice(0, seg.start).split('\n').length;
    const lineStart = html.lastIndexOf('\n', seg.start) + 1, lineEnd = html.indexOf('\n', seg.end);
    const line = html.slice(lineStart, lineEnd < 0 ? html.length : lineEnd).trim();
    const entry = found.get(key) || { key, kinds: new Set(), count: 0, uses: [] };
    entry.kinds.add(seg.kind);
    entry.count++;
    const at = Math.max(0, seg.start - lineStart - 140);
    if (entry.uses.length < 8) entry.uses.push({ line: lineNo, context: line.length > 320 ? html.slice(lineStart + at, Math.min(lineStart + at + 320, lineEnd < 0 ? html.length : lineEnd)).trim() : line });
    found.set(key, entry);
  });
  return [...found.values()].map((e) => ({ ...e, kinds: [...e.kinds] }));
}

/**
 * 按词典翻译模板。dict: { 中文键: 译文 }。
 * strict=true 时，任何缺词都会抛错并列出缺的键。
 */
export function translateTemplate(html, dict, { strict = true } = {}) {
  const edits = [], missing = new Set();
  scanTemplate(html, (seg) => {
    if (!hasCjk(seg.raw) || isCodeString(seg)) return;
    const key = segmentKey(seg);
    if (!Object.hasOwn(dict, key) || typeof dict[key] !== 'string') { missing.add(key); return; }
    const value = dict[key];
    let out;
    if (seg.kind === 'js' || seg.kind === 'css') out = escapeFor(value, seg.quote);
    else if (seg.kind === 'attr') out = encodeAttr(value);
    else out = encodeText(value);
    edits.push([seg.start, seg.end, out]);
  });
  if (missing.size && strict) {
    const list = [...missing];
    const error = new Error('Missing ' + list.length + ' translation(s), e.g. ' + list.slice(0, 5).map((k) => JSON.stringify(k)).join(', '));
    error.missing = list;
    throw error;
  }
  edits.sort((a, b) => b[0] - a[0]);
  let out = html;
  for (const [s, e, v] of edits) out = out.slice(0, s) + v + out.slice(e);
  return { html: out, missing: [...missing], replaced: edits.length };
}

/** 扫描一段服务端 JS 源码里的中文字符串（服务端提示语的词典覆盖检查用）。 */
export function collectJsStrings(code) {
  const out = new Set();
  scanJs(code, (seg) => { if (hasCjk(seg.raw)) out.add(cook(seg.raw)); });
  return [...out];
}

/** 运行时翻译：精确匹配；带数字的句子按 {n} 占位符匹配。 */
export function makeTranslator(dict) {
  if (!dict) return (s) => s;
  const patterns = [];
  for (const [k, v] of Object.entries(dict)) {
    if (!k.includes('{')) continue;
    const names = [];
    const source = k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\w+)\\?\}/g, (_, n) => { names.push(n); return '(.+?)'; });
    patterns.push({ re: new RegExp('^' + source + '$'), names, v });
  }
  return (s) => {
    if (typeof s !== 'string' || !hasCjk(s)) return s;
    if (Object.hasOwn(dict, s)) return dict[s];
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (m) return p.v.replace(/\{(\w+)\}/g, (_, n) => { const k = p.names.indexOf(n); return k >= 0 ? m[k + 1] : ''; });
    }
    return null;
  };
}

/**
 * 去掉模板里的源码注释（HTML、CSS、JS，以及着色器字符串里的 // 注释）。
 * 市场版本用：界面已经翻译，源码注释是写给开发者的中文，不需要发给用户。行注释保留换行，块注释换成一个空格，不改变代码含义。
 */
export function stripCodeComments(html) {
  const cut = [];
  scanTemplate(html, (seg) => {
    if (!isCodeString(seg)) return;
    const re = /\/\/[^\n]*/g; let m;
    const body = html.slice(seg.start, seg.end);
    while ((m = re.exec(body))) cut.push({ start: seg.start + m.index, end: seg.start + m.index + m[0].length, with: '' });
  }, (c) => cut.push({ start: c.start, end: c.end, with: c.kind === 'block' ? ' ' : '' }));
  cut.sort((a, b) => b.start - a.start);
  let out = html, last = Infinity;
  for (const c of cut) { if (c.end > last) continue; out = out.slice(0, c.start) + c.with + out.slice(c.end); last = c.start; }
  return out;
}
