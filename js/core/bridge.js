/* AOSBridge — the OS ↔ machine boundary.
   In Electron it wraps window.AOS (preload IPC to the main process: real
   filesystem, real shell, real telemetry). In a plain browser it falls back to
   a virtual filesystem in localStorage, a simulated shell and simulated
   telemetry, so the whole OS remains explorable and demo-able. */
(function (global) {
  'use strict';
  const native = (global.AOS && global.AOS.isElectron) ? global.AOS : null;
  const isElectron = !!native;
  const Store = global.AOSStore;
  const Fmt = global.AOSFmt;

  /* ═════════════════════════ browser virtual filesystem ═════════════════════ */
  const DIRS0 = ['~', '~', '~/notes', '~/logs', '~/projects', '~/projects/agentic-os-v1', '~/pictures', '~/documents'];
  const SEED = {
    '~/welcome.txt':
      'AGENTIC OS v1 — LCARS EDITION\n' +
      '================================\n\n' +
      'You are running the browser simulation layer: telemetry is synthetic and\n' +
      'the filesystem lives in localStorage. Launch the Electron desktop build\n' +
      'for real files, a real shell and real system telemetry.\n\n' +
      'TASKS   OPS · ARCHIVE · LOG · CONSOLE · COMPUTE · CHRONO · AUDIO · IMAGER\n' +
      '        STUDIO · COMM · AGENT · LLM · SYS · CONF\n\n' +
      'KEYS    T        cycle all 24 palettes (8 standard + 16 LCARS 2027)\n' +
      '        Ctrl+K   focus the command bar (task name, /run workflow, or a question)\n' +
      '        Alt+1…9  jump to task 01–09 · Alt+0 → task 10 · Alt+- → 11 · Alt+= → 12\n' +
      '        Ctrl+`   toggle CONSOLE\n\n' +
      'Try the command bar:  "sys"   ·   "/run wf-briefing"   ·   "open log"\n',
    '~/notes/agent-notes.md':
      '# AGENT NOTES\n\n' +
      '- 21:04  Shift briefing written to ~/notes/briefing.md\n' +
      '- 20:58  Archive triage: 3 buckets — notes, projects, pictures\n' +
      '- 20:31  Diagnostic sweep nominal — core temp 47 C, load 0.62\n' +
      '- 19:50  Palette cycled to LCARS 2027 Luminous Blue\n' +
      '- 19:12  Read ~/welcome.txt and summarised the task list\n\n' +
      'Open questions:\n' +
      '1. Which agent link should be primary — Hermes gateway, Ollama or llama.cpp?\n' +
      '2. Should the briefing run automatically at boot?\n',
    '~/notes/bridge-log.md':
      'BRIDGE LOG — STARDATE 103970\n\n' +
      'The LCARS frame is the interface: left rail of task buttons, top status bar,\n' +
      'telemetry rail on the right, command bar along the foot. There are no windows.\n' +
      'Every task takes the whole workspace and hands it back the moment another\n' +
      'button is pressed.\n',
    '~/projects/agentic-os-v1/NOTES.txt':
      'agentic-os-v1 — design notes\n' +
      '- windowless, task-based LCARS shell\n' +
      '- seamless transitions: one workspace, sweep on switch\n' +
      '- agent links: Hermes gateway (OpenAI-compatible), Ollama, llama.cpp\n' +
      '- workflows: tool steps + LLM steps + template steps\n' +
      '- LLM overview always on screen: context meter, throughput, loop trace\n',
    '~/documents/shift-handover.txt':
      'SHIFT HANDOVER\n\n' +
      'All systems nominal. Agent links standing by. Workflow queue empty.\n' +
      'Next watch: keep the context window under 70% and archive logs weekly.\n',
    '~/pictures/README.txt':
      'Generated LCARS plates for the IMAGER task are built into the OS — no files\n' +
      'needed. In the Electron build this folder shows your own images.\n'
  };

  function seedVfs() {
    const dirs = Array.from(new Set(DIRS0));
    const files = {};
    const now = Date.now();
    Object.keys(SEED).forEach(function (p, i) { files[p] = { c: SEED[p], t: now - (i + 1) * 3600 * 1000 }; });
    return { v: 1, dirs: dirs, files: files };
  }
  let vfsCache = null;
  function vfs() {
    if (!vfsCache) {
      const saved = Store.get('vfs', null);
      if (saved && saved.v === 1 && saved.files && saved.dirs) vfsCache = saved;
      else { vfsCache = seedVfs(); Store.set('vfs', vfsCache); }
    }
    return vfsCache;
  }
  function vfsSave() { Store.set('vfs', vfsCache); }

  function normPath(p, cwd) {
    p = String(p == null ? '' : p).trim();
    if (!p) p = '~';
    let abs = (p === '~' || p.startsWith('~/') || p.startsWith('/')) ? p : ((cwd || '~').replace(/\/+$/, '') + '/' + p);
    const tilde = abs === '~' || abs.startsWith('~/');
    const rest = tilde ? abs.replace(/^~\/?/, '') : abs.replace(/^\/+/, '');
    const out = [];
    rest.split('/').forEach(function (seg) {
      if (!seg || seg === '.') return;
      if (seg === '..') out.pop(); else out.push(seg);
    });
    return tilde ? ('~' + (out.length ? '/' + out.join('/') : '')) : ('/' + out.join('/'));
  }
  function vParent(p) { const i = p.lastIndexOf('/'); return i <= 0 ? (p.startsWith('~') ? '~' : '/') : p.slice(0, i); }
  function vName(p) { const i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1); }

  function vDirExists(p) { return vfs().dirs.indexOf(p) !== -1; }
  function vEnsureDir(p) {
    const v = vfs();
    if (v.dirs.indexOf(p) !== -1) return;
    const parts = p.split('/');
    let cur = p.startsWith('~') ? '~' : '';
    const segs = p.replace(/^~\/?/, '').replace(/^\/+/, '').split('/').filter(Boolean);
    if (p.startsWith('~')) { if (v.dirs.indexOf('~') === -1) v.dirs.push('~'); }
    segs.forEach(function (s) { cur = cur === '~' ? '~/' + s : (cur ? cur + '/' + s : '/' + s); if (v.dirs.indexOf(cur) === -1) v.dirs.push(cur); });
  }

  function vList(path) {
    const p = normPath(path, '~');
    const v = vfs();
    if (!vDirExists(p)) throw new Error('Not a directory: ' + p);
    const out = [], seen = {};
    v.dirs.forEach(function (d) {
      if (d !== p && vParent(d) === p) { const n = vName(d); if (!seen[n]) { seen[n] = 1; out.push({ name: n, path: d, dir: true, size: 0, mtime: 0 }); } }
    });
    Object.keys(v.files).forEach(function (f) {
      if (vParent(f) === p) { const n = vName(f); out.push({ name: n, path: f, dir: false, size: (v.files[f].c || '').length, mtime: v.files[f].t || 0 }); }
    });
    out.sort(function (a, b) { return a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name); });
    return { path: p, entries: out };
  }
  function vStat(path) {
    const p = normPath(path, '~');
    const v = vfs();
    if (v.files[p]) return { path: p, dir: false, size: (v.files[p].c || '').length, mtime: v.files[p].t || 0 };
    if (vDirExists(p)) return { path: p, dir: true, size: 0, mtime: 0 };
    throw new Error('ENOENT: no such file or directory ' + p);
  }
  function vRead(path) {
    const p = normPath(path, '~');
    const f = vfs().files[p];
    if (!f) throw new Error('ENOENT: no such file ' + p);
    return { path: p, content: f.c, size: (f.c || '').length, mtime: f.t || 0, binary: false };
  }
  function vWrite(path, content) {
    const p = normPath(path, '~');
    if (vDirExists(p)) throw new Error('EISDIR: ' + p + ' is a directory');
    const par = vParent(p);
    vEnsureDir(par);
    vfs().files[p] = { c: String(content == null ? '' : content), t: Date.now() };
    vfsSave();
    return { ok: true, path: p, size: vfs().files[p].c.length };
  }
  function vMkdir(path) { const p = normPath(path, '~'); vEnsureDir(p); vfsSave(); return { ok: true, path: p }; }
  function vDelete(path) {
    const p = normPath(path, '~');
    const v = vfs();
    if (v.files[p]) { delete v.files[p]; vfsSave(); return { ok: true, path: p }; }
    if (vDirExists(p) && p !== '~') {
      v.dirs = v.dirs.filter(function (d) { return d !== p && d.indexOf(p + '/') !== 0; });
      Object.keys(v.files).forEach(function (f) { if (f.indexOf(p + '/') === 0) delete v.files[f]; });
      vfsSave(); return { ok: true, path: p };
    }
    throw new Error('ENOENT: ' + p);
  }

  /* ═════════════════════════ browser simulated telemetry ═════════════════════════ */
  const bootT = Date.now();
  function simSys() {
    const t = Date.now() / 1000;
    const cores = Math.max(2, Math.min(16, global.navigator && global.navigator.hardwareConcurrency || 8));
    const corePct = [];
    let sum = 0;
    for (let i = 0; i < cores; i++) {
      const v = Fmt.clamp(22 + 18 * Math.sin(t / (6 + i * 1.7) + i * 1.3) + 9 * Math.sin(t / 2.3 + i) + (i === 0 ? 14 : 0), 2, 99);
      corePct.push(v); sum += v;
    }
    const cpu = sum / cores;
    const gb = 1024 * 1024 * 1024;
    const memTotal = 8 * gb, memUsed = memTotal * (0.48 + 0.05 * Math.sin(t / 47));
    const diskTotal = 128 * gb, diskUsed = diskTotal * 0.41;
    const procs = [
      [1, 'root', 0.3, 0.2, 'systemd'], [412, 'root', 1.1, 0.9, 'hermes-gateway'], [518, 'walker', 4.8, 3.1, 'node'],
      [602, 'walker', 2.4, 1.8, 'chromium'], [640, 'walker', 0.8, 0.7, 'lcars-shell'], [712, 'postgres', 0.5, 1.2, 'postgres'],
      [801, 'walker', 0.4, 0.5, 'ollama'], [844, 'walker', 0.2, 0.3, 'sshd'], [905, 'root', 0.1, 0.2, 'thermald']
    ].map(function (p, i) {
      return { pid: p[0], user: p[1], cpu: Math.max(0, +(p[2] * (1 + 0.5 * Math.sin(t / (5 + i) + i))).toFixed(1)), mem: +p[3].toFixed(1), comm: p[4] };
    });
    return {
      host: 'lcars-sim', platform: 'web', arch: 'simulated', kernel: 'LCARS Web Simulation',
      simulated: true, cores: cores, cpu: +cpu.toFixed(1), coresPct: corePct.map(function (v) { return +v.toFixed(1); }),
      load: [+(cpu / 100 * cores * 0.9).toFixed(2), +(cpu / 100 * cores * 0.8).toFixed(2), +(cpu / 100 * cores * 0.6).toFixed(2)],
      mem: { total: memTotal, used: Math.round(memUsed), free: Math.round(memTotal - memUsed) },
      disk: { total: diskTotal, used: diskUsed, free: diskTotal - diskUsed, mount: '~' },
      temp: +(47 + 3.5 * Math.sin(t / 26) + 1.2 * Math.sin(t / 7)).toFixed(1),
      uptime: 3 * 86400 + 7 * 3600 + (Date.now() - bootT) / 1000,
      processes: procs,
      versions: { app: '1.0.0', node: '—', electron: '—' }
    };
  }

  /* ═════════════════════════ browser mini-shell on the VFS ═════════════════════════ */
  function simExec(cmd, cwd) {
    cwd = normPath(cwd || '~', '~');
    let line = String(cmd || '').trim();
    const out = [], err = [];
    function runOne(s) {
      s = s.trim(); if (!s) return 0;
      /* echo … > path  /  >> path */
      let m = s.match(/^echo\s+([\s\S]*?)\s*(>>?)\s*(\S+)$/);
      if (m) {
        let text = m[1].trim();
        if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) text = text.slice(1, -1);
        text = text.replace(/\\n/g, '\n');
        const target = normPath(m[3], cwd);
        let prev = '';
        if (m[2] === '>>') { try { prev = vRead(target).content; } catch (e) {} }
        vWrite(target, prev + text + '\n'); return 0;
      }
      m = s.match(/^echo\s+([\s\S]*)$/);
      if (m) { let t = m[1].trim(); if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) t = t.slice(1, -1); out.push(t); return 0; }
      const parts = s.split(/\s+/);
      const c = parts[0], args = parts.slice(1);
      try {
        if (c === 'pwd') { out.push(cwd); }
        else if (c === 'cd') { const t = normPath(args[0] || '~', cwd); vList(t); cwd = t; }
        else if (c === 'ls') {
          const r = vList(args[0] ? normPath(args[0], cwd) : cwd);
          if (r.entries.length) out.push(r.entries.map(function (e) { return e.dir ? e.name + '/' : e.name; }).join('   '));
        }
        else if (c === 'cat') { if (!args[0]) throw new Error('usage: cat <path>'); out.push(vRead(normPath(args[0], cwd)).content.replace(/\n$/, '')); }
        else if (c === 'mkdir') { if (!args[0]) throw new Error('usage: mkdir <path>'); vMkdir(normPath(args[0], cwd)); }
        else if (c === 'touch') { if (!args[0]) throw new Error('usage: touch <path>'); const p = normPath(args[0], cwd); try { vRead(p); } catch (e) { vWrite(p, ''); } }
        else if (c === 'rm') { if (!args[0]) throw new Error('usage: rm <path>'); vDelete(normPath(args[0], cwd)); }
        else if (c === 'date') { out.push(new Date().toString()); }
        else if (c === 'whoami') { out.push('captain'); }
        else if (c === 'hostname') { out.push('lcars-sim'); }
        else if (c === 'uname') { out.push('LCARS-Web 1.0 agentic-os-v1 simulated'); }
        else if (c === 'uptime') { const s = simSys(); out.push('up ' + Fmt.fmtDuration(s.uptime) + ', load ' + s.load.join(' ')); }
        else { err.push(c + ': command not found (browser simulation — try ls, cat, cd, echo, mkdir, touch, rm)'); return 127; }
      } catch (e) { err.push(c + ': ' + e.message); return 1; }
      return 0;
    }
    let code = 0;
    line.split(/\s*(?:&&|;)\s*/).forEach(function (s) { code = runOne(s); });
    return { code: code, stdout: out.join('\n'), stderr: err.join('\n'), cwd: cwd };
  }

  /* ═════════════════════════ public bridge ═════════════════════════ */
  const bridge = {
    isElectron: isElectron,
    info: null,
    home: isElectron ? '~' : '~',
    simulated: !isElectron,
    _norm: normPath,

    init: function () {
      if (isElectron) {
        return native.info().then(function (i) { bridge.info = i; bridge.home = i.home || '~'; return i; });
      }
      bridge.info = {
        app: 'agentic-os-v1', version: '1.0.0', platform: 'web (simulated)', host: 'lcars-sim', user: 'captain',
        home: '~', arch: 'web', kernel: 'LCARS Web Simulation', simulated: true,
        versions: { app: '1.0.0', node: '—', electron: '—' }
      };
      return Promise.resolve(bridge.info);
    },

    sys: function () { return isElectron ? native.sys() : Promise.resolve(simSys()); },

    fs: {
      list: function (path) {
        if (isElectron) return native.fs.list(path || '~');
        return new Promise(function (res, rej) { try { res(vList(path || '~')); } catch (e) { rej(e); } });
      },
      read: function (path) {
        if (isElectron) return native.fs.read(path);
        return new Promise(function (res, rej) { try { res(vRead(path)); } catch (e) { rej(e); } });
      },
      readDataUrl: function (path) {
        if (isElectron) return native.fs.readDataUrl(path);
        return Promise.reject(new Error('Binary preview is available in the Electron build only — the browser layer shows text files.'));
      },
      write: function (path, content) {
        if (isElectron) return native.fs.write(path, content);
        return new Promise(function (res, rej) { try { res(vWrite(path, content)); } catch (e) { rej(e); } });
      },
      writeImage: function (path, dataUrl) {
        if (isElectron) return native.fs.writeImage(path, dataUrl);
        return new Promise(function (res) {
          const a = document.createElement('a');
          a.href = dataUrl; a.download = (path || 'lcars-drawing.png').split('/').pop();
          document.body.appendChild(a); a.click(); a.remove();
          res({ ok: true, path: path, downloaded: true });
        });
      },
      mkdir: function (path) {
        if (isElectron) return native.fs.mkdir(path);
        return new Promise(function (res, rej) { try { res(vMkdir(path)); } catch (e) { rej(e); } });
      },
      delete: function (path) {
        if (isElectron) return native.fs.delete(path);
        return new Promise(function (res, rej) { try { res(vDelete(path)); } catch (e) { rej(e); } });
      }
    },

    exec: function (cmd, cwd) {
      if (isElectron) return native.exec(cmd, cwd || '~');
      return Promise.resolve(simExec(cmd, cwd));
    },
    openExternal: function (url) {
      if (isElectron) return native.openExternal(url);
      if (/^https?:\/\//i.test(url || '')) { global.open(url, '_blank', 'noopener'); return Promise.resolve(true); }
      return Promise.resolve(false);
    },
    toggleFullscreen: function () {
      if (isElectron) return native.toggleFullscreen();
      if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
      return Promise.resolve();
    }
  };

  global.AOSBridge = bridge;
})(window);
