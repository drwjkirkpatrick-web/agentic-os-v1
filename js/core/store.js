/* AOSStore — localStorage JSON store + tiny event bus (shared across modules). */
(function (global) {
  'use strict';
  const PREFIX = 'aos.';
  const listeners = {};

  function key(k) { return PREFIX + k + '.v1'; }

  function get(k, fallback) {
    try {
      const raw = global.localStorage.getItem(key(k));
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function set(k, val) {
    try { global.localStorage.setItem(key(k), JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function remove(k) {
    try { global.localStorage.removeItem(key(k)); } catch (e) {}
  }
  function on(evt, fn) {
    (listeners[evt] = listeners[evt] || []).push(fn);
    return function off() {
      const a = listeners[evt] || [];
      const i = a.indexOf(fn);
      if (i !== -1) a.splice(i, 1);
    };
  }
  function emit(evt, data) {
    const a = (listeners[evt] || []).slice();
    for (let i = 0; i < a.length; i++) {
      try { a[i](data); } catch (e) { if (global.console) console.error('[AOSStore] listener for ' + evt + ' failed:', e); }
    }
  }

  global.AOSStore = { get, set, remove, on, emit, key };
})(typeof window !== 'undefined' ? window : globalThis);
