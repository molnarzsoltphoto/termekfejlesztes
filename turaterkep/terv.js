// Útvonaltervező felület, követés letérésjelzéssel, végigrepülés
import {Marker} from './lib/maplibre-gl.mjs';
import * as F from './forras.js';
import {Halozat, PROFILOK, elemzes, vetulet, tavolsag, gpxKi, gpxBe} from './utvonal.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 1e5 ? 1 : 0).replace('.', ',') + ' km';
const ora = h => { const p = Math.round(h * 60); return p < 60 ? p + ' perc' : Math.floor(p / 60) + ' ó ' + String(p % 60).padStart(2, '0') + ' p'; };
const EGTAJ = ['észak', 'északkelet', 'kelet', 'délkelet', 'dél', 'délnyugat', 'nyugat', 'északnyugat'];

export function tervezo({map, demCsempe, uzen, hely, mod, haromd, lapZar, ebrenBe}) {
  let U = {pontok: [], profil: null, vonal: null, jelzok: null, e: null, nev: null, tempo: 1, kulso: false};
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
    if (!U.kulso) {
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
    U.e = e; kovTav = null;
    rajzol(); panel(); ment();
  }
  const ment = () => F.kvMent('aktiv', U.pontok.length || U.vonal ? {pontok: U.pontok, profil: U.profil, nev: U.nev, tempo: U.tempo, kulso: U.kulso, vonal: U.kulso ? U.vonal : null} : null).catch(() => {});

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
      m.on('dragend', () => { const q = m.getLngLat(); U.pontok[i] = [q.lng, q.lat]; szamol(); });
      el.addEventListener('click', ev => {
        ev.stopPropagation();
        if (nyitva && !U.kulso && n > 2 && i > 0 && i < n - 1 && confirm('Törlöd ezt a közbenső pontot?')) { U.pontok.splice(i, 1); szamol(); }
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
      <select id="ttempo" aria-label="Tempó">${[[.8, 'Lassú'], [1, 'Átlagos'], [1.25, 'Gyors']].map(([v, n]) => `<option value="${v}"${v === U.tempo ? ' selected' : ''}>${n} tempó</option>`).join('')}</select></div>
      <p id="tallapot"${e ? ' hidden' : ''}>${U.pontok.length ? 'Most koppints a célra. Több pontot is letehetsz.' : 'Koppints a térképre: az első pont a rajt.'}</p>` +
      (e ? `<div class="tszam"><div><b>${km(e.tav)}</b>táv</div><div><b>${ora(e.ido / U.tempo)}</b>menetidő</div><div><b>${e.van ? '↑ ' + Math.round(e.fel) + ' m' : '–'}</b>emelkedő</div><div><b>${e.van ? '↓ ' + Math.round(e.le) + ' m' : '–'}</b>lejtő</div></div>
      <div class="tsor"><button id="tkovet" class="fo">${kovet ? 'Követés vége' : 'Indulás'}</button><button id="trepul" class="fo vil">Végigrepülés</button></div>
      ${e.van ? '<canvas id="tprof" aria-label="Magassági profil"></canvas>' : '<p><small>Itt most nincs magassági adat, ezért a menetidő sík terepre szól.</small></p>'}
      ${reszlet && U.jelzok ? `<p class="tmeg">${[gy ? `${sz(m.jelzett)}% jelzett turistaúton` : `${sz(m.bicajos)}% kerékpárúton vagy kijelölt útvonalon`, `szilárd ${sz(m.szilard)}%`, `murva ${sz(m.murva)}%`, `föld ${sz(m.fold)}%`, m.ismeretlen / e.tav > .02 && `ismeretlen ${sz(m.ismeretlen)}%`, m.komp && 'komppal', m.fout > 200 && `<b>főúton ${km(m.fout)}</b>`].filter(Boolean).join(' · ')}</p>` : ''}` : '') +
      `<div class="tsor tkis">${[!U.kulso && U.pontok.length && ['tvissza', 'Visszavonás'], !U.kulso && U.pontok.length > 1 && tavolsag(U.pontok[0], U.pontok.at(-1)) > 30 && ['tkor', 'Vissza a rajthoz'], !U.kulso && !U.pontok.length && hely() && ['tinnen', 'Rajt: itt vagyok'], e && ['tresz', reszlet ? 'Kevesebb' : 'Több…'], ...(e && !reszlet ? [] : [(U.pontok.length || U.vonal) && ['tfordit', 'Fordítva'], e && ['tment', 'Mentés'], e && ['tgpx', 'GPX küldése'], ['tbe', 'GPX megnyitása'], ['tlista', 'Mentett útvonalak'], (U.pontok.length || U.vonal) && ['ttorol', 'Törlés']])].filter(Boolean).map(([i, n]) => `<button id="${i}">${n}</button>`).join('')}</div><div id="tmentett"></div>`;
    $('tprofil').onchange = v => { U.profil = v.target.value; szamol(); };
    $('ttempo').onchange = v => { U.tempo = +v.target.value; panel(); ment(); };
    const g = {
      tresz: () => { reszlet = !reszlet; mentettNyitva = false; panel(); },
      tkovet: () => kovet ? kovetVege() : kovetIndul(), trepul: repul,
      tvissza: () => { U.pontok.pop(); szamol(); }, tkor: () => { U.pontok.push([...U.pontok[0]]); szamol(); },
      tinnen: () => { U.pontok = [hely()]; szamol(); },
      tfordit: () => { U.pontok.reverse(); if (U.kulso) U.vonal = [...U.vonal].reverse(); szamol(); },
      tment: mentes, tgpx: gpxKuld, tbe: () => $('gpxfajl').click(), tlista: () => { mentettNyitva = !mentettNyitva; lista(); },
      ttorol: torol
    };
    for (const i in g) if ($(i)) $(i).onclick = g[i];
    profilRajz();
    if (mentettNyitva) lista();
  }
  function torol() { if (kovet) kovetVege(); U = {...U, pontok: [], vonal: null, jelzok: null, e: null, nev: null, kulso: false}; szamol(); rajzol(); panel(); }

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
    l.unshift({nev, pontok: U.pontok, profil: U.profil, tempo: U.tempo, kulso: U.kulso, vonal: U.vonal, jelzok: U.jelzok, tav: U.e.tav, ido: U.e.ido, fel: U.e.fel});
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
      const {nev, pontok, profil, tempo, kulso, vonal, jelzok} = l[b.dataset.i];
      if (kovet) kovetVege();
      mentettNyitva = false; sorszam++; megszakit?.abort();
      U = {nev, pontok: pontok.map(p => [...p]), profil, tempo: tempo || 1, kulso, vonal, jelzok, e: null};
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
    try { const g = gpxBe(await f.text()); if (kovet) kovetVege(); U = {...U, pontok: [], vonal: g.vonal, jelzok: null, e: null, nev: g.nev, kulso: true}; await szamol(); keret(); }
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
    ebrenBe(); hely(true);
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
    $('kovadat').textContent = U.e.tav - (kovTav || 0) < 40 && kovTav ? 'Megérkeztél.' : `${sz('Még ' + km(U.e.tav - (kovTav || 0)))} · ${sz(ora(t))}${U.e.van ? ` · ${sz(`↑ ${Math.round(U.e.fel - mi[i].fel)} m`)}` : ''} · érkezés\u00a0${er.getHours()}:${String(er.getMinutes()).padStart(2, '0')}`;
  }
  $('ujraterv').onclick = () => {
    const itt = hely(); if (!itt) return;
    // A még hátralévő közbenső pontokat megtartja
    const vege = U.kulso ? [U.vonal.at(-1)] : U.pontok.filter((p, i) => i && (i === U.pontok.length - 1 || !kovTav || vetulet(U.vonal, tavok, p).s > kovTav + 50));
    U = {...U, pontok: [itt, ...vege], kulso: false}; kint = 0; letert = false; nema = false; tavok = null; kovTav = null; $('leteres').hidden = true;
    uzen('Új útvonal innen…'); szamol();
  };
  $('nemit').onclick = () => { nema = true; $('leteres').hidden = true; };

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
    kattint(e) { if (rep) return true; if (!nyitva) return false; if (U.kulso) { uzen('Ez betöltött GPX. Új tervhez előbb töröld.'); return true; } U.pontok.push([e.lngLat.lng, e.lngLat.lat]); szamol(); return true; }
  };
}
