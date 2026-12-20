/* OPS — COMMAND OVERVIEW (task 01)
   The bridge wall: chronometer · system · palette (left), mission board ·
   agent links · workflow queue (centre), LLM overview · agent trace · event
   log (right). Everything updates live from AOSStore events. */
(function () {
  'use strict';
  const { el, $, $$, clear, toast } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  let R = {};            /* element refs */
  let sysData = null;
  let timers = [];
  let mounted = false;

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
  }
  function greeting() {
    const h = new Date().getHours();
    const prefs = Store.get('prefs', {}) || {};
    const name = String(prefs.name || 'CAPTAIN').toUpperCase();
    const g = h < 5 ? 'GOOD NIGHT' : h < 12 ? 'GOOD MORNING' : h < 18 ? 'GOOD AFTERNOON' : 'GOOD EVENING';
    return g + ', ' + name;
  }
  function panel(title, cls, right, grow) {
    return el('section', { class: 'panel ' + cls + (grow ? ' grow' : '') },
      el('header', { class: 'panel-h' }, el('span', { text: title }), right ? el('span', { class: 'ph-r', text: right }) : null));
  }
  function panelBody(p) { const b = el('div', { class: 'panel-b' }); p.appendChild(b); return b; }

  /* ── left column ────────────────────────────────────────────────────────── */
  function buildChrono() {
    const p = panel('CHRONOMETER', 'frame', 'SHIP TIME');
    const b = panelBody(p);
    b.appendChild(el('div', { class: 'ov-time', text: '--:--:--' }));
    b.appendChild(el('div', { class: 'ov-date', text: '—' }));
    const meta = el('div', { class: 'ov-meta' },
      el('span', {}, 'STARDATE ', el('b', { text: '—' })),
      el('span', {}, 'UPTIME ', el('b', { text: '—' }))
    );
    b.appendChild(meta);
    R.time = $('.ov-time', b);
    R.date = $('.ov-date', b);
    R.stardate = $('b', meta);
    R.uptime = $$('b', meta)[1];
    return p;
  }
  function buildSystem() {
    const p = panel('SYSTEM', 'data3', 'TELEMETRY');
    const b = panelBody(p);
    const ros = el('div', { class: 'ov-ros' });
    function ro(k) {
      const v = el('span', { class: 'ro-v', text: '—' });
      const kk = el('span', { class: 'ro-k', text: k });
      ros.appendChild(el('div', { class: 'ro' }, kk, v));
      return v;
    }
    R.cpu = ro('CPU');
    R.mem = ro('MEM');
    R.temp = ro('TEMP');
    b.appendChild(ros);
    R.cores = el('div', { class: 'ov-cores', attrs: { 'aria-hidden': 'true' } });
    b.appendChild(R.cores);
    R.host = el('div', { class: 'ov-host', text: '—' });
    b.appendChild(R.host);
    return p;
  }
  function buildPalette() {
    const p = panel('LCARS PALETTE', 'primary', '24 THEMES');
    const b = panelBody(p);
    R.palName = el('div', { class: 'ov-pal-name', text: '—' });
    R.palSub = el('div', { class: 'ov-pal-sub', text: '—' });
    b.appendChild(R.palName); b.appendChild(R.palSub);
    const sw = el('div', { class: 'ov-sw' });
    ['frame', 'primary', 'data', 'nav', 'alert', 'flash'].forEach(function (r) {
      sw.appendChild(el('i', { style: 'background: var(--lcars-' + r + ')' }));
    });
    b.appendChild(sw);
    const btns = el('div', { class: 'row gap6', style: 'margin-top:8px' },
      el('button', { class: 'btn sm nav grow', type: 'button', text: 'CYCLE THEME ⟳', on: { click: function () { AOSTheme.cycle(1); } } }),
      el('button', { class: 'btn sm ghost', type: 'button', text: 'CONF', on: { click: function () { AOSTasks.show('settings'); } } })
    );
    b.appendChild(btns);
    return p;
  }

  /* ── centre column ──────────────────────────────────────────────────────── */
  function buildMission() {
    const p = panel('MISSION BOARD', 'frame2', 'TASK LAUNCH');
    const b = panelBody(p);
    R.greet = el('div', { class: 'ov-greet', text: '—' });
    R.greetSub = el('div', { class: 'ov-greet-sub', text: '—' });
    b.appendChild(R.greet); b.appendChild(R.greetSub);
    const grid = el('div', { class: 'ov-launch' });
    AOSTasks.list().forEach(function (t) {
      grid.appendChild(el('button', {
        class: 'ov-task', type: 'button', style: '--tc: var(--lcars-' + t.color + ')', title: t.title,
        on: { click: function () { AOSTasks.show(t.id); } }
      },
        el('span', { class: 'ot-no', text: F.pad2(t.no) }),
        el('span', { class: 'ot-name', text: t.name }),
        el('span', { class: 'ot-sub', text: t.tagline || '' })
      ));
    });
    b.appendChild(grid);
    return p;
  }
  function buildLinks() {
    const p = panel('AGENT LINKS', 'data', 'LINK HEALTH');
    const b = panelBody(p);
    R.links = el('div');
    b.appendChild(R.links);
    const row = el('div', { class: 'row gap6', style: 'margin-top:8px' },
      el('button', { class: 'btn sm data2', type: 'button', text: 'PING ALL', on: { click: pingAll } }),
      el('button', { class: 'btn sm ghost grow', type: 'button', text: 'OPEN COMM', on: { click: function () { AOSTasks.show('comm'); } } })
    );
    b.appendChild(row);
    return p;
  }
  function renderLinks() {
    if (!R.links) return;
    clear(R.links);
    const activeId = AOSLinks.activeId();
    AOSLinks.list().forEach(function (l) {
      const st = l.status || { state: 'unknown' };
      const dot = st.state === 'online' ? 'ok' : (st.state === 'checking' ? 'warn lcars-blink' : (st.state === 'auth' ? 'warn' : (st.state === 'offline' ? 'bad' : '')));
      const isActive = l.id === activeId;
      const btn = isActive
        ? el('span', { class: 'tag primary', text: 'ACTIVE' })
        : el('button', { class: 'btn xs ghost', type: 'button', text: 'SET', on: { click: function () { AOSLinks.setActive(l.id); renderLinks(); renderLlm(); } } });
      R.links.appendChild(el('div', { class: 'ov-link' + (isActive ? ' active' : '') },
        el('span', { class: 'dot ' + dot, title: st.state }),
        el('div', { style: 'min-width:0' },
          el('div', { class: 'ol-name', text: l.name }),
          el('div', { class: 'ol-sub', text: l.kind === 'offline' ? 'built-in · no network' : (l.url || '') + ' · ' + (l.model || '') })
        ),
        el('div', { class: 'row gap6' },
          el('span', { class: 'ol-ms', text: st.state === 'online' ? (st.ms ? st.ms + ' MS' : 'READY') : (st.error || st.state).toString().slice(0, 18) }),
          btn
        )
      ));
    });
  }
  function pingAll() {
    toast('PINGING AGENT LINKS…');
    AOSLinks.pingAll().then(function () { renderLinks(); renderLlm(); });
  }
  function buildFlows() {
    const p = panel('WORKFLOW QUEUE', 'nav', 'AGENTIC PROCESSES', true);
    const b = panelBody(p);
    R.flows = el('div');
    b.appendChild(R.flows);
    const row = el('div', { class: 'row gap6', style: 'margin-top:8px' },
      el('button', { class: 'btn sm nav2 grow', type: 'button', text: 'OPEN AGENT OPS', on: { click: function () { AOSTasks.show('agentops'); } } }),
      el('button', { class: 'btn sm ghost', type: 'button', text: 'OPEN COMM', on: { click: function () { AOSTasks.show('comm'); } } })
    );
    b.appendChild(row);
    return p;
  }
  function renderFlows() {
    if (!R.flows) return;
    clear(R.flows);
    const runs = AOSWorkflows.runs();
    const activeRun = AOSWorkflows.activeRun();
    AOSWorkflows.list().forEach(function (w) {
      const running = activeRun && activeRun.wfId === w.id && activeRun.status === 'running';
      const last = runs.find(function (r) { return r.wfId === w.id; });
      let sub = w.steps.length + ' steps · ' + (w.desc || '');
      if (running) sub = (activeRun.steps.filter(function (s) { return s.status === 'done'; }).length) + ' / ' + activeRun.steps.length + ' steps — RUNNING';
      else if (last) sub = 'last: ' + String(last.status).toUpperCase() + ' · ' + F.relTime(last.endedAt || last.startedAt) + ' · ' + w.steps.length + ' steps';
      R.flows.appendChild(el('div', { class: 'ov-wf' },
        el('div', { style: 'min-width:0' },
          el('div', { class: 'wf-name', text: w.name }),
          el('div', { class: 'wf-sub', text: sub, title: w.desc || '' })
        ),
        el('div', { class: 'wf-actions' },
          el('span', { class: 'dot ' + (running ? 'flash lcars-blink-fast' : (last ? (last.status === 'done' ? 'ok' : last.status === 'error' ? 'bad' : 'warn') : '')) }),
          el('button', {
            class: 'btn xs' + (running ? ' data3' : ''), type: 'button', text: running ? '…' : 'RUN', disabled: running,
            on: { click: function () { runWf(w); } }
          })
        )
      ));
    });
  }
  function runWf(w) {
    toast('WORKFLOW ' + w.name + ' STARTED');
    AOSWorkflows.run(w.id, { input: '' }).then(function (run) {
      toast('WORKFLOW ' + w.name + ' → ' + String(run.status).toUpperCase(), run.status === 'done' ? 'ok' : 'warn');
    }).catch(function (e) { toast(e.message || 'workflow error', 'alert'); });
  }

  /* ── right column ───────────────────────────────────────────────────────── */
  function buildLlm() {
    const p = panel('LLM OVERVIEW', 'data2', 'MODEL · CONTEXT · THROUGHPUT');
    const b = panelBody(p);
    const top = el('div', { class: 'ov-llm-top' });
    R.llmLink = el('div', { class: 'ov-llm-link', text: '—' });
    R.llmState = el('span', { class: 'tag', text: 'IDLE' });
    top.appendChild(R.llmLink); top.appendChild(R.llmState);
    b.appendChild(top);
    R.llmModel = el('div', { class: 'ov-llm-model', text: '—' });
    b.appendChild(R.llmModel);
    R.ctxBar = el('div', { class: 'bar' }, el('i'));
    b.appendChild(el('div', { style: 'margin-top:8px' }, R.ctxBar));
    const ctxRow = el('div', { class: 'ov-ctx-row' });
    R.ctxText = el('span', { text: '~0 / 0 TOKENS' });
    R.ctxPct = el('b', { text: '0%' });
    ctxRow.appendChild(R.ctxText); ctxRow.appendChild(R.ctxPct);
    b.appendChild(ctxRow);
    const stats = el('div', { class: 'ov-stats4' });
    function st(k) {
      const v = el('span', { class: 'os-v', text: '0' });
      stats.appendChild(el('div', { class: 'ov-stat' }, el('span', { class: 'os-k', text: k }), v));
      return v;
    }
    R.sReq = st('REQ'); R.sTok = st('TOKENS'); R.sTps = st('T/S'); R.sMs = st('LAT');
    b.appendChild(stats);
    R.spark = el('canvas', { class: 'ov-spark', attrs: { width: '248', height: '46', 'aria-hidden': 'true' } });
    b.appendChild(R.spark);
    const row = el('div', { class: 'row gap6', style: 'margin-top:8px' },
      el('button', { class: 'btn sm data3 grow', type: 'button', text: 'OPEN LLM', on: { click: function () { AOSTasks.show('llmview'); } } }),
      el('button', { class: 'btn sm ghost', type: 'button', text: 'OPEN COMM', on: { click: function () { AOSTasks.show('comm'); } } })
    );
    b.appendChild(row);
    return p;
  }
  function drawSpark() {
    const cv = R.spark; if (!cv || !cv.getContext) return;
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    const hist = AOSLLM.stats().history.slice(-24);
    if (!hist.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.font = '9px Antonio, sans-serif';
      ctx.fillText('NO GENERATIONS YET', 6, h / 2 + 3);
      return;
    }
    const max = Math.max(1, Math.max.apply(null, hist.map(function (x) { return x.tps || 0; })));
    const bw = w / Math.max(hist.length, 24);
    hist.forEach(function (x, i) {
      const bh = Math.max(2, (x.tps || (x.ok ? 1 : 0)) / max * (h - 4));
      ctx.fillStyle = x.ok ? cssVar('--lcars-data-2') : cssVar('--lcars-alert');
      ctx.fillRect(i * bw + 1, h - bh, Math.max(1, bw - 2), bh);
    });
  }
  function renderLlm() {
    if (!R.llmLink) return;
    const link = AOSLinks.active();
    const st = AOSLinks.status(link.id);
    const stats = AOSLLM.stats();
    const session = AOSRuntime.currentSession();
    const est = F.approxTokens(AOSRuntime.buildSystemPrompt(link)) + session.messages.reduce(function (n, m) { return n + F.approxTokens(m.content); }, 0);
    const ctxMax = Number(link.ctx) || 8192;
    const pct = Math.min(100, Math.round(est / ctxMax * 100));
    R.llmLink.textContent = link.name;
    R.llmModel.textContent = (link.kind === 'offline' ? 'OFFLINE SHIP\'S COMPUTER' : link.kind.toUpperCase() + ' · ' + (link.url || '') + ' · ' + link.model);
    R.llmState.textContent = AOSRuntime.state().toUpperCase();
    R.llmState.className = 'tag ' + (AOSRuntime.state() === 'idle' ? (st.state === 'online' ? 'primary' : 'ghost') : 'frame lcars-blink');
    R.ctxBar.firstChild.style.width = pct + '%';
    R.ctxBar.className = 'bar' + (pct > 82 ? ' warn' : '');
    R.ctxText.textContent = '~' + (est >= 1000 ? (est / 1000).toFixed(1) + 'K' : est) + ' / ' + (ctxMax >= 1000 ? (ctxMax / 1000).toFixed(0) + 'K' : ctxMax) + ' TOKENS';
    R.ctxPct.textContent = pct + '%';
    R.sReq.textContent = String(stats.requests);
    R.sTok.textContent = stats.tokensIn + stats.tokensOut >= 1000 ? ((stats.tokensIn + stats.tokensOut) / 1000).toFixed(1) + 'K' : String(stats.tokensIn + stats.tokensOut);
    R.sTps.textContent = (stats.lastTps || 0).toFixed(1);
    R.sMs.textContent = stats.lastMs ? (stats.lastMs >= 1000 ? (stats.lastMs / 1000).toFixed(1) + 'S' : stats.lastMs + 'MS') : '—';
    drawSpark();
  }

  function buildTrace() {
    const p = panel('AGENT TRACE', 'nav2', 'LOOP EVENTS');
    const b = panelBody(p);
    R.trace = el('div', { class: 'ov-trace' });
    b.appendChild(R.trace);
    return p;
  }
  function renderTrace() {
    if (!R.trace) return;
    clear(R.trace);
    const t = AOSRuntime.trace().slice(-6).reverse();
    if (!t.length) { R.trace.appendChild(el('div', { class: 'ov-empty', text: 'NO AGENT ACTIVITY YET — ASK THE AGENT IN COMM' })); return; }
    t.forEach(function (e) {
      R.trace.appendChild(el('div', { class: 'tr kind-' + e.kind },
        el('time', { text: F.timeStr(new Date(e.t)).slice(0, 5) }),
        el('span', { class: 'tg', text: e.kind.toUpperCase() + ' · ' + e.text })
      ));
    });
  }
  function buildLog() {
    const p = panel('EVENT LOG', 'frame2', 'SYSTEM MESSAGES', true);
    const b = panelBody(p);
    R.log = el('div', { class: 'ov-log' });
    b.appendChild(R.log);
    return p;
  }
  function renderLog() {
    if (!R.log) return;
    clear(R.log);
    const evs = AOSUI.events().slice(-30).reverse().slice(0, 9);
    if (!evs.length) { R.log.appendChild(el('div', { class: 'ov-empty', text: 'NO EVENTS RECORDED' })); return; }
    evs.forEach(function (e) {
      R.log.appendChild(el('div', { class: 'ev kind-' + e.kind },
        el('time', { text: F.timeStr(new Date(e.t)).slice(0, 5) }),
        el('span', { class: 'tg', text: e.text })
      ));
    });
  }

  /* ── live updates ───────────────────────────────────────────────────────── */
  function tickClock() {
    if (!R.time) return;
    const d = new Date();
    R.time.textContent = F.timeStr(d);
    R.date.textContent = F.dateStr(d);
    R.stardate.textContent = F.stardate(d).toFixed(1);
    if (sysData) R.uptime.textContent = F.fmtDuration(sysData.uptime);
    if (R.greet && (tickClock.n = (tickClock.n || 0) + 1) % 20 === 0) {
      R.greet.textContent = greeting();
    }
  }
  function refreshSys() {
    AOSBridge.sys().then(function (s) {
      sysData = s;
      if (!R.cpu) return;
      const memPct = s.mem.total ? Math.round(s.mem.used / s.mem.total * 100) : 0;
      R.cpu.textContent = s.cpu.toFixed(0) + '%';
      R.mem.textContent = memPct + '%';
      R.temp.textContent = s.temp == null ? 'N/A' : s.temp.toFixed(0) + '°';
      clear(R.cores);
      (s.coresPct || []).forEach(function (p) {
        R.cores.appendChild(el('i', { class: p > 88 ? 'hot' : '', style: 'height:' + Math.max(4, p) + '%' }));
      });
      R.host.textContent = s.host + ' · ' + s.cores + ' CORES · ' + (s.simulated ? 'SIMULATED TELEMETRY' : s.kernel + ' · ' + s.arch);
      if (R.uptime) R.uptime.textContent = F.fmtDuration(s.uptime);
    }).catch(function () {});
  }
  function renderPalette() {
    const t = AOSTheme.current();
    if (R.palName) R.palName.textContent = t.name;
    if (R.palSub) R.palSub.textContent = t.label + ' · ' + (t.index + 1) + ' / ' + t.total + ' · FLAT LCARS';
  }
  function renderGreetSub() {
    const active = AOSLinks.active();
    const theme = AOSTheme.current();
    R.greetSub.textContent = 'AGENT LINK ' + active.name.toUpperCase() + ' · PALETTE ' + theme.name.toUpperCase() + ' · ' + AOSTasks.list().length + ' TASKS INSTALLED';
  }

  /* ── mount ──────────────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};

    const colA = el('div', { class: 'ov-col a' }, buildChrono(), buildSystem(), buildPalette());
    const colB = el('div', { class: 'ov-col b' }, buildMission(), buildLinks(), buildFlows());
    const colC = el('div', { class: 'ov-col c' }, buildLlm(), buildTrace(), buildLog());
    root.appendChild(colA); root.appendChild(colB); root.appendChild(colC);

    /* subscriptions */
    Store.on('link:status', function () { renderLinks(); renderLlm(); });
    Store.on('links:change', function () { renderLinks(); renderLlm(); renderGreetSub(); });
    Store.on('llm:stats', renderLlm);
    Store.on('agent:state', renderLlm);
    Store.on('agent:trace', renderTrace);
    Store.on('log:add', renderLog);
    ['wf:run', 'wf:step', 'wf:done', 'wf:defs'].forEach(function (evt) { Store.on(evt, renderFlows); });
    Store.on('theme:change', function () { renderPalette(); renderGreetSub(); drawSpark(); });
    Store.on('task:change', function () { renderLlm(); });

    /* first paint */
    R.greet.textContent = greeting();
    renderGreetSub();
    renderPalette();
    renderLinks();
    renderFlows();
    renderLlm();
    renderTrace();
    renderLog();
    tickClock();
    refreshSys();

    timers.push(setInterval(tickClock, 1000));
    timers.push(setInterval(refreshSys, 2600));
  }

  AOSTasks.register({
    id: 'overview', no: 1, name: 'OPS', glyph: '◉', color: 'frame-2',
    tagline: 'COMMAND OVERVIEW', title: 'OPS // COMMAND OVERVIEW',
    mount: mount,
    onShow: function () {
      renderLlm(); renderLinks(); renderFlows(); renderTrace(); renderLog(); renderPalette();
      R.greet.textContent = greeting(); renderGreetSub(); refreshSys();
    }
  });
})();
