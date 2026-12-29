#!/usr/bin/env node
// Local development: serves dist/ and the API on http://localhost:3000, rebuilding when files change.
// Without GitHub/Redis/Resend settings it uses the local git repo, memory storage and prints emails to the terminal.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../lib/content.js';

const PORT = Number(process.env.PORT || 3000);
const DIST = path.join(ROOT, 'dist');
process.env.CMS_OWNER_EMAILS ||= 'owner@example.com';
process.env.CMS_PUBLIC_URL ||= `http://localhost:${PORT}`;

function build() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], { stdio: 'inherit', env: process.env });
  return r.status === 0;
}
if (!build()) process.exit(1);
const { handle } = await import('../lib/server/router.js');
const { handleEnquiry } = await import('../lib/server/enquiry-handler.js');

let timer;
for (const dir of ['content', 'src', 'assets', 'admin', 'cms']) {
  fs.watch(path.join(ROOT, dir), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(build, 250);
  });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.zip': 'application/zip' };

async function toRequest(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
}

async function send(res, response) {
  const headers = {};
  response.headers.forEach((v, k) => { headers[k] = v; });
  const setCookie = response.headers.getSetCookie?.();
  if (setCookie?.length) headers['set-cookie'] = setCookie;
  res.writeHead(response.status, headers);
  res.end(Buffer.from(await response.arrayBuffer()));
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/cms')) return send(res, await handle(await toRequest(req)));
    if (url.pathname === '/api/enquiry') return send(res, await handleEnquiry(await toRequest(req)));
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    let file = path.join(DIST, p);
    if (!file.startsWith(DIST)) { res.writeHead(400); return res.end(); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (fs.existsSync(file + '.html')) file += '.html';
      else { res.writeHead(404, { 'content-type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(DIST, '404.html'))); }
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    res.writeHead(500); res.end('Server error');
  }
}).listen(PORT, () => {
  console.log(`\n  Site:   http://localhost:${PORT}/\n  Editor: http://localhost:${PORT}/admin/  (sign in as ${process.env.CMS_OWNER_EMAILS.split(',')[0]}; the link prints here)\n`);
});
