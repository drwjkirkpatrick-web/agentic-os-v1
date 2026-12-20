/* IMAGER — IMAGE VIEWER (task 08)
   LIBRARY · VIEWER · INSPECTOR. Six built-in LCARS plates are generated as
   inline SVG data URLs; in Electron the library also lists image files in
   ~/pictures and any path can be opened through AOSBridge.fs.readDataUrl. */
(function () {
  'use strict';
  const { el, clear, toast } = AOSUI;
  const F = AOSFmt, Store = AOSStore;
  const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp' };
  const ZMIN = 0.25, ZMAX = 5, ZSTEP = 0.25;
  const PAL = { amber: '#FFCC66', orange: '#FF9933', blue: '#99CCFF', lilac: '#CC99CC', red: '#DD6644', black: '#000' };
  const FONT = 'font-family="Antonio, Arial Narrow, Arial, sans-serif"';

  /* ── inline SVG plate helpers (canonical LCARS palette on black) ────────── */
  function sTxt(x, y, s, fill, size, anchor, weight, extra) {
    return '<text x="' + x + '" y="' + y + '" fill="' + fill + '" font-size="' + (size || 14) + '" font-weight="' + (weight || 700) + '" letter-spacing="1.5"' +
      (anchor ? ' text-anchor="' + anchor + '"' : '') + (extra ? ' ' + extra : '') + ' ' + FONT + '>' + s + '</text>';
  }
  function sRect(x, y, w, h, fill, extra) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + fill + '"' + (extra ? ' ' + extra : '') + '/>'; }
  function sLine(x1, y1, x2, y2, stroke, sw, extra) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + stroke + '" stroke-width="' + (sw || 3) + '"' + (extra ? ' ' + extra : '') + '/>'; }
  function sCirc(cx, cy, r, fill, extra) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' + (extra ? ' ' + extra : '') + '/>'; }
  function sEll(cx, cy, rx, ry, stroke, sw, extra, fill) { return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + (fill || 'none') + '" stroke="' + stroke + '" stroke-width="' + (sw || 3) + '"' + (extra ? ' ' + extra : '') + '/>'; }
  function sPath(d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '"' + (extra ? ' ' + extra : '') + '/>'; }

  function plateSvg(no, title, body) {
    const n = F.pad2(no);
    return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">' +
      sRect(0, 0, 800, 500, PAL.black) + sRect(20, 20, 72, 460, PAL.orange, 'rx="36"') +
      sRect(104, 22, 676, 44, PAL.amber, 'rx="22"') + sRect(104, 446, 676, 34, PAL.lilac, 'rx="17"') +
      sTxt(128, 51, title, PAL.black, 24) + sTxt(760, 50, 'PLATE ' + n, PAL.black, 15, 'end') +
      sTxt(56, 250, 'LCARS ' + n, PAL.black, 22, 'middle', 700, 'transform="rotate(-90 56 250)"') +
      sTxt(128, 469, 'LCARS ARCHIVE · IMAGER · 800 × 500', PAL.black, 13) + sTxt(760, 469, 'SHEET ' + n + ' / 06', PAL.black, 13, 'end') +
      body + '</svg>';
  }

  /* 01 — EPS FLOW */
  function epsBody() {
    const nodes = [[132, 'WARP', 'CORE'], [286, 'IMPULSE', 'DRIVE'], [440, 'DEFLECTOR', 'ARRAY'], [594, 'SENSORS', 'ARRAY']];
    const taps = [['TAP A', '1.2 GW'], ['TAP B', '0.8 GW'], ['TAP C', '1.4 GW'], ['TAP D', '0.8 GW']];
    let s = '';
    nodes.forEach(function (n) {
      s += sRect(n[0], 104, 122, 66, PAL.blue, 'rx="4"') + sTxt(n[0] + 61, 132, n[1], PAL.black, 14, 'middle') + sTxt(n[0] + 61, 151, n[2], PAL.black, 12, 'middle') + sLine(n[0] + 61, 170, n[0] + 61, 264, PAL.orange, 8);
    });
    taps.forEach(function (t, i) {
      const x = 133 + i * 154, cx = x + 60;
      s += sLine(cx, 276, cx, 344, PAL.orange, 6) + sRect(x, 344, 120, 56, PAL.lilac, 'rx="4"') + sTxt(cx, 368, t[0], PAL.black, 14, 'middle') + sTxt(cx, 386, t[1], PAL.black, 11, 'middle');
    });
    s += sRect(124, 262, 528, 16, PAL.amber) + sRect(652, 262, 80, 16, PAL.red) + sRect(732, 262, 32, 16, PAL.orange);
    nodes.forEach(function (n) { s += sCirc(n[0] + 61, 270, 7, PAL.black); });
    [244, 404, 564].forEach(function (x) { s += sPath('M' + x + ' 263 l16 7 l-16 7 z', PAL.black); });
    s += sTxt(124, 246, 'PRIMARY EPS BUS', PAL.blue, 14) + sTxt(764, 246, 'NOMINAL 98%', PAL.amber, 14, 'end');
    s += sTxt(124, 424, 'FLOW: WARP CORE / IMPULSE / DEFLECTOR / SENSORS → PRIMARY BUS → TAPS', PAL.blue, 11);
    return s;
  }

  /* 02 — ORBITAL TRACK */
  function orbitBody() {
    const stars = [[154, 118, 2], [232, 372, 2], [586, 104, 2], [704, 348, 2], [338, 96, 1.5], [512, 404, 2], [716, 186, 1.5], [478, 118, 1.5]];
    let s = '';
    stars.forEach(function (d) { s += sCirc(d[0], d[1], d[2], PAL.blue, 'fill-opacity="0.65"'); });
    s += sEll(400, 258, 276, 122, PAL.blue, 3, 'stroke-dasharray="4 10" stroke-opacity="0.8"') + sEll(400, 258, 230, 100, PAL.amber, 5);
    s += sCirc(400, 258, 72, PAL.lilac) + sEll(400, 258, 72, 24, PAL.black, 3) + sEll(400, 258, 26, 72, PAL.black, 2, 'stroke-opacity="0.55"') + sTxt(400, 263, 'BODY A', PAL.black, 16, 'middle');
    s += sCirc(170, 258, 8, PAL.orange) + sCirc(630, 258, 8, PAL.red) + sTxt(170, 238, 'PERIGEE', PAL.blue, 12, 'middle') + sTxt(630, 238, 'APOGEE', PAL.blue, 12, 'middle');
    s += sPath('M576 184 l14 10 l-14 10 l-14 -10 z', PAL.orange) + sCirc(576, 194, 4, PAL.black) + sTxt(598, 182, 'TRACK 04', PAL.amber, 12) + sTxt(598, 198, 'CURRENT', PAL.blue, 10);
    s += sTxt(124, 112, 'ORBITAL TRACK 04', PAL.blue, 15) + sTxt(124, 132, 'BODY A · 92 MIN PERIOD', PAL.lilac, 12);
    s += sTxt(764, 112, 'ALT 412 KM', PAL.amber, 14, 'end') + sTxt(764, 132, 'VEL 7.4 KM/S', PAL.blue, 12, 'end');
    s += sTxt(124, 424, 'VECTOR +0.42° · INCLINATION 51.6° · TRACK STABLE', PAL.blue, 11);
    return s;
  }

  /* 03 — WARP FIELD */
  function warpBody() {
    let s = '';
    s += sEll(400, 258, 240, 152, PAL.blue, 3, 'stroke-dasharray="10 8" stroke-opacity="0.8"') + sEll(400, 258, 190, 118, PAL.lilac, 4) + sEll(400, 258, 140, 86, PAL.orange, 4, 'stroke-dasharray="6 6"') + sEll(400, 258, 92, 56, PAL.amber, 5);
    s += sLine(378, 280, 340, 258, PAL.orange, 7) + sLine(378, 300, 340, 320, PAL.orange, 7) + sLine(422, 280, 460, 258, PAL.orange, 7) + sLine(422, 300, 460, 320, PAL.orange, 7);
    s += sRect(318, 240, 26, 116, PAL.blue, 'rx="13"') + sRect(456, 240, 26, 116, PAL.blue, 'rx="13"') + sRect(376, 232, 48, 100, PAL.orange, 'rx="22"');
    s += sCirc(400, 232, 32, PAL.amber) + sCirc(400, 232, 15, PAL.orange) + sCirc(331, 252, 6, PAL.black) + sCirc(331, 344, 6, PAL.black) + sCirc(469, 252, 6, PAL.black) + sCirc(469, 344, 6, PAL.black) + sCirc(400, 338, 9, PAL.red);
    s += sTxt(124, 112, 'WARP FIELD GEOMETRY', PAL.blue, 15) + sTxt(124, 132, 'NACELLE PAIR · WARP 6.2', PAL.lilac, 12) + sTxt(764, 112, 'INTEGRITY 94%', PAL.amber, 14, 'end') + sTxt(764, 132, 'SUBSPACE LAYER 2', PAL.blue, 12, 'end');
    s += sTxt(124, 424, 'FIELD CONTAINMENT NOMINAL · WARP COIL CHARGE 87%', PAL.blue, 11);
    return s;
  }

  /* 04 — DECK SCHEMATIC */
  function deckBody() {
    let s = '';
    s += sEll(244, 258, 140, 106, PAL.blue, 4, null, PAL.black) + sEll(244, 258, 94, 70, PAL.lilac, 3, 'stroke-dasharray="8 6"') + sCirc(244, 258, 12, PAL.red) + sCirc(244, 258, 5, PAL.black);
    s += sLine(244, 190, 244, 326, PAL.blue, 2, 'stroke-opacity="0.55"') + sLine(166, 258, 322, 258, PAL.blue, 2, 'stroke-opacity="0.55"');
    s += sRect(384, 228, 230, 60, PAL.black, 'rx="22" stroke="' + PAL.orange + '" stroke-width="4"');
    s += sLine(454, 232, 454, 284, PAL.lilac, 2, 'stroke-opacity="0.7"') + sLine(524, 232, 524, 284, PAL.lilac, 2, 'stroke-opacity="0.7"') + sLine(590, 232, 590, 284, PAL.lilac, 2, 'stroke-opacity="0.7"');
    s += sLine(482, 228, 482, 198, PAL.lilac, 6) + sLine(482, 288, 482, 318, PAL.lilac, 6);
    s += sRect(432, 168, 196, 30, PAL.black, 'rx="15" stroke="' + PAL.amber + '" stroke-width="4"') + sRect(432, 318, 196, 30, PAL.black, 'rx="15" stroke="' + PAL.amber + '" stroke-width="4"');
    s += sTxt(530, 189, 'NACELLE A', PAL.amber, 12, 'middle') + sTxt(530, 339, 'NACELLE B', PAL.amber, 12, 'middle');
    s += sTxt(244, 392, 'SAUCER', PAL.blue, 14, 'middle') + sTxt(500, 392, 'ENGINEERING', PAL.orange, 14, 'middle');
    s += sTxt(124, 112, 'DECK SCHEMATIC · DECK 12', PAL.blue, 15) + sTxt(124, 132, 'PRIMARY HULL · TOP VIEW', PAL.lilac, 12) + sTxt(764, 112, 'FRAME 12 / 46', PAL.amber, 14, 'end');
    s += sTxt(124, 424, 'SAUCER · ENGINEERING · NACELLE LAYOUT · SCALE 1:400', PAL.blue, 11);
    return s;
  }

  /* 05 — SENSOR SWEEP */
  function sensorBody() {
    const cx = 400, cy = 404, cols = [PAL.blue, PAL.lilac, PAL.amber, PAL.orange];
    let s = '';
    [272, 208, 144, 80].forEach(function (r, i) {
      s += sPath('M' + (cx - r) + ' ' + cy + ' A' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy, 'none',
        'stroke="' + cols[i] + '" stroke-width="' + (i === 0 ? 3 : 4) + '"' + (i === 0 ? ' stroke-dasharray="8 6"' : ''));
    });
    for (let a = 30; a <= 150; a += 30) {
      const rad = a * Math.PI / 180;
      s += sLine(cx, cy, (cx + 272 * Math.cos(rad)).toFixed(1), (cy - 272 * Math.sin(rad)).toFixed(1), PAL.blue, 2, 'stroke-opacity="0.45"');
    }
    s += sPath('M' + cx + ' ' + cy + ' L544 174 L602 222 Z', PAL.orange, 'fill-opacity="0.26"') + sLine(cx, cy, 544, 174, PAL.amber, 4);
    s += sCirc(300, 300, 9, PAL.red) + sTxt(282, 296, 'C-01', PAL.red, 11, 'end') + sCirc(486, 250, 9, PAL.amber) + sTxt(502, 246, 'C-02', PAL.amber, 11);
    s += sCirc(534, 330, 9, PAL.blue) + sTxt(550, 334, 'C-03', PAL.blue, 11) + sCirc(cx, cy, 10, PAL.amber) + sCirc(cx, cy, 4, PAL.black);
    s += sTxt(124, 112, 'SENSOR SWEEP', PAL.blue, 15) + sTxt(124, 132, 'ACTIVE · BAND 2 · RANGE 40K', PAL.lilac, 12) + sTxt(764, 112, 'CONTACTS 03', PAL.amber, 14, 'end') + sTxt(764, 132, 'SWEEP 360° / 4.2 S', PAL.blue, 12, 'end');
    s += sTxt(124, 426, 'BEARING 042° · RANGE 12.4K · TRACKING', PAL.blue, 11);
    return s;
  }

  /* 06 — WAVEFORM */
  function waveBody() {
    let s = '';
    for (let x = 130; x <= 750; x += 62) s += sLine(x, 140, x, 400, PAL.blue, 1, 'stroke-opacity="0.22"');
    for (let y = 140; y <= 400; y += 52) s += sLine(130, y, 750, y, PAL.blue, 1, 'stroke-opacity="0.22"');
    s += sLine(130, 270, 750, 270, PAL.blue, 2, 'stroke-opacity="0.55"');
    let p1 = '', p2 = '';
    for (let x = 130; x <= 750; x += 8) {
      const t = (x - 130) / 620, y1 = 270 - Math.sin(t * Math.PI * 2 * 2.5) * 70, y2 = 270 - Math.sin(t * Math.PI * 2 * 6) * 26;
      p1 += (x === 130 ? 'M' : 'L') + x + ' ' + y1.toFixed(1) + ' '; p2 += (x === 130 ? 'M' : 'L') + x + ' ' + y2.toFixed(1) + ' ';
    }
    s += sPath(p2, 'none', 'stroke="' + PAL.lilac + '" stroke-width="2.5" stroke-dasharray="5 5"') + sPath(p1, 'none', 'stroke="' + PAL.amber + '" stroke-width="5"');
    s += sCirc(192, 200, 7, PAL.red) + sTxt(192, 184, 'PEAK +1.8', PAL.red, 11, 'middle') + sCirc(316, 340, 6, PAL.orange) + sTxt(316, 358, 'TROUGH', PAL.orange, 10, 'middle');
    s += sTxt(124, 112, 'WAVEFORM', PAL.blue, 15) + sTxt(124, 132, 'DUAL CHANNEL · 42.7 HZ', PAL.lilac, 12) + sTxt(764, 112, 'AMP 1.8', PAL.amber, 14, 'end') + sTxt(764, 132, 'PHASE 0°', PAL.blue, 12, 'end');
    s += sTxt(124, 424, 'CH A 42.7 HZ · CH B 85.4 HZ · SAMPLE 2.4 MS', PAL.blue, 11);
    return s;
  }

  const PLATE_DEFS = [
    { title: 'EPS FLOW', desc: 'PRIMARY EPS DISTRIBUTION BUS WITH FOUR FEED BRANCHES — NOMINAL FLOW 98%.', body: epsBody },
    { title: 'ORBITAL TRACK', desc: 'BODY A ORBITAL TRACK 04 — PERIGEE, APOGEE AND CURRENT VECTOR.', body: orbitBody },
    { title: 'WARP FIELD', desc: 'WARP FIELD GEOMETRY AROUND THE NACELLE PAIR — WARP 6.2, INTEGRITY 94%.', body: warpBody },
    { title: 'DECK SCHEMATIC', desc: 'PRIMARY HULL DECK 12 SCHEMATIC — SAUCER, ENGINEERING AND NACELLE LAYOUT.', body: deckBody },
    { title: 'SENSOR SWEEP', desc: 'ACTIVE SENSOR SWEEP, BAND 2 — THREE CONTACTS INSIDE 40K RANGE.', body: sensorBody },
    { title: 'WAVEFORM', desc: 'DUAL-CHANNEL WAVEFORM — 42.7 HZ FUNDAMENTAL WITH SECOND HARMONIC.', body: waveBody }
  ];

  /* ── state & small helpers ──────────────────────────────────────────────── */
  let R = {}, state = { library: [], item: null, zoom: 1, rot: 0, nat: null, picsBusy: false }, mounted = false, openSeq = 0, picsSeq = 0;

  function extOf(name) { const s = String(name || ''), i = s.lastIndexOf('.'); return i > 0 ? s.slice(i + 1).toLowerCase() : ''; }
  function buildPlates() {
    return PLATE_DEFS.map(function (def, i) {
      const no = i + 1, svg = plateSvg(no, def.title, def.body());
      return { id: 'plate-' + no, kind: 'plate', plateNo: no, name: 'PLATE ' + F.pad2(no) + ' — ' + def.title, desc: def.desc,
        dataUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), mime: 'image/svg+xml', size: svg.length, dimensions: '800 × 500' };
    });
  }

  /* ── panels ─────────────────────────────────────────────────────────────── */
  function panel(title, cls, right, extraCls) {
    const r = el('span', { class: 'ph-r', text: right || '' });
    return { r: r, p: el('section', { class: 'panel ' + cls + (extraCls ? ' ' + extraCls : '') }, el('header', { class: 'panel-h' }, el('span', { text: title }), r)) };
  }
  function kvRow(k) {
    const v = el('span', { class: 'vv', text: '—' });
    return { v: v, node: el('div', { class: 'kv' }, el('span', { class: 'kk', text: k }), v) };
  }

  function buildLibrary() {
    const h = panel('LIBRARY', 'data', ''); R.libCount = h.r;
    const b = el('div', { class: 'panel-b im-lib' });
    R.pathInput = el('input', { class: 'inp sm im-path', type: 'text', placeholder: '~/PICTURES/IMAGE.PNG', spellcheck: 'false', autocomplete: 'off',
      attrs: { 'aria-label': 'Image path to open' },
      on: { keydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); openPath(R.pathInput.value); } } } });
    const openBtn = el('button', { class: 'btn sm data2', type: 'button', text: 'OPEN', title: 'OPEN IMAGE PATH', on: { click: function () { openPath(R.pathInput.value); } } });
    b.appendChild(el('div', { class: 'im-open' }, el('span', { class: 'k', text: 'OPEN PATH' }), el('div', { class: 'im-open-row' }, R.pathInput, openBtn)));
    b.appendChild(R.libList = el('div', { class: 'im-lib-list' }));
    h.p.appendChild(b); return h.p;
  }

  function buildViewer() {
    const h = panel('VIEWER', 'frame', 'STAGE');
    R.img = el('img', { class: 'im-img', alt: '', attrs: { draggable: 'false' }, on: { load: onImgLoad, error: onImgError } });
    R.stage = el('div', { class: 'im-stage' }, R.img);
    R.zoomOut = el('button', { class: 'btn sm ghost', type: 'button', text: 'ZOOM −', title: 'ZOOM OUT', on: { click: function () { zoomBy(-ZSTEP); } } });
    R.zoomIn = el('button', { class: 'btn sm ghost', type: 'button', text: 'ZOOM +', title: 'ZOOM IN', on: { click: function () { zoomBy(ZSTEP); } } });
    R.zoomPct = el('span', { class: 'im-zoom', text: '100%' });
    R.fitBtn = el('button', { class: 'btn sm data2', type: 'button', text: 'FIT', title: 'RESET ZOOM AND ROTATION', on: { click: fit } });
    R.rotBtn = el('button', { class: 'btn sm data2', type: 'button', text: 'ROTATE 90°', title: 'ROTATE 90 DEGREES', on: { click: rotate } });
    const toolbar = el('div', { class: 'im-toolbar' }, el('div', { class: 'im-tb-grp' }, R.zoomOut, R.zoomIn, R.zoomPct), el('div', { class: 'im-tb-grp' }, R.fitBtn, R.rotBtn));
    R.caption = el('div', { class: 'im-caption', text: 'NO IMAGE LOADED' });
    h.p.appendChild(el('div', { class: 'panel-b im-view' }, toolbar, R.stage, R.caption)); return h.p;
  }

  function buildInspector() {
    const h = panel('INSPECTOR', 'data3', 'IMAGE DATA', 'im-insp-panel');
    const b = el('div', { class: 'panel-b im-insp' }), rows = {};
    [['NAME', 'name'], ['SOURCE', 'source'], ['DIMENSIONS', 'dims'], ['ZOOM', 'zoom'], ['MIME', 'mime'], ['SIZE', 'size']].forEach(function (d) {
      const row = kvRow(d[0]); rows[d[1]] = row; b.appendChild(row.node);
    });
    R.vName = rows.name.v; R.vSource = rows.source.v; R.vDims = rows.dims.v; R.vZoom = rows.zoom.v; R.vMime = rows.mime.v; R.vSize = rows.size.v;
    R.iDesc = el('div', { class: 'im-desc', text: 'SELECT A PLATE OR OPEN AN IMAGE.' }); b.appendChild(R.iDesc);
    R.studioBtn = el('button', { class: 'btn sm data wide', type: 'button', text: 'SEND TO STUDIO', title: 'HAND CURRENT IMAGE TO STUDIO', on: { click: sendToStudio } });
    b.appendChild(el('div', { class: 'im-handoff' }, el('span', { class: 'k', text: 'HANDOFF' }), R.studioBtn, el('div', { class: 'im-hint', text: 'SENDS THE CURRENT IMAGE DATA TO THE STUDIO CANVAS.' })));
    h.p.appendChild(b); return h.p;
  }

  /* ── library ────────────────────────────────────────────────────────────── */
  function addRow(item) {
    if (!item || !R.libList) return;
    const btn = el('button', { class: 'im-row', type: 'button', title: item.kind === 'file' ? (item.path || item.name) : item.desc,
      attrs: { 'aria-pressed': state.item && state.item.id === item.id ? 'true' : 'false' }, on: { click: function () { selectItem(item); } } },
      el('span', { class: 'im-row-mk', text: item.kind === 'plate' ? F.pad2(item.plateNo) : '▣' }),
      el('span', { class: 'im-row-txt' }, el('span', { class: 'im-row-name', text: item.name }),
        el('span', { class: 'im-row-sub', text: item.kind === 'plate' ? (item.dimensions + ' · SVG PLATE') : (item.path || 'LOCAL IMAGE') })));
    R.rows[item.id] = btn; R.libList.appendChild(btn);
  }
  function updateSelection() {
    const id = state.item ? state.item.id : null;
    Object.keys(R.rows || {}).forEach(function (k) {
      const on = k === id, row = R.rows[k]; row.classList.toggle('sel', on); row.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function renderLibrary() {
    if (!R.libList) return;
    clear(R.libList); R.rows = {};
    const plates = [], pics = [], other = [];
    state.library.forEach(function (it) {
      if (it.kind === 'plate') plates.push(it); else if (String(it.path || '').indexOf('~/pictures/') === 0) pics.push(it); else other.push(it);
    });
    R.libList.appendChild(el('div', { class: 'im-sec' }, el('span', { class: 'k', text: 'BUILT-IN PLATES' }), el('span', { class: 'im-sec-r', text: plates.length + ' / 6' })));
    plates.forEach(addRow);
    if (AOSBridge.isElectron) {
      R.libList.appendChild(el('div', { class: 'im-sec' }, el('span', { class: 'k', text: '~/PICTURES' }),
        el('span', { class: 'im-sec-r', text: pics.length + (pics.length === 1 ? ' IMAGE' : ' IMAGES') }),
        el('button', { class: 'btn xs ghost im-refresh', type: 'button', text: 'REFRESH', title: 'REFRESH ~/PICTURES', on: { click: loadPictures } })));
      if (!pics.length) R.libList.appendChild(el('div', { class: 'im-empty', text: state.picsBusy ? 'READING ~/PICTURES…' : 'NO IMAGE FILES IN ~/PICTURES' }));
      pics.forEach(addRow);
    }
    if (other.length) { R.libList.appendChild(el('div', { class: 'im-sec' }, el('span', { class: 'k', text: 'OPENED FILES' }))); other.forEach(addRow); }
    if (!AOSBridge.isElectron) R.libList.appendChild(el('div', { class: 'im-note', text: 'LOCAL ~/PICTURES LISTING REQUIRES ELECTRON — BUILT-IN PLATES ARE AVAILABLE IN ANY BUILD.' }));
    if (R.libCount) R.libCount.textContent = state.library.length + ' ITEMS';
    updateSelection();
  }
  function loadPictures() {
    if (!AOSBridge.isElectron || !mounted || state.picsBusy) return;
    const seq = ++picsSeq; state.picsBusy = true; renderLibrary();
    AOSBridge.fs.list('~/pictures').then(function (res) {
      if (seq !== picsSeq) return;
      state.picsBusy = false;
      const entries = (res && Array.isArray(res.entries) ? res.entries : []).filter(function (e) { return e && !e.dir && IMG_EXT.indexOf(extOf(e.name)) !== -1; });
      const prev = {}; state.library.forEach(function (it) { if (it.kind === 'file') prev[it.path] = it; });
      const files = entries.map(function (e) {
        const old = prev[e.path] || {};
        return { id: 'file:' + e.path, kind: 'file', name: e.name, path: e.path, mtime: Number(e.mtime) || 0,
          size: old.size || Number(e.size) || 0, mime: old.mime || '', dataUrl: old.dataUrl || null, desc: old.desc || ('LOCAL IMAGE · ' + e.path) };
      });
      const next = state.library.filter(function (it) { return it.kind === 'plate'; }).concat(files);
      state.library.forEach(function (it) { if (it.kind === 'file' && String(it.path || '').indexOf('~/pictures/') !== 0) next.push(it); });
      if (state.item && !next.some(function (it) { return it.id === state.item.id; })) next.push(state.item);
      state.library = next;
      if (state.item) { const cur = next.find(function (it) { return it.id === state.item.id; }); if (cur) state.item = cur; }
      renderLibrary(); renderViewer(); renderInspector();
    }).catch(function () { if (seq !== picsSeq) return; state.picsBusy = false; renderLibrary(); });
  }

  /* ── open / select ──────────────────────────────────────────────────────── */
  function openPath(raw) {
    const path = String(raw == null ? '' : raw).trim();
    if (!path) { toast('ENTER AN IMAGE PATH', 'warn'); return; }
    if (R.pathInput) R.pathInput.value = path;
    const seq = ++openSeq;
    AOSBridge.fs.readDataUrl(path).then(function (res) {
      if (seq !== openSeq) return;
      const r = res || {};
      if (!r.dataUrl) { toast('IMAGE OPEN FAILED · NO DATA RETURNED', 'alert'); return; }
      const full = String(r.path || path), name = full.split('/').pop() || full;
      let item = state.library.find(function (it) { return it.kind === 'file' && it.path === full; });
      if (!item) { item = { id: 'file:' + full, kind: 'file', name: name, path: full }; state.library.push(item); }
      item.name = name; item.path = full; item.dataUrl = r.dataUrl; item.mime = r.mime || MIME[extOf(name)] || '';
      item.size = Number(r.size) || item.size || 0; item.desc = 'LOCAL IMAGE · ' + full;
      if (R.pathInput) R.pathInput.value = full;
      renderLibrary(); showItem(item); AOSUI.log('IMAGER · OPENED ' + full, 'info');
    }).catch(function (err) {
      if (seq !== openSeq) return;
      toast('IMAGE OPEN FAILED · ' + (err && err.message ? err.message : String(err || 'OPEN FAILED')), 'alert');
    });
  }
  function selectItem(item) {
    if (!item) return;
    if (item.kind === 'file' && !item.dataUrl) { openPath(item.path); return; }
    showItem(item);
  }
  function showItem(item) {
    if (!item) return;
    state.item = item; state.zoom = 1; state.rot = 0; state.nat = null;
    renderViewer(); renderInspector(); updateSelection();
  }
  function sendToStudio() {
    const it = state.item;
    if (!it || !it.dataUrl) return;
    Store.set('studio.loadDataUrl', it.dataUrl); AOSUI.log('IMAGER → STUDIO · ' + it.name, 'info'); AOSTasks.show('studio');
  }

  /* ── viewer / inspector ─────────────────────────────────────────────────── */
  function onImgLoad() {
    if (!R.img) return;
    const w = R.img.naturalWidth || 0, h = R.img.naturalHeight || 0;
    if (w && h) state.nat = { w: w, h: h };
    renderInspector();
  }
  function onImgError() { if (state.item) toast('IMAGE DECODE FAILED', 'alert'); }
  function renderViewer() {
    if (!R.img) return;
    const item = state.item;
    if (item && item.dataUrl) {
      if (R.img.getAttribute('src') !== item.dataUrl) R.img.src = item.dataUrl;
      R.img.hidden = false; R.img.alt = item.name || 'IMAGE'; R.img.style.transform = 'scale(' + state.zoom + ') rotate(' + state.rot + 'deg)';
    } else { R.img.hidden = true; R.img.removeAttribute('src'); R.img.style.transform = ''; }
    if (R.zoomPct) R.zoomPct.textContent = Math.round(state.zoom * 100) + '%';
    if (R.zoomOut) R.zoomOut.disabled = !item || state.zoom <= ZMIN;
    if (R.zoomIn) R.zoomIn.disabled = !item || state.zoom >= ZMAX;
    if (R.fitBtn) R.fitBtn.disabled = !item;
    if (R.rotBtn) R.rotBtn.disabled = !item;
    if (R.vZoom) R.vZoom.textContent = item ? Math.round(state.zoom * 100) + '%' : '—';
    if (R.caption) {
      if (!item) R.caption.textContent = 'NO IMAGE LOADED';
      else {
        const idx = state.library.findIndex(function (x) { return x.id === item.id; });
        R.caption.textContent = item.name + ' · ' + (idx < 0 ? 1 : idx + 1) + ' / ' + state.library.length;
      }
    }
  }
  function renderInspector() {
    if (!R.vName) return;
    const it = state.item;
    if (!it) {
      R.vName.textContent = R.vSource.textContent = R.vDims.textContent = R.vZoom.textContent = R.vMime.textContent = R.vSize.textContent = '—';
      R.iDesc.textContent = 'SELECT A PLATE OR OPEN AN IMAGE TO INSPECT IT.'; R.studioBtn.disabled = true; return;
    }
    R.vName.textContent = it.name || '—';
    R.vSource.textContent = it.kind === 'plate' ? 'PLATE · BUILT-IN' : ('FILE · ' + (it.path || '—'));
    R.vDims.textContent = state.nat ? (state.nat.w + ' × ' + state.nat.h) : (it.kind === 'plate' ? '800 × 500' : '—');
    R.vZoom.textContent = Math.round(state.zoom * 100) + '%';
    R.vMime.textContent = it.mime || '—';
    R.vSize.textContent = it.size ? F.fmtBytes(it.size) : '—';
    R.iDesc.textContent = it.desc || (it.kind === 'plate' ? 'BUILT-IN LCARS REFERENCE PLATE.' : 'LOCAL IMAGE FILE.');
    R.studioBtn.disabled = !it.dataUrl;
  }
  function setZoom(v) {
    v = Number(v); if (!isFinite(v)) v = state.zoom;
    state.zoom = Math.round(Math.min(ZMAX, Math.max(ZMIN, v)) * 100) / 100;
    renderViewer();
  }
  function zoomBy(delta) { setZoom(state.zoom + delta); }
  function fit() { state.zoom = 1; state.rot = 0; renderViewer(); renderInspector(); }
  function rotate() { state.rot = (state.rot + 90) % 360; renderViewer(); }

  /* ── mount / show ───────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true; R = {}; openSeq = 0; picsSeq = 0;
    state = { library: [], item: null, zoom: 1, rot: 0, nat: null, picsBusy: false };
    root.appendChild(buildLibrary()); root.appendChild(buildViewer()); root.appendChild(buildInspector());
    state.library = buildPlates();
    renderLibrary(); showItem(state.library[0]);
    if (AOSBridge.isElectron) loadPictures();
  }
  function onShow() {
    if (!mounted) return;
    if (AOSBridge.isElectron) loadPictures();
    const p = Store.get('imager.openPath', null);
    if (p) { Store.remove('imager.openPath'); openPath(String(p)); }
  }

  AOSTasks.register({
    id: 'imager', no: 8, name: 'IMAGER', glyph: '▣', color: 'data',
    tagline: 'IMAGE VIEWER', title: 'IMAGER // IMAGE VIEWER',
    mount: mount, onShow: onShow
  });
})();
