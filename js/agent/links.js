/* AOSLinks — agent link registry & health checks.
   Links are OpenAI-compatible endpoints (Hermes gateway, llama.cpp server,
   any /v1 host), native Ollama servers, or the built-in offline ship's
   computer. Config persists in localStorage ('links'). */
(function (global) {
  'use strict';
  const Store = global.AOSStore;

  const DEFAULTS = [
    { id: 'hermes', name: 'Hermes Gateway', kind: 'openai', url: 'http://127.0.0.1:8642/v1', model: 'hermes-agent', ctx: 32768, key: '', enabled: true },
    { id: 'ollama', name: 'Ollama', kind: 'ollama', url: 'http://127.0.0.1:11434', model: 'llama3.2', ctx: 8192, key: '', enabled: true },
    { id: 'llamacpp', name: 'llama.cpp', kind: 'openai', url: 'http://127.0.0.1:8080/v1', model: 'local-model', ctx: 8192, key: '', enabled: true },
    { id: 'offline', name: "Ship's Computer (offline)", kind: 'offline', url: '', model: 'lcars-local', ctx: 8192, key: '', enabled: true }
  ];
  let state = null;   /* { activeId, links: [...] } */
  const status = {};  /* id → {state:'unknown'|'checking'|'online'|'offline'|'auth', ms, models, error, at} */

  function load() {
    if (state) return state;
    const saved = Store.get('links', null);
    if (saved && Array.isArray(saved.links)) {
      state = { activeId: saved.activeId || 'hermes', links: saved.links.slice() };
      if (!state.links.some(function (l) { return l.kind === 'offline'; })) state.links = state.links.concat([DEFAULTS[3]]);
    } else {
      state = { activeId: 'hermes', links: DEFAULTS.map(function (l) { return Object.assign({}, l); }) };
    }
    return state;
  }
  function persist() {
    Store.set('links', state);
    Store.emit('links:change', info());
  }
  function list() { return load().links.map(function (l) { return Object.assign({}, l, { status: status[l.id] || { state: 'unknown' } }); }); }
  function activeId() { const s = load(); return s.activeId; }
  function active() {
    const s = load();
    let l = s.links.find(function (x) { return x.id === s.activeId; });
    if (!l) l = s.links.find(function (x) { return x.enabled; }) || s.links[0];
    return l || DEFAULTS[3];
  }
  function setActive(id) {
    const s = load();
    if (s.links.some(function (l) { return l.id === id; })) { s.activeId = id; persist(); return true; }
    return false;
  }
  function upsert(link) {
    const s = load();
    if (!link.id) link.id = 'link-' + Date.now().toString(36);
    const i = s.links.findIndex(function (l) { return l.id === link.id; });
    if (i === -1) s.links.push(link); else s.links[i] = Object.assign({}, s.links[i], link);
    persist();
    return link;
  }
  function remove(id) {
    const s = load();
    const l = s.links.find(function (x) { return x.id === id; });
    if (!l || l.kind === 'offline') return false;
    s.links = s.links.filter(function (x) { return x.id !== id; });
    if (s.activeId === id) s.activeId = (s.links[0] || DEFAULTS[3]).id;
    delete status[id];
    persist();
    return true;
  }
  function saveAll(links, active) {
    state = { activeId: active || load().activeId, links: links.slice() };
    if (!state.links.some(function (l) { return l.kind === 'offline'; })) state.links.push(Object.assign({}, DEFAULTS[3]));
    if (!state.links.some(function (l) { return l.id === state.activeId; })) state.activeId = state.links[0].id;
    persist();
  }
  function info() {
    const a = active();
    return { activeId: a.id, active: Object.assign({}, a), links: list() };
  }
  function setStatus(id, st) {
    status[id] = Object.assign({ at: Date.now() }, st);
    Store.emit('link:status', { id: id, status: status[id] });
  }
  function base(url) { return String(url || '').trim().replace(/\/+$/, ''); }

  function ping(link) {
    if (!link) return Promise.resolve({ ok: false, state: 'unknown', ms: 0, error: 'no link' });
    if (link.kind === 'offline') {
      const st = { state: 'online', ok: true, ms: 0, models: [link.model || 'lcars-local'], error: '' };
      setStatus(link.id, st); return Promise.resolve(st);
    }
    setStatus(link.id, { state: 'checking' });
    const t0 = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, 2600);
    const headers = {};
    if (link.kind === 'openai' && link.key) headers.Authorization = 'Bearer ' + link.key;
    const url = link.kind === 'ollama' ? base(link.url) + '/api/tags' : base(link.url) + '/models';
    return fetch(url, { method: 'GET', headers: headers, signal: ctrl.signal })
      .then(function (res) {
        clearTimeout(timer);
        const ms = Date.now() - t0;
        if (link.kind === 'ollama') {
          if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { http: res.status });
          return res.json().then(function (j) {
            const st = { state: 'online', ok: true, ms: ms, models: (j.models || []).map(function (m) { return m.name || m.model; }), error: '' };
            setStatus(link.id, st); return st;
          });
        }
        if (res.status === 401 || res.status === 403) {
          const st = { state: 'auth', ok: false, ms: ms, models: [], error: 'AUTH ' + res.status + ' — API key required' };
          setStatus(link.id, st); return st;
        }
        if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { http: res.status });
        return res.json().then(function (j) {
          const st = { state: 'online', ok: true, ms: ms, models: (j.data || []).map(function (m) { return m.id; }), error: '' };
          setStatus(link.id, st); return st;
        });
      })
      .catch(function (err) {
        clearTimeout(timer);
        const ms = Date.now() - t0;
        const aborted = err && err.name === 'AbortError';
        const st = { state: 'offline', ok: false, ms: ms, models: [], error: aborted ? 'TIMEOUT' : (err && err.message ? err.message : 'UNREACHABLE') };
        setStatus(link.id, st); return st;
      });
  }
  function pingAll() {
    const s = load();
    return Promise.all(s.links.map(function (l) { return ping(l).then(function (st) { return { id: l.id, status: st }; }); }));
  }
  function statusOf(id) { return status[id] || { state: 'unknown' }; }

  global.AOSLinks = {
    DEFAULTS: DEFAULTS, list: list, activeId: activeId, active: active, setActive: setActive,
    upsert: upsert, remove: remove, saveAll: saveAll, info: info,
    ping: ping, pingAll: pingAll, status: statusOf, base: base
  };
})(window);
