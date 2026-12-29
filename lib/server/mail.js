// Email via Resend's HTTP API. Without RESEND_API_KEY (local development) messages are printed to the console.
import { HttpError } from './http.js';

export const outbox = []; // last messages in development, for tests

export async function sendMail({ to, subject, text, html, replyTo }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.CMS_MAIL_FROM || 'Hengtai Raytech <onboarding@resend.dev>';
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) return { skipped: true };
  if (!key) {
    if (process.env.VERCEL) throw new HttpError(500, 'Email is not configured. Add RESEND_API_KEY in Vercel (see the setup guide).');
    outbox.push({ to: recipients, subject: String(subject).replace(/\s+/g, ' ').trim(), text, replyTo });
    if (outbox.length > 50) outbox.shift();
    if (!process.env.CMS_QUIET) console.log(`\n[mail] to ${recipients.join(', ')}\n[mail] ${subject}\n${text}\n`);
    return { dev: true };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: recipients, subject: String(subject).replace(/\s+/g, ' ').trim().slice(0, 200), text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[mail] Resend error', res.status, body);
    throw new HttpError(502, 'The email could not be sent. Check the Resend settings and that the sending domain is verified.');
  }
  return res.json();
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Simple branded HTML wrapper; the plain text version is always sent too.
export function mailHtml(title, paragraphs, button) {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 16px;font:16px/1.5 Arial,sans-serif;color:#051230">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const btn = button ? `<p style="margin:24px 0"><a href="${esc(button.href)}" style="display:inline-block;background:#0368c8;color:#ffffff;text-decoration:none;font:600 16px Arial,sans-serif;padding:14px 22px">${esc(button.label)}</a></p>` : '';
  return `<!doctype html><html><body style="margin:0;background:#eef4fb;padding:24px"><table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #051230"><tr><td style="background:#051230;color:#ffffff;padding:18px 24px;font:600 14px Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase">Hengtai Raytech</td></tr><tr><td style="padding:28px 24px"><h1 style="margin:0 0 18px;font:600 24px/1.2 Arial,sans-serif;color:#051230">${esc(title)}</h1>${ps}${btn}</td></tr></table></body></html>`;
}
