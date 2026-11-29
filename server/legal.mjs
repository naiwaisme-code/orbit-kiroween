// 法律页：把 markets/<市场>/legal/*.md 渲染成静态 HTML（零依赖）。
// 只支持法律文本用得到的 Markdown：标题、段落、列表、粗体、斜体、行内代码、链接、引用、分隔线。
// 所有文字先转义；链接只放行 https:、mailto: 和站内路径。
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeHref = (u) => (/^(https:\/\/|mailto:|\/(?!\/))[^\s"'<>]*$/i.test(u) ? u : '');

export function inlineMarkdown(text) {
  let out = '', i = 0;
  const src = String(text);
  while (i < src.length) {
    const rest = src.slice(i);
    let m;
    if ((m = /^\[([^\]]{1,300})\]\(([^)\s]{1,500})\)/.exec(rest))) {
      const href = safeHref(m[2]);
      out += href ? '<a href="' + esc(href) + '"' + (/^https:/i.test(href) ? ' rel="noopener" target="_blank"' : '') + '>' + inlineMarkdown(m[1]) + '</a>' : esc(m[0]);
      i += m[0].length; continue;
    }
    if ((m = /^\*\*([^*]{1,500})\*\*/.exec(rest))) { out += '<strong>' + inlineMarkdown(m[1]) + '</strong>'; i += m[0].length; continue; }
    if ((m = /^`([^`]{1,200})`/.exec(rest))) { out += '<code>' + esc(m[1]) + '</code>'; i += m[0].length; continue; }
    if ((m = /^(?:\*([^*\s][^*]{0,300})\*|_([^_\s][^_]{0,300})_)/.exec(rest)) && !/\w/.test(src[i - 1] || '')) { out += '<em>' + inlineMarkdown(m[1] || m[2]) + '</em>'; i += m[0].length; continue; }
    out += esc(src[i]); i++;
  }
  return out;
}

export function markdownToHtml(md) {
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [], list = null;
  const flushPara = () => { if (para.length) { out.push('<p>' + inlineMarkdown(para.join(' ')) + '</p>'); para = []; } };
  const flushList = () => { if (list) { out.push('<' + list.tag + '>' + list.items.map((x) => '<li>' + inlineMarkdown(x) + '</li>').join('') + '</' + list.tag + '>'); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = /^(#{1,4})\s+(.+)$/.exec(line))) { flushPara(); flushList(); const n = Math.min(4, m[1].length + 0); out.push('<h' + n + '>' + inlineMarkdown(m[2]) + '</h' + n + '>'); continue; }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { flushPara(); flushList(); out.push('<hr>'); continue; }
    if ((m = /^\s*[-*]\s+(.+)$/.exec(line))) { flushPara(); if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = /^\s*\d{1,3}[.)]\s+(.+)$/.exec(line))) { flushPara(); if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = /^>\s?(.*)$/.exec(line))) { flushPara(); flushList(); out.push('<blockquote>' + inlineMarkdown(m[1]) + '</blockquote>'); continue; }
    if (list && /^\s{2,}\S/.test(raw)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
    flushList();
    para.push(line.trim());
  }
  flushPara(); flushList();
  return out.join('\n');
}

/** 一整页：原版天空渐变 + 玻璃卡片 + 原版字体与颜色令牌。 */
export function renderLegalPage(md, { lang = 'en-US' } = {}) {
  const body = markdownToHtml(md);
  const title = (/^#\s+(.+)$/m.exec(md) || [, 'ORBIT'])[1].replace(/[*_`]/g, '');
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)} · ORBIT</title>
<style>:root{--ink:#1d1d2b;--muted:#66667f;--violet:#6a4cff;--line:rgba(40,30,90,.10);--font-ui:"SF Pro Text",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;--font-display:"Unbounded","SF Pro Rounded",ui-rounded,"Poppins",sans-serif;--shadow:0 18px 50px rgba(70,50,150,.18),0 2px 6px rgba(70,50,150,.08)}
*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:28px 16px 60px;font-family:var(--font-ui);font-size:15.5px;line-height:1.65;color:var(--ink);-webkit-font-smoothing:antialiased;background:linear-gradient(180deg,#8fb4ff 0%,#c9c2ff 42%,#ffd3df 78%,#fff0d6 100%) fixed}
main{max-width:760px;margin:0 auto;padding:30px 34px;border-radius:28px;background:rgba(255,255,255,.86);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);border:1px solid rgba(255,255,255,.75);box-shadow:var(--shadow)}
.brand{display:inline-block;margin-bottom:6px;font-size:11px;letter-spacing:.16em;font-weight:800;color:var(--violet);text-decoration:none}
h1{font-family:var(--font-display);font-size:30px;line-height:1.2;margin:.2em 0 .6em}h2{font-size:19px;margin:1.6em 0 .4em}h3,h4{font-size:16px;margin:1.3em 0 .3em}
p,li{color:#33334a}a{color:var(--violet)}blockquote{margin:1em 0;padding:10px 14px;border-radius:12px;background:#fff;border:1px solid var(--line);color:var(--muted)}
code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace;background:#f3f1ff;padding:1px 5px;border-radius:6px}hr{border:0;border-top:1px solid var(--line);margin:2em 0}
@media(max-width:600px){main{padding:22px 18px}h1{font-size:25px}}</style></head>
<body><main><a class="brand" href="/">ORBIT</a>
${body}
</main></body></html>`;
}
