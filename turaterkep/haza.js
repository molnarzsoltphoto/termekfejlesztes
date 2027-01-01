// Hogyan jutok el innen? Megállók a pont körül és a valódi indulásaik (menetrend.js)
import {nap} from './menetrend.js';
const PERC = 6e4;
// Azonos nevű oszlopok egy megállóként; távolság szerint
export async function csoportok(mr, [lon, lat], sugar, fajtak, max) {
  const ki = new Map();
  for (const m of await mr.megallok(lon, lat, sugar, fajtak)) {
    const k = nevkulcs(m.nev), c = ki.get(k);
    if (c) c.tagok.push(m); else ki.set(k, {nev: m.nev, hely: m.hely, tav: m.tav, tagok: [m]});
  }
  return [...ki.values()].slice(0, max);
}
// Indulások tol-tól az üzemnap végéig (másnap 3 óra). Éjfél után az előző üzemnap számít
export async function indulasai(mr, cs, tol, kovNap = false) {
  const n = new Date(tol - 3 * 60 * PERC); if (kovNap) n.setDate(n.getDate() + 1);
  const ki = [], eleje = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 3), vege = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 3);
  for (const e of [0, 1]) {
    const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() + e);
    for (const x of await mr.indulasok(cs.tagok, nap(d))) {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, x.p);
      if (t >= eleje && t < vege && (kovNap || t >= tol)) ki.push({t, v: x.v, cel: x.cel, faj: x.faj, nev: cs.nev, hely: cs.hely, tav: cs.tav});
    }
  }
  return ki;
}
// Ami ide, a környékbeli megállók egyikéhez tart, az nem visz el innen
const nevkulcs = s => s.toLowerCase().replace(/[^\p{L}\d]/gu, '');
export const idetart = (cs, kozel) => { const n = new Set(cs.filter(c => c.tav < kozel).map(c => nevkulcs(c.nev))); return x => n.has(nevkulcs(x.cel)); };
export const gyaloglas = (m, bicaj) => Math.ceil(m * 1.3 / (bicaj ? 200 : 70));      // perc, légvonalból becsülve
// A túra végétől: a következő járatok, az utolsók, és mikor kell legkésőbb elindulni
export async function hazaut(mr, cel, indul, erk, bicaj) {
  const cs = await csoportok(mr, cel, bicaj ? 8000 : 2500, bicaj ? 'vh' : 'btmkhv', bicaj ? 5 : 8);
  const ures = {van: cs.length > 0, kov: [], utolsok: [], figy: await hianyok(mr, cs, erk)};
  if (!cs.length) return ures;
  const tura = erk - indul, mind = [], ide = idetart(cs, 2500);
  for (const c of cs) { const s = gyaloglas(c.tav, bicaj); for (const x of await indulasai(mr, c, indul)) if (!ide(x)) mind.push({...x, seta: s}); }
  // Ugyanaz a járat több környékbeli megállóban is szerepel: a túra végéhez legközelebbi marad
  mind.sort((a, b) => a.tav - b.tav);
  const jo = [], volt = new Map();
  for (const x of mind) { const k = x.v + '|' + x.cel, l = volt.get(k) || []; if (l.some(y => y.tav < x.tav && Math.abs(y.t - x.t) < 15 * PERC)) continue; l.push(x); volt.set(k, l); jo.push(x); }
  jo.sort((a, b) => a.t - b.t);
  const biztos = jo.filter(x => !x.v.endsWith('*')), utolsok = new Map();
  for (const x of biztos) utolsok.set(x.cel, {...x, indulj: new Date(x.t - tura - (x.seta + 10) * PERC)});
  return {...ures, kov: jo.filter(x => x.t - erk >= x.seta * PERC), utolsok: [...utolsok.values()].sort((a, b) => b.t - a.t), volt: jo.length > 0};
}
// Mely források nem érvényesek aznap
export async function hianyok(mr, cs, mikor) {
  const iso = nap(new Date(mikor - 3 * 60 * PERC)), m = cs.flatMap(c => c.tagok);
  return [...(await mr.ervenyes([...new Set(m.map(x => x.forras))], iso)).filter(e => !e.jo).map(e => e.nev), ...await mr.hianyzik(m, iso)];
}
