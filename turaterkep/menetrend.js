// Megállók offline menetrendje (formátum: epites/menetrend.py)
export const nap = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sorszam = iso => Math.round(Date.parse(iso + 'T00:00Z') / 864e5);
export class Menetrend {
  constructor(olvas) { this.olvas = olvas; this.cellak = new Map(); }
  fej() {
    return this._fej ||= (async () => {
      const h = new DataView(await this.olvas(0, 4)).getUint32(0, true);
      this.torzs = 4 + h;
      const f = JSON.parse(new TextDecoder().decode(await this.olvas(4, h)));
      f.bit = f.maszk.map(m => BigInt('0x' + m));
      return f;
    })().catch(e => { this._fej = null; throw e; });
  }
  async cella(k) {
    if (!this.cellak.has(k)) {
      const c = (await this.fej()).cella[k];
      if (!c) return [];
      const ki = new Blob([await this.olvas(this.torzs + c[0], c[1])]).stream().pipeThrough(new DecompressionStream('gzip'));
      if (this.cellak.size > 12) this.cellak.clear();
      this.cellak.set(k, JSON.parse(await new Response(ki).text()));
    }
    return this.cellak.get(k);
  }
  // A pont közelében lévő megállók; fajták pl. 'vh' vagy 'btmk'
  async megallok(lon, lat, sugar, fajtak) {
    const k = Math.cos(lat * Math.PI / 180) * 111320, ki = [], d = sugar / 111320 * 1.6;
    for (let x = Math.floor((lon - d) * 10); x <= Math.floor((lon + d) * 10); x++) for (let y = Math.floor((lat - d) * 10); y <= Math.floor((lat + d) * 10); y++)
      for (const m of await this.cella(x + '_' + y)) {
        const t = Math.hypot((m[1] - lon) * k, (m[2] - lat) * 111320), v = m[4].filter(j => fajtak.includes(j[2]));
        if (t <= sugar && v.length) ki.push({nev: m[0], hely: [m[1], m[2]], forras: m[3], tav: t, jaratok: v});
      }
    return ki.sort((a, b) => a.tav - b.tav);
  }
  // Egy naptári nap indulásai: az előző nap éjfél utáni járataival együtt. p: perc az adott nap 0:00-tól
  async indulasok(megallok, iso) {
    const f = await this.fej(), n = sorszam(iso) - sorszam(f.kezd), ki = [], volt = new Set();
    for (const [i, eltol] of [[n, 0], [n - 1, 1440]]) {
      if (i < 0 || i >= f.napok) continue;
      for (const m of megallok) for (const [v, cel, faj, mk, t] of m.jaratok) {
        if (!(f.bit[mk] >> BigInt(i) & 1n)) continue;
        let p = 0;
        for (const q of t) {
          p += q;
          const r = p - eltol, k = `${v}|${cel}|${r}`;
          if (r < 0 || r >= 1440 || volt.has(k)) continue;   // a szomszédos kocsiállásokat nem ismételjük
          volt.add(k); ki.push({p: r, v, cel, faj, m});
        }
      }
    }
    ki.sort((a, b) => a.p - b.p || a.v.localeCompare(b.v, 'hu', {numeric: true}));
    // Ugyanaz a járat két szomszédos megállóhelyen 1-2 perc különbséggel: csak az első kell
    const elozo = new Map();
    return ki.filter(x => { const k = x.v + '|' + x.cel, e = elozo.get(k); if (e && e.m !== x.m && x.p - e.p <= 2) return false; elozo.set(k, x); return true; });
  }
  // Vonalak, amelyekről aznapra nincs adat, pedig itt megállnak
  async hianyzik(megallok, iso) {
    const f = await this.fej();
    return (f.hiany || []).filter(([, tol, ig, h]) => (iso < tol || iso > ig) && megallok.some(m => m.jaratok.some(j => j[2] === 'v') && h.some(([x, y]) => Math.abs(x - m.hely[0]) < .004 && Math.abs(y - m.hely[1]) < .003))).map(h => h[0]);
  }
  async ervenyes(forrasok, iso) { const f = await this.fej(); return forrasok.map(i => f.forras[i]).map(([nev, tol, ig]) => ({nev, tol, ig, jo: iso >= tol && iso <= ig})); }
}
