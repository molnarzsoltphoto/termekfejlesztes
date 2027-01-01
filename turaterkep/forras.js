// Térképadat: helyi (letöltött) csomag, ennek hiányában online forrás.
const ADAT = new URLSearchParams(location.search).get('adat') ||
  'https://raw.githubusercontent.com/molnarzsoltphoto/termekfejlesztes/turaterkep-adat/';
export const RESZEK = {alap: 'Alaptérkép', domborzat: 'Domborzat', tura: 'Jelzések, bicajutak', leiras: 'Látnivalók leírása', graf: 'Útvonaltervező', menetrend: 'Menetrendek', kereso: 'Kereső'};
const ALAPRESZ = ['alap', 'domborzat', 'tura'];   // ezek nélkül nincs használható térkép

// --- IndexedDB ---
let dbIgeret;
function db() {
  return dbIgeret ||= new Promise((ok, hiba) => {
    const k = indexedDB.open('turaterkep', 1);
    k.onupgradeneeded = () => { k.result.createObjectStore('darab'); k.result.createObjectStore('meta'); };
    k.onsuccess = () => ok(k.result);
    k.onerror = () => { dbIgeret = null; hiba(k.error); };
  });
}
async function muvelet(tar, mod, fn) {
  const t = (await db()).transaction(tar, mod);
  const k = fn(t.objectStore(tar));
  return new Promise((ok, hiba) => {
    t.oncomplete = () => ok(k.result);
    t.onerror = t.onabort = () => hiba(t.error || k.error);
  });
}
const olvas = (tar, kulcs) => muvelet(tar, 'readonly', s => s.get(kulcs));
const ment = (tar, kulcs, ertek) => muvelet(tar, 'readwrite', s => s.put(ertek, kulcs));
const torol = (tar, kulcs) => muvelet(tar, 'readwrite', s => s.delete(kulcs));
const kulcsok = tar => muvelet(tar, 'readonly', s => s.getAllKeys());

// --- PMTiles-források ---
class Darabos {
  constructor(nev, resz, darab, helyi) { Object.assign(this, {nev, resz, darab, helyi, blobok: new Map()}); }
  getKey() { return this.nev + (this.helyi ? ':helyi:' : ':net:') + this.resz.darabok[0].sha; }
  async reszlet(i, tol, ig, jel) {
    const d = this.resz.darabok[i];
    if (this.helyi) {
      let b = this.blobok.get(i);
      if (!b) {
        b = await olvas('darab', d.f);
        if (!b) throw new Error('Hiányzó térképdarab: ' + d.f);
        this.blobok.set(i, b);
      }
      return b.slice(tol, ig).arrayBuffer();
    }
    const v = await fetch(ADAT + d.f, {headers: {Range: `bytes=${tol}-${ig - 1}`}, signal: jel});
    if (v.status === 206) return v.arrayBuffer();
    if (v.ok) return (await v.arrayBuffer()).slice(tol, ig);
    throw new Error('Térképadat nem érhető el: ' + v.status);
  }
  async getBytes(eltolas, hossz, jel) {
    const veg = Math.min(eltolas + hossz, this.resz.meret), reszek = [];
    for (let p = eltolas; p < veg;) {
      const i = Math.floor(p / this.darab), kezd = i * this.darab, ig = Math.min(veg, kezd + this.darab);
      reszek.push(this.reszlet(i, p - kezd, ig - kezd, jel));
      p = ig;
    }
    const buf = await Promise.all(reszek);
    return {data: buf.length === 1 ? buf[0] : await new Blob(buf).arrayBuffer()};
  }
}

let helyi = {darab: 0, reszek: {}};       // ami teljesen le van töltve
const archivum = {};                       // név -> PMTiles
let tavoliIgeret;
export function tavoliCsomag(friss) {
  if (!tavoliIgeret || friss) {
    tavoliIgeret = fetch(ADAT + 'csomag.json', {cache: 'no-cache'}).then(v => {
      if (!v.ok) throw new Error('A csomagleíró nem érhető el: ' + v.status);
      return v.json();
    });
    tavoliIgeret.catch(() => { tavoliIgeret = null; });
  }
  return tavoliIgeret;
}
function helyiArchivumok() {
  for (const nev of ALAPRESZ) {
    if (helyi.reszek[nev]) archivum[nev] = new pmtiles.PMTiles(new Darabos(nev, helyi.reszek[nev], helyi.darab, true));
    else delete archivum[nev];
  }
}
export async function indul() {
  try {
    helyi = await olvas('meta', 'csomag') || helyi;
    // Ha az iOS kitakarította a tárhelyet, ne higgyük késznek a csomagot
    const van = new Set(await kulcsok('darab'));
    for (const n in helyi.reszek) if (!helyi.reszek[n].darabok.every(d => van.has(d.f))) delete helyi.reszek[n];
  } catch (e) { console.warn('Nincs helyi tár', e); }
  helyiArchivumok();
}

// --- Csempe kiszolgálása ---
let ofm;
function ofmSablon() {
  ofm ||= fetch('https://tiles.openfreemap.org/planet').then(v => v.json()).then(j => j.tiles[0]);
  ofm.catch(() => { ofm = null; });
  return ofm;
}
const behelyettesit = (s, z, x, y) => s.replace('{z}', z).replace('{x}', x).replace('{y}', y);
async function online(nev, z, x, y, jel) {
  if (nev === 'tura') {
    if (!archivum.turaNet) {
      const c = await tavoliCsomag();
      archivum.turaNet ||= new pmtiles.PMTiles(new Darabos('tura', c.reszek.tura, c.darab, false));
    }
    return (await archivum.turaNet.getZxy(z, x, y, jel))?.data;
  }
  const url = nev === 'alap' ? behelyettesit(await ofmSablon(), z, x, y) : `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`;
  const v = await fetch(url, {signal: jel});
  if (v.status === 404 || v.status === 204) return null;
  if (!v.ok) throw new Error(nev + ' ' + v.status);
  return v.arrayBuffer();
}
export async function csempe(nev, z, x, y, jel) {
  if (archivum[nev]) {
    const t = await archivum[nev].getZxy(z, x, y, jel);
    if (t) return t.data;
    if (nev === 'tura' || !navigator.onLine) return null;
    return online(nev, z, x, y, jel).catch(() => null);   // az országon kívül
  }
  return online(nev, z, x, y, jel);
}

// --- Útvonaltervező úthálózata, mentett útvonalak ---
export async function reszForras(nev) {
  let r = helyi.reszek[nev], darab = helyi.darab;
  const h = !!r;
  if (!h) {
    const c = await tavoliCsomag().catch(() => { throw new Error('Ez a rész még nincs a telefonon. Nyomd meg a „Térképfrissítés” vagy „Letöltés” gombot, amíg van net.'); });
    r = c.reszek[nev]; darab = c.darab;
    if (!r) throw new Error('Ez az adat még készül.');
  }
  const d = new Darabos(nev, r, darab, h);
  return {kulcs: d.getKey(), meret: r.meret, olvas: async (o, l) => (await d.getBytes(o, l)).data};
}
export const kvOlvas = k => olvas('meta', 'kv:' + k);
export const kvMent = (k, v) => ment('meta', 'kv:' + k, v);

// --- Látnivalók leírása ---
let leirasIgeret, leirasSha;
export function leirasok() {
  const r = helyi.reszek.leiras;
  if (leirasIgeret && leirasSha === r?.darabok[0].sha) return leirasIgeret;
  leirasSha = r?.darabok[0].sha;
  leirasIgeret = (async () => {
    const resz = r || (await tavoliCsomag()).reszek.leiras;
    if (!resz) return [];
    const d = await Promise.all(resz.darabok.map(async x => r ? olvas('darab', x.f) : (await fetch(ADAT + x.f)).blob()));
    return JSON.parse(await new Blob(d).text()).elemek;
  })();
  leirasIgeret.catch(() => { leirasIgeret = null; });
  return leirasIgeret;
}

// --- Letöltés ---
export async function allapot() {
  const kesz = ALAPRESZ.every(n => helyi.reszek[n]);
  const van = new Set(await kulcsok('darab').catch(() => []));
  let tavoli = null;
  try { tavoli = await tavoliCsomag(true); } catch { /* nincs net */ }
  const reszek = {};
  let hatra = 0, ossz = 0;
  for (const n in RESZEK) {
    const t = tavoli?.reszek[n], h = helyi.reszek[n];
    const h2 = t ? t.darabok.filter(d => !van.has(d.f)).reduce((s, d) => s + d.m, 0) : 0;
    hatra += h2; ossz += (t || h)?.meret || 0;
    reszek[n] = {meret: (t || h)?.meret, datum: h?.datum, uj: t && (h ? t.darabok[0].sha !== h.darabok[0].sha : kesz) ? t.datum : null, hatra: h2, kesz: !!h};
  }
  return {kesz, online: !!tavoli, reszek, hatra, ossz, elkezdve: !kesz && van.size > 0};
}
async function egyDarab(d, jel) {
  for (let proba = 0; ; proba++) {
    try {
      const v = await fetch(ADAT + d.f, {signal: jel, cache: 'no-store'});
      if (!v.ok) throw new Error('Letöltési hiba: ' + v.status);
      const b = await v.arrayBuffer();
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (h !== d.sha) throw new Error('Sérült darab érkezett');
      await ment('darab', d.f, new Blob([b]));
      return;
    } catch (e) {
      if (jel.aborted || proba >= 3 || e.name === 'QuotaExceededError') throw e;
      await new Promise(r => setTimeout(r, 1500 * 2 ** proba));
    }
  }
}
export async function letolt(jel, halad) {
  const cs = await tavoliCsomag(true);
  await navigator.storage?.persist?.().catch(() => {});
  const van = new Set(await kulcsok('darab'));
  // A túraréteg jön először: az a legkisebb és a legfontosabb
  const sor = ['leiras', 'tura', 'kereso', 'graf', 'menetrend', 'domborzat', 'alap'].flatMap(n => cs.reszek[n]?.darabok || []).filter(d => !van.has(d.f));
  const ossz = sor.reduce((s, d) => s + d.m, 0);
  const {quota, usage} = await navigator.storage?.estimate?.().catch(() => ({})) || {};
  if (quota && quota - usage < ossz) throw new Error(`Kevés a hely: még ${Math.ceil(ossz / 1e6)} MB kell.`);
  let kesz = 0;
  halad(0, ossz);
  const szal = async () => {
    for (let d; (d = sor.shift());) { await egyDarab(d, jel); kesz += d.m; halad(kesz, ossz); }
  };
  await Promise.all([szal(), szal(), szal()]);
  helyi = {darab: cs.darab, reszek: cs.reszek};
  await ment('meta', 'csomag', helyi);
  helyiArchivumok();
  const kell = new Set(Object.values(cs.reszek).flatMap(r => r.darabok.map(d => d.f)));
  for (const k of await kulcsok('darab')) if (!kell.has(k)) await torol('darab', k);
}
export async function mindentTorol() {
  await torol('meta', 'csomag');
  await muvelet('darab', 'readwrite', s => s.clear());
  helyi = {darab: 0, reszek: {}};
  helyiArchivumok();
}
