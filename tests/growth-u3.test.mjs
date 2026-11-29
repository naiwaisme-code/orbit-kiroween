// R5 U3：美国节日模板只出现在美国版；国内版开关关闭、不出现这些模板
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../server/assemble.mjs';

const us = (await assemble({ market: 'us' })).template;
const cn = (await assemble()).template;

test('U3: the holidays flag is off in the CN build and on in the US build', () => {
  assert.match(cn, /share: false, holidays: false/);
  assert.match(us, /"holidays":\s*true/);
  assert.ok(!/"holidays":\s*true/.test(cn));
  assert.ok(us.includes('.filter((x) => !x.flag || FEATURES[x.flag])'));
});

test('U3: Happy Holidays is a US-only template with English text', () => {
  assert.ok(us.includes("Happy Holidays"));
  assert.ok(us.includes('Happy holidays!\\n\\nA lot happened this year'));
  assert.ok(!cn.includes('Happy Holidays'));
});

test('U3: Graduation is a US-only template with English text', () => {
  assert.ok(us.includes('Congratulations, graduate!\\n\\nI watched you get through the exams'));
  assert.ok(us.includes('For someone who just graduated'));
  assert.ok(!cn.includes('Congratulations, graduate!') && !cn.includes('Graduation'));
});

test('U3: Mother’s Day is a US-only template with English text', () => {
  assert.ok(us.includes('Happy Mother’s Day, Mom.\\n\\nSome things are hard to say out loud'));
  assert.ok(us.includes('For Mom: the things she says'));
  assert.ok(!cn.includes('Mother’s Day'));
});

test('U3: the US welcome card and hint name the new templates; CN text is unchanged', () => {
  assert.ok(us.includes('In memory. Just added: Happy Holidays, Graduation and Mother’s Day.'));
  assert.ok(us.includes('In memory / Happy Holidays / Graduation / Mother’s Day.'));
  assert.ok(cn.includes('生日、纪念日、表白、异地恋、求职、纪念，填几个空'));
});
