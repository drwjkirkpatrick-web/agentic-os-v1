/* AOSUI — DOM helpers, toasts, LCARS overlay dialogs, and the OS event log. */
(function (global) {
  'use strict';

  function append(node, kids) {
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) append(node, c);
      else if (c instanceof Node) node.appendChild(c);
      else node.appendChild(document.createTextNode(String(c)));
    }
  }

  /* el('div', {class:'x', text:'…', on:{click:fn}, props:{value:'…'}, dataset:{k:1}}, child, …) */
  function el(tag, attrs) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;           /* internal markup only — callers pass trusted templates */
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k === 'style') { if (typeof v === 'string') node.style.cssText = v; else Object.assign(node.style, v); }
        else if (k === 'on') { for (const ev in v) node.addEventListener(ev, v[ev]); }
        else if (k === 'attrs') { for (const a in v) node.setAttribute(a, v[a]); }
        else if (k === 'props') { for (const p in v) node[p] = v[p]; }
        else if (k === 'value') { if ('value' in node) node.value = v; else node.setAttribute('value', v); }
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    append(node, Array.prototype.slice.call(arguments, 2));
    return node;
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); return node; }

  /* ── toasts ─────────────────────────────────────────────────────────────── */
  function toast(text, kind) {
    const layer = document.getElementById('toast-layer');
    if (!layer) return;
    const t = el('div', { class: 'toast ' + (kind || 'info'), role: 'status' }, String(text));
    layer.appendChild(t);
    while (layer.children.length > 4) layer.removeChild(layer.firstChild);
    setTimeout(function () { if (t.parentNode === layer) layer.removeChild(t); }, 4200);
  }

  /* ── OS event log ───────────────────────────────────────────────────────── */
  const events = [];
  function log(text, kind) {
    const entry = { t: Date.now(), kind: kind || 'info', text: String(text) };
    events.push(entry);
    if (events.length > 150) events.shift();
    try { if (global.AOSStore) global.AOSStore.set('events', events.slice(-60)); } catch (e) {}
    if (global.AOSStore) global.AOSStore.emit('log:add', entry);
    return entry;
  }
  function getEvents() { return events.slice(); }

  /* ── dialog layer ───────────────────────────────────────────────────────── */
  let dlgOpen = null;      /* { resolve, cancelValue, onKey } for one-at-a-time dialogs */

  function dialog(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      const layer = document.getElementById('dialog-layer');
      if (!layer) { resolve(opts.cancelValue === undefined ? null : opts.cancelValue); return; }
      if (dlgOpen) { try { dlgOpen.finish(opts.cancelValue === undefined ? null : opts.cancelValue); } catch (e) {} }
      const prevFocus = document.activeElement;
      const cancelValue = opts.cancelValue === undefined ? null : opts.cancelValue;

      const body = el('div', { class: 'dlg-b panel-b' });
      let inputEl = null;
      if (opts.body) {
        if (typeof opts.body === 'string') body.appendChild(el('div', { class: 'dlg-text', html: opts.body }));
        else body.appendChild(opts.body);
      }
      if (opts.input) {
        inputEl = el('input', { class: 'inp dlg-inp', type: opts.input.type || 'text', value: opts.input.value || '', placeholder: opts.input.placeholder || '', spellcheck: 'false', autocomplete: 'off' });
        body.appendChild(el('label', { class: 'dlg-label' }, opts.input.label || ''));
        body.appendChild(inputEl);
      }

      const actions = el('div', { class: 'dlg-actions' });
      let primaryBtn = null;
      const actList = (opts.actions && opts.actions.length ? opts.actions : [{ label: 'CLOSE', value: cancelValue, kind: 'ghost' }]);
      actList.forEach(function (a) {
        const b = el('button', {
          type: 'button', class: 'btn ' + (a.kind || 'nav') + (a.primary ? ' primary' : ''), text: a.label,
          on: { click: function () { finish(a.value !== undefined ? a.value : (a.label || null)); } }
        });
        if (a.primary || a.kind === 'primary') primaryBtn = primaryBtn || b;
        actions.appendChild(b);
      });
      if (opts.extra) actions.appendChild(opts.extra);

      const box = el('div', { class: 'dlg' + (opts.wide ? ' wide' : ''), attrs: { role: 'dialog', 'aria-modal': 'true' } },
        el('div', { class: 'dlg-h panel-h' }, el('span', { text: opts.title || 'LCARS' }), el('span', { class: 'dlg-esc', text: 'ESC' })),
        body,
        actions
      );
      const back = el('div', { class: 'dlg-backdrop', on: { mousedown: function (e) { if (e.target === back && opts.dismissable !== false) finish(cancelValue); } } }, box);

      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(cancelValue); return; }
        if (e.key === 'Enter' && inputEl && document.activeElement === inputEl) {
          e.preventDefault(); e.stopPropagation();
          const pv = opts.input.submitValue ? opts.input.submitValue : '@input';
          finish(pv === '@input' ? inputEl.value : pv);
          return;
        }
        if (e.key === 'Tab') {
          const focusables = $$('button, input, textarea, select, [tabindex]', box).filter(function (n) { return !n.disabled && n.offsetParent !== null; });
          if (!focusables.length) return;
          const first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }

      function finish(val) {
        if (dlgOpen && dlgOpen.finish === finish) {
          dlgOpen = null;
          document.removeEventListener('keydown', onKey, true);
          layer.hidden = true;
          clear(layer);
          if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) {} }
          if (opts.input && val === '@input') val = inputEl.value;
          resolve(val);
        }
      }
      dlgOpen = { finish: finish };

      clear(layer);
      layer.appendChild(back);
      layer.hidden = false;
      document.addEventListener('keydown', onKey, true);
      setTimeout(function () {
        if (inputEl) { inputEl.focus(); inputEl.select && inputEl.select(); }
        else if (primaryBtn) primaryBtn.focus();
        else { const f = $('button', actions); if (f) f.focus(); }
      }, 0);
    });
  }

  function confirm(title, text, okLabel) {
    return dialog({
      title: title || 'CONFIRM',
      body: el('div', { class: 'dlg-text', text: text || '' }),
      actions: [
        { label: 'CANCEL', value: false, kind: 'ghost' },
        { label: okLabel || 'CONFIRM', value: true, kind: 'primary', primary: true }
      ],
      cancelValue: false
    }).then(function (v) { return v === true; });
  }

  function prompt(title, label, value, opts) {
    opts = opts || {};
    return dialog({
      title: title || 'INPUT',
      input: { label: label || '', value: value == null ? '' : String(value), placeholder: opts.placeholder || '', type: opts.type || 'text' },
      actions: [
        { label: 'CANCEL', value: '@cancel', kind: 'ghost' },
        { label: opts.okLabel || 'ACCEPT', value: '@input', kind: 'primary', primary: true }
      ],
      cancelValue: '@cancel'
    }).then(function (v) { return v === '@cancel' || v === null ? null : v; });
  }

  /* small helpers used by several tasks */
  function bar(pct, cls) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    return el('div', { class: 'bar ' + (cls || '') }, el('i', { style: 'width:' + p.toFixed(1) + '%' }));
  }
  function ro(label, value, cls) {
    return el('div', { class: 'ro ' + (cls || '') },
      el('span', { class: 'ro-k', text: label }),
      el('span', { class: 'ro-v', text: value })
    );
  }

  global.AOSUI = { el, $, $$, clear, toast, log, events: getEvents, dialog, confirm, prompt, bar, ro };
})(window);
