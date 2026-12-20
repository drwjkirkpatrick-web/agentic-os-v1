/* ARCHIVE — FILE MANAGER (task 02)
   LOCATIONS · DIRECTORY · INSPECT. All filesystem calls go through AOSBridge.fs,
   so the browser VFS and the Electron disk behave alike. */
(function () {
  'use strict';
  const { el, clear, toast } = AOSUI;
  const F = AOSFmt, Store = AOSStore;
  const PREVIEW_MAX = 3500;
  const IMAGE_EXT = { png: 1, jpg: 1, jpeg: 1, webp: 1, gif: 1, svg: 1 };
  const BASE_LOCS = [
    { path: '~', label: 'HOME' }, { path: '~/notes', label: 'NOTES' }, { path: '~/logs', label: 'LOGS' },
    { path: '~/projects', label: 'PROJECTS' }, { path: '~/documents', label: 'DOCUMENTS' }, { path: '~/pictures', label: 'PICTURES' }
  ];
  const LOC_COLORS = ['frame', 'primary', 'data', 'data3', 'nav', 'nav2', 'frame2'];

  let R = {}, state = null, mounted = false, loadSeq = 0, previewSeq = 0;

  /* ── helpers ────────────────────────────────────────────────────────────── */
  function normPath(raw, base) {
    let p = String(raw == null ? '' : raw).trim();
    if (!p) return base || '~';
    if (!(p === '~' || p.startsWith('~/') || p.startsWith('/'))) p = ((base || '~').replace(/\/+$/, '') || '~') + '/' + p;
    const tilde = p === '~' || p.startsWith('~/');
    const out = [];
    (tilde ? p.replace(/^~\/?/, '') : p.replace(/^\/+/, '')).split('/').forEach(function (seg) {
      if (!seg || seg === '.') return;
      if (seg === '..') out.pop(); else out.push(seg);
    });
    return tilde ? ('~' + (out.length ? '/' + out.join('/') : '')) : ('/' + out.join('/'));
  }
  function parentOf(p) {
    p = normPath(p, '~');
    if (p === '~' || p === '/') return p;
    const i = p.lastIndexOf('/');
    return i <= 0 ? (p.charAt(0) === '~' ? '~' : '/') : p.slice(0, i);
  }
  function extOf(name) { const s = String(name || ''), i = s.lastIndexOf('.'); return i > 0 ? s.slice(i + 1).toLowerCase() : ''; }
  function isImage(name) { return !!IMAGE_EXT[extOf(name)]; }
  function fmtDate(ts, opts) {
    const t = Number(ts) || 0;
    if (!t) return '—';
    const d = new Date(t);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', opts).toUpperCase();
  }
  function shortDate(ts) { return fmtDate(ts, { day: '2-digit', month: 'short', year: '2-digit' }); }
  function fullDate(ts) {
    const t = Number(ts) || 0;
    if (!t) return '—';
    const d = new Date(t);
    return isNaN(d.getTime()) ? '—' : fmtDate(t, { day: '2-digit', month: 'short', year: 'numeric' }) + ' · ' + F.hmStr(d);
  }
  function locationList() { const list = BASE_LOCS.slice(); if (AOSBridge.isElectron) list.push({ path: '/tmp', label: 'TEMP' }); return list; }
  function makePanel(title, cls, right) {
    const rightEl = el('span', { class: 'ph-r', text: right || '' });
    return { p: el('section', { class: 'panel ' + cls }, el('header', { class: 'panel-h' }, el('span', { text: title }), rightEl)), rightEl: rightEl };
  }
  function kvRow(k, v) {
    return el('div', { class: 'kv' }, el('span', { class: 'kk', text: k }), el('span', { class: 'vv', text: v == null ? '—' : String(v) }));
  }

  /* ── LOCATIONS panel ────────────────────────────────────────────────────── */
  function buildLocations() {
    const h = makePanel('LOCATIONS', 'primary', 'BOOKMARKS');
    const b = el('div', { class: 'panel-b fl-loc-body' });
    const list = el('div', { class: 'fl-locs' });
    R.locBtns = [];
    locationList().forEach(function (loc, i) {
      const btn = el('button', {
        class: 'btn sm wide fl-loc ' + LOC_COLORS[i % LOC_COLORS.length], type: 'button', title: 'OPEN ' + loc.path,
        on: { click: function () { load(loc.path, {}); } }
      }, el('span', { class: 'fl-loc-name', text: loc.label }), el('span', { class: 'fl-loc-path', text: loc.path }));
      R.locBtns.push({ path: loc.path, btn: btn }); list.appendChild(btn);
    });
    b.appendChild(list);
    b.appendChild(el('div', { class: 'fl-sec' }, el('span', { class: 'k', text: 'OPEN PATH' })));
    R.pathInput = el('input', {
      class: 'inp sm fl-path-input', type: 'text', value: state.path, placeholder: 'PATH — E.G. ~/NOTES',
      spellcheck: 'false', autocomplete: 'off', attrs: { 'aria-label': 'Path to open' },
      on: { keydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); goPath(); } } }
    });
    b.appendChild(R.pathInput);
    R.upBtn = el('button', { class: 'btn sm ghost', type: 'button', text: 'UP', title: 'PARENT DIRECTORY', on: { click: goUp } });
    b.appendChild(el('div', { class: 'row gap6 fl-go-row' },
      el('button', { class: 'btn sm data grow', type: 'button', text: 'GO', on: { click: goPath } }), R.upBtn));
    R.curPath = el('span', { class: 'fl-cur-v', text: state.path });
    b.appendChild(el('div', { class: 'fl-cur' }, el('span', { class: 'k', text: 'CURRENT PATH' }), R.curPath));
    b.appendChild(el('div', { class: 'fl-mode' }, el('span', { class: 'k', text: 'BRIDGE' }),
      el('span', { class: 'fl-mode-v', text: AOSBridge.simulated ? 'SIMULATED VFS' : 'LOCAL DISK' })));
    h.p.appendChild(b);
    return h.p;
  }
  function goPath() {
    if (!R.pathInput) return;
    const raw = String(R.pathInput.value || '').trim();
    if (!raw) { R.pathInput.value = state.path; toast('ENTER A PATH TO OPEN', 'warn'); return; }
    load(raw, {});
  }
  function goUp() { const up = parentOf(state.path); if (up !== state.path) load(up, {}); }

  /* ── DIRECTORY panel ────────────────────────────────────────────────────── */
  function buildDirectory() {
    const h = makePanel('DIRECTORY', 'data', '—');
    R.dirCount = h.rightEl;
    const body = el('div', { class: 'panel-b fl-dir-body' });
    R.dirPath = el('span', { class: 'fl-dir-path trunc', text: state.path, title: state.path });
    R.refreshBtn = el('button', {
      class: 'btn xs ghost fl-refresh', type: 'button', text: 'REFRESH ⟳', title: 'REFRESH DIRECTORY',
      on: { click: function () { load(state.path, { keepSelection: true }); } }
    });
    body.appendChild(el('div', { class: 'fl-dir-bar' }, R.dirPath,
      AOSBridge.simulated ? el('span', { class: 'tag ghost fl-sim', text: 'SIMULATED', title: 'VIRTUAL FILE SYSTEM IN LOCALSTORAGE' }) : null,
      R.refreshBtn));
    R.err = el('div', { class: 'fl-err', role: 'alert', hidden: true });
    body.appendChild(R.err);
    R.tbody = el('tbody');
    R.dirScroll = el('div', { class: 'fl-dir-scroll' }, el('table', { class: 'tbl fl-tbl' },
      el('thead', {}, el('tr', {},
        el('th', { class: 'fl-th-mk', attrs: { 'aria-label': 'KIND' } }), el('th', { text: 'NAME' }),
        el('th', { class: 'num', text: 'SIZE' }), el('th', { class: 'num', text: 'MODIFIED' }))),
      R.tbody));
    body.appendChild(R.dirScroll);
    h.p.appendChild(body);
    return h.p;
  }
  function renderDir() {
    if (!R.tbody) return;
    clear(R.tbody);
    R.rows = [];
    const entries = state.entries || [];
    if (!entries.length) {
      const msg = state.loading ? 'READING DIRECTORY…' : (state.error ? 'DIRECTORY UNAVAILABLE' : 'DIRECTORY EMPTY');
      R.tbody.appendChild(el('tr', { class: 'fl-empty-row' }, el('td', { colspan: '4' }, el('div', { class: 'fl-empty', text: msg }))));
      return;
    }
    const selPath = state.selected ? state.selected.path : null;
    entries.forEach(function (entry) {
      const selected = entry.path === selPath;
      const tr = el('tr', {
        class: 'fl-row' + (entry.dir ? ' is-dir' : '') + (selected ? ' sel' : ' click'), tabindex: '0', title: entry.path,
        attrs: { 'aria-selected': selected ? 'true' : 'false' },
        on: {
          click: function () { onRowClick(entry); },
          dblclick: function (ev) { if (entry.dir) return; if (ev && ev.preventDefault) ev.preventDefault(); openEntry(entry); },
          keydown: function (ev) { onRowKey(entry, ev); }
        }
      },
        el('td', { class: 'fl-mk ' + (entry.dir ? 'dir' : 'file'), text: entry.dir ? '▸' : '·', attrs: { 'aria-label': entry.dir ? 'DIRECTORY' : 'FILE' } }),
        el('td', { class: 'fl-name', text: entry.name }),
        el('td', { class: 'num fl-size', text: entry.dir ? '—' : F.fmtBytes(entry.size) }),
        el('td', { class: 'num fl-mtime', text: shortDate(entry.mtime) }));
      R.rows.push({ path: entry.path, tr: tr });
      R.tbody.appendChild(tr);
    });
  }
  function updateRowSelection() {
    const selPath = state.selected ? state.selected.path : null;
    (R.rows || []).forEach(function (row) {
      const sel = row.path === selPath;
      row.tr.classList.toggle('sel', sel);
      row.tr.classList.toggle('click', !sel);
      row.tr.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
  }
  function onRowClick(entry) { if (entry.dir) load(entry.path, {}); else selectEntry(entry); }
  function onRowKey(entry, ev) {
    if (!ev) return;
    if (ev.key === 'Enter') { ev.preventDefault(); if (entry.dir) load(entry.path, {}); else openEntry(entry); }
    else if (ev.key === ' ') { ev.preventDefault(); if (!entry.dir) selectEntry(entry); }
  }
  function selectEntry(entry) {
    if (!entry || entry.dir) return;
    const same = state.selected && state.selected.path === entry.path;
    state.selected = entry;
    if (same && state.preview && state.preview.path === entry.path && state.preview.status !== 'error') { updateRowSelection(); return; }
    updateRowSelection();
    loadPreview(entry);
  }
  function openEntry(entry) {
    if (!entry) return;
    if (entry.dir) { load(entry.path, {}); return; }
    if (isImage(entry.name)) openInImager(entry.path); else openInLog(entry.path);
  }
  function openInLog(path) { Store.set('writer.openPath', path); AOSUI.log('ARCHIVE → LOG · ' + path, 'info'); AOSTasks.show('writer'); }
  function openInImager(path) { Store.set('imager.openPath', path); AOSUI.log('ARCHIVE → IMAGER · ' + path, 'info'); AOSTasks.show('imager'); }

  /* ── INSPECT panel ──────────────────────────────────────────────────────── */
  function buildInspect() {
    const h = makePanel('INSPECT', 'nav2', 'ENTRY');
    h.p.classList.add('fl-inspect-panel');
    R.inspectBody = el('div', { class: 'panel-b fl-inspect' });
    h.p.appendChild(R.inspectBody);
    return h.p;
  }
  function describeType(entry, preview) {
    if (entry.dir) return 'DIRECTORY';
    const ext = extOf(entry.name);
    if (IMAGE_EXT[ext]) return 'IMAGE · ' + ext.toUpperCase();
    if (preview && preview.status === 'ok') return 'TEXT' + (ext ? ' · ' + ext.toUpperCase() : '');
    if (preview && preview.status === 'binary') return 'BINARY' + (ext ? ' · ' + ext.toUpperCase() : '');
    return ext ? ext.toUpperCase() + ' FILE' : 'FILE';
  }
  function renderInspect() {
    if (!R.inspectBody) return;
    const body = R.inspectBody, entry = state.selected;
    const shownKey = entry ? entry.path : null, same = R.inspectShown === shownKey, prevScroll = body.scrollTop;
    clear(body);
    R.inspectShown = shownKey;
    if (!entry) {
      body.appendChild(el('div', { class: 'fl-empty-insp' },
        el('div', { class: 'fl-empty-glyph', text: '≡', attrs: { 'aria-hidden': 'true' } }),
        el('div', { class: 'fl-empty-t', text: 'NO ENTRY SELECTED' }),
        el('div', { class: 'hint', text: 'CHOOSE A FILE IN THE DIRECTORY TO INSPECT IT. DOUBLE-CLICK TO OPEN.' })));
      body.scrollTop = 0;
      return;
    }
    const preview = state.preview && state.preview.path === entry.path ? state.preview : null;
    const status = preview ? preview.status : (entry.dir ? 'dir' : 'loading');
    const isImg = isImage(entry.name);
    const size = preview && typeof preview.size === 'number' ? preview.size : entry.size;
    const mtime = preview && preview.mtime ? preview.mtime : entry.mtime;
    body.appendChild(el('div', { class: 'fl-details' },
      kvRow('NAME', entry.name), kvRow('TYPE', describeType(entry, preview)), kvRow('PATH', entry.path),
      kvRow('SIZE', entry.dir ? '—' : F.fmtBytes(size)), kvRow('MODIFIED', fullDate(mtime))));

    const actions = el('div', { class: 'fl-actions' });
    if (entry.dir) actions.appendChild(el('button', { class: 'btn sm data3 wide', type: 'button', text: 'OPEN DIRECTORY', on: { click: function () { load(entry.path, {}); } } }));
    else if (isImg) actions.appendChild(el('button', { class: 'btn sm primary wide', type: 'button', text: 'OPEN IN IMAGER', on: { click: function () { openInImager(entry.path); } } }));
    else if (status === 'ok') actions.appendChild(el('button', { class: 'btn sm primary wide', type: 'button', text: 'OPEN IN LOG', on: { click: function () { openInLog(entry.path); } } }));
    if (actions.firstChild) body.appendChild(actions);

    const SUB = { loading: 'READING…', image: 'IMAGE', binary: 'BINARY', error: 'UNAVAILABLE', dir: '—' };
    const subRight = status === 'ok' ? (preview.truncated ? 'FIRST ' + PREVIEW_MAX + ' CHARS' : (preview.chars || 0) + ' CHARS') : (SUB[status] || '—');
    body.appendChild(el('div', { class: 'fl-sub' }, el('span', { class: 'k', text: 'CONTENT PREVIEW' }), el('span', { class: 'fl-sub-r', text: subRight })));

    const NOTES = {
      loading: 'READING FILE…', image: 'IMAGE FILE — OPEN IN IMAGER TO VIEW IT.',
      binary: 'BINARY FILE — NO TEXT PREVIEW AVAILABLE.', dir: 'DIRECTORY — OPEN IT TO BROWSE ITS CONTENTS.'
    };
    if (status === 'error') body.appendChild(el('div', { class: 'fl-note fl-note-err', text: preview && preview.error ? preview.error : 'READ FAILED' }));
    else if (status === 'ok') {
      if (!preview.content) body.appendChild(el('div', { class: 'fl-note', text: 'EMPTY FILE — NO CONTENT.' }));
      else {
        body.appendChild(el('pre', { class: 'code fl-prev', text: preview.content }));
        if (preview.truncated) body.appendChild(el('div', { class: 'fl-trunc', text: 'TRUNCATED · SHOWING FIRST ' + PREVIEW_MAX + ' CHARS' }));
      }
    } else body.appendChild(el('div', { class: 'fl-note', text: NOTES[status] || 'READING FILE…' }));
    body.scrollTop = same ? prevScroll : 0;
  }
  function loadPreview(entry) {
    if (!entry) { state.preview = null; renderInspect(); return; }
    const seq = ++previewSeq;
    if (isImage(entry.name)) { state.preview = { path: entry.path, status: 'image' }; renderInspect(); return; }
    state.preview = { path: entry.path, status: 'loading' };
    renderInspect();
    AOSBridge.fs.read(entry.path).then(function (r) {
      if (seq !== previewSeq || !state.selected || state.selected.path !== entry.path) return;
      const content = String(r && r.content != null ? r.content : ''), binary = !!(r && r.binary);
      state.preview = {
        path: entry.path, status: binary ? 'binary' : 'ok', content: content.slice(0, PREVIEW_MAX), chars: content.length,
        truncated: !!(r && r.truncated) || content.length > PREVIEW_MAX,
        size: r && typeof r.size === 'number' ? r.size : entry.size, mtime: r && r.mtime ? r.mtime : entry.mtime
      };
      renderInspect();
    }).catch(function (err) {
      if (seq !== previewSeq || !state.selected || state.selected.path !== entry.path) return;
      state.preview = { path: entry.path, status: 'error', error: err && err.message ? err.message : String(err) };
      renderInspect();
    });
  }

  /* ── directory loading ──────────────────────────────────────────────────── */
  function showErr(msg) {
    state.error = msg ? String(msg) : '';
    if (!R.err) return;
    R.err.textContent = state.error;
    R.err.hidden = !state.error;
  }
  function setBusy(busy) {
    if (R.refreshBtn) R.refreshBtn.disabled = !!busy;
    if (R.dirScroll) { R.dirScroll.classList.toggle('loading', !!busy); R.dirScroll.setAttribute('aria-busy', busy ? 'true' : 'false'); }
  }
  function updatePathUI() {
    if (!state) return;
    if (R.curPath) R.curPath.textContent = state.path;
    if (R.dirPath) { R.dirPath.textContent = state.path; R.dirPath.title = state.path; }
    if (R.pathInput) R.pathInput.value = state.path;
    if (R.upBtn) R.upBtn.disabled = parentOf(state.path) === state.path;
    if (R.locBtns) R.locBtns.forEach(function (item) { item.btn.classList.toggle('on', item.path === state.path); });
    if (R.dirCount) {
      if (state.loading && !state.entries.length) R.dirCount.textContent = 'READING…';
      else { const n = state.entries.length; R.dirCount.textContent = n + ' ' + (n === 1 ? 'ENTRY' : 'ENTRIES'); }
    }
  }
  function load(rawPath, opts) {
    opts = opts || {};
    const target = normPath(rawPath, state.path || '~');
    const seq = ++loadSeq;
    state.loading = true;
    showErr('');
    setBusy(true);
    AOSBridge.fs.list(target).then(function (res) {
      if (seq !== loadSeq) return;
      state.loading = false;
      const gotPath = res && typeof res.path === 'string' && res.path ? res.path : target;
      const entries = res && Array.isArray(res.entries) ? res.entries.filter(function (e) { return e && e.name; }) : [];
      state.path = gotPath;
      state.entries = entries;
      if (opts.keepSelection && state.selected) {
        const keep = entries.find(function (e) { return e.path === state.selected.path && !e.dir; });
        state.selected = keep || null;
        if (!keep) { state.preview = null; previewSeq++; }
      } else { state.selected = null; state.preview = null; previewSeq++; }
      Store.set('files.path', gotPath);
      setBusy(false);
      updatePathUI();
      renderDir();
      if (state.selected) loadPreview(state.selected); else renderInspect();
    }).catch(function (err) {
      if (seq !== loadSeq) return;
      state.loading = false;
      setBusy(false);
      if (opts.fallback && target !== '~') { toast('PATH UNAVAILABLE — RETURNING TO ~', 'warn'); load('~', { fallback: false }); return; }
      showErr(err && err.message ? err.message : String(err));
      renderDir();
      updatePathUI();
    });
  }

  /* ── mount / show ───────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};
    loadSeq = 0;
    previewSeq = 0;
    const saved = Store.get('files.path', '~');
    state = {
      path: normPath(typeof saved === 'string' && saved.trim() ? saved : '~', '~'),
      entries: [], selected: null, preview: null, loading: true, error: ''
    };
    root.appendChild(buildLocations());
    root.appendChild(buildDirectory());
    root.appendChild(buildInspect());
    updatePathUI();
    renderDir();
    renderInspect();
    load(state.path, { fallback: true });
  }
  function onShow() {
    if (!mounted || !state) return;
    const saved = Store.get('files.path', state.path);
    const target = normPath(typeof saved === 'string' && saved.trim() ? saved : state.path, state.path);
    if (target !== state.path) load(target, { fallback: true });
    else if (!state.loading) load(state.path, { keepSelection: true });
  }

  AOSTasks.register({
    id: 'files', no: 2, name: 'ARCHIVE', glyph: '≡', color: 'data',
    tagline: 'FILE MANAGER', title: 'ARCHIVE // FILE MANAGER',
    mount: mount, onShow: onShow
  });
})();
