// Public contact form endpoint: POST /api/enquiry
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { json, errorResponse, readBytes, HttpError } from './http.js';
import { submit } from './enquiries.js';

let siteCache;
async function siteSettings() {
  if (!siteCache) {
    try {
      siteCache = (await import('./bundle.gen.js')).site;
    } catch {
      try {
        siteCache = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../content/site.json'), 'utf8'));
      } catch { siteCache = {}; }
    }
  }
  return siteCache;
}

export async function handleEnquiry(request) {
  const type = request.headers.get('content-type') || '';
  const isForm = type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data');
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    let input;
    if (type.includes('application/json')) input = JSON.parse((await readBytes(request, 50_000)).toString('utf8') || '{}');
    else if (isForm) input = Object.fromEntries(await request.formData());
    else throw new HttpError(415, 'Unsupported form encoding');
    const result = await submit(request, input, await siteSettings());
    // Browsers without JavaScript post the form directly: send them back to the page.
    if (isForm) return new Response(null, { status: 303, headers: { location: '/contact.html?sent=1#enquiry' } });
    return json({ ok: true, id: result.ignored ? undefined : result.id });
  } catch (err) {
    if (isForm) return new Response(null, { status: 303, headers: { location: '/contact.html?error=1#enquiry' } });
    return errorResponse(err);
  }
}
