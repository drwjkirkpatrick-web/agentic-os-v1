/* AOSRuntime — the agent core (UMD, testable with injected deps).
   Chat sessions + tool loop: the model may emit ```tool {json}``` fences; the
   runtime runs them through AOSTools, feeds OBSERVATION messages back, and
   repeats until the answer is plain text. When the active link is the offline
   ship's computer (or no link is configured) a rule-based local planner runs
   tools directly and answers in readout style. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AOSRuntime = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let deps = null;
  let sessions = [], curId = null, state = 'idle', abortCtrl = null;
  const traceArr = [];
  const MAX_TRACE = 80, MAX_ROUNDS = 4;

  function storeGet(k, f) { return deps && deps.store ? deps.store.get(k, f) : f; }
  function storeSet(k, v) { if (deps && deps.store) deps.store.set(k, v); }
  function emit(evt, data) { if (deps && deps.emit) deps.emit(evt, data); }
  function now() { return deps && deps.now ? deps.now() : Date.now(); }
  function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function trunc(s, n) { s = String(s == null ? '' : s); return s.length <= n ? s : s.slice(0, n - 1) + '…'; }

  function trace(kind, text, ms) {
    const e = { t: now(), kind: kind, text: trunc(text, 240), ms: ms || 0 };
    traceArr.push(e);
    if (traceArr.length > MAX_TRACE) traceArr.shift();
    emit('agent:trace', e);
    return e;
  }
  function emitState() { emit('agent:state', { state: state, sessionId: curId }); }

  /* ── sessions ───────────────────────────────────────────────────────────── */
  function persist() {
    const trimmed = sessions.slice(-8).map(function (s) {
      return { id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt, messages: s.messages.slice(-60) };
    });
    storeSet('chats', { sessions: trimmed, curId: curId });
  }
  function newSession(title, opts) {
    const s = { id: uid('chat'), title: title || ('SESSION ' + (sessions.length + 1)), createdAt: now(), updatedAt: now(), messages: [] };
    sessions.push(s); curId = s.id; persist();
    if (!opts || !opts.silent) { emit('agent:sessions', listSessions()); emit('agent:cleared', { sessionId: curId }); }
    return s;
  }
  function listSessions() {
    return sessions.map(function (s) {
      return { id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt, count: s.messages.filter(function (m) { return !m.hidden; }).length };
    });
  }
  function currentSession() {
    let s = sessions.find(function (x) { return x.id === curId; });
    if (!s) { s = sessions[sessions.length - 1]; if (!s) s = newSession('BRIDGE', { silent: true }); curId = s.id; }
    return s;
  }
  function selectSession(id) {
    if (!sessions.some(function (s) { return s.id === id; })) return false;
    curId = id; persist(); emit('agent:sessions', listSessions()); emit('agent:selected', { sessionId: id });
    return true;
  }
  function clearSession() {
    const s = currentSession(); s.messages = []; s.updatedAt = now(); persist();
    emit('agent:cleared', { sessionId: s.id }); return s;
  }
  function deleteSession(id) {
    if (sessions.length <= 1) { return clearSession(); }
    sessions = sessions.filter(function (s) { return s.id !== id; });
    if (curId === id) curId = sessions[sessions.length - 1].id;
    persist(); emit('agent:sessions', listSessions()); emit('agent:selected', { sessionId: curId });
    return true;
  }

  /* ── streaming fence filter (hide ```tool blocks from the visible answer) ── */
  function fenceFilter() {
    let inFence = false, buf = '';
    const OPEN = '```tool';
    return {
      feed: function (piece) {
        buf += String(piece == null ? '' : piece);
        let out = '';
        for (;;) {
          if (!inFence) {
            const i = buf.indexOf('```');
            if (i === -1) {
              /* hold back up to two trailing backticks that may start a fence */
              let keep = 0;
              if (buf.endsWith('`')) keep = 1;
              if (buf.endsWith('``')) keep = 2;
              out += buf.slice(0, buf.length - keep);
              buf = buf.slice(buf.length - keep);
              break;
            }
            out += buf.slice(0, i); buf = buf.slice(i);
            if (buf.length < OPEN.length && OPEN.indexOf(buf.toLowerCase()) === 0) break;   /* wait for more */
            if (buf.toLowerCase().indexOf(OPEN) === 0) {
              const nl = buf.indexOf('\n');
              if (nl === -1) break;
              inFence = true; buf = buf.slice(nl + 1);
            } else {
              out += '```'; buf = buf.slice(3);
            }
          } else {
            const j = buf.indexOf('```');
            if (j === -1) { if (buf.length > 24) buf = buf.slice(-12); break; }
            buf = buf.slice(j + 3); inFence = false;
          }
        }
        return out;
      },
      end: function () { const t = inFence ? '' : buf; buf = ''; return t; }
    };
  }

  function extractToolCalls(raw) {
    const out = [];
    const re = /```[ \t]*tool[^\n]*\n([\s\S]*?)```/gi;
    let m;
    while ((m = re.exec(String(raw || '')))) {
      const body = m[1].trim();
      let parsed = null;
      try { parsed = JSON.parse(body); } catch (e) { parsed = null; }
      if (!parsed) {
        const lines = body.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
        for (let i = 0; i < lines.length && !parsed; i++) {
          try { parsed = JSON.parse(lines[i]); } catch (e2) {}
        }
      }
      if (parsed) {
        const list = Array.isArray(parsed) ? parsed : [parsed];
        list.forEach(function (obj) {
          if (!obj || typeof obj !== 'object') return;
          const name = obj.tool || obj.name;
          if (typeof name !== 'string' || !name) return;
          let args = obj.args !== undefined ? obj.args : obj.arguments;
          if (typeof args === 'string') { try { args = JSON.parse(args); } catch (e3) { args = {}; } }
          out.push({ tool: name, args: args && typeof args === 'object' ? args : {} });
        });
      }
    }
    return out;
  }
  function cleanVisible(s) {
    return String(s || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ── system prompt ──────────────────────────────────────────────────────── */
  function buildSystemPrompt(link) {
    const d = new Date(now());
    const task = deps && deps.tasks && deps.tasks.current ? deps.tasks.current() : null;
    const theme = deps && deps.theme && deps.theme.current ? deps.theme.current() : null;
    const sd = deps && deps.fmt && deps.fmt.stardate ? deps.fmt.stardate(d).toFixed(1) : '';
    return [
      "AGENTIC OS v1 — SHIP'S COMPUTER AGENT CORE",
      'You are the onboard agent of an LCARS desktop operating system: windowless, task-based, calm and factual. Answer the captain concisely in plain text — short lines, no markdown headings, no emoji.',
      '',
      'TOOLS — you may call local tools. To call one, include a fenced block exactly like:',
      '```tool',
      '{"tool":"sys.status","args":{}}',
      '```',
      'You can include several blocks. The system replies with "OBSERVATION [tool] …" messages; then continue. Never invent tool results. At most ' + (MAX_ROUNDS - 1) + ' tool rounds before answering.',
      '',
      deps && deps.tools && deps.tools.prompt ? deps.tools.prompt() : '',
      '',
      'CONTEXT',
      '- now: ' + d.toString(),
      '- stardate: ' + sd,
      '- active task: ' + (task ? task.title : 'none'),
      '- palette: ' + (theme ? theme.name + ' (' + theme.label + ')' : 'unknown'),
      '- link: ' + (link ? link.name + ' (' + link.model + ')' : 'offline')
    ].join('\n');
  }

  /* ── tools ──────────────────────────────────────────────────────────────── */
  async function runTool(name, args) {
    state = 'tool'; emitState();
    trace('call', 'CALL ' + name + ' ' + trunc(JSON.stringify(args || {}), 120));
    const r = await deps.tools.call(name, args || {});
    const result = String(r.result == null ? '' : r.result);
    emit('agent:tool', { name: name, args: args || {}, ok: r.ok, ms: r.ms, result: trunc(result, 500) });
    trace('tool', (r.ok ? 'OK ' : 'ERR ') + name + ' · ' + r.ms + ' ms · ' + trunc(result.replace(/\s+/g, ' '), 120));
    return { ok: r.ok, result: result, ms: r.ms };
  }

  /* ── offline planner ────────────────────────────────────────────────────── */
  function offlinePlan(text) {
    const raw = String(text || '').trim();
    const low = raw.toLowerCase();
    const calls = [];
    let m;
    if ((m = low.match(/^(?:calc|compute|=)\s*(.+)$/))) {
      calls.push({ tool: 'calc.eval', args: { expr: m[1] } });
    } else if ((m = low.match(/^(?:run|start)\s+(?:workflow\s+)?([\w-]+)/))) {
      calls.push({ tool: 'workflow.run', args: { id: m[1] } });
    } else if (/^(?:open|go to|switch to|launch|show)\s+(?:task\s+)?(?:the\s+)?([a-z0-9_-]+)[.!?]*$/.test(low) && !/^(?:open|show)\s+(?:~|\/)/.test(low)) {
      calls.push({ tool: 'task.open', args: { id: low.match(/^(?:open|go to|switch to|launch|show)\s+(?:task\s+)?(?:the\s+)?([a-z0-9_-]+)/)[1] } });
    } else if ((m = raw.match(/^(?:read|cat)\s+(~\/\S+|\/\S+|\S+\.\w+)\s*$/i))) {
      calls.push({ tool: 'fs.read', args: { path: m[1] } });
    } else if (/\b(theme|palette|colou?rs?)\b/.test(low)) {
      if (/\b(next|cycle|change|switch|another)\b/.test(low)) calls.push({ tool: 'theme.set', args: { next: true } });
      else calls.push({ tool: 'theme.list', args: {} });
    } else if (/\b(status|diagnostic|systems? (?:report|check)|telemetry|how are you|health)\b/.test(low)) {
      calls.push({ tool: 'sys.status', args: {} });
    } else if (/\b(stardate|clock|what time|current time|what(?:'s| is) the (?:time|date)|^time$|^date$)\b/.test(low)) {
      calls.push({ tool: 'clock.now', args: {} });
    } else if (/\bworkflows?\b/.test(low)) {
      calls.push({ tool: 'workflow.list', args: {} });
    } else if (/\b(links?|connections?|models?)\b/.test(low)) {
      calls.push({ tool: 'link.status', args: {} });
    } else if (/\b(list|ls)\b/.test(low) || /\bwhat files\b/.test(low)) {
      const pm = raw.match(/(~\/[\w./-]+)/);
      calls.push({ tool: 'fs.list', args: { path: pm ? pm[1] : '~' } });
    } else if (/\b(tasks?|apps?)\b/.test(low)) {
      calls.push({ tool: 'task.list', args: {} });
    }
    return calls;
  }
  function offlineAnswer(text, results) {
    if (!results.length) {
      return "LOCAL SHIP'S COMPUTER — no external agent link is reachable.\n\n" +
        'I can act on board systems directly: STATUS · TIME · LIST FILES · OPEN LOG · THEME NEXT · CALC 2^10 · RUN WF-BRIEFING.\n\n' +
        'About "' + trunc(String(text).replace(/\s+/g, ' '), 120) + '": connect a link in CONF → AGENT LINKS for open-ended answers (Hermes gateway :8642 · Ollama :11434 · llama.cpp :8080).';
    }
    return results.map(function (r) { return (r.ok ? '' : 'ERROR — ') + String(r.result).trim(); }).join('\n\n');
  }

  /* ── offline "streaming" for quickAsk / workflow polish ─────────────────── */
  async function quickAsk(prompt, opts) {
    opts = opts || {};
    if (!deps || !deps.llm) throw new Error('runtime not initialised');
    const messages = [{ role: 'system', content: "You are the ship's computer of Agentic OS. Answer concisely in plain text." }, { role: 'user', content: String(prompt) }];
    const r = await deps.llm.chat(messages, { maxTokens: opts.maxTokens || 500, signal: opts.signal, timeoutMs: opts.timeoutMs || 90000 });
    return r;
  }

  /* ── offline turn: rule-based planner + local tools + readout answer ────── */
  async function offlineTurn(session, content) {
    const calls = offlinePlan(content);
    const results = [];
    for (let i = 0; i < calls.length; i++) results.push(await runTool(calls[i].tool, calls[i].args));
    const finalText = offlineAnswer(content, results);
    state = 'streaming'; emitState();
    const chunks = finalText.match(/\S+\s*/g) || [finalText];
    for (let i = 0; i < chunks.length; i++) {
      if (abortCtrl && abortCtrl.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      emit('agent:delta', { text: chunks[i], sessionId: session.id });
      if (i % 5 === 4) await new Promise(function (r) { setTimeout(r, 14); });
    }
    const am = { role: 'assistant', content: finalText, t: now(), tools: [], offline: true };
    session.messages.push(am); session.updatedAt = now(); persist();
    emit('agent:message', { message: am, sessionId: session.id });
    trace('answer', finalText.replace(/\s+/g, ' ').slice(0, 140));
    return finalText;
  }

  /* ── send ───────────────────────────────────────────────────────────────── */
  async function send(text, opts) {
    opts = opts || {};
    if (!deps) throw new Error('AOSRuntime.init() has not been called');
    if (state !== 'idle') throw new Error('AGENT BUSY');
    const session = currentSession();
    const content = String(text == null ? '' : text).trim();
    if (!content) return { text: '' };
    const userMsg = { role: 'user', content: content, t: now() };
    session.messages.push(userMsg);
    session.updatedAt = now();
    if (session.title === 'BRIDGE' || /^SESSION /.test(session.title)) session.title = trunc(content.replace(/\s+/g, ' '), 26);
    persist(); emit('agent:message', { message: userMsg, sessionId: session.id });
    abortCtrl = new AbortController();
    state = 'thinking'; emitState(); trace('user', content.replace(/\s+/g, ' ').slice(0, 140));
    let finalText = '';

    try {
      const link = deps.links ? deps.links.active() : null;
      const offline = !link || link.kind === 'offline';

      if (offline) {
        finalText = await offlineTurn(session, content);
      } else {
        let transcript = session.messages.slice(-16).map(function (m) { return { role: m.role, content: m.content }; });
        let answered = false;
        for (let round = 0; round < MAX_ROUNDS && !answered; round++) {
          state = 'thinking'; emitState();
          const messages = [{ role: 'system', content: buildSystemPrompt(link) }].concat(transcript);
          let raw = '', visible = '';
          const filt = fenceFilter();
          let res;
          try {
            res = await deps.llm.chat(messages, {
              signal: abortCtrl.signal, timeoutMs: 120000, allowOffline: false,
              onDelta: function (piece) {
                raw += piece;
                const v = filt.feed(piece);
                if (v) {
                  visible += v;
                  if (state !== 'streaming') { state = 'streaming'; emitState(); }
                  emit('agent:delta', { text: v, sessionId: session.id });
                }
              }
            });
          } catch (err) {
            if ((abortCtrl && abortCtrl.signal.aborted) || (err && err.name === 'AbortError')) throw err;
            trace('warn', 'link failed — ' + String((err && err.message) || err).slice(0, 120) + ' · local planner engaged');
            finalText = await offlineTurn(session, content);
            answered = true;
            break;
          }
          if (!raw) {
            raw = res.text || '';
            const v = filt.feed(raw);
            if (v) {
              visible += v;
              if (state !== 'streaming') { state = 'streaming'; emitState(); }
              emit('agent:delta', { text: v, sessionId: session.id });
            }
          }
          const tail = filt.end();
          if (tail) { visible += tail; emit('agent:delta', { text: tail, sessionId: session.id }); }
          visible = cleanVisible(visible);
          const calls = extractToolCalls(raw);
          trace('llm', (res.model || link.model) + ' · ' + (res.ms || 0) + ' ms' + (res.offline ? ' · offline fallback' : '') + (calls.length ? ' · ' + calls.length + ' tool call(s)' : ''));

          if (calls.length) {
            const am = { role: 'assistant', content: visible, t: now(), tools: [] };
            session.messages.push(am);
            emit('agent:message', { message: am, sessionId: session.id });
            for (let ci = 0; ci < calls.length; ci++) {
              const c = calls[ci];
              const r = await runTool(c.tool, c.args || {});
              am.tools.push({ name: c.tool, args: c.args || {}, ok: r.ok, ms: r.ms, result: trunc(r.result, 600) });
              emit('agent:message', { message: am, sessionId: session.id, update: true });
              session.messages.push({ role: 'user', content: 'OBSERVATION [' + c.tool + '] ' + (r.ok ? '' : 'ERROR: ') + trunc(r.result, 3000), hidden: true, t: now() });
            }
            transcript = session.messages.slice(-16).map(function (m) { return { role: m.role, content: m.content }; });
            session.updatedAt = now(); persist();
            continue;
          }
          const answer = (visible || raw || '').trim() || '(no content)';
          const am = { role: 'assistant', content: answer, t: now(), tools: [] };
          session.messages.push(am); session.updatedAt = now(); persist();
          emit('agent:message', { message: am, sessionId: session.id });
          finalText = answer; answered = true;
          trace('answer', answer.replace(/\s+/g, ' ').slice(0, 140));
        }
        if (!answered) {
          finalText = 'TOOL LOOP LIMIT — the agent stopped after ' + MAX_ROUNDS + ' rounds without a final answer.';
          const am = { role: 'assistant', content: finalText, t: now() };
          session.messages.push(am); persist(); emit('agent:message', { message: am, sessionId: session.id });
          trace('warn', 'tool loop limit reached');
        }
      }
    } catch (e) {
      const isAbort = (abortCtrl && abortCtrl.signal.aborted) || (e && e.name === 'AbortError');
      if (isAbort) {
        const am = { role: 'assistant', content: '(interrupted)', t: now(), interrupted: true };
        session.messages.push(am); persist(); emit('agent:message', { message: am, sessionId: session.id });
        trace('warn', 'generation interrupted');
      } else {
        const am = { role: 'assistant', content: 'AGENT CORE ERROR: ' + (e && e.message ? e.message : e), t: now(), error: true };
        session.messages.push(am); persist(); emit('agent:message', { message: am, sessionId: session.id });
        trace('error', String((e && e.message) || e).slice(0, 160));
      }
    } finally {
      state = 'idle'; abortCtrl = null; emitState(); persist();
    }
    return { text: finalText };
  }

  function abort() {
    if (abortCtrl) { try { abortCtrl.abort(); } catch (e) {} return true; }
    return false;
  }
  function init(d) {
    deps = d || null;
    sessions = []; curId = null; state = 'idle'; abortCtrl = null; traceArr.length = 0;
    const saved = storeGet('chats', null);
    if (saved && Array.isArray(saved.sessions) && saved.sessions.length) {
      sessions = saved.sessions.map(function (s) { return { id: s.id, title: s.title || 'BRIDGE', createdAt: s.createdAt || now(), updatedAt: s.updatedAt || now(), messages: Array.isArray(s.messages) ? s.messages : [] }; });
      curId = saved.curId && sessions.some(function (s) { return s.id === saved.curId; }) ? saved.curId : sessions[sessions.length - 1].id;
    } else {
      newSession('BRIDGE', { silent: true });
    }
  }

  return {
    init: init, send: send, abort: abort, quickAsk: quickAsk,
    state: function () { return state; },
    sessions: listSessions, currentSession: currentSession, newSession: newSession,
    selectSession: selectSession, clearSession: clearSession, deleteSession: deleteSession,
    trace: function () { return traceArr.slice(); },
    buildSystemPrompt: buildSystemPrompt, extractToolCalls: extractToolCalls, fenceFilter: fenceFilter,
    offlinePlan: offlinePlan, cleanVisible: cleanVisible
  };
});
