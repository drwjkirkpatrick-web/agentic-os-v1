/* AOSLLM — chat client for agent links (OpenAI-compatible SSE, Ollama NDJSON,
   and a built-in offline ship's computer fallback), with streaming + stats. */
(function (global) {
  'use strict';
  const Fmt = global.AOSFmt;
  const Store = global.AOSStore;

  const stats = { requests: 0, errors: 0, tokensIn: 0, tokensOut: 0, lastMs: 0, lastTps: 0, history: [] };

  function estimateTokens(text) { return Fmt.approxTokens(text); }
  function record(entry) {
    stats.requests++;
    if (!entry.ok) stats.errors++;
    stats.tokensIn += entry.in || 0;
    stats.tokensOut += entry.out || 0;
    stats.lastMs = entry.ms || 0;
    stats.lastTps = entry.tps || 0;
    stats.history.push(entry);
    if (stats.history.length > 40) stats.history.shift();
    if (Store) Store.emit('llm:stats', getStats());
  }
  function getStats() {
    return {
      requests: stats.requests, errors: stats.errors, tokensIn: stats.tokensIn, tokensOut: stats.tokensOut,
      lastMs: stats.lastMs, lastTps: stats.lastTps, history: stats.history.slice()
    };
  }
  function resetStats() { stats.requests = stats.errors = stats.tokensIn = stats.tokensOut = 0; stats.lastMs = stats.lastTps = 0; stats.history = []; if (Store) Store.emit('llm:stats', getStats()); }

  const sleep = (ms) => new Promise(function (r) { setTimeout(r, ms); });

  /* ── offline ship's computer ────────────────────────────────────────────── */
  function offlineReply(messages) {
    const last = messages && messages.length ? String(messages[messages.length - 1].content || '') : '';
    const all = messages ? messages.map(function (m) { return m.content || ''; }).join('\n') : '';
    if (/briefing/i.test(last) || /briefing/i.test(all)) {
      const cpu = (all.match(/CPU\s+([\d.]+%)/) || [])[1] || 'NOMINAL';
      const mem = (all.match(/MEM\s+([\d.]+%)/) || [])[1] || 'NOMINAL';
      const temp = (all.match(/TEMP\s+([\d.]+)/) || [])[1];
      return 'SHIP SYSTEMS NOMINAL — CPU ' + cpu + ' · MEMORY ' + mem + (temp ? ' · CORE ' + temp + ' C' : '') + '\n' +
        'AGENT LINKS STANDING BY — NO EXTERNAL MODEL REACHABLE, BRIEFING DRAFTED LOCALLY\n' +
        'WATCH: STEADY — LOGS FILED, QUEUE CLEAR';
    }
    const about = last ? last.slice(0, 120).replace(/\s+/g, ' ') : '…';
    return "LOCAL SHIP'S COMPUTER — no external agent link is reachable.\n\n" +
      'I can still act on board systems: ask for STATUS · TIME · LIST FILES · OPEN LOG · RUN WF-BRIEFING · THEME NEXT · CALC <expr>.\n\n' +
      'Regarding "' + about + '": connect a link in CONF → AGENT LINKS for open-ended answers (Hermes gateway :8642 · Ollama :11434 · llama.cpp :8080).';
  }

  function offlineChat(messages, opts, link) {
    const text = offlineReply(messages);
    const ctrl = { aborted: false };
    const chunks = text.match(/\S+\s*/g) || [text];
    let i = 0;
    const delay = opts && opts.fastOffline ? 0 : 14;
    return (async function () {
      for (const c of chunks) {
        if (opts && opts.signal && opts.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        if (opts && opts.onDelta) opts.onDelta(c);
        i++;
        if (delay && i % 4 === 0) await sleep(delay);
      }
      const inTok = estimateTokens((messages || []).map(function (m) { return m.content || ''; }).join(' '));
      const outTok = estimateTokens(text);
      record({ t: Date.now(), ok: true, ms: 0, tps: 0, in: inTok, out: outTok, model: (link && link.model) || 'lcars-local', link: (link && link.name) || 'offline', offline: true });
      return { text: text, ms: 0, tps: 0, usage: { in: inTok, out: outTok }, model: (link && link.model) || 'lcars-local', linkId: (link && link.id) || 'offline', offline: true };
    })();
  }

  /* ── OpenAI-compatible (Hermes gateway, llama.cpp, vLLM, LM Studio…) ────── */
  async function chatOpenAI(link, messages, opts) {
    const url = String(link.url || '').replace(/\/+$/, '') + '/chat/completions';
    const body = { model: link.model || 'default', messages: messages, stream: true, temperature: opts.temperature == null ? 0.4 : opts.temperature };
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    const headers = { 'Content-Type': 'application/json' };
    if (link.key) headers.Authorization = 'Bearer ' + link.key;
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, opts.timeoutMs || 120000);
    if (opts.signal) {
      if (opts.signal.aborted) ctrl.abort();
      else opts.signal.addEventListener('abort', function () { ctrl.abort(); }, { once: true });
    }
    try {
      const res = await fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body), signal: ctrl.signal });
      if (!res.ok) {
        let t = '';
        try { t = (await res.text()).slice(0, 160); } catch (e) {}
        throw new Error('HTTP ' + res.status + (t ? ' — ' + t.replace(/\s+/g, ' ') : ''));
      }
      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      let text = '';
      if (res.body && res.body.getReader && ctype.indexOf('application/json') === -1) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buf += dec.decode(chunk.value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            if (line.indexOf('data:') === 0) {
              const payload = line.slice(5).trim();
              if (payload === '[DONE]') continue;
              try {
                const j = JSON.parse(payload);
                const ch = j.choices && j.choices[0];
                const d = ch && (ch.delta || ch.message);
                const piece = d && d.content;
                if (piece) { text += piece; if (opts.onDelta) opts.onDelta(piece); }
              } catch (e) { /* keep-alive / partial line */ }
            } else if (line[0] === '{') {
              /* some servers stream raw JSON objects without the SSE prefix */
              try {
                const j = JSON.parse(line);
                const piece = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
                if (piece) { text += piece; if (opts.onDelta) opts.onDelta(piece); }
              } catch (e) {}
            }
          }
        }
      } else {
        const j = await res.json();
        text = (j.choices && j.choices[0] && ((j.choices[0].message && j.choices[0].message.content) || j.choices[0].text)) || '';
        if (text && opts.onDelta) opts.onDelta(text);
      }
      if (!text) throw new Error('empty response from model');
      return { text: text, usage: null };
    } catch (e) {
      if (timedOut) throw new Error('LINK TIMEOUT after ' + Math.round((opts.timeoutMs || 120000) / 1000) + ' s');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ── Ollama native (/api/chat, NDJSON stream) ───────────────────────────── */
  async function chatOllama(link, messages, opts) {
    const url = String(link.url || '').replace(/\/+$/, '') + '/api/chat';
    const body = { model: link.model || 'llama3.2', messages: messages, stream: true, options: { temperature: opts.temperature == null ? 0.4 : opts.temperature } };
    if (opts.maxTokens) body.options.num_predict = opts.maxTokens;
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, opts.timeoutMs || 120000);
    if (opts.signal) {
      if (opts.signal.aborted) ctrl.abort();
      else opts.signal.addEventListener('abort', function () { ctrl.abort(); }, { once: true });
    }
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
      if (!res.ok) {
        let t = '';
        try { t = (await res.text()).slice(0, 160); } catch (e) {}
        throw new Error('HTTP ' + res.status + (t ? ' — ' + t.replace(/\s+/g, ' ') : ''));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '', text = '', usage = null;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buf += dec.decode(chunk.value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            const j = JSON.parse(line);
            if (j.message && j.message.content) { text += j.message.content; if (opts.onDelta) opts.onDelta(j.message.content); }
            if (j.done && j.prompt_eval_count != null) usage = { in: j.prompt_eval_count, out: j.eval_count || 0 };
          } catch (e) {}
        }
      }
      if (!text) throw new Error('empty response from model');
      return { text: text, usage: usage };
    } catch (e) {
      if (timedOut) throw new Error('LINK TIMEOUT after ' + Math.round((opts.timeoutMs || 120000) / 1000) + ' s');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ── public chat ────────────────────────────────────────────────────────── */
  async function chat(messages, opts) {
    opts = opts || {};
    const link = opts.link || (global.AOSLinks ? global.AOSLinks.active() : null) || { id: 'offline', name: 'Offline', kind: 'offline', model: 'lcars-local', ctx: 8192 };
    const inTok = estimateTokens((messages || []).map(function (m) { return m.content || ''; }).join(' '));

    if (link.kind === 'offline' || !link.url) {
      return offlineChat(messages, opts, link);
    }
    const t0 = Date.now();
    try {
      const r = link.kind === 'ollama' ? await chatOllama(link, messages, opts) : await chatOpenAI(link, messages, opts);
      const ms = Math.max(1, Date.now() - t0);
      const outTok = r.usage && r.usage.out ? r.usage.out : estimateTokens(r.text);
      const inT = r.usage && r.usage.in ? r.usage.in : inTok;
      const tps = +(outTok / (ms / 1000)).toFixed(1);
      record({ t: Date.now(), ok: true, ms: ms, tps: tps, in: inT, out: outTok, model: link.model, link: link.name, offline: false });
      return { text: r.text, ms: ms, tps: tps, usage: { in: inT, out: outTok }, model: link.model, linkId: link.id, offline: false };
    } catch (err) {
      const isAbort = err && (err.name === 'AbortError' || /aborted/i.test(err.message || ''));
      if (isAbort && opts.signal && opts.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      if (isAbort) throw err;
      record({ t: Date.now(), ok: false, ms: Date.now() - t0, tps: 0, in: inTok, out: 0, model: link.model, link: link.name, error: err.message || String(err) });
      if (opts.allowOffline === false) throw err;
      const r = await offlineChat(messages, opts, { id: 'offline', name: 'Offline fallback', kind: 'offline', model: 'lcars-local' });
      r.fallback = true;
      r.error = err.message || String(err);
      return r;
    }
  }

  function ask(prompt, opts) {
    const messages = [];
    if (opts && opts.system) messages.push({ role: 'system', content: opts.system });
    messages.push({ role: 'user', content: String(prompt) });
    return chat(messages, opts);
  }

  global.AOSLLM = { chat: chat, ask: ask, stats: getStats, resetStats: resetStats, estimateTokens: estimateTokens, offlineReply: offlineReply };
})(window);
