// Generic editor: schema form + live preview + publish + history + local draft safety net.
import { h, clear, fill, api, toast, toastError, modal, confirmDialog, ago, fullDate, debounce, clone } from './ui.js';
import { buildForm } from './form.js';
import { validate, clean } from '../schema.js';
import { pickMedia } from './media.js';

const DRAFT_PREFIX = 'hrt-draft:';

/**
 * opts: {
 *   schema, data, sha,                 current content and version
 *   save(data, sha, note) -> {sha, data, unchanged}
 *   preview(data) -> request body for /preview, or null for no preview
 *   historyPath                        content file path for history/restore
 *   draftKey                           localStorage key for unsaved work
 *   top(ctx)                           optional extra element above the fields (news slug etc.)
 *   extraValidate(data) -> problems[]
 *   actions                            optional extra buttons for the action bar
 *   onSaved(result), reload()          callbacks
 *   status                             app status refresh hook
 *   saveLabel
 * }
 */
export function createEditor(opts) {
  const state = { data: clone(opts.data), sha: opts.sha, baseline: JSON.stringify(clean(opts.schema, opts.data)), saving: false, viewing: null };
  const isDirty = () => JSON.stringify(clean(opts.schema, state.data)) !== state.baseline;

  // ---------- action bar ----------
  const stateEl = h('span.editor__state');
  const saveBtn = h('button.btn.btn--primary', { type: 'button', on: { click: () => publish() } }, opts.saveLabel || 'Publish changes');
  const discardBtn = h('button.btn.btn--ghost', { type: 'button', on: { click: () => discard() } }, 'Discard');
  const historyBtn = opts.historyPath ? h('button.btn', { type: 'button', on: { click: () => openHistory() } }, 'History') : null;
  const previewToggle = opts.preview ? h('button.btn.btn--ghost.only-sm', { type: 'button', on: { click: () => root.classList.toggle('hide-preview') } }, 'Preview') : null;
  const bar = h('div.editor__actions', stateEl, ...(opts.actions || []), historyBtn, discardBtn, saveBtn);
  const problemsEl = h('div.problems', { hidden: true });
  const draftNote = h('div', { hidden: true });
  const viewNote = h('div', { hidden: true });

  const refreshState = () => {
    const d = isDirty();
    stateEl.classList.toggle('is-dirty', d);
    stateEl.textContent = state.saving ? 'Publishing…' : d ? 'Unsaved changes' : opts.sha || state.sha ? 'All changes saved' : 'Not saved yet';
    discardBtn.hidden = !d;
    saveBtn.disabled = state.saving || (!d && Boolean(state.sha));
  };

  // ---------- form ----------
  const ctx = {
    onChange: () => { refreshState(); saveDraft(); schedulePreview(); if (!problemsEl.hidden) liveCheck(); },
    pickMedia,
  };
  let form = buildForm(opts.schema, state.data, ctx);
  const fields = h('div.editor__fields', draftNote, viewNote, problemsEl, opts.top ? opts.top(state, ctx) : null, form.el);
  const formCol = h('div.editor__form', bar, fields);

  // ---------- preview ----------
  let frame;
  let previewCol = null;
  let inflight;
  const previewStatus = h('span.preview-bar__status');
  if (opts.preview) {
    frame = h('iframe', { title: 'Live preview', sandbox: 'allow-same-origin allow-scripts' });
    const frameBox = h('div.preview-frame', frame);
    const sizeTabs = h('div.tabs',
      h('button.is-active', { type: 'button', on: { click: (e) => setSize(e, false) } }, 'Desktop'),
      h('button', { type: 'button', on: { click: (e) => setSize(e, true) } }, 'Mobile'));
    function setSize(e, mobile) {
      sizeTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b === e.currentTarget));
      frameBox.classList.toggle('is-mobile', mobile);
      frame._fit?.();
    }
    previewCol = h('div.editor__preview', h('div.preview-bar', h('b', 'Live preview'), sizeTabs, previewStatus), frameBox);
    frame._box = frameBox;
    // Desktop preview renders at a real desktop width, scaled to fit the pane
    const fit = () => {
      if (frameBox.classList.contains('is-mobile')) { frame.style.transform = ''; frame.style.height = ''; return; }
      // A realistic desktop viewport (1440 wide, 800 to 1000 tall) so full-height sections look as they do live
      const scale = Math.min(1, frameBox.clientWidth / 1440);
      const viewH = Math.max(800, Math.min(1000, frameBox.clientHeight / scale));
      frame.style.transform = `scale(${scale})`;
      frame.style.height = `${viewH}px`;
      frame.style.outline = viewH * scale < frameBox.clientHeight - 2 ? '1px solid #051230' : '';
    };
    new ResizeObserver(fit).observe(frameBox);
    frame._fit = fit;
  }
  async function renderPreview(data = state.data) {
    if (!opts.preview) return;
    inflight?.abort();
    inflight = new AbortController();
    frame._box.classList.add('is-loading');
    previewStatus.textContent = 'Updating…';
    try {
      const res = await api('POST', 'preview', opts.preview(clone(data)), { raw: true, signal: inflight.signal });
      const html = await res.text();
      let y = 0;
      try { y = frame.contentWindow?.scrollY || 0; } catch { /* ignore */ }
      frame.onload = () => { try { frame.contentWindow.scrollTo(0, y); } catch { /* ignore */ } };
      frame.srcdoc = html;
      previewStatus.textContent = state.viewing ? `Showing version from ${fullDate(state.viewing.date)}` : 'Up to date';
    } catch (e) {
      if (e.name !== 'AbortError') previewStatus.textContent = 'Preview unavailable: ' + e.message;
    } finally {
      frame._box.classList.remove('is-loading');
    }
  }
  const schedulePreview = debounce(() => renderPreview(), 450);

  // ---------- validation ----------
  function problems() {
    return [...validate(opts.schema, clean(opts.schema, state.data)), ...(opts.extraValidate ? opts.extraValidate(state.data) : [])];
  }
  function showProblems(list) {
    const unplaced = form.setErrors(list);
    if (!list.length) { problemsEl.hidden = true; return; }
    problemsEl.hidden = false;
    fill(problemsEl, 
      h('b', `${list.length} thing${list.length > 1 ? 's' : ''} to fix before publishing`),
      h('ul', list.slice(0, 12).map((p) => {
        const i = p.indexOf(': ');
        const path = p.slice(0, i);
        return h('li', h('a', { on: { click: () => form.focusPath(path) } }, readablePath(path)), ': ', p.slice(i + 2));
      })),
      unplaced.length > 12 ? h('p', `…and ${list.length - 12} more.`) : null,
    );
  }
  const liveCheck = debounce(() => showProblems(problems()), 300);

  // ---------- publish ----------
  async function publish() {
    if (state.saving) return;
    const list = problems();
    showProblems(list);
    if (list.length) { problemsEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const note = h('input.input', { type: 'text', maxlength: 120, placeholder: 'e.g. Updated MiniSAR range figure' });
    const go = async (close) => {
      close();
      state.saving = true; saveBtn.classList.add('is-busy'); refreshState();
      try {
        const res = await opts.save(clean(opts.schema, state.data), state.sha, note.value.trim());
        state.sha = res.sha;
        if (res.data) { state.data = res.data; }
        state.baseline = JSON.stringify(clean(opts.schema, state.data));
        clearDraft();
        toast(res.unchanged ? 'Nothing changed, so nothing was published.' : 'Published. The live site updates in about a minute.', 'ok');
        opts.status?.();
        opts.onSaved?.(res);
      } catch (e) {
        if (e.status === 409) conflict();
        else if (e.status === 422 && e.data?.problems) showProblems(e.data.problems);
        else toastError(e);
      } finally {
        state.saving = false; saveBtn.classList.remove('is-busy'); refreshState();
      }
    };
    const m = modal({
      title: 'Publish changes',
      body: [h('p', { style: { margin: 0 } }, 'This saves a new version and starts a site update. Every version is kept, so you can restore an earlier one from History.'),
        h('div.field', h('label', 'What changed? (optional)'), note, h('p.help', 'Shown in the history so others know what this version was.'))],
      actions: [{ label: 'Cancel' }, { label: 'Publish', class: 'btn--primary', onClick: go }],
    });
    note.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(m.close); });
  }

  function conflict() {
    modal({
      title: 'Someone else published first',
      body: [h('p', { style: { margin: 0 } }, 'This content was changed by someone else after you opened it. Your edits are kept on this device as a draft.'),
        h('p', { style: { margin: 0 } }, 'Load their latest version, then restore your draft from the note at the top and review it against theirs before publishing.')],
      actions: [{ label: 'Keep editing' }, { label: 'Load latest version', class: 'btn--primary', onClick: (close) => { close(); saveDraft.flush?.(); opts.reload?.(); } }],
    });
  }

  async function discard() {
    if (!(await confirmDialog('Discard changes?', 'Your unsaved edits will be lost.', { ok: 'Discard', danger: true }))) return;
    state.data = JSON.parse(state.baseline);
    clearDraft();
    rebuild();
  }

  function rebuild() {
    const fresh = buildForm(opts.schema, state.data, ctx);
    form.el.replaceWith(fresh.el);
    form = fresh;
    problemsEl.hidden = true;
    refreshState();
    renderPreview();
  }

  // ---------- local drafts ----------
  const draftKey = opts.draftKey ? DRAFT_PREFIX + opts.draftKey : null;
  const saveDraft = debounce(() => {
    if (!draftKey) return;
    try {
      if (isDirty()) localStorage.setItem(draftKey, JSON.stringify({ data: state.data, sha: state.sha, at: Date.now() }));
      else localStorage.removeItem(draftKey);
    } catch { /* storage full or blocked */ }
  }, 800);
  function clearDraft() { saveDraft.cancel(); if (draftKey) localStorage.removeItem(draftKey); draftNote.hidden = true; }
  function offerDraft() {
    if (!draftKey) return;
    let d;
    try { d = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { d = null; }
    if (!d || JSON.stringify(clean(opts.schema, d.data)) === state.baseline) return;
    const stale = d.sha !== state.sha;
    draftNote.hidden = false;
    fill(draftNote, h('div.restore-note',
      h('span', { style: { flex: 1 } }, `You have unsaved changes from ${ago(d.at)} on this device.`, stale ? ' The published version has changed since then, so review carefully.' : ''),
      h('button.btn.btn--sm.btn--primary', { type: 'button', on: { click: () => { state.data = d.data; draftNote.hidden = true; rebuild(); } } }, 'Restore them'),
      h('button.btn.btn--sm.btn--ghost', { type: 'button', on: { click: () => clearDraft() } }, 'Discard')));
  }

  // ---------- history ----------
  async function openHistory() {
    const body = h('div.drawer__body', h('div.loading', 'Loading history'));
    const drawer = h('aside.drawer', { 'aria-label': 'Version history' },
      h('div.modal__head', h('h2', 'Version history'), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', on: { click: () => close() } }, '×')), body);
    const close = () => { drawer.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', esc);
    document.body.append(drawer);
    try {
      const { items } = await api('GET', `history?path=${encodeURIComponent(opts.historyPath)}`);
      clear(body);
      if (!items.length) { body.append(h('p', { style: { padding: '18px' } }, 'No earlier versions yet.')); return; }
      items.forEach((v, i) => {
        body.append(h(`div.version${i === 0 ? '.is-current' : ''}`,
          h('div.version__top', h('b', v.author), h('span', { title: fullDate(v.date) }, ago(v.date))),
          h('div.version__msg', v.message),
          i === 0 ? h('small', 'Live version') : h('div.version__btns',
            h('button.btn.btn--sm', { type: 'button', on: { click: () => view(v) } }, 'Preview'),
            h('button.btn.btn--sm', { type: 'button', on: { click: () => load(v, close) } }, 'Load into editor'),
            h('button.btn.btn--sm.btn--primary', { type: 'button', on: { click: () => restoreNow(v, close) } }, 'Restore'))));
      });
    } catch (e) {
      fill(body, h('p', { style: { padding: '18px' } }, e.message));
    }
  }
  async function fetchVersion(v) {
    return (await api('GET', `version?path=${encodeURIComponent(opts.historyPath)}&ref=${v.sha}`)).data;
  }
  async function view(v) {
    try {
      const data = await fetchVersion(v);
      state.viewing = v;
      viewNote.hidden = false;
      fill(viewNote, h('div.restore-note',
        h('span', { style: { flex: 1 } }, `The preview shows the version from ${fullDate(v.date)} by ${v.author}. Your form is unchanged.`),
        h('button.btn.btn--sm', { type: 'button', on: { click: () => { state.viewing = null; viewNote.hidden = true; renderPreview(); } } }, 'Back to my version')));
      renderPreview(data);
    } catch (e) { toastError(e); }
  }
  async function load(v, close) {
    try {
      state.data = await fetchVersion(v);
      state.viewing = null; viewNote.hidden = true;
      close(); rebuild();
      toast('Earlier version loaded. Review it, then publish to make it live.');
    } catch (e) { toastError(e); }
  }
  async function restoreNow(v, close) {
    if (isDirty() && !(await confirmDialog('Restore this version?', 'Your unsaved changes will be replaced.', { ok: 'Restore', danger: true }))) return;
    if (!isDirty() && !(await confirmDialog('Restore this version?', `The version from ${fullDate(v.date)} becomes the live version. The current version stays in the history.`, { ok: 'Restore' }))) return;
    try {
      const res = await api('POST', 'restore', { path: opts.historyPath, ref: v.sha, sha: state.sha });
      state.sha = res.sha; state.data = res.data;
      state.baseline = JSON.stringify(clean(opts.schema, state.data));
      clearDraft(); close(); rebuild();
      toast('Version restored. The live site updates in about a minute.', 'ok');
      opts.status?.();
    } catch (e) { e.status === 409 ? conflict() : toastError(e); }
  }

  // ---------- mount ----------
  const root = h(`div.editor${opts.preview ? '' : '.editor--solo'}`, formCol, previewCol);
  if (previewToggle) bar.prepend(previewToggle);
  const key = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); publish(); } };
  document.addEventListener('keydown', key);
  refreshState();
  offerDraft();
  renderPreview();

  return {
    el: root,
    isDirty,
    state,
    markClean: () => { state.baseline = JSON.stringify(clean(opts.schema, state.data)); clearDraft(); refreshState(); },
    refresh: () => { refreshState(); renderPreview(); },
    destroy: () => { document.removeEventListener('keydown', key); saveDraft.cancel(); inflight?.abort(); if (draftKey && isDirty()) try { localStorage.setItem(draftKey, JSON.stringify({ data: state.data, sha: state.sha, at: Date.now() })); } catch { /* ignore */ } },
  };
}

function readablePath(path) {
  return path.replace(/\[(\d+)\]/g, ' $1').split('.').map((s) => s.replace(/([a-z])([A-Z])/g, '$1 $2')).join(' › ');
}
