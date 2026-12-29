// schema.org structured data, generated from content so it always matches the page
const tel = (p) => String(p).trim().replace(/\s+/g, '-');

export function buildJsonLd({ site, meta, data, news, key }) {
  const base = site.url.replace(/\/$/, '');
  const url = base + meta.url;
  const pageId = meta.url === '/' ? `${base}/#webpage` : `${url}#webpage`;
  const crumbId = meta.url === '/' ? `${base}/#breadcrumb` : `${url}#breadcrumb`;
  const phones = site.contact?.phones || [];

  const org = {
    '@type': 'Organization',
    '@id': `${base}/#organization`,
    name: site.name,
    alternateName: site.alternateNames || [],
    url: `${base}/`,
    logo: { '@type': 'ImageObject', url: `${base}/assets/img/icon-512.png`, width: 512, height: 512 },
    image: base + (site.social?.image || '/assets/img/og-image.jpg'),
    description: site.description,
    slogan: site.slogan,
    email: site.contact?.email,
    ...(phones[0] ? { telephone: tel(phones[0]) } : {}),
    address: { '@type': 'PostalAddress', addressLocality: site.contact?.city, addressCountry: site.contact?.countryCode },
    areaServed: { '@type': 'Country', name: 'Nigeria' },
    knowsAbout: site.knowsAbout || [],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'sales',
      email: site.contact?.email,
      ...(phones.length ? { telephone: phones.map(tel) } : {}),
      areaServed: 'NG',
      availableLanguage: 'English',
    },
  };
  const website = { '@type': 'WebSite', '@id': `${base}/#website`, url: `${base}/`, name: site.name, inLanguage: 'en', publisher: { '@id': `${base}/#organization` } };

  const crumbs = [{ name: 'Home', item: `${base}/` }];
  if (meta.parent) crumbs.push({ name: meta.parent.name, item: base + meta.parent.url });
  if (meta.url !== '/') crumbs.push({ name: meta.crumb, item: url });

  const webpage = {
    '@type': meta.type === 'NewsArticle' ? 'WebPage' : meta.type,
    '@id': pageId,
    url: meta.url === '/' ? `${base}/` : url,
    name: data.seo?.title,
    description: data.seo?.description,
    inLanguage: 'en',
    isPartOf: { '@id': `${base}/#website` },
    about: { '@id': `${base}/#organization` },
    breadcrumb: { '@id': crumbId },
    primaryImageOfPage: { '@type': 'ImageObject', url: base + ((key === 'news-article' && data.post?.cover?.src) || site.social?.image || '/assets/img/og-image.jpg') },
  };
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    '@id': crumbId,
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })),
  };
  const graph = [org, website, webpage, breadcrumb];

  if (key === 'home' && data.faq?.items?.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${base}/#faq`,
      mainEntity: data.faq.items.map((q) => ({ '@type': 'Question', name: q.question, acceptedAnswer: { '@type': 'Answer', text: q.answer } })),
    });
  }
  if (key === 'technology' && data.hero?.video?.mp4) {
    const v = data.hero.video;
    graph.push({
      '@type': 'VideoObject',
      '@id': `${url}#minisar-flight`,
      name: v.name,
      description: v.description,
      thumbnailUrl: base + v.poster,
      contentUrl: base + v.mp4,
      uploadDate: v.uploadDate,
      duration: v.duration,
      publisher: { '@id': `${base}/#organization` },
      isPartOf: { '@id': pageId },
    });
  }
  if (key === 'news-article') {
    const p = data.post;
    graph.push({
      '@type': 'NewsArticle',
      '@id': `${url}#article`,
      headline: p.title,
      description: p.summary || '',
      datePublished: String(p.date).slice(0, 10),
      ...(p.updated ? { dateModified: String(p.updated).slice(0, 10) } : {}),
      ...(p.cover?.src ? { image: base + p.cover.src } : {}),
      author: p.author ? { '@type': 'Person', name: p.author } : { '@id': `${base}/#organization` },
      publisher: { '@id': `${base}/#organization` },
      mainEntityOfPage: { '@id': pageId },
    });
  }
  if (key === 'news-index' && news.length) {
    graph.push({
      '@type': 'ItemList',
      '@id': `${url}#posts`,
      itemListElement: news.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${base}/news/${p.slug}.html`, name: p.title })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
