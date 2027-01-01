import {TAJAK} from './hegyek.js';
// A térkép rajza. Az alaptérkép OpenMapTiles-sémájú.
export const SZINEK = {kek: '#1560c4', piros: '#d3201f', sarga: '#f0b400', zold: '#16873a', lila: '#7a3fa3',
  fekete: '#222222', narancs: '#e8731a', barna: '#7b4a22', feher: '#9a9a9a'};
export const MAGASSAG = [[70, '#7fb27a'], [120, '#a9cb8c'], [180, '#d5dfa0'], [250, '#f2e6a6'], [350, '#ecc97f'], [500, '#d9a05f'], [700, '#b87547'], [900, '#8f5137'], [1050, '#f3ece6']];
export const BICAJ = '#b5127f';
const g = (k, v) => ['==', ['get', k], v];
const benne = (k, ...v) => ['in', ['get', k], ['literal', v]];
const z = (...p) => ['interpolate', ['exponential', 1.5], ['zoom'], ...p];
const F = ['Noto Sans Regular'], FB = ['Noto Sans Bold'];
const szin = ['match', ['get', 'szin'], ...Object.entries(SZINEK).flat(), '#666666'];
const halo = {'text-halo-color': '#fffdf6', 'text-halo-width': 1.6};
// A párhuzamosan futó jelzések egymás mellett
const savban = m => ['*', ['-', ['get', 'i'], ['/', ['-', ['get', 'n'], 1], 2]], m];

export function stilus(szintvonalUrl) {
  const V = (id, sl, x) => ({id, type: 'line', source: 'alap', 'source-layer': sl, layout: {'line-cap': 'round', 'line-join': 'round'}, ...x});
  const K = (id, sl, filter, c, x = {}) => ({id, type: 'fill', source: 'alap', 'source-layer': sl, filter, paint: {'fill-color': c, ...x}});
  const ut = (id, filter, c, kont, sz, minz) => [
    V(id + '-k', 'transportation', {filter, minzoom: minz, paint: {'line-color': kont, 'line-width': z(...sz.map((n, i) => i % 2 ? n + 1.5 : n))}}),
    V(id, 'transportation', {filter, minzoom: minz, paint: {'line-color': c, 'line-width': z(...sz)}})];
  const T = (id, sl, x) => ({id, type: 'symbol', source: 'alap', 'source-layer': sl, ...x});
  return {
    version: 8, projection: {type: 'mercator'},
    sources: {
      alap: {type: 'vector', tiles: ['tt://alap/{z}/{x}/{y}'], minzoom: 0, maxzoom: 14,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://openfreemap.org/">OpenFreeMap</a>'},
      tura: {type: 'vector', tiles: ['tt://tura/{z}/{x}/{y}'], minzoom: 6, maxzoom: 14},
      arnyek: {type: 'raster-dem', tiles: ['tt://domborzat/{z}/{x}/{y}'], tileSize: 512, maxzoom: 12, encoding: 'terrarium',
        attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>, Copernicus'},
      dem: {type: 'raster-dem', tiles: ['tt://domborzat/{z}/{x}/{y}'], tileSize: 512, maxzoom: 12, encoding: 'terrarium'},
      utv: {type: 'geojson', data: {type: 'FeatureCollection', features: []}},
      megallo: {type: 'geojson', data: {type: 'FeatureCollection', features: []}},
      latni: {type: 'geojson', data: {type: 'FeatureCollection', features: []}},
      tajak: {type: 'geojson', data: {type: 'FeatureCollection', features: TAJAK.map(t => ({type: 'Feature', properties: {nev: t.t}, geometry: {type: 'Point', coordinates: t.f}}))}},
      szint: {type: 'vector', tiles: [szintvonalUrl], maxzoom: 15}
    },
    sky: {'sky-color': '#9cc4e4', 'horizon-color': '#eef3f2', 'fog-color': '#e8ece4', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .85},
    layers: [
      {id: 'hatter', type: 'background', paint: {'background-color': '#f6f2e7'}},
      K('mezo', 'landcover', benne('class', 'grass', 'farmland'), ['match', ['get', 'class'], 'grass', '#e6ecc9', '#f4eed9'], {'fill-opacity': .8}),
      K('homok', 'landcover', benne('class', 'sand', 'rock'), '#e9e0cc'),
      K('lakott', 'landuse', benne('class', 'residential', 'commercial', 'industrial', 'retail', 'suburb', 'quarter', 'neighbourhood'), '#eae2d6', {'fill-opacity': .8}),
      K('erdo', 'landcover', g('class', 'wood'), '#c5dba6', {'fill-antialias': false}),
      K('lap', 'landcover', g('class', 'wetland'), '#cfe0d2', {'fill-opacity': .7}),
      {id: 'magassag', type: 'color-relief', source: 'arnyek', layout: {visibility: 'none'},
        paint: {'color-relief-opacity': .9, 'color-relief-color': ['interpolate', ['linear'], ['elevation'], ...MAGASSAG.flat()]}},
      {id: 'domb', type: 'hillshade', source: 'arnyek', paint: {'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 7, .35, 12, .55, 16, .35],
        'hillshade-shadow-color': '#4f5a3f', 'hillshade-highlight-color': '#fffef2', 'hillshade-accent-color': '#6d7a55'}},
      V('park', 'park', {minzoom: 8, paint: {'line-color': '#3f8f4f', 'line-width': 1.5, 'line-opacity': .45, 'line-dasharray': [6, 3]}}),
      K('viz', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], '#a5cde8'),
      V('patak', 'waterway', {minzoom: 9, filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: {'line-color': '#76b0d8',
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 9, ['match', ['get', 'class'], 'river', 1, .3], 16, ['match', ['get', 'class'], 'river', 6, 2]]}}),
      {id: 'szintvonal', type: 'line', source: 'szint', 'source-layer': 'contours', minzoom: 11, paint: {'line-color': '#a5713c',
        'line-width': ['match', ['get', 'level'], 1, 1.1, .5], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, .25, 13, .55]}},
      K('haz', 'building', ['has', 'render_height'], '#d4c9ba', {'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1]}),
      V('osveny', 'transportation', {minzoom: 12, filter: ['all', g('class', 'path'), ['!=', ['get', 'subclass'], 'cycleway']],
        paint: {'line-color': '#6b5540', 'line-width': z(12, .7, 17, 2.2), 'line-dasharray': [3, 1.6]}}),
      V('foldut', 'transportation', {minzoom: 11, filter: g('class', 'track'), paint: {'line-color': '#86673f', 'line-width': z(11, .5, 17, 3), 'line-dasharray': [7, 1.8]}}),
      ...ut('kisut', benne('class', 'minor', 'service'), '#ffffff', '#b9ae9c', [12, .6, 17, 7], 12),
      ...ut('mellekut', benne('class', 'tertiary', 'secondary'), '#fff6c9', '#b9a877', [8, .5, 17, 10], 8),
      ...ut('fout', benne('class', 'primary', 'trunk'), '#ffe09a', '#c09a4a', [6, .7, 17, 12], 6),
      ...ut('autopalya', g('class', 'motorway'), '#f3b27a', '#b9733a', [5, .8, 17, 13], 5),
      V('sin', 'transportation', {minzoom: 8, filter: g('class', 'rail'), paint: {'line-color': '#4b4b4b', 'line-width': z(8, .6, 16, 2.6)}}),
      V('sin2', 'transportation', {minzoom: 12, filter: g('class', 'rail'), paint: {'line-color': '#ffffff', 'line-width': z(12, .5, 16, 1.5), 'line-dasharray': [5, 5]}}),
      V('hatar', 'boundary', {filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: {'line-color': '#8a6f8f', 'line-width': z(4, .8, 12, 3), 'line-dasharray': [5, 2, 1, 2]}}),

      // Bicaj: a vonal szaggatása a burkolatot mutatja
      {id: 'b-utvonal', type: 'line', source: 'tura', 'source-layer': 'bicaj', filter: g('faj', 'utvonal'), layout: {'line-cap': 'round', 'line-join': 'round'},
        paint: {'line-color': BICAJ, 'line-width': z(7, 2, 12, 6, 17, 14), 'line-opacity': .28}},
      ...[['szilard', null], ['murva', [4, 1.5]], ['fold', [1.3, 1.5]]].map(([b, d]) => ({
        id: 'b-ut-' + b, type: 'line', source: 'tura', 'source-layer': 'bicaj',
        filter: ['all', benne('faj', 'kerekparut', 'sav', 'foldut'),
          b === 'szilard' ? ['any', g('burk', 'szilard'), ['all', ['!', ['has', 'burk']], ['!=', ['get', 'faj'], 'foldut']]]
            : b === 'murva' ? g('burk', 'murva') : ['any', g('burk', 'fold'), ['all', ['!', ['has', 'burk']], g('faj', 'foldut')]]],
        paint: {'line-color': BICAJ, 'line-width': z(9, .8, 14, 2, 17, 4), 'line-opacity': ['match', ['get', 'faj'], 'kerekparut', 1, .6], ...(d ? {'line-dasharray': d} : {})}})),

      {id: 'utv-szel', type: 'line', source: 'utv', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#0b5c6f', 'line-width': z(8, 7, 13, 15, 17, 24)}},
      {id: 'utv', type: 'line', source: 'utv', layout: {'line-cap': 'round', 'line-join': 'round'}, paint: {'line-color': '#35d0ee', 'line-width': z(8, 4.5, 13, 12, 17, 20)}},
      {id: 't-alatt', type: 'line', source: 'tura', 'source-layer': 'tura', layout: {'line-cap': 'butt', 'line-join': 'round'},
        paint: {'line-color': '#ffffff', 'line-width': z(8, 2, 13, 5, 17, 8), 'line-offset': z(8, savban(1.2), 13, savban(3.2), 17, savban(5)), 'line-opacity': .75}},
      {id: 't-vonal', type: 'line', source: 'tura', 'source-layer': 'tura', layout: {'line-cap': 'butt', 'line-join': 'round'},
        paint: {'line-color': szin, 'line-width': z(8, 1.2, 13, 3, 17, 5), 'line-offset': z(8, savban(1.2), 13, savban(3.2), 17, savban(5))}},

      {id: 'utnev', type: 'symbol', source: 'alap', 'source-layer': 'transportation_name', minzoom: 14, layout: {'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': F, 'text-size': 11, 'symbol-spacing': 350}, paint: {'text-color': '#5b5040', ...halo}},
      {id: 'szintszam', type: 'symbol', source: 'szint', 'source-layer': 'contours', minzoom: 13, filter: g('level', 1),
        layout: {'symbol-placement': 'line', 'text-field': ['to-string', ['get', 'ele']], 'text-font': F, 'text-size': 10}, paint: {'text-color': '#8a5a2a', ...halo}},
      T('viznev', 'water_name', {layout: {'text-field': ['get', 'name'], 'text-font': F, 'text-size': 12, 'text-max-width': 6}, paint: {'text-color': '#2f6f9f', 'text-halo-color': '#dbeaf4', 'text-halo-width': 1}}),
      {id: 'b-ref', type: 'symbol', source: 'tura', 'source-layer': 'bicaj', minzoom: 9, filter: ['all', g('faj', 'utvonal'), ['has', 'ref']],
        layout: {'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['get', 'ref'], 'text-font': FB, 'text-size': 11, 'text-rotation-alignment': 'viewport'}, paint: {'text-color': BICAJ, 'text-halo-color': '#fff', 'text-halo-width': 2.5}},
      {id: 'pont', type: 'symbol', source: 'tura', 'source-layer': 'pont', minzoom: 10, filter: ['!=', ['get', 'faj'], 'szerviz'],
        layout: {'icon-image': ['concat', 'pont-', ['get', 'faj']], 'icon-size': z(10, .7, 16, 1), 'text-field': ['step', ['zoom'], '', 13, ['coalesce', ['get', 'nev'], '']],
          'text-font': F, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8,
          'symbol-sort-key': ['match', ['get', 'faj'], 'vasut', 0, 'kilato', 1, 'forras', 2, 'haz', 3, 'busz', 9, 5]}, paint: {'text-color': '#33302a', ...halo}},
      {id: 'megallo', type: 'symbol', source: 'megallo', minzoom: 14, layout: {'icon-image': 'pont-busz', 'icon-size': z(14, .8, 16, 1), 'icon-overlap': ['step', ['zoom'], 'never', 15, 'always'],
        'text-field': ['step', ['zoom'], '', 15, ['get', 'nev']], 'text-font': F, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8}, paint: {'text-color': '#2c4f70', ...halo}},
      {id: 'pont-szerviz', type: 'symbol', source: 'tura', 'source-layer': 'pont', minzoom: 12, filter: g('faj', 'szerviz'), layout: {visibility: 'none', 'icon-image': 'pont-szerviz'}},
      {id: 't-jel', type: 'symbol', source: 'tura', 'source-layer': 'tura', minzoom: 12,
        layout: {'symbol-placement': 'line', 'symbol-spacing': 190, 'icon-image': ['concat', 'jel-', ['get', 'szin'], '-', ['get', 'alak']],
          'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'icon-size': z(12, .75, 16, 1.1),
          'icon-offset': ['match', ['-', ['*', 2, ['get', 'i']], ['-', ['get', 'n'], 1]], ...[-4, -3, -2, -1, 0, 1, 2, 3].flatMap(i => [i, ['literal', [i * 10, 0]]]), ['literal', [40, 0]]]}},
      {id: 'latni', type: 'symbol', source: 'latni', minzoom: 10, filter: ['any', ['>=', ['zoom'], 13], ['!', benne('faj', 'templom', 'muzeum', 'emlek', 'barlang', 'to')]], layout: {'icon-overlap': ['step', ['zoom'], 'never', 13.5, 'always'], 'icon-image': ['concat', 'pont-', ['get', 'faj']], 'icon-size': z(11, .75, 16, 1.05),
        'text-field': ['step', ['zoom'], '', 12.5, ['get', 'nev']], 'text-font': F, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8, 'symbol-sort-key': ['get', 's']},
        paint: {'text-color': '#4a2b5c', ...halo}},
      T('csucs', 'mountain_peak', {minzoom: 10, filter: ['has', 'name'], layout: {'icon-image': 'pont-csucs', 'text-field': ['concat', ['get', 'name'], ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], '']], 'text-font': F, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, .6], 'symbol-sort-key': ['get', 'rank']}, paint: {'text-color': '#5a3a1a', ...halo}}),
      T('falu', 'place', {minzoom: 9, filter: benne('class', 'village', 'hamlet', 'suburb', 'isolated_dwelling'), layout: {'text-field': ['get', 'name'], 'text-font': F, 'text-size': z(9, 11, 15, 16), 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20]}, paint: {'text-color': '#3b362d', ...halo}}),
      {id: 'tajnev', type: 'symbol', source: 'tajak', minzoom: 7.5, maxzoom: 12, layout: {'text-field': ['get', 'nev'], 'text-transform': 'uppercase', 'text-letter-spacing': .18, 'text-font': FB, 'text-size': z(7.5, 10, 12, 16), 'text-max-width': 9, 'text-padding': 8},
        paint: {'text-color': '#6b4423', 'text-halo-color': '#fffdf6', 'text-halo-width': 2}},
      T('varos', 'place', {filter: benne('class', 'city', 'town'), layout: {'text-field': ['get', 'name'], 'text-font': FB, 'text-size': z(6, 12, 13, 20), 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20]}, paint: {'text-color': '#25221c', ...halo}})
    ]
  };
}

// Túra nézet: a jelzések elöl, a bicajlehetőség halványabb. Bicaj nézetben fordítva.
export function nezet(map, mod) {
  const b = mod === 'bicaj', d = mod === 'domborzat';
  map.setLayoutProperty('magassag', 'visibility', d ? 'visible' : 'none');
  for (const id of ['mezo', 'homok', 'lakott', 'erdo', 'lap']) map.setLayoutProperty(id, 'visibility', d ? 'none' : 'visible');
  map.setPaintProperty('domb', 'hillshade-exaggeration', d ? ['interpolate', ['linear'], ['zoom'], 7, .55, 12, .8, 16, .55] : ['interpolate', ['linear'], ['zoom'], 7, .35, 12, .55, 16, .35]);
  map.setPaintProperty('t-vonal', 'line-opacity', b ? .45 : d ? .7 : 1);
  map.setPaintProperty('t-alatt', 'line-opacity', b ? .3 : .75);
  map.setLayoutProperty('t-jel', 'visibility', b ? 'none' : 'visible');
  map.setLayoutProperty('pont-szerviz', 'visibility', b ? 'visible' : 'none');
  map.setPaintProperty('b-utvonal', 'line-opacity', b ? .55 : d ? .12 : .28);
  for (const k of ['szilard', 'murva', 'fold']) {
    map.setPaintProperty('b-ut-' + k, 'line-opacity', b ? 1 : d ? .25 : ['match', ['get', 'faj'], 'kerekparut', .9, .5]);
    map.setPaintProperty('b-ut-' + k, 'line-width', b ? z(9, 1.2, 14, 3.2, 17, 6) : z(9, .8, 14, 2, 17, 4));
  }
}

// --- Ikonok vászonra rajzolva ---
function jelRajz(c, szin, alak) {
  c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1;
  c.beginPath(); c.roundRect(1, 1, 18, 18, 3); c.fill(); c.stroke();
  c.fillStyle = c.strokeStyle = SZINEK[szin] || '#666';
  const p = (...k) => { c.beginPath(); k.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); };
  const r = (...k) => c.fillRect(...k);
  ({
    sav: () => r(3, 7, 14, 6), kereszt: () => { r(8, 3, 4, 14); r(3, 8, 14, 4); }, haromszog: () => p([10, 3], [17, 16], [3, 16]),
    negyzet: () => r(5, 5, 10, 10), kor: () => { c.lineWidth = 3; c.beginPath(); c.arc(10, 10, 5, 0, 7); c.stroke(); },
    omega: () => { c.lineWidth = 3; c.beginPath(); c.arc(10, 10, 5, Math.PI, 0); c.lineTo(15, 16); c.moveTo(5, 10); c.lineTo(5, 16); c.stroke(); },
    rom: () => { r(5, 4, 4, 12); r(5, 12, 11, 4); }, tanosveny: () => p([3, 3], [8, 3], [17, 12], [17, 17], [12, 17], [3, 8]),
    emlek: () => { r(8, 4, 4, 12); r(5, 13, 10, 3); }, zarandok: () => { r(8, 3, 4, 14); r(5, 6, 10, 3); }, forras: () => { c.beginPath(); c.arc(10, 10, 6, 0, 7); c.fill(); }
  }[alak] || (() => r(3, 7, 14, 6)))();
}
const PONTOK = {
  templom: ['#6a4a86', c => { c.rect(9, 2, 2, 7); c.rect(7, 4, 6, 2); c.moveTo(4, 17); c.lineTo(4, 12); c.lineTo(10, 7.5); c.lineTo(16, 12); c.lineTo(16, 17); }],
  kastely: ['#6a4a86', c => { c.moveTo(3, 9); c.lineTo(10, 4); c.lineTo(17, 9); c.closePath(); c.rect(4, 10, 2.5, 6); c.rect(8.7, 10, 2.5, 6); c.rect(13.5, 10, 2.5, 6); }],
  muzeum: ['#6a4a86', c => { c.moveTo(4, 16); c.lineTo(4, 5); c.lineTo(7, 5); c.lineTo(10, 10); c.lineTo(13, 5); c.lineTo(16, 5); c.lineTo(16, 16); c.lineTo(13.5, 16); c.lineTo(13.5, 9.5); c.lineTo(10, 14.5); c.lineTo(6.5, 9.5); c.lineTo(6.5, 16); }],
  emlek: ['#6a4a86', c => { c.moveTo(10, 3); c.lineTo(12, 8); c.lineTo(17, 8.3); c.lineTo(13, 11.5); c.lineTo(14.5, 17); c.lineTo(10, 13.8); c.lineTo(5.5, 17); c.lineTo(7, 11.5); c.lineTo(3, 8.3); c.lineTo(8, 8); }],
  termeszet: ['#2f7d3b', c => { c.moveTo(4, 16); c.bezierCurveTo(3, 7, 9, 4, 16, 4); c.bezierCurveTo(16, 11, 13, 16, 4, 16); }],
  vizeses: ['#1b74c5', c => { c.rect(4, 4, 3, 9); c.rect(8.5, 4, 3, 11); c.rect(13, 4, 3, 9); }],
  to: ['#4a9bd8', c => { c.ellipse(10, 10.5, 7, 4, 0, 0, 7); }],
  forras: ['#1b74c5', c => { c.moveTo(10, 4); c.bezierCurveTo(16, 11, 14, 16, 10, 16); c.bezierCurveTo(6, 16, 4, 11, 10, 4); }],
  ivoviz: ['#4a9bd8', c => { c.moveTo(6, 5); c.lineTo(14, 5); c.lineTo(13, 15); c.lineTo(7, 15); }],
  kilato: ['#8a4b12', c => { c.rect(6, 4, 8, 4); c.moveTo(8, 8); c.lineTo(12, 8); c.lineTo(14, 16); c.lineTo(6, 16); }],
  kilatopont: ['#8a4b12', c => { c.moveTo(10, 10); c.lineTo(4, 7); c.lineTo(4, 13); c.closePath(); c.moveTo(10, 10); c.lineTo(16, 7); c.lineTo(16, 13); c.closePath(); c.moveTo(10, 10); c.lineTo(7, 4); c.lineTo(13, 4); }],
  haz: ['#a33a1c', c => { c.moveTo(10, 4); c.lineTo(17, 10); c.lineTo(14.5, 10); c.lineTo(14.5, 16); c.lineTo(5.5, 16); c.lineTo(5.5, 10); c.lineTo(3, 10); }],
  esohaz: ['#7a6a55', c => { c.moveTo(10, 4); c.lineTo(17, 9); c.lineTo(3, 9); c.closePath(); c.rect(5, 9, 2, 7); c.rect(13, 9, 2, 7); }],
  kemping: ['#2f7d3b', c => { c.moveTo(10, 4); c.lineTo(17, 16); c.lineTo(12, 16); c.lineTo(10, 11); c.lineTo(8, 16); c.lineTo(3, 16); }],
  barlang: ['#333333', c => { c.arc(10, 11, 6, Math.PI, 0); c.lineTo(16, 16); c.lineTo(4, 16); }],
  var: ['#6b4a3a', c => { c.moveTo(4, 5); c.lineTo(7, 5); c.lineTo(7, 7); c.lineTo(8.5, 7); c.lineTo(8.5, 5); c.lineTo(11.5, 5); c.lineTo(11.5, 7); c.lineTo(13, 7); c.lineTo(13, 5); c.lineTo(16, 5); c.lineTo(16, 16); c.lineTo(4, 16); }],
  vasut: ['#0b3a75', c => { c.roundRect(5, 4, 10, 10, 2); c.moveTo(6, 17); c.lineTo(8, 14); c.lineTo(12, 14); c.lineTo(14, 17); }],
  busz: ['#3c6e9e', c => { c.roundRect(4, 5, 12, 9, 2); c.rect(5, 14, 2, 2); c.rect(13, 14, 2, 2); }],
  szerviz: [BICAJ, c => { c.arc(6, 12, 3.2, 0, 7); c.moveTo(17.2, 12); c.arc(14, 12, 3.2, 0, 7); c.rect(6, 6, 8, 2); }]
};
export function ikon(nev) {
  const A = 3, v = document.createElement('canvas');
  v.width = v.height = 20 * A;
  const c = v.getContext('2d');
  c.scale(A, A);
  const [fajta, a, b] = nev.split('-');
  if (fajta === 'jel') jelRajz(c, a, b);
  else if (a === 'csucs') { c.fillStyle = '#6b4423'; c.beginPath(); c.moveTo(10, 5); c.lineTo(15, 14); c.lineTo(5, 14); c.fill(); }
  else if (PONTOK[a]) {
    const [sz, rajz] = PONTOK[a];
    c.fillStyle = sz; c.strokeStyle = '#fff'; c.lineWidth = 1.2;
    c.beginPath(); c.arc(10, 10, 9.2, 0, 7); c.fill(); c.stroke();
    c.translate(10, 10); c.scale(.72, .72); c.translate(-10, -10);
    c.fillStyle = '#fff'; c.beginPath(); rajz(c); c.fill();
  } else return null;
  return v;
}
