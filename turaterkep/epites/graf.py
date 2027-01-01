#!/usr/bin/env python3
"""Gyalogos és kerékpáros úthálózat az offline útvonaltervezőhöz.

Használat: graf.py hungary.osm.pbf graf.bin
Formátum: u32 indexhossz, JSON-index {"cx_cy": [eltolás, hossz]}, majd cellánként gzip.
Cella (0,1 fok): élek egymás után; él = u16 jelző, varint pontszám, első pont (zigzag-delta az előző él
első pontjához), majd pontonként zigzag-delta. Egység: 1e-5 fok. Az él mindkét végpontjának cellájában szerepel.
Jelző: 0-3 osztály, 4-5 burkolat, 6 turistajelzés, 7 kerékpáros útvonal, 8 gyalog tilos, 9 kerékpárral tilos,
10-11 egyirányú kerékpárral (1 előre, 2 vissza), 12-13 nehézség.
"""
import gzip
import json
import math
import struct
import sys
from array import array
from collections import defaultdict

import numpy as np
import osmium

from reteg import Relaciok, burkolat

OSZTALY = {"trunk": 0, "trunk_link": 0, "primary": 0, "primary_link": 0, "secondary": 1, "secondary_link": 1,
           "tertiary": 2, "tertiary_link": 2, "unclassified": 3, "residential": 3, "living_street": 3, "service": 3, "road": 3,
           "pedestrian": 4, "footway": 4, "path": 5, "track": 6, "cycleway": 7, "steps": 8, "bridleway": 10}
KOMP = 9
TILOS = ("no", "private", "military")
SZABAD = ("yes", "designated", "permissive", "official")
BURK = {"": 0, "szilard": 1, "murva": 2, "fold": 3}


def jelzo(t, tura, bicaj):
    """Az út jelzője, vagy None, ha se gyalog, se kerékpárral nem járható."""
    hw = t.get("highway")
    if t.get("route") == "ferry":
        o = KOMP
    elif hw in OSZTALY:
        o = OSZTALY[hw]
    else:
        return None
    if t.get("area") == "yes" or t.get("motorroad") == "yes" or t.get("footway") == "sidewalk" and not tura:
        return None
    koz, gy, k = t.get("access"), t.get("foot"), t.get("bicycle")
    gyalog = gy in SZABAD or not (gy in TILOS or koz in TILOS)
    kerek = k in SZABAD or not (k in TILOS or koz in TILOS)
    if hw in ("trunk", "trunk_link"):
        gyalog, kerek = gy in SZABAD, k in SZABAD
    if tura:          # jelzett úton a hiányos hozzáférés-címke ne zárja ki a túrázót
        gyalog = gyalog or gy not in TILOS
    if not gyalog and not kerek:
        return None
    if k == "designated" and o in (4, 5):
        o = 7
    b = BURK[burkolat(t)]
    if not b and o <= 3 and hw not in ("service", "road", "unclassified"):
        b = 1
    egy = 0
    if t.get("oneway") in ("yes", "1", "-1") or t.get("junction") == "roundabout":
        if t.get("oneway:bicycle") != "no" and not (t.get("cycleway") or "").startswith("opposite") and t.get("cycleway:left:oneway") != "-1":
            egy = 2 if t.get("oneway") == "-1" else 1
    mtb = (t.get("mtb:scale") or "0")[:1]
    sac = t.get("sac_scale") or ""
    neh = max(0 if not mtb.isdigit() else min(3, int(mtb) // 1 if mtb != "1" else 1), 2 if "alpine" in sac or sac == "demanding_mountain_hiking" else 0)
    return o | b << 4 | bool(tura) << 6 | bool(bicaj) << 7 | (not gyalog) << 8 | (not kerek) << 9 | egy << 10 | neh << 12


class Elso(osmium.SimpleHandler):
    def __init__(self, rel):
        super().__init__()
        self.rel, self.ref, self.utak = rel, array("q"), {}

    def way(self, w):
        if "highway" not in w.tags and w.tags.get("route") != "ferry":
            return
        j = jelzo(w.tags, w.id in self.rel.tura, w.id in self.rel.bicaj)
        if j is None or len(w.nodes) < 2:
            return
        self.utak[w.id] = j
        r = [n.ref for n in w.nodes]
        self.ref.extend(r)
        self.ref.append(r[0])      # a végpont mindig csomópont
        self.ref.append(r[-1])


def egyszerusit(p, tur=2.0):
    """Douglas–Peucker, tűrés méterben; p: [(x, y)] 1e-5 fokban."""
    if len(p) < 3:
        return p
    kx, ky = 1.113 * math.cos(math.radians(p[0][1] / 1e5)), 1.113
    tart, verem = {0, len(p) - 1}, [(0, len(p) - 1)]
    while verem:
        a, b = verem.pop()
        if b - a < 2:
            continue
        ax, ay = p[a][0] * kx, p[a][1] * ky
        dx, dy = p[b][0] * kx - ax, p[b][1] * ky - ay
        h2 = dx * dx + dy * dy
        legj, hol = tur * tur, -1
        for i in range(a + 1, b):
            x, y = p[i][0] * kx - ax, p[i][1] * ky - ay
            t = max(0, min(1, (x * dx + y * dy) / h2)) if h2 else 0
            d = (x - t * dx) ** 2 + (y - t * dy) ** 2
            if d > legj:
                legj, hol = d, i
        if hol > 0:
            tart.add(hol)
            verem += [(a, hol), (hol, b)]
    return [p[i] for i in sorted(tart)]


class Masodik(osmium.SimpleHandler):
    def __init__(self, utak, csomo):
        super().__init__()
        self.utak, self.csomo, self.elek = utak, csomo, []

    def way(self, w):
        j = self.utak.get(w.id)
        if j is None:
            return
        akt, utolso = [], len(w.nodes) - 1
        for i, n in enumerate(w.nodes):
            if not n.location.valid():
                akt = []
                continue
            pt = (round(n.lon * 1e5), round(n.lat * 1e5))
            if not akt or akt[-1] != pt:
                akt.append(pt)
            if (i == utolso or n.ref in self.csomo) and len(akt) > 1:
                self.elek.append((j, egyszerusit(akt)))
                akt = [pt]


def szigetek_nelkul(elek, legalabb=60):
    """A hálózattól elszakadt kis darabok kihagyása, hogy a tervező ne azokra illessze a pontot."""
    szulo = {}

    def gyoker(a):
        while szulo.setdefault(a, a) != a:
            szulo[a] = szulo[szulo[a]]
            a = szulo[a]
        return a

    for _, p in elek:
        a, b = gyoker(p[0]), gyoker(p[-1])
        if a != b:
            szulo[a] = b
    db = defaultdict(int)
    for _, p in elek:
        db[gyoker(p[0])] += 1
    legn = max(db.values())
    kell = min(legalabb, legn)
    return [e for e in elek if db[gyoker(e[1][0])] >= kell]


def varint(ki, n):
    n = n << 1 if n >= 0 else (-n << 1) - 1
    while n > 127:
        ki.append(n & 127 | 128)
        n >>= 7
    ki.append(n)


def main(pbf, kimenet):
    rel = Relaciok()
    rel.apply_file(pbf)
    e = Elso(rel)
    e.apply_file(pbf)
    idk, db = np.unique(np.frombuffer(e.ref, dtype=np.int64), return_counts=True)
    csomo = set(idk[db > 1].tolist())
    print("út:", len(e.utak), "csomópont:", len(csomo), flush=True)
    m = Masodik(e.utak, csomo)
    m.apply_file(pbf, locations=True, idx="flex_mem")
    elek = szigetek_nelkul(m.elek)
    print("él:", len(m.elek), "sziget nélkül:", len(elek), "pont:", sum(len(p) for _, p in elek), flush=True)
    cellak = defaultdict(list)
    for el in elek:
        p = el[1]
        for c in {(p[0][0] // 10000, p[0][1] // 10000), (p[-1][0] // 10000, p[-1][1] // 10000)}:
            cellak[c].append(el)
    index, torzs = {}, bytearray()
    for (cx, cy), lista in sorted(cellak.items()):
        ki, ex, ey = bytearray(), cx * 10000, cy * 10000
        for j, p in sorted(lista, key=lambda q: q[1][0]):
            ki += struct.pack("<H", j)
            varint(ki, len(p))
            varint(ki, p[0][0] - ex)
            varint(ki, p[0][1] - ey)
            ex, ey = p[0]
            x, y = p[0]
            for a, b in p[1:]:
                varint(ki, a - x)
                varint(ki, b - y)
                x, y = a, b
        g = gzip.compress(bytes(ki), 9, mtime=0)
        index[f"{cx}_{cy}"] = [len(torzs), len(g)]
        torzs += g
    fej = json.dumps(index, separators=(",", ":")).encode()
    with open(kimenet, "wb") as h:
        h.write(struct.pack("<I", len(fej)) + fej + torzs)
    print("cella:", len(index), "méret:", round((len(fej) + len(torzs)) / 1e6, 1), "MB")


if __name__ == "__main__":
    main(*sys.argv[1:3])
