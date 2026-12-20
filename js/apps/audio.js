/* AUDIO — SYNTHESIS (task 07)
   Generative ambient engine, live spectrum visualiser and procedural
   soundboard. AOSAudio synthesises everything; this task only drives it. */
(function () {
  'use strict';
  const { el } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  let R = {};
  let tracks = [];
  let freq = null;
  let lastSig = null;
  let mounted = false;

  function panel(title, cls, right, grow) {
    return el('section', { class: 'panel ' + cls + (grow ? ' grow' : '') },
      el('header', { class: 'panel-h' },
        el('span', { text: title }),
        right ? el('span', { class: 'ph-r', text: right }) : null));
  }
  function panelBody(p) { const b = el('div', { class: 'panel-b' }); p.appendChild(b); return b; }

  /* ── prefs / volume ─────────────────────────────────────────────────────── */
  function readVolume() {
    const p = Store.get('prefs', {}) || {};
    if (p.volume == null) return 70;
    const n = Number(p.volume);
    return isFinite(n) ? F.clamp(Math.round(n), 0, 100) : 70;
  }
  function syncVolume() {
    const v = readVolume();
    if (R.vol) R.vol.value = String(v);
    if (R.volVal) R.volVal.textContent = v + '%';
  }
  function setVolume(raw) {
    const n = Number(raw);
    const v = isFinite(n) ? F.clamp(Math.round(n), 0, 100) : 0;
    const p = Object.assign({}, Store.get('prefs', {}) || {});
    p.volume = v;
    Store.set('prefs', p);
    Store.emit('prefs:change', p);
    if (window.AOSAudio && typeof AOSAudio.refreshVolume === 'function') AOSAudio.refreshVolume();
    syncVolume();
  }

  /* ── track list ─────────────────────────────────────────────────────────── */
  function buildTracks() {
    const list = el('div', { class: 'aud-tracks' });
    R.tracks = [];
    tracks.forEach(function (t, i) {
      const dot = el('span', { class: 'dot aud-dot', attrs: { 'aria-hidden': 'true' } });
      const btn = el('button', {
        class: 'btn sm aud-play nav2', type: 'button', text: 'PLAY',
        attrs: { 'aria-label': 'PLAY ' + t.name, 'aria-pressed': 'false' },
        on: { click: function () { toggleTrack(t.id); } }
      });
      const row = el('div', { class: 'aud-track', dataset: { id: t.id } },
        dot,
        el('span', { class: 'aud-no', text: F.pad2(i + 1) }),
        el('div', { class: 'aud-main' },
          el('div', { class: 'aud-name', text: t.name }),
          el('div', { class: 'aud-desc', text: t.desc || '', title: t.desc || '' })
        ),
        btn
      );
      list.appendChild(row);
      R.tracks.push({ id: t.id, name: t.name, row: row, dot: dot, btn: btn });
    });
    return list;
  }
  function toggleTrack(id) {
    const A = window.AOSAudio;
    if (A && A.engine && typeof A.engine.toggle === 'function') {
      try { A.engine.toggle(id); } catch (e) {}
    }
    syncTracks(true);
  }
  function isPlaying() {
    const A = window.AOSAudio;
    if (!A || !A.engine || typeof A.engine.isPlaying !== 'function') return false;
    try { return !!A.engine.isPlaying(); } catch (e) { return false; }
  }
  function currentTrackId(playing) {
    const A = window.AOSAudio;
    if (!playing || !A || !A.engine || typeof A.engine.current !== 'function') return null;
    try { return A.engine.current(); } catch (e) { return null; }
  }
  function updateNotes(playing, cur) {
    if (!R.noteTrack) return;
    let t = null;
    for (let i = 0; i < tracks.length; i++) if (tracks[i].id === cur) { t = tracks[i]; break; }
    R.noteTrack.textContent = t ? t.name : '—';
    R.noteState.textContent = playing ? 'PLAYING' : 'STANDBY';
    R.noteState.className = 'vv' + (playing ? ' ok' : '');
    if (R.noteDesc) R.noteDesc.textContent = t ? t.desc : 'NO TRACK SELECTED — PRESS PLAY TO START THE ENGINE.';
  }
  function syncTracks(force) {
    const playing = isPlaying();
    const cur = currentTrackId(playing);
    const sig = playing ? String(cur) : '';
    if (!force && sig === lastSig) return;
    lastSig = sig;
    if (R.tracks) {
      R.tracks.forEach(function (t) {
        const on = playing && t.id === cur;
        t.row.className = 'aud-track' + (on ? ' playing' : '');
        t.row.setAttribute('aria-current', on ? 'true' : 'false');
        t.dot.className = 'dot aud-dot' + (on ? ' lcars-blink' : '');
        t.btn.textContent = on ? 'STOP' : 'PLAY';
        t.btn.className = 'btn sm aud-play ' + (on ? 'alert' : 'nav2');
        t.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        t.btn.setAttribute('aria-label', (on ? 'STOP ' : 'PLAY ') + t.name);
      });
    }
    updateNotes(playing, cur);
  }

  /* ── visualiser ─────────────────────────────────────────────────────────── */
  function cssVar(style, name) {
    const v = style.getPropertyValue(name).trim();
    if (v) return v;
    return style.getPropertyValue('--aos-ink').trim() || 'rgb(128, 128, 128)';
  }
  function drawVis() {
    const cv = R.canvas, ctx = R.ctx;
    if (!cv || !ctx) return;
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    const style = getComputedStyle(document.documentElement);
    const cData = cssVar(style, '--lcars-data');
    const cData2 = cssVar(style, '--lcars-data-2');
    const cAlert = cssVar(style, '--lcars-alert');
    const cFlash = cssVar(style, '--lcars-flash');
    const cText = cssVar(style, '--lcars-text-data');
    const BARS = 40;
    const bw = w / BARS;
    const floor = h - 5;
    const playing = isPlaying();
    const an = (playing && window.AOSAudio && typeof AOSAudio.analyser === 'function') ? AOSAudio.analyser() : null;

    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 10px Antonio, sans-serif';

    if (!playing || !an || typeof an.getByteFrequencyData !== 'function' || !an.frequencyBinCount) {
      ctx.fillStyle = cData2;
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < BARS; i++) {
        ctx.fillRect(i * bw + 1, floor - 2, Math.max(1, bw - 2), 2);
      }
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = cText;
      ctx.fillText('IDLE — STANDBY', 7, 6);
      ctx.globalAlpha = 1;
      return;
    }

    const bins = an.frequencyBinCount;
    if (!freq || freq.length !== bins) freq = new Uint8Array(bins);
    an.getByteFrequencyData(freq);
    const maxH = h - 22;
    function edge(k) { return Math.floor((bins - 1) * Math.pow(k / BARS, 1.8)); }
    for (let i = 0; i < BARS; i++) {
      const a = edge(i);
      const b = Math.max(a + 1, edge(i + 1));
      let sum = 0, n = 0;
      for (let j = a; j < b && j < bins; j++) { sum += freq[j]; n++; }
      const val = n ? sum / n : 0;
      const norm = Math.min(1, Math.pow(val / 255, 1.05) * 1.6);
      const bh = Math.max(2, norm * maxH);
      ctx.fillStyle = val > 205 ? cAlert : (i < 28 ? cData : (i < 36 ? cData2 : cFlash));
      ctx.fillRect(i * bw + 1, floor - bh, Math.max(1, bw - 2), bh);
    }
    const cur = currentTrackId(true);
    let label = 'LIVE SPECTRUM';
    for (let i = 0; i < tracks.length; i++) if (tracks[i].id === cur) { label = 'LIVE — ' + tracks[i].name; break; }
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = cText;
    ctx.fillText(label, 7, 6);
    ctx.globalAlpha = 1;
  }

  /* ── panels ─────────────────────────────────────────────────────────────── */
  function buildEngine() {
    const p = panel('SYNTHESIS ENGINE', 'nav2', '5 TRACKS', true);
    const b = panelBody(p);
    b.appendChild(buildTracks());

    const v0 = readVolume();
    R.vol = el('input', {
      class: 'aud-vol', type: 'range', min: '0', max: '100', step: '1', value: String(v0),
      attrs: { 'aria-label': 'VOLUME' },
      on: { input: function (e) { setVolume(e.target.value); } }
    });
    R.volVal = el('span', { class: 'aud-vol-v', text: v0 + '%' });
    b.appendChild(el('div', { class: 'aud-vol-row' },
      el('span', { class: 'k', text: 'VOLUME' }),
      R.vol,
      R.volVal
    ));

    b.appendChild(el('div', { class: 'aud-vis-head' },
      el('span', { class: 'k', text: 'SPECTRUM ANALYSER' }),
      el('span', { class: 'hint', text: '40 BANDS · LIVE' })
    ));
    R.canvas = el('canvas', {
      class: 'aud-vis',
      attrs: { width: '640', height: '140', role: 'img', 'aria-label': 'AUDIO FREQUENCY VISUALISER' }
    });
    b.appendChild(R.canvas);
    R.ctx = (R.canvas && typeof R.canvas.getContext === 'function') ? R.canvas.getContext('2d') : null;
    return p;
  }
  function callAudio(method) {
    const A = window.AOSAudio;
    if (!A || typeof A[method] !== 'function') return;
    try { A[method](); } catch (e) {}
  }
  function buildSoundboard() {
    const p = panel('SOUNDBOARD', 'frame2', 'PROCEDURAL');
    const b = panelBody(p);
    const grid = el('div', { class: 'aud-board' });
    function snd(label, cls, fn) {
      grid.appendChild(el('button', { class: 'btn ' + cls + ' aud-snd', type: 'button', text: label, on: { click: fn } }));
    }
    snd('CHIRP', 'primary', function () { callAudio('beep'); });
    snd('CONFIRM', 'data', function () { callAudio('confirm'); });
    snd('ALERT', 'frame2', function () { callAudio('alert'); });
    snd('KLAXON', 'data3', function () { callAudio('klaxon'); });
    snd('TICK', 'data2', function () { callAudio('tick'); });
    snd('RED ALERT', 'alert', function () {
      if (window.AOSShell && typeof window.AOSShell.toggleAlert === 'function') window.AOSShell.toggleAlert();
    });
    b.appendChild(grid);
    b.appendChild(el('div', { class: 'hint aud-board-hint', text: 'CLICK TO PLAY — TEST SIGNALS ARE SYNTHESISED ON DEMAND.' }));
    return p;
  }
  function buildNotes() {
    const p = panel('ENGINE NOTES', 'data', 'STATUS', true);
    const b = panelBody(p);
    R.noteTrack = el('span', { class: 'vv', text: '—' });
    R.noteState = el('span', { class: 'vv', text: 'STANDBY' });
    b.appendChild(el('div', { class: 'kv' }, el('span', { class: 'kk', text: 'CURRENT TRACK' }), R.noteTrack));
    b.appendChild(el('div', { class: 'kv' }, el('span', { class: 'kk', text: 'ENGINE STATE' }), R.noteState));
    b.appendChild(el('div', { class: 'kv' }, el('span', { class: 'kk', text: 'TRACKS' }), el('span', { class: 'vv', text: '5 GENERATIVE' })));
    R.noteDesc = el('div', { class: 'aud-note-desc', text: 'NO TRACK SELECTED — PRESS PLAY TO START THE ENGINE.' });
    b.appendChild(R.noteDesc);
    b.appendChild(el('div', { class: 'aud-note' },
      el('span', { class: 'aud-note-k', text: 'FIRST CLICK' }),
      el('p', { text: 'AUDIO NEEDS A CLICK FIRST — THE BROWSER AUTOPLAY POLICY KEEPS THE ENGINE SUSPENDED UNTIL YOU PRESS PLAY, A SOUNDBOARD BUTTON OR OPEN A TASK.' })
    ));
    b.appendChild(el('div', { class: 'aud-note' },
      el('span', { class: 'aud-note-k', text: 'GENERATIVE ENGINE' }),
      el('p', { text: '5 GENERATIVE TRACKS — AMBIENCE, WARP DRIVE, SUBSPACE STATIC, BRIDGE CHIME AND RED ALERT LOOP — SYNTHESISED LIVE FROM OSCILLATORS, NOISE, FILTERS AND LFOS. NO AUDIO FILES.' })
    ));
    return p;
  }

  /* ── lifecycle ──────────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = { root: root, tracks: [] };
    tracks = (window.AOSAudio && Array.isArray(window.AOSAudio.tracks)) ? window.AOSAudio.tracks.slice() : [];

    const colA = el('div', { class: 'aud-col a' }, buildEngine());
    const colB = el('div', { class: 'aud-col b' }, buildSoundboard(), buildNotes());
    root.appendChild(colA);
    root.appendChild(colB);

    Store.on('prefs:change', syncVolume);
    syncVolume();
    syncTracks(true);

    if (typeof window.requestAnimationFrame === 'function') {
      function loop() {
        window.requestAnimationFrame(loop);
        if (!R.root || R.root.hidden) return;
        drawVis();
        syncTracks(false);
      }
      window.requestAnimationFrame(loop);
    }
  }

  function onShow() {
    syncVolume();
    syncTracks(true);
  }

  AOSTasks.register({
    id: 'audio', no: 7, name: 'AUDIO', glyph: '♪', color: 'nav-2',
    tagline: 'SYNTHESIS', title: 'AUDIO // SYNTHESIS',
    mount: mount, onShow: onShow
  });
})();
