// Offline útvonaltervező motor: A* az országos úthálózaton (epites/graf.py a formátum leírása).
// Nem nyúl a képernyőhöz és a hálózathoz: az adatot az olvaso(eltolás, hossz) függvény adja.
const KLS = {FOUT: 0, MASOD: 1, HARMAD: 2, KICSI: 3, SETANY: 4, OSVENY: 5, FOLDUT: 6, KEREKPARUT: 7, LEPCSO: 8, KOMP: 9, LOVAS: 10};
const oszt = f => f & 15, burk = f => f >> 4 & 3, jelzett = f => f >> 6 & 1, bicajos = f => f >> 7 & 1, neh = f => f >> 12 & 3;
const gyalog = [5, 3, 1.9, 1.35, 1.05, 1, 1, 1.25, 1.2, 1.5, 1.05];

// Költségszorzó (1 = semleges); Infinity = nem járható. min: a legkisebb lehetséges szorzó
export const PROFILOK = {
  tura: {nev: 'Gyalogtúra', gyalog: true, min: .7, ar: f => f >> 8 & 1 ? Infinity : gyalog[oszt(f)] * (jelzett(f) ? .7 : 1)},
  trekking: {nev: 'Bicaj: túra', min: .6, ar: f => bic(f, [3.5, 1.7, 1.15, 1, 1.5, 2, 1.3, .85, 9, 1.5, 3], [1.15, 1, 1.15, 1.7], .75)},
  mtb: {nev: 'Bicaj: MTB', min: .6, ar: f => bic(f, [5, 2.5, 1.5, 1.1, 1.5, .85, .8, 1, 6, 1.5, 1.2], [1, 1.05, 1, 1], .85)},
  orszaguti: {nev: 'Bicaj: országúti', min: .8, ar: f => bic(f, [2, 1.1, .95, 1, 2, 6, 3, .95, 12, 1.5, 9], [1.3, 1, 3, 6], .9)}
};
function bic(f, o, b, ut) {
  if (f >> 9 & 1) return Infinity;
  const k = oszt(f);
  return Math.max(.6, o[k] * (k === KLS.KOMP ? 1 : b[burk(f)]) * (bicajos(f) ? ut : 1) * (neh(f) > 1 && k !== KLS.KOMP ? 1.6 : 1));
}

const FOK = 111320, kulcs = (x, y) => x * 1e7 + y, kx = y => Math.cos(y / 1e5 * Math.PI / 180);
const dist = (x, y, a, b) => Math.hypot((x - a) * kx((y + b) / 2), y - b) * FOK / 1e5;
export const tavolsag = (a, b) => dist(a[0] * 1e5, a[1] * 1e5, b[0] * 1e5, b[1] * 1e5);   // méter, [lon, lat]

export class Halozat {
  constructor(olvaso) { this.olvaso = olvaso; this.cellak = new Map(); this.csomo = new Map(); }
  async index() {
    return this._index ||= (async () => {
      const h = new DataView(await this.olvaso(0, 4)).getUint32(0, true);
      this.torzs = 4 + h;
      return JSON.parse(new TextDecoder().decode(await this.olvaso(4, h)));
    })().catch(e => { this._index = null; throw e; });
  }
  cella(cx, cy) {
    const k = cx + '_' + cy;
    let c = this.cellak.get(k);
    if (!c) {
      if (this.cellak.size > 260) { this.cellak.clear(); this.csomo.clear(); }   // a memória ne nőjön korlátlanul
      c = this.tolt(k, cx, cy).catch(e => { this.cellak.delete(k); throw e; });
      this.cellak.set(k, c);
      c.then(() => { c.kesz = true; }, () => {});
    }
    return c;
  }
  async tolt(k, cx, cy) {
    const h = (await this.index())[k];
    if (!h) return [];
    const ki = new Blob([await this.olvaso(this.torzs + h[0], h[1])]).stream().pipeThrough(new DecompressionStream('gzip'));
    const b = new Uint8Array(await new Response(ki).arrayBuffer()), elek = [];
    let p = 0, ex = cx * 10000, ey = cy * 10000;
    const v = () => { let n = 0, s = 1, c; do { c = b[p++]; n += (c & 127) * s; s *= 128; } while (c & 128); return n % 2 ? -(n + 1) / 2 : n / 2; };
    while (p < b.length) {
      const f = b[p] | b[p + 1] << 8; p += 2;
      const n = v(), pt = new Int32Array(n * 2);
      let x = ex += v(), y = ey += v(), hossz = 0;
      pt[0] = x; pt[1] = y;
      for (let i = 1; i < n; i++) { const X = x + v(), Y = y + v(); hossz += dist(x, y, X, Y); pt[i * 2] = x = X; pt[i * 2 + 1] = y = Y; }
      const el = {f, pt, h: hossz, a: kulcs(pt[0], pt[1]), b: kulcs(x, y)};
      elek.push(el);
      // Egy csomópont éleit csak a saját cellája tölti be, így nincs ismétlés
      const ide = (q, X, Y) => { if (Math.floor(X / 10000) === cx && Math.floor(Y / 10000) === cy) { const l = this.csomo.get(q); l ? l.push(el) : this.csomo.set(q, [el]); } };
      ide(el.a, pt[0], pt[1]); if (el.a !== el.b) ide(el.b, x, y);
    }
    return elek;
  }
  // A ponthoz legközelebbi, a profillal járható él
  async illeszt([lon, lat], prof) {
    const x = lon * 1e5, y = lat * 1e5, k = kx(y);
    const zart = new Set();
    for (const sugar of [300, 1500]) {
      const sz = sugar / 1.113, cellak = [], jelolt = [];
      for (let cx = Math.floor((x - sz / k) / 10000); cx <= Math.floor((x + sz / k) / 10000); cx++)
        for (let cy = Math.floor((y - sz) / 10000); cy <= Math.floor((y + sz) / 10000); cy++) cellak.push(this.cella(cx, cy));
      for (const elek of await Promise.all(cellak)) for (const el of elek) {
        if (prof.ar(el.f) === Infinity || (el.f & 15) === KLS.KOMP) continue;
        const pt = el.pt;
        let legj = {d: Infinity};
        for (let i = 2; i < pt.length; i += 2) {
          const ax = (pt[i - 2] - x) * k, ay = pt[i - 1] - y, dx = (pt[i] - pt[i - 2]) * k, dy = pt[i + 1] - pt[i - 1];
          const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + t * dx, ay + t * dy) * 1.1132;
          if (d < legj.d) legj = {d, el, i, t, x: pt[i - 2] + t * (pt[i] - pt[i - 2]), y: pt[i - 1] + t * dy};
        }
        if (legj.d <= sugar) jelolt.push(legj);
      }
      jelolt.sort((a, b) => a.d - b.d);
      for (const j of jelolt) if (await this.kijut(j.el, prof, zart)) return j;
    }
    throw new Error('A pont közelében nincs járható út.');
  }
  // Körtúra fordulópontja: a ponthoz közeli elágazás, lehetőleg jelzett utak találkozása
  async csomopont([lon, lat], sugar, profNev) {
    const prof = PROFILOK[profNev], x = lon * 1e5, y = lat * 1e5, k = kx(y), sz = sugar / 1.113, cellak = [];
    for (let cx = Math.floor((x - sz / k) / 10000); cx <= Math.floor((x + sz / k) / 10000); cx++) for (let cy = Math.floor((y - sz) / 10000); cy <= Math.floor((y + sz) / 10000); cy++) cellak.push(this.cella(cx, cy));
    await Promise.all(cellak);
    const zart = new Set(), jeloltek = [], volt = new Set();
    for (const elek of await Promise.all(cellak)) for (const e of elek) for (const q of [e.a, e.b]) {
      if (volt.has(q)) continue; volt.add(q);
      const a = Math.floor(q / 1e7), b = q - a * 1e7, d = dist(x, y, a, b);
      if (d > sugar) continue;
      const l = (this.csomo.get(q) || []).filter(e => prof.ar(e.f) !== Infinity && oszt(e.f) !== KLS.KOMP);
      if (l.length < 2) continue;
      const jo = l.filter(e => prof.gyalog ? jelzett(e.f) : bicajos(e.f) || oszt(e.f) === KLS.KEREKPARUT).length;
      jeloltek.push({q, a, b, el: l[0], p: d / sugar - Math.min(3, jo) * .4});
    }
    jeloltek.sort((m, n) => m.p - n.p);
    for (const j of jeloltek.slice(0, 12)) if (await this.kijut(j.el, prof, zart)) return [j.a / 1e5, j.b / 1e5];
    return null;
  }
  // Elszigetelt darabra (pl. lezárt udvar, csak gyalog járható sétány) ne illesszünk
  async kijut(el, prof, zart) {
    if (zart.has(el.a)) return false;
    const volt = new Set([el.a]), sor = [el.a];
    while (sor.length && volt.size < 400) {
      const k = sor.pop(), x = Math.floor(k / 1e7), y = k - x * 1e7;
      await this.cella(Math.floor(x / 10000), Math.floor(y / 10000));
      for (const e of this.csomo.get(k) || []) if (prof.ar(e.f) !== Infinity) for (const q of [e.a, e.b]) if (!volt.has(q)) { volt.add(q); sor.push(q); }
    }
    if (volt.size >= 400) return true;
    volt.forEach(q => zart.add(q));
    return false;
  }
  async szakasz(tol, ig, profNev, jel, jart) {   // jart: már bejárt élek, ezeket a körtúra kerüli
    const prof = PROFILOK[profNev], [S, T] = [await this.illeszt(tol, prof), await this.illeszt(ig, prof)];
    const irany = (f, elore) => { const e = f >> 10 & 3; return prof.gyalog || !e || (e === 1) === elore; };
    // Részél az illesztési ponttól a két végpontig
    const resz = (s, veg) => {
      const q = s.el.pt, ki = [[s.x, s.y]];
      if (veg) for (let i = s.i; i < q.length; i += 2) ki.push([q[i], q[i + 1]]);
      else for (let i = s.i - 2; i >= 0; i -= 2) ki.push([q[i], q[i + 1]]);
      let h = 0; for (let i = 1; i < ki.length; i++) h += dist(...ki[i - 1], ...ki[i]);
      return {ki, h};
    };
    const g = new Map(), elozo = new Map(), kup = new Kupac(), zart = new Set(), CEL = -1, RAJT = -2;
    const becs = k => { const x = Math.floor(k / 1e7); return dist(x, k - x * 1e7, T.x, T.y) * prof.min; };
    const betesz = (k, uj, h) => { if (uj < (g.get(k) ?? Infinity)) { g.set(k, uj); elozo.set(k, h); kup.be(k, uj + (k === CEL ? 0 : becs(k))); } };
    for (const veg of [true, false]) if (irany(S.el.f, veg)) { const r = resz(S, veg); betesz(veg ? S.el.b : S.el.a, r.h * prof.ar(S.el.f), {honnan: RAJT, f: S.el.f, pont: r.ki}); }
    if (S.el === T.el || S.el.a === T.el.a && S.el.b === T.el.b && S.el.h === T.el.h) {
      const elore = T.i > S.i || T.i === S.i && T.t >= S.t;
      if (irany(S.el.f, elore)) {
        const q = S.el.pt, ki = [[S.x, S.y]];
        if (elore) for (let i = S.i; i < T.i; i += 2) ki.push([q[i], q[i + 1]]); else for (let i = S.i - 2; i >= T.i; i -= 2) ki.push([q[i], q[i + 1]]);
        ki.push([T.x, T.y]);
        let h = 0; for (let i = 1; i < ki.length; i++) h += dist(...ki[i - 1], ...ki[i]);
        betesz(CEL, h * prof.ar(S.el.f), {honnan: RAJT, f: S.el.f, pont: ki});
      }
    }
    const cel = new Map();
    for (const veg of [true, false]) if (irany(T.el.f, !veg)) { const r = resz(T, veg); cel.set(veg ? T.el.b : T.el.a, {ar: r.h * prof.ar(T.el.f), pont: r.ki.reverse()}); }
    for (let db = 0, k; (k = kup.ki()) !== undefined; db++) {
      if (k === CEL) return this.vissza(elozo, S, T);
      if (zart.has(k)) continue;
      zart.add(k);
      if (db > 2.5e6) throw new Error('Túl nagy a távolság. Tegyél be közbenső pontot.');
      if (db % 30000 === 29999) { await new Promise(r => setTimeout(r)); if (jel?.aborted) throw new DOMException('', 'AbortError'); }
      const gk = g.get(k), x = Math.floor(k / 1e7), y = k - x * 1e7;
      const c = this.cella(Math.floor(x / 10000), Math.floor(y / 10000));
      if (!c.kesz) await c;
      const v = cel.get(k);
      if (v) betesz(CEL, gk + v.ar, {honnan: k, f: T.el.f, pont: v.pont});
      for (const el of this.csomo.get(k) || []) {
        const a = prof.ar(el.f) * (jart?.has(el) ? 4 : 1);
        if (a === Infinity) continue;
        if (el.a === k && irany(el.f, true)) betesz(el.b, gk + el.h * a, {honnan: k, f: el.f, el, elore: true});
        if (el.b === k && irany(el.f, false)) betesz(el.a, gk + el.h * a, {honnan: k, f: el.f, el, elore: false});
      }
    }
    throw new Error('Nincs összefüggő út a két pont között.');
  }
  vissza(elozo, S, T) {
    const reszek = [];
    for (let k = -1; k !== -2;) { const e = elozo.get(k); reszek.push(e); k = e.honnan; }
    const vonal = [], jelzok = [];      // jelzok[i]: a vonal[i]–vonal[i+1] szakasz jellemzői
    for (const r of reszek.reverse()) {
      let p = r.pont;
      if (!p) { p = []; for (let i = 0; i < r.el.pt.length; i += 2) p.push([r.el.pt[i], r.el.pt[i + 1]]); if (!r.elore) p.reverse(); }
      for (const q of p) {
        const u = vonal.at(-1);
        if (u && u[0] === q[0] && u[1] === q[1]) continue;
        if (u) jelzok.push(r.f);
        vonal.push(q);
      }
    }
    if (vonal.length === 1) { vonal.push(vonal[0]); jelzok.push(0); }
    return {elek: reszek.map(r => r.el).filter(Boolean), vonal: vonal.map(([x, y]) => [x / 1e5, y / 1e5]), jelzok, eltolas: Math.max(S.d, T.d)};
  }
}
class Kupac {
  constructor() { this.k = []; this.v = []; }
  be(k, v) {
    let i = this.k.length;
    for (let s; i && this.v[s = i - 1 >> 1] > v; i = s) { this.k[i] = this.k[s]; this.v[i] = this.v[s]; }
    this.k[i] = k; this.v[i] = v;
  }
  ki() {
    const K = this.k, V = this.v, e = K[0], k = K.pop(), v = V.pop(), n = K.length;
    if (!n) return e;
    let i = 0;
    for (let c; (c = 2 * i + 1) < n; i = c) { if (c + 1 < n && V[c + 1] < V[c]) c++; if (V[c] >= v) break; K[i] = K[c]; V[i] = V[c]; }
    K[i] = k; V[i] = v;
    return e;
  }
}

// --- Táv, szint, menetidő ---
// magassag([lon, lat]) -> méter vagy null
export async function elemzes(vonal, jelzok, profNev, magassag) {
  const tav = [0];
  for (let i = 1; i < vonal.length; i++) tav.push(tav[i - 1] + tavolsag(vonal[i - 1], vonal[i]));
  const ossz = tav.at(-1), lepes = Math.max(30, ossz / 3000), n = Math.max(2, Math.round(ossz / lepes) + 1);
  const minta = [], hely = [];
  for (let i = 0, j = 0; i < n; i++) {
    const s = ossz * i / (n - 1);
    while (j < tav.length - 2 && tav[j + 1] < s) j++;
    const t = tav[j + 1] > tav[j] ? Math.min(1, (s - tav[j]) / (tav[j + 1] - tav[j])) : 0;
    hely.push([vonal[j][0] + t * (vonal[j + 1][0] - vonal[j][0]), vonal[j][1] + t * (vonal[j + 1][1] - vonal[j][1])]);
    minta.push({s, j});
  }
  const nyers = await Promise.all(hely.map(magassag));
  // Mozgóátlag: a 30 m-es modell zaja és a fák teteje ne adjon ál-szintemelkedést
  const ab = Math.max(1, Math.round(75 / (ossz / (n - 1))));
  const mag = nyers.map((m, i) => { let o = 0, d = 0; for (let k = Math.max(0, i - ab); k <= Math.min(n - 1, i + ab); k++) if (nyers[k] != null) { o += nyers[k]; d++; } return d ? o / d : null; });
  const van = mag.every(m => m != null), fel = [0], le = [0];
  if (van) {
    let alap = mag[0];                // 5 m alatti hullámzás nem számít
    for (let i = 1; i < n; i++) {
      const d = mag[i] - alap;
      fel.push(fel[i - 1] + (d >= 5 ? d : 0)); le.push(le[i - 1] + (d <= -5 ? -d : 0));
      if (Math.abs(d) >= 5) alap = mag[i];
    }
  } else for (let i = 1; i < n; i++) { fel.push(0); le.push(0); }
  const ido = [0];
  for (let i = 1; i < n; i++) {
    const h = minta[i].s - minta[i - 1].s, f = jelzok?.[minta[i].j] ?? 1 << 4 | 3, e = fel[i] - fel[i - 1], l = le[i] - le[i - 1];
    let t;
    if (oszt(f) === KLS.KOMP && jelzok) t = h / 2500;
    else if (profNev === 'tura') { const v = h / 4000, m = e / 300 + l / 500; t = Math.max(v, m) + Math.min(v, m) / 2; }   // DIN 33466
    else t = h / 1000 / kerekSeb(profNev, f) + e / (profNev === 'orszaguti' ? 700 : 500);
    ido.push(ido[i - 1] + t);
  }
  // A DIN-képlet rövid szakaszonként számolva túlbecsülne, ezért gyalog km-es tömbökben számolunk, és arányosan osztjuk szét
  if (profNev === 'tura' && jelzok) {
    let uj = [0], i = 0;
    while (i < n - 1) {
      let j = i; while (j < n - 1 && minta[j].s - minta[i].s < 1000) j++;
      let komp = 0, h = 0;
      for (let k = i + 1; k <= j; k++) { const q = minta[k].s - minta[k - 1].s; oszt(jelzok[minta[k].j]) === KLS.KOMP ? komp += q : h += q; }
      const v = h / 4000, m = (fel[j] - fel[i]) / 300 + (le[j] - le[i]) / 500, t = Math.max(v, m) + Math.min(v, m) / 2 + komp / 2500;
      for (let k = i + 1; k <= j; k++) uj.push(uj[i] + t * (minta[k].s - minta[i].s) / (minta[j].s - minta[i].s || 1));
      i = j;
    }
    ido.splice(0, n, ...uj);
  }
  const meg = {szilard: 0, murva: 0, fold: 0, ismeretlen: 0, jelzett: 0, bicajos: 0, fout: 0, komp: 0};
  jelzok?.forEach((f, i) => {
    const h = tav[i + 1] - tav[i];
    if (oszt(f) === KLS.KOMP) { meg.komp += h; return; }
    meg[burk(f) ? ['', 'szilard', 'murva', 'fold'][burk(f)] : oszt(f) === KLS.FOLDUT || oszt(f) === KLS.OSVENY ? 'fold' : 'ismeretlen'] += h;
    if (jelzett(f)) meg.jelzett += h;
    if (bicajos(f) || oszt(f) === KLS.KEREKPARUT) meg.bicajos += h;
    if (oszt(f) === KLS.FOUT) meg.fout += h;
  });
  return {tav: ossz, fel: fel.at(-1), le: le.at(-1), ido: ido.at(-1), van, meg, minta: hely.map((h, i) => ({h, s: minta[i].s, m: mag[i], fel: fel[i], t: ido[i]}))};
}
function kerekSeb(p, f) {
  const b = burk(f), k = oszt(f), fold = b === 3 || !b && (k === KLS.FOLDUT || k === KLS.OSVENY);
  if (k === KLS.LEPCSO) return 2;
  return p === 'orszaguti' ? (fold ? 8 : b === 2 ? 13 : 24) : p === 'mtb' ? (fold ? 11 : b === 2 ? 15 : 19) : fold ? 10 : b === 2 ? 14 : 18;
}

// A helyzet vetülete az útvonalra; a közeli (korábbi haladáshoz illő) szakaszt részesíti előnyben
export function vetulet(vonal, tav, [lon, lat], eddig = null) {
  const k = Math.cos(lat * Math.PI / 180) * FOK;
  let legj = null;
  for (let i = 1; i < vonal.length; i++) {
    const ax = (vonal[i - 1][0] - lon) * k, ay = (vonal[i - 1][1] - lat) * FOK, dx = (vonal[i][0] - vonal[i - 1][0]) * k, dy = (vonal[i][1] - vonal[i - 1][1]) * FOK;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(ax + t * dx, ay + t * dy), s = tav[i - 1] + t * (tav[i] - tav[i - 1]);
    // Oda-vissza és önmagát keresztező útvonalon ne ugorjon át a másik ágra
    const bunt = eddig == null ? s * 1e-5 : s < eddig - 60 ? 25 + Math.min(60, (eddig - s) / 50) : Math.min(60, Math.max(0, s - eddig - 300) / 20);
    if (!legj || d + bunt < legj.p) legj = {p: d + bunt, d, s, i, hely: [vonal[i - 1][0] + t * (vonal[i][0] - vonal[i - 1][0]), vonal[i - 1][1] + t * (vonal[i][1] - vonal[i - 1][1])]};
  }
  return legj;
}

// --- GPX ---
const xml = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
export function gpxKi(nev, e) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Túratérkép" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${xml(nev)}</name><trkseg>\n` +
    e.pontok.map(p => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}">${p[2] != null ? `<ele>${p[2].toFixed(1)}</ele>` : ''}</trkpt>`).join('\n') + '\n</trkseg></trk>\n</gpx>\n';
}
export function gpxBe(szoveg) {
  const d = new DOMParser().parseFromString(szoveg, 'application/xml');
  if (d.querySelector('parsererror')) throw new Error('Ez nem érvényes GPX-fájl.');
  const kell = t => [...d.getElementsByTagNameNS('*', t)].map(p => [+p.getAttribute('lon'), +p.getAttribute('lat')]).filter(p => isFinite(p[0]) && isFinite(p[1]) && (p[0] || p[1]));
  let vonal = kell('trkpt'); if (vonal.length < 2) vonal = kell('rtept');
  if (vonal.length < 2) throw new Error('Nincs útvonal a GPX-fájlban.');
  const nev = (d.querySelector('trk > name, rte > name') || d.querySelector('metadata > name'))?.textContent?.trim();
  return {nev: nev || 'GPX-útvonal', vonal};
}
