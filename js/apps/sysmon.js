/* SYS — DIAGNOSTICS (task 13)
   Live machine telemetry through AOSBridge.sys(): CPU + per-core bars, load,
   memory, storage, thermal, uptime, system info and the top process table.
   Polls every 2 s (single interval created in mount); onShow refreshes now. */
(function () {
  'use strict';
  const { el, $, clear, toast } = AOSUI;
  const F = AOSFmt;

  const R = {};
  let auto = true;
  let timer = null;
  let busy = false;

  function panel(title, cls, right, grow) {
    const p = el('section', { class: 'panel ' + cls + (grow ? ' grow' : '') },
      el('header', { class: 'panel-h' }, el('span', { text: title }), el('span', { class: 'ph-r', text: right || '' })));
    const b = el('div', { class: 'panel-b' });
    p.appendChild(b);
    return { p: p, b: b };
  }
  function kvRow(key) {
    const v = el('span', { class: 'vv', text: '—' });
    const row = el('div', { class: 'kv' }, el('span', { class: 'kk', text: key }), v);
    return { row: row, v: v };
  }
  function bigPct() {
    const v = el('div', { class: 'sm-big', text: '—' });
    const unit = el('span', { class: 'sm-unit', text: '%' });
    return { wrap: el('div', { class: 'sm-bigwrap' }, v, unit), v: v };
  }

  function buildProcessor() {
    const { p, b } = panel('PROCESSOR', 'data', 'CPU · LOAD · CORES');
    R.cpu = bigPct();
    R.loadV = el('div', { class: 'sm-line', text: 'LOAD —' });
    b.appendChild(el('div', { class: 'sm-headrow' }, R.cpu.wrap, R.loadV));
    R.cores = el('div', { class: 'sm-cores', attrs: { 'aria-hidden': 'true' } });
    b.appendChild(R.cores);
    R.cpuFoot = el('div', { class: 'sm-note', text: '—' });
    b.appendChild(R.cpuFoot);
    return p;
  }
  function buildMemory() {
    const { p, b } = panel('MEMORY', 'data3', 'RAM');
    R.mem = bigPct();
    R.memBar = el('div', { class: 'bar tall' }, el('i'));
    b.appendChild(R.mem.wrap);
    b.appendChild(el('div', { style: 'margin:6px 0 8px' }, R.memBar));
    R.memUsed = kvRow('USED'); R.memFree = kvRow('FREE'); R.memTotal = kvRow('TOTAL');
    b.append(R.memUsed.row, R.memFree.row, R.memTotal.row);
    return p;
  }
  function buildStorage() {
    const { p, b } = panel('STORAGE', 'nav', 'MOUNT ~');
    R.disk = bigPct();
    R.diskBar = el('div', { class: 'bar tall' }, el('i'));
    b.appendChild(R.disk.wrap);
    b.appendChild(el('div', { style: 'margin:6px 0 8px' }, R.diskBar));
    R.diskUsed = kvRow('USED'); R.diskFree = kvRow('FREE'); R.diskTotal = kvRow('TOTAL');
    b.append(R.diskUsed.row, R.diskFree.row, R.diskTotal.row);
    return p;
  }
  function buildThermal() {
    const { p, b } = panel('THERMAL', 'primary', 'SOC ZONE MAX');
    R.temp = el('div', { class: 'sm-big', text: '—' });
    R.tempUnit = el('span', { class: 'sm-unit', text: '°C' });
    b.appendChild(el('div', { class: 'sm-bigwrap' }, R.temp, R.tempUnit));
    R.tempNote = el('div', { class: 'sm-note', text: '—' });
    b.appendChild(R.tempNote);
    return p;
  }
  function buildUptime() {
    const { p, b } = panel('UPTIME', 'nav2', 'SINCE BOOT');
    R.uptime = el('div', { class: 'sm-big sm-uptime', text: '—' });
    b.appendChild(R.uptime);
    R.booted = el('div', { class: 'sm-note', text: 'BOOTED —' });
    b.appendChild(R.booted);
    return p;
  }
  function buildSystem() {
    const { p, b } = panel('SYSTEM', 'frame2', 'HOST INFO');
    R.sysBox = el('div');
    b.appendChild(R.sysBox);
    return p;
  }
  function buildProcesses() {
    const { p, b } = panel('PROCESSES', 'data2', 'TOP BY CPU', true);
    p.classList.add('sm-proc-panel');
    R.procBox = el('div', { class: 'sm-procbox' });
    b.appendChild(R.procBox);
    return p;
  }

  /* ── render one snapshot ────────────────────────────────────────────────── */
  function renderSys(s) {
    R.updated.textContent = 'UPDATED ' + F.timeStr(new Date());
    R.updated.className = 'sm-updated';
    R.modeTag.textContent = s.simulated ? 'SIMULATED' : 'LIVE';
    R.modeTag.className = 'tag ' + (s.simulated ? 'ghost' : 'primary');

    /* processor */
    R.cpu.v.textContent = s.cpu.toFixed(0);
    R.loadV.textContent = 'LOAD ' + (s.load || []).map(function (x) { return x.toFixed(2); }).join(' · ');
    clear(R.cores);
    (s.coresPct || []).forEach(function (pct, i) {
      R.cores.appendChild(el('div', { class: 'sm-core' },
        el('i', { class: pct > 88 ? 'hot' : '', style: 'height:' + Math.max(3, pct) + '%', title: 'CORE ' + i + ' · ' + pct.toFixed(0) + '%' }),
        el('span', { text: String(i) })
      ));
    });
    R.cpuFoot.textContent = s.cores + ' CORES · ' + s.arch + ' · ' + s.kernel;

    /* memory */
    const memPct = s.mem.total ? Math.round(s.mem.used / s.mem.total * 100) : 0;
    R.mem.v.textContent = String(memPct);
    R.memBar.firstChild.style.width = memPct + '%';
    R.memBar.className = 'bar tall' + (memPct > 88 ? ' warn' : '');
    R.memUsed.v.textContent = F.fmtBytes(s.mem.used);
    R.memFree.v.textContent = F.fmtBytes(s.mem.free);
    R.memTotal.v.textContent = F.fmtBytes(s.mem.total);

    /* storage */
    const diskPct = s.disk && s.disk.total ? Math.round(s.disk.used / s.disk.total * 100) : 0;
    R.disk.v.textContent = s.disk && s.disk.total ? String(diskPct) : '—';
    R.diskBar.firstChild.style.width = diskPct + '%';
    R.diskBar.className = 'bar tall' + (diskPct > 90 ? ' warn' : '');
    R.diskUsed.v.textContent = s.disk && s.disk.total ? F.fmtBytes(s.disk.used) : '—';
    R.diskFree.v.textContent = s.disk && s.disk.total ? F.fmtBytes(s.disk.free) : '—';
    R.diskTotal.v.textContent = s.disk && s.disk.total ? F.fmtBytes(s.disk.total) : '—';

    /* thermal */
    if (s.temp == null) { R.temp.textContent = 'N/A'; R.tempUnit.style.display = 'none'; R.tempNote.textContent = 'NO THERMAL ZONE REPORTED'; }
    else {
      R.tempUnit.style.display = '';
      R.temp.textContent = s.temp > 100 ? s.temp.toFixed(0) : s.temp.toFixed(1);
      R.tempNote.textContent = s.temp >= 80 ? 'ELEVATED — CHECK COOLING' : (s.temp >= 65 ? 'WARM — MONITOR' : 'WITHIN NOMINAL RANGE');
      R.tempNote.className = 'sm-note' + (s.temp >= 80 ? ' hot' : '');
    }

    /* uptime */
    R.uptime.textContent = F.fmtDuration(s.uptime);
    const bootedAt = new Date(Date.now() - s.uptime * 1000);
    R.booted.textContent = 'BOOTED ' + F.dateStr(bootedAt) + ' ' + F.hmStr(bootedAt);

    /* system */
    clear(R.sysBox);
    const rows = [
      ['HOST', s.host], ['PLATFORM', s.platform], ['KERNEL', s.kernel], ['ARCH', s.arch], ['CORES', String(s.cores)],
      ['NODE', (s.versions && s.versions.node) || '—'], ['ELECTRON', (s.versions && s.versions.electron) || '—'],
      ['APP', (s.versions && s.versions.app) || '—'], ['TELEMETRY', s.simulated ? 'SIMULATED (BROWSER)' : 'LIVE (ELECTRON BRIDGE)']
    ];
    rows.forEach(function (r) {
      R.sysBox.appendChild(el('div', { class: 'kv' }, el('span', { class: 'kk', text: r[0] }), el('span', { class: 'vv', text: String(r[1]) })));
    });

    /* processes */
    clear(R.procBox);
    const tbl = el('table', { class: 'tbl sm-proctbl' },
      el('thead', {}, el('tr', {}, el('th', { text: 'PID' }), el('th', { text: 'USER' }), el('th', { class: 'num', text: 'CPU%' }), el('th', { class: 'num', text: 'MEM%' }), el('th', { text: 'COMMAND' })))
    );
    const tb = el('tbody');
    (s.processes || []).forEach(function (pr) {
      tb.appendChild(el('tr', { class: pr.cpu > 50 ? 'hot' : '' },
        el('td', { class: 'num', text: String(pr.pid) }),
        el('td', { text: String(pr.user || '') }),
        el('td', { class: 'num', text: (Number(pr.cpu) || 0).toFixed(1) }),
        el('td', { class: 'num', text: (Number(pr.mem) || 0).toFixed(1) }),
        el('td', { class: 'mono', text: String(pr.comm || '') })
      ));
    });
    if (!(s.processes || []).length) tb.appendChild(el('tr', {}, el('td', { attrs: { colspan: '5' }, class: 'muted', text: 'NO PROCESS TABLE AVAILABLE' })));
    tbl.appendChild(tb);
    R.procBox.appendChild(tbl);
  }

  function refresh() {
    if (busy) return;
    busy = true;
    AOSBridge.sys().then(function (s) {
      busy = false;
      renderSys(s);
    }).catch(function (e) {
      busy = false;
      R.updated.textContent = 'TELEMETRY ERROR — ' + (e && e.message ? e.message : e);
      R.updated.className = 'sm-updated err';
    });
  }

  function mount(root) {
    R.updated = el('span', { class: 'sm-updated', text: 'CONNECTING…' });
    R.modeTag = el('span', { class: 'tag ghost', text: '—' });
    const autoChk = el('input', { type: 'checkbox', props: { checked: true }, attrs: { 'aria-label': 'Auto refresh' } });
    autoChk.addEventListener('change', function () { auto = autoChk.checked; });
    const bar = el('div', { class: 'sm-toolbar' },
      el('span', { class: 'k', text: 'DIAGNOSTICS // TELEMETRY POLL 2 S' }),
      R.modeTag,
      el('span', { class: 'grow' }),
      R.updated,
      el('label', { class: 'row gap4 sm-auto' }, autoChk, el('span', { class: 'k', text: 'AUTO' })),
      el('button', { class: 'btn sm data2', type: 'button', text: 'REFRESH', on: { click: function () { refresh(); } } })
    );
    root.appendChild(bar);

    const grid = el('div', { class: 'sm-grid' });
    const colA = el('div', { class: 'sm-col' }, buildProcessor(), buildMemory());
    const colB = el('div', { class: 'sm-col' }, buildStorage(), buildThermal(), buildUptime(), buildSystem());
    const colC = el('div', { class: 'sm-col' }, buildProcesses());
    grid.append(colA, colB, colC);
    root.appendChild(grid);

    timer = setInterval(function () { if (auto) refresh(); }, 2000);
    refresh();
  }

  AOSTasks.register({
    id: 'sysmon', no: 13, name: 'SYS', glyph: '⌗', color: 'data-3',
    tagline: 'DIAGNOSTICS', title: 'SYS // DIAGNOSTICS',
    mount: mount,
    onShow: function () { refresh(); }
  });
})();
