// Körtúra-javaslat: a rajtból nyolc irányba háromszöget tervez jelzett csomópontokon át, és a legjobb hármat adja
import {PROFILOK, elemzes, tavolsag} from './utvonal.js';
// Oda-vissza csonkok (zsákutca a fordulópontnál) levágása
export function metsz(vonal, jelzok) {
  const v = [], j = [], azonos = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  vonal.forEach((p, i) => {
    if (azonos(v.at(-1), p)) return;
    if (v.length > 1 && azonos(v.at(-2), p)) { v.pop(); j.pop(); return; }
    if (v.length) j.push(jelzok[i - 1] ?? jelzok.at(-1)); v.push(p);
  });
  return {vonal: v, jelzok: j};
}
const szak = (a, b) => a[0] < b[0] || a[0] === b[0] && a[1] < b[1] ? a + '|' + b : b + '|' + a;
function atfedes(v) {
  const volt = new Set(); let d = 0, o = 0;
  for (let i = 1; i < v.length; i++) { const k = szak(v[i - 1], v[i]), h = tavolsag(v[i - 1], v[i]); o += h; if (volt.has(k)) d += h; else volt.add(k); }
  return {arany: o ? d / o : 1, szakaszok: volt};
}
// cel: {tav: méter} vagy {ido: óra, pihenő nélkül}; tempo: a tervező tempószorzója
export async function korok(halo, rajt, profil, cel, tempo, magassag, halad, jel) {
  const gy = PROFILOK[profil].gyalog, becs = cel.tav || cel.ido * tempo * (gy ? 3300 : 14000), jeloltek = [];
  for (let i = 0; i < 8; i++) {
    halad(i / 8);
    let r = becs / 4.05, legj = null;
    for (let k = 0; k < 4; k++) {
      const pont = f => [rajt[0] + r * Math.sin(f) / (111320 * Math.cos(rajt[1] * Math.PI / 180)), rajt[1] + r * Math.cos(f) / 111320], f = i * Math.PI / 4;
      try {
        const p1 = await halo.csomopont(pont(f - .52), r * .35, profil), p2 = await halo.csomopont(pont(f + .52), r * .35, profil);
        if (!p1 || !p2 || tavolsag(p1, p2) < r * .2) break;
        const jart = new Set(), vonal = [], jelzok = [], pontok = [rajt, p1, p2, rajt];
        for (let s = 1; s < 4; s++) {
          const q = await halo.szakasz(pontok[s - 1], pontok[s], profil, jel, jart);
          q.elek.forEach(e => jart.add(e));
          if (vonal.length) jelzok.push(q.jelzok[0]);
          vonal.push(...q.vonal); jelzok.push(...q.jelzok);
        }
        const m = metsz(vonal, jelzok);
        if (m.vonal.length < 10) break;
        const e = await elemzes(m.vonal, m.jelzok, profil, magassag), a = atfedes(m.vonal), arany = cel.tav ? e.tav / cel.tav : e.ido / tempo / cel.ido;
        const pont2 = Math.abs(Math.log(arany)) * 3 + a.arany * 3 - (gy ? e.meg.jelzett : e.meg.bicajos) / e.tav * 1.4 + e.meg.fout / e.tav * 4;
        if (!legj || pont2 < legj.pont) legj = {pontok, ...m, e, pont: pont2, arany, atf: a};
        if (Math.abs(arany - 1) < .1) break;
        r *= Math.max(.5, Math.min(1.7, 1 / arany));
      } catch (e) { if (e.name === 'AbortError') throw e; break; }
      if (jel?.aborted) throw new DOMException('', 'AbortError');
    }
    if (legj && legj.arany > .75 && legj.arany < 1.25 && legj.atf.arany < .35) jeloltek.push(legj);
    await new Promise(r => setTimeout(r));
  }
  halad(1);
  const ki = [];
  for (const j of jeloltek.sort((a, b) => a.pont - b.pont)) {
    const kozos = k => { let n = 0; for (const s of j.atf.szakaszok) if (k.atf.szakaszok.has(s)) n++; return n / j.atf.szakaszok.size; };
    if (ki.length < 3 && ki.every(k => kozos(k) < .6)) ki.push(j);
  }
  return ki;
}
