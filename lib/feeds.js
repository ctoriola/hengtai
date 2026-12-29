// RSS feed and sitemap for the build
import { absUrl, publishedNews, PAGES } from './render.js';

const x = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function rss(ctx, now = new Date()) {
  const { site } = ctx;
  const posts = publishedNews(ctx.news, now).slice(0, 30);
  const items = posts.map((p) => {
    const url = absUrl(`/news/${p.slug}.html`, site.url);
    return `    <item>
      <title>${x(p.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${String(p.date).slice(0, 10)}T09:00:00Z`).toUTCString()}</pubDate>
      <description>${x(p.summary || '')}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${x(site.name)} news</title>
    <link>${absUrl('/news.html', site.url)}</link>
    <atom:link href="${absUrl('/news/feed.xml', site.url)}" rel="self" type="application/rss+xml"/>
    <description>${x(site.news?.text || site.description)}</description>
    <language>en-ng</language>
${items.join('\n')}
  </channel>
</rss>
`;
}

export function sitemap(ctx, lastmod, now = new Date()) {
  const { site } = ctx;
  const urls = [];
  const add = (loc, mod, priority) => urls.push(`  <url>\n    <loc>${absUrl(loc, site.url)}</loc>\n    <lastmod>${mod}</lastmod>\n    <priority>${priority}</priority>\n  </url>`);
  for (const meta of Object.values(PAGES)) if (!meta.noindex) add(meta.url, lastmod, meta.url === '/' ? '1.0' : '0.8');
  const news = publishedNews(ctx.news, now);
  if (news.length) {
    add('/news.html', String(news[0].date).slice(0, 10), '0.7');
    for (const p of news) add(`/news/${p.slug}.html`, String(p.updated || p.date).slice(0, 10), '0.6');
  }
  if (site.brochure?.file) add(site.brochure.file, lastmod, '0.5');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
