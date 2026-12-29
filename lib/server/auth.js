// Email sign-in: a one-time link (15 minutes) sets a signed session cookie (12 hours).
// Users and roles live in the data store, never in the (public) repository.
import { sign, verify, randomId } from './crypto.js';
import { store, getJson, setJson, rateLimit, audit } from './store.js';
import { sendMail, mailHtml } from './mail.js';
import { HttpError, parseCookies, clientIp, originOf } from './http.js';

export const COOKIE = 'hrt_cms';
const LINK_TTL = 15 * 60; // seconds
const SESSION_TTL = 12 * 60 * 60; // seconds
export const ROLES = ['admin', 'editor'];
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i;

export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => EMAIL_RE.test(e) && e.length <= 200;

export function ownerEmails() {
  return (process.env.CMS_OWNER_EMAILS || '').split(/[,\s]+/).map(normEmail).filter(Boolean);
}

// ---------- users ----------
export async function getUser(email) {
  email = normEmail(email);
  const u = await getJson(`user:${email}`);
  if (ownerEmails().includes(email)) return { email, name: u?.name || email.split('@')[0], role: 'admin', owner: true, sv: u?.sv || 0, createdAt: u?.createdAt || 0, lastLogin: u?.lastLogin || 0 };
  return u;
}

export async function listUsers() {
  const emails = (await store().cmd('ZREVRANGE', 'users', 0, -1)) || [];
  const all = new Set([...ownerEmails(), ...emails]);
  const users = [];
  for (const e of all) { const u = await getUser(e); if (u) users.push(u); }
  return users.sort((a, b) => (b.owner - a.owner) || a.email.localeCompare(b.email));
}

export async function saveUser(u) {
  await setJson(`user:${u.email}`, { email: u.email, name: u.name, role: u.role, sv: u.sv || 0, createdAt: u.createdAt || Date.now(), lastLogin: u.lastLogin || 0, invitedBy: u.invitedBy || '' });
  await store().cmd('ZADD', 'users', u.createdAt || Date.now(), u.email);
}

export async function removeUser(email) {
  await store().pipeline([['DEL', `user:${email}`], ['ZREM', 'users', email]]);
}

// ---------- links ----------
async function sendLink(request, user, { invitedBy } = {}) {
  const nonce = randomId(12);
  const token = sign({ e: user.email, n: nonce, x: Date.now() + LINK_TTL * 1000, p: 'login' });
  const link = `${originOf(request)}/admin/#/verify?t=${encodeURIComponent(token)}`;
  const subject = invitedBy ? 'You have been invited to edit the Hengtai Raytech website' : 'Your sign-in link for the Hengtai Raytech website';
  const intro = invitedBy ? `${invitedBy} has invited you to edit the Hengtai Raytech website as ${user.role === 'admin' ? 'an administrator' : 'an editor'}.` : 'Use the button below to sign in to the website editor.';
  const lines = [intro, 'The link works once and expires in 15 minutes. If it has expired, request a new one from the sign-in page.', 'If you did not ask for this, you can ignore this email.'];
  await sendMail({
    to: user.email,
    subject,
    text: `${lines[0]}\n\nSign in: ${link}\n\n${lines[1]}\n${lines[2]}\n`,
    html: mailHtml(invitedBy ? 'You are invited' : 'Sign in', lines, { label: 'Sign in to the editor', href: link }),
  });
}

export async function requestLink(request, emailRaw) {
  const email = normEmail(emailRaw);
  if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  const ip = clientIp(request);
  if (!(await rateLimit(`login-ip:${ip}`, 10, 900)) || !(await rateLimit(`login-email:${email}`, 4, 900))) {
    throw new HttpError(429, 'Too many sign-in requests. Wait 15 minutes and try again.');
  }
  const user = await getUser(email);
  // Same answer whether or not the address has access, so addresses cannot be probed.
  if (user) await sendLink(request, user);
  else await audit(email, 'sign-in refused', 'no account');
  return { ok: true };
}

export async function inviteLink(request, user, invitedBy) {
  await sendLink(request, user, { invitedBy });
}

export async function verifyLink(token) {
  const data = verify(token);
  if (!data || data.p !== 'login') throw new HttpError(400, 'This sign-in link is invalid or has expired. Request a new one.');
  // single use
  const fresh = await store().cmd('SET', `used:${data.n}`, '1', 'EX', LINK_TTL + 60, 'NX');
  if (!fresh) throw new HttpError(400, 'This sign-in link has already been used. Request a new one.');
  const user = await getUser(data.e);
  if (!user) throw new HttpError(403, 'This account no longer has access.');
  user.lastLogin = Date.now();
  if (!user.createdAt) user.createdAt = Date.now();
  await saveUser(user);
  await audit(user.email, 'signed in');
  const session = sign({ e: user.email, v: user.sv || 0, x: Date.now() + SESSION_TTL * 1000, p: 'session' });
  return { user: publicUser(user), session };
}

export function sessionCookie(request, value, maxAge = SESSION_TTL) {
  const secure = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export const publicUser = (u) => ({ email: u.email, name: u.name, role: u.role, owner: Boolean(u.owner), lastLogin: u.lastLogin || 0, createdAt: u.createdAt || 0 });

/** Resolves the signed-in user, or throws 401. For changes, also checks the request came from the editor. */
export async function requireUser(request, role) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    if (request.headers.get('x-cms') !== '1') throw new HttpError(403, 'Request blocked.');
    const origin = request.headers.get('origin');
    if (origin && origin !== originOf(request) && origin !== new URL(request.url).origin) throw new HttpError(403, 'Request blocked (cross-site).');
  }
  const data = verify(parseCookies(request)[COOKIE]);
  if (!data || data.p !== 'session') throw new HttpError(401, 'Please sign in.');
  const user = await getUser(data.e);
  if (!user || (user.sv || 0) !== data.v) throw new HttpError(401, 'Your session has ended. Please sign in again.');
  if (role === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Only administrators can do this.');
  return user;
}
