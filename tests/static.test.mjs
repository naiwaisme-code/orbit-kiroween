import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../server/assemble.mjs';

const APPS = ['personal-shelf', 'gift-unwrap'];
const build = async (id, extra = {}) => (await assemble({ market: 'us', app: id, ...extra })).html;
function slot(html) {
  return JSON.parse(/<script\b[^>]*\bid="orbit-market"[^>]*>([\s\S]*?)<\/script>/i.exec(html)[1]);
}
const HOSTED_OLD = 'const HOSTED = /^https?:$/.test(location.protocol);';
const HOSTED_NEW = 'const HOSTED = /^https?:$/.test(location.protocol) && !FEATURES.static;';

test('static: the flag is off by default and changes nothing', async () => {
  for (const id of APPS) {
    const html = await build(id);
    assert.equal(html.split(HOSTED_OLD).length - 1, 1);
    assert.equal(html.includes('FEATURES.static'), false);
    assert.equal('static' in slot(html).features, false);
  }
  const us = (await assemble({ market: 'us' })).html;
  assert.equal(us.split(HOSTED_OLD).length - 1, 1);
  assert.equal(us.includes('FEATURES.static'), false);
});

test('static: with the flag, the slot says static and HOSTED is false on any host', async () => {
  for (const id of APPS) {
    const html = await build(id, { static: true });
    assert.equal(slot(html).features.static, true);
    assert.equal(html.split(HOSTED_NEW).length - 1, 1);
    assert.equal(html.includes(HOSTED_OLD), false);
  }
});

import { readFile } from 'node:fs/promises';

const BRANDS = ['Apple Pay', 'Google Pay', 'Stripe', 'iMessage', 'Send in Messages', 'offline file', 'offline-file'];
const markupOf = (html) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style></style>');
const scriptsOf = (html) => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');
const count = (text, word) => text.split(word).length - 1;

test('static: the mock price screen replaces the offline notice, with the $3 model and no brand names', async () => {
  for (const id of APPS) {
    const html = await build(id, { static: true });
    assert.ok(html.includes("publishStatus('Demo · no payment is taken. In the full product, publishing gives your page its own link for $3, once, and the link never expires."));
    assert.ok(html.includes("setPayButton('Demo only · no payment', false);"));
    assert.ok(html.includes('<strong id="publishAmount">$3</strong>'));
    assert.equal(html.includes('Needs a server to publish'), false);
    assert.equal(count(html, 'Not available in this demo.'), 2, 'shared editing and the AI helper');
    assert.ok(html.includes('<p class="publish-free publish-legal" id="publishLegal" hidden></p>'));
    assert.deepEqual(slot(html).legal, {});
  }
  const plain = await build('gift-unwrap');
  assert.equal(plain.includes('Demo · no payment is taken'), false, 'not-static builds keep the offline notice');
  assert.ok(plain.includes('Needs a server to publish'));
  assert.ok(Object.keys(slot(plain).legal).length > 0);
});

test('static: no brand word in the markup; in the scripts only the audited hosted-only strings', async () => {
  for (const id of APPS) {
    const html = await build(id, { static: true });
    const markup = markupOf(html), scripts = scriptsOf(html);
    for (const w of BRANDS) assert.equal(count(markup, w), 0, 'markup has "' + w + '"');
    const allowed = { 'Send in Messages': 1, Stripe: 1 };
    for (const w of BRANDS) assert.equal(count(scripts, w), allowed[w] || 0, 'scripts: "' + w + '"');
  }
  const audit = await readFile(new URL('../.kiro/specs/two-apps/static-audit.md', import.meta.url), 'utf8');
  assert.ok(audit.includes('| Send in Messages |') && audit.includes('| Stripe |'));
});

test('static: every api( and fetch( call site is in the audit file, and the number has not changed', async () => {
  const audit = await readFile(new URL('../.kiro/specs/two-apps/static-audit.md', import.meta.url), 'utf8');
  const claimed = Number(/Call sites: (\d+)/.exec(audit)[1]);
  for (const id of APPS) {
    const html = await build(id, { static: true });
    const sites = [];
    let fn = null;
    for (const line of html.split('\n')) {
      const m = /^(?:async )?function (\w+)/.exec(line);
      if (m) fn = m[1];
      if (/\bapi\('|\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource\(/.test(line)) sites.push(fn);
    }
    assert.equal(sites.length, claimed, id + ': the number of call sites changed; review static-audit.md');
    for (const f of new Set(sites)) assert.ok(audit.includes('| ' + f + ' |'), id + ': ' + f + ' is not in the audit');
  }
});

test('static: links are relative (none absolute in the markup) and the draft key ignores a trailing index.html', async () => {
  for (const id of APPS) {
    const html = await build(id, { static: true });
    const markup = markupOf(html);
    assert.deepEqual([...markup.matchAll(/(?:href|src|action)\s*=\s*["'](\/[^"']*)["']/g)].map((m) => m[1]), [], id + ': absolute link in markup');
    const targets = [...markup.matchAll(/(?:href|src|action)\s*=\s*["']([^"']*)["']/g)].map((m) => m[1]);
    for (const bad of ['/legal', '/u/', '/manage', '?ref=']) assert.deepEqual(targets.filter((t) => t.includes(bad)), [], id + ': a link to ' + bad);
    const keyLine = /const STORE_PREFIX = .*;/.exec(html)[0];
    const expr = /hashStr\(STORE_NAMESPACE \+ '\|' \+ (.*)\)\.toString\(36\)/.exec(keyLine)[1];
    const hashSrc = /function hashStr\(s\) \{[\s\S]*?\n\}/.exec(html)[0];
    const key = new Function('location', 'STORE_NAMESPACE', hashSrc + '; return hashStr(STORE_NAMESPACE + "|" + ' + expr + ').toString(36);');
    const k = (pathname) => key({ pathname }, 'ns');
    assert.equal(k('/repo/gift-unwrap/index.html'), k('/repo/gift-unwrap/'));
    assert.notEqual(k('/repo/gift-unwrap/'), k('/repo/personal-shelf/'));
    assert.notEqual(k('/repo/gift-unwrap/'), k('/repo/gift-unwrap/other/'));
  }
  const plain = await build('gift-unwrap');
  assert.ok(plain.includes("hashStr(STORE_NAMESPACE + '|' + location.pathname).toString(36)"), 'not-static builds keep the old key');
});

import { spawnSync } from 'node:child_process';
import { sourceUrl, REPO_URL_PLACEHOLDER } from '../server/app-patches.mjs';

test('source link: both apps, static or not, offer "Source code (MIT)" in the welcome card and the export tab', async () => {
  const url = 'https://github.com/owner/orbit';
  for (const id of APPS) for (const isStatic of [false, true]) {
    const html = await build(id, { static: isStatic, repoUrl: url });
    assert.ok(html.includes('<p class="onboard-source"><a href="' + url + '" target="_blank" rel="noopener">Source code (MIT)</a></p>'), id + ' card');
    assert.ok(html.includes("text: 'Source code (MIT)'"), id + ' export tab');
    assert.ok(html.includes('.onboard-source a { color: #5a3d85; text-decoration: underline; }'));
    assert.ok(html.indexOf('<p class="onboard-source">') > html.indexOf('class="onboard-card"'));
  }
});

test('source link: no URL gives the placeholder; a bad URL fails; a plain US build has no link', async () => {
  const html = await build('gift-unwrap', { repoUrl: '' });
  assert.ok(html.includes('<a href="' + REPO_URL_PLACEHOLDER + '"'));
  assert.equal(sourceUrl(''), 'REPO_URL');
  assert.equal(sourceUrl('https://github.com/a/b'), 'https://github.com/a/b');
  for (const bad of ['javascript:alert(1)', 'https://x.test/a b', 'https://x.test/"onmouseover="x', 'https://x.test/<script>', 'ftp://x.test/a']) assert.throws(() => sourceUrl(bad), /http\(s\) address/);
  const plain = (await assemble({ market: 'us' })).html;
  assert.equal(plain.includes('Source code (MIT)'), false);
  assert.equal(plain.includes('onboard-source'), false);
});

test('source link: the build script warns when no repository URL is given', () => {
  const run = (args, env) => spawnSync(process.execPath, ['scripts/build.mjs', ...args], { cwd: new URL('..', import.meta.url), encoding: 'utf8', env: { ...process.env, ...env } });
  const without = run(['--app', 'gift-unwrap', '--check'], { ORBIT_REPO_URL: '' });
  assert.equal(without.status, 0, without.stderr);
  assert.match(without.stderr, /ORBIT_REPO_URL .* is not set/);
  const withUrl = run(['--app', 'gift-unwrap', '--check'], { ORBIT_REPO_URL: 'https://github.com/owner/orbit' });
  assert.equal(withUrl.stderr.includes('is not set'), false);
});
