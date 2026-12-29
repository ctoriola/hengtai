// Editor shell: session, router, sidebar, publish status
import { h, clear, fill, api, toast, setUnauthorizedHandler, initials, confirmDialog } from './ui.js';
import * as V from './views.js';
import { mediaPage } from './media.js';

const root = document.getElementById('app');

const app = {
  user: null,
  backend: null,
  status: null,
  _content: null,
  _statusListeners: new Set(),
  current: null,
  async content(force = false) {
    if (!this._content || force) this._content = api('GET', 'content').catch((e) => { this._content = null; throw e; });
    return this._content;
  },
  async reload() { this._content = null; if (this.current?.editor) this.current.editor.markClean(); await route(true); },
  setTitle(title, crumb) {
    document.title = `${title} | Website editor`;
    if (!shell) return;
    fill(shell.title, crumb ? [h('a.bar__crumb', { href: crumb.href }, `${crumb.label} /`), ' '] : null, title);
  },
  setBadge(n) {
    if (!shell) return;
    shell.badge.textContent = n ? String(n) : '';
    shell.badge.hidden = !n;
  },
  onStatus(fn) { this._statusListeners.add(fn); },
  async refreshStatus(soon = false) {
    clearTimeout(statusTimer);
    if (soon) { this.status = { ...(this.status || {}), deploy: { state: 'queued' } }; drawStatus(); }
    try {
      this.status = await api('GET', 'status');
    } catch { /* keep last */ }
    drawStatus();
    const busy = ['pending', 'in_progress', 'queued'].includes(this.status?.deploy?.state);
    statusTimer = setTimeout(() => this.refreshStatus(), busy || soon ? 8000 : 60000);
  },
};
let statusTimer;
let shell = null;

function drawStatus() {
  if (!shell) return;
  const s = app.status;
  const st = s?.deploy?.state || 'unknown';
  const map = { success: ['ok', 'Live'], pending: ['busy', 'Updating'], in_progress: ['busy', 'Updating'], queued: ['busy', 'Update queued'], failure: ['bad', 'Update failed'], error: ['bad', 'Update failed'], local: ['muted', 'Local mode'], unknown: ['muted', 'Status unknown'] };
  const [tone, label] = map[st] || map.unknown;
  const pill = h(`a.pill.pill--${tone}`, { href: '#/', title: V.deployInfo(s)[2] }, h('span', label));
  shell.status.replaceWith(pill);
  shell.status = pill;
  app._statusListeners.forEach((fn) => { try { fn(s); } catch { /* view gone */ } });
}

function buildShell() {
  const u = app.user;
  const badge = h('span.badge', { hidden: true });
  const link = (href, num, label, extra) => h('a', { href, dataset: { match: href } }, h('i', num), label, extra);
  const nav = h('nav', { 'aria-label': 'Editor' },
    link('#/', '00', 'Dashboard'),
    h('div.side__label', 'Content'),
    link('#/pages', '01', 'Pages'),
    link('#/news', '02', 'News'),
    link('#/media', '03', 'Media'),
    h('div.side__label', 'Enquiries'),
    link('#/inbox', '04', 'Inbox', badge),
    u.role === 'admin' ? [h('div.side__label', 'Administration'), link('#/settings', '05', 'Site settings'), link('#/users', '06', 'Team')] : null);
  const signOut = async () => { await api('POST', 'auth/logout', {}).catch(() => {}); location.href = '/admin/'; };
  const side = h('aside.side',
    h('a.side__brand', { href: '#/' }, h('img', { src: '/assets/img/logo/hrtlogo-white.png', alt: '' }), h('span', h('b', 'Hengtai Raytech'), h('small', 'Website editor'))),
    nav,
    h('div.side__foot',
      h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'View website ↗'),
      h('div.side__user', h('span.avatar', initials(u.name)), h('span', h('b', u.name), h('small', u.email))),
      h('div', { style: { display: 'flex', gap: '12px' } },
        h('a', { href: '#', on: { click: (e) => { e.preventDefault(); signOut(); } } }, 'Sign out'),
        h('a', { href: '#', title: 'End sessions on every device', on: { click: async (e) => {
          e.preventDefault();
          if (await confirmDialog('Sign out everywhere?', 'You will be signed out on every device, including this one.', { ok: 'Sign out everywhere' })) { await api('POST', 'auth/logout-everywhere', {}).catch(() => {}); location.href = '/admin/'; }
        } } }, 'All devices'))));
  const title = h('div.bar__title');
  const status = h('span');
  const menu = h('button.icon-btn.menu-btn', { type: 'button', 'aria-label': 'Menu', on: { click: () => el.classList.toggle('nav-open') } }, '≡');
  const bar = h('header.bar', menu, title, h('span.bar__spacer'), status);
  const main = h('main.main', { id: 'main' });
  const el = h('div.shell', side, bar, main);
  side.addEventListener('click', (e) => { if (e.target.closest('a')) el.classList.remove('nav-open'); });
  shell = { el, main, title, status, badge, nav };
  fill(root, el);
  drawStatus();
}

function markNav(hash) {
  shell.nav.querySelectorAll('a').forEach((a) => {
    const m = a.dataset.match;
    a.classList.toggle('is-active', m === '#/' ? hash === '#/' || hash === '' : hash.startsWith(m));
  });
}

let lastHash = location.hash;
let skipGuard = false;
async function route(force = false) {
  const hash = location.hash || '#/';
  if (hash.startsWith('#/verify')) {
    const t = new URLSearchParams(hash.split('?')[1] || '').get('t') || '';
    fill(root, V.verifyView(t, (user) => { app.user = user; boot(); }));
    return;
  }
  if (!app.user) return;
  // leaving an editor with unsaved work
  if (!force && !skipGuard && app.current?.editor?.isDirty() && hash !== lastHash) {
    if (!(await confirmDialog('Leave without publishing?', 'Your changes are kept on this device as a draft, and you can restore them when you come back.', { ok: 'Leave' }))) {
      skipGuard = true; location.hash = lastHash; setTimeout(() => { skipGuard = false; }, 0);
      return;
    }
  }
  if (skipGuard) return;
  lastHash = hash;
  app.current?.editor?.destroy();
  app._statusListeners.clear();
  if (!shell) buildShell();
  markNav(hash);
  const [path] = hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  fill(shell.main, h('div.loading', 'Loading'));
  let view;
  try {
    switch (parts[0]) {
      case undefined: view = V.dashboardView(app); break;
      case 'pages': view = parts[1] ? await V.pageEditorView(app, parts[1]) : V.pagesView(app); break;
      case 'settings': view = await V.settingsView(app); break;
      case 'news': view = parts[1] ? await V.newsEditorView(app, parts[1]) : V.newsListView(app); break;
      case 'media': view = mediaPage(app.setTitle.bind(app)); break;
      case 'inbox': view = V.inboxView(app, parts[1]); break;
      case 'users': view = V.usersView(app); break;
      default: view = V.notFound(app);
    }
  } catch (e) {
    view = { el: h('div.page', h('div.empty', h('h3', 'Could not load this screen'), h('p', e.message), h('button.btn', { type: 'button', on: { click: () => route(true) } }, 'Try again'))) };
  }
  app.current = view;
  shell.main.scrollTop = 0;
  shell.main.style.overflow = view.full ? 'hidden' : '';
  fill(shell.main, view.el);
}

async function boot() {
  try {
    const me = await api('GET', 'me', undefined, { allow401: true });
    app.user = me.user;
    app.backend = me.backend;
  } catch (e) {
    if (e.status !== 401) {
      fill(root, h('div.login', h('div.login__card', h('div.login__body', h('h1', 'Editor unavailable'), h('p', e.message), h('button.btn', { type: 'button', on: { click: () => location.reload() } }, 'Try again')))));
      return;
    }
    fill(root, V.loginView());
    return;
  }
  shell = null;
  if (!location.hash || location.hash.startsWith('#/verify')) history.replaceState(null, '', '#/');
  await route(true);
  app.refreshStatus();
  api('GET', 'enquiries').then((r) => app.setBadge(r.items.filter((x) => x.status === 'new').length)).catch(() => {});
}

setUnauthorizedHandler(() => {
  if (!app.user) return;
  app.user = null;
  toast('Your session has ended. Sign in again; unsaved edits are kept as a draft on this device.', 'bad', 0);
  app.current?.editor?.destroy();
  shell = null;
  fill(root, V.loginView());
});

// New uploads are not public until the site redeploys; show them from the editor API meanwhile.
document.addEventListener('error', function (e) {
  var el = e.target;
  if (!el || el.tagName !== 'IMG' || el.dataset.cmsRaw) return;
  var src = el.getAttribute('src') || '';
  if (src.indexOf('/assets/uploads/') !== 0) return;
  el.dataset.cmsRaw = '1';
  el.src = '/api/cms/media/raw?src=' + encodeURIComponent(src);
}, true);

window.addEventListener('hashchange', () => route());
window.addEventListener('beforeunload', (e) => { if (app.current?.editor?.isDirty()) { e.preventDefault(); e.returnValue = ''; } });

if (location.hash.startsWith('#/verify')) route(); else boot();
