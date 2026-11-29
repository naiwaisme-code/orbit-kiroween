import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const start = html.indexOf('function encodeJsonForHtmlScript(value) {');
const end = html.indexOf('function portableDocument(', start);
assert.ok(start >= 0 && end > start, 'Expected the actual Kimi encoder in the application');
const encode = runInNewContext(html.slice(start, end) + '; encodeJsonForHtmlScript;', {}, {timeout:1000});

test('portable JSON encoding roundtrips content and removes HTML script delimiters', () => {
  const value = {body:'</ScRiPt><script>alert(1)</script><!-- & >', unicode:'中文\u2028\u2029', nested:['<', '>', '&']};
  const encoded = encode(value);
  assert.equal(/[<>&\u2028\u2029]/.test(encoded), false);
  assert.deepEqual(JSON.parse(encoded), value);
  assert.throws(() => encode(undefined), /undefined/);
});
