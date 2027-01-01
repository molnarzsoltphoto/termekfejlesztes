#!/usr/bin/env python3
"""Túra- és bicajréteg + pontok kinyerése OSM-kivonatból, soronkénti GeoJSON-ba.

Használat: reteg.py hungary.osm.pbf kimeneti_mappa
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

import osmium

SZIN = {"k": "kek", "p": "piros", "s": "sarga", "z": "zold", "l": "lila", "f": "fekete"}
OSMC_SZIN = {"blue": "kek", "red": "piros", "yellow": "sarga", "green": "zold",
             "purple": "lila", "black": "fekete", "orange": "narancs", "brown": "barna", "white": "feher"}
# A magyar `jel` címke alakkódja a szín betűje után
ALAK = {"": "sav", "-": "sav", "+": "kereszt", "3": "haromszog", "4": "negyzet", "q": "kor",
        "b": "omega", "l": "rom", "t": "tanosveny", "m": "emlek", "f": "forras", "c": "kor"}
OSMC_ALAK = [("bar", "sav"), ("stripe", "sav"), ("cross", "kereszt"), ("triangle", "haromszog"),
             ("rectangle", "negyzet"), ("square", "negyzet"), ("circle", "kor"), ("dot", "kor"),
             ("arch", "omega"), ("L", "rom"), ("backslash", "tanosveny"), ("slash", "tanosveny")]
SZILARD = {"asphalt", "paved", "concrete", "concrete:plates", "concrete:lanes", "paving_stones", "chipseal"}
MURVA = {"gravel", "fine_gravel", "compacted", "pebblestone", "sett", "cobblestone", "unhewn_cobblestone", "crushed_limestone"}
FOLD = {"ground", "dirt", "earth", "grass", "sand", "mud", "unpaved", "grass_paver", "woodchips", "rock"}


def jelzes(tags):
    """(szín, alak) a `jel`, majd az `osmc:symbol` címkéből; None, ha nincs értelmezhető."""
    jel = (tags.get("jel") or "").strip().lower()
    if jel:
        m = re.match(r"^([kpszlf])(.?)", jel)
        if m:
            return SZIN[m[1]], ALAK.get(m[2], "sav")
    osmc = tags.get("osmc:symbol")
    if osmc:
        reszek = osmc.split(":")
        alak, szin = "sav", OSMC_SZIN.get(reszek[0])
        for r in reszek[2:]:
            elso = r.split("_")[0]
            if "_" in r and elso in OSMC_SZIN:
                szin = OSMC_SZIN[elso]
                veg = r[len(elso) + 1:]
                alak = next((a for k, a in OSMC_ALAK if k in veg), "sav")
                break
        if szin:
            return szin, alak
    return None


def burkolat(t):
    s = t.get("surface")
    if s in SZILARD:
        return "szilard"
    if s in MURVA:
        return "murva"
    if s in FOLD:
        return "fold"
    tt = t.get("tracktype")
    if tt == "grade1":
        return "szilard"
    if tt in ("grade2", "grade3"):
        return "murva"
    if tt in ("grade4", "grade5"):
        return "fold"
    return ""


class Relaciok(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.tura = defaultdict(list)
        self.bicaj = defaultdict(list)

    def relation(self, r):
        t = r.tags
        if t.get("type") != "route" or t.get("state") == "proposed":
            return
        fajta = (t.get("route") or "").split(";")
        utak = [m.ref for m in r.members if m.type == "w"]
        if not utak:
            return
        if {"hiking", "foot"} & set(fajta):
            j = jelzes(t)
            if j:
                nev = t.get("name") or ""
                alak = "zarandok" if j[1] == "emlek" and re.search(r"Mária-út|[Zz]arándok", nev) else j[1]
                adat = (j[0], alak, nev, t.get("network") or "")
                for w in utak:
                    self.tura[w].append(adat)
        if {"bicycle", "mtb"} & set(fajta):
            adat = ("" if "mtb" in fajta else t.get("ref") or "", t.get("name") or "", t.get("network") or "", "mtb" if "mtb" in fajta else "ut")
            for w in utak:
                self.bicaj[w].append(adat)


class Kiiro(osmium.SimpleHandler):
    def __init__(self, rel, mappa):
        super().__init__()
        self.rel = rel
        self.f = {n: open(mappa / f"{n}.geojsonl", "w", encoding="utf-8") for n in ("tura", "bicaj", "pont")}
        self.db = defaultdict(int)

    def ir(self, reteg, geom, prop, minz):
        prop = {k: v for k, v in prop.items() if v not in ("", None)}
        prop["m"] = minz  # legkisebb nagyítás; a csempézéskor a csempez.sh szűrője használja
        self.f[reteg].write(json.dumps({"type": "Feature", "properties": prop,
                                        "geometry": geom}, ensure_ascii=False, separators=(",", ":")) + "\n")
        self.db[reteg] += 1

    def way(self, w):
        t = w.tags
        tura = self.rel.tura.get(w.id)
        brel = self.rel.bicaj.get(w.id)
        hw = t.get("highway")
        vonal = None
        if tura or brel or hw:
            vonal = [[round(n.lon, 6), round(n.lat, 6)] for n in w.nodes if n.location.valid()]
            if len(vonal) < 2:
                vonal = None
        if vonal:
            # Egységes irány, hogy a párhuzamos jelzések oldala ne ugráljon szakaszonként
            if vonal[0] > vonal[-1]:
                vonal = vonal[::-1]
            geom = {"type": "LineString", "coordinates": vonal}
            if tura:
                egyedi = {}
                for szin, alak, nev, halo in tura:
                    e = egyedi.setdefault((szin, alak), {"nev": [], "halo": halo})
                    if nev and nev not in e["nev"]:
                        e["nev"].append(nev)
                    if halo in ("iwn", "nwn"):
                        e["halo"] = halo
                lista = sorted(egyedi.items())[:5]
                for i, ((szin, alak), e) in enumerate(lista):
                    self.ir("tura", geom, {"szin": szin, "alak": alak, "i": i, "n": len(lista),
                                           "nev": " · ".join(e["nev"][:3]), "halo": e["halo"]},
                            7 if e["halo"] in ("iwn", "nwn") else 9)
            self.bicaj(t, hw, brel, geom)
        self.pont_ut(w)

    def bicaj(self, t, hw, brel, geom):
        tilos = t.get("bicycle") in ("no", "private", "dismount") or (
            t.get("access") in ("no", "private") and t.get("bicycle") not in ("yes", "designated", "permissive"))
        alap = {"burk": burkolat(t), "mtb": t.get("mtb:scale"), "fel": t.get("surface")}
        if brel:
            orsz = any(h in ("icn", "ncn") for _, _, h, _ in brel)
            self.ir("bicaj", geom, {**alap, "faj": "utvonal",
                                    "ref": " · ".join(dict.fromkeys(r for r, *_ in brel if r)),
                                    "nev": " · ".join(list(dict.fromkeys(n for _, n, *_ in brel if n))[:3]),
                                    "mtbut": 1 if all(f == "mtb" for *_, f in brel) else ""},
                    6 if orsz else 8)
        if tilos or not hw:
            return
        if hw == "cycleway" or (hw in ("path", "footway", "pedestrian", "track", "service") and t.get("bicycle") == "designated"):
            self.ir("bicaj", geom, {**alap, "faj": "kerekparut", "nev": t.get("name")}, 9)
        elif any((t.get(k) or "").startswith(("lane", "track", "opposite_lane", "shared_lane"))
                 for k in ("cycleway", "cycleway:left", "cycleway:right", "cycleway:both")):
            self.ir("bicaj", geom, {**alap, "faj": "sav"}, 12)
        elif hw == "track" or (hw == "path" and (t.get("bicycle") in ("yes", "permissive") or t.get("mtb:scale"))):
            self.ir("bicaj", geom, {**alap, "faj": "foldut"}, 12)

    @staticmethod
    def pont_tipus(t):
        if t.get("natural") == "spring":
            return "forras", 12
        if t.get("amenity") == "drinking_water":
            return "ivoviz", 13
        if t.get("man_made") == "tower" and t.get("tower:type") == "observation":
            return "kilato", 10
        if t.get("tourism") == "viewpoint":
            return "kilatopont", 12
        if t.get("tourism") in ("alpine_hut", "wilderness_hut"):
            return "haz", 10
        if t.get("amenity") == "shelter" and t.get("shelter_type") != "public_transport":
            return "esohaz", 13
        if t.get("tourism") == "camp_site":
            return "kemping", 12
        if t.get("natural") == "cave_entrance":
            return "barlang", 12
        if t.get("historic") == "castle" or (t.get("historic") == "ruins" and t.get("name")):
            return "var", 11
        if t.get("railway") in ("station", "halt") and t.get("station") not in ("subway", "miniature") and not t.get("subway"):
            return "vasut", 9
        if t.get("highway") == "bus_stop":
            return "busz", 14
        if t.get("amenity") == "bicycle_repair_station" or t.get("shop") == "bicycle":
            return "szerviz", 13
        return None

    def pont(self, t, lon, lat):
        p = self.pont_tipus(t)
        if p:
            self.ir("pont", {"type": "Point", "coordinates": [round(lon, 6), round(lat, 6)]},
                    {"faj": p[0], "nev": t.get("name"), "ele": t.get("ele"),
                     "viz": "nem" if t.get("drinking_water") == "no" else ("igen" if t.get("drinking_water") == "yes" else ""),
                     "nyitva": t.get("opening_hours")}, p[1])

    def node(self, n):
        if n.tags:
            self.pont(n.tags, n.location.lon, n.location.lat)

    def pont_ut(self, w):
        if self.pont_tipus(w.tags):
            c = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
            if c:
                xs, ys = [x for x, _ in c], [y for _, y in c]
                self.pont(w.tags, (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)


if __name__ == "__main__":
    pbf, mappa = sys.argv[1], Path(sys.argv[2])
    mappa.mkdir(parents=True, exist_ok=True)
    rel = Relaciok()
    rel.apply_file(pbf)
    ki = Kiiro(rel, mappa)
    ki.apply_file(pbf, locations=True, idx="flex_mem")
    for f in ki.f.values():
        f.close()
    print(json.dumps(dict(ki.db)))
