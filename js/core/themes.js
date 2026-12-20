/* AOSTheme — applies one of the 24 palettes (8 standard canon + 16 LCARS 2027)
   to <html data-lcars-palette="…">, cycles them, persists the choice. */
(function (global) {
  'use strict';
  const Store = global.AOSStore;
  const Palettes = global.AOSPalettes;
  let currentId = Palettes.defaultId;

  function info() {
    const p = Palettes.byId(currentId) || Palettes.byId(Palettes.defaultId);
    return {
      id: p.id, name: p.name, group: p.group, era: p.era, note: p.note,
      index: p.index, total: Palettes.list.length, label: Palettes.groupLabel(p)
    };
  }
  function apply(id, opts) {
    const p = Palettes.byId(id) || Palettes.byId(Palettes.defaultId);
    currentId = p.id;
    const root = document.documentElement;
    root.setAttribute('data-lcars-palette', p.id);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) { try { meta.setAttribute('content', '#000000'); } catch (e) {} }
    if (!opts || !opts.silent) {
      Store.set('theme', p.id);
      Store.emit('theme:change', info());
    }
  }
  function cycle(dir) {
    const list = Palettes.list;
    const next = list[(Palettes.indexOf(currentId) + (dir || 1) + list.length) % list.length];
    apply(next.id);
    if (global.AOSAudio) global.AOSAudio.click();
    return info();
  }
  function set(id) {
    if (!Palettes.byId(id)) return null;
    if (id === currentId) return info();
    apply(id);
    if (global.AOSAudio) global.AOSAudio.click();
    return info();
  }
  function init() {
    const saved = Store.get('theme', Palettes.defaultId);
    apply(Palettes.byId(saved) ? saved : Palettes.defaultId, { silent: true });
  }
  global.AOSTheme = { init: init, apply: apply, set: set, cycle: cycle, current: info, info: info };
})(window);
