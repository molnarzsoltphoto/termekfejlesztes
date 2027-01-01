import {Map as Terkep, Marker, ScaleControl, AttributionControl, addProtocol} from './lib/maplibre-gl.mjs';
import * as F from './forras.js';
import {stilus, nezet, ikon, SZINEK, BICAJ} from './stilus.js';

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
let netHiba = 0;
map.on('error', e => {
  console.warn(e.error?.message || e);
  if (!navigator.onLine && Date.now() - netHiba > 60000 && !allapotKesz) { netHiba = Date.now(); uzen('Nincs net, és az országos térkép még nincs letöltve.'); }
});
map.on('moveend', () => tarol.set('nezet', {center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch()}));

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
    else uzen('Még nincs GPS-jel.');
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
$('bezar').onclick = () => $('lap').hidden = true;
const SZNEV = {kek: 'Kék', piros: 'Piros', sarga: 'Sárga', zold: 'Zöld', lila: 'Lila', fekete: 'Fekete', narancs: 'Narancs', barna: 'Barna', feher: 'Fehér'};
const ALNEV = {sav: 'sáv', kereszt: 'kereszt', haromszog: 'háromszög', negyzet: 'négyzet', kor: 'körtúra', omega: 'barlang', rom: 'rom', tanosveny: 'tanösvény', emlek: 'emlékhely', zarandok: 'zarándokút', forras: 'forrás'};
const PNEV = {forras: 'Forrás', ivoviz: 'Ivóvíz', kilato: 'Kilátó', kilatopont: 'Kilátópont', haz: 'Turistaház', esohaz: 'Esőház', kemping: 'Kemping', barlang: 'Barlang', var: 'Vár, rom', vasut: 'Vasútállomás, megálló', busz: 'Buszmegálló', szerviz: 'Kerékpárszerviz, -bolt'};
const BNEV = {utvonal: 'Kijelölt kerékpáros útvonal', kerekparut: 'Kerékpárút', sav: 'Kerékpársáv', foldut: 'Földút, ösvény'};
const BURK = {szilard: 'szilárd burkolat', murva: 'murva, zúzott kő', fold: 'föld'};
const sor = (ik, cim, al) => `<div class="sor">${ik}<div>${esc(cim)}${al ? `<small>${esc(al)}</small>` : ''}</div></div>`;
const vonalka = (sz, d = '', v = 4) => `<svg viewBox="0 0 40 12" aria-hidden="true"><path d="M2 6h36" stroke="${sz}" stroke-width="${v}" stroke-dasharray="${d}"/></svg>`;
const ik = n => `<i data-ikon="${esc(n)}"></i>`;

map.on('click', e => {
  const r = 12, retegek = ['pont', 'pont-szerviz', 't-vonal', 'b-utvonal', 'b-ut-szilard', 'b-ut-murva', 'b-ut-fold'];
  const talalt = map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], {layers: retegek});
  const lattuk = new Set(), ki = {pont: [], tura: [], bicaj: []};
  for (const {sourceLayer, properties: p} of talalt) {
    const kulcs = sourceLayer + [p.szin, p.alak, p.nev, p.faj, p.ref, p.burk].join('|');
    if (lattuk.has(kulcs)) continue;
    lattuk.add(kulcs);
    if (sourceLayer === 'pont') ki.pont.push(sor(ik('pont-' + p.faj), p.nev || PNEV[p.faj], [p.nev && PNEV[p.faj], p.ele && p.ele + ' m', p.viz === 'nem' && 'nem ivóvíz', p.viz === 'igen' && 'iható', p.nyitva].filter(Boolean).join(' · ')));
    else if (sourceLayer === 'tura') ki.tura.push(sor(ik(`jel-${p.szin}-${p.alak}`), `${SZNEV[p.szin]} ${ALNEV[p.alak] || ''}`, p.nev));
    else ki.bicaj.push(sor(vonalka(BICAJ, {murva: '8 4', fold: '3 4'}[p.burk]), [p.ref, p.nev].filter(Boolean).join(' – ') || BNEV[p.faj], [(p.ref || p.nev) && BNEV[p.faj], BURK[p.burk] || 'burkolat ismeretlen', p.mtb && 'MTB-nehézség: S' + p.mtb].filter(Boolean).join(' · ')));
  }
  const html = [...ki.pont, ...(mod === 'bicaj' ? [...ki.bicaj, ...ki.tura] : [...ki.tura, ...ki.bicaj])].slice(0, 12).join('');
  if (html) lap(html); else $('lap').hidden = true;
});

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
  return '<h3>Turistajelzések</h3>' + ['kek-sav', 'piros-kereszt', 'sarga-haromszog', 'zold-negyzet', 'kek-kor', 'piros-rom', 'zold-tanosveny', 'kek-omega', 'lila-zarandok'].map(k => { const [s, a] = k.split('-'); return sor(ik('jel-' + k), ALNEV[a][0].toUpperCase() + ALNEV[a].slice(1), a === 'sav' ? 'A vonal színe a jelzés színe' : ''); }).join('') +
    '<h3>Kerékpár</h3>' + sor(vonalka(BICAJ + '55', '', 9), 'Kijelölt útvonal') + sor(vonalka(BICAJ), 'Szilárd burkolat') + sor(vonalka(BICAJ, '8 4'), 'Murva, zúzott kő') + sor(vonalka(BICAJ, '3 4'), 'Földút, vagy ismeretlen burkolatú földút') +
    '<p><small>A behajtási tilalom az OSM-ben hiányozhat: a helyszíni tábla az irányadó.</small></p><h3>Pontok</h3>' + Object.entries(PNEV).map(([k, v]) => sor(ik('pont-' + k), v)).join('');
}
$('menu').onclick = menu;
$('csomag').onclick = menu;
csomagGomb();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline mód nem indult', e));
