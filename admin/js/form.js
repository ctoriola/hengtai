// Builds an editing form from a schema (cms/schema.js). Edits mutate `data` in place and call onChange.
// Field paths match the server's validation messages, e.g. "advantage.cards[2].title".
import { h, clear, fill } from './ui.js';
import { emptyValue } from '../schema.js';

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
let uid = 0;
const nextId = () => `f${++uid}`;

export function buildForm(schema, data, ctx) {
  const root = h('div.f-root');
  const render = () => {
    clear(root);
    for (const [k, f] of Object.entries(schema.fields)) {
      root.append(renderField(f, data, k, k, ctx, { top: true }));
    }
    const first = root.querySelector(':scope > details:not([data-path="seo"])') || root.querySelector(':scope > details');
    if (first && !root.querySelector(':scope > details[open]')) first.open = true;
  };
  render();
  return {
    el: root,
    rerender: render,
    setErrors(problems) {
      root.querySelectorAll('.has-error').forEach((e) => e.classList.remove('has-error'));
      root.querySelectorAll('.err').forEach((e) => e.remove());
      const unplaced = [];
      for (const p of problems) {
        const i = p.indexOf(': ');
        const path = p.slice(0, i);
        const msg = p.slice(i + 2);
        const el = root.querySelector(`[data-path="${CSS.escape(path)}"]`);
        if (!el) { unplaced.push(p); continue; }
        el.classList.add('has-error');
        const slot = el.matches('details,.f-group') ? el.querySelector(':scope > .f-body, :scope > .list') || el : el;
        slot.append(h('p.err', msg));
        // open and flag every collapsed parent
        let a = el.parentElement;
        while (a && a !== root) {
          if (a.tagName === 'DETAILS') { a.open = true; a.classList.add('has-error'); }
          a = a.parentElement;
        }
      }
      return unplaced;
    },
    focusPath(path) {
      const el = root.querySelector(`[data-path="${CSS.escape(path)}"]`);
      if (!el) return;
      let a = el.parentElement;
      while (a && a !== root) { if (a.tagName === 'DETAILS') a.open = true; a = a.parentElement; }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => el.querySelector('input,textarea,select')?.focus({ preventScroll: true }), 300);
    },
  };
}

function renderField(field, parent, key, path, ctx, opts = {}) {
  switch (field.type) {
    case 'group': return renderGroup(field, parent, key, path, ctx, opts);
    case 'list': return renderList(field, parent, key, path, ctx);
    case 'image': return renderImage(field, parent, key, path, ctx);
    case 'file': return renderFile(field, parent, key, path, ctx);
    case 'toggle': return renderToggle(field, parent, key, path, ctx);
    default: return renderInput(field, parent, key, path, ctx, opts);
  }
}

function wrap(field, path, control, extra = {}) {
  const id = control.id || (control.id = nextId());
  const count = extra.count;
  return h('div.field', { dataset: { path } },
    field.label && !extra.noLabel && h('label', { for: id }, h('span', field.label, field.required ? ' *' : ''), count),
    control,
    field.help && h('p.help', field.help));
}

function counter(field, input) {
  if (!field.max || field.type === 'date' || field.type === 'select') return null;
  const c = h('span.count');
  const upd = () => {
    const n = input.value.length;
    c.textContent = n > field.max * 0.6 ? `${n}/${field.max}` : '';
    c.classList.toggle('is-over', n > field.max);
  };
  input.addEventListener('input', upd);
  upd();
  return c;
}

function renderInput(field, parent, key, path, ctx, opts = {}) {
  if (parent[key] == null) parent[key] = '';
  let input;
  if (field.type === 'textarea' || field.type === 'markdown') {
    input = h(`textarea${field.type === 'markdown' ? '.md' : ''}`, { rows: field.rows || (field.type === 'markdown' ? 18 : 3), spellcheck: 'true' });
    input.value = parent[key];
  } else if (field.type === 'select') {
    input = h('select', field.options.map((o) => h('option', { value: o }, o || 'None')));
    input.value = parent[key];
  } else {
    input = h('input', { type: { url: 'text', email: 'email', date: 'date' }[field.type] || 'text', autocomplete: 'off', spellcheck: field.type === 'text' ? 'true' : 'false' });
    input.value = parent[key];
    if (field.type === 'url') input.placeholder = 'https://… or /page.html';
  }
  const ev = field.type === 'select' || field.type === 'date' ? 'change' : 'input';
  input.addEventListener(ev, () => { parent[key] = input.value; opts.onInput?.(input.value); ctx.onChange(path); });
  const count = counter(field, input);
  if (field.type === 'markdown') {
    const el = wrap(field, path, input, { count });
    el.insertBefore(markdownTools(input, ctx, () => { parent[key] = input.value; ctx.onChange(path); }), input);
    return el;
  }
  return wrap(field, path, input, { count, noLabel: opts.noLabel });
}

function renderToggle(field, parent, key, path, ctx) {
  const input = h('input', { type: 'checkbox', checked: Boolean(parent[key]) });
  input.addEventListener('change', () => { parent[key] = input.checked; ctx.onChange(path); });
  return h('div.field', { dataset: { path } }, h('label.switch', input, h('span', field.label)), field.help && h('p.help', field.help));
}

function renderGroup(field, parent, key, path, ctx, opts) {
  if (parent[key] == null || typeof parent[key] !== 'object') parent[key] = emptyValue(field);
  const value = parent[key];
  const body = h(`div.f-body`);
  for (const [k, f] of Object.entries(field.fields)) body.append(renderField(f, value, k, `${path}.${k}`, ctx));
  const cls = `.f-group${field.inline ? '.f-inline' : ''}`;
  const title = [field.label, field.optional ? h('small', { style: { fontWeight: 400, opacity: 0.6, fontFamily: 'var(--body)', fontSize: '12px' } }, 'optional') : null];
  if (opts.top || field.collapsed) {
    return h(`details${cls}`, { dataset: { path }, open: false }, h('summary', title), body);
  }
  return h(`div${cls}`, { dataset: { path } }, h('div.f-legend', title), body);
}

function itemLabel(field, item, i) {
  if (item == null) return `Item ${i + 1}`;
  if (typeof item !== 'object') return oneLine(item) || `Item ${i + 1}`;
  const k = field.itemLabel;
  return oneLine((k && item[k]) || item.title || item.label || item.name || item.question) || `${field.of.label || 'Item'} ${i + 1}`;
}

function renderList(field, parent, key, path, ctx) {
  if (!Array.isArray(parent[key])) parent[key] = [];
  const arr = parent[key];
  const list = h('div.list');
  const scalar = field.of.type !== 'group' && field.of.type !== 'image';
  const openSet = new Set();

  const move = (i, d) => { const [x] = arr.splice(i, 1); arr.splice(i + d, 0, x); if (openSet.has(i)) { openSet.delete(i); openSet.add(i + d); } draw(); ctx.onChange(path); };
  const remove = (i) => { arr.splice(i, 1); openSet.clear(); draw(); ctx.onChange(path); };
  const ctrls = (i) => h('span.ctrls',
    h('button.icon-btn', { type: 'button', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, on: { click: (e) => { e.preventDefault(); move(i, -1); } } }, '↑'),
    h('button.icon-btn', { type: 'button', title: 'Move down', 'aria-label': 'Move down', disabled: i === arr.length - 1, on: { click: (e) => { e.preventDefault(); move(i, 1); } } }, '↓'),
    h('button.icon-btn', { type: 'button', title: 'Remove', 'aria-label': 'Remove', on: { click: (e) => { e.preventDefault(); remove(i); } } }, '×'));

  function draw() {
    clear(list);
    arr.forEach((item, i) => {
      const ip = `${path}[${i + 1}]`;
      if (scalar) {
        const holder = { v: item };
        const el = renderInput(field.of, holder, 'v', ip, { ...ctx, onChange: () => { arr[i] = holder.v; ctx.onChange(ip); } }, { noLabel: true });
        list.append(h('div.list-row', el, ctrls(i)));
        return;
      }
      const lbl = h('span.lbl', itemLabel(field, item, i));
      const itemCtx = { ...ctx, onChange: (p) => { lbl.textContent = itemLabel(field, arr[i], i); ctx.onChange(p); } };
      const body = h('div.f-body');
      if (field.of.type === 'group') {
        if (!item || typeof item !== 'object') arr[i] = emptyValue(field.of);
        for (const [k, f] of Object.entries(field.of.fields)) body.append(renderField(f, arr[i], k, `${ip}.${k}`, itemCtx));
      } else {
        body.append(renderField({ ...field.of, label: '' }, arr, i, ip, itemCtx));
      }
      const det = h('details.list-item', { dataset: { path: ip }, open: openSet.has(i) },
        h('summary', h('span.num', String(i + 1).padStart(2, '0')), lbl, ctrls(i)), body);
      det.addEventListener('toggle', () => (det.open ? openSet.add(i) : openSet.delete(i)));
      list.append(det);
    });
    const full = field.max && arr.length >= field.max;
    list.append(h('button.btn.btn--sm.list-add', { type: 'button', disabled: full, on: { click: () => {
      arr.push(emptyValue(field.of));
      openSet.add(arr.length - 1);
      draw();
      ctx.onChange(path);
      const last = list.querySelectorAll(':scope > .list-row, :scope > .list-item');
      last[last.length - 1]?.querySelector('input,textarea')?.focus();
    } } }, full ? `Limit of ${field.max} reached` : `+ Add ${(field.of.label || 'item').toLowerCase()}`));
  }
  draw();
  return h('div.field', { dataset: { path } },
    h('div.f-label', h('span', field.label), h('span.count', `${arr.length ? '' : 'Empty'}`)),
    field.help && h('p.help', field.help),
    list);
}

function renderImage(field, parent, key, path, ctx) {
  const bare = Boolean(field.bare);
  if (bare && typeof parent[key] !== 'string') parent[key] = parent[key]?.src || '';
  if (!bare && (parent[key] == null || typeof parent[key] !== 'object')) parent[key] = { src: typeof parent[key] === 'string' ? parent[key] : '', alt: '', credit: '', width: 0, height: 0, plain: false };
  const get = () => (bare ? parent[key] : parent[key].src);
  const thumb = h('button.img-field__thumb', { type: 'button', title: 'Choose from the media library' });
  const pathEl = h('div.img-field__path');
  const removeBtn = h('button.btn.btn--sm.btn--ghost', { type: 'button' }, 'Remove');
  const show = () => {
    const src = get();
    fill(thumb, src ? h('img', { src, alt: '', loading: 'lazy' }) : 'No image');
    pathEl.textContent = src || '';
    removeBtn.hidden = !src;
  };
  const choose = async () => {
    const item = await ctx.pickMedia({ kind: 'image' });
    if (!item) return;
    if (bare) parent[key] = item.src;
    else {
      Object.assign(parent[key], { src: item.src, width: item.width || 0, height: item.height || 0 });
      if (!parent[key].alt && item.alt) { parent[key].alt = item.alt; altInput.value = item.alt; }
    }
    show();
    ctx.onChange(path);
  };
  thumb.addEventListener('click', choose);
  removeBtn.addEventListener('click', () => {
    if (bare) parent[key] = ''; else Object.assign(parent[key], { src: '', width: 0, height: 0 });
    show(); ctx.onChange(path);
  });
  let altInput;
  const side = h('div.img-field__side', h('div.img-field__btns', h('button.btn.btn--sm', { type: 'button', on: { click: choose } }, 'Choose image'), removeBtn), pathEl);
  if (!bare) {
    const v = parent[key];
    if (!field.noAlt) {
      altInput = h('input', { type: 'text', placeholder: 'Describe the image for screen readers', maxlength: 250 });
      altInput.value = v.alt || '';
      altInput.addEventListener('input', () => { v.alt = altInput.value; ctx.onChange(path); });
      side.append(h('div.field', h('label', 'Image description (alt text)'), altInput));
    }
    const credit = h('input', { type: 'text', placeholder: 'e.g. NASA/JPL-Caltech', maxlength: 200 });
    credit.value = v.credit || '';
    credit.addEventListener('input', () => { v.credit = credit.value; ctx.onChange(path); });
    const plain = h('input', { type: 'checkbox', checked: Boolean(v.plain) });
    plain.addEventListener('change', () => { v.plain = plain.checked; ctx.onChange(path); });
    side.append(
      h('div.field', h('label', 'Credit'), credit),
      h('label.switch', plain, h('span', 'Keep original colours (no blue duotone)')),
    );
  }
  show();
  return h('div.field', { dataset: { path } },
    field.label && h('div.f-label', h('span', field.label, field.required ? ' *' : '')),
    h('div.img-field', thumb, side),
    field.help && h('p.help', field.help));
}

function renderFile(field, parent, key, path, ctx) {
  if (typeof parent[key] !== 'string') parent[key] = '';
  const input = h('input', { type: 'text', readOnly: true, placeholder: 'No file chosen' });
  input.value = parent[key];
  const kind = /pdf/.test(field.accept || '') ? 'document' : /video/.test(field.accept || '') ? 'video' : 'image';
  const set = (v) => { parent[key] = v; input.value = v; ctx.onChange(path); };
  return h('div.field', { dataset: { path } },
    h('label', field.label, field.required ? ' *' : ''),
    h('div', { style: { display: 'flex', gap: '6px' } }, input,
      h('button.btn.btn--sm', { type: 'button', on: { click: async () => { const item = await ctx.pickMedia({ kind }); if (item) set(item.src); } } }, 'Choose'),
      h('button.btn.btn--sm.btn--ghost', { type: 'button', on: { click: () => set('') } }, 'Clear')),
    field.help && h('p.help', field.help));
}

function markdownTools(ta, ctx, changed) {
  const wrapSel = (before, after = before, placeholder = 'text') => {
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const sel = value.slice(s, e) || placeholder;
    ta.setRangeText(before + sel + after, s, e, 'select');
    ta.setSelectionRange(s + before.length, s + before.length + sel.length);
    ta.focus(); changed();
  };
  const linePrefix = (prefix) => {
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const start = value.lastIndexOf('\n', s - 1) + 1;
    const block = value.slice(start, e).split('\n').map((l) => prefix + l).join('\n');
    ta.setRangeText(block, start, e, 'end');
    ta.focus(); changed();
  };
  const btn = (label, title, fn) => h('button', { type: 'button', title, 'aria-label': title, on: { click: fn } }, label);
  return h('div.md-tools',
    btn('H2', 'Heading', () => linePrefix('## ')),
    btn('H3', 'Sub-heading', () => linePrefix('### ')),
    btn(h('b', 'B'), 'Bold', () => wrapSel('**')),
    btn(h('i', 'I'), 'Italic', () => wrapSel('*')),
    btn('Link', 'Link', () => { const url = prompt('Link address (https://…)'); if (url) wrapSel('[', `](${url})`, 'link text'); }),
    btn('• List', 'Bulleted list', () => linePrefix('- ')),
    btn('1. List', 'Numbered list', () => linePrefix('1. ')),
    btn('“ Quote', 'Quote', () => linePrefix('> ')),
    btn('Image', 'Insert image from the media library', async () => {
      const item = await ctx.pickMedia({ kind: 'image' });
      if (!item) return;
      const alt = prompt('Describe the image (alt text)', item.alt || '') || '';
      const caption = prompt('Caption (optional)', '') || '';
      ta.setRangeText(`\n\n![${alt.replace(/[[\]]/g, '')}](${item.src}${caption ? ` "${caption.replace(/"/g, '')}"` : ''})\n\n`, ta.selectionStart, ta.selectionEnd, 'end');
      ta.focus(); changed();
    }));
}
