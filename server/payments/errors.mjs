export class NotImplementedPayment extends Error {
  constructor(provider, what) { super(provider + ': ' + what + ' 尚未实现，请按 docs/商业化上架指南.md 接入官方接口后再启用'); this.code = 'PAYMENT_NOT_IMPLEMENTED'; }
}
