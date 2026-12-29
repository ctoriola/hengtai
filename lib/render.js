// Renders site pages from templates + content. Shared by the build script and the CMS live preview.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Handlebars from 'handlebars';
import { marked } from 'marked';
import { buildJsonLd } from './jsonld.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TPL = path.join(ROOT, 'src', 'templates');

// Each page: its template, content file, URL and schema.org type
export const PAGES = {
  home: { template: 'home', out: 'index.html', url: '/', type: 'WebPage', crumb: 'Home', nav: 'home' },
  about: { template: 'about', out: 'about.html', url: '/about.html', type: 'AboutPage', crumb: 'About', nav: 'about' },
  technology: { template: 'technology', out: 'service.html', url: '/service.html', type: 'WebPage', crumb: 'Technology', nav: 'technology' },
  contact: { template: 'contact', out: 'contact.html', url: '/contact.html', type: 'ContactPage', crumb: 'Contact', nav: 'contact' },
  notfound: { template: 'notfound', out: '404.html', url: '/404.html', type: null, crumb: null, nav: null, noindex: true },
};

const esc = (s) => Handlebars.Utils.escapeExpression(s == null ? '' : String(s));

/** All template sources as strings: { templates: {name: src}, partials: {name: src} } */
export function readTemplates() {
  const read = (dir) => Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.hbs')).map((f) => [f.replace(/\.hbs$/, ''), fs.readFileSync(path.join(dir, f), 'utf8')]));
  return { templates: read(TPL), partials: read(path.join(TPL, 'partials')) };
}

export function createEngine(source) {
  const hb = Handlebars.create();

  // Plain text with line breaks: escapes everything, turns newlines into <br>
  hb.registerHelper('br', (s) => new hb.SafeString(esc(s).replace(/\r?\n/g, '<br>')));
  // Two-digit item number from a loop index: 0 -> "01"
  hb.registerHelper('num', (i) => String(Number(i) + 1).padStart(2, '0'));
  hb.registerHelper('eq', (a, b) => a === b);
  // Choose by position, cycling: {{pick @index "a" "b" "c"}}
  hb.registerHelper('pick', (i, ...rest) => { const opts = rest.slice(0, -1); return opts[Number(i) % opts.length]; });
  hb.registerHelper('or', (...a) => a.slice(0, -1).some(Boolean));
  hb.registerHelper('and', (...a) => a.slice(0, -1).every(Boolean));
  hb.registerHelper('not', (a) => !a);
  hb.registerHelper('tel', (s) => 'tel:' + String(s || '').replace(/[^\d+]/g, ''));
  hb.registerHelper('markdown', (s) => new hb.SafeString(renderMarkdown(s)));
  hb.registerHelper('date', (s, fmt) => formatDate(s, typeof fmt === 'string' ? fmt : 'long'));
  hb.registerHelper('json', (o) => new hb.SafeString(JSON.stringify(o, null, 2).replace(/</g, '\\u003c')));

  const src = source || readTemplates();
  for (const [name, body] of Object.entries(src.partials)) hb.registerPartial(name, body);
  const cache = new Map();
  const tpl = (name) => {
    if (!src.templates[name]) throw new Error(`Missing template: ${name}`);
    if (!cache.has(name)) cache.set(name, hb.compile(src.templates[name]));
    return cache.get(name);
  };
  return { hb, tpl };
}

export function absUrl(url, base = 'https://hengtairaytech.com') {
  if (!url) return '';
  if (/^[a-z]+:/i.test(url)) return url;
  return base.replace(/\/$/, '') + (url.startsWith('/') ? url : '/' + url);
}

export function formatDate(s, fmt = 'long') {
  if (!s) return '';
  const d = new Date(`${String(s).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  if (fmt === 'iso') return d.toISOString().slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// News bodies are written by signed-in editors; raw HTML is not passed through.
export function renderMarkdown(src) {
  const renderer = new marked.Renderer();
  renderer.html = ({ text }) => esc(text);
  renderer.link = function ({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const safe = /^(https?:|mailto:|tel:|\/|#)/i.test(href || '') ? href : '#';
    const ext = /^https?:/i.test(safe) && !safe.includes('hengtairaytech.com');
    return `<a href="${esc(safe)}"${title ? ` title="${esc(title)}"` : ''}${ext ? ' rel="noopener" target="_blank"' : ''}>${text}</a>`;
  };
  renderer.image = ({ href, title, text }) => {
    const safe = /^(https?:|\/)/i.test(href || '') ? href : '';
    if (!safe) return '';
    return `<figure class="article__figure"><img src="${esc(safe)}" alt="${esc(text)}" loading="lazy">${title ? `<figcaption>${esc(title)}</figcaption>` : ''}</figure>`;
  };
  return marked.parse(String(src || ''), { renderer, gfm: true, breaks: false });
}

// Published news, newest first. Drafts and future-dated posts stay out of the build.
export function publishedNews(news, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return (news || [])
    .filter((p) => p && !p.draft && p.slug && p.title && p.date && String(p.date).slice(0, 10) <= today)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function navItems(site, current, hasNews) {
  const items = [
    { key: 'home', label: 'Home', href: '/' },
    { key: 'about', label: 'About', href: '/about.html' },
    { key: 'technology', label: 'Technology', href: '/service.html' },
  ];
  if (hasNews) items.push({ key: 'news', label: site.news?.navLabel || 'News', href: '/news.html' });
  items.push({ key: 'contact', label: 'Contact', href: '/contact.html' });
  return items.map((i) => ({ ...i, active: i.key === current }));
}

/**
 * Render one page.
 * @param {object} ctx { site, pages, news } all content
 * @param {string} key page key from PAGES, or 'news-index' / 'news-article'
 * @param {object} [extra] { post } for articles, { preview: true } for the CMS preview
 */
export function renderPage(engine, ctx, key, extra = {}) {
  const { site } = ctx;
  const news = publishedNews(ctx.news);
  let meta;
  let data;
  if (key === 'news-index') {
    meta = { template: 'news-index', url: '/news.html', type: 'CollectionPage', crumb: site.news?.navLabel || 'News', nav: 'news' };
    data = { seo: { title: `${site.news?.navLabel || 'News'} | ${site.name}`, description: site.news?.text || '' }, posts: news, intro: site.news };
  } else if (key === 'news-article') {
    const post = extra.post;
    meta = { template: 'news-article', url: `/news/${post.slug}.html`, type: 'NewsArticle', crumb: post.title, nav: 'news', parent: { name: site.news?.navLabel || 'News', url: '/news.html' } };
    const more = news.filter((p) => p.slug !== post.slug).slice(0, 3);
    data = { seo: { title: `${post.seoTitle || post.title} | ${site.name}`, description: post.summary || '' }, post, more };
  } else {
    meta = PAGES[key];
    if (!meta) throw new Error(`Unknown page: ${key}`);
    data = ctx.pages[key];
    if (!data) throw new Error(`Missing content for page: ${key}`);
  }
  const ogImage = (key === 'news-article' && extra.post?.cover?.src) || site.social?.image;
  const view = {
    ...data,
    $site: site,
    site,
    page: meta,
    nav: navItems(site, meta.nav, news.length > 0),
    latest: news.slice(0, 3),
    hasNews: news.length > 0,
    canonical: absUrl(meta.url, site.url),
    webHost: String(site.url || '').replace(/^https?:\/\//, '').replace(/\/$/, ''),
    ogImage: absUrl(ogImage, site.url),
    preview: Boolean(extra.preview),
  };
  view.jsonld = meta.type ? buildJsonLd({ site, meta, data, news, key }) : null;
  const body = engine.tpl(meta.template)(view);
  return engine.tpl('layout')({ ...view, body: new engine.hb.SafeString(body) });
}
