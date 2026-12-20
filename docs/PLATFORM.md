# Agentic OS v1 — platform contract for task modules

Every application is a **task**: one JS file (`js/apps/<id>.js`) and one stylesheet (`css/apps/<id>.css`),
already linked from `index.html`. A task registers itself with `AOSTasks.register({...})` and mounts
its DOM into a `<section class="task task-<id>">` that fills the workspace. There are **no windows**:
tasks stay alive (hidden) once mounted and reappear instantly; one task owns the workspace at a time.

**Read these first, in this order:**
1. `js/apps/overview.js` + `css/apps/overview.css` — the reference exemplar (uses every pattern below).
2. `js/core/ui.js` (`AOSUI.el`, dialogs, toast, log), `js/core/task.js`, `js/core/bridge.js`, `js/core/store.js`.
3. The agent layer if your task touches it: `js/agent/llm.js`, `links.js`, `workflows.js`, `runtime.js`, `tools.js`.
4. `css/lcars.css` + `css/os.css` for the class vocabulary; `css/themes.css` for the 24 palettes.

## Hard rules

- **Own only your two files**: `js/apps/<id>.js` and `css/apps/<id>.css`. Never edit `index.html`, `os.js`,
  core/agent files, other tasks, `tests/`, `README.md`. The files already exist as placeholders — **read them
  first, then overwrite** (`write_file` refuses to overwrite an unseen file).
- No external libraries, no network calls of your own, no `eval`, no `innerHTML` with raw catalog/user data
  (`AOSUI.el` with `text:` is always safe; `html:` only for static trusted strings).
- No hex colours in CSS or JS for UI: use the semantic LCARS variables so **all 24 themes** work
  (`var(--lcars-frame)`, `--lcars-frame-2`, `--lcars-primary`, `--lcars-primary-2`, `--lcars-secondary`,
  `--lcars-data`, `--lcars-data-2`, `--lcars-data-3`, `--lcars-nav`, `--lcars-nav-2`, `--lcars-alert`,
  `--lcars-alert-2`, `--lcars-text`, `--lcars-text-data`, `--lcars-flash`; text neutrals: `var(--aos-ink)`,
  `var(--aos-dim)`, `var(--aos-faint)`, `var(--aos-line)`). Read a computed colour in JS with
  `getComputedStyle(document.documentElement).getPropertyValue('--lcars-…').trim()` at draw time.
- LCARS grammar: black field, flat colour, **no gradients, no box-shadows (except inset rings), no rounded
  content cards** (pills via `.btn`, `.tag` are fine); labels uppercase and letter-spaced (`text-transform:
  uppercase` is NOT inherited globally — set it in your CSS or use classes `.k`, `.up`, `.btn`, `.tag`).
  Numbers right-aligned / tabular (`font-variant-numeric: tabular-nums`).
- Your root section is `.task.task-<id>`; `.task.active { display:flex; flex-direction:column }` comes from
  `os.css`. To use a grid/flex layout on the root, declare it with equal-or-higher specificity, e.g.
  `.task-<id>.active { display:grid; grid-template-columns: …; gap:8px; min-height:0; }` in your CSS.
  If the content can exceed the viewport, give an inner column `overflow:auto; min-height:0`.
- Timers: create them in `mount()` only (tasks are mounted once, then reused). Refresh data in `onShow()`.
- Event subscriptions: subscribe in `mount()`; there is no unmount. Guard DOM refs before use.
- Must pass `node --check js/apps/<id>.js`. Do **not** start servers or browsers; the parent verifies in the
  real shell. Keep the JS under ~350 lines, compact and readable.

## Task definition

```js
(function () {
  'use strict';
  const { el, $, $$, clear, toast, dialog, confirm, prompt } = AOSUI;
  const F = AOSFmt;

  function mount(root) { /* build DOM once into root, subscribe to AOSStore events, start timers */ }
  function onShow() { /* refresh readouts, focus inputs */ }

  AOSTasks.register({
    id: 'calc', no: 5, name: 'COMPUTE', glyph: '∑', color: 'data-2',
    tagline: 'CALCULATOR', title: 'COMPUTE // CALCULATOR',
    mount: mount, onShow: onShow
  });
})();
```

`color` is one of `frame | frame-2 | primary | nav | nav-2 | data | data-2 | data-3` (rail button colour).
The rail, top bar title, keyboard shortcuts and command bar pick the task up automatically from the registry.

## AOSUI — DOM & dialogs (`js/core/ui.js`)

```js
AOSUI.el(tag, attrs, ...children)   // attrs: class, text, html (static only), dataset:{}, style:'…'|{…},
                                    //   on:{click:fn, input:fn…}, props:{value:…}, attrs:{aria-label:…}, value:'…'
                                    // children: nodes, strings, numbers, arrays (null/false skipped)
AOSUI.$(sel, root) · AOSUI.$$(sel, root) · AOSUI.clear(node)
AOSUI.toast(text, kind)             // kind: 'info' | 'ok' | 'warn' | 'alert'
AOSUI.log(text, kind)               // OS event log → footer ticker, rail log, OPS event panel
AOSUI.dialog({title, body, actions:[{label, value, kind:'primary'|'nav'|'ghost'|'alert'}], wide, input:{label,value,placeholder}})
                                    // Promise<value>.  Esc / backdrop → null (or opts.cancelValue)
AOSUI.confirm(title, text, okLabel) // Promise<boolean>
AOSUI.prompt(title, label, value, {okLabel, placeholder}) // Promise<string|null>
AOSUI.bar(pct, cls) → <div class="bar [cls]"><i style="width:pct%"></i></div>
```

## Other globals

| Global | Key API |
|---|---|
| `AOSStore` | `get(key, fallback)`, `set(key, value)` (JSON, localStorage `aos.<key>.v1`), `remove(key)`, `on(evt, fn) → off`, `emit(evt, data)`. Events: `task:change`, `theme:change`, `log:add`, `llm:stats`, `agent:state/message/delta/tool/trace/sessions/selected/cleared`, `wf:run/step/done/defs`, `tool:call`, `link:status`, `links:change`, `prefs:change`. |
| `AOSFmt` | `pad2 clamp esc uid fmtBytes fmtNum fmtDuration fmtClock fmtMs timeStr hmStr dateStr dateISO stardate relTime approxTokens truncate slug debounce` |
| `AOSMath` | `evaluate(expr) → {ok, value} | {ok:false, error}`; `formatValue(v)`; `normalize(expr)`. Supports `+ - * / % ^ ( ) !`, `sin cos tan asin acos atan sqrt cbrt abs exp ln log log2 round floor ceil sign`, `pi e tau phi`, `× ÷ − π √` and implicit multiplication (`2pi`, `3(4+1)`). |
| `AOSAudio` | `beep(freq,dur,type)`, `click()`, `confirm()`, `alert()`, `tick()`, `klaxon(dur)`, `refreshVolume()`, `engine.{start(id), stop(), toggle(id), isPlaying(), current()}`, `tracks` (5 ambient tracks), `analyser()` (AnalyserNode | null) |
| `AOSBridge` | `isElectron`, `simulated`, `info` (`{host,user,home,platform,arch,kernel,versions,simulated}` after `init`), `sys() → Promise<snapshot>` (`{host, platform, arch, kernel, cores, cpu, coresPct[], load[3], mem:{total,used,free}, disk:{total,used,free,mount}, temp, uptime, processes:[{pid,user,cpu,mem,comm}], versions, simulated}`), `fs.{list(path), read(path), readDataUrl(path), write(path, text), writeImage(path, dataUrl), mkdir(path), delete(path)}` (all Promises; path `~` = home; `read` → `{path,size,mtime,content,binary,truncated?}`; `list` → `{path, entries:[{name,path,dir,size,mtime}]}`), `exec(cmd, cwd) → Promise<{code,stdout,stderr,cwd}>`, `openExternal(url)`, `toggleFullscreen()`. Browser = virtual FS + simulated telemetry + mini-shell; Electron = real machine. Always `.catch()` and show errors in-task. |
| `AOSTheme` | `current() → {id,name,group,era,note,index,total,label}`, `set(id)`, `cycle(1)` |
| `AOSPalettes` | `list` (24), `byId(id)` |
| `AOSTasks` | `register(def)`, `show(id)`, `current()`, `get(id)`, `list()` (sorted), `findByName(q)` |
| `AOSLinks` | `list()` (each `{id,name,kind,url,model,ctx,key,enabled,status:{state,ms,error,models}}`), `active()`, `activeId()`, `setActive(id)`, `upsert(link)`, `remove(id)`, `saveAll(links, activeId)`, `ping(link) → Promise<status>`, `pingAll()`, `status(id)` |
| `AOSLLM` | `chat(messages, opts) → Promise<{text, ms, tps, usage:{in,out}, model, linkId, offline, fallback?, error?}>` (opts: `{onDelta(text), signal, maxTokens, temperature, timeoutMs, allowOffline}`), `ask(prompt, opts)`, `stats() → {requests,errors,tokensIn,tokensOut,lastMs,lastTps,history:[{t,ok,ms,tps,in,out,model,link,error?}]}`, `resetStats()`, `estimateTokens(text)` |
| `AOSRuntime` | `send(text) → Promise<{text}>`, `abort()`, `state()` (`idle|thinking|streaming|tool`), `quickAsk(prompt) → Promise<result>`, `sessions()`, `currentSession()` (`{id,title,messages:[{role,content,t,tools?:[{name,args,ok,ms,result}],hidden?,offline?,error?,interrupted?}]}`), `newSession(title?)`, `selectSession(id)`, `clearSession()`, `deleteSession(id)`, `trace()` (`[{t,kind:'user'|'llm'|'call'|'tool'|'answer'|'warn'|'error',text,ms}]`) |
| `AOSWorkflows` | `list()` (`[{id,name,desc,builtin,input,steps:[{id,name,type,status?}]}]`), `get(idOrName)`, `save({id?,name,desc,input,steps})`, `remove(id)`, `run(idOrName, {input}) → Promise<run>`, `cancel()`, `isRunning()`, `activeRun()`, `runs()` (history, newest first: `{id,wfId,wfName,status,startedAt,endedAt,input,error,steps:[{id,name,type,status,ms,output,error}]}`) |
| `AOSTools` | `list()` (`[{name,desc,args,calls,last,lastMs,lastOk}]`), `prompt()`, `recent()` |
| `AOSShell` | `toggleAlert(force?)` (red alert mode), `runCommand(text)` |

## CSS vocabulary you can rely on (`css/lcars.css`, `css/os.css`)

- **Panels**: `.panel` + `.panel-h` (header strip, right slot `<span class="ph-r">`) + `.panel-b` (scrolls;
  add `.flush` to remove padding). Colour variants: `.frame .frame2 .primary .data .data2 .data3 .nav .nav2 .alert .plain`;
  add `.grow` (flex:1) to let a panel fill a column.
- **Buttons**: `.btn` (+ `.sm`, `.xs`, `.wide`, `.ghost`, colour `.primary .p2 .nav .nav2 .data .data2 .data3 .frame2 .alert`, `.on` = active).
- **Inputs**: `.inp`, `.ta`, `.sel` (+ `.sm`); `.inp:focus` turns flash-coloured automatically.
- **Readouts**: `.ro > .ro-k + .ro-v` (variants `.sm`, `.xl`); `.kv > .kk + .vv` rows; `.bar(.thin .tall .warn) > i`
  with `i.style.width = pct%`; `.dot` (+ `.ok .warn .bad .flash .sq .lcars-blink`); `.tag` (+ colour variants).
- **Tables / lists**: `.tbl` (`.click` rows, `.sel`), `.list` + `.item` (`.item-t`, `.item-s`, `.sel`), `.codebox`, `pre.code`.
- **Layout utils**: `.row .col .grow .wrap .between .top .gap4 .gap6 .gap12 .gap16 .muted .faint .dim .right .center .nowrap .trunc .mono .k .hint .up .noshrink`.
- **Charts**: plain DOM bars (`.bar`) or `<canvas>` (get 2D ctx; read colours from CSS vars each draw).

## Per-task specifications

Write these two files each. The `no / name / glyph / color / tagline / title` values are **exact** — use them.

### 02 · `files` — ARCHIVE // FILE MANAGER — glyph `≡`, color `data`, tagline `FILE MANAGER`
Three-column grid (`1fr 1.7fr 1.1fr`).
- **LOCATIONS** panel: buttons for `~`, `~/notes`, `~/logs`, `~/projects`, `~/documents`, `~/pictures` (and `/tmp` when `AOSBridge.isElectron`); path input + GO + UP; current path line.
- **DIRECTORY** panel: list from `AOSBridge.fs.list(path)` — rows (`.item` or `.tbl`): dir/file marker, name, size, modified (short date); click dir → open; click file → select + inspect; double-click file → open in LOG (text) or IMAGER (image ext); REFRESH button; error message in alert colour; persist last path in `AOSStore` `files.path` and restore on show. Show entry count and a SIMULATED tag when `AOSBridge.simulated`.
- **INSPECT** panel: selected entry details (`.kv`), text preview (first ~3500 chars in `<pre class="code">`) via `fs.read`; for image extensions (`png jpg jpeg webp gif svg`) offer **OPEN IN IMAGER** → `AOSStore.set('imager.openPath', path); AOSTasks.show('imager')`; for text files **OPEN IN LOG** → `AOSStore.set('writer.openPath', path); AOSTasks.show('writer')`.

### 03 · `writer` — LOG // EDITOR — glyph `✎`, color `primary`, tagline `EDITOR`
Two columns (`1.6fr 1fr`).
- **EDITOR** panel: toolbar (path `.inp` default `~/notes/notes.md`, OPEN, SAVE, SAVE AS via `AOSUI.prompt`, NEW, dirty indicator `●`); big `<textarea class="ta">` (CSS `text-transform:none; resize:none; flex:1; font-size:1rem; line-height:1.45;`), Ctrl/⌘+S saves; statusbar: LINES · WORDS · CHARS · path. Draft autosaves (debounced) to `AOSStore` `writer.draft` and restores on mount. On `onShow`, if `AOSStore.get('writer.openPath')` is set, open that file and remove the key. Handle missing files gracefully (new empty buffer, path kept, SAVE creates it). SAVE uses `AOSBridge.fs.write` and toasts; `AOSUI.log('LOGGED ' + path)`.
- **DOCUMENTS** panel: quick files (`~/welcome.txt`, `~/notes/agent-notes.md`, `~/notes/bridge-log.md`, `~/documents/shift-handover.txt`, `~/projects/agentic-os-v1/NOTES.txt`) + listing of `~/notes` via `fs.list` (ignore errors); click opens (confirm discard via `AOSUI.confirm` if dirty).
- **AGENT** panel: button **SUMMARISE WITH AGENT** → `AOSRuntime.quickAsk('Summarise this document in three short uppercase lines. No markdown.\n\n' + text.slice(0, 4000))`, busy label, render result in `pre.code`; note that offline mode returns the local fallback.

### 04 · `terminal` — CONSOLE // SHELL — glyph `⌘`, color `nav`, tagline `SHELL`
Single full-height panel styled like a terminal (`.term` scrollback + input row pinned at bottom).
- Banner on mount; scrollback lines with classes: command (echoed with prompt, flash colour), stdout (text-data), stderr (alert colour), system (data-2), muted notes.
- Prompt: `user@host:cwd$` from `AOSBridge.info` (fallback `captain@lcars`) + bridge cwd (start `~`, persist `terminal.cwd`).
- **Client-side built-ins** (do these yourself, case-insensitive): `help` (list all), `clear`, `theme [next|<palette-id>]`, `open <task>` / `tasks` (list tasks), `calc <expr>`, `agent <text>` (await `AOSRuntime.send`, print returned text; note COMM also receives it), `wf [list | run <id|name> [input…]]` (prints status + last step output), `sys` (formatted `AOSBridge.sys()` summary), `links` (id, name, state, url), `banner`.
- Everything else → `AOSBridge.exec(cmd, cwd)` (Electron: real bash; browser: VFS mini-shell with ls/cat/cd/echo/mkdir/touch/rm/pwd/date). Update cwd from `res.cwd`. Print stdout/stderr; if `code !== 0 && !stderr` print `[exit N]`.
- History (↑/↓, localStorage `terminal.history`, max 80), Ctrl+L clears, busy guard while awaiting, `onShow` focuses the input, auto-scroll to bottom.

### 05 · `calc` — COMPUTE // CALCULATOR — glyph `∑`, color `data-2`, tagline `CALCULATOR`
Two columns (`1.35fr 1fr`).
- **COMPUTE** panel: expression line (muted, small) + big result line (`.calc-res`, 2.6rem, right aligned; error text in alert colour when `AOSMath.evaluate` fails). Keypad grid of `.calc-key` buttons (5 columns × 6 rows): `(  )  ^  √  C` / `7 8 9 ÷ ⌫` / `4 5 6 × π` / `1 2 3 − e` / `0 . % + =` plus a scientific row `sin cos tan ln √(`-style insert buttons — `sin(`/`cos(`/`tan(`/`ln(`/`√(` insert text at end. Digits `.btn` in data-3/ghost style, operators nav, `=` primary, `C`/`⌫` alert/ghost — make it look like a proper LCARS keypad. Buttons append to the expression; `=` evaluates via `AOSMath.evaluate`, pushes `{expr, value, t}` to tape (`AOSStore` `calc.tape`, max 30), shows result; after `=`, typing a digit starts a fresh expression, typing an operator continues from the result.
- Keyboard support while the task is active and focus is not in an input: digits, `+ - * / ( ) . ^ %`, Enter/`=` evaluate, Backspace, Escape = C.
- **TAPE** panel: history newest first (expr + result, click reloads expr), CLEAR TAPE. **REFERENCE** panel: syntax cheat-sheet (functions, constants, precedence note, keyboard hint).

### 06 · `chrono` — CHRONO // CLOCK & TIMERS — glyph `◷`, color `data-3`, tagline `CLOCK & TIMERS`
Three columns (`1fr 1.1fr 1.05fr`), each column scrolls if needed.
- **SHIP CLOCK** panel: big local time (3rem), date, stardate, timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`), uptime from `AOSBridge.sys()`. **WORLD CLOCKS** panel: UTC, Los Angeles, New York, London, Tokyo via `Intl.DateTimeFormat('en-GB', {timeZone, hour:'2-digit', minute:'2-digit', hour12:false})` — refresh every second.
- **STOPWATCH** panel: display `MM:SS.cc` (big), START/STOP, LAP, RESET; laps list (lap #, split, total). Use `performance.now()`; tick 50 ms while running (clear/restart interval on toggle or use one interval started in mount and gate on running).
- **TIMER** panel: minutes + seconds number inputs, preset buttons 1 / 5 / 10 / 25, START/PAUSE/RESET, big remaining `MM:SS`, progress bar; at zero: `AOSAudio.alert()`, `toast('TIMER COMPLETE','ok')`, `AOSUI.log('TIMER COMPLETE', 'ok')`, stop.
- **CALENDAR** panel: month grid (7 columns, weekday headers MO–SU), today highlighted with the flash colour, prev/next month buttons, month/year title.

### 07 · `audio` — AUDIO // SYNTHESIS — glyph `♪`, color `nav-2`, tagline `SYNTHESIS`
Two columns (`1.35fr 1fr`).
- **SYNTHESIS ENGINE** panel: track list from `AOSAudio.tracks` (5) — each row: name, desc, play/stop button; the playing track is highlighted (flash) with a blinking dot; volume slider bound to `prefs.volume` (0–100) → update `AOSStore.get('prefs', {})`, set & emit `prefs:change`, call `AOSAudio.refreshVolume()`; live visualiser `<canvas width="640" height="140">` drawn from `AOSAudio.analyser()` (`getByteFrequencyData`, 40 bars, idle baseline when not playing; colours read from CSS vars each frame). Start/stop must be triggered by a click (browser autoplay); if no audio context do nothing gracefully.
- **SOUNDBOARD** panel: buttons CHIRP (`beep()`), CONFIRM, ALERT, KLAXON, TICK, RED ALERT (calls `window.AOSShell && AOSShell.toggleAlert()`).
- **ENGINE NOTES** panel: current track, engine state, hint that audio needs a click first, note about 5 generative tracks.

### 08 · `imager` — IMAGER // IMAGE VIEWER — glyph `▣`, color `data`, tagline `IMAGE VIEWER`
Three columns (`0.95fr 1.9fr 0.95fr`).
- **LIBRARY** panel: 6 built-in LCARS plates as inline SVG data URLs (write a small helper building 800×500 SVGs in canonical LCARS colours — `#FFCC66 #FF9933 #99CCFF #CC99CC #DD6644`, black field, label text uppercase; titles e.g. `PLATE 01 — EPS FLOW`, `PLATE 02 — ORBITAL TRACK`, `PLATE 03 — WARP FIELD`, `PLATE 04 — DECK SCHEMATIC`, `PLATE 05 — SENSOR SWEEP`, `PLATE 06 — WAVEFORM`); when `AOSBridge.isElectron`, also list image files in `~/pictures` (`fs.list`, filter extensions, ignore errors) and allow opening any path via input + OPEN (`fs.readDataUrl`). Each library entry is a clickable row; selected highlighted. On `onShow`, if `AOSStore.get('imager.openPath')` is set: open that file via `readDataUrl` and remove the key.
- **VIEWER** panel: black stage with centred `<img>` (`max-width:100%; max-height:100%`, `transform: scale(z) rotate(r)`), toolbar: ZOOM − / + (0.25–5 step 0.25), FIT (z=1,r=0), ROTATE 90°, caption line (name, index/total). 
- **INSPECTOR** panel: `.kv` rows — name, source (plate / path), dimensions (`naturalWidth × naturalHeight`), zoom %, mime, size; description line; button **SEND TO STUDIO** → `AOSStore.set('studio.loadDataUrl', dataUrl); AOSTasks.show('studio')`.

### 09 · `studio` — STUDIO // DRAWING — glyph `✐`, color `frame-2`, tagline `DRAWING`
Two columns (`0.9fr 2.4fr`).
- Left column panels: **TOOLS** (BRUSH, ERASER, LINE, RECT; size range 1–60 with value label; UNDO; CLEAR with confirm) and **COLOUR** (swatch buttons: black `#000`, ink `#F2ECDD`, plus `--lcars-frame`, `--lcars-frame-2`, `--lcars-primary`, `--lcars-data`, `--lcars-data-2`, `--lcars-data-3`, `--lcars-nav`, `--lcars-nav-2`, `--lcars-alert`, `--lcars-flash` — resolve computed colours when clicked so the current theme applies; show current colour chip + name).
- **CANVAS** panel (main): `<canvas width="1280" height="800">` styled `width:100%; aspect-ratio:16/10; background:#000; touch-action:none; display:block;` black fill on mount; pointer events with `setPointerCapture`, map client coords to canvas pixels via `getBoundingClientRect`; BRUSH/ERASER draw round strokes (`lineCap/lineJoin='round'`, eraser paints `#000`), LINE and RECT draw from the saved ImageData snapshot on move (preview) and commit on pointerup; undo stack of ImageData (max 15), redo optional. On `onShow`, if `AOSStore.get('studio.loadDataUrl')` is set, draw it contain-fit onto the canvas and remove the key.
- Bottom bar (inside the canvas panel or a small panel): output path input (default `~/pictures/lcars-drawing-<yyyymmdd-hhmm>.png`), **SAVE PNG** button (`AOSBridge.fs.writeImage(path, canvas.toDataURL('image/png'))` → toast + log; browser downloads), status text (dims, tool, colour, cursor pos).

### 10 · `comm` — COMM // AGENT CHANNEL — glyph `✉`, color `primary`, tagline `AGENT CHANNEL`
Two columns (`0.8fr 2.6fr`).
- **CHANNELS** panel: active link line (dot + name + model, click → open CONF), session list from `AOSRuntime.sessions()` (title, message count, relative time; active highlighted; click → `selectSession`), NEW CHANNEL (`newSession()`), CLEAR (`confirm` → `clearSession()`), DELETE current if more than one (`deleteSession`), link hint line.
- **CHANNEL** panel: header shows session title + agent state tag (IDLE / THINKING / STREAMING / TOOL, blinking when busy) + ABORT button (enabled when busy → `AOSRuntime.abort()`). Transcript scroll area (`.cm-scroll`, flex 1, overflow-y auto): render `AOSRuntime.currentSession().messages.filter(m => !m.hidden)`:
  - user → right-aligned block, label `CAPTAIN`, text pre-wrap;
  - assistant → left block, label `COMPUTER` (+ `· OFFLINE` when `m.offline`), text pre-wrap; if `m.tools` non-empty render each as a small card `⚙ tool-name · ok/err · N ms` + first 140 chars of result (use `title` for the full text); error messages (`m.error`) in alert colour; `m.interrupted` muted.
  - Empty state: "AGENT CHANNEL OPEN" + 3 hints.
  - **Streaming**: on `agent:delta` append to a provisional assistant bubble (create it lazily AFTER the last rendered message; hide empty state); on `agent:message` (assistant) remove the provisional bubble and re-render the transcript from the session; on `agent:message` user/update also re-render; auto-scroll to bottom. Subscribe: `agent:message`, `agent:delta`, `agent:state`, `agent:sessions`, `agent:selected`, `agent:cleared`, `links:change`, `link:status`.
  - Quick prompt chips: `STATUS REPORT`, `LIST HOME`, `OPEN LOG`, `RUN SHIFT BRIEFING`, `THEME NEXT` → `AOSRuntime.send(text)`.
  - Composer: `<textarea class="ta">` (rows 2, Enter sends, Shift+Enter newline, placeholder `MESSAGE THE SHIP'S COMPUTER…`), SEND button (disabled while busy or empty), state hint (`ENTER TO SEND · SHIFT+ENTER NEWLINE · LINK: <name>`).

### 11 · `agentops` — AGENT // WORKFLOWS & LINKS — glyph `✦`, color `nav`, tagline `WORKFLOWS & LINKS`
Two columns (`1fr 1.25fr`), each column scrolls.
- Left: **WORKFLOWS** panel — rows from `AOSWorkflows.list()`: name, desc, `N steps`, last-run status dot, RUN button (`AOSWorkflows.run(w.id,{input: w.input ? prompt? : ''})`; if `w.input` is true, ask for the input via `AOSUI.prompt` first; toast on completion; log), EDIT (loads into builder; custom only shows DELETE → confirm → `remove`), **NEW WORKFLOW** (clears builder), **LOAD EXAMPLE** (fills builder with a 2-step example JSON).
- **WORKFLOW BUILDER** panel: NAME, DESCRIPTION inputs, `INPUT REQUIRED` checkbox, STEPS `<textarea class="ta">` (JSON array of steps; placeholder explains `{"id","name","type":"tool|llm|template","tool","args","prompt","system","template","optional"}`), SAVE (parse JSON, validate array & name, `AOSWorkflows.save({id? (only when editing), name, desc, input, steps})`, toast, reload list), error line in alert colour. Show a compact syntax hint (from `AOSWorkflows.builtins()[0].steps` shape or static text).
- Right: **RUN MONITOR** panel — current/selected run (from `AOSWorkflows.activeRun()` while running, otherwise selected/last run): wf name, status tag, progress bar (done/total), total time, ABORT button while running (`AOSWorkflows.cancel()`); step list: index, name, type tag, status dot (pending/warn/running flash/done ok/error bad/skipped), ms, and a `<details><summary>OUTPUT</summary><pre class="code">…</pre></details>` when output exists (error text in alert colour). Subscribe `wf:run`, `wf:step`, `wf:done` and re-render live (keep the active run in view).
- **RUN HISTORY** panel — `AOSWorkflows.runs()` (max 12): time, wf name, status tag, duration; click a row loads that run into the monitor.
- **AGENT LINKS** panel — cards from `AOSLinks.list()`: dot + name + kind/url + model + status text (`state`, ms or error) + buttons PING (`AOSLinks.ping(link)`), and SET ACTIVE / ACTIVE tag (`AOSLinks.setActive(id)`); re-render on `link:status` / `links:change`.

### 12 · `llmview` — LLM // MODEL OVERVIEW — glyph `◎`, color `data-2`, tagline `MODEL OVERVIEW`
Grid: top row 3 panels, middle row 2 panels, bottom row 1 panel (`.task-llmview.active { display:grid; grid-template-columns: 1fr 1.15fr 1fr; grid-template-rows: auto minmax(0,1.05fr) minmax(0,0.85fr); gap:8px; }` adapt sensibly).
- **ACTIVE LINK** (frame): big link name, kind, url, model, status dot + latency/error, buttons PING (`AOSLinks.ping(active)`), NEXT LINK (cycles `AOSLinks.setActive` through enabled links), OPEN CONF (`AOSTasks.show('settings')`). Refresh on `links:change`, `link:status`.
- **CONTEXT WINDOW** (data): stacked horizontal bar (system prompt tokens / history tokens / free) using `AOSRuntime.buildSystemPrompt(AOSLinks.active())` + current session messages (`AOSFmt.approxTokens`), numbers: `~used / ctx · pct%`, message count, ctx from active link, warn colour > 82%.
- **THROUGHPUT** (data3): stats grid (REQUESTS, ERRORS, TOK IN, TOK OUT, T/S, LAST LATENCY) from `AOSLLM.stats()`, sparkline `<canvas>` of last 40 `history[].tps` (bars; errors in alert colour), RESET STATS button (`AOSLLM.resetStats()`).
- **AGENT LOOP TRACE** (nav2, span 2 cols?): list/table of `AOSRuntime.trace()` newest first (up to 40): time, kind tag (`THINK`/`CALL`/`TOOL`/`ANSWER`/`WARN`/`ERROR`/`LLM`/`USER`), text, ms; colour by kind; empty state. Refresh on `agent:trace`.
- **TOOL REGISTRY** (data): rows from `AOSTools.list()`: name (mono-ish), desc, calls, last ms, last ok dot, last result snippet (truncated 80 chars, `title` full); refresh on `tool:call`.
- **GENERATION LOG** (frame2, full width): table from `AOSLLM.stats().history` newest first: time, model, link, IN, OUT, MS, T/S, status (`OK` / `ERR · error text` in alert colour); empty state. Refresh on `llm:stats`.

### 13 · `sysmon` — SYS // DIAGNOSTICS — glyph `⌗`, color `data-3`, tagline `DIAGNOSTICS`
Three columns (`1fr 1fr 1.35fr`), polling `AOSBridge.sys()` every 2000 ms (single interval in mount; `onShow` refreshes immediately), AUTO toggle + REFRESH button + `SIMULATED` tag when `s.simulated`.
- **PROCESSOR**: big CPU % (`ro`), load average `1m 5m 15m`, per-core vertical bars (`.sm-cores i` heights = coresPct%, >88 hot), cores · arch · kernel line.
- **MEMORY**: big `%`, used/total bar, `.kv` used / free / total.
- **STORAGE**: mount `~`, big `%`, used/total bar, `.kv` used / free / total.
- **THERMAL**: big temp (`--°` if null) + note (SoC zone max).
- **UPTIME**: big `Fmt.fmtDuration(uptime)` + booted-at line (`new Date(Date.now() - uptime*1000)`).
- **SYSTEM**: `.kv` rows host, platform, kernel, arch, cores, app/node/electron versions, telemetry mode.
- **PROCESSES** (col C, fills height): table PID, USER, CPU%, MEM%, COMMAND (top rows from `s.processes`), hot row highlight (>50% CPU), scrolls.

### 14 · `settings` — CONF // CONFIGURATION — glyph `⚙`, color `nav-2`, tagline `CONFIGURATION`
Two columns (`1.08fr 1fr`), each scrolls.
- **APPEARANCE** panel (left top): two labelled groups — `STANDARD · CANON LCARS` (8) and `LCARS 2027` (16). Each palette is a `<button class="pal" data-lcars-palette="<id>">` (setting that attribute makes its CSS vars resolve on the button!) containing 5 chips (`style="background:var(--lcars-frame)"` etc.), the palette name and era/2027 tag; clicking → `AOSTheme.set(id)`; the active one gets `.sel` + `ACTIVE` tag; refresh on `theme:change`. Also a CYCLE THEME button and hint `T · click elbow`.
- **SOUND** panel: MUTE checkbox, VOLUME range (0–100), TEST CHIRP, TEST KLAXON — persist `{muted, volume}` in prefs (`AOSStore.get('prefs', {})` merged; `AOSStore.set('prefs', p); AOSStore.emit('prefs:change')`; `AOSAudio.refreshVolume()`).
- **IDENTITY** panel: CAPTAIN NAME, SHIP NAME inputs (prefs.name default `CAPTAIN`, prefs.ship default `CASTALIA`), SAVE → persist + toast + `AOSUI.log`.
- **AGENT LINKS** panel: editable list built from `AOSLinks.list()` (working copy): per row: name input, kind select (`openai`, `ollama`, `offline` — offline row read-only note), url, model, ctx (number), key (password), enabled checkbox, ACTIVE radio (`name="aosActiveLink"`), PING (live result text), DELETE (non-offline, confirm); `+ ADD LINK` appends a new draft (`id: 'link-'+Date.now().toString(36)`, kind openai, url `http://127.0.0.1:8000/v1`, ctx 8192); **SAVE LINKS** → collect draft + selected active → `AOSLinks.saveAll(links, activeId)` → toast → `AOSLinks.pingAll().then(updateStatus)`.
- **SYSTEM** panel (left bottom) + actions: `.kv` rows from `AOSBridge.info` (app/version, platform, host, user, home, arch, node/electron versions, telemetry `SIMULATED`/`LIVE`); buttons FULLSCREEN (`AOSBridge.toggleFullscreen()`), EXPORT STATE (build JSON of all `aos.*` localStorage keys → Blob download `agentic-os-state.json`), RESET LOCAL DATA (confirm → remove all `aos.*` keys → `location.reload()`), and a note that the browser build simulates telemetry + VFS.
