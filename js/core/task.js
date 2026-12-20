/* AOSTasks — windowless task registry & router.
   Every app registers one def; the router mounts a task into #task-host on
   first show and keeps it alive (hidden) afterwards, so state persists while
   the visible task owns the whole workspace. */
(function (global) {
  'use strict';
  const defs = new Map();
  const roots = new Map();
  let curId = null;

  function register(def) {
    if (!def || !def.id) throw new Error('AOSTasks.register: task needs an id');
    def.no = def.no || (defs.size + 1);
    def.name = def.name || def.id.toUpperCase();
    def.glyph = def.glyph || '◉';
    def.color = def.color || 'data-2';
    def.title = def.title || (def.name + ' // ' + (def.tagline || 'TASK'));
    defs.set(def.id, def);
    if (global.AOSStore) global.AOSStore.emit('task:registered', def);
    return def;
  }

  function list() { return Array.from(defs.values()).sort(function (a, b) { return a.no - b.no; }); }
  function get(id) { return defs.get(id) || null; }
  function current() { return curId ? defs.get(curId) || null : null; }
  function findByName(q) {
    q = String(q || '').toLowerCase().trim();
    if (!q) return null;
    const all = list();
    return all.find(function (d) { return d.id === q || d.name.toLowerCase() === q || d.title.toLowerCase() === q; }) ||
      all.find(function (d) { return d.name.toLowerCase().indexOf(q) === 0 || d.id.indexOf(q) === 0; }) ||
      all.find(function (d) { return d.title.toLowerCase().indexOf(q) !== -1; }) || null;
  }

  function host() { return document.getElementById('task-host'); }

  function mount(def) {
    const root = document.createElement('section');
    root.className = 'task task-' + def.id;
    root.id = 'task-' + def.id;
    root.dataset.task = def.id;
    root.hidden = true;
    root.setAttribute('aria-label', def.title || def.name);
    host().appendChild(root);
    roots.set(def.id, root);
    try {
      def.mount(root, { id: def.id, def: def });
    } catch (e) {
      if (global.console) console.error('[AOSTasks] mount failed for ' + def.id + ':', e);
      const box = document.createElement('div');
      box.className = 'task-error';
      box.textContent = 'TASK ' + def.id.toUpperCase() + ' FAILED TO INITIALISE — ' + (e && e.message ? e.message : e);
      root.appendChild(box);
    }
    return root;
  }

  function show(id, opts) {
    const def = defs.get(id);
    if (!def) return false;
    if (!roots.has(id)) mount(def);
    const next = roots.get(id);
    if (curId && curId !== id) {
      const prev = roots.get(curId);
      const pd = defs.get(curId);
      if (prev) { prev.classList.remove('active'); prev.hidden = true; }
      if (pd && pd.onHide) { try { pd.onHide(); } catch (e) { if (global.console) console.error(e); } }
    }
    next.hidden = false;
    if (!next.classList.contains('active') || curId !== id) {
      next.classList.remove('active');
      void next.offsetWidth;               /* restart the LCARS wipe */
      next.classList.add('active');
    }
    curId = id;
    try { if (def.onShow) def.onShow(next); } catch (e) { if (global.console) console.error(e); }
    if (global.AOSStore) {
      global.AOSStore.set('task', id);
      global.AOSStore.emit('task:change', def);
    }
    if ((!opts || opts.silent !== true) && global.AOSAudio) global.AOSAudio.click();
    return true;
  }

  global.AOSTasks = { register: register, show: show, current: current, get: get, list: list, findByName: findByName, roots: roots };
})(window);
