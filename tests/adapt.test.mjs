import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/index.html'), 'utf8');

test('landscape tallFit only applies on portrait viewports, so companions stay in frame', () => {
  assert.match(src, /if \(dH > dW \* 1\.25 && H > W\) \{ dist = dW \* 1\.25; tallFit = true; \}/);
  assert.doesNotMatch(src, /if \(dH > dW \* 1\.25\) \{ dist = dW \* 1\.25; tallFit = true; \}/);
});

test('landscape tools sit above the bottom section chips (thumb reach)', () => {
  assert.match(src, /html\[data-chrome="landscape"\] \.tools \{[\s\S]*?bottom: calc\(50px \+ var\(--safe-b\)\);/);
  assert.match(src, /const T = rail \? \(mode === 'tablet' \? 118 : 72\) : \(mode === 'landscape' \? 52 : 64\), Bm = rail \? 18 : \(mode === 'landscape' \? 96 : 132\)/);
});

test('horizontal section chips can scroll and the selected chip stays in view', () => {
  assert.match(src, /html\[data-chrome="landscape"\] \.index-list \{[\s\S]*?min-width: 0;[\s\S]*?overflow-x: auto;/);
  assert.match(src, /function syncIndexOverflow\(/);
  assert.match(src, /s\.btn\.scrollIntoView\(\{ inline: 'nearest'/);
});

test('landscape studio leaves the chips and tools visible on the right', () => {
  assert.match(src, /html\[data-chrome="landscape"\] \.app\.has-studio \.index \{ left: min\(420px, 52%\); \}/);
  assert.match(src, /html\[data-chrome="landscape"\] \.app\.has-studio \.tools \{/);
  assert.match(src, /\$\('#app'\)\.classList\.add\('has-studio'\)/);
});

test('companion drop-in paths stay girl=小星, cat=布丁, loader unchanged', () => {
  assert.match(src, /往 assets\/characters\/\{cat,girl\}\.glb 放入模型后自动换成模型/);
  assert.match(src, /for \(const id of \['cat', 'girl'\]\)/);
  assert.match(src, /function loadCompanionModels\(/);
  assert.match(src, /function companionModelSources\(/);
  assert.match(src, /glb\[id\] === '\/assets\/characters\/' \+ id \+ '\.glb'/);
});
