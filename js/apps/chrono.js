/* CHRONO — CLOCK & TIMERS (task 06)
   Ship clock · world clocks (left), stopwatch · countdown timer (centre),
   month calendar (right). Two mount-time intervals gate on visibility and
   running state; stopwatch/timer are driven by performance.now(). */
(function () {
  'use strict';
  const { el, clear, toast } = AOSUI;
  const F = AOSFmt;

  const WORLD = [
    { label: 'UTC', tz: 'UTC' },
    { label: 'LOS ANGELES', tz: 'America/Los_Angeles' },
    { label: 'NEW YORK', tz: 'America/New_York' },
    { label: 'LONDON', tz: 'Europe/London' },
    { label: 'TOKYO', tz: 'Asia/Tokyo' }
  ];
  const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

  let R = {}, mounted = false;
  let sysData = null, sysAt = 0, clockTicks = 0, tzName = 'LOCAL';
  let swRunning = false, swStart = 0, swElapsed = 0, swLaps = [];
  let timerRunning = false, timerEndAt = 0, timerRemainMs = 0, timerTotalMs = 0;
  let calYear = 0, calMonth = 0;

  function panel(title, cls, right, grow) {
    const p = el('section', { class: 'panel ' + cls + (grow ? ' grow' : '') },
      el('header', { class: 'panel-h' },
        el('span', { text: title }),
        right ? el('span', { class: 'ph-r', text: right }) : null));
    const b = el('div', { class: 'panel-b' });
    p.appendChild(b);
    return { p: p, b: b };
  }
  function kv(parent, k, v) {
    const vv = el('span', { class: 'vv', text: v });
    parent.appendChild(el('div', { class: 'kv' }, el('span', { class: 'kk', text: k }), vv));
    return vv;
  }
  function button(text, cls, fn, title) {
    return el('button', { class: 'btn ' + cls, type: 'button', text: text, title: title || null, on: { click: fn } });
  }

  /* ── ship clock ─────────────────────────────────────────────────────────── */
  function buildClock() {
    const { p, b } = panel('SHIP CLOCK', 'frame', 'LOCAL');
    R.clockTime = el('div', { class: 'ch-clock-time', text: '--:--:--' });
    R.clockDate = el('div', { class: 'ch-clock-date', text: '—' });
    const meta = el('div', { class: 'ch-clock-meta' });
    R.stardate = kv(meta, 'STARDATE', '—');
    R.tz = kv(meta, 'TIME ZONE', tzName);
    R.uptime = kv(meta, 'UPTIME', '—');
    b.appendChild(R.clockTime); b.appendChild(R.clockDate); b.appendChild(meta);
    return p;
  }

  /* ── world clocks ───────────────────────────────────────────────────────── */
  function buildWorld() {
    const { p, b } = panel('WORLD CLOCKS', 'data2', 'FIVE ZONES');
    R.world = WORLD.map(function (w) {
      let fmt;
      try { fmt = new Intl.DateTimeFormat('en-GB', { timeZone: w.tz, hour: '2-digit', minute: '2-digit', hour12: false }); }
      catch (e) { fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }); }
      const v = el('span', { class: 'ch-world-time', text: '--:--' });
      b.appendChild(el('div', { class: 'ch-world-row' }, el('span', { class: 'k', text: w.label }), v));
      return { fmt: fmt, v: v };
    });
    b.appendChild(el('div', { class: 'hint ch-world-note', text: '24-HOUR · LOCAL ZONE REFRESH 1 HZ' }));
    return p;
  }

  /* ── stopwatch ──────────────────────────────────────────────────────────── */
  function fmtSW(ms) {
    ms = Math.max(0, Number(ms) || 0);
    return F.pad2(Math.floor(ms / 60000)) + ':' + F.pad2(Math.floor(ms / 1000) % 60) + '.' + F.pad2(Math.floor(ms / 10) % 100);
  }
  function swNow() { return swRunning ? swElapsed + (performance.now() - swStart) : swElapsed; }
  function updateSwDisplay() { if (R.swTime) R.swTime.textContent = fmtSW(swNow()); }
  function updateSwButtons() {
    if (!R.swToggle) return;
    R.swToggle.textContent = swRunning ? 'STOP' : 'START';
    R.swToggle.className = 'btn grow ' + (swRunning ? 'alert' : 'data3');
    R.swLap.disabled = !swRunning && swElapsed <= 0;
    R.swReset.disabled = !swRunning && swElapsed <= 0 && !swLaps.length;
  }
  function toggleSw() {
    if (swRunning) { swElapsed += performance.now() - swStart; swRunning = false; }
    else { swStart = performance.now(); swRunning = true; }
    updateSwButtons(); updateSwDisplay();
  }
  function lapSw() {
    const total = swNow();
    if (total <= 0) return;
    const prev = swLaps.length ? swLaps[swLaps.length - 1].total : 0;
    swLaps.push({ split: Math.max(0, total - prev), total: total });
    renderLaps(); updateSwButtons(); updateSwDisplay();
  }
  function resetSw() {
    swRunning = false; swElapsed = 0; swStart = 0; swLaps = [];
    renderLaps(); updateSwButtons(); updateSwDisplay();
  }
  function renderLaps() {
    if (!R.laps) return;
    clear(R.laps);
    if (!swLaps.length) { R.laps.appendChild(el('div', { class: 'ch-empty', text: 'NO LAPS RECORDED' })); return; }
    for (let i = swLaps.length - 1; i >= 0; i--) {
      const l = swLaps[i];
      R.laps.appendChild(el('div', { class: 'ch-lap' },
        el('span', { text: '#' + F.pad2(i + 1) }),
        el('span', { text: fmtSW(l.split) }),
        el('span', { text: fmtSW(l.total) })));
    }
  }
  function buildStopwatch() {
    const { p, b } = panel('STOPWATCH', 'data3', 'MM:SS.CC');
    R.swTime = el('div', { class: 'ch-sw-time', text: '00:00.00' });
    R.swToggle = button('START', 'data3 grow', toggleSw);
    R.swLap = button('LAP', 'ghost', lapSw);
    R.swReset = button('RESET', 'ghost', resetSw);
    b.appendChild(R.swTime);
    b.appendChild(el('div', { class: 'row gap6 ch-sw-btns' }, R.swToggle, R.swLap, R.swReset));
    b.appendChild(el('div', { class: 'ch-lap ch-lap-h' },
      el('span', { text: 'LAP' }), el('span', { text: 'SPLIT' }), el('span', { text: 'TOTAL' })));
    R.laps = el('div', { class: 'ch-laps' });
    b.appendChild(R.laps);
    return p;
  }

  /* ── countdown timer ────────────────────────────────────────────────────── */
  function fmtMMSS(ms) {
    const sec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    return F.pad2(Math.floor(sec / 60)) + ':' + F.pad2(sec % 60);
  }
  function readInputsMs() {
    const m = Math.max(0, Math.min(999, parseInt(R.timerMin && R.timerMin.value, 10) || 0));
    const s = Math.max(0, Math.min(59, parseInt(R.timerSec && R.timerSec.value, 10) || 0));
    return (m * 60 + s) * 1000;
  }
  function setTimerState(state) {
    if (!R.timerState) return;
    R.timerState.textContent = 'STATUS · ' + state;
    R.timerState.className = 'ch-timer-state' + (state === 'RUNNING' ? ' running' : state === 'COMPLETE' ? ' done' : '');
  }
  function updateTimerUI() {
    if (!R.timerRem) return;
    const rem = timerRunning ? Math.max(0, timerEndAt - performance.now()) : timerRemainMs;
    R.timerRem.textContent = fmtMMSS(rem);
    const pct = timerTotalMs > 0 ? Math.max(0, Math.min(100, (1 - rem / timerTotalMs) * 100)) : 0;
    R.timerBar.firstChild.style.width = pct.toFixed(1) + '%';
    R.timerBar.className = 'bar tall ch-timer-bar ' + (timerRunning && rem <= 10000 ? 'warn' : 'primary');
  }
  function updateTimerButtons() {
    if (!R.timerToggle) return;
    R.timerToggle.textContent = timerRunning ? 'PAUSE' : 'START';
    R.timerToggle.className = 'btn grow ' + (timerRunning ? 'alert' : 'primary');
    R.timerMin.disabled = timerRunning;
    R.timerSec.disabled = timerRunning;
  }
  function onTimerInput() {
    if (timerRunning) return;
    timerRemainMs = timerTotalMs = readInputsMs();
    updateTimerUI(); setTimerState('READY');
  }
  function startTimer() {
    if (timerRunning) return;
    if (timerRemainMs <= 0) timerRemainMs = timerTotalMs = readInputsMs();
    if (timerRemainMs <= 0) { toast('SET A TIMER DURATION', 'warn'); return; }
    if (timerTotalMs <= 0) timerTotalMs = timerRemainMs;
    timerEndAt = performance.now() + timerRemainMs;
    timerRunning = true;
    updateTimerButtons(); updateTimerUI(); setTimerState('RUNNING');
  }
  function pauseTimer() {
    if (!timerRunning) return;
    timerRemainMs = Math.max(0, timerEndAt - performance.now());
    timerRunning = false;
    updateTimerButtons(); updateTimerUI(); setTimerState(timerRemainMs > 0 ? 'PAUSED' : 'READY');
  }
  function toggleTimer() { if (timerRunning) pauseTimer(); else startTimer(); }
  function resetTimer() {
    timerRunning = false;
    timerRemainMs = timerTotalMs = readInputsMs();
    updateTimerButtons(); updateTimerUI(); setTimerState('READY');
  }
  function setPreset(mins) {
    timerRunning = false;
    R.timerMin.value = String(mins);
    R.timerSec.value = '0';
    timerRemainMs = timerTotalMs = mins * 60000;
    updateTimerButtons(); updateTimerUI(); setTimerState('READY');
  }
  function finishTimer() {
    timerRunning = false;
    timerRemainMs = 0;
    timerEndAt = 0;
    updateTimerButtons(); updateTimerUI(); setTimerState('COMPLETE');
    AOSAudio.alert();
    toast('TIMER COMPLETE', 'ok');
    AOSUI.log('TIMER COMPLETE', 'ok');
  }
  function tickFast() {
    if (swRunning) updateSwDisplay();
    if (!timerRunning) return;
    const rem = Math.max(0, timerEndAt - performance.now());
    if (rem <= 0) { finishTimer(); return; }
    R.timerRem.textContent = fmtMMSS(rem);
    const pct = timerTotalMs > 0 ? Math.max(0, Math.min(100, (1 - rem / timerTotalMs) * 100)) : 0;
    R.timerBar.firstChild.style.width = pct.toFixed(1) + '%';
    R.timerBar.className = 'bar tall ch-timer-bar ' + (rem <= 10000 ? 'warn' : 'primary');
  }
  function numInput(val, max, label) {
    return el('input', {
      class: 'inp sm ch-num', type: 'number', value: val,
      attrs: { min: '0', max: String(max), step: '1', 'aria-label': label },
      on: { input: onTimerInput, change: onTimerInput }
    });
  }
  function buildTimer() {
    const { p, b } = panel('TIMER', 'primary', 'COUNTDOWN');
    R.timerMin = numInput('5', 999, 'MINUTES');
    R.timerSec = numInput('0', 59, 'SECONDS');
    b.appendChild(el('div', { class: 'ch-timer-inputs' },
      el('label', { class: 'ch-field' }, el('span', { class: 'k', text: 'MIN' }), R.timerMin),
      el('label', { class: 'ch-field' }, el('span', { class: 'k', text: 'SEC' }), R.timerSec)));
    const presets = el('div', { class: 'ch-presets' });
    [1, 5, 10, 25].forEach(function (mins) {
      presets.appendChild(button(String(mins), 'xs ghost grow', function () { setPreset(mins); }, mins + ' MINUTE PRESET'));
    });
    b.appendChild(presets);
    R.timerRem = el('div', { class: 'ch-timer-rem', text: '05:00' });
    R.timerBar = el('div', { class: 'bar tall primary ch-timer-bar' }, el('i', { style: 'width:0%' }));
    R.timerToggle = button('START', 'primary grow', toggleTimer);
    R.timerReset = button('RESET', 'ghost', resetTimer);
    R.timerState = el('div', { class: 'ch-timer-state', text: 'STATUS · READY' });
    b.appendChild(R.timerRem); b.appendChild(R.timerBar);
    b.appendChild(el('div', { class: 'row gap6 ch-timer-btns' }, R.timerToggle, R.timerReset));
    b.appendChild(R.timerState);
    return p;
  }

  /* ── calendar ───────────────────────────────────────────────────────────── */
  function renderCalendar() {
    if (!R.calGrid) return;
    R.calTitle.textContent = MONTHS[calMonth] + ' ' + calYear;
    clear(R.calGrid);
    const now = new Date();
    const offset = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
    const days = new Date(calYear, calMonth + 1, 0).getDate();
    const cells = Math.ceil((offset + days) / 7) * 7;
    for (let i = 0; i < cells; i++) {
      const day = i - offset + 1;
      if (day < 1 || day > days) {
        R.calGrid.appendChild(el('div', { class: 'ch-cal-cell empty' }));
      } else {
        const today = day === now.getDate() && calMonth === now.getMonth() && calYear === now.getFullYear();
        R.calGrid.appendChild(el('div', {
          class: 'ch-cal-cell' + (today ? ' today' : ''), text: String(day),
          attrs: today ? { 'aria-current': 'date' } : null
        }));
      }
    }
  }
  function shiftMonth(delta) {
    const d = new Date(calYear, calMonth + delta, 1);
    calYear = d.getFullYear();
    calMonth = d.getMonth();
    renderCalendar();
  }
  function buildCalendar() {
    const { p, b } = panel('CALENDAR', 'frame2', 'MONTH VIEW', true);
    R.calTitle = el('span', { class: 'ch-cal-title', text: '—' });
    b.appendChild(el('div', { class: 'ch-cal-nav' },
      button('◀ PREV', 'xs ghost', function () { shiftMonth(-1); }, 'PREVIOUS MONTH'),
      R.calTitle,
      button('NEXT ▶', 'xs ghost', function () { shiftMonth(1); }, 'NEXT MONTH')));
    b.appendChild(el('div', { class: 'ch-cal-wd' }, DAYS.map(function (d) { return el('span', { text: d }); })));
    R.calGrid = el('div', { class: 'ch-cal-grid' });
    b.appendChild(R.calGrid);
    return p;
  }

  /* ── live clock + uptime ────────────────────────────────────────────────── */
  function renderWorld(d) {
    if (!R.world) return;
    R.world.forEach(function (w) {
      let s = '--:--';
      try { s = w.fmt.format(d).replace(/^24/, '00'); } catch (e) {}
      w.v.textContent = s;
    });
  }
  function refreshSys() {
    AOSBridge.sys().then(function (s) {
      sysData = s;
      sysAt = Date.now();
      if (R.uptime) R.uptime.textContent = F.fmtDuration(s.uptime);
    }).catch(function () {});
  }
  function tickClock(force) {
    if (!R.root || (!force && !R.root.classList.contains('active'))) return;
    const d = new Date();
    if (R.clockTime) R.clockTime.textContent = F.timeStr(d);
    if (R.clockDate) R.clockDate.textContent = F.dateStr(d);
    if (R.stardate) R.stardate.textContent = F.stardate(d).toFixed(1);
    if (R.tz) R.tz.textContent = tzName;
    renderWorld(d);
    clockTicks++;
    if (sysData) {
      if (R.uptime) R.uptime.textContent = F.fmtDuration(sysData.uptime + (Date.now() - sysAt) / 1000);
      if (clockTicks % 20 === 0) refreshSys();
    } else if (clockTicks % 5 === 0) {
      refreshSys();
    }
  }

  /* ── mount / show ───────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = { root: root };
    try { tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'LOCAL'; } catch (e) {}
    const now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();

    root.appendChild(el('div', { class: 'ch-col' }, buildClock(), buildWorld()));
    root.appendChild(el('div', { class: 'ch-col' }, buildStopwatch(), buildTimer()));
    root.appendChild(el('div', { class: 'ch-col' }, buildCalendar()));

    renderLaps(); renderCalendar();
    updateSwDisplay(); updateSwButtons();
    timerRemainMs = timerTotalMs = readInputsMs();
    updateTimerUI(); updateTimerButtons(); setTimerState('READY');
    tickClock(true); refreshSys();

    /* visibility-gated clock + 50 ms stopwatch/timer loop */
    setInterval(function () { tickClock(false); }, 1000);
    setInterval(tickFast, 50);
  }

  function onShow() {
    if (!R.root) return;
    tickClock(true); refreshSys(); renderCalendar();
    updateSwDisplay(); updateSwButtons(); updateTimerUI(); updateTimerButtons();
  }

  AOSTasks.register({
    id: 'chrono', no: 6, name: 'CHRONO', glyph: '◷', color: 'data-3',
    tagline: 'CLOCK & TIMERS', title: 'CHRONO // CLOCK & TIMERS',
    mount: mount, onShow: onShow
  });
})();
