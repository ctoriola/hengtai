// Loads all site content from disk (build) or from a supplied file map (CMS preview / GitHub)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from './render.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadContent(root = ROOT) {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
  const site = read('content/site.json');
  const pages = {};
  for (const key of Object.keys(PAGES)) pages[key] = read(`content/pages/${key}.json`);
  const dir = path.join(root, 'content/news');
  const news = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ slug: f.replace(/\.json$/, ''), ...read(`content/news/${f}`) }))
    : [];
  return { site, pages, news };
}
