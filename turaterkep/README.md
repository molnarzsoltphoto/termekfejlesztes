# Túratérkép

3D-s túra- és kerékpáros térkép, telefonra, az egész országra offline. Cím: `/termekfejlesztes/turaterkep/`

- **Cél:** túrán, net nélkül is látni a jelzéseket, a saját pozíciót és a bicajos lehetőségeket. Nyomvonalrögzítés nincs (arra Strava).
- **App:** `index.html`, `app.js`, `stilus.js` (térképrajz), `hegyek.js` (hegységek földtana), `forras.js` (csomag, letöltés), `sw.js`. Módosításkor a `sw.js` `VERZIO`-ját növelni kell, különben a telefonok a régit mutatják.
- **Adat:** a `turaterkep-adat` ágon, 16 MB-os darabokban. A `Túratérkép adatcsomag` Action építi: hétfőnként a túraréteget, kézi indítással (`alap` / `minden`) a többit. A `main` ágra adat nem kerül.
- **Menetrend:** `menetrend.js`, `epites/menetrend.py` (GTFS: MÁV-csoport busz, BKK; hetente, 90 napra). Vonat: a MÁV menetrendkönyv PDF-jéből (`epites/vonat.json`, 2027. 01. 01. – 12. 11.; a 150-es vonal csak 01. 09. – 02. 19.); új könyvhöz `epites/vonat/` (`olvas.py` → `kiertekel.py` → `osszeallit.py`), a naptárt és a jeleket az új útmutató szerint át kell nézni.
- **Tervezés kiegészítői:** `haza.js` (hazaút, menekülőút megállói), `kor.js` (körtúra-ajánló), `kereso.js` + `epites/kereses.py` (offline keresés), `ido.js` (napnyugta offline; időjárás: Open-Meteo, kulcs nélkül, nem kereskedelmi célra ingyenes).
- **Források:** OpenStreetMap (ODbL), OpenMapTiles, Mapterhorn/Copernicus 30 m-es domborzat, a leírások a magyar Wikipédia bevezetői (CC BY-SA 4.0, `epites/leiras.py`). Letöltés előtt az alaptérkép az OpenFreeMapről jön.
- **Útvonaltervező:** `utvonal.js` (A*-motor, táv/szint/idő, GPX), `terv.js` (felület, követés, letérésjelzés, végigrepülés). Kulcs és net nélkül, a csomag `graf` részéből dolgozik (`epites/graf.py`, havonta frissül). Gyalogos menetidő: DIN 33466, pihenő nélkül.
