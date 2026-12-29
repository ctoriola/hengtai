// Content validation and rendering checks
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../lib/content.js';
import { validateAll, validate, newsSchema, slugify } from '../cms/schema.js';
import { createEngine, renderPage, publishedNews, renderMarkdown, PAGES } from '../lib/render.js';
import { rss, sitemap } from '../lib/feeds.js';

const ctx = loadContent();

test('all committed content is valid', () => {
  assert.deepEqual(validateAll(ctx), []);
});

test('every page renders with one h1, a canonical link and valid JSON-LD', () => {
  const engine = createEngine();
  for (const key of Object.keys(PAGES)) {
    const html = renderPage(engine, ctx, key);
    assert.equal((html.match(/<h1/g) || []).length, 1, key);
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
    if (key !== 'notfound') assert.match(html, /<link rel="canonical" href="https:\/\/hengtairaytech.com\//);
  }
});

test('drafts and future posts stay off the site', () => {
  const posts = [
    { slug: 'a', title: 'A', date: '2026-01-01', draft: false },
    { slug: 'b', title: 'B', date: '2026-01-02', draft: true },
    { slug: 'c', title: 'C', date: '2099-01-01', draft: false },
  ];
  assert.deepEqual(publishedNews(posts, new Date('2026-06-01')).map((p) => p.slug), ['a']);
  const x = { ...ctx, news: posts };
  assert.match(rss(x, new Date('2026-06-01')), /news\/a\.html/);
  assert.doesNotMatch(rss(x, new Date('2026-06-01')), /news\/b\.html/);
  assert.match(sitemap(x, '2026-06-01', new Date('2026-06-01')), /news\/a\.html/);
});

test('markdown drops raw HTML and unsafe links', () => {
  const html = renderMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](https://example.com)');
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /href="https:\/\/example.com" rel="noopener" target="_blank"/);
});

test('schema helpers', () => {
  assert.equal(slugify('Hengtai & DICON sign MoU: Abuja 2026!'), 'hengtai-and-dicon-sign-mou-abuja-2026');
  const problems = validate(newsSchema, { title: '', date: '31/12/2026', summary: 'x', body: 'y', cover: { src: 'https://evil.example/x.jpg', alt: '' } });
  assert.ok(problems.some((p) => p.startsWith('title')));
  assert.ok(problems.some((p) => p.startsWith('date')));
  assert.ok(problems.some((p) => p.includes('media library')));
});
