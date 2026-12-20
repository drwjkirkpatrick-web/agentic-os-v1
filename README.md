# Agentic OS v1 — LCARS

**A windowless, task-based desktop operating system in the LCARS idiom** — fourteen classic applications
reimagined as full-workspace tasks, twenty-four switchable palettes (eight canon LCARS eras + sixteen
LCARS 2027 themes), and an agent layer built into the frame: agent links, agentic workflows, and an
always-on LLM overview. Runs as an Electron desktop app on the Jetson (and anywhere Electron runs); the
same tree also opens in a browser with a simulated machine layer.

![Agentic OS v1 — OPS](docs/screenshots/ops.png)

*OPS in the default TNG 2369 palette — and the same screen in the LCARS 2027 **Luminous Blue** palette:*

![Agentic OS v1 — OPS in Luminous Blue 2027](docs/screenshots/ops-luminous-blue.png)

More screens of every task are in [`docs/screenshots/`](docs/screenshots) (`files.png`, `writer.png`,
`terminal.png`, `calc.png`, `chrono.png`, `audio.png`, `imager.png`, `studio.png`, `comm.png`,
`agentops.png`, `llmview.png`, `sysmon.png`, `settings.png`, plus the Electron smoke render
`electron-smoke.png`).

## Run it

```bash
# Desktop app (Electron) — Jetson / Linux
cd agentic-os-v1
npm install            # Electron 40.9.3 (arm64 on the Jetson)
npm start              # opens the 1600×1000 LCARS window

# Headless machines (SSH): Electron under Xvfb
npm run start:xvfb
npm run smoke          # renders once under Xvfb, writes docs/screenshots/electron-smoke.png, quits

# Browser (no Electron): simulated telemetry + virtual filesystem + mini-shell
npm run serve          # http://127.0.0.1:8090/index.html  (add ?boot=0 to skip the boot sweep)
```

**Live browser demo:** https://agentic-os-v1-psi.vercel.app — the same OS with simulated telemetry, the
virtual filesystem and the offline ship's computer (a browser cannot reach localhost agent links or run bash).
Add `?boot=0` to skip the boot sweep. The full desktop build is `npm start` on the Jetson.

**Jetson note:** the shell calls `app.disableHardwareAcceleration()` and `--no-sandbox` — the UI is flat
colour and Antonio type, so software rendering is plenty and far more reliable on the Tegra stack. Real
telemetry reads `/sys/class/thermal/thermal_zone*/temp`, `os.cpus()` deltas, `statfs`, and `ps`.

## There are no windows

One workspace. The left rail is an LCARS pill column — one button per task; pressing one wipes the
workspace (240 ms linear clip sweep), the top bar retitles, and the task reclaims the whole frame. Tasks
stay alive in the background, so terminal scrollback, chat transcripts, drawings and editor buffers
survive every switch. The right rail never leaves: ship clock, **LLM overview** (link, model, context
meter, agent state, speed, CPU/MEM/TEMP), palette, event log. The footer carries the live status ticker
and the command bar.

### Controls

| Key | Action |
|---|---|
| `T` (or click the elbow tag) | Cycle all 24 palettes — 8 standard canon, then 16 LCARS 2027 |
| `Ctrl/⌘ + K` | Focus the command bar |
| `/` | Focus the command bar |
| `Ctrl/⌘ + \`` | Open CONSOLE |
| `Alt + 1…9, 0, −, =, Q, W` | Jump to task 01–14 in rail order |
| `?` | Operations guide |
| `Esc` | Close a dialog / clear red alert |

**Command bar** — type a task name (`log`, `calc`, `sys`), a slash command, or ask the agent anything:

```
/run wf-briefing        run a workflow (opens AGENT monitor)
/theme next | /theme bio-teal
/task comm   /link ollama   /ping   /alert   /help
status                  → the offline planner answers; with a live link the LLM tool-loop answers
```

## The fourteen tasks

| # | Task | What it is |
|---|---|---|
| 01 | **OPS** · Command Overview | Bridge wall: chronometer, telemetry, palette, task launcher, agent links, workflow queue, LLM overview, agent trace, event log |
| 02 | **ARCHIVE** · File Manager | Locations / directory / inspect; previews text, hands files to LOG or IMAGER |
| 03 | **LOG** · Editor | Path-aware text editor, save/autosave drafts, quick documents, "summarise with agent" |
| 04 | **CONSOLE** · Shell | Real bash in Electron, VFS mini-shell in the browser; built-ins for theme, tasks, calc, agent, workflows |
| 05 | **COMPUTE** · Calculator | Full scientific expression keypad + tape (safe parser, no eval) |
| 06 | **CHRONO** · Clock & Timers | Ship clock, world clocks, stopwatch with laps, countdown timer, month calendar |
| 07 | **AUDIO** · Synthesis | Five generative ambient tracks (Web Audio, no files), live analyser visualiser, soundboard |
| 08 | **IMAGER** · Image Viewer | Six built-in LCARS plates + local images, zoom/rotate, send to studio |
| 09 | **STUDIO** · Drawing | Pointer-drawn canvas (brush, eraser, line, rect), theme colour swatches, undo, save PNG via the bridge |
| 10 | **COMM** · Agent Channel | Streaming chat with the agent core: tool-call cards, sessions, quick prompts, abort |
| 11 | **AGENT** · Workflows & Links | Run/monitor workflows live, edit or write JSON workflows, run history, agent link health |
| 12 | **LLM** · Model Overview | Link card, context-window breakdown, throughput sparkline, agent loop trace, tool registry, generation log |
| 13 | **SYS** · Diagnostics | CPU cores, load, memory, storage, thermal, uptime, system info, top processes |
| 14 | **CONF** · Configuration | All 24 palettes grouped, sound, identity, agent-link editor, export/reset state, fullscreen |

## Palettes — standard canon + LCARS 2027

`css/themes.css` holds 24 complete palettes selected by `data-lcars-palette` on `<html>` (each defines the
sixteen semantic roles `--lcars-frame … --lcars-flash`):

- **Standard (8):** `tng-2369` (default), `tng-2357`, `tng-2375`, `tng-2379`, `picard`, `lower-decks`,
  `lower-decks-padd`, `nemesis-blue` — canon hex values from the LCARS Web Design project.
- **LCARS 2027 (16):** `luminous-blue`, `bio-teal`, `champagne-warm`, `dusk-indigo`, `energy-orange`,
  `digital-earth`, `heat-map`, `riso-fluorescent`, `deep-teal`, `matcha-clay`, `butter-cherry`,
  `olive-botanical`, `clay-terracotta`, `mineral-greige`, `pop-pink`, `eclipse-neon`.

`T` cycles all 24 in order; CONF shows them as live swatches (each swatch carries its own
`data-lcars-palette` so the previews resolve with CSS alone).

## Agent layer

- **Links** (`js/agent/links.js`) — OpenAI-compatible endpoints (Hermes gateway `http://127.0.0.1:8642/v1`
  with `API_SERVER_KEY` as the link key, llama.cpp server `:8080/v1`, any `/v1` host), native Ollama
  (`:11434`), and the built-in **offline ship's computer** which never needs a network. Health pings read
  `/models` or `/api/tags`; status, latency and model roster feed the rails and the AGENT task.
- **LLM client** (`js/agent/llm.js`) — streaming SSE (`/chat/completions`) and Ollama NDJSON (`/api/chat`),
  abort + timeout handling, token estimates, throughput/latency stats history, and graceful offline
  fallback when a link is down.
- **Tools** (`js/agent/tools.js`) — `sys.status`, `clock.now`, `fs.list/read/write`, `notes.append`,
  `task.open/list`, `theme.set/list`, `calc.eval`, `workflow.list/run`, `link.status`.
- **Agent core** (`js/agent/runtime.js`) — chat sessions + a tool loop: the model calls a tool by writing a
  fenced ```` ```tool {"tool":"…","args":{…}} ``` ```` block; the runtime hides the fence from the stream,
  executes the tool, feeds back `OBSERVATION [tool] …`, and loops (max 4 rounds). With the offline link a
  rule-based planner covers `status`, `open log`, `theme next`, `list files`, `read ~/…`, `calc …`,
  `run wf-briefing`, `links`, `tasks`.
- **Workflows** (`js/agent/workflows.js`) — steps of type `tool`, `llm`, `template` with `{{input}}`,
  `{{prev}}`, `{{steps.<id>}}`, `{{steps.<n>}}`, `{{date}}`, `{{time}}` interpolation (also inside tool
  args), optional steps, live events (`wf:run` / `wf:step` / `wf:done`), cancel, run history. Built-ins:
  **SHIFT BRIEFING** (telemetry + clock → LLM three-line briefing → `~/notes/briefing.md`), **ARCHIVE
  TRIAGE**, **DIAGNOSTIC SWEEP**, **RESEARCH BRIEF** (uses input, appends to `~/notes/agent-notes.md`),
  **LOG DISTILLER**.
- **LLM overview** — always on the right rail (link dot, model, context meter, agent state, tok/s, system
  bars) and in full in task 12 (context breakdown, throughput sparkline, loop trace, tool registry,
  generation log); OPS repeats the essentials.

## Architecture

```
index.html                 LCARS shell skeleton: elbow, topbar, left rail, workspace, telemetry rail, footer, boot
electron/main.js           Electron main: kiosk window, IPC (sys, fs, exec, image save, fullscreen), --smoke
electron/preload.js        contextBridge → window.AOS
css/themes.css             24 palettes × 16 semantic roles (standard canon + LCARS 2027)
css/lcars.css              component layer: panels, pills, inputs, readouts, bars, tables, animation
css/os.css                 shell grid, elbow, topbar, rails, footer, boot, dialogs, toasts, responsive
css/apps/<id>.css          one stylesheet per task (14)
js/core/format.js          Fmt helpers (bytes, durations, stardates, tokens, slugs)
js/core/mathexpr.js        safe arithmetic parser (no eval)
js/core/palettes.js        palette manifest (8 + 16)
js/core/store.js           localStorage JSON store + event bus
js/core/ui.js              AOSUI.el, toasts, LCARS dialogs, event log
js/core/audio.js           procedural chirps/klaxons + generative ambient engine
js/core/bridge.js          OS ↔ machine boundary — Electron preload or browser VFS/simulated layer
js/core/themes.js          apply/cycle/persist palettes
js/core/task.js            task registry + router (lazy mount, wipe transitions, persistence)
js/agent/links.js          agent links + health pings
js/agent/llm.js            streaming LLM client + stats + offline fallback
js/agent/tools.js          local tool registry (15 tools)
js/agent/workflows.js      workflow engine + 5 built-ins (UMD, tested)
js/agent/runtime.js        agent core: sessions, streaming fence filter, tool loop, offline planner (UMD, tested)
js/apps/<id>.js            14 task modules (OPS + 13)
js/os.js                   shell bootstrap: rails, readouts, command bar, shortcuts, boot sequence
tests/core.test.cjs        15 node:test unit tests (format, math, palettes vs themes.css, workflows, runtime)
docs/PLATFORM.md           the platform contract every task module is written against
```

## Tests & verification

```bash
npm test          # 15 tests: format, mathexpr, palettes vs themes.css, workflows, runtime (+ offline planner)
npm run smoke     # Electron under Xvfb: mounts all 14 tasks, reports errors/fails, saves electron-smoke.png
```

Current verified state: **15/15 tests pass**; the **Electron smoke run mounts all 14 tasks with 0 errors
and 0 task failures** and returns to OPS (`SMOKE_RESULT {"tasks":14,"mounted":14,"taskFails":[],"errors":[]}`).
In the browser the whole suite was exercised end-to-end: every task renders at 1600×1000 with no console
errors, ARCHIVE → LOG and IMAGER → STUDIO hand-offs work, workflows run and report live step status,
COMM answers through the offline planner when the Hermes link is unreachable, and all 24 palettes apply
from CONF and with the `T` key.

The browser build and the Electron build share every line of UI; `AOSBridge` is the only fork
(`window.AOS` when preloaded by Electron, otherwise the virtual filesystem + simulated telemetry).

## Provenance & licence

MIT. LCARS design grammar, canon palettes and 2027 palettes adapted from the author's
`lcars-web-design` project (MIT); Antonio typeface self-hosted (SIL Open Font License). Star Trek and LCARS
are trademarks of CBS Studios; this is an unaffiliated fan-made interface.
