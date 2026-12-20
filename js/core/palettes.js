/* AOSPalettes — 24 LCARS palettes: 8 standard canon eras + 16 LCARS 2027.
   Pure data (UMD: window.AOSPalettes / module.exports). CSS lives in themes.css. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AOSPalettes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STANDARD = [
    { id: 'tng-2369', name: 'TNG 2369', era: '2369', group: 'standard', note: 'Classic Enterprise-D — golden-tanoi frame, neon-carrot actions, anakiwa data, lilac nav.' },
    { id: 'tng-2357', name: 'TNG 2357', era: '2357', group: 'standard', note: 'Early TNG — fewer colours, tanoi / anakiwa / lilac and pale canary.' },
    { id: 'tng-2375', name: 'TNG 2375', era: '2375', group: 'standard', note: 'Later TNG films — wider blues, periwinkle data highlights.' },
    { id: 'tng-2379', name: 'TNG 2379', era: '2379', group: 'standard', note: 'Nemesis era — cooler frame, gold reserved for primary actions.' },
    { id: 'picard', name: 'Picard', era: '2385', group: 'standard', note: 'Star Trek: Picard — darker, flatter, cool grey-blue with orange-red.' },
    { id: 'lower-decks', name: 'Lower Decks', era: '2380', group: 'standard', note: 'Bright, orange-forward, playful.' },
    { id: 'lower-decks-padd', name: 'LD PADD', era: '2380', group: 'standard', note: 'Lower Decks PADD — blue-forward handheld look.' },
    { id: 'nemesis-blue', name: 'Nemesis Blue', era: '2379', group: 'standard', note: 'Cool blue command variant.' }
  ];
  const MODERN = [
    { id: 'luminous-blue', name: 'Luminous Blue', era: '2027', group: '2027', note: 'WGSN 2027 colour of the year — deep luminous blue, warm alert accent.' },
    { id: 'bio-teal', name: 'Bio Teal', era: '2027', group: '2027', note: 'Restorative biophilia: teal + olive on dark ground.' },
    { id: 'champagne-warm', name: 'Champagne Warm', era: '2027', group: '2027', note: 'Champagne and greige warmth with espresso text.' },
    { id: 'dusk-indigo', name: 'Dusk Indigo', era: '2027', group: '2027', note: 'Analogous indigo-violet family with apricot complement.' },
    { id: 'energy-orange', name: 'Energy Orange', era: '2027', group: '2027', note: 'High-energy orange with split-complementary teal accent.' },
    { id: 'digital-earth', name: 'Digital Earth', era: '2027', group: '2027', note: 'Sustainable earth tones: olive, clay, ochre.' },
    { id: 'heat-map', name: 'Heat Map', era: '2027', group: '2027', note: 'Violet to yellow heat gradient energy.' },
    { id: 'riso-fluorescent', name: 'Riso Fluorescent', era: '2027', group: '2027', note: 'Two-ink riso blue with fluorescent pink accent.' },
    { id: 'deep-teal', name: 'Deep Teal', era: '2027', group: '2027', note: 'Deep teal with cloud-white data fields.' },
    { id: 'matcha-clay', name: 'Matcha Clay', era: '2027', group: '2027', note: 'Matcha green and terracotta clay pairing.' },
    { id: 'butter-cherry', name: 'Butter Cherry', era: '2027', group: '2027', note: 'Butter yellow with cherry chrome red accent.' },
    { id: 'olive-botanical', name: 'Olive Botanical', era: '2027', group: '2027', note: 'Muted olive family with botanical secondary tones.' },
    { id: 'clay-terracotta', name: 'Clay Terracotta', era: '2027', group: '2027', note: 'Warm clay and terracotta with cool nav accent.' },
    { id: 'mineral-greige', name: 'Mineral Greige', era: '2027', group: '2027', note: 'Low-chroma greige mineral palette with one loud accent.' },
    { id: 'pop-pink', name: 'Pop Pink', era: '2027', group: '2027', note: 'Dopamine design: vibrant pink with cyan data accent.' },
    { id: 'eclipse-neon', name: 'Eclipse Neon', era: '2027', group: '2027', note: 'Dark-mode neon: cyan frame, green data, purple nav.' }
  ];
  const LIST = STANDARD.concat(MODERN);
  const byId = {};
  LIST.forEach(function (p, i) { p.index = i; byId[p.id] = p; });
  return {
    list: LIST,
    standard: STANDARD,
    modern: MODERN,
    defaultId: 'tng-2369',
    byId: function (id) { return byId[id] || null; },
    indexOf: function (id) { const p = byId[id]; return p ? p.index : 0; },
    groupLabel: function (p) { return p.group === '2027' ? '2027' : 'STANDARD · ' + p.era; }
  };
});
