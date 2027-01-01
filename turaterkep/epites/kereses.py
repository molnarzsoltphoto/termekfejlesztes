#!/usr/bin/env python3
"""Offline névkereső adata: települések, csúcsok, térképi pontok, megállók.

Használat: kereses.py hungary.osm.pbf pont.geojsonl menetrend.bin kereso.bin
Kimenet: gzip-pelt JSON, [[név, fajta, lon, lat, melyik település, magasság], ...], fontosság szerinti sorrendben.
"""
import gzip
import json
import math
import re
import struct
import sys
from collections import defaultdict
from pathlib import Path

import osmium

TELEP = {"city": 0, "town": 1, "village": 2, "suburb": 3, "hamlet": 4}


class Gyujto(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.hely, self.csucs = [], []

    def node(self, n):
        t = n.tags
        nev = (t.get("name:hu") or t.get("name") or "").strip()
        if not nev:
            return
        p = (round(n.location.lon, 5), round(n.location.lat, 5))
        if t.get("place") in TELEP:
            self.hely.append((nev, TELEP[t["place"]], *p))
        elif t.get("natural") in ("peak", "hill", "volcano"):
            m = re.match(r"\d+", t.get("ele") or "")
            self.csucs.append((nev, *p, int(m[0]) if m else 0))


def main(pbf, pontok, menetrend, ki):
    g = Gyujto()
    g.apply_file(pbf)
    racs = defaultdict(list)
    for nev, r, x, y in g.hely:
        if r <= 2:
            racs[int(x * 5), int(y * 5)].append((nev, x, y))

    def telep(x, y):
        cx, cy = int(x * 5), int(y * 5)
        j = [(math.hypot((a - x) * .68, b - y), n) for i in (-1, 0, 1) for k in (-1, 0, 1) for n, a, b in racs[cx + i, cy + k]]
        return min(j)[1] if j else ""

    sorok = [[n, "telepules", x, y, telep(x, y) if r > 2 else "", 0] for n, r, x, y in sorted(g.hely, key=lambda h: (h[1], h[0]))]
    sorok += [[n, "csucs", x, y, telep(x, y), m] for n, x, y, m in sorted(g.csucs, key=lambda c: -c[3])]
    for s in open(pontok, encoding="utf-8"):
        f = json.loads(s.rstrip().rstrip(","))
        p = f["properties"]
        if p.get("nev") and p["faj"] not in ("busz", "szerviz"):
            x, y = f["geometry"]["coordinates"]
            sorok.append([p["nev"], p["faj"], round(x, 5), round(y, 5), telep(x, y), 0])
    db = len(sorok)
    # Megállók a menetrendből; az azonos nevű szomszédos oszlopok egy találatot adnak
    if Path(menetrend).exists():
        b = Path(menetrend).read_bytes()
        h, = struct.unpack("<I", b[:4])
        fej = json.loads(b[4:4 + h])
        volt = defaultdict(list)
        for o, l in fej["cella"].values():
            for nev, x, y, forras, jaratok in json.loads(gzip.decompress(b[4 + h + o:4 + h + o + l])):
                if all(j[2] == "v" for j in jaratok) or any(math.hypot((a - x) * .68, c - y) < .006 for a, c in volt[nev]):
                    continue      # a vasútállomások a térképi pontok közt vannak
                volt[nev].append((x, y))
                sorok.append([nev, "busz", x, y, telep(x, y), 0])
    t = gzip.compress(json.dumps(sorok, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)
    Path(ki).write_bytes(t)
    print(f"kereső: {db} hely, {len(sorok) - db} megálló, {len(t) / 1e6:.1f} MB")
    if db < 10000:
        raise SystemExit("HIBA: gyanúsan kevés hely")


if __name__ == "__main__":
    main(*sys.argv[1:])
