// Offline névkeresés (adat: epites/kereses.py)
import * as F from './forras.js';
export const sima = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const SULY = {telepules: 0, csucs: 1, kilato: 1, var: 1, haz: 1, vasut: 1, busz: 3};
let adat, kulcs;
async function betolt() {
  const g = await F.reszForras('kereso');
  if (kulcs !== g.kulcs) {
    const b = new Blob([await g.olvas(0, g.meret)]).stream().pipeThrough(new DecompressionStream('gzip'));
    adat = JSON.parse(await new Response(b).text()).map(([nev, faj, lon, lat, telep, mag]) => ({nev, faj, lon, lat, telep, mag, n: sima(nev), h: sima(telep)}));
    kulcs = g.kulcs;
  }
  return adat;
}
export async function keres(szoveg, [clon, clat]) {
  const k = szoveg.match(/^\s*(4[5-8][.,]\d+)[\s,;]+(1[6-9]|2[0-3])([.,]\d+)\s*$/);
  if (k) return [{nev: 'Koordináta', faj: 'pont', lat: +k[1].replace(',', '.'), lon: +(k[2] + k[3]).replace(',', '.'), telep: '', mag: 0}];
  const q = sima(szoveg), szavak = q.split(' ');
  if (q.length < 2) return [];
  const ki = [];
  for (const e of await betolt()) {
    let r;
    if (e.n === q) r = 0; else if (e.n.startsWith(q)) r = 1; else if ((' ' + e.n).includes(' ' + q)) r = 2;
    else if (szavak.every(s => (' ' + e.n + ' ' + e.h).includes(' ' + s)) && szavak.some(s => (' ' + e.n).includes(' ' + s))) r = 2.5; else if (q.length > 2 && e.n.includes(q)) r = 4; else continue;
    const d = Math.hypot((e.lon - clon) * 75, (e.lat - clat) * 111.2);
    ki.push([r * 4 + (SULY[e.faj] ?? 2) + Math.min(3, d / 40), e, d]);
  }
  return ki.sort((a, b) => a[0] - b[0]).slice(0, 30).map(([, e, d]) => ({...e, d}));
}
