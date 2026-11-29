// 发信（美国版：主页上线通知 + 用邮箱找回管理链接）。零依赖，直接调发信服务的 HTTP API；不配置就整层关闭。
//   ORBIT_EMAIL_PROVIDER = resend | postmark
//   ORBIT_EMAIL_KEY      = 对应服务的 API 密钥（只在服务端）
//   ORBIT_EMAIL_FROM     = 发件人，例如 "ORBIT <hello@your-domain.com>"（域名需要在发信服务里验证）
// 服务端从不保存收件人的邮箱原文：找回时用户自己再输入一次，服务端只比对它的摘要。
export const EMAIL_PROVIDERS = Object.freeze({
  resend: {
    url: 'https://api.resend.com/emails',
    headers: (key) => ({ Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }),
    body: (m) => ({ from: m.from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
  },
  postmark: {
    url: 'https://api.postmarkapp.com/email',
    headers: (key) => ({ 'X-Postmark-Server-Token': key, Accept: 'application/json', 'Content-Type': 'application/json' }),
    body: (m) => ({ From: m.from, To: m.to, Subject: m.subject, TextBody: m.text, HtmlBody: m.html, MessageStream: 'outbound' }),
  },
});

const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[A-Za-z]{2,24}$/;
export const emailOk = (v) => typeof v === 'string' && v.length <= 254 && EMAIL.test(v.trim());

export function emailConfigFromEnv(env = process.env) {
  const id = String(env.ORBIT_EMAIL_PROVIDER || '').trim().toLowerCase();
  const key = String(env.ORBIT_EMAIL_KEY || '').trim();
  const from = String(env.ORBIT_EMAIL_FROM || '').trim();
  if (!id || !key || !from || !Object.hasOwn(EMAIL_PROVIDERS, id)) return null;
  return { id, key, from };
}

/** sender.send({ to, subject, text, html }) → true；失败抛错。fetchImpl 可注入（测试用）。 */
export function createEmailSender(config, fetchImpl = (...args) => fetch(...args)) {
  if (!config) return null;
  const p = EMAIL_PROVIDERS[config.id];
  return {
    id: config.id,
    async send(message) {
      if (!emailOk(message.to)) throw new Error('Invalid recipient');
      const r = await fetchImpl(p.url, { method: 'POST', headers: p.headers(config.key), body: JSON.stringify(p.body({ ...message, from: config.from })), signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('Email provider ' + config.id + ' answered ' + r.status);
      return true;
    },
  };
}

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function layout(title, paragraphs, links) {
  const text = [title, '', ...paragraphs, '', ...links.map((l) => l.label + ': ' + l.url), '', 'ORBIT · One-time purchase. No subscription. Your link never expires.'].join('\n');
  const html = '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1d1d2b">'
    + '<p style="font-size:11px;letter-spacing:.16em;font-weight:800;color:#6a4cff;margin:0 0 8px">ORBIT</p>'
    + '<h1 style="font-size:22px;margin:0 0 14px">' + esc(title) + '</h1>'
    + paragraphs.map((p) => '<p style="font-size:15px;line-height:1.55;color:#3c3c52">' + esc(p) + '</p>').join('')
    + links.map((l) => '<p style="margin:18px 0"><a href="' + esc(l.url) + '" style="display:inline-block;padding:11px 18px;border-radius:999px;background:#6a4cff;color:#fff;text-decoration:none;font-weight:600">' + esc(l.label) + '</a></p>').join('')
    + '<p style="font-size:12px;color:#66667f;margin-top:24px">One-time purchase. No subscription. Your link never expires. Keep your manage link private: anyone with it can export or delete your page.</p></div>';
  return { text, html };
}

/** 付款成功、主页上线后的邮件：主页地址 + 私人管理链接。 */
export function pageReadyEmail({ pageUrl, manageUrl, refundDays }) {
  return {
    subject: 'Your ORBIT page is live',
    ...layout('Your page is live', [
      'Thanks! Your page has its own link now, and it never expires.',
      'Your private manage link lets you export or delete the page from any device. Keep it to yourself.',
      refundDays ? 'Not happy? Reply within ' + refundDays + ' days for a full refund.' : '',
    ].filter(Boolean), [{ label: 'Open your page', url: pageUrl }, { label: 'Manage your page', url: manageUrl }]),
  };
}

/** 找回管理链接的邮件（一封信里列出这个邮箱买过的全部主页）。 */
export function recoveryEmail(pages) {
  return {
    subject: 'Your ORBIT manage links',
    ...layout('Here are your manage links', [
      'Someone (hopefully you) asked for the manage links of pages bought with this email. If it was not you, you can ignore this email.',
    ], pages.flatMap((p) => [{ label: 'Manage ' + p.pageUrl.replace(/^https?:\/\//, ''), url: p.manageUrl }])),
  };
}
