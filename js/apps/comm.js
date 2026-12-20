/* COMM — AGENT CHANNEL (task 10)
   Left: active agent link + channel sessions. Right: the live transcript —
   agent:delta streams into a provisional COMPUTER bubble, then agent:message
   re-renders from AOSRuntime so tool cards, offline/error flags stay exact. */
(function () {
  'use strict';
  const { el, clear, toast, confirm } = AOSUI;
  const F = AOSFmt;
  const Store = AOSStore;

  const QUICK = ['STATUS REPORT', 'LIST HOME', 'OPEN LOG', 'RUN SHIFT BRIEFING', 'THEME NEXT'];
  const STATE_LABEL = { idle: 'IDLE', thinking: 'THINKING', streaming: 'STREAMING', tool: 'TOOL' };

  let R = {};
  let mounted = false;
  let provisional = null;          /* { node, textEl, buf } while streaming */

  function scrollBottom() { if (R.scroll) R.scroll.scrollTop = R.scroll.scrollHeight; }
  function busy() { return AOSRuntime.state() !== 'idle'; }

  /* ── link line ──────────────────────────────────────────────────────────── */
  function linkStateText(link, st) {
    const s = st && st.state ? st.state : 'unknown';
    if (s === 'unknown') return link.kind === 'offline' ? 'LOCAL' : 'UNKNOWN';
    if (s === 'online') return 'ONLINE' + (st.ms ? ' · ' + st.ms + ' MS' : '');
    return s.toUpperCase() + (st && st.error ? ' · ' + String(st.error).toUpperCase() : '');
  }
  function linkDotClass(link, st) {
    const s = st && st.state ? st.state : 'unknown';
    if (s === 'online') return 'ok';
    if (s === 'checking') return 'warn lcars-blink';
    if (s === 'offline' || s === 'auth') return 'bad';
    return link.kind === 'offline' ? 'ok' : '';
  }
  function renderLink() {
    if (!R.linkBtn) return;
    const link = AOSLinks.active();
    const st = AOSLinks.status(link.id) || { state: 'unknown' };
    clear(R.linkBtn);
    R.linkBtn.appendChild(el('span', { class: 'dot ' + linkDotClass(link, st), title: st.state || 'unknown' }));
    R.linkBtn.appendChild(el('div', { class: 'cm-link-b' },
      el('span', { class: 'cm-link-n', text: link.name }),
      el('span', { class: 'cm-link-m', text: (link.kind === 'offline' ? 'OFFLINE' : String(link.kind).toUpperCase()) + ' · ' + (link.model || 'NO MODEL') })
    ));
    R.linkBtn.title = 'OPEN CONF — ' + link.name + ' · ' + linkStateText(link, st);
    if (R.linkHint) R.linkHint.textContent = 'LINK ' + link.name.toUpperCase() + ' · ' + linkStateText(link, st);
    if (R.composeHint) R.composeHint.textContent = 'ENTER TO SEND · SHIFT+ENTER NEWLINE · LINK: ' + link.name.toUpperCase();
  }

  /* ── channel rail ───────────────────────────────────────────────────────── */
  function renderSessions() {
    if (!R.sessions) return;
    const cur = AOSRuntime.currentSession();
    const list = AOSRuntime.sessions();
    clear(R.sessions);
    list.forEach(function (s, i) {
      const n = s.count || 0;
      R.sessions.appendChild(el('button', {
        class: 'cm-sess' + (s.id === cur.id ? ' sel' : ''), type: 'button', title: s.title || '',
        on: { click: function () { AOSRuntime.selectSession(s.id); } }
      },
        el('span', { class: 'cm-sess-no', text: F.pad2(i + 1) }),
        el('span', { class: 'cm-sess-b' },
          el('span', { class: 'cm-sess-t', text: s.title || 'SESSION' }),
          el('span', { class: 'cm-sess-s', text: n + (n === 1 ? ' MESSAGE' : ' MESSAGES') + ' · ' + F.relTime(s.updatedAt || s.createdAt) })
        )
      ));
    });
    if (R.del) R.del.hidden = list.length <= 1;
  }
  function newChannel() {
    AOSRuntime.newSession();
    toast('NEW CHANNEL OPEN', 'ok');
    if (R.input) { try { R.input.focus(); } catch (e) {} }
  }
  function clearChannel() {
    const s = AOSRuntime.currentSession();
    const n = (s.messages || []).filter(function (m) { return !m.hidden; }).length;
    confirm('CLEAR CHANNEL', 'Clear the transcript of "' + s.title + '"' + (n ? ' · ' + n + ' message' + (n === 1 ? '' : 's') : '') + '?', 'CLEAR').then(function (ok) {
      if (!ok) return;
      AOSRuntime.clearSession();
      AOSUI.log('COMM — CHANNEL CLEARED');
      toast('CHANNEL CLEARED', 'ok');
    });
  }
  function deleteChannel() {
    const list = AOSRuntime.sessions();
    if (list.length <= 1) return;
    const s = AOSRuntime.currentSession();
    confirm('DELETE CHANNEL', 'Delete "' + s.title + '" and its transcript?', 'DELETE').then(function (ok) {
      if (!ok) return;
      AOSRuntime.deleteSession(s.id);
      AOSUI.log('COMM — CHANNEL DELETED');
      toast('CHANNEL DELETED', 'ok');
    });
  }
  function onChannelChange() {
    removeProvisional();
    renderSessions();
    renderTranscript();
    renderState();
  }

  /* ── transcript ─────────────────────────────────────────────────────────── */
  function toolCard(t) {
    const full = String(t && t.result != null ? t.result : '');
    const head = '⚙ ' + ((t && t.name) || 'tool') + ' · ' + (t && t.ok ? 'OK' : 'ERR') + ' · ' + (Number(t && t.ms) || 0) + ' ms';
    const node = el('div', { class: 'cm-tool' + (t && t.ok ? '' : ' bad'), title: head + (full ? '\n' + full : '') },
      el('div', { class: 'cm-tool-h', text: head })
    );
    const flat = full.replace(/\s+/g, ' ').trim();
    if (flat) node.appendChild(el('div', { class: 'cm-tool-r', text: F.truncate(flat, 140) }));
    return node;
  }
  function messageBlock(m) {
    const user = m.role === 'user';
    const label = user ? 'CAPTAIN' : ('COMPUTER' + (m.offline ? ' · OFFLINE' : ''));
    const node = el('div', {
      class: 'cm-msg ' + (user ? 'user' : 'assistant') + (m.error ? ' error' : '') + (m.interrupted ? ' interrupted' : '')
    },
      el('div', { class: 'cm-meta' },
        el('span', { class: 'cm-who', text: label }),
        el('time', { class: 'cm-time', text: F.hmStr(new Date(m.t || Date.now())) })
      ),
      el('div', { class: 'cm-text', text: String(m.content == null ? '' : m.content) })
    );
    if (!user && m.tools && m.tools.length) {
      const box = el('div', { class: 'cm-tools' });
      m.tools.forEach(function (t) { box.appendChild(toolCard(t)); });
      node.appendChild(box);
    }
    return node;
  }
  function emptyState() {
    return el('div', { class: 'cm-empty' },
      el('div', { class: 'cm-empty-t', text: 'AGENT CHANNEL OPEN' }),
      el('div', { class: 'cm-empty-s', text: "THE SHIP'S COMPUTER IS LISTENING" }),
      el('ul', { class: 'cm-empty-h' },
        el('li', { text: 'ASK A QUESTION OR PICK A PROMPT CHIP BELOW' }),
        el('li', { text: 'TOOL CALLS APPEAR AS COMPACT CARDS IN THE TRANSCRIPT' }),
        el('li', { text: 'REPLIES STREAM LIVE — ABORT STOPS GENERATION' })
      )
    );
  }
  function removeProvisional() {
    if (provisional && provisional.node && provisional.node.parentNode) provisional.node.parentNode.removeChild(provisional.node);
    provisional = null;
  }
  function renderTranscript() {
    if (!R.scroll) return;
    removeProvisional();
    clear(R.scroll);
    R.empty = null;
    const sess = AOSRuntime.currentSession();
    const msgs = (sess.messages || []).filter(function (m) { return !m.hidden; });
    const idx = AOSRuntime.sessions().findIndex(function (s) { return s.id === sess.id; });
    if (R.title) R.title.textContent = sess.title || 'CHANNEL';
    if (R.sub) R.sub.textContent = 'CHANNEL ' + F.pad2(idx + 1) + ' · ' + msgs.length + (msgs.length === 1 ? ' MESSAGE' : ' MESSAGES');
    if (!msgs.length) {
      R.empty = emptyState();
      R.scroll.appendChild(R.empty);
    } else {
      msgs.forEach(function (m) { R.scroll.appendChild(messageBlock(m)); });
    }
    scrollBottom();
  }
  function ensureProvisional() {
    if (provisional) return provisional;
    if (!R.scroll) return null;
    if (R.empty && R.empty.parentNode) { R.empty.parentNode.removeChild(R.empty); R.empty = null; }
    const textEl = el('div', { class: 'cm-text' });
    const node = el('div', { class: 'cm-msg assistant live' },
      el('div', { class: 'cm-meta' },
        el('span', { class: 'cm-who', text: 'COMPUTER' }),
        el('span', { class: 'cm-live', text: 'STREAMING' })
      ),
      textEl
    );
    R.scroll.appendChild(node);
    provisional = { node: node, textEl: textEl, buf: '' };
    return provisional;
  }
  function onDelta(d) {
    if (!d || d.text == null) return;
    const cur = AOSRuntime.currentSession();
    if (d.sessionId && d.sessionId !== cur.id) return;
    const p = ensureProvisional();
    if (!p) return;
    p.buf += String(d.text);
    p.textEl.textContent = p.buf;
    scrollBottom();
  }
  function onMessage(d) {
    const cur = AOSRuntime.currentSession();
    if (d && d.sessionId && d.sessionId !== cur.id) { renderSessions(); return; }
    removeProvisional();
    renderTranscript();
    renderSessions();
  }

  /* ── state + composer ───────────────────────────────────────────────────── */
  function updateSend() {
    if (!R.send) return;
    R.send.disabled = busy() || !R.input || !R.input.value.trim();
  }
  function renderState(evt) {
    const st = (evt && evt.state) ? evt.state : AOSRuntime.state();
    const b = st !== 'idle';
    if (R.stateTag) {
      R.stateTag.textContent = STATE_LABEL[st] || String(st).toUpperCase();
      R.stateTag.className = 'tag ' + (b ? 'primary lcars-blink' : 'ghost');
    }
    if (R.abort) R.abort.disabled = !b;
    if (R.chips) R.chips.forEach(function (c) { c.disabled = b; });
    updateSend();
  }
  function submit(text) {
    if (busy()) { toast('AGENT BUSY', 'warn'); return; }
    const fromComposer = text == null;
    const content = String(fromComposer ? (R.input ? R.input.value : '') : text).trim();
    if (!content) return;
    if (fromComposer && R.input) { R.input.value = ''; updateSend(); }
    AOSRuntime.send(content).catch(function (e) {
      toast(String((e && e.message) || e || 'SEND FAILED').toUpperCase(), 'alert');
    });
  }
  function onKey(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  }

  /* ── mount ──────────────────────────────────────────────────────────────── */
  function mount(root) {
    if (mounted) return;
    mounted = true;
    R = {};

    R.linkBtn = el('button', { class: 'cm-link', type: 'button', title: 'OPEN CONF', on: { click: function () { AOSTasks.show('settings'); } } });
    R.sessions = el('div', { class: 'cm-sessions', attrs: { role: 'list' } });
    R.newBtn = el('button', { class: 'btn sm primary wide', type: 'button', text: 'NEW CHANNEL', on: { click: newChannel } });
    R.clearBtn = el('button', { class: 'btn sm ghost grow', type: 'button', text: 'CLEAR', on: { click: clearChannel } });
    R.del = el('button', { class: 'btn sm ghost grow', type: 'button', text: 'DELETE', hidden: true, on: { click: deleteChannel } });
    R.linkHint = el('div', { class: 'cm-hint cm-linkhint' });

    const side = el('section', { class: 'panel primary cm-side' },
      el('header', { class: 'panel-h' }, el('span', { text: 'CHANNELS' }), el('span', { class: 'ph-r', text: 'AGENT SESSIONS' })),
      el('div', { class: 'panel-b cm-side-b' },
        R.linkBtn,
        R.sessions,
        R.newBtn,
        el('div', { class: 'row gap6' }, R.clearBtn, R.del),
        R.linkHint,
        el('div', { class: 'cm-hint', text: 'TRANSCRIPTS ARE STORED LOCALLY ON THIS TERMINAL' })
      )
    );

    R.title = el('span', { class: 'cm-title', text: 'CHANNEL' });
    R.sub = el('span', { class: 'cm-sub', text: '' });
    R.stateTag = el('span', { class: 'tag ghost', text: 'IDLE' });
    R.abort = el('button', { class: 'btn sm alert', type: 'button', text: 'ABORT', disabled: true, on: { click: function () { if (AOSRuntime.abort()) toast('ABORT SIGNALLED', 'warn'); } } });
    R.scroll = el('div', { class: 'cm-scroll', attrs: { role: 'log', 'aria-live': 'polite', 'aria-label': 'Agent transcript' } });
    R.chips = QUICK.map(function (p) {
      return el('button', { class: 'btn xs ghost cm-chip', type: 'button', text: p, on: { click: function () { submit(p); } } });
    });
    R.input = el('textarea', {
      class: 'ta cm-input',
      placeholder: "MESSAGE THE SHIP'S COMPUTER…",
      attrs: { rows: '2', 'aria-label': "Message the ship's computer", spellcheck: 'false', autocomplete: 'off' },
      on: { keydown: onKey, input: updateSend }
    });
    R.send = el('button', { class: 'btn primary cm-send', type: 'button', text: 'SEND', disabled: true, on: { click: function () { submit(); } } });
    R.composeHint = el('div', { class: 'cm-hint cm-compose-hint', text: 'ENTER TO SEND · SHIFT+ENTER NEWLINE · LINK: —' });

    const main = el('section', { class: 'panel data2 cm-channel' },
      el('header', { class: 'panel-h' }, el('span', { text: 'CHANNEL' }), el('span', { class: 'ph-r', text: 'LIVE AGENT TRANSCRIPT' })),
      el('div', { class: 'panel-b cm-main' },
        el('div', { class: 'cm-head' },
          el('div', { class: 'cm-tw' }, R.title, R.sub),
          R.stateTag,
          R.abort
        ),
        R.scroll,
        el('div', { class: 'cm-quick' }, R.chips),
        el('div', { class: 'cm-compose' }, R.input, R.send),
        R.composeHint
      )
    );

    root.appendChild(side);
    root.appendChild(main);

    /* live updates */
    Store.on('agent:message', onMessage);
    Store.on('agent:delta', onDelta);
    Store.on('agent:state', renderState);
    Store.on('agent:sessions', onChannelChange);
    Store.on('agent:selected', onChannelChange);
    Store.on('agent:cleared', onChannelChange);
    Store.on('links:change', renderLink);
    Store.on('link:status', renderLink);

    /* first paint */
    renderLink();
    renderSessions();
    renderTranscript();
    renderState();
  }

  function onShow() {
    renderLink();
    renderSessions();
    if (!provisional) renderTranscript();
    renderState();
    if (R.input) { try { R.input.focus(); } catch (e) {} }
  }

  AOSTasks.register({
    id: 'comm', no: 10, name: 'COMM', glyph: '✉', color: 'primary',
    tagline: 'AGENT CHANNEL', title: 'COMM // AGENT CHANNEL',
    mount: mount, onShow: onShow
  });
})();
