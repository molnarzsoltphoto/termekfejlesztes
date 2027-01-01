#!/usr/bin/env python3
"""Megállónkénti indulások GTFS-ből, offline használatra.

Használat: menetrend.py kimenet.bin NÉV=gtfs.zip [NÉV=gtfs.zip ...]
A *-gal kezdődő nevű forrásban a cél az utolsó megálló neve (ott a headsign az egész útvonalat írja le).
Formátum: u32 fejhossz, JSON-fej, majd cellánként (0,1 fok) gzip-JSON.
Fej: {kezd: első nap, napok: N, maszk: [napok bitjei hexában], forras: [[név, tól, ig]], cella: {"cx_cy": [eltolás, hossz]}}
Cella: [[megállónév, lon, lat, forrásindex, [[viszonylat, célállomás, fajta, maszkindex, [első perc, különbségek...]], ...]], ...]
"""
import csv
import datetime as dt
import gzip
import io
import json
import struct
import sys
import zipfile
from collections import defaultdict
from zoneinfo import ZoneInfo

NAPOK = 90
HET = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")


def sorok(z, nev):
    if nev not in z.namelist():
        return
    with z.open(nev) as f:
        for s in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig", newline="")):
            yield s


def datum(s):
    return dt.date(int(s[:4]), int(s[4:6]), int(s[6:8]))


def fajta(t):
    """GTFS route_type (a bővített kódokkal is) -> v vonat, h HÉV, m metró, t villamos, k komp, b busz"""
    t = int(t or 3)
    if t in (2, 106) or 100 <= t < 109:
        return "v"
    if t == 109:
        return "h"
    if t == 1 or 400 <= t < 500:
        return "m"
    if t == 0 or 900 <= t < 1000:
        return "t"
    if t == 4 or 1000 <= t < 1100 or t == 1200:
        return "k"
    return "b"


def naptar(z, kezd):
    """service_id -> bitmaszk (0. bit = kezd); és a forrás érvényessége."""
    vege = kezd + dt.timedelta(days=NAPOK - 1)
    m, tol, ig = defaultdict(int), None, None
    for s in sorok(z, "calendar.txt"):
        a, b = datum(s["start_date"]), datum(s["end_date"])
        d = max(a, kezd)
        while d <= min(b, vege):
            if s[HET[d.weekday()]] == "1":
                m[s["service_id"]] |= 1 << (d - kezd).days
            d += dt.timedelta(days=1)
    for s in sorok(z, "calendar_dates.txt"):
        d = datum(s["date"])
        if kezd <= d <= vege:
            bit = 1 << (d - kezd).days
            if s["exception_type"] == "1":
                m[s["service_id"]] |= bit
            else:
                m[s["service_id"]] &= ~bit
    ossz = 0
    for v in m.values():
        ossz |= v
    if ossz:
        tol = kezd + dt.timedelta(days=(ossz & -ossz).bit_length() - 1)
        ig = kezd + dt.timedelta(days=ossz.bit_length() - 1)
    return m, tol, ig


def perc(s):
    o, p = s.strip().split(":")[:2]
    return int(o) * 60 + int(p)


HIANY = []   # [vonal, adat tól, ig, [[lon, lat], …]]: ezen az időszakon kívül a vonalról nincs adat


def vonat(ut, kezd):
    """A menetrendkönyvből készült vonat.json (epites/vonat/) ugyanarra az alakra hozva."""
    d = json.load(open(ut, encoding="utf-8"))
    alap, vege = dt.date.fromisoformat(d["kezd"]), dt.date.fromisoformat(d["veg"])
    if vege < kezd:
        raise SystemExit("HIBA: a vonatmenetrend lejárt, új menetrendkönyv kell")
    elt, ablak = (kezd - alap).days, (1 << NAPOK) - 1
    maszk = [(int(m, 16) >> elt if elt >= 0 else int(m, 16) << -elt) & ablak for m in d["maszk"]]
    megallo = {i: tuple(a) for i, a in enumerate(d["allomas"])}
    ind = defaultdict(lambda: defaultdict(set))
    for a, cimke, cel, m, p in d["ind"]:
        if maszk[m]:
            ind[a][cimke, cel, "v", maszk[m]].add(p)
    tol, ig = max(alap, kezd), min(vege, kezd + dt.timedelta(days=NAPOK - 1))
    print(f"{ut}: {len(ind)} állomás, {tol} – {ig}", flush=True)
    HIANY.extend([nev, a, b, [megallo[i][1:] for i in al]] for nev, a, b, al in d.get("hiany", []))
    return megallo, ind, tol, ig


def feldolgoz(ut, kezd, vegall=False):
    if ut.endswith(".json"):
        return vonat(ut, kezd)
    z = zipfile.ZipFile(ut)
    m, tol, ig = naptar(z, kezd)
    if not tol:
        raise SystemExit(f"HIBA: {ut}: nincs érvényes nap {kezd} után")
    vonal = {s["route_id"]: ((s.get("route_short_name") or s.get("route_long_name") or "").strip(), fajta(s.get("route_type"))) for s in sorok(z, "routes.txt")}
    jarat = {s["trip_id"]: (s["route_id"], m[s["service_id"]], (s.get("trip_headsign") or "").strip()) for s in sorok(z, "trips.txt") if m.get(s["service_id"])}
    megallo = {s["stop_id"]: (s["stop_name"].strip(), float(s["stop_lon"]), float(s["stop_lat"])) for s in sorok(z, "stops.txt") if s.get("stop_lat") and s.get("stop_lon")}
    vegallomas = {}
    for s in sorok(z, "stop_times.txt"):
        t = s["trip_id"]
        if t in jarat:
            n = int(s["stop_sequence"])
            if t not in vegallomas or n > vegallomas[t][0]:
                vegallomas[t] = (n, s["stop_id"])
    ind = defaultdict(lambda: defaultdict(set))     # megálló -> (viszonylat, cél, fajta, maszk) -> percek
    db = 0
    for s in sorok(z, "stop_times.txt"):
        t = s["trip_id"]
        if t not in jarat or s["stop_id"] not in megallo or not s.get("departure_time") or s.get("pickup_type") == "1":
            continue
        n, veg = vegallomas[t]
        if int(s["stop_sequence"]) == n:            # a végállomásra érkező járat nem indul
            continue
        r, maszk, cel = jarat[t]
        nev, f = vonal.get(r, ("", "b"))
        veg = megallo.get(veg, ("",))[0]
        ind[s["stop_id"]][nev, (veg or cel) if vegall else (cel or veg), f, maszk].add(perc(s["departure_time"]))
        db += 1
    print(f"{ut}: {len(jarat)} járat, {len(ind)} megálló, {db} indulás, {tol} – {ig}", flush=True)
    return megallo, ind, tol, ig


def main(ki, *forrasok):
    kezd = dt.datetime.now(ZoneInfo("Europe/Budapest")).date()
    maszkok, cellak, fej = {}, defaultdict(list), []
    for i, f in enumerate(forrasok):
        nev, ut = f.split("=", 1)
        megallo, ind, tol, ig = feldolgoz(ut, kezd, nev.startswith("*"))
        nev = nev.lstrip("*")
        fej.append([nev, tol.isoformat(), ig.isoformat()])
        for sid, cs in ind.items():
            n, lon, lat = megallo[sid]
            lista = []
            for (v, cel, faj, mk), p in sorted(cs.items(), key=lambda q: (q[0][0], q[0][1], q[0][3])):
                p = sorted(p)
                lista.append([v, cel, faj, maszkok.setdefault(mk, len(maszkok)), [p[0]] + [b - a for a, b in zip(p, p[1:])]])
            cellak[int(lon * 10 // 1), int(lat * 10 // 1)].append([n, round(lon, 5), round(lat, 5), i, lista])
    index, torzs = {}, bytearray()
    for (cx, cy), l in sorted(cellak.items()):
        g = gzip.compress(json.dumps(sorted(l), ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0)
        index[f"{cx}_{cy}"] = [len(torzs), len(g)]
        torzs += g
    h = json.dumps({"kezd": kezd.isoformat(), "napok": NAPOK, "maszk": [f"{m:x}" for m in maszkok], "forras": fej, "hiany": HIANY, "cella": index}, ensure_ascii=False, separators=(",", ":")).encode()
    with open(ki, "wb") as o:
        o.write(struct.pack("<I", len(h)) + h + torzs)
    print("maszk:", len(maszkok), "cella:", len(index), "méret:", round((len(h) + len(torzs)) / 1e6, 1), "MB")


if __name__ == "__main__":
    main(*sys.argv[1:])
