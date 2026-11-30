/* JEKPE messaging: email + SMS through pluggable providers, configured with environment variables.
   Default provider is "console": nothing leaves the server, messages are only recorded in the outbox (safe for development).
   EMAIL  MAIL_PROVIDER = console | resend | webhook      (resend: RESEND_API_KEY, MAIL_FROM)   (webhook: MAIL_WEBHOOK_URL)
   SMS    SMS_PROVIDER  = console | arkesel | webhook     (arkesel: ARKESEL_API_KEY, SMS_SENDER) (webhook: SMS_WEBHOOK_URL)
   Optional: WEBHOOK_TOKEN (Bearer token for webhooks), PUBLIC_URL (links in messages), RESEND_URL / ARKESEL_URL (override API URLs).
   The "webhook" provider POSTs JSON to your own gateway, so any local email/SMS vendor can be connected without code changes. */
const E = process.env;
const phone = p => { let d = String(p || '').replace(/[^\d+]/g, ''); d = d.startsWith('+') ? d.slice(1) : d.startsWith('0') ? '233' + d.slice(1) : d; return /^\d{11,15}$/.test(d) ? d : ''; };
async function post(url, headers, body) {
  if (!url) throw Error('provider URL is not configured');
  let u; try { u = new URL(url); } catch { throw Error('invalid provider URL'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw Error('provider URL must use http(s)');
  const r = await fetch(u, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const t = await r.text(); if (!r.ok) throw Error(`HTTP ${r.status}`); return t;
}
const need = (...k) => { const m = k.filter(x => !E[x]); if (m.length) throw Error('missing ' + m.join(', ')); };
const hook = (url, ch) => m => post(url, E.WEBHOOK_TOKEN ? { Authorization: 'Bearer ' + E.WEBHOOK_TOKEN } : {}, { channel: ch, ...m });
const PROVIDERS = {
  email: { console: async () => 'recorded only (console provider)', resend: m => { need('RESEND_API_KEY', 'MAIL_FROM'); return post(E.RESEND_URL || 'https://api.resend.com/emails', { Authorization: 'Bearer ' + E.RESEND_API_KEY }, { from: E.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text }); }, webhook: m => hook(E.MAIL_WEBHOOK_URL, 'email')(m) },
  sms: { console: async () => 'recorded only (console provider)', arkesel: m => { need('ARKESEL_API_KEY'); return post(E.ARKESEL_URL || 'https://sms.arkesel.com/api/v2/sms/send', { 'api-key': E.ARKESEL_API_KEY }, { sender: E.SMS_SENDER || 'JEKPE', message: m.text, recipients: [m.to] }); }, webhook: m => hook(E.SMS_WEBHOOK_URL, 'sms')(m) } };
const config = () => ({ email: E.MAIL_PROVIDER || 'console', sms: E.SMS_PROVIDER || 'console' });
const live = ch => (config()[ch] || 'console') !== 'console';
async function send(ch, m) { const name = config()[ch], fn = PROVIDERS[ch][name]; if (!fn) throw Error('unknown provider "' + name + '"'); await fn(m); return name; }
const url = () => (E.PUBLIC_URL || 'http://localhost:' + (E.PORT || 3000)).replace(/\/$/, '');
const T = {
  credEmail: (u, pw) => ({ subject: `Your JEKPE account at ${u.school}`, text: `Hello ${u.name},\n\n${u.school} has created a JEKPE account for you.\n\nSign in: ${url()}\nEmail: ${u.email}\nTemporary password: ${pw}\n\nYou will be asked to choose your own password the first time you sign in. Please do not share this message.\n\n— JEKPE` }),
  credSms: (u, pw) => ({ text: `JEKPE: ${u.name.split(' ')[0]}, sign in at ${url()} with ${u.email} / temp password ${pw}. You will set a new password.`.slice(0, 300) }),
  streakEmail: (u, n, need) => ({ subject: `🔥 Keep your ${n}-day JEKPE streak alive`, text: `Hi ${u.name},\n\nYour ${n}-day learning streak ends tonight. ${need} more learning ${need > 1 ? 'activities' : 'activity'} (a quiz, a chat message or a finished task) keeps it going.\n\nOpen JEKPE: ${url()}\n\n— JEKPE` }),
  streakSms: (u, n, need) => ({ text: `JEKPE: ${u.name.split(' ')[0]}, your ${n}-day streak ends tonight! ${need} more ${need > 1 ? 'activities' : 'activity'} keeps it alive. ${url()}` }),
  certEmail: (u, c) => ({ subject: `🎓 You received a certificate: ${c.title}`, text: `Congratulations ${u.name}!\n\n${c.issuer_name} (${c.institution || 'JEKPE'}) has awarded you a certificate: ${c.title}.\n\nView and print it: ${url()}/#/certificate/${c.id}\nVerification code: ${c.code}\n\n— JEKPE` })
};
module.exports = { phone, send, config, live, T, url };
