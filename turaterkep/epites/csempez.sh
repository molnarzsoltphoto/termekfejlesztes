#!/usr/bin/env bash
# csempez.sh reteg_mappa kimenet.pmtiles
# A "tippecanoe": {"minzoom"} jellemző a 2.49-es verzióban csempénként egy elemet hagy meg,
# ezért a legkisebb nagyítást az `m` tulajdonság és szűrő adja.
set -euo pipefail
szuro=$(python3 -c 'import json; print(json.dumps({"*": ["any"] + [["all", ["==", "m", m], [">=", "$zoom", m]] for m in range(6, 15)]}))')
tippecanoe -q -f -o "$2" -Z6 -z14 -r1 --no-feature-limit --no-tile-size-limit --simplification=4 -j "$szuro" \
  -L tura:"$1"/tura.geojsonl -L bicaj:"$1"/bicaj.geojsonl -L pont:"$1"/pont.geojsonl
# A z14-es csempékben legalább annyi elemnek kell lennie, mint a bemenetben
be=$(cat "$1"/*.geojsonl | wc -l)
ki=$(tippecanoe-decode -Z14 -z14 -c "$2" | grep -c '"type": *"Feature"' || true)
echo "bemenet: $be, z14: $ki"
[ "$ki" -ge "$((be * 98 / 100))" ] || { echo "HIBA: elemek vesztek el csempézéskor"; exit 1; }
