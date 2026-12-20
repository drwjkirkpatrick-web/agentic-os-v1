/* ══════════════════════════════════════════════════════════════════════════
   AGENTIC OS v1 — shell bootstrap (js/os.js)
   Builds the LCARS rails from the task registry, wires the top bar, the
   telemetry / LLM rail, the footer command bar, shortcuts and the boot
   sequence, then initialises the agent layer.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const { el, $, $$, clear, toast, log, dialog } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  const R = {};                 /* shell refs */
  let bootActive = false;
  let bootTimers = [];

  /* ── left rail: one LCARS pill per task ─────────────────────────────────── */
  function buildRail() {
    const rail = $('#rail-left');
    clear(rail);
    AOSTasks.list().forEach(function (t) {
      rail.appendChild(el('button', {
        class: 'rail-btn', type: 'button', dataset: { task: t.id, color: t.color }, title: t.title,
        attrs: { 'aria-label': t.title },
        on: { click: function () { AOSTasks.show(t.id); } }
      },
        el('span', { class: 'rb-g', text: t.glyph }),
        el('span', { class: 'rb-no', text: F.pad2(t.no) }),
        el('span', { class: 'rb-t', text: t.name })
      ));
    });
  }
  function syncNav(def) {
    $$('.rail-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.task === def.id); });
    const total = AOSTasks.list().length;
    $('#task-kicker').textContent = 'TASK ' + F.pad2(def.no) + ' / ' + F.pad2(total);
    $('#task-title').textContent = def.title;
    document.title = def.title + ' — Agentic OS v1';
  }

  /* ── right telemetry rail ───────────────────────────────────────────────── */
  function rcard(kind, title, right) {
    const b = el('div', { class: 'rcard-b' });
    const card = el('section', { class: 'rcard ' + kind },
      el('header', { class: 'rcard-h' }, el('span', { text: title }), el('span', { class: 'rh-r', text: right || '' })),
      b
    );
    return { card: card, b: b };
  }
  function miniRow(label) {
    const bar = el('i');
    const val = el('span', { class: 'mv', text: '—' });
    const row = el('div', { class: 'mini-row' }, el('span', { class: 'k', text: label }), el('div', { class: 'bar thin' }, bar), val);
    return { row: row, bar: bar, val: val };
  }

  function buildRailRight() {
    const rail = $('#rail-right');
    clear(rail); R.railRight = rail;

    /* clock */
    const c1 = rcard('frame', 'SHIP CLOCK', 'LCARS 2381');
    R.rTime = el('div', { class: 'rail-time', text: '--:--:--' });
    R.rDate = el('div', { class: 'rail-date', text: '—' });
    R.rStardate = el('b', { text: '—' });
    c1.b.append(R.rTime, R.rDate,
      el('div', { class: 'rail-line', style: 'margin-top:4px' }, el('span', { class: 'k', text: 'STARDATE' }), R.rStardate));
    rail.appendChild(c1.card);

    /* llm overview */
    const c2 = rcard('data', 'LLM OVERVIEW', 'LIVE');
    R.rLinkDot = el('span', { class: 'dot' });
    R.rLinkName = el('span', { class: 'trunc', text: '—' });
    R.rModel = el('b', { text: '—' });
    R.rCtxBar = el('i');
    R.rTokens = el('b', { text: '—' });
    R.rState = el('b', { text: 'IDLE' });
    R.rTps = el('b', { text: '0.0' });
    c2.b.append(
      el('div', { class: 'rail-line' }, el('span', { class: 'k', text: 'LINK' }), el('b', { style: 'display:inline-flex;align-items:center;gap:5px;min-width:0' }, R.rLinkDot, R.rLinkName)),
      el('div', { class: 'rail-line' }, el('span', { class: 'k', text: 'MODEL' }), R.rModel),
      el('div', { class: 'bar', style: 'margin-top:2px' }, R.rCtxBar),
      el('div', { class: 'rail-line' }, el('span', { class: 'k', text: 'CONTEXT' }), R.rTokens),
      el('div', { class: 'rail-line' }, el('span', { class: 'k', text: 'AGENT' }), R.rState),
      el('div', { class: 'rail-line' }, el('span', { class: 'k', text: 'SPEED · T/S' }), R.rTps)
    );
    const sep = el('div', { style: 'height:1px;background:var(--aos-line);margin:4px 0 2px' });
    R.miniCpu = miniRow('CPU'); R.miniMem = miniRow('MEM'); R.miniTemp = miniRow('TEMP');
    c2.b.append(sep, R.miniCpu.row, R.miniMem.row, R.miniTemp.row);
    rail.appendChild(c2.card);

    /* theme */
    const c3 = rcard('primary', 'THEME', '24 PALETTES');
    R.rPalName = el('div', { style: 'font-size:1.12rem;font-weight:700;letter-spacing:.04em;color:var(--lcars-text-data);line-height:1.05;text-transform:uppercase', text: '—' });
    R.rPalSub = el('div', { class: 'rail-date', style: 'text-align:left;margin-top:2px', text: '—' });
    const sw = el('div', { class: 'swatches' });
    ['frame', 'primary', 'data', 'nav', 'alert', 'flash'].forEach(function (r) { sw.appendChild(el('i', { style: 'background: var(--lcars-' + r + ')' })); });
    c3.b.append(R.rPalName, R.rPalSub, sw,
      el('button', { class: 'btn sm primary wide', type: 'button', text: 'CYCLE THEME ⟳', style: 'margin-top:4px', on: { click: function () { AOSTheme.cycle(1); } } })
    );
    rail.appendChild(c3.card);

    /* event log */
    const c4 = rcard('data3', 'EVENT LOG', 'LIVE');
    R.rLog = el('div', { class: 'rail-log' });
    c4.b.appendChild(R.rLog);
    rail.appendChild(c4.card);
  }

  function applyThemeUI() {
    const t = AOSTheme.current();
    $('#theme-name').textContent = t.name;
    if (R.rPalName) {
      R.rPalName.textContent = t.name;
      R.rPalSub.textContent = t.label + ' · ' + (t.index + 1) + ' / ' + t.total;
    }
  }

  function syncRailClock() {
    const d = new Date();
    const sd = F.stardate(d);
    $('#top-time').textContent = F.hmStr(d);
    $('#top-stardate').textContent = sd.toFixed(1);
    if (R.rTime) {
      R.rTime.textContent = F.timeStr(d);
      R.rDate.textContent = F.dateStr(d);
      R.rStardate.textContent = sd.toFixed(1);
    }
  }

  function refreshSysRail() {
    AOSBridge.sys().then(function (s) {
      R.lastSys = s;
      if (!R.miniCpu) return;
      const memPct = s.mem.total ? Math.round(s.mem.used / s.mem.total * 100) : 0;
      const set = function (row, pct, txt, warnAt) {
        row.bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
        row.bar.parentNode.className = 'bar thin' + (pct >= warnAt ? ' warn' : '');
        row.val.textContent = txt;
      };
      set(R.miniCpu, s.cpu, s.cpu.toFixed(0) + '%', 90);
      set(R.miniMem, memPct, memPct + '%', 90);
      if (s.temp == null) { R.miniTemp.bar.style.width = '0%'; R.miniTemp.val.textContent = 'N/A'; }
      else { set(R.miniTemp, Math.min(100, s.temp), s.temp.toFixed(0) + '°', 80); }
    }).catch(function () {});
  }

  function linkDotClass(state) {
    return state === 'online' ? 'ok' : state === 'checking' ? 'warn lcars-blink' : (state === 'auth' ? 'warn' : (state === 'offline' ? 'bad' : ''));
  }
  function updateLinkUI() {
    const link = AOSLinks.active();
    const st = AOSLinks.status(link.id);
    $('#top-link-name').textContent = link.id.toUpperCase();
    $('#top-link-dot').className = 'dot ' + linkDotClass(st.state);
    if (R.rLinkDot) {
      R.rLinkDot.className = 'dot ' + linkDotClass(st.state);
      R.rLinkName.textContent = link.name;
      R.rModel.textContent = link.kind === 'offline' ? 'OFFLINE CORE' : (link.model || '—');
    }
  }

  function updateAgentUI(state) {
    const s = state || AOSRuntime.state();
    const elTop = $('#top-agent');
    elTop.textContent = s.toUpperCase();
    elTop.classList.toggle('alert', s === 'tool');
    if (R.rState) R.rState.textContent = s.toUpperCase();
  }

  function updateLlmRail() {
    if (!R.rCtxBar) return;
    const link = AOSLinks.active();
    const stats = AOSLLM.stats();
    const session = AOSRuntime.currentSession();
    const est = F.approxTokens(AOSRuntime.buildSystemPrompt(link)) + session.messages.reduce(function (n, m) { return n + F.approxTokens(m.content); }, 0);
    const max = Number(link.ctx) || 8192;
    const pct = Math.max(0, Math.min(100, Math.round(est / max * 100)));
    R.rCtxBar.style.width = pct + '%';
    R.rCtxBar.parentNode.className = 'bar' + (pct > 82 ? ' warn' : '');
    R.rTokens.textContent = (est >= 1000 ? (est / 1000).toFixed(1) + 'K' : est) + ' / ' + (max >= 1000 ? (max / 1000).toFixed(0) + 'K' : max) + ' · ' + pct + '%';
    R.rTps.textContent = (stats.lastTps || 0).toFixed(1);
    updateLinkUI();
  }

  function renderRailLog() {
    if (!R.rLog) return;
    clear(R.rLog);
    const evs = AOSUI.events().slice(-6).reverse().slice(0, 4);
    if (!evs.length) { R.rLog.appendChild(el('div', { class: 'rl' }, el('span', { text: 'AWAITING EVENTS' }))); return; }
    evs.forEach(function (e) {
      R.rLog.appendChild(el('div', { class: 'rl ' + e.kind },
        el('time', { text: F.timeStr(new Date(e.t)).slice(0, 5) }),
        el('span', { text: e.text })
      ));
    });
  }
  function onLog(e) {
    renderRailLog();
    const msg = $('#foot-msg');
    if (msg) msg.textContent = e.text;
    const dot = $('#foot-dot');
    if (dot) dot.className = 'dot ' + (e.kind === 'alert' ? 'bad' : e.kind === 'warn' ? 'warn' : e.kind === 'ok' ? 'ok' : '') + ' lcars-blink';
  }

  /* ── top bar / footer / command bar ─────────────────────────────────────── */
  function toggleAlert(force) {
    const on = force == null ? !document.body.classList.contains('alert-on') : !!force;
    document.body.classList.toggle('alert-on', on);
    if (on) { if (window.AOSAudio) AOSAudio.klaxon(0.9); log('RED ALERT — ALL HANDS TO STATIONS', 'alert'); }
    else { if (window.AOSAudio) AOSAudio.confirm(); log('ALERT CONDITION CLEARED — ALL SYSTEMS NOMINAL', 'ok'); }
    toast(on ? 'RED ALERT' : 'ALERT CLEARED', on ? 'alert' : 'ok');
  }

  function wireTopbar() {
    $('#btn-theme').addEventListener('click', function () { AOSTheme.cycle(1); });
  }

  function wireFooter() {
    $('#cmdbar').addEventListener('submit', function (e) {
      e.preventDefault();
      runCommand($('#cmd-input').value);
    });
  }

  function runCommand(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    const input = $('#cmd-input');
    input.value = '';
    if (text.charAt(0) === '/') {
      const m = text.match(/^\/(\w+)\s*([\s\S]*)$/);
      const op = m ? m[1].toLowerCase() : '';
      const rest = m ? m[2].trim() : '';
      if (op === 'run') {
        const bits = rest.split(/\s+/);
        const id = bits.shift();
        if (!id) { toast('USAGE: /run <workflow-id|name> [input]', 'warn'); return; }
        AOSTasks.show('agentops');
        log('WORKFLOW ' + id.toUpperCase() + ' LAUNCHED FROM COMMAND BAR');
        AOSWorkflows.run(id, { input: bits.join(' ') }).then(function (r) {
          toast('WORKFLOW ' + r.wfName + ' → ' + String(r.status).toUpperCase(), r.status === 'done' ? 'ok' : 'warn');
        }).catch(function (e) { toast(e.message || 'workflow error', 'alert'); });
        return;
      }
      if (op === 'theme') {
        if (!rest || rest === 'next') { const t = AOSTheme.cycle(1); toast('THEME ' + t.name + ' · ' + t.label); }
        else { const t = AOSTheme.set(rest); toast(t ? 'THEME ' + t.name + ' · ' + t.label : 'UNKNOWN PALETTE "' + rest + '"', t ? 'ok' : 'warn'); }
        return;
      }
      if (op === 'task' || op === 'open') {
        const d = AOSTasks.findByName(rest);
        if (d) AOSTasks.show(d.id); else toast('NO SUCH TASK: ' + rest, 'warn');
        return;
      }
      if (op === 'link') {
        if (rest && AOSLinks.setActive(rest)) { toast('ACTIVE LINK → ' + rest.toUpperCase()); updateLinkUI(); updateLlmRail(); }
        else toast('LINKS: ' + AOSLinks.list().map(function (l) { return l.id; }).join(' · '), 'warn');
        return;
      }
      if (op === 'ping') { if (AOSLinks) AOSLinks.pingAll().then(function () { toast('LINK HEALTH REFRESHED', 'ok'); updateLinkUI(); }); return; }
      if (op === 'alert') { toggleAlert(); return; }
      if (op === 'help' || op === '?') { showHelp(); return; }
      toast('UNKNOWN COMMAND /' + op + ' — TYPE /HELP', 'warn');
      return;
    }
    const task = AOSTasks.findByName(text);
    if (task) { AOSTasks.show(task.id); return; }
    const om = text.match(/^(?:open|go to|switch to|show)\s+(?:task\s+)?(.+)$/i);
    if (om) { const d = AOSTasks.findByName(om[1]); if (d) { AOSTasks.show(d.id); return; } }
    /* free text → the agent (COMM opens and the message streams in) */
    AOSTasks.show('comm');
    AOSRuntime.send(text).catch(function (e) { toast(e.message || 'agent error', 'alert'); });
  }

  function showHelp() {
    const rows = [
      ['T', 'Cycle all 24 palettes (8 standard canon + 16 LCARS 2027)'],
      ['Ctrl / ⌘ + K', 'Focus the command bar'],
      ['Ctrl / ⌘ + `', 'Open CONSOLE'],
      ['Alt + 1…9, 0, −, =, Q, W', 'Jump to task 01–14 in rail order'],
      ['/', 'Focus the command bar'],
      ['?', 'This guide'],
      ['Esc', 'Close dialog / clear red alert'],
      ['Click elbow tag', 'Cycle theme']
    ];
    const body = el('div', {},
      el('div', { class: 'dlg-text', text: 'AGENTIC OS v1 — windowless, task-based LCARS shell. One workspace; the left rail switches tasks with a wipe; the right rail keeps LLM, agent and system telemetry on screen at all times.' }),
      el('div', { class: 'codebox', style: 'margin-top:8px' }, rows.map(function (r) { return r[0] + '  —  ' + r[1]; }).join('\n')),
      el('div', { class: 'dlg-text', style: 'margin-top:8px', text: 'COMMAND BAR — type a task name ("log", "calc"), a slash command, or ask the agent anything.\n\n/run wf-briefing · /theme next · /theme bio-teal · /task comm · /link ollama · /ping · /alert · /help\n\nAGENT LINK — configure endpoints in CONF → AGENT LINKS (Hermes gateway :8642, Ollama :11434, llama.cpp :8080). The offline ship\'s computer plans local tools by rule and answers in readout style.' })
    );
    dialog({ title: 'OPERATIONS GUIDE', body: body, wide: true, actions: [{ label: 'CLOSE', value: 'ok', kind: 'primary', primary: true }] });
  }

  function wireKeys() {
    document.addEventListener('keydown', function (e) {
      if (bootActive) { finishBoot(); return; }
      const t = e.target;
      const tag = t && t.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
      const k = e.key;
      const key = k && k.length === 1 ? k.toLowerCase() : k;

      if ((e.ctrlKey || e.metaKey) && key === 'k') { e.preventDefault(); $('#cmd-input').focus(); $('#cmd-input').select(); return; }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const order = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'q', 'w'];
        const idx = order.indexOf(key);
        if (idx !== -1) { const list = AOSTasks.list(); if (list[idx]) { e.preventDefault(); AOSTasks.show(list[idx].id); } return; }
      }
      if ((e.ctrlKey || e.metaKey) && k === '`') { e.preventDefault(); AOSTasks.show('terminal'); return; }
      if (typing) return;
      if (key === 't') { AOSTheme.cycle(1); return; }
      if (k === '?') { e.preventDefault(); showHelp(); return; }
      if (k === '/') { e.preventDefault(); $('#cmd-input').focus(); return; }
      if (k === 'Escape') { if (document.body.classList.contains('alert-on')) toggleAlert(false); return; }
    });
    const elbow = document.querySelector('.elbow-cell');
    if (elbow) { elbow.style.pointerEvents = 'auto'; elbow.style.cursor = 'pointer'; elbow.addEventListener('click', function () { AOSTheme.cycle(1); }); }
  }

  /* ── boot overlay ───────────────────────────────────────────────────────── */
  const BOOT_LINES = [
    ['LCARS FRAME', 'ELBOWS + RAILS ONLINE'],
    ['PALETTE MATRIX', '24 THEMES — 8 STANDARD CANON · 16 × 2027'],
    ['TASK REGISTRY', 'WINDOWLESS WORKSPACE · SEAMLESS SWITCHING'],
    ['BRIDGE', 'FILESYSTEM · CONSOLE · TELEMETRY'],
    ['AGENT LINKS', 'HERMES GATEWAY · OLLAMA · LLAMA.CPP · OFFLINE CORE'],
    ['AGENT CORE', 'TOOL REGISTRY · WORKFLOW ENGINE READY'],
    ['LLM OVERVIEW', 'CONTEXT METER · AGENT TRACE · THROUGHPUT']
  ];
  function runBoot() {
    bootActive = true;
    const box = $('#boot-log'), barEl = $('#boot-bar');
    clear(box);
    let i = 0;
    (function step() {
      if (!bootActive) return;
      if (i < BOOT_LINES.length) {
        box.appendChild(el('div', {}, el('b', { text: BOOT_LINES[i][0] }), BOOT_LINES[i][1]));
        barEl.style.width = Math.round((i + 1) / BOOT_LINES.length * 100) + '%';
        i++;
        bootTimers.push(setTimeout(step, 95));
      } else {
        bootTimers.push(setTimeout(function () { finishBoot(); }, 240));
      }
    })();
  }
  function finishBoot(instant) {
    if (!bootActive && instant !== true) return;
    bootActive = false;
    bootTimers.forEach(clearTimeout); bootTimers = [];
    const b = $('#boot');
    if (b) b.classList.add('done');
    try { sessionStorage.setItem('aos.booted', '1'); } catch (e) {}
    if (instant === true) return;
    let idx = 0;
    $$('.topbar, .rail-btn, .rcard, .rail-foot, .footer').forEach(function (n) {
      n.style.setProperty('--i', Math.min(idx++, 16));
      n.classList.add('aos-wipe-in');
      setTimeout(function () { n.classList.remove('aos-wipe-in'); n.style.removeProperty('--i'); }, 900);
    });
  }

  /* ── start ──────────────────────────────────────────────────────────────── */
  async function start() {
    AOSTheme.init();

    try { await AOSBridge.init(); }
    catch (e) { log('BRIDGE INIT FAILED — ' + (e && e.message ? e.message : e), 'alert'); }

    AOSWorkflows.init({ llm: AOSLLM, tools: AOSTools, store: AOSStore, emit: Store.emit, now: Date.now, bridge: AOSBridge });
    AOSRuntime.init({
      llm: AOSLLM, tools: AOSTools, links: AOSLinks, store: AOSStore, emit: Store.emit,
      tasks: AOSTasks, theme: AOSTheme, fmt: AOSFmt, bridge: AOSBridge, now: Date.now
    });

    buildRail();
    buildRailRight();
    wireTopbar();
    wireFooter();
    wireKeys();

    /* events */
    Store.on('task:change', syncNav);
    Store.on('theme:change', applyThemeUI);
    Store.on('link:status', function () { updateLinkUI(); updateLlmRail(); });
    Store.on('links:change', function () { updateLinkUI(); updateLlmRail(); });
    Store.on('llm:stats', updateLlmRail);
    Store.on('agent:state', function (d) { updateAgentUI(d.state); updateLlmRail(); });
    Store.on('agent:trace', updateLlmRail);
    Store.on('log:add', onLog);
    Store.on('wf:run', function (d) {
      if (d && d.run && d.run.status === 'running' && !d.run._logged) {
        d.run._logged = true;
        log('WORKFLOW ' + d.run.wfName + ' STARTED', 'info');
      }
    });
    Store.on('wf:done', function (d) {
      if (!d || !d.run) return;
      const r = d.run;
      log('WORKFLOW ' + r.wfName + ' → ' + String(r.status).toUpperCase() + (r.error ? ' — ' + r.error : ''), r.status === 'done' ? 'ok' : (r.status === 'cancelled' ? 'warn' : 'alert'));
    });
    Store.on('tool:call', function (d) {
      if (window.console && false) console.debug('[tool]', d);
    });

    /* first paint of shell readouts */
    applyThemeUI();
    syncRailClock();
    updateLinkUI();
    updateAgentUI('idle');
    updateLlmRail();
    refreshSysRail();
    renderRailLog();

    const boot = $('#boot');
    if (boot) boot.addEventListener('click', function () { if (bootActive) finishBoot(); });
    document.addEventListener('mousedown', function () { if (bootActive) finishBoot(); }, { once: true });

    const params = new URLSearchParams(location.search);
    let skip = false;
    try { skip = params.get('boot') === '0' || sessionStorage.getItem('aos.booted') === '1' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
    if (skip) finishBoot(true); else runBoot();

    /* timers */
    setInterval(syncRailClock, 1000);
    setInterval(refreshSysRail, 3000);
    setInterval(updateLlmRail, 2000);

    /* restore task */
    const saved = Store.get('task', 'overview');
    const first = AOSTasks.get(saved) ? saved : 'overview';
    AOSTasks.show(first, { silent: true });
    if (first !== 'overview') log('RESTORED TASK ' + first.toUpperCase());

    log('AGENTIC OS V1 READY', 'ok');

    /* link health shortly after boot */
    setTimeout(function () {
      AOSLinks.pingAll().then(function () {
        updateLinkUI(); updateLlmRail();
        log('AGENT LINK HEALTH CHECK COMPLETE');
      });
    }, skip ? 250 : 1500);
  }

  /* error collector (used by smoke tests) */
  window.__aosErrors = window.__aosErrors || [];
  window.addEventListener('error', function (e) { window.__aosErrors.push(String(e.message || e.error || 'error')); });
  window.addEventListener('unhandledrejection', function (e) { window.__aosErrors.push('rejection: ' + String((e.reason && e.reason.message) || e.reason)); });

  /* test hooks */
  window.AOSShell = { runCommand: runCommand, showHelp: showHelp, toggleAlert: toggleAlert, finishBoot: finishBoot, updateLlmRail: updateLlmRail };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
