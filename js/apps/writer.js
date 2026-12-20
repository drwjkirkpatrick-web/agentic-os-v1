/* LOG // EDITOR (task 03)
   A plain-text / markdown scratchpad: local files through AOSBridge.fs,
   debounced draft autosave, quick documents and a one-click agent summary. */
(function () {
  'use strict';
  const { el, clear, toast, confirm, prompt } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  const DEFAULT_PATH = '~/notes/notes.md';
  const QUICK = [
    '~/welcome.txt',
    '~/notes/agent-notes.md',
    '~/notes/bridge-log.md',
    '~/documents/shift-handover.txt',
    '~/projects/agentic-os-v1/NOTES.txt'
  ];

  let R = {};
  let mounted = false;
  let savedText = '';
  let dirty = false;
  let notesEntries = [];
  let agentBusy = false;

  /* ── small helpers ──────────────────────────────────────────────────────── */
  function baseName(p) {
    const s = String(p || '');
    const i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(i + 1) : s;
  }
  function currentPath() {
    return String((R.path && R.path.value) || '').trim() || DEFAULT_PATH;
  }
  function wordCount(s) {
    const t = String(s || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }
  function updateStatus() {
    if (!R.text) return;
    const t = R.text.value;
    R.lines.textContent = String(t.split('\n').length);
    R.words.textContent = String(wordCount(t));
    R.chars.textContent = String(t.length);
    R.stPath.textContent = currentPath();
  }
  function applyDirty() {
    if (R.dirtyDot) R.dirtyDot.classList.toggle('on', !!dirty);
  }
  function writeDraftNow() {
    if (!R.text) return;
    Store.set('writer.draft', {
      path: currentPath(), text: R.text.value, saved: dirty ? savedText : undefined, dirty: !!dirty, t: Date.now()
    });
    if (R.draftNote) R.draftNote.textContent = 'DRAFT SAVED ' + F.timeStr(new Date());
  }
  const writeDraftDebounced = F.debounce(writeDraftNow, 450);

  function onInput() {
    dirty = R.text.value !== savedText;
    updateStatus(); applyDirty(); writeDraftDebounced();
  }

  function restoreDraft() {
    const d = Store.get('writer.draft', null);
    R.path.value = DEFAULT_PATH;
    R.text.value = ''; savedText = ''; dirty = false;
    let restored = false;
    if (typeof d === 'string') {
      R.text.value = d; savedText = d; restored = true;
    } else if (d && typeof d === 'object' && typeof d.text === 'string') {
      R.text.value = d.text;
      if (d.path) R.path.value = String(d.path);
      savedText = typeof d.saved === 'string' ? d.saved : d.text;
      dirty = typeof d.saved === 'string' ? (d.text !== d.saved) : !!d.dirty;
      restored = true;
    }
    if (R.draftNote && restored) R.draftNote.textContent = 'DRAFT RESTORED';
  }

  /* ── file operations ────────────────────────────────────────────────────── */
  function loadPath(path) {
    const target = String(path || '').trim() || DEFAULT_PATH;
    R.path.value = target;
    return AOSBridge.fs.read(target).then(function (res) {
      const content = String(res && res.content != null ? res.content : '');
      R.text.value = content; savedText = content; dirty = false;
      if (res && res.path) R.path.value = res.path;
      updateStatus(); applyDirty(); writeDraftNow(); renderDocs();
      toast('OPENED ' + R.path.value, 'ok');
      AOSUI.log('OPENED ' + R.path.value);
      if (R.text) R.text.focus();
    }, function () {
      /* missing file → fresh empty buffer; the path is kept and SAVE creates it */
      R.text.value = ''; savedText = ''; dirty = false;
      updateStatus(); applyDirty(); writeDraftNow(); renderDocs();
      toast('NEW BUFFER — ' + R.path.value, 'warn');
    });
  }

  function requestOpen(path) {
    const p = String(path || '').trim();
    if (!p) return;
    if (!dirty) { loadPath(p); return; }
    confirm('DISCARD CHANGES?', 'Unsaved changes will be lost. Open ' + p + '?', 'DISCARD').then(function (ok) {
      if (ok) loadPath(p);
    });
  }

  function saveDoc() {
    if (!R.text) return;
    const path = currentPath();
    R.path.value = path;
    const text = R.text.value;
    AOSBridge.fs.write(path, text).then(function (res) {
      const p = (res && res.path) || path;
      R.path.value = p;
      savedText = text;
      dirty = R.text.value !== savedText;
      updateStatus(); applyDirty(); writeDraftNow(); renderDocs();
      toast('SAVED ' + p, 'ok');
      AOSUI.log('LOGGED ' + p);
      refreshNotes();
    }, function (e) {
      toast('SAVE FAILED — ' + ((e && e.message) || e), 'alert');
      AOSUI.log('SAVE FAILED ' + path, 'alert');
    });
  }

  function saveAs() {
    prompt('SAVE AS', 'FILE PATH', currentPath(), { okLabel: 'SAVE' }).then(function (p) {
      if (p == null) return;
      p = String(p).trim();
      if (!p) { toast('PATH REQUIRED', 'warn'); return; }
      R.path.value = p;
      saveDoc();
    });
  }

  function newDoc() {
    function reset() {
      R.path.value = DEFAULT_PATH;
      R.text.value = ''; savedText = ''; dirty = false;
      updateStatus(); applyDirty(); writeDraftNow(); renderDocs();
      toast('NEW BUFFER', 'info');
      if (R.text) R.text.focus();
    }
    if (!dirty) { reset(); return; }
    confirm('NEW DOCUMENT', 'Discard unsaved changes and start a new buffer?', 'DISCARD').then(function (ok) {
      if (ok) reset();
    });
  }

  /* ── documents list ─────────────────────────────────────────────────────── */
  function docRow(name, path, meta, selected) {
    const raw = String(name || '');
    const ext = raw.indexOf('.') >= 0 ? (raw.split('.').pop() || '').toUpperCase().slice(0, 4) || 'TXT' : 'TXT';
    return el('button', {
      class: 'w-doc' + (selected ? ' sel' : ''), type: 'button', title: path,
      on: { click: function () { requestOpen(path); } }
    },
      el('span', { class: 'tag ghost w-doc-x', text: ext }),
      el('span', { class: 'w-doc-b' },
        el('span', { class: 'w-doc-t', text: name }),
        el('span', { class: 'w-doc-s', text: meta || path })
      )
    );
  }

  function renderDocs() {
    if (!R.docs) return;
    clear(R.docs);
    const cur = currentPath();
    R.docs.appendChild(el('div', { class: 'w-sec', text: 'QUICK FILES' }));
    QUICK.forEach(function (p) {
      R.docs.appendChild(docRow(baseName(p), p, p, p === cur));
    });
    R.docs.appendChild(el('div', { class: 'w-sec', text: '~/NOTES' }));
    if (!notesEntries.length) {
      R.docs.appendChild(el('div', { class: 'hint', text: 'NO FILES IN ~/NOTES' }));
    } else {
      notesEntries.forEach(function (e) {
        const meta = F.fmtBytes(e.size || 0) + (e.mtime ? ' · ' + F.relTime(e.mtime) : '');
        R.docs.appendChild(docRow(e.name, e.path, meta, e.path === cur));
      });
    }
  }

  function refreshNotes() {
    return AOSBridge.fs.list('~/notes').then(function (res) {
      notesEntries = ((res && res.entries) || []).filter(function (e) { return e && !e.dir; }).map(function (e) {
        return {
          name: e.name || baseName(e.path),
          path: e.path || ('~/notes/' + e.name),
          size: e.size || 0,
          mtime: e.mtime || 0
        };
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
      renderDocs();
    }, function () { /* ignore listing errors */ });
  }

  /* ── agent summary ──────────────────────────────────────────────────────── */
  function summarise() {
    if (agentBusy) return;
    const text = R.text ? R.text.value : '';
    if (!text.trim()) { toast('NOTHING TO SUMMARISE', 'warn'); return; }
    agentBusy = true;
    if (R.agentBtn) { R.agentBtn.disabled = true; R.agentBtn.textContent = 'SUMMARISING…'; }
    if (R.agentTag) { R.agentTag.className = 'tag primary lcars-blink'; R.agentTag.textContent = 'WORKING'; }
    if (R.agentOut) { R.agentOut.className = 'code w-agent-out'; R.agentOut.textContent = 'READING DOCUMENT…'; }

    Promise.resolve().then(function () {
      return AOSRuntime.quickAsk('Summarise this document in three short uppercase lines. No markdown.\n\n' + text.slice(0, 4000));
    }).then(function (r) {
      const out = r && r.text != null ? String(r.text) : '(no content)';
      const offline = !!(r && (r.offline || r.fallback));
      if (R.agentOut) R.agentOut.textContent = out.trim() || '(no content)';
      if (R.agentTag) {
        R.agentTag.className = 'tag ' + (offline ? 'ghost' : 'primary');
        R.agentTag.textContent = offline ? 'OFFLINE' : 'DONE';
      }
    }).catch(function (e) {
      if (R.agentOut) {
        R.agentOut.className = 'code w-agent-out err';
        R.agentOut.textContent = 'SUMMARY FAILED — ' + ((e && e.message) || e);
      }
      if (R.agentTag) { R.agentTag.className = 'tag alert'; R.agentTag.textContent = 'ERROR'; }
      toast('SUMMARY FAILED', 'alert');
    }).then(function () {
      agentBusy = false;
      if (R.agentBtn) { R.agentBtn.disabled = false; R.agentBtn.textContent = 'SUMMARISE WITH AGENT'; }
    });
  }

  /* ── keyboard ───────────────────────────────────────────────────────────── */
  function onGlobalKey(e) {
    if (!R.root || !R.root.classList.contains('active')) return;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (String(e.key || '').toLowerCase() !== 's') return;
    const dl = document.getElementById('dialog-layer');
    if (dl && !dl.hidden) return;
    e.preventDefault();
    saveDoc();
  }

  /* ── mount / show ───────────────────────────────────────────────────────── */
  function tb(label, cls, fn) {
    return el('button', { class: 'btn sm ' + cls, type: 'button', text: label, on: { click: fn } });
  }

  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = { root: root };

    R.path = el('input', {
      class: 'inp w-path', type: 'text', value: DEFAULT_PATH, spellcheck: 'false', autocomplete: 'off',
      attrs: { 'aria-label': 'FILE PATH' }, placeholder: '~/notes/notes.md',
      on: {
        input: function () { updateStatus(); renderDocs(); writeDraftDebounced(); },
        keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); requestOpen(R.path.value); } }
      }
    });
    R.dirtyDot = el('span', { class: 'w-dirty', text: '●', attrs: { title: 'UNSAVED CHANGES', 'aria-label': 'UNSAVED CHANGES' } });
    R.text = el('textarea', {
      class: 'ta w-text',
      attrs: { spellcheck: 'true', placeholder: 'BEGIN WRITING…', 'aria-label': 'DOCUMENT TEXT' },
      on: { input: onInput }
    });
    R.lines = el('b', { text: '0' });
    R.words = el('b', { text: '0' });
    R.chars = el('b', { text: '0' });
    R.stPath = el('span', { class: 'w-s-path', text: DEFAULT_PATH });
    R.draftNote = el('span', { class: 'ph-r', text: 'AUTOSAVE' });

    const editor = el('section', { class: 'panel primary w-editor' },
      el('header', { class: 'panel-h' }, el('span', { text: 'EDITOR' }), R.draftNote),
      el('div', { class: 'panel-b w-ed-body' },
        el('div', { class: 'w-toolbar' },
          R.path,
          tb('OPEN', 'nav', function () { requestOpen(R.path.value); }),
          tb('SAVE', 'primary', saveDoc),
          tb('SAVE AS', 'ghost', saveAs),
          tb('NEW', 'ghost', newDoc),
          R.dirtyDot
        ),
        R.text,
        el('div', { class: 'w-status' },
          el('span', {}, 'LINES ', R.lines),
          el('span', {}, 'WORDS ', R.words),
          el('span', {}, 'CHARS ', R.chars),
          R.stPath
        )
      )
    );

    R.docs = el('div', { class: 'w-docs' });
    const docsPanel = el('section', { class: 'panel data grow' },
      el('header', { class: 'panel-h' }, el('span', { text: 'DOCUMENTS' }), el('span', { class: 'ph-r', text: 'QUICK + ~/NOTES' })),
      el('div', { class: 'panel-b' }, R.docs)
    );

    R.agentBtn = el('button', { class: 'btn sm nav2', type: 'button', text: 'SUMMARISE WITH AGENT', on: { click: summarise } });
    R.agentTag = el('span', { class: 'tag ghost', text: 'IDLE' });
    R.agentOut = el('pre', { class: 'code w-agent-out', text: 'SUMMARY OUTPUT WILL APPEAR HERE.' });
    const agentPanel = el('section', { class: 'panel nav2' },
      el('header', { class: 'panel-h' }, el('span', { text: 'AGENT' }), el('span', { class: 'ph-r', text: "SHIP'S COMPUTER" })),
      el('div', { class: 'panel-b w-agent-b' },
        el('div', { class: 'row gap6 wrap' }, R.agentBtn, R.agentTag),
        el('div', { class: 'hint', text: "OFFLINE MODE RETURNS THE LOCAL SHIP'S COMPUTER FALLBACK." }),
        R.agentOut
      )
    );

    const side = el('div', { class: 'w-side' }, docsPanel, agentPanel);
    root.appendChild(editor);
    root.appendChild(side);

    restoreDraft();
    updateStatus();
    applyDirty();
    renderDocs();
    refreshNotes();
    document.addEventListener('keydown', onGlobalKey);
    window.addEventListener('beforeunload', writeDraftNow);
  }

  function onShow() {
    if (!R.text) return;
    refreshNotes();
    renderDocs();
    updateStatus();
    const pending = Store.get('writer.openPath', null);
    if (pending) {
      Store.remove('writer.openPath');
      loadPath(String(pending));
    }
    try { R.text.focus(); } catch (e) {}
  }

  AOSTasks.register({
    id: 'writer', no: 3, name: 'LOG', glyph: '✎', color: 'primary',
    tagline: 'EDITOR', title: 'LOG // EDITOR',
    mount: mount, onShow: onShow, onHide: writeDraftNow
  });
})();
