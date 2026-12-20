/* CONF — CONFIGURATION (task 14)
   APPEARANCE (24 palettes) · SYSTEM (left) · SOUND · IDENTITY · AGENT LINKS (right). */
(function () {
  'use strict';
  const { el, clear, toast } = AOSUI;
  const F = AOSFmt, Store = AOSStore, Pal = AOSPalettes;
  let R = {}, draft = null, mounted = false;

  function panel(title, cls, right) {
    const r = el('span', { class: 'ph-r', text: right || '' });
    const p = el('section', { class: 'panel ' + cls }, el('header', { class: 'panel-h' }, el('span', { text: title }), r));
    const b = el('div', { class: 'panel-b' });
    p.appendChild(b);
    return { p: p, b: b, r: r };
  }
  function kv(k, v, cls) {
    return el('div', { class: 'kv' }, el('span', { class: 'kk', text: k }),
      el('span', { class: 'vv' + (cls ? ' ' + cls : ''), text: v == null ? '—' : String(v) }));
  }
  function prefs() { return Store.get('prefs', {}) || {}; }
  function savePrefs(patch) {
    const p = Object.assign({}, prefs(), patch);
    Store.set('prefs', p);
    Store.emit('prefs:change', p);
    if (window.AOSAudio && AOSAudio.refreshVolume) AOSAudio.refreshVolume();
    return p;
  }
  function clampVol(v) {
    if (v == null) return 70;
    const n = Number(v);
    return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 70;
  }

  /* ── APPEARANCE ─────────────────────────────────────────────────────────── */
  function palCard(p) {
    const tag = el('span', { class: 'tag pal-tag', text: 'ACTIVE' });
    tag.hidden = true;
    const btn = el('button', {
      class: 'pal', type: 'button', title: p.name + ' — ' + p.note,
      attrs: { 'data-lcars-palette': p.id, 'aria-pressed': 'false' },
      on: { click: function () { AOSTheme.set(p.id); } }
    },
      el('span', { class: 'pal-chips', attrs: { 'aria-hidden': 'true' } },
        ['frame', 'primary', 'data', 'nav', 'alert'].map(function (k) { return el('i', { style: 'background:var(--lcars-' + k + ')' }); })),
      el('span', { class: 'pal-name', text: p.name }),
      el('span', { class: 'pal-meta' },
        el('span', { class: 'pal-era', text: p.group === '2027' ? 'LCARS 2027' : 'CANON ' + p.era }), tag));
    return { btn: btn, tag: tag, id: p.id };
  }
  function buildAppearance() {
    const pnl = panel('APPEARANCE', 'primary', '24 PALETTES');
    const b = pnl.b, now = AOSTheme.current();
    R.themeName = el('div', { class: 'st-theme-name', text: now.name });
    R.themeMeta = el('div', { class: 'st-theme-meta', text: now.label + ' · ' + (now.index + 1) + ' / ' + now.total });
    b.appendChild(el('div', { class: 'st-theme-now' }, R.themeName, R.themeMeta));
    b.appendChild(el('div', { class: 'st-cycle-row' },
      el('button', { class: 'btn sm primary', type: 'button', text: 'CYCLE THEME ⟳', on: { click: function () { AOSTheme.cycle(1); } } }),
      el('span', { class: 'hint', text: 'T · CLICK ELBOW' })));
    R.pals = [];
    function group(title, list) {
      b.appendChild(el('div', { class: 'st-group-h' }, el('span', { text: title }), el('b', { text: String(list.length) })));
      const grid = el('div', { class: 'pal-grid' });
      list.forEach(function (pal) { const card = palCard(pal); R.pals.push(card); grid.appendChild(card.btn); });
      b.appendChild(grid);
    }
    const all = Pal.list || [];
    group('STANDARD · CANON LCARS', Pal.standard || all.filter(function (p) { return p.group !== '2027'; }));
    group('LCARS 2027', Pal.modern || all.filter(function (p) { return p.group === '2027'; }));
    syncTheme();
    return pnl.p;
  }
  function syncTheme() {
    const t = AOSTheme.current();
    if (R.themeName) R.themeName.textContent = t.name;
    if (R.themeMeta) R.themeMeta.textContent = t.label + ' · ' + (t.index + 1) + ' / ' + t.total;
    (R.pals || []).forEach(function (item) {
      const on = item.id === t.id;
      item.btn.classList.toggle('sel', on);
      item.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      item.tag.hidden = !on;
    });
  }

  /* ── SOUND ──────────────────────────────────────────────────────────────── */
  function buildSound() {
    const pnl = panel('SOUND', 'nav2', 'AUDIO PREFS');
    const b = pnl.b, pf = prefs(), vol = clampVol(pf.volume);
    R.mute = el('input', { type: 'checkbox', props: { checked: pf.muted === true },
      on: { change: function (e) { savePrefs({ muted: e.target.checked }); syncSoundLabel(); } } });
    R.vol = el('input', { type: 'range', attrs: { min: '0', max: '100', step: '1', 'aria-label': 'Volume' }, props: { value: vol },
      on: { input: function (e) { savePrefs({ volume: Number(e.target.value) || 0 }); syncSoundLabel(); } } });
    R.volVal = el('span', { class: 'st-vol-val', text: vol + '%' });
    b.appendChild(el('div', { class: 'st-sound' },
      el('label', { class: 'st-chk' }, R.mute, el('span', { text: 'MUTE' })),
      el('div', { class: 'st-vol-row' }, el('span', { class: 'k', text: 'VOLUME' }), R.vol, R.volVal),
      el('div', { class: 'row gap6' },
        el('button', { class: 'btn sm data grow', type: 'button', text: 'TEST CHIRP', on: { click: function () { AOSAudio.beep(1760, 0.08, 'sine'); } } }),
        el('button', { class: 'btn sm alert grow', type: 'button', text: 'TEST KLAXON', on: { click: function () { AOSAudio.klaxon(0.9); } } })),
      el('div', { class: 'hint', text: 'BROWSER AUDIO STARTS AFTER THE FIRST CLICK · VOLUME AND MUTE APPLY LIVE' })));
    syncSoundLabel();
    return pnl.p;
  }
  function syncSoundLabel() {
    if (!R.volVal) return;
    const muted = R.mute && R.mute.checked;
    const v = R.vol ? Math.round(Number(R.vol.value) || 0) : 0;
    R.volVal.textContent = muted ? 'MUTED' : v + '%';
  }

  /* ── IDENTITY ───────────────────────────────────────────────────────────── */
  function buildIdentity() {
    const pnl = panel('IDENTITY', 'data', 'CAPTAIN · SHIP');
    const b = pnl.b, pf = prefs();
    R.nameInp = el('input', { class: 'inp', type: 'text', value: pf.name || 'CAPTAIN', maxlength: '32', placeholder: 'CAPTAIN',
      spellcheck: 'false', autocomplete: 'off', attrs: { 'aria-label': 'Captain name' } });
    R.shipInp = el('input', { class: 'inp', type: 'text', value: pf.ship || 'CASTALIA', maxlength: '32', placeholder: 'CASTALIA',
      spellcheck: 'false', autocomplete: 'off', attrs: { 'aria-label': 'Ship name' } });
    b.appendChild(el('div', { class: 'st-ident' },
      el('label', { class: 'st-field' }, el('span', { class: 'k', text: 'CAPTAIN NAME' }), R.nameInp),
      el('label', { class: 'st-field' }, el('span', { class: 'k', text: 'SHIP NAME' }), R.shipInp)));
    b.appendChild(el('div', { class: 'row gap6', style: 'margin-top:8px' },
      el('button', { class: 'btn sm primary', type: 'button', text: 'SAVE', on: { click: saveIdentity } }),
      el('span', { class: 'hint', text: 'STORED IN LOCAL PREFS' })));
    return pnl.p;
  }
  function saveIdentity() {
    const name = String(R.nameInp.value || '').trim().toUpperCase() || 'CAPTAIN';
    const ship = String(R.shipInp.value || '').trim().toUpperCase() || 'CASTALIA';
    R.nameInp.value = name; R.shipInp.value = ship;
    savePrefs({ name: name, ship: ship });
    toast('IDENTITY SAVED · ' + name + ' · ' + ship, 'ok');
    AOSUI.log('CONF · IDENTITY SAVED — CAPTAIN ' + name + ' · SHIP ' + ship, 'ok');
  }

  /* ── AGENT LINKS (working copy) ─────────────────────────────────────────── */
  function buildAgentLinks() {
    const pnl = panel('AGENT LINKS', 'data2', '');
    R.linksCount = pnl.r;
    const b = pnl.b;
    b.appendChild(el('div', { class: 'row gap6 al-bar' },
      el('button', { class: 'btn sm data3', type: 'button', text: '+ ADD LINK', on: { click: addLink } }),
      el('span', { class: 'hint grow', text: 'WORKING COPY · SAVE TO APPLY' }),
      el('button', { class: 'btn sm primary', type: 'button', text: 'SAVE LINKS', on: { click: saveLinks } })));
    R.linksBox = el('div');
    b.appendChild(R.linksBox);
    rebuildDraft();
    renderLinksEditor();
    return pnl.p;
  }
  function rebuildDraft() {
    draft = {
      activeId: AOSLinks.activeId(),
      links: AOSLinks.list().map(function (l) {
        return {
          id: l.id, name: l.name || '', kind: l.kind || 'openai', url: l.url || '',
          model: l.model || '', ctx: Number(l.ctx) || 8192, key: l.key || '', enabled: l.enabled !== false
        };
      })
    };
  }
  function describeStatus(st) {
    st = st || {};
    if (st.state === 'checking') return { text: 'CHECKING…', cls: 'warn', dot: 'warn lcars-blink' };
    if (st.state === 'online') return { text: st.ms ? 'ONLINE · ' + st.ms + ' MS' : 'ONLINE', cls: 'ok', dot: 'ok' };
    if (st.state === 'auth') return { text: F.truncate(st.error || 'AUTH REQUIRED', 34), cls: 'bad', dot: 'warn' };
    if (st.state === 'offline') return { text: F.truncate('OFFLINE' + (st.error ? ' · ' + st.error : ''), 44), cls: 'bad', dot: 'bad' };
    return { text: 'NOT TESTED', cls: 'muted', dot: '' };
  }
  function applyStatus(id, st) {
    const rec = R.linkRows && R.linkRows[id];
    if (!rec) return;
    const d = describeStatus(st);
    rec.stat.textContent = d.text;
    rec.stat.className = 'al-stat-t ' + d.cls;
    rec.dot.className = 'dot ' + d.dot;
  }
  function refreshLinkStatuses() {
    (draft ? draft.links : []).forEach(function (l) { applyStatus(l.id, AOSLinks.status(l.id)); });
  }
  function lbl(k, child) { return el('label', { class: 'al-f' }, el('span', { class: 'k', text: k }), child); }
  function linkInput(link, field, o) {
    o = o || {};
    return el('input', {
      class: 'inp sm', type: o.type || 'text',
      value: o.value != null ? o.value : (link[field] == null ? '' : link[field]),
      placeholder: o.placeholder || '', spellcheck: 'false', autocomplete: 'off',
      attrs: Object.assign({ 'aria-label': o.aria || field }, o.attrs || {}),
      on: { input: function (e) {
        if (o.type === 'number') { const n = parseInt(e.target.value, 10); link[field] = isNaN(n) ? 0 : n; }
        else link[field] = e.target.value;
      } }
    });
  }
  function linkRow(link) {
    const offline = link.kind === 'offline';
    const row = el('div', { class: 'al-link' + (draft.activeId === link.id ? ' active' : '') });
    const rec = R.linkRows[link.id] = { row: row };
    rec.name = el('input', { class: 'inp sm al-name', type: 'text', value: link.name, placeholder: 'LINK NAME', spellcheck: 'false', autocomplete: 'off',
      attrs: { 'aria-label': 'Link name' }, props: { disabled: offline }, on: { input: function (e) { link.name = e.target.value; } } });
    const radio = el('input', { type: 'radio', attrs: { name: 'aosActiveLink', value: link.id, 'aria-label': 'Make active' },
      props: { checked: draft.activeId === link.id }, on: { change: function () { draft.activeId = link.id; markActive(); } } });
    row.appendChild(el('div', { class: 'al-head' },
      rec.name,
      el('label', { class: 'al-radio', title: 'USE AS THE ACTIVE AGENT LINK' }, radio, el('span', { text: 'ACTIVE' })),
      offline ? el('span', { class: 'tag ghost', text: 'BUILT-IN' })
        : el('button', { class: 'btn xs ghost', type: 'button', text: 'DELETE', on: { click: function () { deleteLink(link); } } })));

    const sel = el('select', { class: 'sel sm', attrs: { 'aria-label': 'Link kind' }, on: { change: function (e) { setKind(link, e.target.value); } } },
      el('option', { value: 'openai', text: 'OPENAI' }), el('option', { value: 'ollama', text: 'OLLAMA' }), el('option', { value: 'offline', text: 'OFFLINE' }));
    sel.value = link.kind;

    if (offline) {
      row.appendChild(el('div', { class: 'al-grid al-grid-one' }, lbl('KIND', sel)));
      row.appendChild(el('div', { class: 'al-note', text: "BUILT-IN SHIP'S COMPUTER · MODEL LCARS-LOCAL · NO NETWORK REQUIRED" }));
    } else {
      row.appendChild(el('div', { class: 'al-grid' },
        lbl('KIND', sel),
        lbl('MODEL', linkInput(link, 'model', { placeholder: 'MODEL' })),
        el('label', { class: 'al-f al-span' }, el('span', { class: 'k', text: 'URL' }),
          linkInput(link, 'url', { placeholder: 'HTTP://127.0.0.1:8000/V1', aria: 'Endpoint URL' })),
        lbl('CONTEXT', linkInput(link, 'ctx', { type: 'number', value: String(link.ctx), aria: 'Context window', attrs: { min: '0', step: '256' } })),
        lbl('API KEY', linkInput(link, 'key', { type: 'password', placeholder: 'OPTIONAL', aria: 'API key' }))));
    }

    const chk = el('input', { type: 'checkbox', props: { checked: link.enabled !== false, disabled: offline },
      on: { change: function (e) { link.enabled = e.target.checked; } } });
    const dot = el('span', { class: 'dot' });
    const stat = el('span', { class: 'al-stat-t', text: 'NOT TESTED' });
    rec.dot = dot; rec.stat = stat;
    row.appendChild(el('div', { class: 'al-foot' },
      el('label', { class: 'st-chk' }, chk, el('span', { text: 'ENABLED' })),
      el('button', { class: 'btn xs data2', type: 'button', text: 'PING', on: { click: function () { pingLink(link); } } }),
      el('span', { class: 'al-stat' }, dot, stat)));
    applyStatus(link.id, AOSLinks.status(link.id));
    return row;
  }
  function renderLinksEditor() {
    if (!R.linksBox || !draft) return;
    clear(R.linksBox);
    R.linkRows = {};
    if (!draft.links.length) R.linksBox.appendChild(el('div', { class: 'hint', text: 'NO AGENT LINKS — ADD ONE TO CONTINUE' }));
    draft.links.forEach(function (link) { R.linksBox.appendChild(linkRow(link)); });
    if (R.linksCount) R.linksCount.textContent = draft.links.length + (draft.links.length === 1 ? ' LINK' : ' LINKS');
  }
  function markActive() {
    (draft ? draft.links : []).forEach(function (l) {
      const rec = R.linkRows && R.linkRows[l.id];
      if (rec) rec.row.classList.toggle('active', l.id === draft.activeId);
    });
  }
  function setKind(link, kind) {
    link.kind = kind;
    if (kind === 'offline') { link.url = ''; link.key = ''; link.enabled = true; }
    renderLinksEditor();
  }
  function pingLink(link) {
    applyStatus(link.id, { state: 'checking' });
    AOSLinks.ping({
      id: link.id, name: link.name, kind: link.kind, url: link.url, model: link.model,
      ctx: link.ctx, key: link.key, enabled: link.enabled
    }).then(function (st) { applyStatus(link.id, st); })
      .catch(function (e) { applyStatus(link.id, { state: 'offline', error: e && e.message ? e.message : 'ERROR' }); });
  }
  function deleteLink(link) {
    AOSUI.confirm('DELETE LINK', 'REMOVE "' + String(link.name || link.id).toUpperCase() + '" FROM THE WORKING COPY? SAVE LINKS TO APPLY.', 'DELETE')
      .then(function (ok) {
        if (!ok) return;
        draft.links = draft.links.filter(function (l) { return l.id !== link.id; });
        if (draft.activeId === link.id) {
          const next = draft.links.find(function (l) { return l.enabled; }) || draft.links[0];
          draft.activeId = next ? next.id : '';
        }
        renderLinksEditor();
        toast('LINK REMOVED — SAVE LINKS TO APPLY');
      });
  }
  function addLink() {
    let id = 'link-' + Date.now().toString(36);
    while (draft.links.some(function (l) { return l.id === id; })) id = 'link-' + Date.now().toString(36) + 'x';
    draft.links.push({ id: id, name: 'New Link', kind: 'openai', url: 'http://127.0.0.1:8000/v1', model: '', ctx: 8192, key: '', enabled: true });
    renderLinksEditor();
    const rec = R.linkRows[id];
    if (rec) {
      if (rec.row.scrollIntoView) rec.row.scrollIntoView({ block: 'nearest' });
      if (rec.name && rec.name.focus) { rec.name.focus(); if (rec.name.select) rec.name.select(); }
    }
  }
  function cleanLink(l) {
    const kind = l.kind === 'ollama' || l.kind === 'offline' ? l.kind : 'openai';
    return {
      id: l.id, name: String(l.name || '').trim() || 'UNNAMED LINK', kind: kind,
      url: kind === 'offline' ? '' : String(l.url || '').trim(), model: String(l.model || '').trim(),
      ctx: Number(l.ctx) > 0 ? Math.floor(Number(l.ctx)) : 8192,
      key: kind === 'openai' ? String(l.key || '') : '', enabled: kind === 'offline' ? true : l.enabled !== false
    };
  }
  function saveLinks() {
    const n = draft.links.length;
    AOSLinks.saveAll(draft.links.map(cleanLink), draft.activeId);
    toast('AGENT LINKS SAVED', 'ok');
    AOSUI.log('CONF · AGENT LINKS SAVED — ' + n + ' LINKS', 'ok');
    rebuildDraft();
    renderLinksEditor();
    AOSLinks.pingAll().then(function () { refreshLinkStatuses(); }).catch(function () {});
  }

  /* ── SYSTEM ─────────────────────────────────────────────────────────────── */
  function buildSystem() {
    const pnl = panel('SYSTEM', 'nav', 'BRIDGE');
    const b = pnl.b;
    R.sysKv = el('div', { class: 'st-kv' });
    b.appendChild(R.sysKv);
    b.appendChild(el('div', { class: 'st-actions' },
      el('button', { class: 'btn sm data3', type: 'button', text: 'FULLSCREEN', on: { click: function () { try { const r = AOSBridge.toggleFullscreen(); if (r && r.catch) r.catch(function () {}); } catch (e) {} } } }),
      el('button', { class: 'btn sm data', type: 'button', text: 'EXPORT STATE', on: { click: exportState } }),
      el('button', { class: 'btn sm alert', type: 'button', text: 'RESET LOCAL DATA', on: { click: resetData } })));
    b.appendChild(el('div', { class: 'st-note', text: AOSBridge.simulated
      ? 'BROWSER BUILD — TELEMETRY AND VFS ARE SIMULATED. LAUNCH THE ELECTRON DESKTOP BUILD FOR REAL DISK, SHELL AND SYSTEM TELEMETRY.'
      : 'ELECTRON BUILD — REAL FILESYSTEM, SHELL AND SYSTEM TELEMETRY.' }));
    refreshSystem();
    return pnl.p;
  }
  function refreshSystem() {
    if (!R.sysKv) return;
    clear(R.sysKv);
    const info = AOSBridge.info || {}, ver = info.versions || {};
    const sim = info.simulated != null ? !!info.simulated : !!AOSBridge.simulated;
    const rows = [
      ['APP', info.app || 'agentic-os-v1'], ['VERSION', info.version || ver.app || '1.0.0'],
      ['PLATFORM', info.platform || '—'], ['HOST', info.host || '—'], ['USER', info.user || '—'],
      ['HOME', info.home || '~'], ['ARCH', info.arch || '—'], ['NODE', ver.node || '—'], ['ELECTRON', ver.electron || '—']
    ];
    rows.forEach(function (r) { R.sysKv.appendChild(kv(r[0], r[1])); });
    R.sysKv.appendChild(kv('TELEMETRY', sim ? 'SIMULATED' : 'LIVE', sim ? 'warn' : 'ok'));
  }
  function exportState() {
    try {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k.indexOf('aos.') !== 0) continue;
        const raw = localStorage.getItem(k);
        try { out[k] = JSON.parse(raw); } catch (e) { out[k] = raw; }
      }
      const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: 'agentic-os-state.json' });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
      const n = Object.keys(out).length;
      toast('STATE EXPORTED · ' + n + ' KEYS', 'ok');
      AOSUI.log('CONF · STATE EXPORTED — ' + n + ' KEYS', 'ok');
    } catch (e) {
      toast('EXPORT FAILED — ' + (e && e.message ? e.message : 'ERROR'), 'alert');
    }
  }
  function resetData() {
    AOSUI.confirm('RESET LOCAL DATA', 'ERASE ALL LOCAL AGENTIC OS DATA — PREFS, AGENT LINKS, PALETTE, SESSIONS AND WORKSPACE FILES — THEN RELOAD?', 'RESET')
      .then(function (ok) {
        if (!ok) return;
        try {
          const keys = [];
          for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('aos.') === 0) keys.push(k); }
          keys.forEach(function (k) { localStorage.removeItem(k); });
        } catch (e) {}
        location.reload();
      });
  }

  /* ── mount / show ───────────────────────────────────────────────────────── */
  function syncPrefsSound() {
    const pf = prefs();
    if (R.vol && document.activeElement !== R.vol) R.vol.value = String(clampVol(pf.volume));
    if (R.mute && document.activeElement !== R.mute) R.mute.checked = pf.muted === true;
    syncSoundLabel();
  }
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};
    const colA = el('div', { class: 'st-col a' }, buildAppearance(), buildSystem());
    const colB = el('div', { class: 'st-col b' }, buildSound(), buildIdentity(), buildAgentLinks());
    root.appendChild(colA);
    root.appendChild(colB);
    Store.on('theme:change', syncTheme);
    Store.on('link:status', function (d) { if (d && d.id) applyStatus(d.id, d.status); });
    Store.on('links:change', function () { refreshLinkStatuses(); });
    Store.on('prefs:change', syncPrefsSound);
  }
  function onShow() {
    if (!mounted) return;
    syncTheme();
    refreshSystem();
    const pf = prefs();
    if (R.nameInp) R.nameInp.value = pf.name || 'CAPTAIN';
    if (R.shipInp) R.shipInp.value = pf.ship || 'CASTALIA';
    syncPrefsSound();
    rebuildDraft();
    renderLinksEditor();
  }

  AOSTasks.register({
    id: 'settings', no: 14, name: 'CONF', glyph: '⚙', color: 'nav-2',
    tagline: 'CONFIGURATION', title: 'CONF // CONFIGURATION',
    mount: mount, onShow: onShow
  });
})();
