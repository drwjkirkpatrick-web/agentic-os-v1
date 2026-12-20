/* CONSOLE // SHELL — task 04
   A terminal over AOSBridge.exec: client-side built-ins (help, clear, theme,
   open, tasks, calc, agent, wf, sys, links, banner), persistent history and
   cwd, and a full-height scrollback with the prompt pinned to the bottom. */
(function () {
  'use strict';
  const { el, clear } = AOSUI;
  const Store = AOSStore;
  const F = AOSFmt;

  const HIST_MAX = 80;
  const SCROLL_MAX = 600;
  const HELP = [
    'help                           show this list',
    'clear                          clear the scrollback (Ctrl+L)',
    'banner                         redraw the console banner',
    'theme [next | <palette-id>]    cycle palettes or set one by id',
    'tasks                          list installed tasks',
    'open <task>                    open a task by id or name',
    'calc <expr>                    evaluate an expression (AOSMath)',
    'agent <text>                   send text to the agent core — the turn also appears in COMM',
    'wf list                        list workflows',
    'wf run <id|name> [input…]      run a workflow; prints status + last step output',
    'sys                            system telemetry summary',
    'links                          agent links — id, name, state, url',
    '',
    'anything else is executed by the bridge shell — bash in Electron, a VFS mini-shell in the browser.',
    'vfs commands: ls · cat · cd · echo · mkdir · touch · rm · pwd · date · whoami · hostname · uname · uptime',
    'keys: ↑/↓ history · Ctrl+L clear · Enter run'
  ].join('\n');

  let R = null;
  let mounted = false;
  let busy = false;
  let history = [];
  let histIdx = -1;              /* -1 = editing a fresh line */
  let draft = '';
  let cwd = '~';

  /* ── prompt / status ────────────────────────────────────────────────────── */
  function who() {
    const i = AOSBridge.info || {};
    return { user: i.user || 'captain', host: i.host || 'lcars' };
  }
  function promptText() {
    const w = who();
    return w.user + '@' + w.host + ':' + cwd + '$';
  }
  function updatePrompt() {
    if (R && R.prompt) R.prompt.textContent = promptText();
  }
  function isCurrent() {
    const c = AOSTasks.current();
    return !!c && c.id === 'terminal';
  }
  function setBusy(on, label) {
    busy = !!on;
    if (R && R.input) {
      R.input.disabled = busy;
      if (!busy && isCurrent()) { try { R.input.focus(); } catch (e) {} }
    }
    if (R && R.status) {
      R.status.textContent = busy ? (label || 'RUNNING') : 'READY';
      R.status.classList.toggle('busy', busy);
    }
  }

  /* ── scrollback ─────────────────────────────────────────────────────────── */
  function bottom() {
    if (R && R.term) R.term.scrollTop = R.term.scrollHeight;
  }
  function push(node) {
    if (!R || !R.term) return null;
    R.term.appendChild(node);
    while (R.term.children.length > SCROLL_MAX) R.term.removeChild(R.term.firstChild);
    bottom();
    return node;
  }
  function print(cls, text) {
    let s = String(text == null ? '' : text).replace(/\n+$/, '');
    if (!s) s = ' ';
    return push(el('pre', { class: 'tl tl-' + cls, text: s }));
  }
  function echo(text) {
    if (!R) return;
    push(el('div', { class: 'tl tl-cmd' },
      el('span', { class: 'tl-prompt', text: promptText() + ' ' }),
      el('span', { class: 'tl-cmdtext', text: text })
    ));
  }
  function showBanner() {
    const i = AOSBridge.info || {};
    const sim = !!(AOSBridge.simulated || i.simulated);
    print('sys', 'AGENTIC OS v1  //  CONSOLE // SHELL');
    print('sys', 'USER ' + String(i.user || 'captain').toUpperCase() + ' · HOST ' + String(i.host || 'lcars').toUpperCase() +
      ' · ' + (sim ? 'SIMULATED VFS SHELL' : 'LIVE BRIDGE SHELL') + ' · ' + AOSTasks.list().length + ' TASKS');
    print('note', 'Type help for built-ins. Anything else is sent to the bridge shell (bash in Electron, VFS mini-shell in the browser).');
  }

  /* ── history ────────────────────────────────────────────────────────────── */
  function remember(cmd) {
    if (history[history.length - 1] !== cmd) history.push(cmd);
    if (history.length > HIST_MAX) history = history.slice(-HIST_MAX);
    Store.set('terminal.history', history);
  }

  /* ── built-ins ──────────────────────────────────────────────────────────── */
  const BUILTINS = {
    help: function () { print('out', HELP); },
    clear: function () { if (R && R.term) clear(R.term); },
    banner: function () { showBanner(); },
    theme: function (arg) {
      const q = arg.trim();
      let t = null;
      if (!q || q.toLowerCase() === 'next') t = AOSTheme.cycle(1);
      else t = AOSTheme.set(q) || AOSTheme.set(q.toLowerCase());
      if (!t) { print('err', 'UNKNOWN PALETTE "' + q + '" — USE theme next OR A PALETTE ID FROM CONF'); return; }
      print('sys', 'THEME → ' + t.name.toUpperCase() + ' · ' + t.label + ' · ' + (t.index + 1) + '/' + t.total);
    },
    open: function (arg) {
      if (!arg) { print('err', 'USAGE: open <task>'); return; }
      const d = AOSTasks.findByName(arg.replace(/^['"]|['"]$/g, ''));
      if (!d) { print('err', 'NO SUCH TASK: ' + arg + ' — TYPE tasks'); return; }
      print('sys', 'OPENING ' + d.title + ' …');
      AOSTasks.show(d.id);
    },
    tasks: function () {
      const rows = AOSTasks.list().map(function (t) {
        return F.pad2(t.no) + '  ' + String(t.id).padEnd(11, ' ') + ' ' + String(t.name).padEnd(10, ' ') + ' ' + (t.tagline || '');
      });
      print('out', rows.join('\n'));
    },
    calc: function (arg) {
      if (!arg) { print('err', 'USAGE: calc <expression>   e.g. calc 2^10 + sqrt(16)'); return; }
      const r = AOSMath.evaluate(arg);
      if (!r || !r.ok) { print('err', (r && r.error) || 'bad expression'); return; }
      print('out', AOSMath.formatValue(r.value));
    },
    agent: async function (arg) {
      if (!arg) { print('err', 'USAGE: agent <text>'); return; }
      if (AOSRuntime.state() !== 'idle') { print('err', 'AGENT BUSY — WAIT FOR THE CURRENT TURN OR ABORT IT IN COMM'); return; }
      print('note', 'SENDING TO AGENT CORE — THE TURN ALSO APPEARS IN COMM');
      const res = await AOSRuntime.send(arg);
      let text = res && res.text != null ? String(res.text).trim() : '';
      if (!text) {
        const s = AOSRuntime.currentSession();
        const last = s && s.messages && s.messages.length ? s.messages[s.messages.length - 1] : null;
        if (last && last.role === 'assistant' && last.content) {
          if (last.error) { print('err', String(last.content)); return; }
          text = String(last.content).trim();
        }
      }
      print('out', text || '(no content)');
    },
    wf: async function (arg) {
      const bits = arg.split(/\s+/).filter(Boolean);
      const sub = (bits[0] || 'list').toLowerCase();
      if (sub === 'list' || sub === 'ls') {
        const rows = AOSWorkflows.list().map(function (w) {
          return String(w.id).padEnd(14, ' ') + ' ' + String(w.name).padEnd(18, ' ') + ' ' + w.steps.length + ' STEPS' +
            (w.builtin ? '' : ' · CUSTOM') + (w.input ? ' · NEEDS INPUT' : '');
        });
        print('out', rows.join('\n'));
        print('note', 'wf run <id|name> [input…]');
        return;
      }
      if (sub === 'run') {
        const id = bits[1];
        if (!id) { print('err', 'USAGE: wf run <id|name> [input…]'); return; }
        const def = AOSWorkflows.get(id);
        if (!def) { print('err', 'UNKNOWN WORKFLOW: ' + id + ' — TRY wf list'); return; }
        if (AOSWorkflows.isRunning()) { print('err', 'A WORKFLOW IS ALREADY RUNNING — WATCH OR ABORT IT IN AGENT OPS'); return; }
        const input = bits.slice(2).join(' ');
        print('note', 'RUNNING ' + def.name + ' — ' + def.steps.length + ' STEPS');
        const run = await AOSWorkflows.run(def.id, { input: input });
        print('sys', 'WORKFLOW ' + run.wfName + ' → ' + String(run.status).toUpperCase() + (run.error ? ' · ' + run.error : ''));
        const steps = run.steps || [];
        let last = null;
        for (let i = steps.length - 1; i >= 0; i--) {
          const st = steps[i];
          if (st.output || st.error || st.status === 'error' || st.status === 'cancelled') { last = st; break; }
        }
        if (!last && steps.length) last = steps[steps.length - 1];
        if (last) {
          print('note', 'LAST STEP  ' + last.name + ' · ' + String(last.status || '').toUpperCase() + (last.ms ? ' · ' + F.fmtMs(last.ms) : ''));
          if (last.error) print('err', last.error);
          if (last.output) print('out', last.output);
        }
        return;
      }
      print('err', 'USAGE: wf [list | run <id|name> [input…]]');
    },
    sys: async function () {
      const s = (await AOSBridge.sys()) || {};
      const mem = s.mem || {}, disk = s.disk || {};
      const mp = mem.total ? Math.round(mem.used / mem.total * 100) : 0;
      const dp = disk.total ? Math.round(disk.used / disk.total * 100) : 0;
      const load = (s.load || []).map(function (x) { return Number(x).toFixed(2); }).join(' ');
      const lines = [
        'HOST      ' + s.host + ' · ' + s.platform + ' · ' + s.arch,
        'KERNEL    ' + s.kernel,
        'CPU       ' + (Number(s.cpu) || 0).toFixed(0) + '% · ' + s.cores + ' CORES' + (load ? ' · LOAD ' + load : ''),
        'MEMORY    ' + mp + '% · ' + F.fmtBytes(mem.used) + ' / ' + F.fmtBytes(mem.total) + ' USED',
        'STORAGE   ' + dp + '% · ' + F.fmtBytes(disk.used) + ' / ' + F.fmtBytes(disk.total) + ' · ' + (disk.mount || '~'),
        'THERMAL   ' + (s.temp == null ? 'N/A' : (Number(s.temp) || 0).toFixed(1) + '°'),
        'UPTIME    ' + F.fmtDuration(s.uptime),
        'PROCESSES ' + ((s.processes || []).length) + ' LISTED · TELEMETRY ' + (s.simulated ? 'SIMULATED' : 'LIVE')
      ];
      print('out', lines.join('\n'));
    },
    links: function () {
      const activeId = AOSLinks.activeId();
      const rows = AOSLinks.list().map(function (l) {
        const st = (l.status && l.status.state) || 'unknown';
        const ms = l.status && l.status.ms ? ' · ' + l.status.ms + ' MS' : '';
        return (l.id === activeId ? '*' : ' ') + ' ' + String(l.id).padEnd(10, ' ') + ' ' + String(l.name).padEnd(24, ' ') + ' ' +
          st.toUpperCase() + ms + '  ' + (l.kind === 'offline' ? '(offline)' : (l.url || ''));
      });
      print('out', rows.join('\n'));
      print('note', '* ACTIVE LINK · HEALTH FROM LAST PING · CONFIGURE IN CONF → AGENT LINKS');
    }
  };

  /* ── command dispatch ───────────────────────────────────────────────────── */
  async function run(raw) {
    const m = raw.match(/^(\S+)(?:\s+([\s\S]*))?$/);
    const name = m[1].toLowerCase();
    const arg = (m[2] || '').trim();
    const fn = Object.prototype.hasOwnProperty.call(BUILTINS, name) ? BUILTINS[name] : null;
    setBusy(true, name === 'agent' ? 'AGENT' : (fn ? 'RUNNING' : 'SHELL'));
    try {
      if (fn) { await fn(arg, raw); return; }
      const res = await AOSBridge.exec(raw, cwd);
      if (res && res.cwd) {
        const next = String(res.cwd);
        if (next && next !== cwd) { cwd = next; Store.set('terminal.cwd', cwd); updatePrompt(); }
      }
      const out = res && res.stdout != null ? String(res.stdout) : '';
      const err = res && res.stderr != null ? String(res.stderr) : '';
      if (out.trim()) print('out', out);
      if (err.trim()) print('err', err);
      const code = res && typeof res.code === 'number' ? res.code : 0;
      if (code !== 0 && !err.trim()) print('err', '[exit ' + code + ']');
    } catch (e) {
      print('err', 'ERROR: ' + (e && e.message ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  function submit(raw) {
    if (busy) return;
    const text = String(raw == null ? '' : raw).trim();
    if (R && R.input) R.input.value = '';
    histIdx = -1; draft = '';
    if (!text) return;
    remember(text);
    echo(text);
    run(text);
  }

  function caretEnd() {
    if (!R || !R.input) return;
    const n = R.input.value.length;
    try { R.input.setSelectionRange(n, n); } catch (e) {}
  }
  function onKey(e) {
    if (e.isComposing) return;
    if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) {
      e.preventDefault();
      if (R && R.term) clear(R.term);
      return;
    }
    if (busy) { if (e.key === 'Enter') e.preventDefault(); return; }
    if (e.key === 'Enter') { e.preventDefault(); submit(R.input.value); return; }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!history.length) return;
      if (histIdx === -1) { histIdx = history.length; draft = R.input.value; }
      if (histIdx > 0) histIdx--;
      R.input.value = history[histIdx] || '';
      caretEnd();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx === -1) return;
      if (histIdx < history.length - 1) { histIdx++; R.input.value = history[histIdx] || ''; }
      else { histIdx = -1; R.input.value = draft || ''; }
      caretEnd();
    }
  }

  /* ── mount / show ───────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    history = Store.get('terminal.history', []);
    if (!Array.isArray(history)) history = [];
    history = history.map(String).slice(-HIST_MAX);
    cwd = String(Store.get('terminal.cwd', '~') || '~');

    R = {};
    R.term = el('div', { class: 'term', attrs: { role: 'log', 'aria-live': 'polite', 'aria-label': 'Console output' } });
    R.status = el('span', { class: 'term-status', text: 'READY' });
    const mode = AOSBridge.simulated ? 'SIM' : 'LIVE';
    const header = el('header', { class: 'panel-h' },
      el('span', { text: 'CONSOLE // SHELL' }),
      el('span', { class: 'ph-r' }, mode + ' · ', R.status)
    );
    R.prompt = el('span', { class: 'term-ps', text: promptText() });
    R.input = el('input', {
      class: 'term-in', type: 'text',
      attrs: {
        'aria-label': 'Console command', spellcheck: 'false', autocomplete: 'off',
        autocapitalize: 'off', autocorrect: 'off', placeholder: 'TYPE A COMMAND…'
      },
      on: { keydown: onKey }
    });
    const bar = el('div', { class: 'term-bar' }, R.prompt, R.input);
    const panel = el('section', { class: 'panel nav term-panel' }, header, R.term, bar);
    root.appendChild(panel);

    R.term.addEventListener('click', function () {
      if (busy) return;
      const sel = window.getSelection ? window.getSelection() : null;
      if (sel && String(sel).length) return;
      if (R.input && document.activeElement !== R.input) { try { R.input.focus(); } catch (e) {} }
    });

    showBanner();
    bottom();
  }

  function onShow() {
    updatePrompt();
    if (R && R.input && !busy) { try { R.input.focus(); } catch (e) {} }
    bottom();
  }

  AOSTasks.register({
    id: 'terminal', no: 4, name: 'CONSOLE', glyph: '⌘', color: 'nav',
    tagline: 'SHELL', title: 'CONSOLE // SHELL',
    mount: mount, onShow: onShow
  });
})();
