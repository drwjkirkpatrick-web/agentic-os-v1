/* AOSFmt — pure formatting helpers (UMD). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AOSFmt = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad2 = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (prefix) => (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' ' + u[i];
  }
  function fmtNum(n, d) {
    n = Number(n);
    if (!isFinite(n)) return '—';
    return n.toLocaleString('en-US', { minimumFractionDigits: d == null ? 0 : d, maximumFractionDigits: d == null ? 0 : d });
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    if (d > 0) return d + 'd ' + pad2(h) + 'h ' + pad2(m) + 'm';
    if (h > 0) return h + 'h ' + pad2(m) + 'm';
    if (m > 0) return m + 'm ' + pad2(sec % 60) + 's';
    return (sec % 60) + 's';
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return pad2(m) + ':' + pad2(s);
  }
  function fmtMs(ms) {
    ms = Number(ms) || 0;
    if (ms < 1000) return Math.round(ms) + ' ms';
    return (ms / 1000).toFixed(ms < 10000 ? 2 : 1) + ' s';
  }
  const timeStr = (d) => { d = d || new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); };
  const hmStr = (d) => { d = d || new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const dateStr = (d) => { d = d || new Date(); return d.toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(); };
  const dateISO = (d) => { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };

  /* Fictional stardate: real 1987-01-01 (TNG's first season) = 41000.0,
     1000 stardates per Earth year (2.73785 per day), so 2026 ≈ 81000. */
  function stardate(date) {
    const d = date || new Date();
    const epoch = Date.UTC(1987, 0, 1);
    const days = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) - epoch) / 86400000;
    return 41000 + days * (1000 / 365.25);
  }
  function relTime(ts) {
    const s = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
    if (s < 5) return 'now';
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }
  /* Rough token estimate: ~4 chars per token; CJK-heavy text ~2 chars. */
  function approxTokens(str) {
    const s = String(str == null ? '' : str);
    return Math.max(0, Math.ceil(s.length / 4));
  }
  function truncate(s, n) {
    s = String(s == null ? '' : s);
    return s.length <= n ? s : s.slice(0, Math.max(0, n - 1)) + '…';
  }
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
  function debounce(fn, ms) {
    let t = null;
    return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); };
  }

  return {
    pad2, clamp, esc, uid, fmtBytes, fmtNum, fmtDuration, fmtClock, fmtMs,
    timeStr, hmStr, dateStr, dateISO, stardate, relTime, approxTokens, truncate, slug, debounce
  };
});
