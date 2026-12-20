/* Agentic OS v1 — core unit tests (node --test tests/core.test.cjs)
   Pure modules only: format, mathexpr, palettes/themes.css, workflow engine,
   agent runtime (with fake llm + tools + store). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const Fmt = require(path.join(ROOT, 'js/core/format.js'));
const MathX = require(path.join(ROOT, 'js/core/mathexpr.js'));
const Palettes = require(path.join(ROOT, 'js/core/palettes.js'));
const Workflows = require(path.join(ROOT, 'js/agent/workflows.js'));
const Runtime = require(path.join(ROOT, 'js/agent/runtime.js'));

function memStore() {
  const m = new Map();
  return {
    get: (k, f) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : (f === undefined ? null : f)),
    set: (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); return true; },
    _map: m
  };
}

/* ── format ─────────────────────────────────────────────────────────────── */
test('format helpers', () => {
  assert.equal(Fmt.pad2(3), '03');
  assert.equal(Fmt.fmtBytes(512), '512 B');
  assert.equal(Fmt.fmtBytes(1536), '1.50 KB');
  assert.equal(Fmt.fmtBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(Fmt.fmtDuration(3725), '1h 02m');
  assert.equal(Fmt.fmtDuration(65), '1m 05s');
  assert.equal(Fmt.fmtClock(125), '02:05');
  assert.equal(Fmt.approxTokens('12345678'), 2);
  assert.equal(Fmt.truncate('abcdefgh', 5), 'abcd…');
  assert.equal(Fmt.slug('Shift Briefing!'), 'shift-briefing');
  const sd = Fmt.stardate(new Date(2026, 11, 20, 12, 0));
  assert.ok(sd > 80000 && sd < 82000, 'stardate for 2026 is ~81k, got ' + sd);
  assert.ok(Fmt.stardate(new Date(2027, 0, 1)) > sd);
});

/* ── math ───────────────────────────────────────────────────────────────── */
test('mathexpr precedence, functions, errors', () => {
  const ev = (x) => MathX.evaluate(x);
  assert.equal(ev('2+3*4').value, 14);
  assert.equal(ev('(2+3)*4').value, 20);
  assert.equal(ev('2^3^2').value, 512);
  assert.equal(ev('-2^2').value, -4);
  assert.equal(ev('2^-2').value, 0.25);
  assert.ok(Math.abs(ev('sin(pi/2)').value - 1) < 1e-12);
  assert.ok(Math.abs(ev('sqrt(16)+abs(-3)').value - 7) < 1e-12);
  assert.equal(ev('5!').value, 120);
  assert.ok(Math.abs(ev('2pi').value - 2 * Math.PI) < 1e-12);
  assert.equal(ev('10 % 3').value, 1);
  assert.ok(Math.abs(ev('ln(e)').value - 1) < 1e-12);
  assert.equal(ev('2×3').value, 6);
  assert.equal(ev('2 ÷ 4').value, 0.5);
  assert.equal(ev('1/0').ok, false);
  assert.equal(ev('').ok, false);
  assert.equal(ev('foo(2)').ok, false);
  assert.equal(ev('2+').ok, false);
});

/* ── palettes & themes.css ──────────────────────────────────────────────── */
test('24 palettes: 8 standard + 16 LCARS 2027, unique ids', () => {
  assert.equal(Palettes.list.length, 24);
  assert.equal(Palettes.standard.length, 8);
  assert.equal(Palettes.modern.length, 16);
  assert.equal(new Set(Palettes.list.map((p) => p.id)).size, 24);
  assert.equal(Palettes.defaultId, 'tng-2369');
  Palettes.list.forEach((p) => assert.ok(p.name && p.group && p.note, 'palette metadata ' + p.id));
});

test('themes.css defines every palette with all 16 semantic roles', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/themes.css'), 'utf8');
  const ROLES = ['frame', 'frame-2', 'primary', 'primary-2', 'secondary', 'data', 'data-2', 'data-3', 'nav', 'nav-2', 'alert', 'alert-2', 'text', 'text-data', 'flash'];
  Palettes.list.forEach((p) => {
    const re = new RegExp('\\[data-lcars-palette="' + p.id + '"\\]\\s*\\{([\\s\\S]*?)\\}');
    const m = css.match(re);
    assert.ok(m, 'missing theme block ' + p.id);
    ROLES.forEach((r) => assert.ok(m[1].indexOf('--lcars-' + r + ':') !== -1, p.id + ' missing --lcars-' + r));
  });
});

/* ── workflow engine ────────────────────────────────────────────────────── */
function wfDeps(overrides) {
  const calls = { tools: [], llm: [], emit: [] };
  const store = memStore();
  const tools = {
    call: async (name, args) => {
      calls.tools.push({ name, args });
      if (overrides && overrides[name]) return overrides[name](args);
      if (name === 'sys.status') return { ok: true, result: 'CPU 12% · MEM 44% · TEMP 47 C', ms: 3 };
      if (name === 'clock.now') return { ok: true, result: 'SUN 20 DEC 2026 · 12:00:00 · STARDATE 81000.0', ms: 1 };
      if (name === 'fs.write') return { ok: true, result: 'WROTE ' + args.path + ' (' + args.content.length + ' chars)', ms: 2 };
      if (name === 'fs.list') return { ok: true, result: 'DIR ~\n[DIR] notes\nwelcome.txt', ms: 2 };
      if (name === 'fs.read') return { ok: true, result: '# AGENT NOTES\n- item one', ms: 2 };
      if (name === 'notes.append') return { ok: true, result: 'APPENDED ~/notes/agent-notes.md', ms: 2 };
      return { ok: false, result: 'unknown tool ' + name, ms: 0 };
    },
    prompt: () => '- sys.status {} : telemetry'
  };
  const llm = {
    chat: async (messages, opts) => {
      calls.llm.push({ messages, opts });
      if (overrides && overrides.__llm) return overrides.__llm(messages, opts);
      const last = messages[messages.length - 1].content;
      return { text: 'LLM-DRAFT [' + last.replace(/\s+/g, ' ').slice(0, 60) + ']', ms: 5, model: 'fake-model' };
    }
  };
  Workflows.init({ llm, tools, store, emit: (evt, data) => calls.emit.push({ evt, data }), now: () => Date.UTC(2026, 11, 20, 12, 0) });
  return { calls, store };
}

test('workflow: interpolate handles input, prev, steps.<id>, steps.<n>, date/time', () => {
  const ctx = { input: 'TOPIC', prev: 'PREV', date: '2026-12-20', time: '12:00', steps: { a: 'AAA', b: 'BBB' }, order: ['a', 'b'] };
  assert.equal(Workflows.interpolate('{{input}} / {{steps.a}} / {{steps.2}} / {{prev}} / {{date}} {{time}}', ctx), 'TOPIC / AAA / BBB / PREV / 2026-12-20 12:00');
  assert.equal(Workflows.interpolate('x {{steps.missing}} y', ctx), 'x  y');
  const deep = Workflows.deepInterpolate({ path: '~/{{input}}.md', nested: ['{{steps.a}}', 3] }, ctx);
  assert.deepEqual(deep, { path: '~/TOPIC.md', nested: ['AAA', 3] });
});

test('workflow: SHIFT BRIEFING runs 4 steps, interpolates tool args, files history', async () => {
  const { calls, store } = wfDeps();
  const run = await Workflows.run('wf-briefing', {});
  assert.equal(run.status, 'done');
  assert.equal(run.steps.length, 4);
  assert.deepEqual(run.steps.map((s) => s.status), ['done', 'done', 'done', 'done']);
  assert.ok(run.steps[2].output.startsWith('LLM-DRAFT'));
  const write = calls.tools.find((c) => c.name === 'fs.write');
  assert.equal(write.args.path, '~/notes/briefing.md');
  assert.ok(write.args.content.indexOf('LLM-DRAFT') !== -1, 'briefing content interpolated from llm step');
  assert.ok(write.args.content.indexOf('STARDATE 81000.0') !== -1, 'clock step interpolated');
  assert.equal(calls.llm.length, 1);
  assert.equal(store.get('wfRuns', []).length, 1);
  assert.equal(store.get('wfRuns')[0].status, 'done');
  assert.equal(Workflows.isRunning(), false);
});

test('workflow: RESEARCH BRIEF uses input; unknown workflow rejects; custom save/remove', async () => {
  const { calls } = wfDeps();
  const run = await Workflows.run('RESEARCH BRIEF', { input: 'ORCHIDS' });
  assert.equal(run.status, 'done');
  assert.ok(calls.llm[0].messages[1].content.indexOf('TOPIC: ORCHIDS') !== -1);
  const append = calls.tools.find((c) => c.name === 'notes.append');
  assert.equal(append.args.title, 'RESEARCH BRIEF — ORCHIDS');
  await assert.rejects(() => Workflows.run('does-not-exist'), /Unknown workflow/);

  const saved = Workflows.save({ name: 'Two Step', steps: [{ id: 'one', type: 'template', template: 'A {{input}}' }, { id: 'two', type: 'template', template: 'B {{steps.one}}' }] });
  assert.equal(saved.id, 'wf-two-step');
  assert.ok(Workflows.list().some((w) => w.id === 'wf-two-step'));
  const r2 = await Workflows.run('wf-two-step', { input: 'X' });
  assert.equal(r2.steps[1].output, 'B A X');
  assert.equal(Workflows.remove('wf-two-step'), true);
  assert.ok(!Workflows.list().some((w) => w.id === 'wf-two-step'));
});

test('workflow: a failing step errors the run; optional step is skipped', async () => {
  const { calls } = wfDeps({ 'fs.read': () => ({ ok: false, result: 'ENOENT: no such file', ms: 1 }) });
  const run = await Workflows.run('wf-distill', {});
  assert.equal(run.status, 'error');
  assert.equal(run.steps[0].status, 'error');
  assert.match(run.error, /Read agent notes/);
  assert.equal(calls.llm.length, 0);

  const saved = Workflows.save({ name: 'Optional Probe', steps: [
    { id: 'maybe', type: 'tool', tool: 'fs.read', args: { path: '~/missing.md' }, optional: true },
    { id: 'after', type: 'template', template: 'AFTER {{steps.maybe}}' }
  ] });
  const r2 = await Workflows.run(saved.id, {});
  assert.equal(r2.status, 'done');
  assert.equal(r2.steps[0].status, 'skipped');
  assert.equal(r2.steps[1].status, 'done');
  assert.match(r2.steps[1].output, /^AFTER \(optional step skipped/);
});

test('workflow: builtin diagnostics template uses date/time and builtin count is 5', async () => {
  const { calls } = wfDeps();
  assert.equal(Workflows.builtins().length, 5);
  const run = await Workflows.run('wf-diagnostic', {});
  assert.equal(run.status, 'done');
  assert.ok(run.steps[2].output.indexOf('DIAGNOSTIC SWEEP — 2026-12-20 12:00') === 0);
  assert.ok(calls.tools.some((c) => c.name === 'sys.status'));
});

/* ── runtime: fence filter + tool parsing ───────────────────────────────── */
test('runtime: fenceFilter hides tool blocks from visible stream', () => {
  const f = Runtime.fenceFilter();
  const raw = 'Checking.\n```tool\n{"tool":"sys.status","args":{}}\n```\nDone.';
  let vis = '';
  for (const ch of raw) vis += f.feed(ch);
  vis += f.end();
  assert.equal(vis.trim(), 'Checking.\n\nDone.');
  assert.deepEqual(Runtime.extractToolCalls(raw), [{ tool: 'sys.status', args: {} }]);

  const f2 = Runtime.fenceFilter();
  let v2 = '';
  v2 += f2.feed('Use `code` and ');
  v2 += f2.feed('finish.');
  v2 += f2.end();
  assert.equal(v2, 'Use `code` and finish.');
});

test('runtime: extractToolCalls parses several blocks, arrays, string args', () => {
  const raw = '```tool\n{"tool":"a.one","args":{"x":1}}\n```\n```tool\n[{"name":"b.two","arguments":"{\\"y\\":2}"},{"tool":"c.three"}]\n```';
  const calls = Runtime.extractToolCalls(raw);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], { tool: 'a.one', args: { x: 1 } });
  assert.deepEqual(calls[1], { tool: 'b.two', args: { y: 2 } });
  assert.deepEqual(calls[2], { tool: 'c.three', args: {} });
});

/* ── runtime: agent loop with a fake LLM ────────────────────────────────── */
function rtDeps(opts) {
  opts = opts || {};
  const evts = [];
  const store = memStore();
  const calls = { tools: [], llm: [], activeLink: 0 };
  const tools = {
    call: async (name, args) => { calls.tools.push({ name, args }); return { ok: true, result: opts.toolResult || 'CPU 12% · MEM 44%', ms: 4 }; },
    prompt: () => '- sys.status {} : read telemetry'
  };
  const llm = {
    chat: async (messages, o) => {
      calls.llm.push({ messages, o });
      const n = calls.llm.length;
      if (opts.llm) return opts.llm(messages, o, n);
      if (n === 1) {
        const text = 'Checking telemetry.\n```tool\n{"tool":"sys.status","args":{}}\n```';
        if (o.onDelta) o.onDelta(text);
        return { text, ms: 10, tps: 20, usage: { in: 50, out: 20 }, model: 'fake', linkId: 'fake' };
      }
      const text = 'ALL SYSTEMS NOMINAL — CPU 12%.';
      if (o.onDelta) o.onDelta(text);
      return { text, ms: 8, tps: 25, usage: { in: 60, out: 10 }, model: 'fake', linkId: 'fake' };
    }
  };
  const links = {
    active: () => (opts.offline ? { id: 'offline', name: "Ship's Computer", kind: 'offline', model: 'lcars-local', ctx: 8192 } : { id: 'fake', name: 'Fake Link', kind: 'openai', model: 'fake', ctx: 4096 }),
    activeId: () => 'fake'
  };
  Runtime.init({
    llm, tools, links, store, emit: (evt, data) => evts.push({ evt, data }),
    now: () => Date.UTC(2026, 11, 20, 12, 0), fmt: Fmt,
    tasks: { current: () => ({ title: 'OPS // COMMAND OVERVIEW' }) },
    theme: { current: () => ({ name: 'TNG 2369', label: 'STANDARD · 2369' }) }
  });
  return { calls, evts, store };
}

test('runtime: LLM tool loop → observation → final answer', async () => {
  const { calls, evts } = rtDeps();
  const res = await Runtime.send('status please');
  assert.equal(res.text, 'ALL SYSTEMS NOMINAL — CPU 12%.');
  assert.equal(calls.llm.length, 2);
  assert.deepEqual(calls.tools.map((c) => c.name), ['sys.status']);
  assert.ok(calls.llm[0].messages[0].role === 'system');
  assert.ok(calls.llm[0].messages[0].content.indexOf('```tool') !== -1, 'system prompt documents the tool fence');
  assert.ok(calls.llm[0].messages[0].content.indexOf('sys.status') !== -1);
  const obs = calls.llm[1].messages.find((m) => m.role === 'user' && m.content.indexOf('OBSERVATION [sys.status]') === 0);
  assert.ok(obs, 'second call includes the observation');
  assert.ok(obs.content.indexOf('CPU 12%') !== -1);

  const session = Runtime.currentSession();
  assert.equal(session.messages[0].role, 'user');
  const assistant = session.messages.filter((m) => m.role === 'assistant');
  assert.equal(assistant.length, 2);
  assert.equal(assistant[0].tools.length, 1);
  assert.equal(assistant[0].tools[0].name, 'sys.status');
  assert.equal(assistant[0].content, 'Checking telemetry.');
  assert.equal(assistant[1].content, 'ALL SYSTEMS NOMINAL — CPU 12%.');
  assert.ok(session.messages.some((m) => m.hidden && m.content.indexOf('OBSERVATION') === 0));

  const kinds = evts.map((e) => e.evt);
  assert.ok(kinds.includes('agent:state'));
  assert.ok(kinds.includes('agent:tool'));
  assert.ok(kinds.includes('agent:delta'));
  assert.ok(kinds.includes('agent:message'));
  assert.equal(Runtime.state(), 'idle');
  assert.ok(Runtime.trace().some((t) => t.kind === 'answer'));
});

test('runtime: offline ship\'s computer plans local tools and answers', async () => {
  const { calls } = rtDeps({ offline: true, toolResult: 'HOST lcars · CPU 12% · MEM 44%' });
  const res = await Runtime.send('status');
  assert.equal(calls.llm.length, 0, 'offline planner never calls the LLM');
  assert.deepEqual(calls.tools.map((c) => c.name), ['sys.status']);
  assert.ok(res.text.indexOf('CPU 12%') !== -1);
  assert.equal(Runtime.state(), 'idle');
  assert.equal(Runtime.offlinePlan('open log')[0].tool, 'task.open');
  assert.equal(Runtime.offlinePlan('open log')[0].args.id, 'log');
  assert.equal(Runtime.offlinePlan('theme next')[0].tool, 'theme.set');
  assert.equal(Runtime.offlinePlan('calc 2+3*4')[0].tool, 'calc.eval');
  assert.equal(Runtime.offlinePlan('run wf-briefing')[0].tool, 'workflow.run');
  assert.equal(Runtime.offlinePlan('read ~/welcome.txt')[0].tool, 'fs.read');
  assert.equal(Runtime.offlinePlan('hello there').length, 0);
});

test('runtime: an unreachable link falls back to the offline planner', async () => {
  const { calls } = rtDeps({ llm: async () => { throw new Error('HTTP 401 — bad key'); }, toolResult: 'CPU 9% · MEM 40%' });
  const res = await Runtime.send('status');
  assert.equal(calls.llm.length, 1);
  assert.equal(calls.llm[0].o.allowOffline, false, 'runtime asks the client not to swallow the failure');
  assert.deepEqual(calls.tools.map((c) => c.name), ['sys.status']);
  assert.ok(res.text.indexOf('CPU 9%') !== -1);
  assert.equal(Runtime.state(), 'idle');
  assert.ok(Runtime.trace().some((t) => t.kind === 'warn'));
});

test('runtime: quickAsk + session management', async () => {
  const { calls } = rtDeps({ llm: async (messages, o) => { if (o.onDelta) o.onDelta('SHORT'); return { text: 'SHORT', ms: 4, model: 'fake' }; } });
  const r = await Runtime.quickAsk('summarise this');
  assert.equal(r.text, 'SHORT');
  assert.equal(calls.llm[0].messages[0].role, 'system');
  const s2 = Runtime.newSession('SECOND');
  assert.equal(Runtime.currentSession().id, s2.id);
  assert.equal(Runtime.sessions().length, 2);
  assert.equal(Runtime.selectSession(Runtime.sessions()[0].id), true);
  Runtime.clearSession();
  assert.equal(Runtime.currentSession().messages.length, 0);
});
