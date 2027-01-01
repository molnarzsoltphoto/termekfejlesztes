#!/usr/bin/env python3
"""Látnivalók leírása: OSM-elemek Wikipédia-hivatkozással + a magyar szócikkek bevezetője.

Használat: leiras.py hungary.osm.pbf leiras.json
Kimenet: {"elemek": [[lon, lat, fajta, név, szócikkcím, szöveg], ...]}  (szöveg: CC BY-SA 4.0)
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request

UA = "Turaterkep/1.0 (https://github.com/molnarzsoltphoto/termekfejlesztes; offline turistaterkep)"
HOSSZ = 800


def fajta(t):
    nat, his, tur = t.get("natural"), t.get("historic"), t.get("tourism")
    if nat in ("peak", "volcano", "hill"):
        return "csucs"
    if nat == "cave_entrance":
        return "barlang"
    if nat == "spring":
        return "forras"
    if t.get("waterway") == "waterfall":
        return "vizeses"
    if nat in ("rock", "stone", "cliff", "gorge", "valley", "arch", "sinkhole", "bare_rock", "scree") or t.get("geological"):
        return "termeszet"
    if t.get("man_made") == "tower" and t.get("tower:type") == "observation" or tur == "viewpoint":
        return "kilato"
    if his in ("castle", "ruins", "fort", "city_gate", "citywalls", "archaeological_site", "monastery"):
        return "var"
    if his in ("manor", "palace") or t.get("castle_type"):
        return "kastely"
    if t.get("amenity") == "place_of_worship" or t.get("building") in ("church", "chapel", "cathedral", "synagogue") or his in ("church", "chapel"):
        return "templom"
    if tur in ("museum", "gallery"):
        return "muzeum"
    if t.get("leisure") == "nature_reserve" or t.get("boundary") in ("protected_area", "national_park"):
        return "termeszet"
    if nat == "water" or t.get("water") in ("lake", "reservoir"):
        return "to"
    if tur in ("attraction", "zoo", "theme_park") or his or t.get("leisure") == "garden":
        return "emlek"
    return None


def hely(f):
    """Szócikkcím és Wikidata-azonosító a címkékből."""
    w = f.get("wikipedia:hu") or f.get("wikipedia") or ""
    if ":" in w and "wikipedia:hu" not in f:
        nyelv, w = w.split(":", 1)
        if nyelv != "hu":
            w = ""
    q = f.get("wikidata") or ""
    return w.split("#")[0].replace("_", " ").strip(), q if re.fullmatch(r"Q\d+", q) else ""


def lekerdez(api, **par):
    par.update(format="json", formatversion="2", maxlag="5")
    keres = urllib.request.Request(api, urllib.parse.urlencode(par).encode(), {"User-Agent": UA})
    for proba in range(8):
        try:
            with urllib.request.urlopen(keres, timeout=60) as v:
                j = json.load(v)
            if "error" not in j:
                return j
            hiba = j["error"].get("code")
        except OSError as e:
            hiba = e
        print("újrapróbálás:", hiba, file=sys.stderr)
        time.sleep(min(60, 5 * 2 ** proba))
    sys.exit(f"HIBA: {api} nem válaszol")


def adagok(x, n):
    x = list(x)
    return (x[i:i + n] for i in range(0, len(x), n))


def rovidit(s):
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"\(\s*[,;]?\s*\)", "", s).replace(" ,", ",").replace(" .", ".")
    if len(s) <= HOSSZ:
        return s
    v = s[:HOSSZ]
    i = max(v.rfind(". "), v.rfind("! "))
    return v[:i + 1] if i > 200 else v.rsplit(" ", 1)[0] + "…"


def gyujt(pbf):
    import osmium

    class Gyujto(osmium.SimpleHandler):
        def __init__(self):
            super().__init__()
            self.e = []

        def add(self, t, lon, lat):
            if "wikidata" not in t and "wikipedia" not in t and "wikipedia:hu" not in t:
                return
            f = fajta(t)
            if f:
                cim, q = hely(t)
                if cim or q:
                    self.e.append([round(lon, 5), round(lat, 5), f, t.get("name:hu") or t.get("name") or "", cim, q])

        def node(self, n):
            if n.tags:
                self.add(n.tags, n.location.lon, n.location.lat)

        def area(self, a):
            p = [(n.lon, n.lat) for gy in a.outer_rings() for n in gy if n.location.valid()]
            if p:
                xs, ys = zip(*p)
                self.add(a.tags, (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)

    g = Gyujto()
    g.apply_file(pbf, locations=True, idx="flex_mem")
    return g.e


def main(pbf, ki):
    elemek = gyujt(pbf)
    print("hivatkozott elem:", len(elemek))
    kell = {e[5] for e in elemek if not e[4]}
    cimek = {}
    for a in adagok(sorted(kell), 50):
        j = lekerdez("https://www.wikidata.org/w/api.php", action="wbgetentities", ids="|".join(a), props="sitelinks", sitefilter="huwiki")
        ent = j["entities"]
        for e in ent.values() if isinstance(ent, dict) else ent:
            s = (e.get("sitelinks") or {}).get("huwiki")
            if s:
                cimek[e["id"]] = s["title"]
    for e in elemek:
        e[4] = e[4] or cimek.get(e[5], "")
    szoveg = {}
    for a in adagok(sorted({e[4] for e in elemek if e[4]}), 20):
        j = lekerdez("https://hu.wikipedia.org/w/api.php", action="query", prop="extracts|pageprops", ppprop="disambiguation", exintro="1",
                     explaintext="1", exlimit="20", redirects="1", titles="|".join(a))["query"]
        lap = {p["title"]: p for p in j.get("pages", [])}
        at = {x["from"]: x["to"] for k in ("normalized", "redirects") for x in j.get(k, [])}
        for c in a:
            v = at.get(c, c)
            p = lap.get(at.get(v, v), {})
            s = rovidit(p.get("extract") or "")
            if len(s) >= 50 and "pageprops" not in p:
                szoveg[c] = (p["title"], s)
    ossz, latott = [], set()
    for lon, lat, f, nev, cim, _ in elemek:
        if cim not in szoveg:
            continue
        cim, s = szoveg[cim]
        kulcs = (cim, round(lon, 2), round(lat, 2))
        if kulcs in latott:
            continue
        latott.add(kulcs)
        ossz.append([lon, lat, f, nev or cim, cim, s])
    ossz.sort(key=lambda e: (-len(e[5]), e[4], e[0]))
    with open(ki, "w", encoding="utf-8") as h:
        json.dump({"elemek": ossz}, h, ensure_ascii=False, separators=(",", ":"))
    from collections import Counter
    print("leírással:", len(ossz), dict(Counter(e[2] for e in ossz)))


if __name__ == "__main__":
    main(*sys.argv[1:3])
