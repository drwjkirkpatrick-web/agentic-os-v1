/* AOSTools — local tool registry the agent core & workflows can call.
   Each tool: { name, desc, args: {k: 'type — hint'}, run(args) → Promise<string> } */
(function (global) {
  'use strict';
  const Fmt = global.AOSFmt;
  const Bridge = global.AOSBridge;

  const registry = new Map();   /* name → { name, desc, args, run, calls, last, lastMs, lastOk } */
  const history = [];           /* last 60 calls */

  function def(name, desc, args, run) {
    registry.set(name, { name: name, desc: desc, args: args || {}, run: run, calls: 0, last: '', lastMs: 0, lastOk: null });
  }

  /* ── system & time ──────────────────────────────────────────────────────── */
  def('sys.status', 'Host telemetry: CPU, memory, temperature, disk, uptime', {}, async function () {
    const s = await Bridge.sys();
    const memPct = s.mem.total ? Math.round(s.mem.used / s.mem.total * 100) : 0;
    const diskPct = s.disk && s.disk.total ? Math.round(s.disk.used / s.disk.total * 100) : 0;
    return [
      'HOST ' + s.host + ' · ' + s.platform + ' · ' + s.cores + ' cores',
      'CPU ' + s.cpu + '% · LOAD ' + (s.load || []).join(' '),
      'MEM ' + memPct + '% (' + Fmt.fmtBytes(s.mem.used) + ' / ' + Fmt.fmtBytes(s.mem.total) + ')',
      'TEMP ' + (s.temp == null ? 'N/A' : s.temp + ' C') + (s.simulated ? ' · SIMULATED' : ''),
      'DISK ' + diskPct + '% used of ' + (s.disk ? Fmt.fmtBytes(s.disk.total) : 'n/a'),
      'UPTIME ' + Fmt.fmtDuration(s.uptime)
    ].join('\n');
  });

  def('clock.now', 'Current local date, time and stardate', {}, async function () {
    const d = new Date();
    return Fmt.dateStr(d) + ' · ' + Fmt.timeStr(d) + ' · STARDATE ' + Fmt.stardate(d).toFixed(1);
  });

  /* ── filesystem ─────────────────────────────────────────────────────────── */
  def('fs.list', 'List a directory on the host', { path: 'string — directory, default "~"' }, async function (a) {
    const r = await Bridge.fs.list(a.path || '~');
    if (!r.entries.length) return '(empty directory ' + r.path + ')';
    return 'DIR ' + r.path + '\n' + r.entries.slice(0, 80).map(function (e) {
      return (e.dir ? '[DIR] ' : '      ') + e.name + (e.dir ? '' : '  ·  ' + Fmt.fmtBytes(e.size));
    }).join('\n');
  });

  def('fs.read', 'Read a text file', { path: 'string', limit: 'number — max chars (default 4000)' }, async function (a) {
    const r = await Bridge.fs.read(a.path);
    const lim = Math.max(200, Math.min(20000, Number(a.limit) || 4000));
    const c = String(r.content || '');
    return c.length > lim ? c.slice(0, lim) + '\n…[truncated ' + (c.length - lim) + ' chars]' : c;
  });

  def('fs.write', 'Write a text file (creates parent folders)', { path: 'string', content: 'string' }, async function (a) {
    if (!a.path) throw new Error('fs.write needs a path');
    const r = await Bridge.fs.write(a.path, a.content == null ? '' : String(a.content));
    return 'WROTE ' + r.path + ' (' + Fmt.fmtBytes(r.size) + ')';
  });

  def('notes.append', 'Append a dated entry to the agent notes file', { text: 'string', title: 'string — optional heading' }, async function (a) {
    const path = '~/notes/agent-notes.md';
    let prev = '';
    try { prev = (await Bridge.fs.read(path)).content; } catch (e) { prev = '# AGENT NOTES\n'; }
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const entry = '\n' + (a.title ? '## ' + a.title + '\n' : '') + '- ' + stamp + '  ' + String(a.text || '').replace(/\n+/g, '\n  ') + '\n';
    const r = await Bridge.fs.write(path, (prev.replace(/\s*$/, '\n') + entry));
    return 'APPENDED ' + r.path + ' (' + Fmt.fmtBytes(r.size) + ')';
  });

  /* ── OS control ─────────────────────────────────────────────────────────── */
  def('task.open', 'Switch the workspace to a task (overview, files, writer, terminal, calc, chrono, audio, imager, studio, comm, agentops, llmview, sysmon, settings)', { id: 'string — task id or name' }, async function (a) {
    const defn = global.AOSTasks.findByName(a.id);
    if (!defn) throw new Error('no such task "' + a.id + '" — available: ' + global.AOSTasks.list().map(function (d) { return d.id; }).join(', '));
    global.AOSTasks.show(defn.id);
    return 'OPENED TASK ' + defn.no + ' — ' + defn.title;
  });

  def('task.list', 'List the tasks (applications) installed on Agentic OS', {}, async function () {
    return global.AOSTasks.list().map(function (d) { return String(d.no).padStart(2, '0') + '  ' + d.id + ' — ' + d.name + ' · ' + (d.tagline || d.title); }).join('\n');
  });

  def('theme.set', 'Set or cycle the LCARS palette (24 themes: 8 standard canon + 16 LCARS 2027)', { id: 'string — palette id (optional)', next: 'boolean — cycle to the next palette' }, async function (a) {
    if (a.next || !a.id) {
      const t = global.AOSTheme.cycle(1);
      return 'THEME ' + t.name.toUpperCase() + ' (' + t.label + ') · ' + (t.index + 1) + ' / ' + t.total;
    }
    const t = global.AOSTheme.set(a.id);
    if (!t) throw new Error('unknown palette "' + a.id + '"');
    return 'THEME ' + t.name.toUpperCase() + ' (' + t.label + ')';
  });

  def('theme.list', 'List all 24 palettes', {}, async function () {
    return global.AOSPalettes.list.map(function (p) { return String(p.index + 1).padStart(2, '0') + '  ' + p.id + ' — ' + p.name + ' [' + (p.group === '2027' ? '2027' : 'standard ' + p.era) + ']'; }).join('\n');
  });

  def('calc.eval', 'Evaluate an arithmetic expression', { expr: 'string — e.g. "2^10 * sin(pi/6)"' }, async function (a) {
    const r = global.AOSMath.evaluate(a.expr);
    if (!r.ok) throw new Error(r.error);
    return a.expr + ' = ' + global.AOSMath.formatValue(r.value);
  });

  /* ── workflows & links ──────────────────────────────────────────────────── */
  def('workflow.list', 'List agentic workflows', {}, async function () {
    return global.AOSWorkflows.list().map(function (w) { return w.id + ' — ' + w.name + ' (' + w.steps.length + ' steps) · ' + (w.desc || ''); }).join('\n');
  });

  def('workflow.run', 'Run a workflow by id or name and return its result', { id: 'string', input: 'string — optional workflow input' }, async function (a) {
    const run = await global.AOSWorkflows.run(a.id, { input: a.input || '' });
    const lastOut = (run.steps.filter(function (s) { return s.output; }).pop() || {}).output || '';
    return 'WORKFLOW ' + run.wfName + ' → ' + String(run.status).toUpperCase() + ' in ' + Fmt.fmtMs((run.endedAt || Date.now()) - run.startedAt) +
      (run.error ? '\nERROR: ' + run.error : '') + '\n' + String(lastOut).slice(0, 1500);
  });

  def('link.status', 'Report agent links and their health', {}, async function () {
    const links = global.AOSLinks.list();
    return links.map(function (l) {
      const st = l.status || { state: 'unknown' };
      return (l.id === global.AOSLinks.activeId() ? '* ' : '  ') + l.id + ' — ' + l.name + ' [' + l.kind + '] ' + l.url + ' · ' + st.state + (st.ms ? ' ' + st.ms + 'ms' : '') + (st.error ? ' · ' + st.error : '');
    }).join('\n');
  });

  /* ── registry API ───────────────────────────────────────────────────────── */
  function list() {
    return Array.from(registry.values()).map(function (t) {
      return { name: t.name, desc: t.desc, args: t.args, calls: t.calls, last: t.last, lastMs: t.lastMs, lastOk: t.lastOk };
    });
  }
  async function call(name, args) {
    const t = registry.get(name);
    if (!t) return { ok: false, result: 'unknown tool "' + name + '"', ms: 0 };
    const t0 = Date.now();
    try {
      const out = await t.run(args || {});
      const ms = Date.now() - t0;
      const text = typeof out === 'string' ? out : JSON.stringify(out);
      t.calls++; t.last = text.slice(0, 400); t.lastMs = ms; t.lastOk = true;
      const entry = { t: Date.now(), name: name, args: args || {}, ok: true, ms: ms, result: text };
      history.push(entry); if (history.length > 60) history.shift();
      if (global.AOSStore) global.AOSStore.emit('tool:call', entry);
      return { ok: true, result: text, ms: ms };
    } catch (e) {
      const ms = Date.now() - t0;
      const text = e && e.message ? e.message : String(e);
      t.calls++; t.last = 'ERROR: ' + text; t.lastMs = ms; t.lastOk = false;
      const entry = { t: Date.now(), name: name, args: args || {}, ok: false, ms: ms, result: text };
      history.push(entry); if (history.length > 60) history.shift();
      if (global.AOSStore) global.AOSStore.emit('tool:call', entry);
      return { ok: false, result: text, ms: ms };
    }
  }
  function promptMenu() {
    return Array.from(registry.values()).map(function (t) {
      const args = Object.keys(t.args).length ? JSON.stringify(t.args) : '{}';
      return '- ' + t.name + ' ' + args + ' : ' + t.desc;
    }).join('\n');
  }
  function recent() { return history.slice(-30).reverse(); }

  global.AOSTools = { list: list, call: call, prompt: promptMenu, recent: recent };
})(window);
