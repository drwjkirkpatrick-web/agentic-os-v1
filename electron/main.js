/* ══════════════════════════════════════════════════════════════════════════
   AGENTIC OS v1 — Electron main process
   A frameless-feeling kiosk window (menu hidden, fullscreen toggle) that loads
   the LCARS shell from ../index.html and exposes real machine services to it:
   telemetry (os + /sys thermal), filesystem, a bash console, image saving.
   Run:  npm start          (electron .)
         npm run smoke      (xvfb-run electron . --smoke → docs/screenshots)
   ══════════════════════════════════════════════════════════════════════════ */
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const fsp = fs.promises;
const { execFile, spawn } = require('child_process');

const SMOKE = process.argv.includes('--smoke');
const APP_VERSION = require('../package.json').version;
let win = null;
let lastCpu = null;

app.disableHardwareAcceleration();          /* Jetson: software rendering is plenty for flat LCARS */
app.commandLine.appendSwitch('no-sandbox');

/* ── paths: "~" is the user's home, display paths hide the home prefix ──── */
const HOME = os.homedir();
function expand(p) {
  p = String(p == null ? '' : p).trim() || '~';
  if (p === '~') return HOME;
  if (p.startsWith('~/')) return path.join(HOME, p.slice(2));
  if (p.startsWith('/')) return p;
  return path.join(HOME, p);
}
function display(abs) {
  const home = HOME.replace(/\/+$/, '');
  if (abs === home) return '~';
  if (abs.startsWith(home + '/')) return '~' + abs.slice(home.length);
  return abs;
}

/* ── telemetry ──────────────────────────────────────────────────────────── */
function cpuRead() {
  const now = os.cpus();
  const pcts = now.map(function (c, i) {
    const prev = lastCpu && lastCpu[i] ? lastCpu[i] : c;
    const sum = function (t) { return t.user + t.nice + t.sys + t.idle + t.irq; };
    const idle = c.times.idle - prev.times.idle;
    const total = sum(c.times) - sum(prev.times);
    return total > 0 ? Math.max(0, Math.min(100, (1 - idle / total) * 100)) : 0;
  });
  lastCpu = now;
  return { coresPct: pcts, cpu: pcts.length ? pcts.reduce(function (a, b) { return a + b; }, 0) / pcts.length : 0 };
}
function readTemp() {
  try {
    const zones = fs.readdirSync('/sys/class/thermal').filter(function (n) { return /^thermal_zone\d+$/.test(n); });
    const temps = [];
    zones.forEach(function (z) {
      try {
        const v = Number(fs.readFileSync('/sys/class/thermal/' + z + '/temp', 'utf8').trim());
        if (isFinite(v) && v > 5000 && v < 150000) temps.push(v / 1000);
      } catch (e) {}
    });
    return temps.length ? Math.max.apply(null, temps) : null;
  } catch (e) { return null; }
}
function psList() {
  return new Promise(function (resolve) {
    execFile('ps', ['-eo', 'pid=,user=,pcpu=,pmem=,comm=', '--sort=-pcpu'], { timeout: 1800, maxBuffer: 700 * 1024 }, function (err, stdout) {
      if (err && !stdout) { resolve([]); return; }
      const rows = String(stdout || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 22).map(function (l) {
        const m = l.match(/^(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(.+)$/);
        if (!m) return null;
        return { pid: Number(m[1]), user: m[2], cpu: Number(m[3]), mem: Number(m[4]), comm: m[5].trim() };
      }).filter(Boolean);
      resolve(rows);
    });
  });
}
async function sysInfo() {
  const cpu = cpuRead();
  const total = os.totalmem(), free = os.freemem();
  let disk = { total: 0, used: 0, free: 0, mount: '~' };
  try {
    const st = fs.statfsSync(HOME);
    const dt = st.bsize * st.blocks, df = st.bsize * st.bavail;
    disk = { total: dt, used: dt - df, free: df, mount: '~' };
  } catch (e) {}
  return {
    host: os.hostname(), platform: os.platform(), arch: os.arch(), kernel: os.release(),
    simulated: false, cores: os.cpus().length, cpu: +cpu.cpu.toFixed(1), coresPct: cpu.coresPct.map(function (v) { return +v.toFixed(1); }),
    load: os.loadavg().map(function (v) { return +v.toFixed(2); }),
    mem: { total: total, used: total - free, free: free },
    disk: disk, temp: readTemp(), uptime: os.uptime(),
    processes: await psList(),
    versions: { app: APP_VERSION, node: process.versions.node, electron: process.versions.electron, chrome: process.versions.chrome }
  };
}

/* ── filesystem helpers ─────────────────────────────────────────────────── */
const IMG_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml' };

async function fsList(p) {
  const abs = expand(p);
  const names = await fsp.readdir(abs, { withFileTypes: true });
  const entries = await Promise.all(names.slice(0, 600).map(async function (d) {
    const full = path.join(abs, d.name);
    let size = 0, mtime = 0, dir = d.isDirectory();
    try { const st = await fsp.stat(full); size = st.size; mtime = st.mtimeMs; dir = st.isDirectory(); } catch (e) {}
    return { name: d.name, path: display(full), dir: dir, size: size, mtime: mtime };
  }));
  entries.sort(function (a, b) { return a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name); });
  return { path: display(abs), entries: entries };
}
async function fsRead(p) {
  const abs = expand(p);
  const st = await fsp.stat(abs);
  if (st.isDirectory()) throw new Error('EISDIR: ' + display(abs) + ' is a directory');
  const cap = 400 * 1024;
  const len = Math.min(st.size, cap);
  const fh = await fsp.open(abs, 'r');
  try {
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, 0);
    const probe = buf.subarray(0, Math.min(len, 8192));
    const binary = probe.includes(0);
    return {
      path: display(abs), size: st.size, mtime: st.mtimeMs, binary: binary,
      content: binary ? '' : buf.toString('utf8'), truncated: st.size > cap
    };
  } finally { await fh.close(); }
}
async function fsReadDataUrl(p) {
  const abs = expand(p);
  const st = await fsp.stat(abs);
  if (st.size > 14 * 1024 * 1024) throw new Error('image too large (over 14 MB)');
  const mime = IMG_MIME[path.extname(abs).toLowerCase()];
  if (!mime) throw new Error('not an image file: ' + path.basename(abs));
  const buf = await fsp.readFile(abs);
  return { path: display(abs), mime: mime, size: st.size, dataUrl: 'data:' + mime + ';base64,' + buf.toString('base64') };
}
async function fsWrite(p, content) {
  const abs = expand(p);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.writeFile(abs, String(content == null ? '' : content), 'utf8');
  const st = await fsp.stat(abs);
  return { ok: true, path: display(abs), size: st.size };
}
async function fsWriteImage(p, dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('writeImage needs a PNG/JPEG data URL');
  let abs = expand(p);
  if (!path.extname(abs)) abs += (m[1] === 'jpeg' ? '.jpg' : '.' + (m[1] === 'png' ? 'png' : 'webp'));
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  const buf = Buffer.from(m[2], 'base64');
  await fsp.writeFile(abs, buf);
  return { ok: true, path: display(abs), size: buf.length };
}
async function fsMkdir(p) {
  const abs = expand(p);
  await fsp.mkdir(abs, { recursive: true });
  return { ok: true, path: display(abs) };
}
async function fsDelete(p) {
  const abs = expand(p);
  const st = await fsp.lstat(abs);
  if (st.isDirectory()) await fsp.rm(abs, { recursive: true, force: true });
  else await fsp.unlink(abs);
  return { ok: true, path: display(abs) };
}

/* ── bash console ───────────────────────────────────────────────────────── */
function runShell(cmd, cwd) {
  return new Promise(function (resolve) {
    const dir = expandSafe(cwd || '~');
    const env = Object.assign({}, process.env, { TERM: 'dumb', LC_ALL: 'C.UTF-8' });
    let out = '', err = '', done = false;
    let child;
    try {
      child = spawn('/bin/bash', ['-lc', String(cmd)], { cwd: dir, env: env, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { resolve({ code: 127, stdout: '', stderr: String(e.message || e), cwd: display(dir) }); return; }
    const cap = 200 * 1024;
    const timer = setTimeout(function () { if (!done) { try { child.kill('SIGKILL'); } catch (e) {} err += '\n[timed out after 30 s]'; } }, 30000);
    child.stdout.on('data', function (d) { if (out.length < cap) out += d.toString(); });
    child.stderr.on('data', function (d) { if (err.length < cap) err += d.toString(); });
    child.on('error', function (e) { err += '\n' + (e.message || e); });
    child.on('close', function (code) {
      done = true; clearTimeout(timer);
      resolve({ code: code == null ? 1 : code, stdout: out.slice(0, cap), stderr: err.slice(0, cap), cwd: display(dir) });
    });
  });
}
function expandSafe(p) {
  try {
    const abs = expand(p);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) return abs;
  } catch (e) {}
  return HOME;
}

/* ── window ─────────────────────────────────────────────────────────────── */
function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1120, minHeight: 720,
    backgroundColor: '#000000', title: 'Agentic OS v1 — LCARS',
    autoHideMenuBar: true, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  const file = path.join(__dirname, '..', 'index.html');
  win.loadFile(file, { query: SMOKE ? { boot: '0' } : {} });
  win.once('ready-to-show', function () { win.show(); });

  if (SMOKE) {
    win.webContents.once('did-finish-load', function () {
      setTimeout(async function () {
        try {
          const diag = await win.webContents.executeJavaScript(
            "(async function(){" +
            "  var ids = (window.AOSTasks ? AOSTasks.list().map(function(t){return t.id;}) : []);" +
            "  var fails = [];" +
            "  for (var i = 0; i < ids.length; i++) {" +
            "    try { AOSTasks.show(ids[i]); await new Promise(function(r){setTimeout(r, 320);}); }" +
            "    catch (e) { fails.push(ids[i] + ': ' + (e && e.message ? e.message : e)); }" +
            "  }" +
            "  await new Promise(function(r){setTimeout(r, 500);});" +
            "  if (window.AOSTasks && AOSTasks.get('overview')) AOSTasks.show('overview');" +
            "  await new Promise(function(r){setTimeout(r, 450);});" +
            "  var sy = null; try { sy = await AOSBridge.sys(); } catch (e) {}" +
            "  var upt = document.querySelector('.task-overview .ov-meta b:last-child');" +
            "  var a = document.querySelector('.task.active');" +
            "  return {title: document.title, tasks: ids.length, mounted: document.querySelectorAll('.task').length," +
            "    active: a ? a.id : null, errors: window.__aosErrors || [], taskFails: fails," +
            "    theme: document.documentElement.getAttribute('data-lcars-palette')," +
            "    cards: document.querySelectorAll('.rcard').length, rail: document.querySelectorAll('.rail-btn').length," +
            "    uptime: sy ? sy.uptime : null, sim: sy ? sy.simulated : null, ovUptime: upt ? upt.textContent : null};" +
            "})()"
          );
          const img = await win.webContents.capturePage();
          const out = path.join(__dirname, '..', 'docs', 'screenshots', 'electron-smoke.png');
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, img.toPNG());
          console.log('SMOKE_RESULT ' + JSON.stringify(diag));
          console.log('SMOKE_SHOT ' + out);
        } catch (e) {
          console.log('SMOKE_ERROR ' + (e && e.message ? e.message : e));
        }
        app.quit();
      }, 3200);
    });
  }
  win.on('closed', function () { win = null; });
}

/* ── IPC ────────────────────────────────────────────────────────────────── */
ipcMain.handle('aos:info', function () {
  return {
    app: 'agentic-os-v1', version: APP_VERSION, platform: os.platform() + ' ' + os.release(), host: os.hostname(),
    user: (function () { try { return os.userInfo().username; } catch (e) { return 'captain'; } })(),
    home: HOME, arch: os.arch(), kernel: os.release(), simulated: false,
    versions: { app: APP_VERSION, node: process.versions.node, electron: process.versions.electron, chrome: process.versions.chrome }
  };
});
ipcMain.handle('aos:sys', function () { return sysInfo(); });
ipcMain.handle('aos:fs:list', function (e, p) { return fsList(p); });
ipcMain.handle('aos:fs:read', function (e, p) { return fsRead(p); });
ipcMain.handle('aos:fs:readDataUrl', function (e, p) { return fsReadDataUrl(p); });
ipcMain.handle('aos:fs:write', function (e, p, c) { return fsWrite(p, c); });
ipcMain.handle('aos:fs:writeImage', function (e, p, d) { return fsWriteImage(p, d); });
ipcMain.handle('aos:fs:mkdir', function (e, p) { return fsMkdir(p); });
ipcMain.handle('aos:fs:delete', function (e, p) { return fsDelete(p); });
ipcMain.handle('aos:exec', function (e, cmd, cwd) { return runShell(cmd, cwd); });
ipcMain.handle('aos:openExternal', function (e, url) {
  if (/^https?:\/\//i.test(String(url || ''))) { shell.openExternal(url); return true; }
  return false;
});
ipcMain.handle('aos:toggleFullscreen', function () {
  if (!win) return false;
  win.setFullScreen(!win.isFullScreen());
  return win.isFullScreen();
});

app.whenReady().then(function () {
  createWindow();
  app.on('activate', function () { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', function () { if (process.platform !== 'darwin') app.quit(); });
