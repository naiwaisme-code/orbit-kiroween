import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8');
const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .find(([, attributes]) => !/\b(?:type|src)\s*=/i.test(attributes))?.[2];
assert.ok(inline, 'The actual application inline script must exist.');

// Run the application functions, rather than a test-side copy of their logic.
// The selected source has no DOM access. These tests verify content contracts;
// they do not prove that browser rendering or HTML export is XSS-safe.
const clamp = inline.match(/^const clamp = .+;$/m)?.[0];
const hashStart = inline.indexOf('function hashStr(');
const hashEnd = inline.indexOf('function rng(', hashStart);
const contentStart = inline.indexOf('const LIMITS =');
const contentEnd = inline.indexOf('function readEmbedded(', contentStart);
assert.ok(clamp && hashStart >= 0 && hashEnd > hashStart && contentStart >= 0 && contentEnd > contentStart,
  'Source boundaries must be reviewed if the application structure changes.');

const context = vm.createContext({ URL, TextDecoder, Uint8Array, atob });
vm.runInContext([
  clamp,
  inline.slice(hashStart, hashEnd),
  inline.slice(contentStart, contentEnd),
  'globalThis.contract = { sanitizeContent, safeUrl, visibleContent, publicSafeContent, sealContent };',
].join('\n'), context, { filename: 'orbit-application-content.js', timeout: 1000 });
const { sanitizeContent, safeUrl, visibleContent, publicSafeContent, sealContent } = context.contract;
const plain = value => JSON.parse(JSON.stringify(value));
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X9sAAAAASUVORK5CYII=';
const documentWith = items => ({
  profile: { name: '测试用户', role: '交互开发者' },
  sections: [{ id: 'projects', name: '项目', hue: 'sky', shape: 'cube', items }],
});

test('legitimate Chinese content, contact links and embedded media survive a JSON roundtrip', () => {
  const raw = documentWith([
    { id: 'orbit', title: '星轨作品集', summary: '将创作过程变成可探索的空间。',
      body: '第一段。\n\n第二段。', date: '2026.11', star: true,
      tags: ['交互', 'WebGL'], points: ['完成原型', '补齐导出流程'],
      media: [{ type: 'image', src: pixel, alt: '作品封面' }],
      links: [{ label: '演示', href: 'https://example.test/orbit' }, { label: '本地作品', href: 'projects/demo.html' }] },
    { id: 'second-work', title: '第二件作品', draft: true },
  ]);
  raw.profile = {
    name: '测试用户', latin: 'TEST USER', role: '交互开发者', location: '测试城市',
    pitch: '让作品自己讲故事。', status: '开放交流',
    facts: [{ value: '2', label: '件作品' }],
    contacts: [
      { label: '邮箱', value: 'hello@example.test', href: 'mailto:hello@example.test', reveal: true },
      { label: '电话', value: '+10000000000', href: 'tel:+10000000000' },
    ],
  };
  const cleaned = sanitizeContent(raw);
  assert.equal(cleaned.profile.name, raw.profile.name);
  assert.equal(cleaned.profile.contacts[0].href, 'mailto:hello@example.test');
  assert.equal(cleaned.profile.contacts[1].href, 'tel:+10000000000');
  assert.equal(cleaned.sections[0].items.length, 2);
  assert.equal(cleaned.sections[0].items[0].body, raw.sections[0].items[0].body);
  assert.equal(cleaned.sections[0].items[0].media[0].src, pixel);
  assert.equal(cleaned.sections[0].items[0].links[1].href, 'projects/demo.html');
  assert.deepEqual(plain(sanitizeContent(JSON.parse(JSON.stringify(cleaned)))), plain(cleaned));
});

test('unsafe protocols, credential-bearing URLs and executable data formats are excluded', () => {
  const rejected = [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'vbscript:msgbox(1)',
    'file:///C:/secret.txt', 'data:text/html,<script>alert(1)</script>',
    '//evil.example/payload', 'https://trusted.example@evil.example/path',
    'https://user:password@example.test/path', 'java\nscript:alert(1)',
    'relative\\asset.png',
  ];
  for (const href of rejected) assert.equal(safeUrl(href, 'link'), '', href);
  assert.equal(safeUrl('data:image/svg+xml;base64,PHN2Zy8+', 'image'), '');
  assert.equal(safeUrl(pixel, 'media'), '', 'Video sources cannot use image data URLs.');
  assert.equal(safeUrl(pixel, 'image'), pixel);
  assert.equal(safeUrl('https://example.test/image.png', 'image'), 'https://example.test/image.png');
  const cleaned = sanitizeContent(documentWith([{ title: '链接清单', links: [
    ...rejected.slice(0, 6).map(href => ({ label: '危险链接', href })),
    { label: '作品', href: 'https://example.test/work' },
  ] }]));
  assert.equal(cleaned.sections[0].items[0].links.length, 1);
  assert.equal(cleaned.sections[0].items[0].links[0].href, 'https://example.test/work');
});

test('markup-like content stays ordinary string data through sanitizing and JSON serialization', () => {
  const payload = '</script><script>globalThis.injected = true</script><img src=x onerror=alert(1)>';
  const cleaned = sanitizeContent(documentWith([{ title: '恶意文本样本', body: payload }]));
  assert.equal(cleaned.sections[0].items[0].body, payload);
  assert.equal(JSON.parse(JSON.stringify(cleaned)).sections[0].items[0].body, payload);
  assert.equal(vm.runInContext('globalThis.injected', context), undefined);
  // This is deliberately a string-data assertion. Browser DOM and portable
  // HTML parser behavior require separate integration verification.
});

test('prototype-shaped keys, duplicate IDs and reserved IDs cannot corrupt the content model', () => {
  const raw = JSON.parse('{"__proto__":{"polluted":true},"profile":{"name":"测试","__proto__":{"polluted":true}},"sections":[{"id":"projects","name":"项目","hue":"__proto__","shape":"constructor","items":[{"id":"duplicate","title":"A"},{"id":"duplicate","title":"B"},{"id":"studio","title":"C"},{"id":"constructor","title":"D"},{"title":""}]}]}');
  const cleaned = sanitizeContent(raw);
  const items = cleaned.sections[0].items;
  const ids = items.map(item => item.id);
  assert.equal(items.length, 4, 'An empty untitled entry cannot become a usable exhibit.');
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => /^[a-z0-9][a-z0-9-]*$/i.test(id) && id !== 'studio'));
  assert.ok(['peach', 'pink', 'butter', 'mint', 'sky', 'lilac', 'coral', 'lime'].includes(cleaned.sections[0].hue));
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(vm.runInContext('({}).polluted', context), undefined);
  assert.doesNotThrow(() => sanitizeContent(null));
});

test('oversized content is bounded while compliant media survive unrelated long fields', () => {
  const oversizedImage = 'data:image/png;base64,' + 'A'.repeat(200001);
  assert.equal(safeUrl(oversizedImage, 'image'), '');
  assert.equal(safeUrl('https://example.test/' + 'x'.repeat(2048), 'link'), '');
  const raw = documentWith([{
    title: 'T'.repeat(200), body: '正文'.repeat(3000),
    media: Array.from({ length: 13 }, (_, index) => ({ type: 'image', src: index ? `media/${index}.png` : pixel, alt: `图${index}` })),
    links: Array.from({ length: 9 }, (_, index) => ({ label: `作品${index}`, href: `https://example.test/${index}` })),
    points: Array.from({ length: 13 }, (_, index) => `要点${index}`),
    tags: Array.from({ length: 13 }, (_, index) => `标签${index}`),
  }]);
  const item = sanitizeContent(raw).sections[0].items[0];
  assert.ok(item.title.length <= 80);
  assert.ok(item.body.length <= 4000);
  assert.equal(item.media.length, 12);
  assert.equal(item.media[0].src, pixel);
  assert.equal(item.links.length, 8);
  assert.equal(item.points.length, 12);
  assert.equal(item.tags.length, 12);
  const large = { sections: Array.from({ length: 10 }, (_, section) => ({
    id: `section-${section}`, name: `板块${section}`,
    items: Array.from({ length: 151 }, (_, index) => ({ id: `item-${section}-${index}`, title: `作品${index}` })),
  })) };
  const bounded = sanitizeContent(large);
  assert.equal(bounded.sections.length, 9);
  assert.ok(bounded.sections.every(section => section.items.length === 150));
});

test('visitor draft filtering leaves the source and editable view intact', () => {
  const raw = documentWith([
    { id: 'published', title: '可展示作品', draft: false },
    { id: 'draft', title: '仍在整理', draft: true },
  ]);
  raw.settings = { showDrafts: false, world: 'shelf' };
  const content = sanitizeContent(raw);
  const before = JSON.stringify(content);
  const visitor = visibleContent(content, false);
  const editable = visibleContent(content, true);
  assert.deepEqual(plain(visitor.sections[0].items.map(item => item.id)), ['published']);
  assert.deepEqual(plain(editable.sections[0].items.map(item => item.id)), ['published', 'draft']);
  assert.equal(JSON.stringify(content), before);
});


test('template ships an empty slot; the assembled demo has a coherent fictional persona, memories and real media', async () => {
  const slot=JSON.parse(html.match(/<script type="application\/json" id="orbit-content">([\s\S]*?)<\/script>/)[1]);
  assert.equal(slot.profile.name, '', 'src/index.html is a template; demo content lives in content/demo.json');
  const { assemble } = await import('../server/assemble.mjs');
  const { content: raw } = await assemble();
  assert.equal(raw.profile.name, '林予星');
  assert.equal(raw.settings.demoMode, true);
  assert.equal(raw.sections.length, 8);
  const records=raw.sections.flatMap(section=>section.items);
  assert.equal(records.length, 31);
  assert.equal(new Set(records.map(item=>item.id)).size, records.length);
  assert.ok(records.every(item=>item.summary && item.body));
  const clean=sanitizeContent(raw);
  const memory=clean.sections.find(section=>section.kind==='memory');
  assert.ok(memory, 'demo includes a memory cabinet');
  assert.equal(memory.items.length, 10);
  assert.ok(memory.items.every(item=>/^\d{4}\.\d{2}\.\d{2}$/.test(item.date) && item.place));
  assert.equal(memory.items.filter(item=>item.private).length, 2);
  const media=clean.sections.flatMap(section=>section.items).flatMap(item=>item.media);
  assert.equal(media.length, 18, 'no demo media is dropped by sanitizing');
  assert.equal(media.filter(m=>m.type==='video').length, 3);
  assert.ok(media.filter(m=>m.type==='video').every(m=>m.poster.startsWith('data:image/jpeg;base64,')));
  // 同类产品里验证过付费意愿的功能，在演示里都有真实示例
  assert.ok(memory.items.filter(item=>item.first).length >= 3, 'FIRSTS');
  const capsule=memory.items.find(item=>item.id==='mem-capsule');
  assert.equal(capsule.letter, true); assert.equal(capsule.sealUntil, '2031.06.20'); assert.equal(capsule.private, false);
  assert.equal(memory.items.find(item=>item.id==='mem-letter').sealUntil, '2036.01.01');
  assert.equal(clean.profile.anniversaries.length, 3);
  assert.equal(clean.settings.music.src, 'bgm:orbit-ambient', 'demo uses a built-in royalty-free track by reference');
  const { html: built } = await assemble();
  const lib = JSON.parse(built.match(/<script type="application\/json" id="orbit-bgm">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(lib.map((t) => t.id), ['orbit-ambient', 'music-box', 'evening-breeze', 'heartbeat-stars']);
  assert.ok(lib.every((t) => t.src.startsWith('data:audio/mpeg;base64,') && t.title));
  // 礼物角：三件 3D 小物 + 扭蛋里的小事 + 悄悄话
  const gifts = clean.sections.find((s) => s.id === 'gifts');
  assert.equal(gifts.items.map((x) => x.form).join(','), 'giftbox,cake,gacha');
  assert.ok(clean.profile.moments.length >= 8 && clean.profile.moments.every((m) => m.text));
  assert.ok(memory.items.filter((x) => x.whisper).length >= 3);
  assert.equal(clean.settings.gift.ritual, 'birthday'); assert.equal(clean.settings.gift.candles, 24); assert.equal(clean.settings.gift.wraps, true);
  assert.equal(clean.settings.gift.on, false, 'gift mode is opt-in');
  assert.ok(clean.settings.gift.message.length > 10);
});

test('gift ritual, moments, whispers and built-in music references are sanitized', () => {
  const clean = sanitizeContent({ profile: { name: 'x', moments: [{ text: 'a'.repeat(200) }, '一件小事', { text: '' }, { text: '带图', img: 'javascript:alert(1)' }].concat(Array.from({ length: 40 }, (_, i) => ({ text: 'm' + i }))) },
    settings: { gift: { on: true, ritual: 'evil', candles: 500, wish: 'w'.repeat(99), wraps: 0, gacha: false }, music: { src: 'bgm:music-box', title: 't' } },
    sections: [{ id: 'm', name: 'm', kind: 'memory', items: [{ id: 'a', title: 'a', whisper: 'w'.repeat(300), form: 'gacha' }, { id: 'b', title: 'b', form: 'rocket' }] }] });
  assert.equal(clean.profile.moments.length, 24);
  assert.equal(clean.profile.moments[0].text.length, 80);
  assert.equal(clean.profile.moments[1].text, '一件小事');
  assert.equal(clean.profile.moments[2].img, undefined, 'unsafe image dropped, text kept');
  assert.equal(clean.settings.gift.ritual, 'letter'); assert.equal(clean.settings.gift.candles, 99); assert.equal(clean.settings.gift.wish.length, 60);
  assert.equal(clean.settings.gift.wraps, true, 'only an explicit false turns wrapping off'); assert.equal(clean.settings.gift.gacha, false);
  assert.equal(clean.settings.music.src, 'bgm:music-box');
  assert.equal(sanitizeContent({ sections: [], settings: { music: { src: 'bgm:../../etc' } } }).settings.music.src, '');
  assert.equal(clean.sections[0].items[0].whisper.length, 120);
  assert.equal(clean.sections[0].items[0].form, 'gacha'); assert.equal(clean.sections[0].items[1].form, '');
  // 时光胶囊封存时，悄悄话也一起封起来
  const sealed = sealContent({ sections: [{ items: [{ id: 'z', title: 't', sealUntil: '2099.01.01', whisper: 'SECRET', summary: 's', body: 'b', points: [], tags: [], media: [], links: [] }] }] }, '2026.11.14');
  assert.equal(sealed.sections[0].items[0].whisper, '');
});

test('memory fields are sanitized and private memories are never public', () => {
  const raw = { profile: { name: '测' }, sections: [{ id: 'memories', name: '记忆柜', kind: 'memory', items: [
    { id: 'm1', title: '公开记忆', date: '2024.01.02', place: '杭州'.repeat(30), mood: '开心', era: '大学', private: false },
    { id: 'm2', title: '私密记忆', private: true, place: '家' },
    { id: 'm3', title: '草稿', draft: true },
  ] }, { id: 'p', name: '项目', kind: 'evil', items: [{ id: 'x', title: '项目' }] }], settings: { showDrafts: false } };
  const clean = sanitizeContent(raw);
  assert.equal(clean.sections[0].kind, 'memory');
  assert.equal(clean.sections[0].form, 'frame');
  assert.equal(clean.sections[1].kind, '');
  assert.equal(clean.sections[0].items[0].place.length, 40);
  assert.equal(clean.sections[0].items[1].private, true);
  assert.equal(clean.sections[0].items[0].private, false);
  const owner = visibleContent(clean, true, true), visitor = visibleContent(clean, false, false);
  assert.deepEqual(plain(owner.sections[0].items.map(i => i.id)), ['m1', 'm2', 'm3']);
  assert.deepEqual(plain(visitor.sections[0].items.map(i => i.id)), ['m1']);
  const pub = publicSafeContent(clean);
  assert.equal(JSON.stringify(pub).includes('私密记忆'), false);
  assert.equal(JSON.stringify(pub).includes('草稿'), false);
});

test('AI notes are kept apart from the original text and only published when the owner chooses', () => {
  const raw = { sections: [{ id: 's', name: 'S', kind: 'memory', items: [
    { id: 'a', title: '原标题', summary: '我自己写的', ai: { text: 'AI 写的一段', model: 'GLM · x', at: '2026.11.14', show: true }, media: [{ type: 'image', src: 'https://example.com/a.jpg', ai: true }] },
    { id: 'b', title: '另一条', summary: '原文', ai: { text: '没公开的 AI 稿', model: 'm', show: false } },
  ] }], settings: { gift: { on: true, message: '我的信', ai: { text: 'AI 信', model: 'm', show: false } } } };
  const c = sanitizeContent(raw);
  const [a, b] = c.sections[0].items;
  assert.equal(a.summary, '我自己写的'); assert.equal(a.ai.text, 'AI 写的一段'); assert.equal(a.ai.show, true);
  assert.equal(a.media[0].ai, true); assert.equal(b.summary, '原文');
  const pub = publicSafeContent(c);
  assert.equal(pub.sections[0].items[0].ai.text, 'AI 写的一段');
  assert.ok(!JSON.stringify(pub).includes('没公开的 AI 稿'));
  assert.ok(!JSON.stringify(pub).includes('AI 信'));
  assert.equal(pub.settings.gift.message, '我的信');
});
