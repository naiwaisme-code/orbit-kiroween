// R4 lane F：美国版增长界面文字（欢迎卡、付款框、发送步骤、测试付款标签）只出现在美国版，国内版不变
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../server/assemble.mjs';

const us = (await assemble({ market: 'us' })).template;
const cn = (await assemble()).template;

test('U7: the US welcome card names only real templates and has the last-minute line', () => {
  assert.ok(us.includes('Forgot a gift? Make one in 3 minutes and send it by text.'));
  assert.ok(us.includes('Birthday gift, Anniversary, Valentine, Long distance, This is my work, In memory.'));
  // R5 U3 added the holiday templates (US only); the welcome card still lists only real ones
  assert.ok(!cn.includes('Holiday,') && !cn.includes('Graduation'));
  assert.ok(!cn.includes('Forgot a gift?'));
});

test('U2: the pay box has the promise strip, keeps the refund line and the pay button', () => {
  assert.ok(us.includes('Pay once. Your link never expires. Less than a greeting card.'));
  assert.ok(us.includes('Apple Pay, Google Pay or card, where available.'));
  assert.ok(us.includes('id="publishPay"') && us.includes('id="refundLine"'));
  assert.ok(!/Less than a greeting card/.test(cn));
});

test('U1: the US build has the Messages button, gated by FEATURES.share and touch', () => {
  assert.ok(us.includes('Send in Messages'));
  assert.ok(us.includes('I made you something. Open it on your phone: '));
  assert.ok(us.includes("'sms:?&body='"));
  assert.ok(us.includes('FEATURES.share && navigator.maxTouchPoints > 0'));
  assert.ok(!cn.includes('Send in Messages'));
  assert.match(cn, /share: false/);
  assert.match(us, /"share":\s*true/);
});

test('M1-F: the test-payment label shows only when the server says testPayments is true', () => {
  assert.ok(us.includes('Test payment. No money is taken.'));
  assert.ok(us.includes('id="publishTest" hidden'));
  assert.ok(us.includes("$('#publishTest').hidden = PRODUCT_CONFIG.testPayments !== true;"));
  assert.ok(!us.includes('testPayments: false'), 'the client defaults stay untouched');
  assert.ok(!cn.includes('Test payment.'));
});

test('U5: the gift ending links to /?ref=gift only in the US build, behind the badge switch', () => {
  assert.ok(us.includes('Make one for someone'));
  assert.ok(us.includes("href: '/?ref=gift'"));
  assert.ok(us.includes('FEATURES.badge && document.documentElement.dataset.orbitBadge'));
  assert.ok(!cn.includes('Make one for someone'));
});
