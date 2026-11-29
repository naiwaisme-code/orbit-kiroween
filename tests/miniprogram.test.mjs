import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../miniprogram/', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

for (const plat of ['wechat', 'douyin', 'alipay']) {
  test(plat + ' shell: web-view only opens our own paths; pay page is wired to the ticket checkout', () => {
    const index = read(plat + '/pages/index/index.js');
    const src = index.match(/function safePath\(raw\) \{[\s\S]*?\n\}/)[0];
    const safePath = runInNewContext(src + '; safePath', { ENTRY_PATH: '/' });
    assert.equal(safePath('/u/lin-yuxing'), '/u/lin-yuxing');
    assert.equal(safePath('/u/AbCdEfGhIjKlMnOpQrStUvWx'), '/u/AbCdEfGhIjKlMnOpQrStUvWx');
    for (const bad of ['https://evil.example', '//evil.example', '/u/../../x', '/api/orders', '%E0%A4%A', '/u/a', 'javascript:alert(1)']) assert.equal(safePath(bad), '/', bad);
    const pay = read(plat + '/pages/pay/pay.js');
    assert.match(pay, /\/checkout'/);
    assert.match(pay, /channel: '[a-z]+_miniprogram'/);
    assert.match(read(plat + '/config.js'), /SITE_ORIGIN: 'https:\/\/orbit\.example\.com'/, 'placeholder origin must be replaced before release');
  });
}
test('platform specifics: WeChat virtual payment, Douyin industrySDK + requestOrder, Alipay tradePay', () => {
  assert.match(read('wechat/pages/pay/pay.js'), /wx\.requestVirtualPayment/);
  assert.deepEqual(JSON.parse(read('douyin/package.json')).industrySDK, true);
  assert.match(read('douyin/pages/pay/pay.js'), /tt\.requestOrder[\s\S]*tt\.getOrderPayment/);
  assert.match(read('alipay/pages/pay/pay.js'), /my\.tradePay/);
  assert.ok(existsSync(new URL('README.md', root)));
});
