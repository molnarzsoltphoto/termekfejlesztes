// Napkelte, napnyugta (offline) és időjárás (Open-Meteo, csak nettel)
const R = Math.PI / 180;
// A nap adott helyen, a d helyi naptári napján; {kel, nyug} Date-ként
export function nap2([lon, lat], d) {
  const n = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12) / 864e5 - 10957.5, j = n - lon / 360;
  const M = (357.5291 + .98560028 * j) % 360, C = 1.9148 * Math.sin(M * R) + .02 * Math.sin(2 * M * R) + .0003 * Math.sin(3 * M * R), L = (M + C + 282.9372) % 360;
  const del = j + .0053 * Math.sin(M * R) - .0069 * Math.sin(2 * L * R), dek = Math.asin(Math.sin(L * R) * Math.sin(23.44 * R));
  const w = Math.acos((Math.sin(-.833 * R) - Math.sin(lat * R) * Math.sin(dek)) / (Math.cos(lat * R) * Math.cos(dek))) / R / 360;
  const ido = x => new Date((x + 10957.5) * 864e5);
  return {kel: ido(del - w), nyug: ido(del + w)};
}
export const hm = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

const KOD = [[0, 'derült', 'nap'], [2, 'gyengén felhős', 'nap'], [3, 'borult', 'felho'], [48, 'ködös', 'felho'], [57, 'szitálás', 'eso'], [65, 'eső', 'eso'], [67, 'ónos eső', 'eso'], [77, 'havazás', 'ho'], [82, 'zápor', 'eso'], [86, 'hózápor', 'ho'], [99, 'zivatar', 'vihar']];
const RAJZ = {nap: '<circle cx="12" cy="12" r="4.5" fill="#f2a900"/><path stroke="#f2a900" d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  felho: '<path fill="#c9ced3" d="M7 19a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5-1A4.5 4.5 0 0 1 17 19z"/>', eso: '<path fill="#c9ced3" d="M7 15a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5-1A4.5 4.5 0 0 1 17 15z"/><path stroke="#1a73e8" d="m8 18-1 3M12 18l-1 3M16 18l-1 3"/>',
  ho: '<path fill="#c9ced3" d="M7 15a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5-1A4.5 4.5 0 0 1 17 15z"/><path stroke="#5aa6d8" stroke-linecap="round" stroke-width="2.6" d="M8 19h0M12 21h0M16 19h0"/>', vihar: '<path fill="#9aa2aa" d="M7 15a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5-1A4.5 4.5 0 0 1 17 15z"/><path fill="#f2a900" d="m13 13-4 6h3l-1 4 4-6h-3z"/>'};
export const kod = k => { const q = KOD.find(x => k <= x[0]) || KOD[2]; return {szoveg: q[1], svg: `<svg class="idoi" viewBox="0 0 24 24" aria-hidden="true">${RAJZ[q[2]]}</svg>`}; };
export const fok = t => String(Math.round(t) || 0).replace('-', '−') + '°';

const tar = new Map();
// Kb. 1 km-re kerekített helyre kér; fél óráig nem kér újra. mag: a hely magassága méterben
export async function idojaras([lon, lat], mag) {
  const q = new URLSearchParams({latitude: lat.toFixed(2), longitude: lon.toFixed(2), timezone: 'Europe/Budapest', forecast_days: 7, wind_speed_unit: 'kmh',
    current: 'temperature_2m,weather_code', hourly: 'temperature_2m,weather_code,precipitation_probability,precipitation,wind_gusts_10m', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max'});
  if (mag != null) q.set('elevation', Math.round(mag / 50) * 50);
  const k = q.toString(), v = tar.get(k);
  if (v && Date.now() - v.t < 18e5) return v.p;
  const jel = new AbortController(), o = setTimeout(() => jel.abort(), 12000);
  const p = fetch('https://api.open-meteo.com/v1/forecast?' + k, {signal: jel.signal}).then(r => { if (!r.ok) throw new Error('Az időjárás most nem érhető el.'); return r.json(); }).finally(() => clearTimeout(o));
  if (tar.size > 40) tar.clear();
  tar.set(k, {t: Date.now(), p}); p.catch(() => tar.delete(k));
  return p;
}
// Összegzés két időpont közé; null, ha az előrejelzés nem ér odáig
export function koztes(w, a, b) {
  const h = w.hourly, i = h.time.map((t, i) => [new Date(t), i]).filter(([t]) => t >= a - 36e5 && t <= b).map(x => x[1]);
  if (!i.length || new Date(h.time.at(-1)) < b) return null;
  const m = n => i.map(j => h[n][j]).filter(x => x != null), T = m('temperature_2m');
  if (!T.length) return null;
  return {min: Math.min(...T), max: Math.max(...T), eso: Math.max(0, ...m('precipitation_probability')), mm: m('precipitation').reduce((s, x) => s + x, 0), szel: Math.max(0, ...m('wind_gusts_10m')), kod: Math.max(0, ...m('weather_code'))};
}
