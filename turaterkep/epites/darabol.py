#!/usr/bin/env python3
"""A kész .pmtiles fájlokat tartalom szerint elnevezett darabokra vágja, és megírja a csomag.json-t.

Használat: darabol.py bemeneti_mappa adatag_mappa
A bemenetből hiányzó részek az adatágon lévő előző csomagból maradnak meg.
"""
import datetime
import hashlib
import json
import sys
from pathlib import Path

DARAB = 16 * 1024 * 1024
# Ennél kisebb fájl hibás építést jelent; ilyenkor nem írjuk felül a jó csomagot
MINIMUM = {"alap": 100e6, "domborzat": 50e6, "tura": 5e6, "leiras": 3e5, "graf": 1e7, "menetrend": 2e6, "kereso": 4e5}
KITERJESZTES = {"leiras": "json", "graf": "bin", "menetrend": "bin", "kereso": "bin"}

be, ki = Path(sys.argv[1]), Path(sys.argv[2])
ki.mkdir(parents=True, exist_ok=True)
leiro = ki / "csomag.json"
csomag = json.loads(leiro.read_text()) if leiro.exists() else {"reszek": {}}
ma = datetime.date.today().isoformat()
for nev, minimum in MINIMUM.items():
    f = be / f"{nev}.{KITERJESZTES.get(nev, 'pmtiles')}"
    if not f.exists():
        continue
    meret = f.stat().st_size
    if meret < minimum:
        sys.exit(f"HIBA: {nev} csak {meret} bájt, legalább {minimum:.0f} kellene")
    darabok = []
    with open(f, "rb") as h:
        while adat := h.read(DARAB):
            sha = hashlib.sha256(adat).hexdigest()
            (ki / f"{nev}-{sha[:16]}.bin").write_bytes(adat)
            darabok.append({"f": f"{nev}-{sha[:16]}.bin", "m": len(adat), "sha": sha})
    csomag["reszek"][nev] = {"datum": ma, "meret": meret, "darabok": darabok}
hianyzo = set(MINIMUM) - set(csomag["reszek"]) - {"leiras", "graf", "menetrend", "kereso"}
if hianyzo:
    sys.exit(f"HIBA: hiányzó rész: {hianyzo}")
kell = {d["f"] for r in csomag["reszek"].values() for d in r["darabok"]}
for f in ki.glob("*.bin"):
    if f.name not in kell:
        f.unlink()
csomag["darab"] = DARAB
leiro.write_text(json.dumps(csomag, separators=(",", ":")))
for n, r in csomag["reszek"].items():
    print(f"{n}: {r['meret'] / 1e6:.1f} MB, {len(r['darabok'])} darab, {r['datum']}")
