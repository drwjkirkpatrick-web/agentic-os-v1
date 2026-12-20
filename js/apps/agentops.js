/* AGENT // WORKFLOWS & LINKS (task 11)
   Workflow catalogue + JSON builder · run monitor · run history · agent links. */
(function () {
  'use strict';
  const { el, $, clear, toast } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  const EXAMPLE = [
    { id: 'sys', name: 'Read system telemetry', type: 'tool', tool: 'sys.status', args: {} },
    { id: 'report', name: 'Compose status report', type: 'template', template: 'STATUS REPORT — {{date}} {{time}}\n\n{{steps.sys}}' }];
  const RUN_TAG = { running: 'tag primary lcars-blink', error: 'tag alert', cancelled: 'tag primary' };
  const STEP_DOT = { running: 'dot flash lcars-blink', done: 'dot ok', error: 'dot bad', skipped: 'dot warn', cancelled: 'dot warn' };
  const LINK_DOT = { online: 'dot ok', checking: 'dot warn lcars-blink', auth: 'dot warn', offline: 'dot bad' };
  const TYPES = ['tool', 'llm', 'template'];
  let R = {};
  let mounted = false;
  let selectedRun = null;
  let editId = null;

  /* ── helpers ───────────────────────────────────────────────────────────── */
  function panel(title, cls, right) {
    return el('section', { class: 'panel ' + cls }, el('header', { class: 'panel-h' }, el('span', { text: title }), right ? el('span', { class: 'ph-r', text: right }) : null));
  }
  function panelBody(p) { const b = el('div', { class: 'panel-b' }); p.appendChild(b); return b; }
  function field(label, control) { return el('label', { class: 'ao-field' }, el('span', { class: 'k', text: label }), control); }
  function runTag(s) { return RUN_TAG[s] || 'tag'; }
  function stepDot(s) { return STEP_DOT[s] || 'dot'; }
  function linkDot(s) { return LINK_DOT[s] || 'dot'; }
  function runElapsed(run) {
    const end = !run ? 0 : (run.status === 'running' ? Date.now() : (run.endedAt || run.startedAt || Date.now()));
    return run ? Math.max(0, end - (run.startedAt || end)) : 0;
  }
  function monitorRun() {
    const a = AOSWorkflows.activeRun(), h = AOSWorkflows.runs();
    if (a && a.status === 'running') return a;
    return selectedRun || (h.length ? h[0] : null);
  }

  /* ── left: workflows ───────────────────────────────────────────────────── */
  function buildWorkflows() {
    const p = panel('WORKFLOWS', 'nav', 'AGENTIC PROCESSES'), b = panelBody(p);
    R.wfRight = $('.ph-r', p); R.wfList = el('div', { class: 'ao-wflist' });
    b.appendChild(R.wfList);
    b.appendChild(el('div', { class: 'ao-tools' },
      el('button', { class: 'btn sm ghost', type: 'button', text: 'NEW WORKFLOW', on: { click: newWorkflow } }),
      el('button', { class: 'btn sm frame2', type: 'button', text: 'LOAD EXAMPLE', on: { click: loadExample } })));
    return p;
  }
  function renderWorkflows() {
    if (!R.wfList) return;
    clear(R.wfList);
    const runs = AOSWorkflows.runs();
    const active = AOSWorkflows.isRunning() ? AOSWorkflows.activeRun() : null;
    const defs = AOSWorkflows.list();
    if (R.wfRight) R.wfRight.textContent = defs.length + ' DEFINED';
    if (!defs.length) { R.wfList.appendChild(el('div', { class: 'ao-empty', text: 'NO WORKFLOWS DEFINED' })); return; }
    defs.forEach(function (w) {
      const running = !!(active && active.wfId === w.id);
      const last = runs.find(function (r) { return r.wfId === w.id; });
      const dot = running ? 'dot flash lcars-blink-fast' : (last ? stepDot(last.status) : 'dot');
      let meta = w.steps.length + ' STEPS · NEVER RUN';
      if (running) meta = 'RUNNING · ' + active.steps.filter(function (s) { return s.status === 'done'; }).length + ' / ' + active.steps.length + ' STEPS';
      else if (last) meta = w.steps.length + ' STEPS · LAST ' + String(last.status).toUpperCase() + ' · ' + F.relTime(last.endedAt || last.startedAt);
      const acts = el('div', { class: 'ao-wf-actions' },
        el('button', { class: 'btn xs nav', type: 'button', text: running ? '…' : 'RUN', disabled: !!active, title: 'Run ' + w.name, on: { click: function () { askRun(w); } } }),
        el('button', { class: 'btn xs ghost', type: 'button', text: 'EDIT', title: 'Load into builder', on: { click: function () { editWorkflow(w); } } }));
      if (!w.builtin) acts.appendChild(el('button', { class: 'btn xs ghost', type: 'button', text: 'DELETE', title: 'Delete custom workflow', on: { click: function () { deleteWorkflow(w); } } }));
      R.wfList.appendChild(el('div', { class: 'ao-wf' },
        el('div', { class: 'ao-wf-top' }, el('span', { class: dot, title: running ? 'RUNNING' : (last ? last.status : 'NEVER RUN') }), el('span', { class: 'ao-wf-name', text: w.name, title: w.name }), acts),
        el('div', { class: 'ao-wf-desc', text: w.desc || '—' }),
        el('div', { class: 'ao-wf-meta', text: meta })));
    });
  }
  function askRun(w) {
    if (AOSWorkflows.isRunning()) { toast('A WORKFLOW IS ALREADY RUNNING', 'warn'); return; }
    if (!w.input) { startRun(w, ''); return; }
    AOSUI.prompt('WORKFLOW INPUT', w.name + ' — INPUT REQUIRED', '', { okLabel: 'RUN', placeholder: 'TEXT FOR {{input}}' })
      .then(function (v) { if (v !== null) startRun(w, v); });
  }
  function startRun(w, input) {
    if (AOSWorkflows.isRunning()) { toast('A WORKFLOW IS ALREADY RUNNING', 'warn'); return; }
    selectedRun = null;
    toast('WORKFLOW ' + w.name + ' STARTED');
    AOSUI.log('WORKFLOW START · ' + w.name);
    AOSWorkflows.run(w.id, { input: input == null ? '' : input }).then(function (run) {
      const ok = run.status === 'done';
      toast('WORKFLOW ' + w.name + ' → ' + String(run.status).toUpperCase(), ok ? 'ok' : 'warn');
      AOSUI.log('WORKFLOW ' + String(run.status).toUpperCase() + ' · ' + w.name, ok ? 'ok' : 'warn');
      selectedRun = null;
      renderMonitor(); renderWorkflows(); renderHistory();
    }).catch(function (e) {
      const msg = (e && e.message) || 'workflow error';
      toast(String(msg).toUpperCase(), 'alert');
      AOSUI.log('WORKFLOW ERROR · ' + msg, 'alert');
      renderMonitor(); renderWorkflows();
    });
  }
  function deleteWorkflow(w) {
    AOSUI.confirm('DELETE WORKFLOW', 'Remove "' + w.name + '" from the workflow library? This cannot be undone.', 'DELETE').then(function (ok) {
      if (!ok) return;
      const removed = AOSWorkflows.remove(w.id);
      if (editId === w.id) resetBuilder('NEW WORKFLOW');
      toast(removed ? 'WORKFLOW ' + w.name + ' DELETED' : 'WORKFLOW NOT FOUND', removed ? 'ok' : 'warn');
      if (removed) AOSUI.log('WORKFLOW DELETED · ' + w.name);
      renderWorkflows(); renderHistory(); renderMonitor();
    });
  }

  /* ── left: workflow builder ────────────────────────────────────────────── */
  function buildBuilder() {
    const p = panel('WORKFLOW BUILDER', 'frame2', 'NEW WORKFLOW'), b = panelBody(p);
    R.bldPanel = p; R.bldRight = $('.ph-r', p);
    R.bldName = el('input', { class: 'inp sm', type: 'text', placeholder: 'STATUS SNAPSHOT', spellcheck: 'false', autocomplete: 'off', attrs: { maxlength: '64' } });
    R.bldDesc = el('input', { class: 'inp sm', type: 'text', placeholder: 'WHAT THIS WORKFLOW DOES', spellcheck: 'false', autocomplete: 'off', attrs: { maxlength: '160' } });
    R.bldInput = el('input', { type: 'checkbox', attrs: { id: 'ao-bld-input' } });
    R.bldSteps = el('textarea', { class: 'ta ao-bld-steps', rows: '8', spellcheck: 'false', autocomplete: 'off',
      placeholder: '[\n  {"id":"sys","name":"Read telemetry","type":"tool","tool":"sys.status","args":{}},\n  {"id":"note","name":"Compose report","type":"template","template":"REPORT — {{date}}\\n{{steps.sys}}"}\n]' });
    R.bldErr = el('div', { class: 'ao-err', attrs: { role: 'alert', 'aria-live': 'polite' } });
    b.appendChild(field('NAME', R.bldName));
    b.appendChild(field('DESCRIPTION', R.bldDesc));
    b.appendChild(el('div', { class: 'ao-check' }, R.bldInput,
      el('label', { class: 'k', attrs: { for: 'ao-bld-input' }, text: 'INPUT REQUIRED' }),
      el('span', { class: 'hint', text: 'PROMPTS BEFORE RUN · {{input}}' })));
    b.appendChild(field('STEPS · JSON ARRAY', R.bldSteps));
    b.appendChild(R.bldErr);
    b.appendChild(el('div', { class: 'row gap6' }, el('button', { class: 'btn sm primary', type: 'button', text: 'SAVE WORKFLOW', on: { click: saveBuilder } })));
    b.appendChild(el('div', { class: 'ao-syntax' },
      el('div', { class: 'k', text: 'STEP SYNTAX · TYPES tool | llm | template' }),
      el('div', { class: 'ao-hint-line', text: 'TOOL  {"id":"sys","name":"Read telemetry","type":"tool","tool":"sys.status","args":{}}\nLLM   {"id":"draft","type":"llm","prompt":"Summarise: {{steps.sys}}","system":"Terse.","optional":true}\nTMPL  {"id":"note","type":"template","template":"REPORT — {{date}}\\n{{steps.draft}}"} · PLACEHOLDERS {{input}} {{steps.id}} {{prev}} {{date}} {{time}} · optional:true SKIPS A FAILED STEP' })));
    return p;
  }
  function setBldErr(msg) { if (R.bldErr) R.bldErr.textContent = msg ? String(msg) : ''; }
  function resetBuilder(right) {
    editId = null;
    if (!R.bldName) return;
    R.bldName.value = ''; R.bldDesc.value = ''; R.bldInput.checked = false; R.bldSteps.value = '';
    setBldErr('');
    if (R.bldRight) R.bldRight.textContent = right || 'NEW WORKFLOW';
  }
  function newWorkflow() {
    resetBuilder('NEW WORKFLOW');
    if (R.bldName) R.bldName.focus();
  }
  function editWorkflow(w) {
    editId = w.id;
    R.bldName.value = w.name;
    R.bldDesc.value = w.desc || '';
    R.bldInput.checked = !!w.input;
    R.bldSteps.value = JSON.stringify(w.steps, null, 2);
    setBldErr('');
    if (R.bldRight) R.bldRight.textContent = 'EDITING · ' + w.name;
    toast('EDITING ' + w.name);
    if (R.bldPanel && R.bldPanel.scrollIntoView) R.bldPanel.scrollIntoView({ block: 'nearest' });
  }
  function loadExample() {
    editId = null;
    R.bldName.value = 'STATUS SNAPSHOT';
    R.bldDesc.value = 'Read system telemetry → compose a dated status report (two-step example — edit, then save)';
    R.bldInput.checked = false;
    R.bldSteps.value = JSON.stringify(EXAMPLE, null, 2);
    setBldErr('');
    if (R.bldRight) R.bldRight.textContent = 'NEW · EXAMPLE';
    toast('EXAMPLE LOADED INTO BUILDER');
    R.bldName.focus(); R.bldName.select();
  }
  function validateSteps(steps) {
    if (!Array.isArray(steps) || !steps.length) return 'STEPS MUST BE A NON-EMPTY JSON ARRAY';
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (!s || typeof s !== 'object' || Array.isArray(s)) return 'STEP ' + (i + 1) + ' MUST BE A JSON OBJECT';
      const ty = s.type || (s.tool ? 'tool' : s.prompt ? 'llm' : s.template ? 'template' : '');
      if (TYPES.indexOf(ty) === -1) return 'STEP ' + (i + 1) + ' — TYPE MUST BE tool, llm OR template';
      const need = { tool: 'tool', llm: 'prompt', template: 'template' }[ty];
      if (need && !s[need]) return 'STEP ' + (i + 1) + ' — ' + ty.toUpperCase() + ' STEP NEEDS "' + need + '"';
    }
    return null;
  }
  function saveBuilder() {
    const name = String(R.bldName.value || '').trim();
    const desc = String(R.bldDesc.value || '').trim();
    const raw = String(R.bldSteps.value || '').trim();
    setBldErr('');
    if (!name) { setBldErr('NAME IS REQUIRED'); R.bldName.focus(); return; }
    if (!raw) { setBldErr('STEPS JSON IS REQUIRED — LOAD EXAMPLE FOR A STARTING POINT'); R.bldSteps.focus(); return; }
    let steps;
    try { steps = JSON.parse(raw); }
    catch (e) { setBldErr('INVALID JSON — ' + ((e && e.message) || 'PARSE ERROR')); R.bldSteps.focus(); return; }
    const bad = validateSteps(steps);
    if (bad) { setBldErr(bad); R.bldSteps.focus(); return; }
    try {
      const def = { name: name, desc: desc, input: !!R.bldInput.checked, steps: steps };
      if (editId) def.id = editId;
      const w = AOSWorkflows.save(def);
      editId = w.id;
      R.bldName.value = w.name;
      if (R.bldRight) R.bldRight.textContent = 'EDITING · ' + w.name;
      toast('WORKFLOW ' + w.name + ' SAVED', 'ok');
      AOSUI.log('WORKFLOW SAVED · ' + w.name, 'ok');
      renderWorkflows();
    } catch (e) {
      setBldErr(String((e && e.message) || 'SAVE FAILED').toUpperCase());
    }
  }

  /* ── right: run monitor ────────────────────────────────────────────────── */
  function buildMonitor() {
    const p = panel('RUN MONITOR', 'primary', 'STANDBY'), b = panelBody(p);
    R.monRight = $('.ph-r', p);
    R.monName = el('div', { class: 'ao-run-name', text: 'NO RUN SELECTED' });
    R.monStatus = el('span', { class: 'tag ghost', text: 'IDLE' });
    R.monAbort = el('button', { class: 'btn sm alert', type: 'button', text: 'ABORT', on: { click: abortRun } });
    R.monAbort.hidden = true;
    R.monBar = el('div', { class: 'bar' }, el('i'));
    R.monMeta = el('div', { class: 'ao-run-meta' });
    R.monSteps = el('div', { class: 'ao-steps' });
    b.appendChild(el('div', { class: 'row between gap6 top' }, R.monName, el('div', { class: 'ao-mon-ctl' }, R.monStatus, R.monAbort)));
    b.appendChild(el('div', { class: 'ao-bar-wrap' }, R.monBar));
    b.appendChild(R.monMeta);
    b.appendChild(R.monSteps);
    return p;
  }
  function renderMonitor() {
    if (!R.monSteps) return;
    clear(R.monMeta); clear(R.monSteps);
    R.monElapsed = null;
    const run = monitorRun();
    R.monRunning = !!(run && run.status === 'running');
    R.monStart = run ? (run.startedAt || 0) : 0;
    if (!run) {
      R.monName.textContent = 'NO RUN SELECTED';
      R.monStatus.className = 'tag ghost'; R.monStatus.textContent = 'IDLE';
      R.monBar.className = 'bar'; R.monBar.firstChild.style.width = '0%';
      R.monAbort.hidden = true;
      if (R.monRight) R.monRight.textContent = 'STANDBY';
      R.monSteps.appendChild(el('div', { class: 'ao-empty', text: 'NO RUNS YET — RUN A WORKFLOW TO TRACE IT HERE' }));
      return;
    }
    const steps = run.steps || [], total = steps.length;
    const done = steps.filter(function (s) { return s.status && s.status !== 'pending' && s.status !== 'running'; }).length;
    R.monName.textContent = run.wfName || 'WORKFLOW';
    R.monName.title = run.wfId || '';
    R.monStatus.className = runTag(run.status);
    R.monStatus.textContent = String(run.status || 'unknown').toUpperCase();
    R.monBar.className = 'bar' + (run.status === 'error' ? ' warn' : '');
    R.monBar.firstChild.style.width = (total ? Math.round(done / total * 100) : 0) + '%';
    R.monAbort.hidden = !R.monRunning;
    R.monAbort.disabled = !R.monRunning;
    if (R.monRight) R.monRight.textContent = R.monRunning ? 'LIVE' : F.timeStr(new Date(run.endedAt || run.startedAt || Date.now()));
    R.monMeta.appendChild(el('span', { text: 'DONE ' + done + ' / ' + total }));
    R.monElapsed = el('b', { text: (R.monRunning ? 'ELAPSED ' : 'TOTAL ') + F.fmtMs(runElapsed(run)) });
    R.monMeta.appendChild(R.monElapsed);
    R.monMeta.appendChild(el('span', { text: 'STARTED ' + F.timeStr(new Date(run.startedAt || Date.now())) }));
    if (run.input) R.monMeta.appendChild(el('span', { class: 'trunc ao-meta-in', text: 'INPUT · ' + run.input, title: 'INPUT: ' + run.input }));
    if (run.error) R.monSteps.appendChild(el('div', { class: 'ao-err ao-run-err', text: run.error }));
    steps.forEach(function (s, i) {
      const row = el('div', { class: 'ao-step st-' + (s.status || 'pending') },
        el('div', { class: 'ao-step-h' }, el('span', { class: stepDot(s.status), title: s.status || 'pending' }), el('span', { class: 'ao-step-no', text: F.pad2(i + 1) }),
          el('span', { class: 'ao-step-name', text: s.name || s.id || 'STEP', title: s.name || '' }), el('span', { class: 'tag ghost', text: String(s.type || 'step').toUpperCase() }),
          el('span', { class: 'ao-step-ms', text: s.status === 'pending' ? '—' : F.fmtMs(s.ms || 0) })));
      if (s.error && s.status !== 'done') row.appendChild(el('div', { class: 'ao-step-note' + (s.status === 'error' ? ' bad' : ''), text: s.error }));
      if (s.output) row.appendChild(el('details', { class: 'ao-out' }, el('summary', { text: 'OUTPUT' }), el('pre', { class: 'code', text: String(s.output) })));
      R.monSteps.appendChild(row);
    });
  }
  function abortRun() {
    if (!AOSWorkflows.isRunning()) { toast('NO WORKFLOW RUNNING', 'warn'); return; }
    const ok = AOSWorkflows.cancel();
    toast(ok ? 'ABORTING WORKFLOW…' : 'NOTHING TO ABORT', ok ? 'warn' : 'info');
    if (ok) AOSUI.log('WORKFLOW ABORT REQUESTED', 'warn');
    renderMonitor();
  }
  function tick() {
    if (!R.monRunning || !R.monElapsed || !R.monStart) return;
    R.monElapsed.textContent = 'ELAPSED ' + F.fmtMs(Date.now() - R.monStart);
  }

  /* ── right: run history ────────────────────────────────────────────────── */
  function buildHistory() {
    const p = panel('RUN HISTORY', 'frame2', 'NEWEST FIRST'), b = panelBody(p);
    R.histRight = $('.ph-r', p); R.hist = el('div', { class: 'ao-hist' });
    b.appendChild(R.hist);
    return p;
  }
  function renderHistory() {
    if (!R.hist) return;
    clear(R.hist);
    const runs = AOSWorkflows.runs().slice(0, 12);
    if (R.histRight) R.histRight.textContent = runs.length + ' / 12 RECENT';
    if (!runs.length) { R.hist.appendChild(el('div', { class: 'ao-empty', text: 'NO RUNS RECORDED YET' })); return; }
    const shown = monitorRun();
    runs.forEach(function (r) {
      const sel = !!(shown && shown.id === r.id);
      const dur = Math.max(0, (r.endedAt || r.startedAt || 0) - (r.startedAt || 0));
      R.hist.appendChild(el('button', {
        class: 'ao-hist-row' + (sel ? ' sel' : ''), type: 'button',
        title: (r.wfName || '') + ' · ' + (r.wfId || '') + (r.input ? ' · INPUT: ' + r.input : ''),
        on: { click: function () { if (AOSWorkflows.isRunning()) { toast('MONITOR FOLLOWS THE LIVE RUN', 'warn'); return; } selectedRun = r; renderMonitor(); renderHistory(); } }
      },
        el('time', { text: F.hmStr(new Date(r.startedAt || Date.now())) }), el('span', { class: 'ao-hist-name', text: r.wfName || 'RUN' }),
        el('span', { class: runTag(r.status), text: String(r.status || '').toUpperCase() }), el('span', { class: 'ao-hist-ms', text: F.fmtMs(dur) })));
    });
  }

  /* ── right: agent links ────────────────────────────────────────────────── */
  function buildLinks() {
    const p = panel('AGENT LINKS', 'data', 'LINK HEALTH'), b = panelBody(p);
    R.linksRight = $('.ph-r', p); R.links = el('div', { class: 'ao-links' });
    b.appendChild(R.links);
    return p;
  }
  function renderLinks() {
    if (!R.links) return;
    clear(R.links);
    const activeId = AOSLinks.activeId(), links = AOSLinks.list();
    if (R.linksRight) R.linksRight.textContent = links.length + ' LINKS · ' + links.filter(function (l) { return l.enabled !== false; }).length + ' ENABLED';
    if (!links.length) { R.links.appendChild(el('div', { class: 'ao-empty', text: 'NO AGENT LINKS CONFIGURED' })); return; }
    links.forEach(function (l) {
      const st = l.status || { state: 'unknown' };
      const state = String(st.state || 'unknown').toLowerCase();
      const isActive = l.id === activeId;
      let stText = state.toUpperCase();
      let stCls = '';
      if (state === 'online') { stText = 'ONLINE · ' + (st.ms ? st.ms + ' MS' : 'READY'); stCls = ' ok'; }
      else if (state === 'checking') { stText = 'CHECKING…'; stCls = ' warn'; }
      else if (st.error) { stText = state.toUpperCase() + ' · ' + st.error; stCls = ' bad'; }
      const sub = l.kind === 'offline' ? 'OFFLINE · BUILT-IN · NO NETWORK' : String(l.kind || 'link').toUpperCase() + ' · ' + (l.url || '—');
      R.links.appendChild(el('div', { class: 'ao-link' + (isActive ? ' active' : '') },
        el('div', { class: 'ao-link-top' }, el('span', { class: linkDot(state), title: state }), el('span', { class: 'ao-link-name', text: l.name }),
          isActive ? el('span', { class: 'tag primary', text: 'ACTIVE' }) : el('button', { class: 'btn xs ghost', type: 'button', text: 'SET ACTIVE', disabled: l.enabled === false, on: { click: function () { setActive(l); } } })),
        el('div', { class: 'ao-link-sub', text: sub }),
        el('div', { class: 'ao-link-sub' }, 'MODEL ', el('b', { text: l.model || '—' }), ' · CTX ', el('b', { text: String(l.ctx || '—') })),
        el('div', { class: 'ao-link-foot' }, el('span', { class: 'ao-link-st' + stCls, text: stText, title: stText }),
          el('button', { class: 'btn xs data2', type: 'button', text: 'PING', on: { click: function () { pingLink(l); } } }))));
    });
  }
  function setActive(l) {
    const ok = AOSLinks.setActive(l.id);
    if (ok) { toast('ACTIVE LINK · ' + String(l.name).toUpperCase(), 'ok'); AOSUI.log('ACTIVE LINK · ' + l.name); }
    renderLinks();
  }
  function pingLink(l) {
    AOSLinks.ping(l).then(function (st) {
      const s = (st && st.state) || 'unknown';
      toast('LINK ' + String(l.name).toUpperCase() + ' → ' + String(s).toUpperCase(), s === 'online' ? 'ok' : 'warn');
      renderLinks();
    }).catch(function (e) { toast(String((e && e.message) || 'PING FAILED').toUpperCase(), 'alert'); });
  }

  /* ── mount ─────────────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};
    root.appendChild(el('div', { class: 'ao-col' }, buildWorkflows(), buildBuilder()));
    root.appendChild(el('div', { class: 'ao-col' }, buildMonitor(), buildHistory(), buildLinks()));
    const h = AOSWorkflows.runs();
    selectedRun = h.length ? h[0] : null;
    Store.on('wf:run', function (d) { if (d && d.run && d.run.status === 'running') selectedRun = null; renderMonitor(); renderWorkflows(); renderHistory(); });
    Store.on('wf:step', function () { renderMonitor(); renderWorkflows(); });
    Store.on('wf:done', function () { selectedRun = null; renderMonitor(); renderWorkflows(); renderHistory(); });
    Store.on('wf:defs', function () { renderWorkflows(); });
    Store.on('link:status', renderLinks);
    Store.on('links:change', renderLinks);
    renderWorkflows(); renderHistory(); renderMonitor(); renderLinks();
    setInterval(tick, 500);
  }
  AOSTasks.register({
    id: 'agentops', no: 11, name: 'AGENT', glyph: '✦', color: 'nav',
    tagline: 'WORKFLOWS & LINKS', title: 'AGENT // WORKFLOWS & LINKS',
    mount: mount,
    onShow: function () { if (!mounted) return; renderWorkflows(); renderHistory(); renderMonitor(); renderLinks(); tick(); }
  });
})();
