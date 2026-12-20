/* AOSWorkflows — agentic workflow definitions + runner (UMD, testable).
   init({ llm, tools, store, emit, now }) wires it to the live OS; in Node tests
   pass fakes. Steps: tool · llm · template. Runs are sequential, cancellable,
   emitted live ('wf:run' / 'wf:step' / 'wf:done') and kept in history. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AOSWorkflows = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let deps = null;
  let active = null;
  const mem = {};

  function sget(k, fallback) {
    if (deps && deps.store && deps.store.get) { const v = deps.store.get(k, null); return v == null ? fallback : v; }
    return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : (fallback === undefined ? null : fallback);
  }
  function sset(k, v) { if (deps && deps.store && deps.store.set) deps.store.set(k, v); else mem[k] = v; }
  function emit(evt, data) { if (deps && deps.emit) deps.emit(evt, data); }
  function now() { return deps && deps.now ? deps.now() : Date.now(); }
  function uid() { return 'run-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function fdate() { const d = new Date(now()); return d.toISOString().slice(0, 10); }

  const F = {
    briefingSystem: "You are the ship's computer aboard an LCARS vessel. Terse, factual, plain text, no markdown headers, no bullets.",
    triageSystem: 'You are an archival officer. Plain text only, no markdown.'
  };

  const BUILTINS = [
    {
      id: 'wf-briefing', name: 'SHIFT BRIEFING', builtin: true,
      desc: 'Telemetry + clock → LLM three-line briefing → filed at ~/notes/briefing.md',
      steps: [
        { id: 'sys', name: 'Read system telemetry', type: 'tool', tool: 'sys.status', args: {} },
        { id: 'clock', name: 'Read ship clock', type: 'tool', tool: 'clock.now', args: {} },
        {
          id: 'draft', name: 'Draft bridge briefing', type: 'llm', system: F.briefingSystem,
          prompt: 'Using ONLY the telemetry and clock below, write a three-line bridge briefing in plain LCARS readout style. Each line: an uppercase subject, a dash, a short status. No markdown, no bullets.\n\nTELEMETRY:\n{{steps.sys}}\n\nCLOCK:\n{{steps.clock}}'
        },
        {
          id: 'file', name: 'File briefing', type: 'tool', tool: 'fs.write',
          args: { path: '~/notes/briefing.md', content: '# SHIFT BRIEFING — {{steps.clock}}\n\n{{steps.draft}}\n\n— workflow wf-briefing\n' }
        }
      ]
    },
    {
      id: 'wf-triage', name: 'ARCHIVE TRIAGE', builtin: true,
      desc: 'List the home directory → LLM groups the entries into at most four buckets',
      steps: [
        { id: 'list', name: 'List home directory', type: 'tool', tool: 'fs.list', args: { path: '~' } },
        {
          id: 'buckets', name: 'Group archive entries', type: 'llm', system: F.triageSystem,
          prompt: 'Group the following home-directory entries into at most four thematic buckets with short names. One line per bucket: NAME — items. No markdown.\n\n{{steps.list}}'
        },
        { id: 'summary', name: 'Compose report', type: 'template', template: 'ARCHIVE TRIAGE — {{date}}\n\n{{steps.buckets}}' }
      ]
    },
    {
      id: 'wf-diagnostic', name: 'DIAGNOSTIC SWEEP', builtin: true,
      desc: 'Telemetry → LLM flags anything anomalous in plain LCARS readout style',
      steps: [
        { id: 'sys', name: 'Read system telemetry', type: 'tool', tool: 'sys.status', args: {} },
        {
          id: 'readout', name: 'Flag anomalies', type: 'llm', system: F.briefingSystem,
          prompt: 'You are a systems diagnostic officer. Read this telemetry and report: (1) the single most important reading, (2) any anomaly or risk worth a watch item, (3) one recommended action. Three short uppercase lines, no markdown.\n\nTELEMETRY:\n{{steps.sys}}'
        },
        { id: 'report', name: 'Diagnostic report', type: 'template', template: 'DIAGNOSTIC SWEEP — {{date}} {{time}}\n\n{{steps.readout}}', optional: false }
      ]
    },
    {
      id: 'wf-research', name: 'RESEARCH BRIEF', builtin: true, input: true,
      desc: 'Input topic → LLM research brief (THESIS / EVIDENCE / OPEN QUESTIONS) → appended to agent notes',
      steps: [
        {
          id: 'brief', name: 'Draft research brief', type: 'llm', system: 'You write compact research briefs. Plain text only.',
          prompt: 'Write a compact research brief on the topic below. Three sections on their own lines: THESIS / EVIDENCE / OPEN QUESTIONS. 150 words maximum. No markdown symbols.\n\nTOPIC: {{input}}'
        },
        { id: 'append', name: 'Append to agent notes', type: 'tool', tool: 'notes.append', args: { title: 'RESEARCH BRIEF — {{input}}', text: '{{steps.brief}}' } }
      ]
    },
    {
      id: 'wf-distill', name: 'LOG DISTILLER', builtin: true,
      desc: 'Read ~/notes/agent-notes.md → LLM distils open items and decisions → appended as a digest',
      steps: [
        { id: 'notes', name: 'Read agent notes', type: 'tool', tool: 'fs.read', args: { path: '~/notes/agent-notes.md', limit: 4000 } },
        {
          id: 'digest', name: 'Distil open items', type: 'llm', system: F.briefingSystem,
          prompt: 'From the notes below extract: OPEN ITEMS (max 3) and DECISIONS (max 3). Uppercase labels, one item per line, no markdown.\n\n{{steps.notes}}'
        },
        { id: 'file', name: 'Append digest', type: 'tool', tool: 'notes.append', args: { title: 'DIGEST {{date}}', text: '{{steps.digest}}' } }
      ]
    }
  ];

  /* ── template interpolation ─────────────────────────────────────────────── */
  function interpolate(tpl, ctx) {
    return String(tpl == null ? '' : tpl).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, function (m, key) {
      if (key === 'input') return ctx.input == null ? '' : String(ctx.input);
      if (key === 'prev') return ctx.prev == null ? '' : String(ctx.prev);
      if (key === 'date') return ctx.date;
      if (key === 'time') return ctx.time;
      if (key.indexOf('steps.') === 0) {
        const k = key.slice(6);
        if (Object.prototype.hasOwnProperty.call(ctx.steps, k)) return ctx.steps[k] == null ? '' : String(ctx.steps[k]);
        const n = Number(k);
        if (n >= 1 && n <= ctx.order.length) {
          const sid = ctx.order[n - 1];
          return ctx.steps[sid] == null ? '' : String(ctx.steps[sid]);
        }
        return '';
      }
      return m;
    });
  }
  function deepInterpolate(v, ctx) {
    if (typeof v === 'string') return interpolate(v, ctx);
    if (Array.isArray(v)) return v.map(function (x) { return deepInterpolate(x, ctx); });
    if (v && typeof v === 'object') {
      const o = {};
      Object.keys(v).forEach(function (k) { o[k] = deepInterpolate(v[k], ctx); });
      return o;
    }
    return v;
  }

  /* ── definition store ───────────────────────────────────────────────────── */
  function normalizeStep(s, i) {
    const st = Object.assign({}, s);
    st.id = st.id || ('step' + (i + 1));
    st.name = st.name || st.id;
    if (!st.type) st.type = st.tool ? 'tool' : (st.prompt ? 'llm' : 'template');
    return st;
  }
  function custom() {
    const c = sget('workflows', []);
    return Array.isArray(c) ? c : [];
  }
  function list() {
    const byId = {};
    BUILTINS.forEach(function (w) { byId[w.id] = Object.assign({}, w, { steps: w.steps.map(normalizeStep) }); });
    custom().forEach(function (w) {
      if (!w || !w.id || !Array.isArray(w.steps)) return;
      byId[w.id] = Object.assign({ builtin: !!byId[w.id] }, w, { steps: w.steps.map(normalizeStep) });
    });
    return Object.keys(byId).map(function (k) { return byId[k]; });
  }
  function get(idOrName) {
    const q = String(idOrName == null ? '' : idOrName).trim().toLowerCase();
    const all = list();
    return all.find(function (w) { return w.id.toLowerCase() === q; }) ||
      all.find(function (w) { return w.name.toLowerCase() === q; }) ||
      all.find(function (w) { return w.name.toLowerCase().indexOf(q) !== -1; }) || null;
  }
  function save(def) {
    if (!def || !def.name || !Array.isArray(def.steps) || !def.steps.length) throw new Error('workflow needs a name and at least one step');
    const w = {
      id: def.id || ('wf-' + String(def.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)),
      name: String(def.name).toUpperCase(), desc: def.desc || '', input: !!def.input,
      steps: def.steps.map(normalizeStep)
    };
    const c = custom().filter(function (x) { return x.id !== w.id; });
    c.push(w); sset('workflows', c);
    emit('wf:defs', { defs: list() });
    return w;
  }
  function remove(id) {
    const c = custom();
    const next = c.filter(function (x) { return x.id !== id; });
    if (next.length === c.length) return false;
    sset('workflows', next); emit('wf:defs', { defs: list() });
    return true;
  }

  /* ── runner ─────────────────────────────────────────────────────────────── */
  function trimRun(run) {
    return {
      id: run.id, wfId: run.wfId, wfName: run.wfName, status: run.status, startedAt: run.startedAt, endedAt: run.endedAt,
      input: run.input, error: run.error || '',
      steps: run.steps.map(function (s) { return { id: s.id, name: s.name, type: s.type, status: s.status, ms: s.ms, output: String(s.output || '').slice(0, 900), error: s.error || '' }; })
    };
  }
  function runs() { const r = sget('wfRuns', []); return Array.isArray(r) ? r : []; }
  function saveRun(run) {
    const r = runs();
    r.unshift(trimRun(run));
    sset('wfRuns', r.slice(0, 12));
  }
  function isRunning() { return !!(active && active.status === 'running'); }
  function activeRun() { return active; }

  async function run(idOrName, opts) {
    opts = opts || {};
    const wf = get(idOrName);
    if (!wf) throw new Error('Unknown workflow: ' + idOrName);
    if (isRunning()) throw new Error('Workflow "' + active.wfName + '" is already running');
    if (!deps || !deps.tools || !deps.llm) throw new Error('AOSWorkflows.init() has not been called');

    const d = new Date(now());
    const ctx = {
      input: opts.input == null ? '' : String(opts.input),
      prev: '', date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16),
      steps: {}, order: wf.steps.map(function (s) { return s.id; })
    };
    const runObj = {
      id: uid(), wfId: wf.id, wfName: wf.name, status: 'running', startedAt: now(), endedAt: null,
      input: ctx.input, error: '',
      steps: wf.steps.map(function (s) { return { id: s.id, name: s.name, type: s.type, status: 'pending', ms: 0, output: '', error: '' }; }),
      _cancel: false, _ctrl: null
    };
    active = runObj;
    emit('wf:run', { run: runObj });

    for (let i = 0; i < wf.steps.length; i++) {
      const def = wf.steps[i], st = runObj.steps[i];
      if (runObj._cancel) break;
      st.status = 'running';
      emit('wf:step', { run: runObj, index: i });
      const t0 = now();
      try {
        if (def.type === 'tool') {
          const args = deepInterpolate(def.args || {}, ctx);
          const res = await deps.tools.call(def.tool, args);
          if (!res.ok) throw new Error(res.result || 'tool failed');
          st.output = res.result;
          st.status = 'done';
        } else if (def.type === 'llm') {
          const prompt = interpolate(def.prompt || '', ctx);
          const messages = [];
          if (def.system) messages.push({ role: 'system', content: interpolate(def.system, ctx) });
          messages.push({ role: 'user', content: prompt });
          runObj._ctrl = new AbortController();
          const r = await deps.llm.chat(messages, { signal: runObj._ctrl.signal, maxTokens: def.maxTokens || 700 });
          runObj._ctrl = null;
          if (runObj._cancel) { st.status = 'cancelled'; break; }
          st.output = r.text;
          st.model = r.model;
          st.status = 'done';
        } else if (def.type === 'template') {
          st.output = interpolate(def.template || '', ctx);
          st.status = 'done';
        } else {
          throw new Error('unknown step type "' + def.type + '"');
        }
      } catch (e) {
        st.ms = Math.max(0, now() - t0);
        if (runObj._cancel || (e && e.name === 'AbortError')) {
          st.status = 'cancelled'; st.error = 'cancelled'; break;
        }
        st.error = e && e.message ? e.message : String(e);
        if (def.optional) {
          st.status = 'skipped';
          st.output = st.output || '(optional step skipped — ' + st.error + ')';
        } else {
          st.status = 'error';
          st.output = st.output || '';
          runObj.status = 'error';
          runObj.error = 'Step "' + st.name + '" failed: ' + st.error;
        }
      } finally {
        if (st.status !== 'pending') st.ms = Math.max(0, now() - t0);
      }
      ctx.steps[st.id] = st.output;
      if (st.status === 'done' || st.status === 'skipped') { if (st.status === 'done' && st.output) ctx.prev = st.output; }
      emit('wf:step', { run: runObj, index: i });
      if (runObj.status === 'error') break;
    }

    if (runObj.status === 'running') runObj.status = runObj._cancel ? 'cancelled' : 'done';
    runObj.endedAt = now();
    delete runObj._cancel; delete runObj._ctrl;
    active = null;
    saveRun(runObj);
    emit('wf:done', { run: runObj });
    emit('wf:run', { run: runObj });
    return runObj;
  }
  function cancel() {
    if (!active) return false;
    active._cancel = true;
    if (active._ctrl) { try { active._ctrl.abort(); } catch (e) {} }
    return true;
  }
  function init(d) { deps = d || null; active = null; }
  function resetCustom() { sset('workflows', []); emit('wf:defs', { defs: list() }); }

  return {
    init: init, builtins: function () { return BUILTINS.map(function (w) { return Object.assign({}, w, { steps: w.steps.map(normalizeStep) }); }); },
    list: list, get: get, save: save, remove: remove, resetCustom: resetCustom,
    run: run, cancel: cancel, isRunning: isRunning, activeRun: activeRun, runs: runs,
    interpolate: interpolate, deepInterpolate: deepInterpolate, normalizeStep: normalizeStep
  };
});
