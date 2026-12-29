// Content schema: drives the admin editor forms and validates content at save and build time.
// Pure ES module with no dependencies, so the same file runs in the browser and on the server.

// ---------- field builders ----------
const text = (label, o = {}) => ({ type: 'text', label, max: 200, ...o });
const area = (label, o = {}) => ({ type: 'textarea', label, max: 1200, ...o });
const md = (label, o = {}) => ({ type: 'markdown', label, max: 60000, ...o });
const url = (label, o = {}) => ({ type: 'url', label, max: 500, ...o });
const toggle = (label, o = {}) => ({ type: 'toggle', label, ...o });
const date = (label, o = {}) => ({ type: 'date', label, ...o });
const select = (label, options, o = {}) => ({ type: 'select', label, options, ...o });
const group = (label, fields, o = {}) => ({ type: 'group', label, fields, ...o });
const list = (label, of, o = {}) => ({ type: 'list', label, of, ...o });
const image = (label, o = {}) => ({ type: 'image', label, ...o });
const link = (label, o = {}) => group(label, { label: text('Button text', { required: true, max: 60 }), href: url('Link', { required: true }) }, { inline: true, ...o });

const T = '\nUse a new line to force a line break in the heading.';
const seo = () =>
  group('Search and sharing', {
    title: text('Page title', { required: true, max: 70, help: 'Shown in the browser tab and Google results. Aim for 50 to 60 characters.' }),
    description: area('Meta description', { required: true, max: 170, rows: 3, help: 'Shown under the title in Google. Aim for 140 to 160 characters.' }),
  }, { collapsed: true });
const head = (extra = {}) => ({
  eyebrow: text('Eyebrow', { max: 80, help: 'Small label above the heading.' }),
  title: area('Heading', { required: true, max: 140, rows: 2, help: 'Keep it short.' + T }),
  text: area('Intro text', { max: 500, rows: 3 }),
  ...extra,
});
const cta = () =>
  group('Closing call to action', {
    eyebrow: text('Eyebrow', { max: 80 }),
    title: area('Heading', { required: true, max: 140, rows: 2 }),
    note: area('Supporting text', { max: 300, rows: 2 }),
    primary: link('Main button'),
    secondary: link('Second button', { optional: true }),
  });
const facts = () => list('Facts', group('Fact', { title: text('Title', { required: true, max: 60 }), text: area('Text', { max: 200, rows: 2 }) }), { min: 2, max: 6, itemLabel: 'title' });
const figure = () =>
  list('Figures', group('Figure', {
    title: text('Label', { required: true, max: 60 }),
    value: text('Value shown', { required: true, max: 16, help: 'What visitors see, e.g. 30 km+' }),
    count: text('Count-up number', { max: 12, pattern: '^-?\\d+(\\.\\d+)?$', help: 'Optional. The number animates up to this; leave empty for text like IP67.' }),
    suffix: text('After the number', { max: 10 }),
    text: area('Text', { max: 200, rows: 2 }),
  }), { min: 1, max: 6, itemLabel: 'title' });
const card = (withImage = true) =>
  group('Card', {
    label: text('Label', { max: 30 }),
    title: text('Title', { required: true, max: 80 }),
    text: area('Text', { max: 400, rows: 3 }),
    ...(withImage ? { image: image('Image', { optional: true }) } : {}),
  });
const chips = (label = 'Tags') => list(label, text('Tag', { required: true, max: 40 }), { max: 10 });
const specs = () => list('Specifications', group('Spec', { label: text('Name', { required: true, max: 40 }), value: text('Value', { required: true, max: 40 }) }, { inline: true }), { max: 10, itemLabel: 'label' });

// ---------- site settings ----------
export const siteSchema = group('Site settings', {
  name: text('Company name', { required: true, max: 60 }),
  url: url('Website address', { required: true, help: 'Used for canonical links, sharing and the sitemap.' }),
  slogan: text('Slogan', { max: 60 }),
  description: area('Company description', { max: 300, rows: 3, help: 'Used in structured data for search engines.' }),
  alternateNames: list('Other names', text('Name', { max: 60 }), { max: 6 }),
  knowsAbout: list('Areas of expertise (for search engines)', text('Topic', { max: 80 }), { max: 15 }),
  contact: group('Contact details', {
    email: { type: 'email', label: 'Public email', required: true, max: 120 },
    phones: list('Phone numbers', text('Phone', { max: 30, pattern: '^[+\\d][\\d\\s()-]{5,}$' }), { max: 4 }),
    location: text('Location shown on site', { max: 80 }),
    city: text('City (structured data)', { max: 60 }),
    countryCode: text('Country code', { max: 2, pattern: '^[A-Z]{2}$' }),
  }),
  social: group('Sharing image', {
    image: image('Default sharing image', { help: '1200 × 630 pixels works best for LinkedIn, X and WhatsApp.', bare: true }),
    imageAlt: area('Sharing image description', { max: 200, rows: 2 }),
  }, { collapsed: true }),
  header: group('Header', { cta: link('Header button') }, { collapsed: true }),
  footer: group('Footer', {
    tagline: area('Footer tagline', { max: 200, rows: 2 }),
    systems: list('Systems links', group('Link', { label: text('Text', { required: true, max: 40 }), href: url('Link', { required: true }) }, { inline: true }), { max: 6, itemLabel: 'label' }),
  }, { collapsed: true }),
  brochure: group('Capability brochure', {
    file: { type: 'file', label: 'Brochure PDF', accept: 'application/pdf', help: 'Leave empty to hide every brochure link and section.' },
    sizeLabel: text('File size label', { max: 20 }),
    eyebrow: text('Eyebrow', { max: 80 }),
    title: area('Heading', { max: 140, rows: 2 }),
    text: area('Text', { max: 400, rows: 3 }),
    pages: list('Page thumbnails', image('Page', { bare: true }), { max: 4, help: 'Up to four page images, stacked as a fan.' }),
    chapters: list('Contents', group('Chapter', { title: text('Chapter', { required: true, max: 40 }), page: text('Page', { max: 12 }) }, { inline: true }), { max: 6, itemLabel: 'title' }),
    facts: list('Facts', text('Fact', { max: 30 }), { max: 4 }),
  }, { collapsed: true }),
  enquiry: group('Enquiry form', {
    interests: list('"I am interested in" options', text('Option', { required: true, max: 80 }), { min: 1, max: 12 }),
    engagements: list('"Way to engage" options', text('Option', { required: true, max: 80 }), { min: 1, max: 12 }),
    successTitle: text('Thank-you heading', { max: 80 }),
    successText: area('Thank-you message', { max: 300, rows: 2 }),
    autoReply: toggle('Send an automatic acknowledgement email to the sender'),
  }, { collapsed: true }),
  news: group('News section', {
    navLabel: text('Menu label', { max: 20 }),
    eyebrow: text('Eyebrow', { max: 60 }),
    title: area('Heading', { max: 140, rows: 2 }),
    text: area('Intro text', { max: 300, rows: 2 }),
  }, { collapsed: true }),
});

// ---------- pages ----------
export const pageSchemas = {
  home: group('Home', {
    seo: seo(),
    hero: group('Hero', {
      note: area('Corner note', { max: 80, rows: 2 }),
      ...head(),
      primary: link('Main button'),
      secondary: link('Second button'),
    }),
    marquee: group('Scrolling systems strip', { label: text('Label', { max: 80 }), items: list('Items', text('Item', { required: true, max: 40 }), { min: 3, max: 14 }) }),
    intro: group('Who we are', { ...head(), facts: facts() }),
    advantage: group('The sovereign advantage', { ...head(), cards: list('Cards', card(), { min: 1, max: 4, itemLabel: 'title' }), button: link('Button') }),
    mission: group('Mission steps', { ...head(), steps: list('Steps', group('Step', { title: text('Title', { required: true, max: 60 }), text: area('Text', { max: 300, rows: 2 }), image: image('Image') }), { min: 1, max: 6, itemLabel: 'title' }) }),
    weather: group('Designed in context', { ...head(), image: image('Image'), figures: figure(), button: link('Button') }),
    systems: list('System panels', group('Panel', {
      eyebrow: text('Eyebrow', { max: 80 }),
      title: area('Heading', { required: true, max: 100, rows: 2 }),
      text: area('Text', { max: 400, rows: 3 }),
      tag: text('Image tag', { max: 40 }),
      image: image('Image', { optional: true }),
      link: link('Link', { optional: true }),
      chips: chips(),
      note: area('Footnote', { max: 300, rows: 2 }),
    }), { min: 1, max: 6, itemLabel: 'title' }),
    commitment: group('Commitment statement', { eyebrow: text('Eyebrow', { max: 60 }), text: area('Statement', { required: true, max: 240, rows: 3 }), button: link('Button') }),
    integration: group('Integration', { ...head(), button: link('Button'), groups: list('Groups', group('Group', { title: text('Title', { required: true, max: 40 }), items: list('Items', text('Item', { max: 40 }), { max: 8 }) }), { max: 6, itemLabel: 'title' }) }),
    faq: group('Frequently asked questions', {
      ...head(),
      image: image('Image', { optional: true }),
      button: link('Button'),
      items: list('Questions', group('Question', { question: text('Question', { required: true, max: 160 }), answer: area('Answer', { required: true, max: 800, rows: 3 }) }), { min: 1, max: 12, itemLabel: 'question', help: 'Also published to Google as FAQ structured data.' }),
    }),
    cta: cta(),
  }),

  about: group('About', {
    seo: seo(),
    hero: group('Hero', { ...head(), image: image('Background image'), mobileImage: image('Mobile background', { optional: true, noAlt: true, help: 'Optional taller crop used on phones.' }) }),
    position: group('Our position', { eyebrow: text('Eyebrow', { max: 60 }), statement: area('Statement', { required: true, max: 240, rows: 3 }), columns: list('Paragraphs', area('Paragraph', { max: 800, rows: 4 }), { max: 3 }) }),
    glance: group('At a glance', { ...head(), facts: facts() }),
    pillars: group('Pillars', { ...head(), cards: list('Cards', card(), { min: 1, max: 4, itemLabel: 'title' }) }),
    dicon: group('DICON alignment', { ...head(), image: image('Image', { plainOption: true }), tiles: list('Tiles', group('Tile', { title: text('Label', { required: true, max: 40 }), value: text('Value', { required: true, max: 20 }), text: area('Text', { max: 200, rows: 2 }) }), { min: 1, max: 6, itemLabel: 'title' }) }),
    engage: group('Ways to engage', { ...head(), cards: list('Cards', card(false), { min: 1, max: 4, itemLabel: 'title' }) }),
    cta: cta(),
  }),

  technology: group('Technology', {
    seo: seo(),
    hero: group('Hero', {
      ...head(),
      video: group('Background video', {
        label: text('Video description (screen readers)', { max: 200 }),
        poster: image('Poster frame', { bare: true }),
        mobile: { type: 'file', label: 'Mobile MP4 (720p)', accept: 'video/mp4' },
        webm: { type: 'file', label: 'WebM (1280p)', accept: 'video/webm' },
        mp4: { type: 'file', label: 'MP4 (1280p)', accept: 'video/mp4', required: true },
        name: text('Video name (search engines)', { max: 100 }),
        description: area('Video summary (search engines)', { max: 300, rows: 2 }),
        uploadDate: date('Upload date'),
        duration: text('Duration', { max: 12, pattern: '^PT(\\d+M)?(\\d+S)?$', help: 'ISO format, e.g. PT25S for 25 seconds.' }),
      }, { collapsed: true }),
    }),
    subnav: group('In-page menu', { label: text('Label', { max: 30 }), minisar: text('Section 1', { max: 30 }), smartsat: text('Section 2', { max: 30 }), ground: text('Section 3', { max: 30 }), integration: text('Section 4', { max: 30 }), applications: text('Section 5', { max: 30 }) }, { collapsed: true }),
    minisar: group('01 MiniSAR', { eyebrow: text('Eyebrow', { max: 60 }), title: area('Heading', { required: true, max: 100, rows: 2 }), lede: area('Lead text', { max: 400, rows: 3 }), body: area('Body', { max: 800, rows: 4 }), chips: chips(), image: image('Image'), specs: specs() }),
    smartsat: group('02 SmartSat-X', { eyebrow: text('Eyebrow', { max: 60 }), title: area('Heading', { required: true, max: 100, rows: 2 }), lede: area('Lead text', { max: 400, rows: 3 }), body: area('Body', { max: 800, rows: 4 }), chips: chips(), image: image('Image'), specs: specs() }),
    ground: group('03 Ground robotics', {
      ...head(),
      image: image('Fleet image', { optional: true }),
      robots: list('Robots', group('Robot', { name: text('Name', { required: true, max: 20 }), role: text('Role', { max: 40 }), text: area('Text', { max: 400, rows: 3 }), image: image('Cut-out image') }), { min: 1, max: 4, itemLabel: 'name' }),
      specs: specs(),
    }),
    integration: group('04 Integration', {
      ...head(),
      platforms: list('Platforms', group('Platform', { title: text('Title', { required: true, max: 30 }), text: text('Details', { max: 80 }), image: image('Image') }), { min: 1, max: 4, itemLabel: 'title' }),
      figures: figure(),
    }),
    applications: group('05 Applications', {
      ...head(),
      image: image('Map image'),
      imageTitle: area('Image caption heading', { max: 80, rows: 2 }),
      imageText: area('Image caption text', { max: 200, rows: 2 }),
      items: list('Applications', group('Application', { title: text('Title', { required: true, max: 40 }), text: area('Text', { max: 200, rows: 2 }) }), { min: 1, max: 8, itemLabel: 'title' }),
    }),
    cta: cta(),
  }),

  contact: group('Contact', {
    seo: seo(),
    hero: group('Hero', head()),
    dialogue: group('Contact details block', { ...head(), chipsLabel: text('Tags label', { max: 40 }), chips: chips('Engagement tags') }),
    form: group('Form', { bar: text('Form heading', { max: 40 }), button: text('Button text', { required: true, max: 30 }), messagePlaceholder: text('Message placeholder', { max: 120 }) }),
    next: group('What happens next', { eyebrow: text('Eyebrow', { max: 60 }), title: area('Heading', { required: true, max: 100, rows: 2 }), steps: list('Steps', group('Step', { title: text('Title', { required: true, max: 30 }), text: area('Text', { max: 200, rows: 2 }) }), { min: 1, max: 6, itemLabel: 'title' }) }),
    cta: cta(),
  }),

  notfound: group('Page not found (404)', {
    seo: group('Browser tab', { title: text('Page title', { required: true, max: 70 }), description: area('Description', { max: 170, rows: 2 }) }, { collapsed: true }),
    eyebrow: text('Eyebrow', { max: 40 }),
    title: area('Heading', { required: true, max: 80, rows: 2 }),
    text: area('Text', { max: 300, rows: 2 }),
    primary: link('Main button'),
    secondary: link('Second button'),
  }),
};

export const pageList = [
  { key: 'home', label: 'Home', path: '/' },
  { key: 'about', label: 'About', path: '/about.html' },
  { key: 'technology', label: 'Technology', path: '/service.html' },
  { key: 'contact', label: 'Contact', path: '/contact.html' },
  { key: 'notfound', label: 'Page not found', path: '/404.html' },
];

// ---------- news ----------
export const newsSchema = group('Article', {
  title: area('Headline', { required: true, max: 140, rows: 2 }),
  date: date('Publish date', { required: true, help: 'Posts dated in the future go live on the first site build on or after that date.' }),
  draft: toggle('Draft (hidden from the website)'),
  tag: select('Category', ['', 'Announcement', 'Partnership', 'Programme', 'Press release', 'Event', 'Insight']),
  summary: area('Summary', { required: true, max: 300, rows: 3, help: 'Shown on the news list, in search results and when shared.' }),
  cover: image('Cover image', { optional: true }),
  author: text('Author', { max: 80 }),
  body: md('Article', { required: true, help: 'Markdown: ## Heading, **bold**, *italic*, [link](https://…), - list, > quote.' }),
  updated: date('Last updated', { help: 'Optional. Set when a published article is corrected.' }),
  seoTitle: text('Search title', { max: 70, help: 'Optional. Defaults to the headline.' }),
});

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function slugify(s) {
  return String(s || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
}

// ---------- defaults ----------
export function emptyValue(field) {
  switch (field.type) {
    case 'group': {
      const o = {};
      for (const [k, f] of Object.entries(field.fields)) o[k] = emptyValue(f);
      return o;
    }
    case 'list': return [];
    case 'toggle': return false;
    case 'image': return { src: '', alt: '', credit: '', width: 0, height: 0, plain: false };
    default: return '';
  }
}

// ---------- validation ----------
const isBlank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
const LOCAL_ASSET = /^\/(assets|brand)\/[\w\-./]+$/;
const isUrlish = (v) => /^(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+|tel:[+\d\s()-]+|\/[^\s<>"]*|#[\w-]*)$/i.test(v);

export function validate(field, value, at = '') {
  const out = [];
  const name = at || field.label || 'value';
  const optionalGroup = field.optional && (value == null || (typeof value === 'object' && Object.values(value).every((v) => isBlank(v) || v === false || v === 0)));
  switch (field.type) {
    case 'group': {
      if (value == null || typeof value !== 'object' || Array.isArray(value)) { out.push(`${name}: expected a group of fields`); break; }
      if (optionalGroup) break;
      for (const [k, f] of Object.entries(field.fields)) out.push(...validate(f, value[k], at ? `${at}.${k}` : k));
      break;
    }
    case 'list': {
      if (value == null) value = [];
      if (!Array.isArray(value)) { out.push(`${name}: expected a list`); break; }
      if (field.min && value.length < field.min) out.push(`${name}: needs at least ${field.min} item${field.min > 1 ? 's' : ''}`);
      if (field.max && value.length > field.max) out.push(`${name}: at most ${field.max} items`);
      value.forEach((v, i) => out.push(...validate(field.of, v, `${name}[${i + 1}]`)));
      break;
    }
    case 'image': {
      if (typeof value === 'string') value = { src: value };
      if (value == null || typeof value !== 'object') { if (field.required) out.push(`${name}: image required`); break; }
      if (field.bare) { if (!isBlank(value.src) && !LOCAL_ASSET.test(value.src)) out.push(`${name}: images must come from the media library`); break; }
      if (isBlank(value.src)) { if (!field.optional && !field.bare && field.required) out.push(`${name}: image required`); break; }
      if (!LOCAL_ASSET.test(value.src)) out.push(`${name}: images must come from the media library`);
      if (isBlank(value.alt) && !field.noAlt) out.push(`${name}: add a short description of the image (alt text) for screen readers and search`);
      if (value.alt && value.alt.length > 250) out.push(`${name}: description is too long`);
      break;
    }
    case 'file': {
      if (isBlank(value)) { if (field.required) out.push(`${name}: file required`); break; }
      if (!LOCAL_ASSET.test(value)) out.push(`${name}: files must come from the media library`);
      break;
    }
    case 'toggle':
      if (value != null && typeof value !== 'boolean') out.push(`${name}: expected on or off`);
      break;
    default: {
      if (isBlank(value)) { if (field.required) out.push(`${name}: required`); break; }
      if (typeof value !== 'string') { out.push(`${name}: expected text`); break; }
      if (field.max && value.length > field.max) out.push(`${name}: ${value.length} characters, limit is ${field.max}`);
      if (field.pattern && !new RegExp(field.pattern).test(value)) out.push(`${name}: not in the expected format`);
      if (field.type === 'url' && !isUrlish(value)) out.push(`${name}: enter a full link (https://…), a site path (/about.html) or mailto:`);
      if (field.type === 'email' && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(value)) out.push(`${name}: not a valid email`);
      if (field.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))) out.push(`${name}: use a date like 2026-05-31`);
      if (field.type === 'select' && !field.options.includes(value)) out.push(`${name}: choose one of the options`);
    }
  }
  return out;
}

export function validateNews(post) {
  const out = validate(newsSchema, post, '');
  if (!post.slug || !SLUG_RE.test(post.slug)) out.push('slug: use lowercase letters, numbers and hyphens');
  return out;
}

export function validateAll({ site, pages, news }) {
  const out = [];
  out.push(...validate(siteSchema, site, '').map((p) => `site: ${p}`));
  for (const [k, schema] of Object.entries(pageSchemas)) out.push(...validate(schema, pages[k], '').map((p) => `${k}: ${p}`));
  const seen = new Set();
  for (const post of news || []) {
    if (seen.has(post.slug)) out.push(`news/${post.slug}: duplicate slug`);
    seen.add(post.slug);
    out.push(...validateNews(post).map((p) => `news/${post.slug}: ${p}`));
  }
  return out;
}

// Removes keys the schema does not know (and so would never render), keeping files tidy.
export function clean(field, value) {
  if (field.type === 'group') {
    if (value == null || typeof value !== 'object') return emptyValue(field);
    const o = {};
    for (const [k, f] of Object.entries(field.fields)) o[k] = clean(f, value[k]);
    return o;
  }
  if (field.type === 'list') return Array.isArray(value) ? value.map((v) => clean(field.of, v)) : [];
  if (field.type === 'image') {
    const v = typeof value === 'string' ? { src: value } : value || {};
    if (field.bare) return v.src || '';
    const o = { src: v.src || '', alt: v.alt || '' };
    o.credit = v.credit || '';
    o.width = Number(v.width) || 0;
    o.height = Number(v.height) || 0;
    o.plain = Boolean(v.plain);
    return o;
  }
  if (field.type === 'toggle') return Boolean(value);
  return value == null ? '' : String(value);
}
