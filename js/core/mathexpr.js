/* AOSMath — safe arithmetic expression evaluator (UMD).
   Supports + - * / % ^, parentheses, implicit multiplication (2pi, 3(4+1)),
   unary minus, postfix factorial, constants (pi e tau phi) and the usual
   scientific functions. No eval(), no access to globals. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AOSMath = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CONST = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 };
  const FN = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    ln: Math.log, log: Math.log10, log2: Math.log2, log10: Math.log10,
    round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign
  };

  function factorial(n) {
    if (n < 0 || Math.floor(n) !== n) throw new Error('factorial needs a whole number ≥ 0');
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }

  function normalize(src) {
    return String(src == null ? '' : src)
      .replace(/[×·✕]/g, '*').replace(/[÷]/g, '/').replace(/[−–—]/g, '-')
      .replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/²/g, '^2').replace(/³/g, '^3')
      .replace(/,/g, '');
  }

  function tokenize(src) {
    const s = normalize(src), out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        if ((s[j] === 'e' || s[j] === 'E') && /[0-9+-]/.test(s[j + 1] || '')) {
          j++;
          if (s[j] === '+' || s[j] === '-') j++;
          while (j < s.length && /[0-9]/.test(s[j])) j++;
        }
        const num = Number(s.slice(i, j));
        if (!isFinite(num)) throw new Error('bad number "' + s.slice(i, j) + '"');
        out.push({ t: 'num', v: num }); i = j; continue;
      }
      if (/[a-zA-Z]/.test(c)) {
        let j = i;
        while (j < s.length && /[a-zA-Z0-9]/.test(s[j])) j++;
        out.push({ t: 'name', v: s.slice(i, j).toLowerCase() }); i = j; continue;
      }
      if ('+-*/%^()!'.indexOf(c) !== -1) { out.push({ t: 'op', v: c === '(' || c === ')' ? c : c === '!' ? '!' : c }); i++; continue; }
      throw new Error('unexpected character "' + c + '"');
    }
    out.push({ t: 'end' });
    return out;
  }

  function parse(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const next = () => toks[p++];
    const isOp = (v) => peek().t === 'op' && peek().v === v;
    const startsPrimary = (tk) => tk.t === 'num' || tk.t === 'name' || (tk.t === 'op' && tk.v === '(');

    function parseExpr() {
      let v = parseTerm();
      while (isOp('+') || isOp('-')) { const op = next().v; const r = parseTerm(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    function parseTerm() {
      let v = parseUnary();
      for (;;) {
        if (isOp('*') || isOp('/') || isOp('%')) {
          const op = next().v, r = parseUnary();
          if (op === '*') v *= r;
          else if (op === '/') { if (r === 0) throw new Error('division by zero'); v /= r; }
          else { if (r === 0) throw new Error('modulo by zero'); v %= r; }
        } else if (startsPrimary(peek())) {
          v *= parseUnary();            /* implicit multiplication: 2pi, 3(4+1) */
        } else break;
      }
      return v;
    }
    function parseUnary() {
      if (isOp('-')) { next(); return -parseUnary(); }
      if (isOp('+')) { next(); return parseUnary(); }
      return parsePower();
    }
    function parsePower() {
      const base = parsePostfix();
      if (isOp('^')) { next(); const exp = parseUnary(); return Math.pow(base, exp); }
      return base;
    }
    function parsePostfix() {
      let v = parsePrimary();
      while (isOp('!')) { next(); v = factorial(v); }
      return v;
    }
    function parsePrimary() {
      const tk = peek();
      if (tk.t === 'num') { next(); return tk.v; }
      if (tk.t === 'name') {
        next();
        if (Object.prototype.hasOwnProperty.call(FN, tk.v)) {
          if (!isOp('(')) throw new Error('function ' + tk.v + ' needs parentheses');
          next();
          const arg = parseExpr();
          if (!isOp(')')) throw new Error('missing )');
          next();
          const val = FN[tk.v](arg);
          if (typeof val !== 'number' || Number.isNaN(val)) throw new Error('math domain error in ' + tk.v);
          return val;
        }
        if (Object.prototype.hasOwnProperty.call(CONST, tk.v)) return CONST[tk.v];
        throw new Error('unknown name "' + tk.v + '"');
      }
      if (tk.t === 'op' && tk.v === '(') {
        next();
        const v = parseExpr();
        if (!isOp(')')) throw new Error('missing )');
        next();
        return v;
      }
      throw new Error(tk.t === 'end' ? 'incomplete expression' : 'unexpected "' + tk.v + '"');
    }

    const val = parseExpr();
    if (peek().t !== 'end') throw new Error('unexpected "' + peek().v + '"');
    if (!isFinite(val)) throw new Error('result is not finite');
    return val;
  }

  function evaluate(expr) {
    try {
      if (String(expr == null ? '' : expr).trim() === '') return { ok: false, error: 'empty expression' };
      const v = parse(expr);
      return { ok: true, value: v };
    } catch (e) {
      return { ok: false, error: e.message || 'bad expression' };
    }
  }

  function formatValue(v) {
    if (!isFinite(v)) return String(v);
    if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e12 || a < 1e-6)) return v.toExponential(6).replace(/\.?0+e/, 'e');
    return String(Number(v.toPrecision(12)));
  }

  return { evaluate, formatValue, normalize };
});
