// Útvonaltervező felület, követés letérésjelzéssel, végigrepülés
import {Marker} from './lib/maplibre-gl.mjs';
import * as F from './forras.js';
import {csoportok, indulasai, idetart, hazaut, hianyok} from './haza.js';
import {nap2, hm, fok, kod, idojaras, koztes} from './ido.js';
import {korok} from './kor.js';
import {nap} from './menetrend.js';
import {Halozat, PROFILOK, elemzes, vetulet, tavolsag, gpxKi, gpxBe} from './utvonal.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 1e5 ? 1 : 0).replace('.', ',') + ' km';
const ora = h => { const p = Math.round(h * 60); return p < 60 ? p + ' perc' : Math.floor(p / 60) + ' ó ' + String(p % 60).padStart(2, '0') + ' p'; };
const EGTAJ = ['észak', 'északkelet', 'kelet', 'délkelet', 'dél', 'délnyugat', 'nyugat', 'északnyugat'];

export function tervezo({map, demCsempe, uzen, hely, mod, haromd, lapZar, lap, mrNyit, ebrenBe}) {
  let U = {pontok: [], profil: null, vonal: null, jelzok: null, e: null, nev: null, tempo: 1, kulso: false, kesz: false, indul: null, pih: 0};   // kulso: betöltött GPX; kesz: kész (kör)vonal, nem kell újratervezni
  let nyitva = false, sorszam = 0, jelolok = [], mutato = null, megszakit = null, mentettNyitva = false, reszlet = innerWidth >= 700;
  const szakaszok = new Map();

  // --- Adat ---
  let halo, haloKulcs;
  async function halozat() {
    const g = await F.reszForras('graf');
    if (haloKulcs !== g.kulcs) { halo = new Halozat(g.olvas); haloKulcs = g.kulcs; szakaszok.clear(); }
    return halo;
  }
  const demek = new Map();
  async function magassag([lon, lat]) {
    const n = 4096, x = (lon + 180) / 360 * n, s = Math.sin(lat * Math.PI / 180), y = (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
    const k = Math.floor(x) + '/' + Math.floor(y);
    if (!demek.has(k)) {
      if (demek.size > 80) demek.delete(demek.keys().next().value);
      demek.set(k, demCsempe(12, Math.floor(x), Math.floor(y)).catch(() => { demek.delete(k); return null; }));
    }
    const d = await demek.get(k);
    if (!d) return null;
    const px = Math.min(d.width - 1.001, Math.max(0, x % 1 * d.width - .5)), py = Math.min(d.height - 1.001, Math.max(0, y % 1 * d.height - .5));
    const i = Math.floor(px), j = Math.floor(py), a = px - i, b = py - j, m = (u, v) => d.data[(j + v) * d.width + i + u];
    return (m(0, 0) * (1 - a) + m(1, 0) * a) * (1 - b) + (m(0, 1) * (1 - a) + m(1, 1) * a) * b;
  }

  // --- Számítás ---
  async function szamol() {
    const en = ++sorszam;
    megszakit?.abort(); megszakit = new AbortController();
    if (!U.kulso && !(U.kesz && U.vonal)) {
      if (U.pontok.length < 2) { Object.assign(U, {vonal: null, jelzok: null, e: null}); rajzol(); panel(); return ment(); }
      allapot('Tervezés…');
      try {
        const h = await halozat(), vonal = [], jelzok = [];
        let messze = 0;
        for (let i = 1; i < U.pontok.length; i++) {
          const k = [U.profil, ...U.pontok[i - 1], ...U.pontok[i]].join();
          if (!szakaszok.has(k)) { const r = await h.szakasz(U.pontok[i - 1], U.pontok[i], U.profil, megszakit.signal); if (szakaszok.size > 60) szakaszok.clear(); szakaszok.set(k, r); }
          if (en !== sorszam) return;
          const r = szakaszok.get(k);
          if (vonal.length) { jelzok.push(r.jelzok[0]); } 
          vonal.push(...r.vonal); jelzok.push(...r.jelzok);
          messze = Math.max(messze, r.eltolas);
        }
        U.vonal = vonal; U.jelzok = jelzok;
        if (messze > 250) uzen(`Az egyik ponttól ${km(messze)}-re van a legközelebbi járható út.`, 5000);
      } catch (e) {
        if (en !== sorszam || e.name === 'AbortError') return;
        Object.assign(U, {vonal: null, jelzok: null, e: null}); rajzol(); panel();
        return allapot(e.message || 'Nem sikerült a tervezés.', true);
      }
    }
    const e = await elemzes(U.vonal, U.jelzok, U.profil, magassag);
    if (en !== sorszam) return;
    U.e = e; kovTav = null; H = null;
    rajzol(); panel(); ment();
    if (!nyitva) idok();      // követés közben is kell az utolsó járat
  }
  const ment = () => F.kvMent('aktiv', U.pontok.length || U.vonal ? {pontok: U.pontok, profil: U.profil, nev: U.nev, tempo: U.tempo, indul: U.indul, pih: U.pih, kulso: U.kulso, kesz: U.kesz, vonal: U.kulso || U.kesz ? U.vonal : null, jelzok: U.kesz ? U.jelzok : null} : null).catch(() => {});

  // --- Térkép ---
  function rajzol() {
    map.getSource('utv')?.setData({type: 'FeatureCollection', features: U.vonal ? [{type: 'Feature', properties: {}, geometry: {type: 'LineString', coordinates: U.vonal}}] : []});
    jelolok.forEach(m => m.remove());
    const n = U.pontok.length;
    jelolok = (U.kulso ? [U.vonal[0], U.vonal.at(-1)] : U.pontok).map((p, i, t) => {
      const el = document.createElement('div');
      el.className = 'tpont' + (i === 0 ? ' elso' : i === t.length - 1 ? ' utolso' : '');
      el.textContent = i === 0 ? 'R' : i === t.length - 1 ? 'C' : i;
      const m = new Marker({element: el, draggable: nyitva && !U.kulso}).setLngLat(p).addTo(map);
      m.on('dragend', () => { const q = m.getLngLat(); U.pontok[i] = [q.lng, q.lat]; U.kesz = false; szamol(); });
      el.addEventListener('click', ev => {
        ev.stopPropagation();
        if (nyitva && !U.kulso && n > 2 && i > 0 && i < n - 1 && confirm('Törlöd ezt a közbenső pontot?')) { U.pontok.splice(i, 1); U.kesz = false; szamol(); }
      });
      return m;
    });
  }
  function keret() {
    if (!U.vonal) return;
    const xs = U.vonal.map(p => p[0]), ys = U.vonal.map(p => p[1]);
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], {padding: {top: 90, bottom: nyitva ? Math.min(innerHeight * .55, 400) : 90, left: 40, right: 76}, duration: 800, maxZoom: 15});
  }

  // --- Panel ---
  function allapot(s, hiba) { const a = $('tallapot'); if (a) { a.textContent = s; a.className = hiba ? 'hiba' : ''; a.hidden = !s; } }
  function panel() {
    $('terv').setAttribute('aria-pressed', nyitva);
    $('tervlap').hidden = !nyitva;
    document.body.classList.toggle('tervez', nyitva);
    if (!nyitva) return;
    const e = U.e, m = e?.meg, gy = U.profil === 'tura';
    const sz = x => Math.round(x / e.tav * 100);
    $('tervtart').innerHTML = `<div class="tsor"><select id="tprofil" aria-label="Közlekedési mód">${Object.entries(PROFILOK).map(([k, p]) => `<option value="${k}"${k === U.profil ? ' selected' : ''}>${p.nev}</option>`).join('')}</select>
      <select id="ttempo" aria-label="Tempó">${[[.8, 'Lassú'], [1, 'Átlagos'], [1.25, 'Gyors']].map(([v, n]) => `<option value="${v}"${v === U.tempo ? ' selected' : ''}>${n} tempó</option>`).join('')}</select></div><div id="tkort"></div>
      <p id="tallapot"${e ? ' hidden' : ''}>${U.pontok.length ? 'Most koppints a célra. Több pontot is letehetsz.' : 'Koppints a térképre: az első pont a rajt.'}</p>` +
      (e ? `<div class="tszam"><div><b>${km(e.tav)}</b>táv</div><div><b>${ora(e.ido / U.tempo)}</b>menetidő</div><div><b>${e.van ? '↑ ' + Math.round(e.fel) + ' m' : '–'}</b>emelkedő</div><div><b>${e.van ? '↓ ' + Math.round(e.le) + ' m' : '–'}</b>lejtő</div></div>
      ${e.van ? '<canvas id="tprof" aria-label="Magassági profil"></canvas>' : '<p><small>Itt most nincs magassági adat, ezért a menetidő sík terepre szól.</small></p>'}
      <div class="tsor"><button id="tkovet" class="fo">${kovet ? 'Követés vége' : 'Indulás'}</button><button id="trepul" class="fo vil">Végigrepülés</button></div>
      <div class="tidok"><label>Mikor indulsz?<input type="datetime-local" id="tind" value="${nap(indulas())}T${hm(indulas()).padStart(5, '0')}" min="${nap(new Date())}T00:00"></label><label>Pihenő<select id="tpih">${[[0, 'nincs'], [.5, '30 perc'], [1, '1 óra'], [2, '2 óra']].map(([v, n]) => `<option value="${v}"${v === U.pih ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div><div id="tido"></div>
      ${reszlet && U.jelzok ? `<p class="tmeg">${[gy ? `${sz(m.jelzett)}% jelzett turistaúton` : `${sz(m.bicajos)}% kerékpárúton vagy kijelölt útvonalon`, `szilárd ${sz(m.szilard)}%`, `murva ${sz(m.murva)}%`, `föld ${sz(m.fold)}%`, m.ismeretlen / e.tav > .02 && `ismeretlen ${sz(m.ismeretlen)}%`, m.komp && 'komppal', m.fout > 200 && `<b>főúton ${km(m.fout)}</b>`].filter(Boolean).join(' · ')}</p>` : ''}` : '') +
      `<div class="tsor tkis">${[!U.kulso && U.pontok.length && ['tvissza', 'Visszavonás'], !U.kulso && U.pontok.length > 1 && tavolsag(U.pontok[0], U.pontok.at(-1)) > 30 && ['tkor', 'Vissza a rajthoz'], !U.kulso && !U.pontok.length && hely() && ['tinnen', 'Rajt: itt vagyok'], !U.kulso && !kovet && (!e || reszlet || korNyitva) && ['tkorut', korNyitva ? 'Körtúra bezárása' : 'Körtúra ajánlása'], regi && ['tregi', 'Eredeti terv'], e && ['tresz', reszlet ? 'Kevesebb' : 'Több…'], ...(e && !reszlet ? [] : [(U.pontok.length || U.vonal) && ['tfordit', 'Fordítva'], e && ['tment', 'Mentés'], e && ['tgpx', 'GPX küldése'], ['tbe', 'GPX megnyitása'], ['tlista', 'Mentett útvonalak'], (U.pontok.length || U.vonal) && ['ttorol', 'Törlés']])].filter(Boolean).map(([i, n]) => `<button id="${i}">${n}</button>`).join('')}</div><div id="tmentett"></div>`;
    $('tprofil').onchange = v => { U.profil = v.target.value; U.kesz = false; if (!U.kulso && U.pontok.length < 2) U.vonal = null; szamol(); };
    $('ttempo').onchange = v => { U.tempo = +v.target.value; panel(); ment(); };
    if ($('tind')) { $('tind').onchange = v => { U.indul = v.target.value || null; if (indulas() < Date.now() - 6e5) { U.indul = null; uzen('Ez már elmúlt, a mostani időponttal számolok.'); } panel(); ment(); }; $('tpih').onchange = v => { U.pih = +v.target.value; panel(); ment(); }; idok(); }
    const g = {
      tkorut: () => { korNyitva = !korNyitva; korRajz(); $('tervlap').scrollTop = 0; }, tregi: () => { U = regi; regi = null; if (kovet) kovetVege(); szamol().then(keret); },
      tresz: () => { reszlet = !reszlet; mentettNyitva = false; panel(); },
      tkovet: () => kovet ? kovetVege() : kovetIndul(), trepul: repul,
      tvissza: () => { U.pontok.pop(); U.kesz = false; szamol(); }, tkor: () => { U.pontok.push([...U.pontok[0]]); U.kesz = false; szamol(); },
      tinnen: () => { U.pontok = [hely()]; szamol(); },
      tfordit: () => { U.pontok.reverse(); if (U.kulso || U.kesz) { U.vonal = [...U.vonal].reverse(); if (U.jelzok) U.jelzok = [...U.jelzok].reverse(); } szamol(); },
      tment: mentes, tgpx: gpxKuld, tbe: () => $('gpxfajl').click(), tlista: () => { mentettNyitva = !mentettNyitva; lista(); },
      ttorol: torol
    };
    for (const i in g) if ($(i)) $(i).onclick = g[i];
    profilRajz();
    if (mentettNyitva) lista();
    if (korNyitva) korRajz();
  }
  function torol() { if (kovet) kovetVege(); U = {...U, pontok: [], vonal: null, jelzok: null, e: null, nev: null, kulso: false, kesz: false}; korLista = null; regi = null; szamol(); rajzol(); panel(); }

  function profilRajz() {
    const v = $('tprof');
    if (!v || !U.e) return;
    const A = devicePixelRatio || 1, sz = v.clientWidth, ma = v.clientHeight, mi = U.e.minta, c = v.getContext('2d');
    v.width = sz * A; v.height = ma * A; c.scale(A, A);
    let also = Infinity, felso = -Infinity; for (const p of mi) { also = Math.min(also, p.m); felso = Math.max(felso, p.m); }
    const t = Math.max(60, felso - also), X = s => s / U.e.tav * sz, Y = m => ma - 16 - (m - also) / t * (ma - 30);
    const ut = () => { c.beginPath(); mi.forEach((p, i) => i ? c.lineTo(X(p.s), Y(p.m)) : c.moveTo(X(p.s), Y(p.m))); };
    ut(); c.lineTo(sz, ma - 14); c.lineTo(0, ma - 14); c.fillStyle = '#c9d8b4'; c.fill(); ut(); c.strokeStyle = '#24452f'; c.lineWidth = 2; c.stroke();
    if (kovTav != null) { c.fillStyle = '#1a73e8'; c.fillRect(X(kovTav) - 1, 8, 2, ma - 22); }
    c.fillStyle = '#5a5446'; c.font = '12px -apple-system,system-ui,sans-serif';
    c.fillText(Math.round(felso) + ' m', 4, 12); c.fillText(Math.round(also) + ' m', 4, ma - 18); c.textAlign = 'right'; c.fillText(km(U.e.tav), sz - 2, ma - 2); c.textAlign = 'left'; c.fillText('0', 0, ma - 2);
    const mutat = ev => {
      const s = Math.max(0, Math.min(1, (ev.clientX - v.getBoundingClientRect().left) / sz)) * (mi.length - 1), p = mi[Math.round(s)];
      if (!mutato) { const el = document.createElement('div'); el.className = 'tmut'; mutato = new Marker({element: el}).setLngLat(p.h).addTo(map); }
      mutato.setLngLat(p.h); allapot(`${km(p.s)} · ${Math.round(p.m)} m · ${ora(p.t / U.tempo)}`);
    };
    const vege = () => { mutato?.remove(); mutato = null; allapot(''); };
    v.onpointerdown = ev => { v.setPointerCapture(ev.pointerId); mutat(ev); };
    v.onpointermove = ev => { if (ev.buttons || ev.pointerType === 'mouse') mutat(ev); };
    v.onpointerup = v.onpointercancel = v.onpointerleave = vege;
  }

  // --- Mentés, GPX ---
  const alapNev = () => U.nev || `${U.profil === 'tura' ? 'Túra' : 'Bicaj'} ${new Date().toLocaleDateString('hu-HU')} (${km(U.e.tav)})`;
  async function mentes() {
    const nev = prompt('Az útvonal neve:', alapNev());
    if (!nev) return;
    U.nev = nev;
    const l = (await F.kvOlvas('utvonalak') || []).filter(x => x.nev !== nev);
    l.unshift({nev, pontok: U.pontok, profil: U.profil, tempo: U.tempo, kulso: U.kulso, kesz: U.kesz, vonal: U.vonal, jelzok: U.jelzok, tav: U.e.tav, ido: U.e.ido, fel: U.e.fel});
    await F.kvMent('utvonalak', l); ment();
    uzen('Elmentve, net nélkül is megnyitható.');
    if (mentettNyitva) lista();
  }
  async function lista() {
    const d = $('tmentett'); if (!d) return;
    if (!mentettNyitva) { d.innerHTML = ''; return; }
    const l = await F.kvOlvas('utvonalak') || [];
    d.innerHTML = l.length ? l.map((u, i) => `<div class="sor"><button class="nyit" data-i="${i}">${esc(u.nev)}<small>${PROFILOK[u.profil].nev} · ${km(u.tav)} · ${ora(u.ido / (u.tempo || 1))} · ↑ ${Math.round(u.fel)} m</small></button><button class="ki" data-t="${i}" aria-label="Törlés: ${esc(u.nev)}">×</button></div>`).join('') : '<p>Még nincs mentett útvonal.</p>';
    d.querySelectorAll('[data-i]').forEach(b => b.onclick = async () => {
      const {nev, pontok, profil, tempo, kulso, kesz, vonal, jelzok} = l[b.dataset.i];
      if (kovet) kovetVege();
      mentettNyitva = false; sorszam++; megszakit?.abort();
      U = {nev, pontok: pontok.map(p => [...p]), profil, tempo: tempo || 1, kulso, kesz: !!kesz, vonal, jelzok, e: null, indul: null, pih: U.pih}; H = null;
      const en = sorszam; U.e = await elemzes(vonal, jelzok, profil, magassag);
      if (en === sorszam) { rajzol(); panel(); keret(); ment(); }
    });
    d.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { if (confirm(`Törlöd: ${l[b.dataset.t].nev}?`)) { l.splice(b.dataset.t, 1); await F.kvMent('utvonalak', l); lista(); } });
  }
  async function gpxKuld() {
    const pontok = await Promise.all(U.vonal.map(async p => [...p, await magassag(p)]));
    const nev = alapNev(), f = new File([gpxKi(nev, {pontok})], nev.replace(/[^\p{L}\p{N} ._-]+/gu, '') + '.gpx', {type: 'application/gpx+xml'});
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [f]})) { try { return await navigator.share({files: [f]}); } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  $('gpxfajl').onchange = async ev => {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    try { const g = gpxBe(await f.text()); if (kovet) kovetVege(); U = {...U, pontok: [], vonal: g.vonal, jelzok: null, e: null, nev: g.nev, kulso: true, kesz: false}; await szamol(); keret(); }
    catch (e) { uzen(e.message, 6000); }
  };

  // --- Követés, letérésjelzés ---
  let kovet = false, kovTav = null, kint = 0, letert = false, nema = false, hangIdo = 0, hang = null, tavok = null;
  function csippan() {
    try { const t = hang.currentTime; [0, .22, .44].forEach((d, i) => { const o = hang.createOscillator(), g = hang.createGain(); o.frequency.value = i % 2 ? 660 : 990; g.gain.setValueAtTime(.001, t + d); g.gain.exponentialRampToValueAtTime(.6, t + d + .02); g.gain.exponentialRampToValueAtTime(.001, t + d + .2); o.connect(g).connect(hang.destination); o.start(t + d); o.stop(t + d + .22); }); } catch { /* nincs hang */ }
    navigator.vibrate?.([200, 100, 200]);
  }
  function kovetIndul() {
    try { hang ||= new (window.AudioContext || window.webkitAudioContext)(); hang.resume(); } catch { /* nincs hang */ }
    kovet = true; kovTav = null; kint = 0; letert = false; nema = false; tavok = null;
    nyitva = false; mentettNyitva = false; rajzol(); panel(); $('sav').classList.add('kovet'); $('kovadat').hidden = false; $('kovadat').textContent = 'GPS-jelre várok…';
    ebrenBe(); const itt = hely(true); if (itt) helyzet({longitude: itt[0], latitude: itt[1], accuracy: 20}); vonatSzolt = false; U.indul = null; H = null; idok();
    uzen('Követés indul. A letérésjelzéshez maradjon nyitva az app és bekapcsolva a kijelző.', 6000);
  }
  function kovetVege() { kovet = false; kovTav = null; letert = false; $('leteres').hidden = true; $('sav').classList.remove('kovet'); $('kovadat').hidden = true; panel(); }
  function helyzet(c) {
    if (!kovet || !U.e) return;
    if (!tavok) { tavok = [0]; for (let i = 1; i < U.vonal.length; i++) tavok.push(tavok[i - 1] + tavolsag(U.vonal[i - 1], U.vonal[i])); }
    const itt = [c.longitude, c.latitude], v = vetulet(U.vonal, tavok, itt, kovTav), hatar = Math.max(U.profil === 'tura' ? 40 : 50, Math.min(150, c.accuracy * 1.5));
    if (v.d > hatar) kint++; else { kint = 0; if (letert) { letert = false; nema = false; $('leteres').hidden = true; uzen('Újra az útvonalon vagy.'); } kovTav = v.s; }
    if (kint >= 3) {
      letert = true;
      const k = Math.cos(itt[1] * Math.PI / 180), sz = Math.atan2((v.hely[0] - itt[0]) * k, v.hely[1] - itt[1]) * 180 / Math.PI;
      $('leteres').hidden = false; $('letszov').textContent = `Letértél: ${km(v.d)}, az útvonal ${EGTAJ[Math.round((sz + 360) / 45) % 8]} felé van.`;
      if (!nema && Date.now() - hangIdo > 15000) { hangIdo = Date.now(); csippan(); }
    }
    const mi = U.e.minta, i = Math.min(mi.length - 1, Math.round((kovTav || 0) / U.e.tav * (mi.length - 1))), t = (U.e.ido - mi[i].t) / U.tempo, er = new Date(Date.now() + t * 36e5);
    const sz = s => s.replaceAll(' ', '\u00a0');
    $('kovadat').textContent = U.e.tav - (kovTav || 0) < 40 && kovTav ? 'Megérkeztél.' : `${sz('Még ' + km(U.e.tav - (kovTav || 0)))} · ${sz(ora(t))}${U.e.van ? ` · ${sz(`↑ ${Math.round(U.e.fel - mi[i].fel)} m`)}` : ''} · érkezés\u00a0${hm(er)}`;
    const ut = H?.utolsok?.[0];
    if (ut && !vonatSzolt && er > ut.t - ut.seta * 6e4) { vonatSzolt = true; uzen(`Ezzel a tempóval lekésed az utolsó járatot (${hm(ut.t)}, ${ut.nev}).`, 12000); csippan(); }
  }
  $('ujraterv').onclick = () => {
    const itt = hely(); if (!itt) return;
    // A még hátralévő közbenső pontokat megtartja
    const vege = U.kulso ? [U.vonal.at(-1)] : U.pontok.filter((p, i) => i && (i === U.pontok.length - 1 || !kovTav || vetulet(U.vonal, tavok, p).s > kovTav + 50));
    U = {...U, pontok: [itt, ...vege], kulso: false, kesz: false}; kint = 0; letert = false; nema = false; tavok = null; kovTav = null; $('leteres').hidden = true;
    uzen('Új útvonal innen…'); szamol();
  };
  $('nemit').onclick = () => { nema = true; $('leteres').hidden = true; };

  // --- Érkezés, napnyugta, időjárás, hazaút ---
  let H = null, vonatSzolt = false, idoSor = 0, hazaMind = false;
  // Ha nincs megadva: nappal a mostani idő, este a következő reggel 9 óra
  function indulas() {
    const m = new Date(), d = U.indul ? new Date(U.indul) : null;
    if (d && d > m - 6e5) return d;
    if (kovet || m.getHours() >= 5 && m.getHours() < 16) return m;
    return new Date(m.getFullYear(), m.getMonth(), m.getDate() + (m.getHours() >= 16 ? 1 : 0), 9);
  }
  const mikorNap = d => { const k = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(new Date().setHours(0, 0, 0, 0))) / 864e5); return k === 0 ? '' : k === 1 ? 'holnap ' : d.toLocaleDateString('hu-HU', {month: 'short', day: 'numeric'}) + ' '; };
  const jarat = (x, al) => `<div><time>${hm(x.t)}</time><b>${esc(x.v)}</b><span>${esc(x.cel)}<small>${al}</small></span></div>`;
  async function idok() {
    const e = U.e, en = ++idoSor; if (!e) return;
    const ind = indulas(), erk = new Date(+ind + (e.ido / U.tempo + U.pih) * 36e5), cel = U.vonal.at(-1), n = nap2(cel, erk), gy = PROFILOK[U.profil].gyalog;
    const ki = {erk: '', ido: '', haza: '<p><small>Hazaút keresése…</small></p>'};
    const rajz = () => { if (en === idoSor && $('tido')) { $('tido').innerHTML = ki.erk + ki.ido + ki.haza; if ($('hmind')) $('hmind').onclick = () => { hazaMind = !hazaMind; hazaHtml(); rajz(); }; } };
    const sot = (erk - n.nyug) / 36e5, korai = ind < nap2(U.vonal[0], ind).kel - 18e5;
    ki.erk = `<p>Érkezés: <b>${mikorNap(erk)}${hm(erk)}</b> · napnyugta ${hm(n.nyug)}</p>` +
      (sot > 0 || erk < n.kel ? `<p class="figy">Sötétben érnél a célba${sot > 0 ? `, ${ora(sot)} napnyugta után` : ''}. Indulj korábban, vagy vigyél fejlámpát.</p>` : sot > -1 ? '<p class="figy">Kevesebb mint egy órával sötétedés előtt érnél a célba.</p>' : korai ? '<p class="figy">Napkelte előtt indulnál.</p>' : '');
    const hazaHtml = () => {
      const h = H; if (!h) return;
      const k = h.kov[0], u = h.utolsok[0], megy = u && u.indulj > Date.now() - 6e4;
      ki.haza = '<h3>Hazaút</h3>' + (h.figy.length ? `<p class="figy">Nincs adat erre a napra: ${h.figy.map(esc).join(', ')}.</p>` : '') +
        (!h.van ? `<p>A cél ${gy ? '2,5' : '8'} km-es körzetében nincs ${gy ? 'megálló' : 'vasútállomás'}.</p>` :
          !k ? `<p class="figy">Az érkezésed után aznap már nem indul innen ${gy ? 'járat' : 'vonat vagy HÉV'}.</p>` :
          `<div class="mlista">${(hazaMind ? h.kov.slice(0, 12) : h.kov.slice(0, 2)).map(x => jarat(x, `${esc(x.nev)}, kb. ${x.seta} perc ${gy ? 'séta' : 'tekerés'}`)).join('')}</div>`) +
        (u ? `<p>Utolsó járat: <b>${hm(u.t)}</b> → ${esc(u.cel)}. ${megy ? `Legkésőbb <b>${mikorNap(u.indulj)}${hm(u.indulj)}</b>-kor indulj a túrára.` : 'Ezt már nem éred el.'}</p>` : '') +
        (hazaMind && h.utolsok.length > 1 ? `<h3>Utolsó járat célonként</h3><div class="mlista">${h.utolsok.slice(0, 10).map(x => jarat(x, `${esc(x.nev)} · legkésőbb ${mikorNap(x.indulj)}${hm(x.indulj)}-kor indulj`)).join('')}</div>` : '') +
        (h.kov.length > 2 || h.utolsok.length > 1 ? `<button id="hmind" class="mas">${hazaMind ? 'Kevesebb járat' : 'Több járat'}</button>` : '') + (gy ? '' : '<p><small>A kerékpárszállítás vonatonként eltér, indulás előtt ellenőrizd.</small></p>');
    };
    if (H) hazaHtml();
    rajz();
    idojaras(e.minta.reduce((a, b) => (b.m ?? 0) > (a.m ?? 0) ? b : a).h, e.van ? Math.max(...e.minta.map(p => p.m)) : null).then(w => {
      const k = koztes(w, ind, erk); if (!k) return;
      const rossz = k.kod >= 95 || k.szel >= 60 || k.eso >= 60 && k.mm >= 1;
      ki.ido = `<p${rossz ? ' class="figy"' : ''}>Túra közben a legmagasabb ponton: ${fok(k.min)}${Math.round(k.min) === Math.round(k.max) ? '' : '…' + fok(k.max)}, ${kod(k.kod).szoveg}, csapadék ${k.eso}%, széllökés ${Math.round(k.szel)} km/h <small>(Open-Meteo)</small></p>`; rajz();
    }).catch(() => {});
    try { const h = await hazaut(await mrNyit(), cel, ind, erk, !gy); if (en !== idoSor) return; H = h; hazaHtml(); }
    catch (x) { ki.haza = `<h3>Hazaút</h3><p>${esc(x.message)}</p>`; }
    rajz();
  }

  // --- Menekülőút: a leghamarabb elérhető megállók, ahonnan még indul valami ---
  let regi = null, menSor = 0;
  async function menekules() {
    const itt = hely(); if (!itt) return uzen('Még nincs GPS-jel.');
    const en = ++menSor, fej = '<h2>Menekülőút</h2>', baj = `<p><small>Vészhelyzetben hívd a 112-t. A helyzeted: <b>${itt[1].toFixed(5)}, ${itt[0].toFixed(5)}</b></small></p>`;
    lap(fej + '<p id="menall">A közeli megállókat keresem…</p>' + baj);
    try {
      const mr = await mrNyit(), h = await halozat(), most = new Date();
      let jo = [], kov = false;
      for (const k of [false, true]) {
        for (const r of [3000, 6000, 12000]) {
          jo = [];
          const cs = await csoportok(mr, itt, r, 'btmkhv', 40), ide = idetart(cs, 2000);
          for (const c of cs) { const i = (await indulasai(mr, c, most, k)).filter(x => !x.v.endsWith('*') && !ide(x)); if (i.length && (k || i.at(-1).t - most > c.tav / 110 * 6e4)) jo.push({...c, i}); if (jo.length >= 8) break; }
          if (jo.length >= 3) break;
        }
        kov = k; if (jo.length) break;
      }
      const ut = [];
      for (const c of jo) {
        if (en !== menSor) return;
        try {
          const s = await h.szakasz(itt, c.hely, 'tura'), e = await elemzes(s.vonal, s.jelzok, 'tura', magassag), t = new Date(Date.now() + e.ido / U.tempo * 36e5 + 3 * 6e4), x = c.i.filter(q => q.t >= t);
          if (x.length) ut.push({c, e, x});
        } catch { /* oda nem vezet út */ }
      }
      if (en !== menSor || !$('menall')) return;
      ut.sort((a, b) => a.e.ido - b.e.ido);
      // Ugyanannak a járatnak a távolabbi megállója nem külön lehetőség
      const ki = [], jart = new Set();
      for (const u of ut) { const l = new Set(u.x.slice(0, 4).map(x => x.v + '|' + x.cel)); if (ki.length < 4 && [...l].some(q => !jart.has(q))) ki.push(u); l.forEach(q => jart.add(q)); }
      const elso = ki.length > 1 && !kov ? ki.reduce((a, b) => b.x[0].t < a.x[0].t ? b : a) : null, figy = await hianyok(mr, jo, most);
      lap(fej + (!ki.length ? '<p>12 km-en belül nem találtam elérhető járatot.</p>' : (kov ? '<p class="hiba">Ma innen már nem indul semmi. A következő üzemnap első járatai:</p>' : '') +
        ki.map((u, i) => `<button class="ut" data-u="${i}"><b>${esc(u.c.nev)}</b>${u === elso ? ' · leghamarabb indul' : ''}<small>${km(u.e.tav)}, ${ora(u.e.ido / U.tempo)} gyalog${u.e.van ? `, ↑ ${Math.round(u.e.fel)} m ↓ ${Math.round(u.e.le)} m` : ''}</small>${u.x.slice(0, 2).map(x => `<div>${mikorNap(x.t)}${hm(x.t)} · ${esc(x.v)} → ${esc(x.cel)}</div>`).join('')}</button>`).join('')) +
        (figy.length ? `<p class="hiba">Nincs adat erre a napra: ${figy.map(esc).join(', ')}.</p>` : '') + baj + '<p><small>Tervezett menetrend, késés és változás nem látszik.</small></p>');
      document.querySelectorAll('[data-u]').forEach(b => b.onclick = async () => {
        const u = ki[b.dataset.u];
        if (U.vonal && U.nev !== 'Menekülőút') regi = {...U};
        lapZar(); if (kovet) kovetVege();
        U = {...U, nev: 'Menekülőút', pontok: [hely() || itt, u.c.hely], profil: 'tura', kulso: false, kesz: false, indul: null, pih: 0}; await szamol();
        if (U.e) { kovetIndul(); uzen(`Irány: ${u.c.nev}. Az eredeti tervet a tervezőben visszahozhatod.`, 7000); }
      });
    } catch (x) { if ($('menall')) $('menall').textContent = x.message; }
  }
  $('menek').onclick = menekules;

  // --- Körtúra ajánlása ---
  let korNyitva = false, korLista = null, korJel = null, korCel = {n: null, me: 'km'}, korValasztott = -1;
  const szam = s => Math.max(1, parseFloat(String(s).replace(',', '.')) || korCel.n);
  function korRajz() {
    const d = $('tkort'); if (!d) return;
    if ($('tkorut')) $('tkorut').textContent = korNyitva ? 'Körtúra bezárása' : 'Körtúra ajánlása';
    if (!korNyitva) { korJel?.abort(); d.innerHTML = ''; return; }
    const gy = PROFILOK[U.profil].gyalog; korCel.n ||= gy ? 12 : 40;
    d.innerHTML = `<div class="kform"><input id="kn" type="text" inputmode="decimal" autocomplete="off" value="${String(korCel.n).replace('.', ',')}" aria-label="Mekkora kör"><select id="kme" aria-label="Mértékegység"><option value="km">km</option><option value="ora"${korCel.me === 'ora' ? ' selected' : ''}>óra</option></select><button class="fo" id="kmehet">${korJel ? 'Megállítás' : 'Ajánlj kört'}</button></div><p id="kall"><small>${U.pontok.length || hely() ? 'A rajt: ' + (U.pontok.length ? 'az első pontod.' : 'ahol most vagy.') : 'Előbb koppints a térképen a rajtra.'}</small></p>` +
      (korLista ? korLista.length ? korLista.map((k, i) => `<button class="ut" data-k="${i}" aria-pressed="${i === korValasztott}"><b>${km(k.e.tav)} · ${ora(k.e.ido / U.tempo)}</b>${k.e.van ? ` · ↑ ${Math.round(k.e.fel)} m` : ''}<small>${gy ? `${Math.round(k.e.meg.jelzett / k.e.tav * 100)}% jelzett turistaúton` : `${Math.round(k.e.meg.bicajos / k.e.tav * 100)}% kerékpárúton vagy kijelölt útvonalon`}${k.atf.arany > .03 ? `, ${Math.round(k.atf.arany * 100)}% oda-vissza ugyanott` : ''}</small></button>`).join('') + '<p><small>Lezárásról és csak egy irányban járható szakaszról (pl. Rám-szakadék) az ajánló nem tud: indulás előtt nézz utána.</small></p>' : '<p>Innen ekkora kört nem találtam. Próbáld más hosszal vagy másik rajttal.</p>' : '');
    $('kn').onchange = e => { korCel.n = szam(e.target.value); }; $('kme').onchange = e => { korCel = {me: e.target.value, n: e.target.value === 'ora' ? (gy ? 4 : 3) : gy ? 12 : 40}; korRajz(); };
    $('kmehet').onclick = () => korJel ? korJel.abort() : korKeres();
    d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => korMutat(+b.dataset.k));
  }
  function korMutat(i) {
    const k = korLista[i]; korValasztott = i;
    // A fordulópontok jelölője a levágott zsákutcák helyett a vonalra kerül
    const ra = p => k.vonal.reduce((a, b) => tavolsag(b, p) < tavolsag(a, p) ? b : a);
    U = {...U, pontok: k.pontok.map((p, i, t) => i && i < t.length - 1 ? [...ra(p)] : [...p]), vonal: k.vonal, jelzok: k.jelzok, e: null, nev: null, kulso: false, kesz: true};
    szamol().then(keret);
  }
  async function korKeres() {
    const rajt = U.pontok[0] || hely(); if (!rajt) return uzen('Előbb koppints a térképen a rajtra.');
    korCel.n = szam($('kn').value);
    const gy = PROFILOK[U.profil].gyalog, max = korCel.me === 'ora' ? (gy ? 12 : 8) : gy ? 45 : 130;
    if (korCel.n > max) { korCel.n = max; uzen(`Legfeljebb ${max} ${korCel.me === 'ora' ? 'óra' : 'km'} lehet.`); }
    const jel = korJel = new AbortController(); korLista = null; korValasztott = -1; korRajz();
    try {
      const l = await korok(await halozat(), [...rajt], U.profil, korCel.me === 'ora' ? {ido: korCel.n} : {tav: korCel.n * 1000}, U.tempo, magassag, a => { if ($('kall')) $('kall').textContent = `Köröket próbálok… ${Math.round(a * 100)}%`; }, jel.signal);
      korJel = null; korLista = l;
      if (l.length) korMutat(0); else korRajz();
    } catch (e) { korJel = null; korRajz(); if (e.name !== 'AbortError') uzen(e.message, 6000); }
  }

  // --- Végigrepülés ---
  let rep = null;
  function repul() {
    if (!U.e) return;
    nyitva = false; panel(); lapZar(); haromd(true);
    const mi = U.e.minta, ido = Math.max(25, Math.min(150, U.e.tav / 160));
    const pont = s => { const f = Math.max(0, Math.min(1, s / U.e.tav)) * (mi.length - 1), i = Math.min(mi.length - 2, Math.floor(f)), t = f - i, a = mi[i].h, b = mi[i + 1].h; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; };
    // A kamera simított nyomvonalon megy, hogy ne rángasson a szerpentineken
    const sima = s => { let x = 0, y = 0; for (let k = -4; k <= 4; k++) { const p = pont(s + k * 70); x += p[0]; y += p[1]; } return [x / 9, y / 9]; };
    const irany = s => { const a = sima(s - 150), b = sima(s + 450), k = Math.cos(a[1] * Math.PI / 180); return Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180 / Math.PI; };
    const el = document.createElement('div'); el.className = 'tmut';
    rep = {s: 0, seb: 1, megy: true, b: irany(0), jel: new Marker({element: el}).setLngLat(pont(0)).addTo(map), elozo: 0};
    document.body.classList.add('repul'); $('repul').hidden = false; $('repallj').textContent = 'Szünet'; $('repseb').textContent = '1×';
    map.easeTo({center: sima(0), zoom: 14.2, pitch: 64, bearing: rep.b, duration: 1500});
    const lep = t => {
      if (!rep) return;
      const dt = Math.min(.1, (t - (rep.elozo || t)) / 1000); rep.elozo = t;
      if (rep.megy) {
        rep.s = Math.min(U.e.tav, rep.s + U.e.tav / ido * rep.seb * dt);
        const d = ((irany(rep.s) - rep.b + 540) % 360) - 180; rep.b += d * Math.min(1, dt * 1.2);
        map.jumpTo({center: sima(rep.s), bearing: rep.b, pitch: 64, zoom: 14.2});
        rep.jel.setLngLat(pont(rep.s));
        const p = mi[Math.round(rep.s / U.e.tav * (mi.length - 1))];
        $('repcsik').value = rep.s / U.e.tav; $('repadat').textContent = `${km(rep.s)}${p.m != null ? `, ${Math.round(p.m)} m magasan` : ''}`;
        if (rep.s >= U.e.tav) { rep.megy = false; $('repallj').textContent = 'Újra'; }
      }
      rep.keret = requestAnimationFrame(lep);
    };
    const r = rep; setTimeout(() => { if (rep === r) rep.keret = requestAnimationFrame(lep); }, 1600);
  }
  $('repallj').onclick = () => { if (!rep) return; if (rep.s >= U.e.tav) rep.s = 0; rep.megy = !rep.megy; $('repallj').textContent = rep.megy ? 'Szünet' : 'Tovább'; };
  $('repseb').onclick = () => { rep.seb = rep.seb === 1 ? 2 : rep.seb === 2 ? .5 : 1; $('repseb').textContent = String(rep.seb).replace('.', ',') + '×'; };
  $('repcsik').oninput = ev => { if (rep) { rep.s = ev.target.value * U.e.tav; if (!rep.megy) { rep.megy = true; $('repallj').textContent = 'Szünet'; } } };
  $('repvege').onclick = () => { cancelAnimationFrame(rep?.keret); rep?.jel.remove(); rep = null; $('repul').hidden = true; document.body.classList.remove('repul'); haromd(false); nyitva = true; panel(); keret(); };

  // --- Nyitás ---
  function nyit(be) {
    nyitva = be; mentettNyitva = false; lapZar();
    if (be && !U.pontok.length && !U.vonal) U.profil = mod() === 'bicaj' ? (U.profil && U.profil !== 'tura' ? U.profil : 'trekking') : 'tura';
    rajzol(); panel();
  }
  $('terv').onclick = () => nyit(!nyitva);
  $('tbezar').onclick = () => nyit(false);
  (async () => {
    const a = await F.kvOlvas('aktiv').catch(() => null);
    if (!a || U.pontok.length || U.vonal) return;
    U = {...U, ...a};
    if (U.pontok.length > 1 || U.kulso) map.isStyleLoaded() ? szamol() : map.once('load', szamol);
  })();
  return {
    helyzet, kovet: () => kovet,
    kattint(e) { if (rep) return true; if (!nyitva) return false; if (U.kulso) { uzen('Ez betöltött GPX. Új tervhez előbb töröld.'); return true; } U.pontok.push([e.lngLat.lng, e.lngLat.lat]); U.kesz = false; szamol(); return true; },
    vanPont: () => nyitva && !U.kulso && U.pontok.length > 0,
    ide(p) { const volt = nyitva && !U.kulso && U.pontok.length, itt = hely(); if (kovet) kovetVege(); U = {...U, kulso: false, kesz: false, nev: null, vonal: volt ? U.vonal : null, pontok: volt ? [...U.pontok, p] : itt ? [itt, p] : [p]}; U.profil ||= mod() === 'bicaj' ? 'trekking' : 'tura'; nyitva = true; lapZar(); szamol().then(keret); }
  };
}
