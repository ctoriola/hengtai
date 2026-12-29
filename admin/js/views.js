// Screens of the editor
import { h, clear, fill, api, toast, toastError, modal, confirmDialog, ago, fullDate, longDate, initials, postState, today, clone } from './ui.js';
import { createEditor } from './editor.js';
import { siteSchema, pageSchemas, pageList, newsSchema, emptyValue, slugify, SLUG_RE } from '../schema.js';

// ---------------- sign-in ----------------
function loginFrame(...body) {
  return h('div.login', h('div.login__card',
    h('div.login__head', h('img', { src: '/assets/img/logo/hrtlogo-white.png', alt: 'Hengtai Raytech' }), h('span', 'Website editor')),
    h('div.login__body', ...body),
    h('div.login__foot', 'Access is by invitation. Ask an administrator if you need an account.')));
}

export function loginView() {
  const email = h('input.input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'you@hengtairaytech.com' });
  const btn = h('button.btn.btn--primary', { type: 'submit' }, 'Email me a sign-in link');
  const msg = h('p', { hidden: true });
  const form = h('form', { style: { display: 'grid', gap: '12px' }, on: { submit: async (e) => {
    e.preventDefault();
    btn.classList.add('is-busy');
    try {
      await api('POST', 'auth/request', { email: email.value }, { allow401: true });
      fill(card, 
        h('h1', 'Check your email'),
        h('p', `If ${email.value} has access, a sign-in link is on its way. It works once and expires in 15 minutes.`),
        h('p.help', 'No email after a few minutes? Check spam or junk, then try again.'),
        h('button.btn', { type: 'button', on: { click: () => location.reload() } }, 'Use a different email'));
    } catch (err) {
      msg.hidden = false; msg.className = 'err'; msg.textContent = err.message;
    } finally { btn.classList.remove('is-busy'); }
  } } }, h('div.field', h('label', { for: 'login-email' }, 'Work email'), Object.assign(email, { id: 'login-email' })), btn, msg);
  const card = h('div', { style: { display: 'grid', gap: '18px' } }, h('h1', 'Sign in'), h('p', 'Enter your email and we will send you a secure link. No password needed.'), form);
  setTimeout(() => email.focus(), 50);
  return loginFrame(card);
}

export function verifyView(token, onSignedIn) {
  const btn = h('button.btn.btn--primary', { type: 'button' }, 'Continue to the editor');
  const msg = h('p.err', { hidden: true });
  btn.addEventListener('click', async () => {
    btn.classList.add('is-busy');
    try {
      const { user } = await api('POST', 'auth/verify', { token }, { allow401: true });
      history.replaceState(null, '', '/admin/#/');
      onSignedIn(user);
    } catch (e) {
      msg.hidden = false; msg.textContent = e.message;
      btn.replaceWith(h('a.btn', { href: '/admin/#/' }, 'Request a new link'));
    }
  });
  // A button press (not an automatic request) so email link scanners cannot use up the one-time link.
  return loginFrame(h('h1', 'Welcome back'), h('p', 'Your link is ready. Press continue to sign in on this device.'), btn, msg);
}

// ---------------- dashboard ----------------
const DEPLOY = {
  success: ['is-ok', 'Live', 'The website is up to date.'],
  pending: ['is-busy', 'Updating', 'The website is rebuilding with the latest changes.'],
  in_progress: ['is-busy', 'Updating', 'The website is rebuilding with the latest changes.'],
  queued: ['is-busy', 'Queued', 'The update is waiting to start.'],
  failure: ['is-bad', 'Update failed', 'The latest update did not go live. The previous version is still online.'],
  error: ['is-bad', 'Update failed', 'The latest update did not go live. The previous version is still online.'],
  local: ['', 'Local', 'Running on this computer. Changes are saved to the local files.'],
  unknown: ['', 'Status unknown', 'Connect the Vercel GitHub app to see update status here.'],
};
export const deployInfo = (s) => DEPLOY[s?.deploy?.state] || DEPLOY.unknown;

export function dashboardView(app) {
  app.setTitle('Dashboard');
  const pub = h('div.publish', h('div.loading', ''));
  const stats = h('div.grid.grid--3');
  const feed = h('ul.feed', h('li', 'Loading…'));
  const drawPublish = (s) => {
    const [cls, label, text] = deployInfo(s);
    fill(pub, 
      h(`span.publish__dot${cls ? '.' + cls : ''}`),
      h('div', h('p.eyebrow', { style: { color: 'var(--accent)', opacity: 1 } }, 'Website status'), h('h2', label), h('p', text, s?.message ? ` Latest change: "${s.message}" by ${s.author}, ${ago(s.date)}.` : '')),
      h('a.btn', { href: s?.deploy?.url || '/', target: '_blank', rel: 'noopener' }, 'View site'));
  };
  app.onStatus(drawPublish);
  drawPublish(app.status);
  (async () => {
    try {
      const [content, enq] = await Promise.all([app.content(), api('GET', 'enquiries')]);
      const posts = content.news.map((n) => n.data);
      const newCount = enq.items.filter((e) => e.status === 'new').length;
      fill(stats, 
        h('a.stat', { href: '#/inbox' }, h('b', String(newCount)), h('span', newCount === 1 ? 'new enquiry' : 'new enquiries')),
        h('a.stat', { href: '#/news' }, h('b', String(posts.filter((p) => postState(p).key === 'live').length)), h('span', 'published articles')),
        h('a.stat', { href: '#/news' }, h('b', String(posts.filter((p) => p.draft).length)), h('span', 'drafts in progress')));
    } catch (e) { fill(stats, h('p', e.message)); }
    try {
      const { items } = await api('GET', 'activity');
      fill(feed, items.length ? items.map((a) => h('li', h('span', h('b', a.actor), ' ', a.action, a.detail ? `: ${a.detail}` : ''), h('small', { title: fullDate(a.t) }, ago(a.t)))) : h('li', 'No activity yet.'));
    } catch (e) { fill(feed, h('li', e.message)); }
  })();
  const local = app.backend?.repo === 'local' ? h('div.note', 'Development mode: content is saved to this computer, emails print in the terminal and data is kept in memory. On Vercel the editor saves to GitHub.') : null;
  return { el: h('div.page',
    h('div.head', h('div', h('p.eyebrow', `Hello, ${app.user.name}`), h('h1', 'Website editor'), h('p', 'Edit pages, publish news, answer enquiries and manage images. Every change you publish is saved as a version you can restore.'))),
    h('div.grid', local, pub, stats,
      h('div.grid.grid--2',
        h('div.panel', h('div.panel__head', h('h2', 'Recent activity'), h('span.help', 'Sign-ins, team and inbox changes')), feed),
        h('div.panel', h('div.panel__head', h('h2', 'Quick actions')), h('div.panel__body.quick',
          h('a', { href: '#/news/new' }, 'Write a news article', h('span', '→')),
          h('a', { href: '#/pages/home' }, 'Edit the home page', h('span', '→')),
          h('a', { href: '#/media' }, 'Upload images', h('span', '→')),
          h('a', { href: '#/inbox' }, 'Read enquiries', h('span', '→')),
          app.user.role === 'admin' ? h('a', { href: '#/users' }, 'Invite a colleague', h('span', '→')) : null))))) };
}

// ---------------- pages ----------------
export function pagesView(app) {
  app.setTitle('Pages');
  const grid = h('div.cards-list', h('div.loading', 'Loading'));
  app.content().then((c) => {
    fill(grid, pageList.map((p) => {
      const d = c.pages[p.key]?.data;
      return h('a.page-card', { href: `#/pages/${p.key}` },
        h('div.page-card__top', h('b', p.label), h('span', p.path)),
        h('div.page-card__body', h('span', d?.seo?.title || ''), h('span', `${Object.keys(pageSchemas[p.key].fields).length} sections`)));
    }), app.user.role === 'admin' ? h('a.page-card', { href: '#/settings' },
      h('div.page-card__top', { style: { background: 'var(--ink)' } }, h('b', 'Site settings'), h('span', 'All pages')),
      h('div.page-card__body', h('span', 'Contact details, footer, brochure, enquiry form and news options'))) : null);
  }).catch((e) => fill(grid, h('p', e.message)));
  return { el: h('div.page', h('div.head', h('div', h('p.eyebrow', 'Content'), h('h1', 'Pages'), h('p', 'Choose a page to edit. The preview updates as you type, and nothing goes live until you publish.'))), grid) };
}

export async function pageEditorView(app, key) {
  const meta = pageList.find((p) => p.key === key);
  if (!meta) return notFound(app);
  app.setTitle(meta.label, { href: '#/pages', label: 'Pages' });
  const c = await app.content();
  const page = c.pages[key];
  const ed = createEditor({
    schema: pageSchemas[key],
    data: page.data,
    sha: page.sha,
    draftKey: `page:${key}`,
    historyPath: `content/pages/${key}.json`,
    preview: (data) => ({ kind: 'page', key, data }),
    save: async (data, sha, note) => api('PUT', `pages/${key}`, { data, sha, note }),
    onSaved: (r) => { page.sha = r.sha; page.data = r.data; },
    reload: () => app.reload(),
    status: () => app.refreshStatus(true),
    actions: [h('a.btn.btn--ghost', { href: meta.path, target: '_blank', rel: 'noopener' }, 'Live page')],
  });
  return { el: ed.el, full: true, editor: ed };
}

export async function settingsView(app) {
  if (app.user.role !== 'admin') return forbidden(app);
  app.setTitle('Site settings', { href: '#/pages', label: 'Pages' });
  const c = await app.content();
  const ed = createEditor({
    schema: siteSchema,
    data: c.site.data,
    sha: c.site.sha,
    draftKey: 'site',
    historyPath: 'content/site.json',
    preview: (data) => ({ kind: 'site', key: 'contact', data }),
    save: async (data, sha, note) => api('PUT', 'site', { data, sha, note }),
    onSaved: (r) => { c.site.sha = r.sha; c.site.data = r.data; },
    reload: () => app.reload(),
    status: () => app.refreshStatus(true),
  });
  return { el: ed.el, full: true, editor: ed };
}

// ---------------- news ----------------
export function newsListView(app) {
  app.setTitle('News');
  const s = { filter: 'all' };
  const body = h('div', h('div.loading', 'Loading'));
  let posts = [];
  const draw = () => {
    const list = posts.filter((p) => s.filter === 'all' || postState(p.data).key === s.filter);
    clear(body);
    if (!posts.length) {
      body.append(h('div.empty', h('h3', 'No articles yet'), h('p', 'News and press releases appear on the site under News, with their own pages, an RSS feed and search-friendly markup. The News menu link shows once the first article is published.'), h('a.btn.btn--primary', { href: '#/news/new' }, 'Write the first article')));
      return;
    }
    body.append(h('table.table',
      h('thead', h('tr', h('th', 'Headline'), h('th.hide-sm', 'Category'), h('th', 'Date'), h('th', 'Status'))),
      h('tbody', list.map((p) => {
        const st = postState(p.data);
        return h('tr.is-link', { on: { click: () => { location.hash = `#/news/${p.slug}`; } } },
          h('td', h('div.title', p.data.title), h('div.muted', `/news/${p.slug}.html`)),
          h('td.hide-sm', p.data.tag || ''),
          h('td.num', longDate(p.data.date)),
          h('td', h(`span.tag.tag--${st.key}`, st.label)));
      }))));
  };
  const tabs = h('div.tabs', [['all', 'All'], ['live', 'Published'], ['scheduled', 'Scheduled'], ['draft', 'Drafts']].map(([k, l]) =>
    h(`button${k === 'all' ? '.is-active' : ''}`, { type: 'button', on: { click: (e) => { s.filter = k; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b === e.currentTarget)); draw(); } } }, l)));
  app.content().then((c) => { posts = c.news; draw(); }).catch((e) => fill(body, h('p', e.message)));
  return { el: h('div.page',
    h('div.head', h('div', h('p.eyebrow', 'Content'), h('h1', 'News and press'), h('p', 'Drafts are only visible here. Published articles go live on the site; articles dated in the future go live on the first update after that date.')), h('a.btn.btn--primary', { href: '#/news/new' }, '+ New article')),
    h('div.toolbar', tabs), body) };
}

export async function newsEditorView(app, slug) {
  const c = await app.content();
  const isNew = slug === 'new';
  const existing = isNew ? null : c.news.find((n) => n.slug === slug);
  if (!isNew && !existing) return notFound(app);
  const data = existing ? clone(existing.data) : { ...emptyValue(newsSchema), date: today(), draft: true, author: app.user.name };
  const meta = { slug: existing?.slug || '', touched: Boolean(existing), sha: existing?.sha || null, original: existing?.slug || null };
  app.setTitle(isNew ? 'New article' : data.title, { href: '#/news', label: 'News' });

  const slugInput = h('input', { type: 'text', value: meta.slug, placeholder: 'generated-from-the-headline', spellcheck: 'false' });
  const slugHelp = h('p.help');
  const showSlug = () => { slugHelp.textContent = `Web address: /news/${meta.slug || '…'}.html${meta.original && meta.slug !== meta.original ? ' (renamed: the old address will stop working)' : ''}`; };
  slugInput.addEventListener('input', () => { meta.touched = true; meta.slug = slugify(slugInput.value); showSlug(); });
  slugInput.addEventListener('blur', () => { slugInput.value = meta.slug; });
  showSlug();

  const del = existing ? h('button.btn.btn--danger', { type: 'button', on: { click: async () => {
    if (!(await confirmDialog('Delete this article?', `"${existing.data.title}" will be removed from the website. It stays in the version history.`, { ok: 'Delete', danger: true }))) return;
    try {
      await api('DELETE', `news/${existing.slug}?sha=${meta.sha}`);
      c.news = c.news.filter((n) => n.slug !== existing.slug);
      toast('Article deleted.', 'ok');
      app.refreshStatus(true);
      ed.markClean(); // allow leaving
      location.hash = '#/news';
    } catch (e) { toastError(e); }
  } } }, 'Delete') : null;

  const ed = createEditor({
    schema: newsSchema,
    data,
    sha: meta.sha,
    draftKey: `news:${existing?.slug || 'new'}`,
    historyPath: existing ? `content/news/${existing.slug}.json` : null,
    preview: (d) => ({ kind: 'news', slug: meta.slug || 'preview', data: d }),
    saveLabel: 'Save and publish',
    actions: [del],
    top: (state, ctx) => {
      // auto-generate the address from the headline until the editor sets one
      const watch = () => { if (!meta.touched) { meta.slug = slugify(state.data.title); slugInput.value = meta.slug; showSlug(); } };
      const orig = ctx.onChange;
      ctx.onChange = (p) => { if (p === 'title') watch(); orig(p); };
      return h('div.f-group', h('div.f-legend', 'Web address'), h('div.f-body', h('div.field', { dataset: { path: 'slug' } }, slugInput, slugHelp)));
    },
    extraValidate: () => {
      if (!meta.slug || !SLUG_RE.test(meta.slug)) return ['slug: add a web address using lowercase letters, numbers and hyphens'];
      if (meta.slug !== meta.original && c.news.some((n) => n.slug === meta.slug)) return ['slug: another article already uses this address'];
      return [];
    },
    save: async (d, sha, note) => {
      const body = { data: d, sha: meta.original === meta.slug ? sha : null, note };
      if (meta.original && meta.original !== meta.slug) { body.renameFrom = meta.original; body.renameSha = sha; }
      return api('PUT', `news/${meta.slug}`, body);
    },
    onSaved: (r) => {
      const entry = { slug: r.slug, data: r.data, sha: r.sha };
      c.news = c.news.filter((n) => n.slug !== meta.original && n.slug !== r.slug).concat(entry).sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
      const st = postState(r.data);
      if (st.key === 'draft') toast('Saved as a draft. It is not visible on the website.');
      if (st.key === 'scheduled') toast(`Scheduled. It goes live on ${longDate(r.data.date)}.`);
      if (meta.original !== r.slug) {
        localStorage.removeItem(`hrt-draft:news:${meta.original || 'new'}`);
        meta.original = r.slug; meta.sha = r.sha;
        history.replaceState(null, '', `#/news/${r.slug}`);
        app.setTitle(r.data.title, { href: '#/news', label: 'News' });
      }
      meta.sha = r.sha;
    },
    reload: () => app.reload(),
    status: () => app.refreshStatus(true),
  });
  return { el: ed.el, full: true, editor: ed };
}

// ---------------- inbox ----------------
const STATUS_LABEL = { new: 'New', read: 'Read', replied: 'Replied', archived: 'Archived' };

export function inboxView(app, id) {
  app.setTitle('Inbox');
  const s = { filter: 'open', q: '', items: [], active: id || null };
  const list = h('div.inbox__list', h('div.loading', 'Loading'));
  const read = h('div.inbox__read', h('div.empty', { style: { border: 0 } }, h('h3', 'Select an enquiry'), h('p', 'Messages from the contact form arrive here and by email.')));
  const counts = h('span');

  const visible = () => s.items.filter((e) => (s.filter === 'all' || (s.filter === 'open' ? e.status !== 'archived' : e.status === s.filter)) &&
    (!s.q || `${e.name} ${e.organisation} ${e.email} ${e.message}`.toLowerCase().includes(s.q)));

  function drawList() {
    const rows = visible();
    counts.textContent = `${s.items.filter((e) => e.status === 'new').length} new · ${s.items.length} total`;
    app.setBadge(s.items.filter((e) => e.status === 'new').length);
    fill(list, rows.length ? rows.map((e) => h(`button.msg${e.status === 'new' ? '.is-new' : ''}${e.id === s.active ? '.is-active' : ''}`, { type: 'button', on: { click: () => open(e.id) } },
      h('div.msg__top', h('b', e.organisation || e.name), h('small', ago(e.createdAt))),
      h('div.msg__sub', `${e.name} · ${e.interest}`),
      e.status !== 'new' ? h('div', h(`span.tag.tag--${e.status}`, STATUS_LABEL[e.status])) : null))
      : h('p', { style: { padding: '18px' } }, s.items.length ? 'No enquiries match.' : 'No enquiries yet. They appear here when someone uses the contact form.'));
  }

  async function setStatus(e, status) {
    try {
      Object.assign(e, await api('PATCH', `enquiries/${e.id}`, { status }));
      drawList(); drawRead();
    } catch (err) { toastError(err); }
  }

  function drawRead() {
    const e = s.items.find((x) => x.id === s.active);
    if (!e) return;
    const notes = h('textarea.input', { rows: 3, placeholder: 'Private notes for the team (not sent to the sender)' });
    notes.value = e.notes || '';
    const saveNotes = h('button.btn.btn--sm', { type: 'button', on: { click: async () => { try { Object.assign(e, await api('PATCH', `enquiries/${e.id}`, { notes: notes.value })); toast('Notes saved.'); } catch (err) { toastError(err); } } } }, 'Save notes');
    const subject = encodeURIComponent(`Re: your enquiry to Hengtai Raytech (${e.interest})`);
    const body = encodeURIComponent(`Dear ${e.name},\n\nThank you for contacting Hengtai Raytech.\n\n\n\n---\nYour message:\n${e.message || ''}`);
    const status = h('select.input', { style: { width: 'auto' }, on: { change: () => setStatus(e, status.value) } }, Object.entries(STATUS_LABEL).map(([k, l]) => h('option', { value: k, selected: e.status === k }, l)));
    fill(read, 
      h('div', h('p.eyebrow', fullDate(e.createdAt)), h('h2', e.organisation), h('p', { style: { margin: '6px 0 0' } }, e.name)),
      h('div.toolbar', { style: { margin: 0 } },
        h('a.btn.btn--primary', { href: `mailto:${e.email}?subject=${subject}&body=${body}`, on: { click: () => setStatus(e, 'replied') } }, 'Reply by email'),
        status,
        e.status !== 'archived' ? h('button.btn.btn--ghost', { type: 'button', on: { click: () => setStatus(e, 'archived') } }, 'Archive') : null,
        app.user.role === 'admin' ? h('button.btn.btn--ghost.btn--danger', { type: 'button', on: { click: async () => {
          if (!(await confirmDialog('Delete this enquiry?', 'It will be permanently removed. This cannot be undone.', { ok: 'Delete', danger: true }))) return;
          try { await api('DELETE', `enquiries/${e.id}`); s.items = s.items.filter((x) => x.id !== e.id); s.active = null; drawList(); clear(read); toast('Enquiry deleted.'); } catch (err) { toastError(err); }
        } } }, 'Delete') : null),
      h('dl.kv', h('dt', 'Email'), h('dd', h('a', { href: `mailto:${e.email}` }, e.email)), h('dt', 'Interested in'), h('dd', e.interest), h('dt', 'Way to engage'), h('dd', e.engagement),
        e.updatedBy ? [h('dt', 'Last handled by'), h('dd', `${e.updatedBy}, ${ago(e.updatedAt)}`)] : null),
      h('div.message-body', e.message || '(No message)'),
      h('div.field', h('label', 'Team notes'), notes, h('div', saveNotes)));
  }

  function open(eid) {
    s.active = eid;
    history.replaceState(null, '', `#/inbox/${eid}`);
    const e = s.items.find((x) => x.id === eid);
    drawList(); drawRead();
    if (e && e.status === 'new') setStatus(e, 'read');
  }

  const search = h('input.search', { type: 'search', placeholder: 'Search enquiries', on: { input: () => { s.q = search.value.toLowerCase(); drawList(); } } });
  const tabs = h('div.tabs', [['open', 'Open'], ['new', 'New'], ['replied', 'Replied'], ['archived', 'Archived'], ['all', 'All']].map(([k, l]) =>
    h(`button${k === s.filter ? '.is-active' : ''}`, { type: 'button', on: { click: (ev) => { s.filter = k; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b === ev.currentTarget)); drawList(); } } }, l)));

  api('GET', 'enquiries').then((r) => { s.items = r.items; drawList(); if (s.active) open(s.active); }).catch((e) => fill(list, h('p', { style: { padding: '18px' } }, e.message)));
  return { el: h('div.page.page--wide',
    h('div.head', h('div', h('p.eyebrow', 'Contact form'), h('h1', 'Inbox'), h('p', counts)), h('a.btn', { href: '/api/cms/enquiries.csv', download: '' }, 'Export CSV')),
    h('div.toolbar', tabs, search),
    h('div.inbox', list, read),
    h('p.help', { style: { marginTop: '10px' } }, 'Enquiries are stored privately in the data store, not in the public code repository, and are removed automatically after two years.')) };
}

// ---------------- users ----------------
export function usersView(app) {
  if (app.user.role !== 'admin') return forbidden(app);
  app.setTitle('Team');
  const body = h('div', h('div.loading', 'Loading'));
  let users = [];
  const draw = () => {
    fill(body, h('table.table',
      h('thead', h('tr', h('th', 'Person'), h('th', 'Role'), h('th.hide-sm', 'Last sign-in'), h('th', ''))),
      h('tbody', users.map((u) => {
        const role = h('select.input', { style: { width: 'auto', minHeight: '32px' }, disabled: u.owner || u.email === app.user.email, on: { change: async () => {
          try { await api('PATCH', 'users', { email: u.email, role: role.value }); u.role = role.value; toast('Role updated.', 'ok'); } catch (e) { role.value = u.role; toastError(e); }
        } } }, h('option', { value: 'editor', selected: u.role === 'editor' }, 'Editor'), h('option', { value: 'admin', selected: u.role === 'admin' }, 'Administrator'));
        return h('tr',
          h('td', h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, h('span.avatar', initials(u.name)), h('div', h('div.title', u.name, u.owner ? h('span.tag', { style: { marginLeft: '8px' } }, 'Owner') : null), h('div.muted', u.email)))),
          h('td', role),
          h('td.hide-sm.num', u.lastLogin ? ago(u.lastLogin) : h('span.muted', 'Not yet')),
          h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } },
            !u.lastLogin ? h('button.btn.btn--sm.btn--ghost', { type: 'button', on: { click: async () => { try { await api('POST', 'users/resend', { email: u.email }); toast('Invitation sent again.', 'ok'); } catch (e) { toastError(e); } } } }, 'Resend invite') : null,
            u.email !== app.user.email ? h('button.btn.btn--sm.btn--ghost', { type: 'button', title: 'End their sessions on every device', on: { click: async () => { try { await api('PATCH', 'users', { email: u.email, signOut: true }); toast(`${u.name} has been signed out everywhere.`); } catch (e) { toastError(e); } } } }, 'Sign out') : null,
            !u.owner && u.email !== app.user.email ? h('button.btn.btn--sm.btn--danger', { type: 'button', on: { click: async () => {
              if (!(await confirmDialog('Remove access?', `${u.name} (${u.email}) will no longer be able to sign in.`, { ok: 'Remove', danger: true }))) return;
              try { await api('DELETE', `users?email=${encodeURIComponent(u.email)}`); users = users.filter((x) => x.email !== u.email); draw(); toast('Access removed.'); } catch (e) { toastError(e); }
            } } }, 'Remove') : null));
      }))));
  };
  const invite = () => {
    const email = h('input.input', { type: 'email', placeholder: 'colleague@hengtairaytech.com' });
    const name = h('input.input', { type: 'text', placeholder: 'Their name' });
    const role = h('select.input', h('option', { value: 'editor' }, 'Editor: pages, news, media and inbox'), h('option', { value: 'admin' }, 'Administrator: also site settings and team'));
    modal({ title: 'Invite a colleague', body: [
      h('div.field', h('label', 'Email'), email), h('div.field', h('label', 'Name'), name), h('div.field', h('label', 'Role'), role),
      h('p.help', 'They receive an email with a sign-in link. No password is needed; each sign-in uses a fresh link.')],
    actions: [{ label: 'Cancel' }, { label: 'Send invitation', class: 'btn--primary', onClick: async (close) => {
      try {
        const r = await api('POST', 'users', { email: email.value, name: name.value, role: role.value });
        users.push(r.user); draw(); close();
        toast(r.invited ? `Invitation sent to ${r.user.email}.` : 'Added, but the invitation email failed. Use Resend invite.', r.invited ? 'ok' : 'bad');
      } catch (e) { toastError(e); }
    } }] });
  };
  api('GET', 'users').then((r) => { users = r.items; draw(); }).catch((e) => fill(body, h('p', e.message)));
  return { el: h('div.page',
    h('div.head', h('div', h('p.eyebrow', 'Administration'), h('h1', 'Team'), h('p', 'People who can sign in to the editor. Editors manage content; administrators can also change site settings and the team. Owners are set in the Vercel settings and cannot be removed here.')), h('button.btn.btn--primary', { type: 'button', on: { click: invite } }, '+ Invite')),
    body) };
}

// ---------------- fallbacks ----------------
export function notFound(app) {
  app.setTitle('Not found');
  return { el: h('div.page', h('div.empty', h('h3', 'Nothing here'), h('p', 'This item may have been deleted or renamed.'), h('a.btn', { href: '#/' }, 'Back to the dashboard'))) };
}
function forbidden(app) {
  app.setTitle('Administrators only');
  return { el: h('div.page', h('div.empty', h('h3', 'Administrators only'), h('p', 'Ask an administrator if you need to change this.'), h('a.btn', { href: '#/' }, 'Back to the dashboard'))) };
}
