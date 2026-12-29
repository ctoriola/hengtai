// DOM helpers, API client, toasts and dialogs

/** h('div.class#id', {attrs, on: {click}}, ...children) */
export function h(tag, attrs, ...children) {
  const [, name = 'div', rest = ''] = tag.match(/^([a-z0-9-]*)(.*)$/i);
  const el = document.createElement(name || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) || []) part[0] === '.' ? el.classList.add(part.slice(1)) : (el.id = part.slice(1));
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}
function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export const clear = (el) => { el.replaceChildren(); return el; };
/** Replace an element's children; accepts nested arrays and skips null/false. */
export const fill = (el, ...kids) => { el.replaceChildren(); append(el, kids); return el; };

// ---------- API ----------
export class ApiError extends Error {
  constructor(status, data) { super(data?.error || `Request failed (${status})`); this.status = status; this.data = data || {}; }
}
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(method, route, body, opts = {}) {
  const headers = { 'x-cms': '1', ...(opts.headers || {}) };
  let payload = body;
  if (body !== undefined && !(body instanceof Blob) && !(body instanceof ArrayBuffer)) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(`/api/cms/${route}`, { method, headers, body: payload, credentials: 'same-origin', signal: opts.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, { error: 'Could not reach the server. Check your connection and try again.' });
  }
  if (opts.raw) { if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({}))); return res; }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !opts.allow401) { onUnauthorized(data.error); throw new ApiError(401, data); }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/** Upload with progress (fetch has no upload progress). */
export function upload(blob, filename, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/cms/media');
    x.setRequestHeader('x-cms', '1');
    x.setRequestHeader('content-type', blob.type || 'application/octet-stream');
    x.setRequestHeader('x-filename', encodeURIComponent(filename));
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      let data = {};
      try { data = JSON.parse(x.responseText); } catch { /* ignore */ }
      x.status >= 200 && x.status < 300 ? resolve(data) : reject(new ApiError(x.status, data));
    };
    x.onerror = () => reject(new ApiError(0, { error: 'Upload failed. Check your connection.' }));
    x.send(blob);
  });
}

// ---------- toasts ----------
export function toast(message, tone = '', ms = 4500) {
  const box = document.getElementById('toasts');
  const t = h(`div.toast${tone ? `.toast--${tone}` : ''}`, h('span', message), h('button', { type: 'button', 'aria-label': 'Dismiss', on: { click: () => t.remove() } }, '×'));
  box.append(t);
  if (ms) setTimeout(() => t.remove(), ms);
  return t;
}
export const toastError = (e) => toast(e?.message || String(e), 'bad', 8000);

// ---------- modal ----------
export function modal({ title, body, actions = [], wide = false, onClose }) {
  const prev = document.activeElement;
  const close = (v) => { overlay.remove(); document.removeEventListener('keydown', key); prev?.focus?.(); onClose?.(v); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  const foot = actions.length ? h('div.modal__foot', actions.map((a) => h(`button.btn${a.class ? '.' + a.class : ''}`, { type: 'button', on: { click: () => a.onClick ? a.onClick(close) : close(a.value) } }, a.label))) : null;
  const dialog = h(`div.modal${wide ? '.modal--wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.modal__head', h('h2', title), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', on: { click: () => close() } }, '×')),
    h('div.modal__body', body), foot);
  const overlay = h('div.overlay', { on: { mousedown: (e) => { if (e.target === overlay) close(); } } }, dialog);
  document.body.append(overlay);
  document.addEventListener('keydown', key);
  setTimeout(() => (dialog.querySelector('input,textarea,select,.btn--primary') || dialog.querySelector('button'))?.focus(), 30);
  return { close, el: dialog };
}

export function confirmDialog(title, text, { ok = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    modal({ title, body: h('p', { style: { margin: 0 } }, text), onClose: (v) => resolve(v === true),
      actions: [{ label: 'Cancel', value: false }, { label: ok, value: true, class: danger ? 'btn--danger' : 'btn--primary' }] });
  });
}

export function promptDialog(title, label, { placeholder = '', ok = 'Save', help = '' } = {}) {
  return new Promise((resolve) => {
    const input = h('input.input', { type: 'text', placeholder, maxlength: 120 });
    let done = false;
    const m = modal({ title, body: [h('div.field', h('label', label), input, help && h('p.help', help))],
      onClose: (v) => resolve(done ? v : null),
      actions: [{ label: 'Cancel', value: null }, { label: ok, class: 'btn--primary', onClick: (close) => { done = true; close(input.value.trim()); } }] });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; m.close(input.value.trim()); } });
  });
}

// ---------- formatting ----------
export function ago(t) {
  if (!t) return '';
  const d = typeof t === 'number' ? t : Date.parse(t);
  const s = Math.round((Date.now() - d) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const fullDate = (t) => new Date(typeof t === 'number' ? t : Date.parse(t)).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const longDate = (s) => (s ? new Date(`${s}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
export const bytes = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
export const initials = (s) => String(s || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('');
export const debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.cancel = () => clearTimeout(t); return d; };
export const clone = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));
export const today = () => new Date().toISOString().slice(0, 10);

/** Post status from its fields */
export function postState(p) {
  if (p.draft) return { key: 'draft', label: 'Draft' };
  if (p.date > today()) return { key: 'scheduled', label: `Scheduled ${longDate(p.date)}` };
  return { key: 'live', label: 'Published' };
}
