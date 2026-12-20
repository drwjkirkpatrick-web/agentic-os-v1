/* COMPUTE — CALCULATOR (task 05)
   Keypad expression entry on AOSMath (no eval), live preview, persisted tape. */
(function () {
  'use strict';
  const { el, $, clear, toast } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  const TAPE_MAX = 30;
  const TAPE_KEY = 'calc.tape';

  let R = {};
  let mounted = false;
  let expr = '';          /* expression being composed */
  let lastText = '';      /* formatted value after = */
  let solved = false;     /* true immediately after = */
  let error = null;       /* evaluate error after = */
  let tape = [];

  /* keypad: 5 columns × 6 rows (scientific strip + 25 keys) */
  const KEYS = [
    { t: 'sin(', cls: 'frame2 calc-fn', kind: 'fn', aria: 'SINE' },
    { t: 'cos(', cls: 'frame2 calc-fn', kind: 'fn', aria: 'COSINE' },
    { t: 'tan(', cls: 'frame2 calc-fn', kind: 'fn', aria: 'TANGENT' },
    { t: 'ln(', cls: 'frame2 calc-fn', kind: 'fn', aria: 'NATURAL LOG' },
    { t: '√(', cls: 'frame2 calc-fn', kind: 'fn', aria: 'SQUARE ROOT' },

    { t: '(', cls: 'nav', kind: 'fn', aria: 'OPEN PARENTHESIS' },
    { t: ')', cls: 'nav', kind: 'fn', aria: 'CLOSE PARENTHESIS' },
    { t: '^', cls: 'nav', kind: 'op', aria: 'POWER' },
    { t: '√', cls: 'nav', kind: 'fn', aria: 'SQUARE ROOT SYMBOL' },
    { t: 'C', cls: 'alert', act: 'clear', aria: 'CLEAR' },

    { t: '7', cls: 'data3', kind: 'digit' },
    { t: '8', cls: 'data3', kind: 'digit' },
    { t: '9', cls: 'data3', kind: 'digit' },
    { t: '÷', cls: 'nav', kind: 'op', aria: 'DIVIDE' },
    { t: '⌫', cls: 'ghost calc-del', act: 'back', aria: 'BACKSPACE' },

    { t: '4', cls: 'data3', kind: 'digit' },
    { t: '5', cls: 'data3', kind: 'digit' },
    { t: '6', cls: 'data3', kind: 'digit' },
    { t: '×', cls: 'nav', kind: 'op', aria: 'MULTIPLY' },
    { t: 'π', cls: 'data', kind: 'const', aria: 'PI' },

    { t: '1', cls: 'data3', kind: 'digit' },
    { t: '2', cls: 'data3', kind: 'digit' },
    { t: '3', cls: 'data3', kind: 'digit' },
    { t: '−', cls: 'nav', kind: 'op', aria: 'SUBTRACT' },
    { t: 'e', cls: 'data', kind: 'const', aria: 'EULER NUMBER' },

    { t: '0', cls: 'data3', kind: 'digit' },
    { t: '.', cls: 'data3', kind: 'digit', aria: 'DECIMAL POINT' },
    { t: '%', cls: 'nav', kind: 'op', aria: 'MODULO' },
    { t: '+', cls: 'nav', kind: 'op', aria: 'ADD' },
    { t: '=', cls: 'primary calc-eq', act: 'eval', aria: 'EVALUATE' }
  ];

  /* ── panel helpers ─────────────────────────────────────────────────────── */
  function panel(title, cls, right, extra) {
    return el('section', { class: 'panel ' + cls + (extra ? ' ' + extra : '') },
      el('header', { class: 'panel-h' },
        el('span', { text: title }),
        right ? el('span', { class: 'ph-r', text: right }) : null
      )
    );
  }
  function panelBody(p, extra) {
    const b = el('div', { class: 'panel-b' + (extra ? ' ' + extra : '') });
    p.appendChild(b);
    return b;
  }

  /* ── tape persistence ──────────────────────────────────────────────────── */
  function loadTape() {
    const raw = Store.get(TAPE_KEY, []);
    tape = [];
    if (!Array.isArray(raw)) return;
    raw.forEach(function (x) {
      if (!x || typeof x.expr !== 'string') return;
      const v = typeof x.value === 'number' ? x.value : Number(x.value);
      if (!isFinite(v)) return;
      tape.push({ expr: x.expr, value: v, t: Number(x.t) || Date.now() });
    });
    tape = tape.slice(0, TAPE_MAX);
  }
  function saveTape() { Store.set(TAPE_KEY, tape.slice(0, TAPE_MAX)); }

  /* ── display & entry ───────────────────────────────────────────────────── */
  function update() {
    if (!R.expr || !R.res) return;
    R.expr.textContent = expr || '\u00A0';
    R.res.classList.remove('err', 'preview');
    if (error) {
      R.res.textContent = error;
      R.res.classList.add('err');
      return;
    }
    if (solved) {
      R.res.textContent = lastText;
      return;
    }
    if (!expr.trim()) {
      R.res.textContent = '0';
      R.res.classList.add('preview');
      return;
    }
    const r = AOSMath.evaluate(expr);
    if (r.ok) {
      R.res.textContent = AOSMath.formatValue(r.value);
    } else {
      R.res.textContent = '—';
    }
    R.res.classList.add('preview');
  }

  function input(token, kind) {
    if (error) { expr = ''; error = null; lastText = ''; solved = false; }
    if (solved) {
      expr = kind === 'op' ? lastText + token : token;
      solved = false;
      lastText = '';
    } else {
      expr += token;
    }
    update();
  }

  function clearAll() { expr = ''; error = null; solved = false; lastText = ''; update(); }

  function backspace() {
    if (solved) { clearAll(); return; }
    error = null;
    if (!expr) { update(); return; }
    const m = expr.match(/(?:asin|acos|atan|sqrt|cbrt|log10|log2|log|sin|cos|tan|ln|abs|exp|round|floor|ceil|sign|√)\($/);
    expr = m ? expr.slice(0, expr.length - m[0].length) : expr.slice(0, -1);
    update();
  }

  function evaluate() {
    if (solved) return;
    const src = expr.trim();
    if (!src) return;
    const r = AOSMath.evaluate(src);
    if (!r.ok) {
      error = r.error || 'invalid expression';
      update();
      return;
    }
    error = null;
    lastText = AOSMath.formatValue(r.value);
    solved = true;
    tape.unshift({ expr: src, value: r.value, t: Date.now() });
    if (tape.length > TAPE_MAX) tape.length = TAPE_MAX;
    saveTape();
    renderTape();
    update();
    if (R.res) {
      R.res.classList.remove('lcars-flash');
      void R.res.offsetWidth;
      R.res.classList.add('lcars-flash');
    }
  }

  function press(k) {
    if (k.act === 'clear') clearAll();
    else if (k.act === 'back') backspace();
    else if (k.act === 'eval') evaluate();
    else input(k.t, k.kind);
  }

  function reload(text) {
    expr = String(text == null ? '' : text);
    error = null; solved = false; lastText = '';
    update();
  }

  function clearTape() {
    if (!tape.length) return;
    tape = [];
    saveTape();
    renderTape();
    toast('TAPE CLEARED');
  }

  /* ── panels ────────────────────────────────────────────────────────────── */
  function buildCompute() {
    const p = panel('COMPUTE', 'data2', 'SAFE PARSER', 'calc-compute');
    const b = panelBody(p, 'calc-compute-b');

    const disp = el('div', { class: 'calc-display' },
      el('div', { class: 'calc-expr', attrs: { 'aria-live': 'polite' } }),
      el('div', { class: 'calc-res', text: '0', attrs: { 'aria-live': 'polite' } })
    );
    R.expr = $('.calc-expr', disp);
    R.res = $('.calc-res', disp);
    b.appendChild(disp);

    const keys = el('div', { class: 'calc-keys', attrs: { role: 'group', 'aria-label': 'Calculator keypad' } });
    KEYS.forEach(function (k) {
      const a = {};
      if (k.aria) { a['aria-label'] = k.aria; a.title = k.aria; }
      keys.appendChild(el('button', {
        class: 'btn calc-key ' + k.cls, type: 'button', text: k.t, attrs: a,
        on: { click: function () { press(k); } }
      }));
    });
    b.appendChild(keys);
    return p;
  }

  function renderTape() {
    if (R.tapeCount) R.tapeCount.textContent = tape.length + ' / ' + TAPE_MAX;
    if (!R.tape) return;
    clear(R.tape);
    if (!tape.length) {
      R.tape.appendChild(el('div', { class: 'calc-empty', text: 'NO CALCULATIONS YET — PRESS = TO RECORD' }));
      return;
    }
    tape.forEach(function (item) {
      R.tape.appendChild(el('button', {
        class: 'calc-tape-row', type: 'button', title: 'RELOAD ' + item.expr,
        on: { click: function () { reload(item.expr); } }
      },
        el('span', { class: 'calc-tape-expr', text: item.expr }),
        el('span', { class: 'calc-tape-val', text: '= ' + AOSMath.formatValue(item.value) }),
        el('span', { class: 'calc-tape-t', text: F.hmStr(new Date(item.t)) })
      ));
    });
  }

  function buildTape() {
    const p = panel('TAPE', 'nav', 'NEWEST FIRST', 'calc-tape-panel');
    const b = panelBody(p, 'calc-tape-body');
    R.tapeCount = el('span', { class: 'k', text: '0 / ' + TAPE_MAX });
    b.appendChild(el('div', { class: 'calc-tape-tools' },
      R.tapeCount,
      el('button', { class: 'btn xs ghost', type: 'button', text: 'CLEAR TAPE', on: { click: clearTape } })
    ));
    R.tape = el('div', { class: 'calc-tape-list' });
    b.appendChild(R.tape);
    return p;
  }

  function refSec(title, lines) {
    const sec = el('div', { class: 'calc-ref-sec' },
      el('div', { class: 'calc-ref-k', text: title })
    );
    lines.forEach(function (line) {
      sec.appendChild(el('div', { class: 'calc-ref-line', text: line }));
    });
    return sec;
  }

  function buildReference() {
    const p = panel('REFERENCE', 'primary', 'SYNTAX', 'calc-ref-panel');
    const b = panelBody(p, 'calc-ref-body');
    b.appendChild(refSec('FUNCTIONS', [
      'sin(x) · cos(x) · tan(x) · asin(x) · acos(x) · atan(x)',
      'sqrt(x) / √(x) · cbrt(x) · abs(x) · exp(x) · ln(x) · log(x) · log2(x)',
      'round(x) · floor(x) · ceil(x) · sign(x)'
    ]));
    b.appendChild(refSec('CONSTANTS', [
      'π (pi) · e · tau · phi · implicit multiplication: 2pi, 3(4+1)'
    ]));
    b.appendChild(refSec('OPERATORS & PRECEDENCE', [
      '+ − × ÷ ^ % ! ( ) — % modulo · ^ power (right-assoc) · ! factorial',
      'HIGH → LOW: !  ^  unary −  × ÷ %  + −'
    ]));
    b.appendChild(refSec('KEYBOARD', [
      '0–9 · + - * / ( ) . ^ % · ENTER or = evaluate',
      'BACKSPACE deletes · ESC clears'
    ]));
    b.appendChild(refSec('EXAMPLES', [
      '√(144) = 12 · 5! = 120 · 2^10 = 1024 · 7%3 = 1'
    ]));
    return p;
  }

  /* ── keyboard ──────────────────────────────────────────────────────────── */
  function onKeyDown(e) {
    const cur = AOSTasks.current();
    if (!cur || cur.id !== 'calc') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const boot = document.getElementById('boot');
    if (boot && !boot.classList.contains('done')) return;
    const dl = document.getElementById('dialog-layer');
    if (dl && !dl.hidden) return;
    const ae = document.activeElement;
    const tag = ae && ae.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (ae && ae.isContentEditable)) return;

    const k = e.key || '';
    let handled = true;
    if (k === 'Enter' || k === '=') evaluate();
    else if (k === 'Backspace') backspace();
    else if (k === 'Escape') clearAll();
    else if (k.length === 1 && k >= '0' && k <= '9') input(k, 'digit');
    else if (k === '.') input('.', 'digit');
    else if (k === '+') input('+', 'op');
    else if (k === '-') input('−', 'op');
    else if (k === '*') input('×', 'op');
    else if (k === '/') input('÷', 'op');
    else if (k === '^') input('^', 'op');
    else if (k === '%') input('%', 'op');
    else if (k === '(') input('(', 'fn');
    else if (k === ')') input(')', 'fn');
    else handled = false;

    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  /* ── lifecycle ─────────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};
    loadTape();

    root.appendChild(buildCompute());
    root.appendChild(el('div', { class: 'calc-right' }, buildTape(), buildReference()));

    document.addEventListener('keydown', onKeyDown, true);
    renderTape();
    update();
  }

  AOSTasks.register({
    id: 'calc', no: 5, name: 'COMPUTE', glyph: '∑', color: 'data-2',
    tagline: 'CALCULATOR', title: 'COMPUTE // CALCULATOR',
    mount: mount,
    onShow: function () {
      if (!mounted) return;
      update();
      renderTape();
    }
  });
})();
