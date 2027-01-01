import {Map as Terkep, Marker, ScaleControl, AttributionControl, addProtocol} from './lib/maplibre-gl.mjs';
import * as F from './forras.js';
import {stilus, nezet, ikon, BICAJ, MAGASSAG} from './stilus.js';
import {TAJAK, foldtan} from './hegyek.js';
import {tervezo} from './terv.js';
import {Menetrend, nap} from './menetrend.js';
import {nap2, hm, kod, fok, idojaras} from './ido.js';
import {keres} from './kereso.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const mb = b => b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
const tarol = {get: k => { try { return JSON.parse(localStorage.getItem('turaterkep.' + k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('turaterkep.' + k, JSON.stringify(v)); } catch { /* privát mód */ } }};
let uzIdo;
function uzen(s, ms = 4000) { $('uzenet').textContent = s; $('uzenet').hidden = false; clearTimeout(uzIdo); uzIdo = setTimeout(() => $('uzenet').hidden = true, ms); }

await F.indul();

// --- Térkép ---
addProtocol('tt', async ({url}, a) => {
  const [nev, z, x, y] = url.slice(5).split('/');
  const d = await F.csempe(nev, +z, +x, +y, a.signal);
  if (d) return {data: d};
  if (nev === 'domborzat') throw new Error('Nincs domborzat itt');
  return {data: new ArrayBuffer(0)};
});
const beall = {demUrlPattern: '{z}/{x}/{y}', cacheSize: 60, encoding: 'terrarium', maxzoom: 12, timeoutMs: 20000};
const szint = new mlcontour.DemSource({url: beall.demUrlPattern, encoding: 'terrarium', maxzoom: 12, worker: false});
szint.manager = new mlcontour.LocalDemManager({...beall, getTile: async (url, a) => {
  const d = await F.csempe('domborzat', ...url.split('/').map(Number), a.signal);
  if (!d) throw new Error('Nincs domborzat itt');
  return {data: new Blob([d])};
}});
szint.setupMaplibre({addProtocol});

const mentett = tarol.get('nezet') || {center: [18.95, 47.72], zoom: 10.5, bearing: 0, pitch: 0};
const map = new Terkep({container: 'terkep', ...mentett, maxPitch: 75, maxZoom: 18.5, minZoom: 5, attributionControl: false,
  style: stilus(szint.contourProtocolUrl({multiplier: 1, overzoom: 1, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours',
    thresholds: {11: [50, 200], 13: [20, 100], 14: [10, 50]}}))});
map.addControl(new AttributionControl({compact: true}), 'bottom-right');
map.addControl(new ScaleControl({maxWidth: 110}), 'bottom-right');
window.terkep = map;
map.setMissingStyleImageResolver(id => {
  const v = ikon(id);
  if (v && !map.hasImage(id)) map.addImage(id, v.getContext('2d').getImageData(0, 0, v.width, v.height), {pixelRatio: 3});
});
setTimeout(() => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 5000);
let netHiba = 0, dombHiba = false;
map.on('error', e => {
  console.warn(e.error?.message || e);
  if (['arnyek', 'dem'].includes(e.sourceId) && navigator.onLine && !allapotKesz && !dombHiba) { dombHiba = true; uzen('A domborzat online most akadozik. A letöltött országos térképpel biztosan megy.', 7000); }
  if (!navigator.onLine && Date.now() - netHiba > 60000 && !allapotKesz) { netHiba = Date.now(); uzen('Nincs net, és az országos térkép még nincs letöltve.'); }
});
map.on('moveend', () => tarol.set('nezet', {center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch()}));

// --- Látnivalók ---
let leirasok = [];
async function latnivalok() {
  try { leirasok = await F.leirasok(); } catch (e) { return console.warn('Nincs leírás', e); }
  const tesz = () => map.getSource('latni').setData({type: 'FeatureCollection', features: leirasok.flatMap((e, i) => e[2] === 'csucs' ? [] :   // a csúcsoknak saját rétegük van; az ismétlődő ikonokat az ütközésvizsgálat rejti el
    
    [{type: 'Feature', properties: {i, faj: e[2], nev: e[3], s: i}, geometry: {type: 'Point', coordinates: [e[0], e[1]]}}])});
  map.getSource('latni') ? tesz() : map.once('style.load', tesz);
}
latnivalok();
const tav = (a, b, c, d) => Math.hypot((a - c) * 75, (b - d) * 111.2);   // km
const egyszeru = s => (s || '').toLowerCase().replace(/[^a-záéíóöőúüű]/g, '');
function leirasa(nev, lon, lat, faj) {
  const n = egyszeru(nev), km = faj === 'csucs' ? 1.2 : .25;
  const kozel = leirasok.filter(e => tav(e[0], e[1], lon, lat) < km);
  return kozel.find(e => n && (egyszeru(e[3]).includes(n) || n.includes(egyszeru(e[3])))) || (faj !== 'csucs' && kozel.find(e => e[2] === faj)) || null;
}
const wiki = e => `<p class="leiras">${esc(e[5])}</p><p><small>Forrás: <a href="https://hu.wikipedia.org/wiki/${encodeURIComponent(e[4].replaceAll(' ', '_'))}" target="_blank" rel="noopener">Wikipédia: ${esc(e[4])}</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.hu" target="_blank" rel="noopener">CC BY-SA 4.0</a>, rövidítve</small></p>`;
const foldtanHtml = f => `<h3>Hogyan alakult ki?</h3><p class="leiras">${esc(f.k)}</p><h3>Kőzet</h3><p class="leiras">${esc(f.z)}</p>${f.altalanos ? `<p><small>Általában a hegységre igaz (${esc(f.taj)}); egy-egy csúcson eltérhet.</small></p>` : ''}`;

// --- Nézetek, 3D ---
let mod = tarol.get('mod') || 'tura', haromd = false;
function modBe(m) {
  mod = m; tarol.set('mod', m);
  document.querySelectorAll('[data-mod]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mod === m));
  nezet(map, m);
}
document.querySelectorAll('[data-mod]').forEach(b => b.onclick = () => modBe(b.dataset.mod));
function haromdBe(be, mozog = true) {
  haromd = be;
  $('haromd').setAttribute('aria-pressed', be);
  map.setTerrain(be ? {source: 'dem', exaggeration: 1.3} : null);
  if (mozog) map.easeTo({pitch: be ? 62 : 0, duration: 800});
}
$('haromd').onclick = () => haromdBe(!haromd);
map.once('style.load', () => { modBe(mod); if (mentett.pitch > 20) haromdBe(true, false); });
const eszak = () => { const r = map.getBearing(); $('eszak').hidden = Math.abs(r) < 1; $('eszak').firstElementChild.style.transform = `rotate(${-r}deg)`; };
map.on('rotate', eszak); eszak();
$('eszak').onclick = () => map.easeTo({bearing: 0});

// --- Saját pozíció ---
let figyelo = null, koveti = false, jelolo, irany = null, utolso;
const elem = document.createElement('div'); elem.innerHTML = '<div class="en"></div>';
function iranyKap(e) {
  const h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
  if (h == null) return;
  irany = h;
  if (jelolo) { elem.firstChild.classList.add('irany'); jelolo.setRotation(h); }
}
async function iranytu() {
  try { if (await DeviceOrientationEvent.requestPermission?.() === 'denied') return; } catch { return; }
  addEventListener('deviceorientation', iranyKap);
  addEventListener('deviceorientationabsolute', iranyKap);
}
function pozicio(p) {
  const c = p.coords, hely = [c.longitude, c.latitude];
  const elso = !utolso; utolso = hely;
  jelolo ||= new Marker({element: elem, rotationAlignment: 'map', pitchAlignment: 'map'}).setLngLat(hely).addTo(map);
  jelolo.setLngLat(hely);
  if (irany == null && c.heading != null && c.speed > .7) { elem.firstChild.classList.add('irany'); jelolo.setRotation(c.heading); }
  $('sav').hidden = false;
  $('savadat').textContent = [c.altitude != null ? `${Math.round(c.altitude)} m tszf.` : null, `±${Math.round(c.accuracy)} m`].filter(Boolean).join(' · ');
  terv.helyzet(c);
  if (koveti) map.easeTo({center: hely, zoom: elso ? Math.max(map.getZoom(), 14.5) : map.getZoom(), duration: 700});
}
function koves(be) { koveti = be; $('hely').setAttribute('aria-pressed', be); }
function helyLe() { navigator.geolocation.clearWatch(figyelo); figyelo = null; utolso = null; jelolo?.remove(); jelolo = null; koves(false); $('sav').hidden = true; $('ebren').checked = false; ebren(false); }
$('hely').onclick = () => {
  if (figyelo != null && koveti) return helyLe();
  koves(true);
  if (figyelo != null) { if (utolso) map.easeTo({center: utolso, zoom: Math.max(map.getZoom(), 14.5)}); return; }
  iranytu();
  figyelo = navigator.geolocation.watchPosition(pozicio, h => {
    if (h.code === 1) { helyLe(); uzen('A helymeghatározás tiltva van. Engedélyezd: Beállítások › Adatvédelem › Helymeghatározás › Safari.', 8000); }
    else if (!utolso) uzen('Még nincs GPS-jel.');
  }, {enableHighAccuracy: true, maximumAge: 2000, timeout: 30000});
};
map.on('dragstart', () => { if (figyelo != null) koves(false); });
let zar = null;
async function ebren(be) {
  if (be) { try { zar ||= await navigator.wakeLock.request('screen'); zar.onrelease = () => { zar = null; }; } catch { uzen('Ez a böngésző nem tudja ébren tartani a képernyőt.'); $('ebren').checked = false; } }
  else { zar?.release(); zar = null; }
}
$('ebren').onchange = e => ebren(e.target.checked);
document.addEventListener('visibilitychange', () => { if (!document.hidden && ($('ebren').checked || letoltes)) ebren(true); });

// --- Lap ---
function lap(html) { $('tartalom').innerHTML = html; $('lap').hidden = false; $('lap').scrollTop = 0; $('tartalom').querySelectorAll('[data-ikon]').forEach(e => { const v = ikon(e.dataset.ikon); if (v) e.replaceWith(v); }); }
$('bezar').onclick = () => { $('lap').hidden = true; kjel?.remove(); };
const SZNEV = {kek: 'Kék', piros: 'Piros', sarga: 'Sárga', zold: 'Zöld', lila: 'Lila', fekete: 'Fekete', narancs: 'Narancs', barna: 'Barna', feher: 'Fehér'};
const ALNEV = {sav: 'sáv', kereszt: 'kereszt', haromszog: 'háromszög', negyzet: 'négyzet', kor: 'körtúra', omega: 'barlang', rom: 'rom', tanosveny: 'tanösvény', emlek: 'emlékhely', zarandok: 'zarándokút', forras: 'forrás'};
const PNEV = {telepules: 'Település', csucs: 'Csúcs', pont: 'Megadott pont', forras: 'Forrás', ivoviz: 'Ivóvíz', kilato: 'Kilátó', kilatopont: 'Kilátópont', haz: 'Turistaház', esohaz: 'Esőház', kemping: 'Kemping', barlang: 'Barlang', var: 'Vár, rom', kastely: 'Kastély', templom: 'Templom, kápolna', muzeum: 'Múzeum', emlek: 'Műemlék, látnivaló', termeszet: 'Természeti érték', vizeses: 'Vízesés', to: 'Tó', vasut: 'Vasútállomás, megálló', busz: 'Buszmegálló', szerviz: 'Kerékpárszerviz, -bolt'};
const BNEV = {utvonal: 'Kijelölt kerékpáros útvonal', kerekparut: 'Kerékpárút', sav: 'Kerékpársáv', foldut: 'Földút, ösvény'};
const BURK = {szilard: 'szilárd burkolat', murva: 'murva, zúzott kő', fold: 'föld'};
const sor = (ik, cim, al) => `<div class="sor">${ik}<div>${esc(cim)}${al ? `<small>${esc(al)}</small>` : ''}</div></div>`;
const vonalka = (sz, d = '', v = 4) => `<svg viewBox="0 0 40 12" aria-hidden="true"><path d="M2 6h36" stroke="${sz}" stroke-width="${v}" stroke-dasharray="${d}"/></svg>`;
const ik = n => `<i data-ikon="${esc(n)}"></i>`;

map.on('click', e => {
  kjel?.remove();
  if (terv.kattint(e)) return;
  const r = 12, retegek = ['pont', 'megallo', 'pont-szerviz', 't-vonal', 'b-utvonal', 'b-ut-szilard', 'b-ut-murva', 'b-ut-fold'];
  const talalt = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], {layers: retegek});
  const lattuk = new Set(), ki = {pont: [], tura: [], bicaj: []};
  for (const {sourceLayer: sl, source, properties: p} of talalt) {
    const sourceLayer = source === 'megallo' ? 'pont' : sl;
    const kulcs = sourceLayer + [p.szin, p.alak, p.nev, p.faj, p.ref, p.burk].join('|');
    if (lattuk.has(kulcs)) continue;
    lattuk.add(kulcs);
    if (sourceLayer === 'pont') ki.pont.push(sor(ik('pont-' + p.faj), p.nev || PNEV[p.faj], [p.nev && PNEV[p.faj], p.ele && p.ele + ' m', p.viz === 'nem' && 'nem ivóvíz', p.viz === 'igen' && 'iható', p.nyitva].filter(Boolean).join(' · ')));
    else if (sourceLayer === 'tura') ki.tura.push(sor(ik(`jel-${p.szin}-${p.alak}`), `${SZNEV[p.szin]} ${ALNEV[p.alak] || ''}`, p.nev));
    else ki.bicaj.push(sor(vonalka(BICAJ, {murva: '8 4', fold: '3 4'}[p.burk]), [p.ref, p.nev].filter(Boolean).join(' – ') || BNEV[p.faj], [(p.ref || p.nev) && BNEV[p.faj], BURK[p.burk] || 'burkolat ismeretlen', p.mtb && 'MTB-nehézség: S' + p.mtb].filter(Boolean).join(' · ')));
  }
  const fej = reszletes(e.point, r);
  const html = fej.html + [...ki.pont.filter(p => !fej.nevek.some(n => n && p.includes(esc(n)))), ...(mod === 'bicaj' ? [...ki.bicaj, ...ki.tura] : [...ki.tura, ...ki.bicaj])].slice(0, 12).join('');
  const meg = talalt.find(f => ['pont', 'megallo'].includes(f.layer.id) && ['busz', 'vasut'].includes(f.properties.faj));
  if (html) { lap(meg ? html + '<div id="mrend"></div>' : html); if (meg) menetrend(meg); } else $('lap').hidden = true;
});

// --- Megállók menetrendje ---
let mr, mrKulcs;
async function mrNyit() {
  const g = await F.reszForras('menetrend');
  if (mrKulcs !== g.kulcs) { mr = new Menetrend(g.olvas); mrKulcs = g.kulcs; }
  return mr;
}
// Közelről a menetrendi adat megállói látszanak az OSM-ikonok helyett: ott is, ahol az OSM-ből hiányzik
let megSor = 0;
async function megallok() {
  if (map.getZoom() < 13.8) return;
  const en = ++megSor, b = map.getBounds();
  try {
    const m = await mrNyit(), ki = [], volt = new Set();
    for (let x = Math.floor(b.getWest() * 10); x <= Math.floor(b.getEast() * 10); x++) for (let y = Math.floor(b.getSouth() * 10); y <= Math.floor(b.getNorth() * 10); y++)
      for (const [nev, lon, lat, , j] of await m.cella(x + '_' + y)) {
        const k = lon.toFixed(4) + lat.toFixed(4);
        if (volt.has(k) || !j.some(q => 'btk'.includes(q[2]))) continue;
        volt.add(k); ki.push({type: 'Feature', properties: {nev, faj: 'busz'}, geometry: {type: 'Point', coordinates: [lon, lat]}});
      }
    if (en !== megSor) return;
    map.getSource('megallo').setData({type: 'FeatureCollection', features: ki});
    map.setFilter('pont', ['!', ['in', ['get', 'faj'], ['literal', ['szerviz', 'busz']]]]);
  } catch (e) { console.warn('Nincs menetrend', e.message); }   // marad az OSM-ikon
}
map.on('moveend', megallok); map.once('load', megallok);
const oraperc = p => `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`;
async function menetrend(f, eltol = 0, teljes = false, tip = null) {
  const d = $('mrend'); if (!d) return;
  const [lon, lat] = f.geometry.coordinates, vasut = f.properties.faj === 'vasut';
  if (!d.innerHTML) d.innerHTML = '<h3>Menetrend</h3><p>Betöltés…</p>';
  const hivatalos = '<p><small>Tervezett menetrend: késés, pótlás és aznapi változás nem látszik. <a href="https://jegy.mav.hu/" target="_blank" rel="noopener">MÁV</a> · <a href="https://go.bkk.hu/" target="_blank" rel="noopener">BKK</a></small></p>';
  try {
    await mrNyit();
    const vonat = vasut ? await mr.megallok(lon, lat, 300, 'vhm') : [], busz = await mr.megallok(lon, lat, vasut ? 200 : 120, 'btmk');
    tip ||= vonat.length ? 'vonat' : 'busz';
    const m = tip === 'vonat' ? vonat : busz;
    const most = new Date(), n = new Date(most.getFullYear(), most.getMonth(), most.getDate() + eltol), iso = nap(n), pp = most.getHours() * 60 + most.getMinutes();
    const mind = await mr.indulasok(m, iso), erv = await mr.ervenyes([...new Set(m.map(x => x.forras))], iso);
    if (!document.body.contains(d)) return;
    const utolso = new Map(); mind.forEach((x, i) => x.v.endsWith('*') || utolso.set(x.cel, i));
    const lista = mind.map((x, i) => ({...x, utolso: x.p >= 720 && utolso.get(x.cel) === i})).filter(x => teljes || eltol || x.p >= pp), mutat = teljes ? lista : lista.slice(0, 8);
    const lejart = erv.filter(e => !e.jo), hiany = tip === 'vonat' ? await mr.hianyzik(m, iso) : [];
    d.innerHTML = `<h3>Menetrend</h3>` +
      (vasut && !vonat.length ? '<p>Ehhez a megállóhoz nincs vonatmenetrend (a kisvasutak nincsenek benne).</p>' : '') +
      (vonat.length && busz.length ? `<div class="valto mtip"><button data-tip="vonat" aria-pressed="${tip === 'vonat'}">Vonat, HÉV</button><button data-tip="busz" aria-pressed="${tip === 'busz'}">Busz</button></div>` : '') +
      (!m.length ? (vasut ? '' : '<p>Ehhez a megállóhoz nincs menetrendi adat.</p>') :
        `<div class="mnap"><button id="melo" aria-label="Előző nap"${eltol <= 0 ? ' disabled' : ''}>‹</button><b>${eltol === 0 ? 'Ma, ' : eltol === 1 ? 'Holnap, ' : ''}${n.toLocaleDateString('hu-HU', {month: 'short', day: 'numeric', weekday: 'short'})} ▾<input type="date" id="mdat" aria-label="Nap kiválasztása" value="${iso}" min="${nap(most)}"></b><button id="mkov" aria-label="Következő nap">›</button></div>` +
        (lejart.length ? `<p class="hiba">${lejart.map(e => `${esc(e.nev)}: erre a napra nincs adat (érvényes: ${e.tol.replaceAll('-', '. ')}. – ${e.ig.replaceAll('-', '. ')}.)`).join('<br>')} ${lejart.every(e => iso < e.tol) ? 'Addig a hivatalos utastájékoztatót nézd.' : 'Frissítsd a térképet.'}</p>` : '') +
        (hiany.length ? `<p class="hiba">A ${hiany.map(esc).join(', ')} vonal aznapi menetrendje nincs a csomagban. Nézd meg a hivatalos oldalon.</p>` : '') +
        (mutat.length ? `<div class="mlista">${mutat.map(x => `<div><time>${oraperc(x.p)}</time><b>${esc(x.v)}</b><span>${esc(x.cel)}${x.utolso ? ' <em>utolsó</em>' : ''}</span></div>`).join('')}</div>${mutat.some(x => x.v.endsWith('*')) ? '<p><small>* Csak bizonyos napokon jár: indulás előtt nézd meg a hivatalos menetrendben.</small></p>' : ''}` : lejart.length === erv.length || hiany.length ? '' : `<p>${eltol ? 'Ezen a napon nem indul járat.' : mind.length ? 'Ma már nem indul több járat.' : 'Ma nem indul járat.'}</p>`) +
        (teljes || mind.length > mutat.length ? `<button class="mas" id="mtelj">${teljes ? 'Csak a következők' : `Teljes nap (${mind.length} indulás)`}</button>` : '')) + hivatalos;
    $('melo') && ($('melo').onclick = () => menetrend(f, eltol - 1, teljes, tip));
    $('mkov') && ($('mkov').onclick = () => menetrend(f, eltol + 1, teljes, tip));
    $('mdat') && ($('mdat').onchange = e => { const q = e.target.value; if (q) menetrend(f, Math.max(0, Math.round((new Date(q + 'T12:00') - new Date(nap(most) + 'T12:00')) / 864e5)), teljes, tip); });
    $('mtelj') && ($('mtelj').onclick = () => menetrend(f, eltol, !teljes, tip));
    d.querySelectorAll('[data-tip]').forEach(b => b.onclick = () => menetrend(f, eltol, teljes, b.dataset.tip));
  } catch (e) { if (document.body.contains(d)) d.innerHTML = `<h3>Menetrend</h3><p>${esc(e.message)}</p>` + hivatalos; }
}

// A koppintott hegység, csúcs vagy látnivaló részletes leírása
function reszletes(p, r) {
  const f = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], {layers: ['csucs', 'latni', 'pont', 'tajnev']})
    .filter(x => x.layer.id !== 'pont' || leirasa(x.properties.nev, ...x.geometry.coordinates, x.properties.faj))
    .sort((a, b) => { const q = map.project(a.geometry.coordinates), w = map.project(b.geometry.coordinates); return Math.hypot(q.x - p.x, q.y - p.y) - Math.hypot(w.x - p.x, w.y - p.y); });
  // Egy helyen csúcs és látnivaló is lehet: mindkettőből a legközelebbi
  const ki = [f.find(x => ['csucs', 'tajnev'].includes(x.layer.id)), f.find(x => ['latni', 'pont'].includes(x.layer.id))].filter(Boolean).map(egyReszlet).filter(x => x.html);
  return {nevek: ki.map(x => x.nev), html: ki.map(x => x.html).join('<hr>')};
}
function egyReszlet(f) {
  const a = f.properties, [lon, lat] = f.geometry.coordinates;
  if (f.layer.id === 'tajnev') { const t = TAJAK.find(t => t.t === a.nev); return {nev: a.nev, html: `<h2>${esc(a.nev)}</h2>` + foldtanHtml(t)}; }
  if (f.layer.id === 'csucs') {
    const nev = a.name, l = leirasa(nev, lon, lat, 'csucs'), g = foldtan(nev, lon, lat);
    return {nev, html: `<h2>${esc(nev)}</h2><p class="al">${[a.ele && a.ele + ' m', g?.taj].filter(Boolean).map(esc).join(' · ')}</p>${l ? wiki(l) : ''}${g ? foldtanHtml(g) : ''}`};
  }
  const l = f.layer.id === 'latni' ? leirasok[a.i] : leirasa(a.nev, lon, lat, a.faj);
  return l ? {nev: a.nev, html: `<h2>${esc(a.nev || l[3])}</h2><p class="al">${esc(PNEV[a.faj] || '')}</p>${wiki(l)}`} : {html: ''};
}

// --- Útvonaltervező ---
const terv = tervezo({map, uzen, mod: () => mod, demCsempe: (z, x, y) => szint.manager.fetchAndParseTile(z, x, y, new AbortController()),
  hely: be => { if (be && !(figyelo != null && koveti)) $('hely').click(); return utolso; },
  haromd: be => haromdBe(be), lapZar: () => $('lap').hidden = true, lap, mrNyit, oldalak: PNEV, ebrenBe: () => { $('ebren').checked = true; ebren(true); }});

// --- Keresés ---
let kjel, kido, ksor = 0;
function keresZar() { $('keres').hidden = true; $('kszo').blur(); }
$('keresgomb').onclick = () => { $('lap').hidden = true; $('keres').hidden = false; $('kszo').focus(); $('kszo').select(); };
$('kzar').onclick = keresZar;
$('kszo').oninput = () => { clearTimeout(kido); kido = setTimeout(keresRajz, 120); };
$('kszo').onkeydown = e => { if (e.key === 'Enter') $('ktal').querySelector('button')?.click(); if (e.key === 'Escape') keresZar(); };
async function keresRajz() {
  const en = ++ksor, s = $('kszo').value;
  let t;
  try { t = await keres(s, map.getCenter().toArray()); } catch (e) { $('ktal').innerHTML = `<p>${esc(e.message)}</p>`; return; }
  if (en !== ksor) return;
  $('ktal').innerHTML = t.length ? t.map((e, i) => `<button data-i="${i}">${esc(e.nev)}<small>${[PNEV[e.faj], e.mag && e.mag + ' m', e.telep && e.telep !== e.nev && e.telep, e.d != null && (e.d < 10 ? e.d.toFixed(1).replace('.', ',') : Math.round(e.d)) + ' km'].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('') : s.trim().length > 1 ? '<p>Nincs találat.</p>' : '';
  $('ktal').scrollTop = 0;
  $('ktal').querySelectorAll('button').forEach(b => b.onclick = () => talalat(t[b.dataset.i]));
}
function talalat(e) {
  keresZar(); koves(false);
  const h = [e.lon, e.lat], megallo = ['busz', 'vasut'].includes(e.faj), l = leirasa(e.nev, ...h, e.faj), g = e.faj === 'csucs' ? foldtan(e.nev, ...h) : null;
  const el = document.createElement('div'); el.innerHTML = '<div class="tal"></div>';
  kjel?.remove(); kjel = new Marker({element: el, anchor: 'bottom'}).setLngLat(h).addTo(map);
  map.jumpTo({center: h, zoom: e.faj === 'telepules' ? 13 : 15, padding: {top: 0, bottom: 0, left: 0, right: 0}});
  map.panBy([0, innerWidth < 700 ? innerHeight * .2 : 0], {duration: 0});
  lap(`<h2>${esc(e.nev)}</h2><p class="al">${[PNEV[e.faj], e.mag && e.mag + ' m', e.telep !== e.nev && e.telep].filter(Boolean).map(esc).join(' · ')}</p><button class="fo" id="kide">${terv.vanPont() ? 'Hozzáadás a tervhez' : utolso ? 'Útvonal ide' : 'Legyen ez a rajt'}</button>${l ? wiki(l) : ''}${g ? foldtanHtml(g) : ''}${megallo ? '<div id="mrend"></div>' : ''}`);
  $('kide').onclick = () => { kjel?.remove(); terv.ide(h); };
  if (megallo) menetrend({geometry: {coordinates: h}, properties: {faj: e.faj}});
}

// --- Hőmérséklet a főképernyőn, időjáráslap ---
let hoSor = 0, hoIdo;
const hoHely = () => utolso && koveti ? utolso : map.getCenter().toArray();
async function homero() {
  const en = ++hoSor, [x, y] = hoHely();
  try {
    const w = await idojaras([Math.round(x * 10) / 10, Math.round(y * 20) / 20]);      // kb. 7 km-es rács: kevés kérés, és a pontos helyet sem adja ki
    if (en !== hoSor) return;
    const k = kod(w.current.weather_code);
    $('homer').innerHTML = k.svg + fok(w.current.temperature_2m); $('homer').setAttribute('aria-label', `Időjárás: ${fok(w.current.temperature_2m)}, ${k.szoveg}`); $('homer').hidden = false;
  } catch { if (en === hoSor) $('homer').hidden = true; }                                   // net nélkül nem mutat elavult értéket
}
map.on('moveend', () => { clearTimeout(hoIdo); hoIdo = setTimeout(homero, 900); });
setInterval(() => { if (!document.hidden) homero(); }, 6e5);
document.addEventListener('visibilitychange', () => { if (!document.hidden) homero(); });
addEventListener('online', homero); homero();
$('homer').onclick = async () => {
  const h = hoHely(), itt = utolso && koveti, most = new Date();
  lap(`<h2>Időjárás ${itt ? 'itt' : 'a térkép közepén'}</h2><div id="idol"><p>Betöltés…</p></div>`);
  const n = nap2(h, most), fel = `<p>Napkelte ${hm(n.kel)}, napnyugta ${hm(n.nyug)}</p>`;
  let w; try { w = await idojaras(h); } catch { if ($('idol')) $('idol').innerHTML = fel + '<p>Az előrejelzéshez net kell.</p>'; return; }
  if (!$('idol')) return;
  const H = w.hourly, k0 = H.time.findIndex(t => new Date(t) > most), D = w.daily, c = kod(w.current.weather_code), eso = p => p == null ? '' : p + '%';
  $('idol').innerHTML = `<p class="honagy">${c.svg}<b>${fok(w.current.temperature_2m)}</b> ${c.szoveg}</p><p class="al">${Math.round(w.elevation)} m magasságra számolva</p>${fel}
    <h3>Következő órák</h3><div class="orak">${H.time.slice(k0, k0 + 18).map((t, i) => { const j = k0 + i, q = kod(H.weather_code[j]); return `<div><small>${new Date(t).getHours()} óra</small>${q.svg}<b>${fok(H.temperature_2m[j])}</b><small>${eso(H.precipitation_probability[j])}</small></div>`; }).join('')}</div>
    <h3>Következő napok</h3>${D.time.map((t, i) => { const q = kod(D.weather_code[i]); return `<div class="sor">${q.svg}<div>${i ? new Date(t + 'T12:00').toLocaleDateString('hu-HU', {weekday: 'long'}) : 'ma'}<small>${q.szoveg}, csapadék ${eso(D.precipitation_probability_max[i]) || '–'}, széllökés ${Math.round(D.wind_gusts_10m_max[i])} km/h</small></div><span>${fok(D.temperature_2m_min[i])} / <b>${fok(D.temperature_2m_max[i])}</b></span></div>`; }).join('')}
    <p><small>Modell-előrejelzés: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, CC BY 4.0. Viharjelzéshez nézd a <a href="https://www.met.hu/" target="_blank" rel="noopener">HungaroMet</a> oldalát.</small></p>`;
};

// --- Offline csomag ---
const iosSafari = navigator.standalone === false;
let letoltes = null, allapotKesz = false;
async function csomagGomb() {
  const a = await F.allapot();
  allapotKesz = a.kesz;
  const uj = Object.values(a.reszek).some(r => r.uj);
  $('csomag').hidden = a.kesz && !uj || !a.kesz && !a.online;
  $('csomag').textContent = a.kesz ? 'Térképfrissítés' : a.elkezdve ? 'Letöltés folytatása' : 'Magyarország letöltése';
  return a;
}
async function menu() {
  lap('<h2>Offline térkép</h2><div id="off"><p>Ellenőrzés…</p></div>' + jelmagyarazat());
  if (!letoltes) await offRajz();
}
async function offRajz() {
  const a = await csomagGomb(), d = $('off');
  if (!d) return;
  const reszek = Object.entries(F.RESZEK).map(([n, c]) => { const r = a.reszek[n]; return `<div class="sor"><div>${c}<small>${r.kesz ? 'letöltve, ' + r.datum.replaceAll('-', '. ') + '.' : 'nincs letöltve'}${r.uj ? ' · van frissebb' : ''}</small></div><span>${r.meret ? mb(r.meret) : ''}</span></div>`; }).join('');
  d.innerHTML = `<p><b>${a.kesz ? 'Magyarország offline: kész' : 'Magyarország még nincs a telefonon'}</b></p>${reszek}` +
    (iosSafari && !a.kesz ? '<p><b>Előbb tedd ki a főképernyőre</b> (Megosztás › Főképernyőhöz adás), és onnan megnyitva töltsd le: a Safari és a kitett app tárhelye külön van.</p>' : '') +
    (a.online && a.hatra ? `<button class="fo" id="le">${a.kesz ? 'Frissítés' : a.elkezdve ? 'Folytatás' : 'Letöltés'} (${mb(a.hatra)})</button><p><small>Wifin érdemes. Maradjon nyitva az app; ha megszakad, onnan folytatja.</small></p>` : '') +
    (!a.online && !a.kesz ? '<p>A letöltéshez net kell.</p>' : '') +
    (a.kesz || a.elkezdve ? '<button class="mas" id="torles">Letöltött térkép törlése</button>' : '');
  $('le') && ($('le').onclick = letoltesIndul);
  $('torles') && ($('torles').onclick = async () => { if (confirm('Törlöd a letöltött térképet? Net nélkül nem lesz térképed.')) { await F.mindentTorol(); offRajz(); } });
}
async function letoltesIndul() {
  if (letoltes) return;
  letoltes = new AbortController();
  $('off').innerHTML = '<p id="lszov">Letöltés…</p><progress id="lsav" max="1" value="0"></progress><button class="mas" id="megall">Szünet</button>';
  $('megall').onclick = () => letoltes?.abort();
  ebren(true);
  try {
    await F.letolt(letoltes.signal, (k, o) => {
      const sz = `${mb(k)} / ${mb(o)}`;
      if ($('lsav')) { $('lsav').value = o ? k / o : 1; $('lszov').textContent = 'Letöltés: ' + sz; }
      $('csomag').hidden = false; $('csomag').textContent = Math.floor(o ? k / o * 100 : 100) + '%';
    });
    latnivalok();
    uzen('Kész: az egész ország offline is elérhető.');
  } catch (e) {
    uzen(letoltes.signal.aborted ? 'Szünetel. Bármikor folytathatod.' : 'Megszakadt: ' + (e.message || e), 7000);
  } finally {
    letoltes = null;
    if (!$('ebren').checked) ebren(false);
    offRajz();
  }
}
function jelmagyarazat() {
  const also = MAGASSAG[0][0], felso = MAGASSAG.at(-1)[0];
  return `<h3>Magasság (Domborzat nézet)</h3><div class="skala" style="background:linear-gradient(90deg,${MAGASSAG.map(([m, c]) => `${c} ${(m - also) / (felso - also) * 100}%`).join()})"></div><div class="skalasz"><span>${also} m</span><span>350 m</span><span>700 m</span><span>${felso} m</span></div><p><small>Koppints egy csúcsra vagy hegységnévre: kialakulás és kőzet.</small></p>` +
    '<h3>Turistajelzések</h3>' + ['kek-sav', 'piros-kereszt', 'sarga-haromszog', 'zold-negyzet', 'kek-kor', 'piros-rom', 'zold-tanosveny', 'kek-omega', 'lila-zarandok'].map(k => { const [s, a] = k.split('-'); return sor(ik('jel-' + k), ALNEV[a][0].toUpperCase() + ALNEV[a].slice(1), a === 'sav' ? 'A vonal színe a jelzés színe' : ''); }).join('') +
    '<h3>Kerékpár</h3>' + sor(vonalka(BICAJ + '55', '', 9), 'Kijelölt útvonal') + sor(vonalka(BICAJ), 'Szilárd burkolat') + sor(vonalka(BICAJ, '8 4'), 'Murva, zúzott kő') + sor(vonalka(BICAJ, '3 4'), 'Földút, vagy ismeretlen burkolatú földút') +
    '<p><small>A behajtási tilalom az OSM-ben hiányozhat: a helyszíni tábla az irányadó.</small></p><h3>Pontok</h3>' + Object.entries(PNEV).filter(([k]) => !['telepules', 'csucs', 'pont'].includes(k)).map(([k, v]) => sor(ik('pont-' + k), v)).join('');
}
$('menu').onclick = menu;
$('csomag').onclick = menu;
csomagGomb();

if ('serviceWorker' in navigator && navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!letoltes) location.reload(); }, {once: true});   // új appverzió
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline mód nem indult', e));
