# Túratérkép

3D-s túra- és kerékpáros térkép, telefonra, az egész országra offline. Cím: `/termekfejlesztes/turaterkep/`

- **Cél:** túrán, net nélkül is látni a jelzéseket, a saját pozíciót és a bicajos lehetőségeket. Nyomvonalrögzítés nincs (arra Strava).
- **App:** `index.html`, `app.js`, `stilus.js` (térképrajz), `hegyek.js` (hegységek földtana), `forras.js` (csomag, letöltés), `sw.js`. Módosításkor a `sw.js` `VERZIO`-ját növelni kell, különben a telefonok a régit mutatják.
- **Adat:** a `turaterkep-adat` ágon, 16 MB-os darabokban. A `Túratérkép adatcsomag` Action építi: hétfőnként a túraréteget, kézi indítással (`alap` / `minden`) a többit. A `main` ágra adat nem kerül.
- **Források:** OpenStreetMap (ODbL), OpenMapTiles, Mapterhorn/Copernicus 30 m-es domborzat, a leírások a magyar Wikipédia bevezetői (CC BY-SA 4.0, `epites/leiras.py`). Letöltés előtt az alaptérkép az OpenFreeMapről jön.
- **Következő lépés:** útvonaltervezés (openrouteservice), GPX, letérésjelzés, végigrepülés.
