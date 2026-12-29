// Media library page and picker. Images are resized in the browser (max 2400 px, WebP) before upload.
import { h, clear, fill, api, upload, toast, toastError, modal, confirmDialog, bytes } from './ui.js';

const MAX_EDGE = 2400;
let cache = null; // { items, maxUpload, at }

export async function loadMedia(force = false) {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache;
  const r = await api('GET', 'media');
  cache = { ...r, at: Date.now() };
  return cache;
}
const remember = (item) => { if (cache) cache.items.unshift(item); };

/** Resize/convert images to WebP in the browser; other files pass through. */
async function prepare(file) {
  const type = file.type || '';
  if (/heic|heif/i.test(type) || /\.hei[cf]$/i.test(file.name)) throw new Error(`${file.name}: iPhone HEIC photos are not supported by browsers. Export as JPG first.`);
  if (type === 'image/svg+xml') throw new Error(`${file.name}: SVG files are not allowed for security reasons. Use PNG or WebP.`);
  if (!/^image\/(jpeg|png|webp)$/.test(type)) return { blob: file, name: file.name };
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && type === 'image/webp') return { blob: file, name: file.name };
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.84));
    if (blob && blob.type === 'image/webp' && (blob.size < file.size || scale < 1)) return { blob, name: file.name.replace(/\.[^.]+$/, '') + '.webp' };
  } catch { /* fall back to the original file */ }
  return { blob: file, name: file.name };
}

/** Upload a list of files with a progress row each. Returns uploaded items. */
async function uploadFiles(files, rowsEl) {
  const { maxUpload } = await loadMedia();
  const done = [];
  for (const file of files) {
    const bar = h('progress', { max: 1, value: 0 });
    const row = h('div.upload-row', h('span', file.name), bar);
    rowsEl.append(row);
    try {
      const { blob, name } = await prepare(file);
      if (blob.size > maxUpload) throw new Error(`${file.name} is ${bytes(blob.size)}. The limit is ${bytes(maxUpload)}; compress it first.`);
      const item = await upload(blob, name, (p) => { bar.value = p; });
      remember(item);
      done.push(item);
      row.remove();
    } catch (e) {
      row.replaceChildren(h('span', { style: { color: 'var(--danger)' } }, e.message), h('button.icon-btn', { type: 'button', on: { click: () => row.remove() } }, '×'));
    }
  }
  if (done.length) toast(`${done.length} file${done.length > 1 ? 's' : ''} uploaded.`, 'ok');
  return done;
}

function dropZone(onFiles, accept = 'image/*,application/pdf,video/mp4,video/webm') {
  const input = h('input', { type: 'file', multiple: true, accept, hidden: true, on: { change: () => { onFiles([...input.files]); input.value = ''; } } });
  const zone = h('div.drop', input,
    h('b', 'Drag files here'),
    h('p', 'JPG, PNG, WebP, PDF or MP4. Photos are resized for the web automatically.'),
    h('button.btn.btn--sm', { type: 'button', on: { click: () => input.click() } }, 'Choose files'));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('is-over'); onFiles([...e.dataTransfer.files]); });
  return zone;
}

function tile(item, onClick) {
  const media = item.kind === 'image'
    ? h('img', { src: item.src, alt: '', loading: 'lazy' })
    : h('span.doc', item.kind === 'document' ? 'PDF' : item.kind === 'video' ? 'Video' : 'File');
  return h('button.media-item', { type: 'button', title: item.src, on: { click: () => onClick(item) } },
    item.uploaded ? h('span.tag', 'Upload') : null,
    h('div.media-item__img', media),
    h('div.media-item__meta', h('b', item.name), h('span', `${bytes(item.size)} · ${item.folder}`)));
}

const FILTERS = [['all', 'All'], ['uploads', 'Uploads'], ['image', 'Images'], ['document', 'Documents'], ['video', 'Video']];
function filterBar(state, redraw) {
  const search = h('input.search', { type: 'search', placeholder: 'Search by file name', value: state.q || '', on: { input: () => { state.q = search.value.toLowerCase(); redraw(); } } });
  const tabs = h('div.tabs', FILTERS.filter(([k]) => !state.lockKind || k === state.lockKind || k === 'uploads').map(([k, label]) =>
    h(`button${state.filter === k ? '.is-active' : ''}`, { type: 'button', on: { click: () => { state.filter = k; tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.textContent === label)); redraw(); } } }, label)));
  return h('div.toolbar', tabs, search);
}
const applyFilter = (items, s) => items.filter((i) =>
  (s.lockKind ? i.kind === s.lockKind : true) &&
  (s.filter === 'all' || (s.filter === 'uploads' ? i.uploaded : i.kind === s.filter)) &&
  (!s.q || i.name.toLowerCase().includes(s.q)));

async function dims(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = src;
  });
}

/** Modal picker. Resolves with { src, width, height, kind } or null. */
export function pickMedia({ kind = 'image' } = {}) {
  return new Promise((resolve) => {
    const s = { filter: kind === 'image' ? 'all' : kind, lockKind: kind, q: '' };
    const grid = h('div.media-grid', h('div.loading', 'Loading media'));
    const rows = h('div.uploads');
    let items = [];
    let picked = false;
    const choose = async (item, close) => {
      picked = true;
      const d = item.kind === 'image' && !item.width ? await dims(item.src) : {};
      close({ ...item, ...d });
    };
    let m;
    const draw = () => {
      const list = applyFilter(items, s);
      fill(grid, list.length ? list.map((i) => tile(i, (it) => choose(it, m.close))) : h('p', 'No files match.'));
    };
    const accept = kind === 'image' ? 'image/*' : kind === 'document' ? 'application/pdf' : 'video/mp4,video/webm';
    m = modal({
      title: kind === 'image' ? 'Choose an image' : kind === 'document' ? 'Choose a document' : 'Choose a video',
      wide: true,
      body: [dropZone(async (files) => { const up = (await uploadFiles(files, rows)).filter((i) => i.kind === kind); if (up.length === 1) choose(up[0], m.close); else { items = (await loadMedia()).items; draw(); } }, accept), rows, filterBar(s, draw), grid],
      onClose: (v) => resolve(picked ? v : null),
    });
    loadMedia().then((r) => { items = r.items; draw(); }).catch((e) => { fill(grid, h('p', e.message)); });
  });
}

/** Full media library page */
export function mediaPage(setTitle) {
  setTitle('Media library');
  const s = { filter: 'all', q: '' };
  const grid = h('div.media-grid', h('div.loading', 'Loading media'));
  const rows = h('div.uploads');
  const count = h('p');
  let items = [];
  const draw = () => {
    const list = applyFilter(items, s);
    count.textContent = `${list.length} of ${items.length} files. Files uploaded here are saved to the website's repository; anyone can open them once used on the site.`;
    fill(grid, list.length ? list.map((i) => tile(i, details)) : h('p', 'No files match.'));
  };
  async function details(item) {
    const usedEl = h('dd', 'Checking…');
    const d = item.kind === 'image' ? await dims(item.src) : null;
    const preview = item.kind === 'image' ? h('img', { src: item.src, alt: '' }) : item.kind === 'video' ? h('video', { src: item.src, controls: true, style: { maxWidth: '100%' } }) : h('a.btn', { href: item.src, target: '_blank', rel: 'noopener' }, 'Open PDF');
    const copy = h('button.btn.btn--sm', { type: 'button', on: { click: async () => { await navigator.clipboard.writeText(location.origin + item.src); toast('Link copied.'); } } }, 'Copy link');
    const del = item.uploaded ? h('button.btn.btn--sm.btn--danger', { type: 'button', on: { click: async () => {
      if (!(await confirmDialog('Delete this file?', `${item.name} will be removed from the website. It stays in the repository history.`, { ok: 'Delete', danger: true }))) return;
      try {
        await api('DELETE', `media?src=${encodeURIComponent(item.src)}`);
        items = items.filter((i) => i.src !== item.src);
        if (cache) cache.items = items;
        m.close(); draw(); toast('File deleted.', 'ok');
      } catch (e) { toastError(e); }
    } } }, 'Delete') : null;
    const m = modal({
      title: item.name, wide: true,
      body: h('div.detail', h('div.detail__img', preview), h('div.detail__info',
        h('dl', h('dt', 'Path'), h('dd', item.src), h('dt', 'Size'), h('dd', bytes(item.size)),
          d ? [h('dt', 'Dimensions'), h('dd', `${d.width} × ${d.height} px`)] : null,
          h('dt', 'Used on'), usedEl),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, copy, h('a.btn.btn--sm', { href: item.src, target: '_blank', rel: 'noopener' }, 'Open'), del),
        !item.uploaded ? h('p.help', 'This file is part of the original site design, so it cannot be deleted here.') : null)),
    });
    api('GET', `media/usage?src=${encodeURIComponent(item.src)}`).then((r) => { usedEl.textContent = r.usedOn.length ? r.usedOn.join(', ') : 'Not used in any content'; }).catch(() => { usedEl.textContent = 'Unknown'; });
  }
  const el = h('div.page',
    h('div.head', h('div', h('p.eyebrow', 'Library'), h('h1', 'Media'), count)),
    h('div.grid', { style: { marginBottom: '18px' } }, dropZone(async (files) => { await uploadFiles(files, rows); items = (await loadMedia()).items; draw(); }), rows),
    filterBar(s, draw), grid);
  loadMedia(true).then((r) => { items = r.items; draw(); }).catch((e) => fill(grid, h('p', e.message)));
  return { el };
}
