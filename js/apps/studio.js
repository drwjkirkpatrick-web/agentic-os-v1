/* STUDIO — drawing surface (task 09)
   Left: TOOLS + theme-aware COLOUR swatches. Right: a 1280×800 canvas with
   brush / eraser / line / rect, an ImageData undo stack and PNG export. */
(function () {
  'use strict';
  const { el, toast, confirm } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;
  const W = 1280, H = 800, MAX_UNDO = 15;

  const TOOLS = [
    { id: 'brush', label: 'BRUSH' }, { id: 'eraser', label: 'ERASER' },
    { id: 'line', label: 'LINE' }, { id: 'rect', label: 'RECT' }
  ];
  const SWATCHES = [
    { id: 'black', name: 'BLACK', css: '--lcars-bg' }, { id: 'ink', name: 'INK', css: '--aos-ink' },
    { id: 'frame', name: 'FRAME', css: '--lcars-frame' }, { id: 'frame-2', name: 'FRAME-2', css: '--lcars-frame-2' },
    { id: 'primary', name: 'PRIMARY', css: '--lcars-primary' }, { id: 'data', name: 'DATA', css: '--lcars-data' },
    { id: 'data-2', name: 'DATA-2', css: '--lcars-data-2' }, { id: 'data-3', name: 'DATA-3', css: '--lcars-data-3' },
    { id: 'nav', name: 'NAV', css: '--lcars-nav' }, { id: 'nav-2', name: 'NAV-2', css: '--lcars-nav-2' },
    { id: 'alert', name: 'ALERT', css: '--lcars-alert' }, { id: 'flash', name: 'FLASH', css: '--lcars-flash' }
  ];

  let R = {};
  let ctx = null;
  let mounted = false;
  let tool = 'brush';
  let size = 6;
  let color = { id: 'ink', name: 'INK', value: '#F2ECDD' };
  let drawing = false, pointerId = null, start = null, last = null, snap = null;
  let undoStack = [], redoStack = [];
  let cursor = { x: null, y: null };
  let lastDefault = '';

  /* ── helpers ─────────────────────────────────────────────────────────────── */
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function defaultPath() {
    const d = new Date();
    return '~/pictures/lcars-drawing-' + F.dateISO(d).replace(/-/g, '') + '-' +
      F.pad2(d.getHours()) + F.pad2(d.getMinutes()) + '.png';
  }
  function toolLabel() {
    for (let i = 0; i < TOOLS.length; i++) if (TOOLS[i].id === tool) return TOOLS[i].label;
    return String(tool).toUpperCase();
  }
  function setStatus() {
    if (!R.status) return;
    const pos = cursor.x == null ? 'X —  Y —' : 'X ' + Math.round(cursor.x) + '  Y ' + Math.round(cursor.y);
    R.status.textContent = W + ' × ' + H + ' · ' + toolLabel() + ' · ' + color.name + ' · ' + pos;
  }
  function panel(title, right, cls) {
    const p = el('section', { class: 'panel ' + (cls || '') },
      el('header', { class: 'panel-h' }, el('span', { text: title }), right ? el('span', { class: 'ph-r', text: right }) : null));
    const b = el('div', { class: 'panel-b' });
    p.appendChild(b);
    return { p: p, b: b };
  }

  /* ── left column: tools + colour ─────────────────────────────────────────── */
  function buildTools() {
    const pn = panel('TOOLS', 'DRAW MODE', 'frame2');
    const grid = el('div', { class: 'st-tools' });
    R.toolBtns = {};
    TOOLS.forEach(function (t) {
      const btn = el('button', {
        class: 'btn sm st-tool' + (t.id === tool ? ' on' : ' ghost'), type: 'button', text: t.label,
        attrs: { 'aria-pressed': t.id === tool ? 'true' : 'false' },
        on: { click: function () { setTool(t.id); } }
      });
      R.toolBtns[t.id] = btn;
      grid.appendChild(btn);
    });
    pn.b.appendChild(grid);

    R.sizeVal = el('span', { class: 'st-size-val', text: F.pad2(size) + ' PX' });
    R.range = el('input', {
      class: 'st-range', type: 'range', attrs: { min: '1', max: '60', step: '1', 'aria-label': 'Brush size' },
      props: { value: String(size) }, on: { input: function (e) { setSize(e.target.value); } }
    });
    pn.b.appendChild(el('div', { class: 'st-size' },
      el('span', { class: 'k', text: 'SIZE' }), R.range, R.sizeVal));

    R.undoBtn = el('button', { class: 'btn sm ghost st-half', type: 'button', text: 'UNDO', on: { click: doUndo } });
    R.redoBtn = el('button', { class: 'btn sm ghost st-half', type: 'button', text: 'REDO', on: { click: doRedo } });
    pn.b.appendChild(el('div', { class: 'st-acts' }, R.undoBtn, R.redoBtn));
    pn.b.appendChild(el('button', {
      class: 'btn sm alert wide st-clear', type: 'button', text: 'CLEAR CANVAS', on: { click: doClear }
    }));
    return pn.p;
  }

  function buildColour() {
    const pn = panel('COLOUR', 'THEME AWARE', 'primary grow');
    const grid = el('div', { class: 'st-swatches' });
    R.swatches = {};
    SWATCHES.forEach(function (s) {
      const btn = el('button', {
        class: 'st-swatch' + (s.id === color.id ? ' sel' : ''), type: 'button', title: s.name,
        attrs: { 'aria-label': 'Colour ' + s.name, 'aria-pressed': s.id === color.id ? 'true' : 'false' },
        on: { click: function () { pickColor(s); } }
      }, el('i', { class: 'st-sw-chip', style: 'background: var(' + s.css + ')' }),
        el('span', { class: 'st-sw-name', text: s.name }));
      R.swatches[s.id] = btn;
      grid.appendChild(btn);
    });
    pn.b.appendChild(grid);

    R.curChip = el('i', { class: 'st-cur-chip' });
    R.curName = el('span', { class: 'st-cur-name', text: color.name });
    pn.b.appendChild(el('div', { class: 'st-current' }, R.curChip,
      el('div', { class: 'st-cur-meta' }, el('span', { class: 'k', text: 'CURRENT COLOUR' }), R.curName)));
    pn.b.appendChild(el('div', { class: 'hint st-cur-hint', text: 'PALETTE SWATCHES RESOLVE FROM THE ACTIVE THEME WHEN PICKED.' }));
    return pn.p;
  }

  /* ── right column: canvas + control bar ──────────────────────────────────── */
  function buildCanvasPanel() {
    lastDefault = defaultPath();
    R.canvas = el('canvas', {
      class: 'st-canvas', attrs: { width: String(W), height: String(H), 'aria-label': 'Drawing canvas' }
    });
    R.path = el('input', {
      class: 'inp sm st-path', type: 'text', value: lastDefault,
      attrs: { spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Output path' },
      on: { keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); savePng(); } } }
    });
    R.save = el('button', { class: 'btn sm frame2 st-save', type: 'button', text: 'SAVE PNG', on: { click: savePng } });
    R.status = el('div', { class: 'st-status' });

    return el('section', { class: 'panel frame2 st-canvas-panel' },
      el('header', { class: 'panel-h' },
        el('span', { text: 'CANVAS' }), el('span', { class: 'ph-r', text: W + ' × ' + H + ' · PNG' })),
      el('div', { class: 'panel-b st-canvas-body' },
        el('div', { class: 'st-stage' }, R.canvas),
        el('div', { class: 'st-bar' }, el('div', { class: 'st-bar-row' }, R.path, R.save), R.status)));
  }

  /* ── canvas actions ──────────────────────────────────────────────────────── */
  function fillBlack() {
    if (!ctx) return;
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  function syncUndo() {
    if (R.undoBtn) R.undoBtn.disabled = undoStack.length === 0;
    if (R.redoBtn) R.redoBtn.disabled = redoStack.length === 0;
  }
  function pushUndo() {
    undoStack.push(ctx.getImageData(0, 0, W, H));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;
    syncUndo();
  }
  function doUndo() {
    if (!undoStack.length) return;
    redoStack.push(ctx.getImageData(0, 0, W, H));
    if (redoStack.length > MAX_UNDO) redoStack.shift();
    ctx.putImageData(undoStack.pop(), 0, 0);
    syncUndo(); setStatus();
  }
  function doRedo() {
    if (!redoStack.length) return;
    undoStack.push(ctx.getImageData(0, 0, W, H));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    ctx.putImageData(redoStack.pop(), 0, 0);
    syncUndo(); setStatus();
  }
  function doClear() {
    confirm('CLEAR CANVAS', 'Erase the entire drawing? The current image goes onto the undo stack.', 'CLEAR').then(function (ok) {
      if (!ok) return;
      pushUndo(); fillBlack(); setStatus();
      AOSUI.log('STUDIO CANVAS CLEARED');
    });
  }
  function setTool(id) {
    tool = id;
    TOOLS.forEach(function (t) {
      const b = R.toolBtns[t.id];
      if (!b) return;
      b.className = 'btn sm st-tool' + (t.id === tool ? ' on' : ' ghost');
      b.setAttribute('aria-pressed', t.id === tool ? 'true' : 'false');
    });
    setStatus();
  }
  function setSize(v) {
    size = F.clamp(Math.round(Number(v) || 1), 1, 60);
    if (R.sizeVal) R.sizeVal.textContent = F.pad2(size) + ' PX';
  }
  function pickColor(s) {
    let v = cssVar(s.css);
    if (!v) v = s.id === 'black' ? '#000000' : (s.id === 'ink' ? '#F2ECDD' : '#99CCFF');
    color = { id: s.id, name: s.name, value: v };
    Object.keys(R.swatches).forEach(function (id) {
      const on = id === s.id;
      R.swatches[id].classList.toggle('sel', on);
      R.swatches[id].setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (R.curChip) R.curChip.style.background = v;
    if (R.curName) R.curName.textContent = s.name;
    setStatus();
  }

  /* ── pointer drawing ─────────────────────────────────────────────────────── */
  function mapPoint(e) {
    const r = R.canvas.getBoundingClientRect();
    return {
      x: F.clamp((e.clientX - r.left) * (r.width ? W / r.width : 1), 0, W),
      y: F.clamp((e.clientY - r.top) * (r.height ? H / r.height : 1), 0, H)
    };
  }
  function paintColor() { return tool === 'eraser' ? '#000' : color.value; }
  function drawShape(a, b) {
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = color.value; ctx.lineWidth = size;
    ctx.beginPath();
    if (tool === 'line') { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    else { ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); }
    ctx.stroke();
    ctx.restore();
  }
  function onDown(e) {
    if (e.button !== 0 || drawing) return;
    e.preventDefault();
    try { R.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    const p = mapPoint(e);
    drawing = true; pointerId = e.pointerId; start = p; last = p;
    cursor.x = p.x; cursor.y = p.y;
    pushUndo();
    if (tool === 'brush' || tool === 'eraser') {
      ctx.save(); ctx.fillStyle = paintColor();
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, size / 2), 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
    } else {
      snap = ctx.getImageData(0, 0, W, H);
    }
    setStatus();
  }
  function onMove(e) {
    const p = mapPoint(e);
    cursor.x = p.x; cursor.y = p.y;
    if (!drawing || e.pointerId !== pointerId) { setStatus(); return; }
    if (tool === 'brush' || tool === 'eraser') {
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = paintColor(); ctx.lineWidth = size;
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.restore();
      last = p;
    } else if (snap) {
      ctx.putImageData(snap, 0, 0);
      drawShape(start, p);
      last = p;
    }
    setStatus();
  }
  function onUp(e) {
    if (!drawing || e.pointerId !== pointerId) return;
    if (snap && (tool === 'line' || tool === 'rect')) {
      ctx.putImageData(snap, 0, 0);
      drawShape(start, e.type === 'pointercancel' ? last : mapPoint(e));
    }
    snap = null; drawing = false; pointerId = null;
    try { R.canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    syncUndo(); setStatus();
  }
  function bindCanvas() {
    const cv = R.canvas;
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('pointerleave', function () {
      if (!drawing) { cursor.x = null; cursor.y = null; setStatus(); }
    });
  }

  /* ── save / load ─────────────────────────────────────────────────────────── */
  function savePng() {
    if (!R.canvas || !R.save || R.save.disabled) return;
    let path = String(R.path.value || '').trim();
    if (!path) { path = defaultPath(); R.path.value = path; }
    R.save.disabled = true;
    let dataUrl;
    try { dataUrl = R.canvas.toDataURL('image/png'); }
    catch (err) { R.save.disabled = false; toast('SAVE FAILED — ' + (err.message || err), 'alert'); return; }
    AOSBridge.fs.writeImage(path, dataUrl).then(function () {
      toast('SAVED ' + path, 'ok');
      AOSUI.log('STUDIO SAVED ' + path, 'ok');
      if (String(R.path.value).trim() === lastDefault) { lastDefault = defaultPath(); R.path.value = lastDefault; }
    }).catch(function (err) {
      const msg = (err && err.message) || String(err || 'UNKNOWN ERROR');
      toast('SAVE FAILED — ' + msg, 'alert');
      AOSUI.log('STUDIO SAVE FAILED — ' + msg, 'alert');
    }).then(function () { if (R.save) R.save.disabled = false; });
  }
  function loadDataUrl(dataUrl) {
    if (!ctx) return;
    const img = new Image();
    img.onload = function () {
      const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
      const k = Math.min(W / iw, H / ih), dw = iw * k, dh = ih * k;
      pushUndo(); fillBlack();
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      setStatus();
      toast('IMAGE LOADED INTO STUDIO', 'ok');
      AOSUI.log('STUDIO LOADED IMAGE');
    };
    img.onerror = function () { toast('COULD NOT LOAD IMAGE', 'alert'); };
    img.src = dataUrl;
  }

  /* ── task lifecycle ──────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};

    root.appendChild(el('div', { class: 'st-col' }, buildTools(), buildColour()));
    root.appendChild(buildCanvasPanel());

    ctx = R.canvas.getContext('2d', { willReadFrequently: true });
    bindCanvas();
    fillBlack();
    pickColor(SWATCHES[1]);
    syncUndo();
    setStatus();
  }

  function onShow() {
    const pending = Store.get('studio.loadDataUrl', null);
    if (pending) { Store.remove('studio.loadDataUrl'); loadDataUrl(String(pending)); }
    setStatus();
  }

  AOSTasks.register({
    id: 'studio', no: 9, name: 'STUDIO', glyph: '✐', color: 'frame-2',
    tagline: 'DRAWING', title: 'STUDIO // DRAWING',
    mount: mount, onShow: onShow
  });
})();
