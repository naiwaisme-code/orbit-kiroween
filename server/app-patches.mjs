// 所有应用共用的补丁（作用在已翻译成英文的页面上；每条必须恰好命中一次，否则构建失败）。
// 没有 --app 时这个文件不会被调用，所以美国版和中国版的输出不变。
// 补丁按任务逐步加入：见 .kiro/specs/two-apps/tasks.md
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 分享图地址：给了站点地址（ORBIT_SITE_URL）就写绝对地址，否则写相对地址（有些链接预览不认相对地址）。 */
export function shareImageUrl(app, siteUrl = '') {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  return base ? base + '/' + app.id + '/share.jpg' : 'share.jpg';
}

export const REPO_URL_PLACEHOLDER = 'REPO_URL';

/** 源码链接的地址：给了就必须是 http(s) 地址（进了页面，要防注入）；没给就用占位符 REPO_URL。 */
export function sourceUrl(repoUrl = '') {
  const u = String(repoUrl || '').trim();
  if (!u) return REPO_URL_PLACEHOLDER;
  if (!/^https?:\/\/[^\s"'<>\\`]+$/.test(u)) throw new Error('ORBIT_REPO_URL must be an http(s) address without spaces or quotes');
  return u;
}

export function sharedPatches(app, { static: isStatic = false, repoUrl = '', siteUrl = '' } = {}) {
  const source = sourceUrl(repoUrl);
  const patches = [
    {
      why: 'app: the page title, description and share tags come from the app',
      find: '<title>ORBIT</title>',
      replace: '<title>' + esc(app.title) + '</title>\n<meta property="og:title" content="' + esc(app.title) + '">\n<meta property="og:description" content="' + esc(app.description) + '">\n<meta property="og:image" content="' + esc(shareImageUrl(app, siteUrl)) + '">',
    },
    {
      why: 'app: the description meta tag',
      find: '<meta name="description" content="A personal page built as a 3D world: your work and memories sit on a shelf to pick up and explore, or switch to a toy galaxy where every moment is a collected star.">',
      replace: '<meta name="description" content="' + esc(app.description) + '">',
    },
    {
      why: 'app: the title the page sets after it loads keeps the app name',
      find: "document.title = p.name ? p.name + ' · ORBIT' : 'ORBIT';",
      replace: 'document.title = p.name ? p.name + ' + JSON.stringify(' · ' + app.title) + ' : ' + JSON.stringify(app.title) + ';',
    },
    {
      why: 'app: the template list is filtered to the app (no list in the slot means no change)',
      find: '].filter((x) => !x.flag || FEATURES[x.flag]);',
      replace: '].filter((x) => (!x.flag || FEATURES[x.flag]) && (!FEATURES.templates || FEATURES.templates.includes(x.id)));',
    },
    {
      why: 'app: the editor gift controls can be hidden (personal-shelf)',
      find: "    el('h3', { class: 'export-heading', text: 'Gift wrapping' }),\n    studioGift(),",
      replace: "    FEATURES.hideGift ? null : el('h3', { class: 'export-heading', text: 'Gift wrapping' }),\n    FEATURES.hideGift ? null : studioGift(),",
    },
    {
      why: 'MIT: the welcome card offers the source code',
      find: 'Export an offline page anytime.</p>',
      replace: 'Export an offline page anytime.</p><p class="onboard-source"><a href="' + esc(source) + '" target="_blank" rel="noopener">Source code (MIT)</a></p>',
    },
    {
      why: 'MIT: the style of that link (same dark violet as the hook line, 7.65:1 on the card)',
      find: '.onboard-hook { color: #5a3d85; font-size: 15px; font-weight: 700; line-height: 1.4; }',
      replace: '.onboard-hook { color: #5a3d85; font-size: 15px; font-weight: 700; line-height: 1.4; }\n.onboard-source { font-size: 12px; line-height: 1.6; margin: 0; }\n.onboard-source a { color: #5a3d85; text-decoration: underline; }',
    },
    {
      why: 'MIT: the export tab offers the source code too',
      find: "    el('h2', { class: 'export-heading', text: 'Save offline (free)' }),",
      replace: "    el('p', { class: 'export-caption' }, el('a', { href: " + JSON.stringify(source) + ", target: '_blank', rel: 'noopener', text: 'Source code (MIT)' })),\n    el('h2', { class: 'export-heading', text: 'Save offline (free)' }),",
    },
  ];
  if (isStatic) patches.push(...staticPatches());
  return patches;
}

// 静态构建（任何主机都没有服务端）：页面把自己当成离线文件，所以不会去调 /api。
// 发布位置显示一个模拟价格页；文案不出现任何品牌名；“离线文件”的提示改成中性的“本演示里没有”。
function staticPatches() {
  return [
    {
      why: 'static: on any host the page behaves as an offline file, so nothing calls /api',
      find: 'const HOSTED = /^https?:$/.test(location.protocol);',
      replace: 'const HOSTED = /^https?:$/.test(location.protocol) && !FEATURES.static;',
    },
    {
      why: 'static: where Publish sits, a mock price screen',
      find: "    publishStatus('This is the offline-file version: editing, previewing and saving offline are all free. Publishing a page with your own link requires deploying this product to a server with payments connected (see the README and the commercial launch guide). You won’t be charged right now.', 'warn');\n    setPayButton('Needs a server to publish', false);",
      replace: "    publishStatus('Demo · no payment is taken. In the full product, publishing gives your page its own link for $3, once, and the link never expires. In this demo, editing, previewing and saving offline are free.', 'warn');\n    setPayButton('Demo only · no payment', false);",
    },
    {
      why: 'static: the publish box lists the price terms without brand names',
      find: '<li>Pay once. Your link never expires. Less than a greeting card. Apple Pay, Google Pay or card, where available.</li>',
      replace: '<li>Pay once. Your link never expires. Less than a greeting card.</li>',
    },
    {
      why: 'static: no legal links (the legal pages need a server); the box stays empty and hidden',
      find: '<p class="publish-free publish-legal" id="publishLegal" hidden>By paying, you agree to the <a id="legalTerms" href="/legal/terms" target="_blank" rel="noopener">Terms</a> and <a id="legalPrivacy" href="/legal/privacy" target="_blank" rel="noopener">Privacy Policy</a>.<span id="refundLine"> Not happy? Full refund within 7 days.</span></p>',
      replace: '<p class="publish-free publish-legal" id="publishLegal" hidden></p>',
    },
    {
      why: 'static: the draft key ignores a trailing index.html, so /app/ and /app/index.html share a draft; two apps keep apart by folder',
      find: "const STORE_PREFIX = 'orbit.template.' + hashStr(STORE_NAMESPACE + '|' + location.pathname).toString(36) + '.';",
      replace: "const STORE_PREFIX = 'orbit.template.' + hashStr(STORE_NAMESPACE + '|' + location.pathname.replace(/index\\.html$/, '')).toString(36) + '.';",
    },
    {
      why: 'static: shared editing is not part of the demo',
      find: "  if (!HOSTED) return [el('p', { class: 'note', text: 'Edit together needs the online version: run node server/cli.mjs serve on a server, then open the editor from its web address. An offline web file opened by double-click can\\'t sync with anyone.' })];",
      replace: "  if (!HOSTED) return [el('p', { class: 'note', text: 'Not available in this demo.' })];",
    },
    {
      why: 'static: the AI helper is not part of the demo',
      find: "    box.append(el('p', { class: 'export-caption', text: 'This is the offline file version, so the AI helper isn\\'t available and your content isn\\'t sent to anyone. Once you run the online version with a model configured, “Write with AI” will show up here.' }));",
      replace: "    box.append(el('p', { class: 'export-caption', text: 'Not available in this demo.' }));",
    },
  ];
}
