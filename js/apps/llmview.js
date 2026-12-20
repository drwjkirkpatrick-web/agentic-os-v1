/* LLM — MODEL OVERVIEW (task 12)
   The model wall: active agent link, context budget, throughput stats and a
   T/S sparkline, the agent loop trace, the tool registry and the generation
   log. Everything redraws live from AOSStore events. */
(function () {
  'use strict';
  const { el, $, clear, toast } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  const TRACE_KIND = { user: 'USER', llm: 'THINK', call: 'CALL', tool: 'TOOL', answer: 'ANSWER', warn: 'WARN', error: 'ERROR' };
  const TRACE_MAX = 40, LOG_MAX = 40, SPARK_BARS = 40;

  let R = {};
  let mounted = false;
  let pinging = false;

  /* ── helpers ────────────────────────────────────────────────────────────── */
  function panel(title, cls, right) {
    return el('section', { class: 'panel ' + cls },
      el('header', { class: 'panel-h' },
        el('span', { text: title }),
        right ? el('span', { class: 'ph-r', text: right }) : null));
  }
  function panelBody(p) { const b = el('div', { class: 'panel-b' }); p.appendChild(b); return b; }
  function cssVar(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback || 'rgb(128, 128, 128)';
  }
  function fmtTok(n) {
    n = Number(n) || 0;
    return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
  }
  function empty(text) { return el('div', { class: 'lv-empty', text: text }); }

  /* ── ACTIVE LINK ────────────────────────────────────────────────────────── */
  function buildLink() {
    const p = panel('ACTIVE LINK', 'frame lv-p-link', 'AGENT · IDLE');
    R.linkRight = $('.ph-r', p);
    const b = panelBody(p);
    R.linkName = el('div', { class: 'lv-link-name', text: '—' });
    R.linkMeta = el('div', { class: 'lv-link-meta', text: '—' });
    R.linkUrl = el('div', { class: 'lv-link-url mono', text: '—' });
    R.linkDot = el('span', { class: 'dot', attrs: { 'aria-hidden': 'true' } });
    R.linkStatus = el('span', { class: 'lv-link-status', text: '—' });
    R.ping = el('button', { class: 'btn sm primary', type: 'button', text: 'PING', on: { click: pingLink } });
    b.appendChild(R.linkName); b.appendChild(R.linkMeta); b.appendChild(R.linkUrl);
    b.appendChild(el('div', { class: 'lv-link-strow' }, R.linkDot, R.linkStatus));
    b.appendChild(el('div', { class: 'lv-link-actions row gap6' },
      R.ping,
      el('button', { class: 'btn sm ghost', type: 'button', text: 'NEXT LINK', on: { click: nextLink } }),
      el('button', { class: 'btn sm ghost', type: 'button', text: 'OPEN CONF', on: { click: function () { AOSTasks.show('settings'); } } })
    ));
    return p;
  }
  function renderLink() {
    if (!R.linkName) return;
    const link = AOSLinks.active() || { id: 'offline', name: 'Offline', kind: 'offline', url: '', model: 'lcars-local', ctx: 8192 };
    const st = AOSLinks.status(link.id) || { state: 'unknown' };
    const state = (window.AOSRuntime && AOSRuntime.state()) || 'idle';
    const kind = String(link.kind || 'openai').toUpperCase();
    R.linkName.textContent = link.name || link.id;
    R.linkMeta.textContent = 'KIND ' + kind + ' · MODEL ' + (link.model || '—');
    R.linkUrl.textContent = link.kind === 'offline' ? 'BUILT-IN · NO NETWORK' : (link.url || 'NO ENDPOINT');
    R.linkUrl.title = R.linkUrl.textContent;
    const dotCls = st.state === 'online' ? 'ok' : (st.state === 'checking' ? 'warn lcars-blink' : (st.state === 'auth' ? 'warn' : (st.state === 'offline' ? 'bad' : '')));
    R.linkDot.className = 'dot ' + dotCls;
    R.linkDot.title = String(st.state || 'unknown');
    let txt;
    if (st.state === 'online') {
      const nm = (st.models && st.models.length) || 0;
      txt = 'ONLINE' + (st.ms ? ' · ' + st.ms + ' MS' : ' · READY') + (nm ? ' · ' + nm + (nm === 1 ? ' MODEL' : ' MODELS') : '');
    }
    else if (st.state === 'checking') txt = 'CHECKING LINK…';
    else txt = String(st.error || st.state || 'UNKNOWN').toUpperCase();
    R.linkStatus.textContent = txt;
    R.linkStatus.title = txt;
    R.linkStatus.className = 'lv-link-status' + (st.state === 'online' ? ' ok' : (st.state === 'checking' ? ' warn' : (st.state === 'offline' || st.state === 'auth' ? ' bad' : '')));
    if (R.linkRight) {
      R.linkRight.textContent = 'AGENT · ' + String(state).toUpperCase(); R.linkRight.title = 'AGENT LOOP STATE';
      R.linkRight.className = 'ph-r' + (state !== 'idle' ? ' lcars-blink' : '');
    }
    if (R.ping) { R.ping.disabled = pinging; R.ping.textContent = pinging ? 'PINGING…' : 'PING'; }
  }
  function pingLink() {
    if (pinging) return;
    const link = AOSLinks.active();
    if (!link) return;
    pinging = true;
    renderLink();
    Promise.resolve(AOSLinks.ping(link)).then(function (st) {
      const ok = st && st.ok;
      toast('LINK ' + String(link.name).toUpperCase() + ' · ' + String((st && st.state) || 'UNKNOWN').toUpperCase(), ok ? 'ok' : 'warn');
    }).catch(function (e) {
      toast('PING FAILED — ' + ((e && e.message) || e), 'alert');
    }).then(function () { pinging = false; renderLink(); });
  }
  function nextLink() {
    const enabled = AOSLinks.list().filter(function (l) { return l.enabled !== false; });
    if (enabled.length < 2) { toast('NO OTHER ENABLED AGENT LINK', 'warn'); return; }
    let i = -1;
    for (let k = 0; k < enabled.length; k++) if (enabled[k].id === AOSLinks.activeId()) { i = k; break; }
    const next = enabled[(i + 1) % enabled.length];
    AOSLinks.setActive(next.id);
    toast('AGENT LINK → ' + String(next.name).toUpperCase(), 'ok');
  }

  /* ── CONTEXT WINDOW ─────────────────────────────────────────────────────── */
  function buildCtx() {
    const p = panel('CONTEXT WINDOW', 'data lv-p-ctx', 'SYS · HIST · FREE');
    const b = panelBody(p);
    R.ctxSys = el('i', { class: 'lv-ctx-seg sys' });
    R.ctxHist = el('i', { class: 'lv-ctx-seg hist' });
    R.ctxFree = el('i', { class: 'lv-ctx-seg free' });
    R.ctxBar = el('div', { class: 'lv-ctx-bar', attrs: { 'aria-hidden': 'true' } }, R.ctxSys, R.ctxHist, R.ctxFree);
    b.appendChild(R.ctxBar);
    R.ctxText = el('span', { class: 'lv-ctx-txt', text: '~0 / 0 TOK' });
    R.ctxWarn = el('span', { class: 'tag alert lv-ctx-warn', text: 'HIGH' });
    R.ctxPct = el('b', { class: 'lv-ctx-pct', text: '0%' });
    b.appendChild(el('div', { class: 'lv-ctx-row' }, R.ctxText, R.ctxWarn, R.ctxPct));
    const legend = el('div', { class: 'lv-ctx-legend' });
    function leg(sw, label) {
      const v = el('span', { class: 'lv-leg-v', text: '0' });
      legend.appendChild(el('div', { class: 'lv-leg' }, el('i', { class: 'lv-leg-sw ' + sw, attrs: { 'aria-hidden': 'true' } }), el('span', { class: 'lv-leg-k', text: label }), v));
      return v;
    }
    R.ctxSysV = leg('sys', 'SYSTEM');
    R.ctxHistV = leg('hist', 'HISTORY');
    R.ctxFreeV = leg('free', 'FREE');
    b.appendChild(legend);
    R.ctxMeta = el('div', { class: 'lv-ctx-meta', text: '—' });
    b.appendChild(R.ctxMeta);
    return p;
  }
  function renderCtx() {
    if (!R.ctxBar) return;
    const link = (window.AOSLinks && AOSLinks.active()) || { ctx: 8192, name: '—' };
    let msgs = [];
    try { msgs = (AOSRuntime.currentSession().messages || []); } catch (e) { msgs = []; }
    let sys = 0;
    try { sys = F.approxTokens(AOSRuntime.buildSystemPrompt(link)); } catch (e) { sys = 0; }
    let hist = 0, visible = 0;
    msgs.forEach(function (m) {
      hist += F.approxTokens(m && m.content);
      if (!m.hidden) visible++;
    });
    const ctxMax = Math.max(256, Number(link.ctx) || 8192);
    const used = sys + hist;
    const free = Math.max(0, ctxMax - used);
    const pct = Math.round(used / ctxMax * 100);
    const scale = Math.max(ctxMax, used) || 1;
    R.ctxSys.style.width = (sys / scale * 100).toFixed(2) + '%';
    R.ctxHist.style.width = (hist / scale * 100).toFixed(2) + '%';
    R.ctxFree.style.width = (free / scale * 100).toFixed(2) + '%';
    const warn = pct > 82;
    R.ctxBar.className = 'lv-ctx-bar' + (warn ? ' warn' : '');
    R.ctxText.textContent = '~' + fmtTok(used) + ' / ' + fmtTok(ctxMax) + ' TOK';
    R.ctxPct.textContent = pct + '%'; R.ctxPct.className = 'lv-ctx-pct' + (warn ? ' warn' : '');
    R.ctxWarn.className = 'tag alert lv-ctx-warn' + (warn ? ' on' : '');
    R.ctxSysV.textContent = '~' + fmtTok(sys); R.ctxHistV.textContent = '~' + fmtTok(hist);
    R.ctxFreeV.textContent = fmtTok(free);
    R.ctxMeta.textContent = visible + ' MESSAGE' + (visible === 1 ? '' : 'S') + ' · CTX ' + F.fmtNum(ctxMax) + ' TOK · LINK ' + String(link.name || '—').toUpperCase();
    R.ctxMeta.title = R.ctxMeta.textContent;
  }

  /* ── THROUGHPUT ─────────────────────────────────────────────────────────── */
  function buildThroughput() {
    const p = panel('THROUGHPUT', 'data3 lv-p-tp', 'GENERATION RATE');
    const b = panelBody(p);
    const grid = el('div', { class: 'lv-stats' });
    function st(k) {
      const v = el('span', { class: 'lv-stat-v', text: '0' });
      const cell = grid.appendChild(el('div', { class: 'lv-stat' }, el('span', { class: 'lv-stat-k', text: k }), v));
      return { cell: cell, v: v };
    }
    R.stReq = st('REQUESTS'); R.stErr = st('ERRORS'); R.stIn = st('TOK IN');
    R.stOut = st('TOK OUT'); R.stTps = st('T/S'); R.stMs = st('LAST LATENCY');
    b.appendChild(grid);
    R.spark = el('canvas', { class: 'lv-spark', attrs: { width: '360', height: '50', 'aria-hidden': 'true' } });
    b.appendChild(R.spark);
    b.appendChild(el('button', { class: 'btn sm ghost wide lv-reset', type: 'button', text: 'RESET STATS', on: { click: resetStats } }));
    return p;
  }
  function renderThroughput() {
    if (!R.stReq) return;
    const s = AOSLLM.stats();
    R.stReq.v.textContent = F.fmtNum(s.requests || 0); R.stErr.v.textContent = F.fmtNum(s.errors || 0);
    R.stErr.cell.className = 'lv-stat' + (s.errors ? ' bad' : '');
    R.stIn.v.textContent = fmtTok(s.tokensIn || 0); R.stOut.v.textContent = fmtTok(s.tokensOut || 0);
    R.stTps.v.textContent = (Number(s.lastTps) || 0).toFixed(1); R.stMs.v.textContent = s.lastMs ? F.fmtMs(s.lastMs) : '—';
    drawSpark();
  }
  function resetStats() {
    if (!AOSLLM || typeof AOSLLM.resetStats !== 'function') return;
    AOSLLM.resetStats();
    toast('LLM STATS RESET', 'ok');
    AOSUI.log('LLM STATS RESET', 'ok');
    renderThroughput(); renderLog();
  }
  function drawSpark() {
    const cv = R.spark;
    if (!cv || typeof cv.getContext !== 'function') return;
    const rect = cv.getBoundingClientRect ? cv.getBoundingClientRect() : null;
    if (!rect || rect.width < 20 || rect.height < 12) return;      /* task hidden */
    const w = Math.round(rect.width), h = Math.round(rect.height);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const cBar = cssVar('--lcars-data-3'), cHot = cssVar('--lcars-flash'), cErr = cssVar('--lcars-alert'), cDim = cssVar('--aos-faint');
    const hist = (AOSLLM.stats().history || []).slice(-SPARK_BARS);
    ctx.globalAlpha = 1; ctx.fillStyle = cDim; ctx.fillRect(0, h - 1, w, 1);
    ctx.font = '700 9px Antonio, sans-serif';
    ctx.textBaseline = 'top';
    if (!hist.length) { ctx.globalAlpha = 0.75; ctx.fillText('NO GENERATIONS YET', 6, Math.round(h / 2) - 4); ctx.globalAlpha = 1; return; }
    let max = 0;
    hist.forEach(function (x) { if (x.ok !== false) max = Math.max(max, Number(x.tps) || 0); });
    if (!max) max = 1;
    const slot = w / SPARK_BARS;
    const bw = Math.max(2, Math.floor(slot - 2));
    const top = 14, base = h - 1;
    for (let i = 0; i < hist.length; i++) {
      const x = hist[i];
      const x0 = Math.round(w - (hist.length - i) * slot + (slot - bw) / 2);
      if (x0 + bw < 1) continue;
      if (x.ok === false) {
        const eh = Math.max(4, Math.round(h * 0.28));
        ctx.fillStyle = cErr; ctx.fillRect(x0, base - eh, bw, eh); ctx.fillRect(x0, 2, bw, 2);
        continue;
      }
      const bh = Math.max(2, Math.round((Number(x.tps) || 0) / max * (base - top)));
      ctx.fillStyle = i === hist.length - 1 ? cHot : cBar;
      ctx.fillRect(x0, base - bh, bw, bh);
    }
    ctx.globalAlpha = 0.8; ctx.fillStyle = cDim;
    ctx.fillText('T/S · LAST ' + hist.length + ' · MAX ' + max.toFixed(1), 6, 3);
    ctx.globalAlpha = 1;
  }

  /* ── AGENT LOOP TRACE ───────────────────────────────────────────────────── */
  function buildTrace() {
    const p = panel('AGENT LOOP TRACE', 'nav2 lv-p-trace', 'LOOP EVENTS');
    R.traceCount = $('.ph-r', p);
    const b = panelBody(p);
    R.trace = el('div', { class: 'lv-trace' });
    b.appendChild(R.trace);
    return p;
  }
  function renderTrace() {
    if (!R.trace) return;
    clear(R.trace);
    const all = (window.AOSRuntime && AOSRuntime.trace()) || [];
    const list = all.slice(-TRACE_MAX).reverse();
    if (R.traceCount) R.traceCount.textContent = all.length ? (list.length + ' EVENTS') : 'LOOP EVENTS';
    if (!list.length) { R.trace.appendChild(empty('NO AGENT ACTIVITY YET — ASK THE AGENT IN COMM')); return; }
    list.forEach(function (e) {
      const kind = String(e.kind || 'llm').toLowerCase();
      R.trace.appendChild(el('div', { class: 'lv-tr kind-' + kind },
        el('time', { class: 'lv-tr-time', text: F.timeStr(new Date(e.t)) }),
        el('span', { class: 'lv-tr-kind', text: TRACE_KIND[kind] || kind.toUpperCase() }),
        el('span', { class: 'lv-tr-text', text: e.text || '—', title: e.text || '' }),
        el('span', { class: 'lv-tr-ms', text: e.ms ? F.fmtMs(e.ms) : '' })
      ));
    });
  }

  /* ── TOOL REGISTRY ──────────────────────────────────────────────────────── */
  function buildTools() {
    const p = panel('TOOL REGISTRY', 'data lv-p-tools', '0 TOOLS');
    R.toolsCount = $('.ph-r', p);
    const b = panelBody(p);
    R.tools = el('div', { class: 'lv-tools' });
    b.appendChild(R.tools);
    return p;
  }
  function renderTools() {
    if (!R.tools) return;
    clear(R.tools);
    const list = AOSTools.list() || [];
    if (R.toolsCount) R.toolsCount.textContent = list.length + ' TOOL' + (list.length === 1 ? '' : 'S');
    if (!list.length) { R.tools.appendChild(empty('NO TOOLS REGISTERED')); return; }
    list.forEach(function (t) {
      const ok = t.lastOk === true, bad = t.lastOk === false;
      const last = String(t.last || '');
      const snippet = last ? F.truncate(last.replace(/\s+/g, ' '), 80) : 'NEVER CALLED';
      R.tools.appendChild(el('div', { class: 'lv-tool' },
        el('div', { class: 'lv-tool-top' },
          el('span', { class: 'dot ' + (ok ? 'ok' : (bad ? 'bad' : '')), title: bad ? 'LAST CALL FAILED' : (ok ? 'LAST CALL OK' : 'NOT CALLED'), attrs: { 'aria-hidden': 'true' } }),
          el('span', { class: 'lv-tool-name', text: t.name, title: t.name }),
          el('span', { class: 'lv-tool-calls', text: 'CALLS ' + (t.calls || 0) }),
          el('span', { class: 'lv-tool-ms', text: t.calls ? F.fmtMs(t.lastMs || 0) : '' })
        ),
        el('div', { class: 'lv-tool-desc', text: t.desc || '', title: t.desc || '' }),
        el('div', { class: 'lv-tool-last' + (bad ? ' err' : ''), text: snippet, title: last || 'NO RESULT YET' })
      ));
    });
  }

  /* ── GENERATION LOG ─────────────────────────────────────────────────────── */
  function buildLog() {
    const p = panel('GENERATION LOG', 'frame2 lv-p-log flush', '0 GENERATIONS');
    R.logCount = $('.ph-r', p);
    const b = panelBody(p);
    R.log = el('div', { class: 'lv-log' });
    b.appendChild(R.log);
    return p;
  }
  function renderLog() {
    if (!R.log) return;
    clear(R.log);
    const hist = (AOSLLM.stats().history || []).slice(-LOG_MAX).reverse();
    if (R.logCount) R.logCount.textContent = hist.length + ' GENERATION' + (hist.length === 1 ? '' : 'S');
    if (!hist.length) { R.log.appendChild(empty('NO GENERATIONS RECORDED — ASK THE AGENT IN COMM OR RUN A WORKFLOW')); return; }
    const tbl = el('table', { class: 'tbl lv-log-tbl' },
      el('thead', {}, el('tr', {},
        el('th', { text: 'TIME' }), el('th', { text: 'MODEL' }), el('th', { text: 'LINK' }),
        el('th', { class: 'num', text: 'IN' }), el('th', { class: 'num', text: 'OUT' }),
        el('th', { class: 'num', text: 'MS' }), el('th', { class: 'num', text: 'T/S' }),
        el('th', { text: 'STATUS' })
      )));
    const tb = el('tbody');
    hist.forEach(function (h) {
      const ok = h.ok !== false;
      const err = String(h.error || 'ERROR').replace(/\s+/g, ' ');
      const status = ok ? 'OK' : 'ERR · ' + F.truncate(err, 90);
      tb.appendChild(el('tr', { class: ok ? 'lv-ok' : 'lv-err' },
        el('td', { class: 'lv-log-time', text: F.timeStr(new Date(h.t)) }),
        el('td', { class: 'lv-log-model mono', text: h.model || '—', title: h.model || '' }),
        el('td', { class: 'lv-log-link', text: h.link || '—', title: h.link || '' }),
        el('td', { class: 'num', text: F.fmtNum(h.in || 0) }), el('td', { class: 'num', text: F.fmtNum(h.out || 0) }),
        el('td', { class: 'num', text: String(Math.round(Number(h.ms) || 0)) }), el('td', { class: 'num', text: (Number(h.tps) || 0).toFixed(1) }),
        el('td', { class: 'lv-log-status' + (ok ? '' : ' err'), text: status, title: ok ? 'OK' : err })
      ));
    });
    tbl.appendChild(tb);
    R.log.appendChild(tbl);
  }

  /* ── lifecycle ──────────────────────────────────────────────────────────── */
  function renderAll() {
    renderLink(); renderCtx(); renderThroughput(); renderTrace(); renderTools(); renderLog();
  }
  function redrawSpark() { if (R.root && !R.root.hidden) drawSpark(); }

  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = { root: root };
    root.appendChild(buildLink()); root.appendChild(buildCtx()); root.appendChild(buildThroughput());
    root.appendChild(buildTrace()); root.appendChild(buildTools()); root.appendChild(buildLog());

    Store.on('link:status', renderLink);
    Store.on('links:change', function () { renderLink(); renderCtx(); });
    Store.on('agent:state', renderLink);
    Store.on('llm:stats', function () { renderThroughput(); renderLog(); });
    Store.on('agent:trace', renderTrace);
    Store.on('tool:call', renderTools);
    Store.on('agent:message', renderCtx);
    Store.on('agent:cleared', renderCtx);
    Store.on('agent:selected', renderCtx);
    Store.on('task:change', renderCtx);
    Store.on('theme:change', function () { renderCtx(); drawSpark(); });

    window.addEventListener('resize', F.debounce(redrawSpark, 120));
    if (typeof window.ResizeObserver === 'function' && R.spark) {
      try { new window.ResizeObserver(redrawSpark).observe(R.spark); } catch (e) {}
    }

    renderAll();
  }

  AOSTasks.register({
    id: 'llmview', no: 12, name: 'LLM', glyph: '◎', color: 'data-2',
    tagline: 'MODEL OVERVIEW', title: 'LLM // MODEL OVERVIEW',
    mount: mount,
    onShow: function () { renderAll(); if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(redrawSpark); }
  });
})();
