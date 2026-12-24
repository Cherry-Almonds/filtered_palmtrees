#!/usr/bin/env python3
"""Build js/us-map-shapes.js from Natural Earth state geometry.

Usage:
  python3 -m venv /tmp/usvenv && /tmp/usvenv/bin/pip install shapely
  curl -o /tmp/states.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson
  /tmp/usvenv/bin/python tools/build-us-map.py /tmp/states.geojson

Region borders use exterior rings only, so no internal holes, islands,
or dot artifacts are stroked. Small polygons are dropped.
"""
import json
import sys
from pathlib import Path
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
GROUPS = {
 "maine":["Maine"], "new-hampshire-vermont":["New Hampshire","Vermont"],
 "massachusetts":["Massachusetts","Rhode Island","Connecticut"],
 "new-york":["New York"], "pennsylvania":["Pennsylvania"],
 "new-jersey-delaware-maryland":["New Jersey","Delaware","Maryland","District of Columbia"],
 "washington":["Washington"], "oregon":["Oregon"], "california":["California"],
 "michigan":["Michigan"], "wisconsin":["Wisconsin"], "minnesota":["Minnesota"],
 "iowa":["Iowa"], "illinois":["Illinois"], "indiana":["Indiana"], "ohio":["Ohio"],
 "florida":["Florida"], "georgia":["Georgia"], "alabama":["Alabama"],
 "mississippi":["Mississippi"], "louisiana":["Louisiana"], "south-carolina":["South Carolina"],
 "virginia-west-virginia":["Virginia","West Virginia"], "north-carolina":["North Carolina"],
 "tennessee":["Tennessee"], "kentucky":["Kentucky"],
 "montana":["Montana"], "idaho":["Idaho"], "wyoming":["Wyoming"],
 "colorado":["Colorado"], "utah":["Utah"], "nevada":["Nevada"],
 "arizona":["Arizona"], "new-mexico":["New Mexico"], "texas":["Texas"],
 "oklahoma":["Oklahoma"], "north-dakota":["North Dakota"],
 "south-dakota":["South Dakota"], "nebraska":["Nebraska"], "kansas":["Kansas"],
 "missouri":["Missouri"], "arkansas":["Arkansas"],
}
REGIONS = {
 "new-england":["maine","new-hampshire-vermont","massachusetts"],
 "mid-atlantic":["new-york","pennsylvania","new-jersey-delaware-maryland"],
 "pacific-coast":["washington","oregon","california"],
 "midwest":["michigan","wisconsin","minnesota","iowa","illinois","indiana","ohio"],
 "southeast":["florida","georgia","alabama","mississippi","louisiana","south-carolina"],
 "appalachian":["virginia-west-virginia","north-carolina","tennessee","kentucky"],
 "rockies":["montana","idaho","wyoming","colorado","utah","nevada"],
 "southwest":["arizona","new-mexico","texas","oklahoma"],
 "heartland":["north-dakota","south-dakota","nebraska","kansas","missouri","arkansas"],
}
LON0, LON1, LAT1, LAT0 = -125.5, -65.5, 50, 23.5
W, H = 1200, 620

def proj(x, y):
    return ((x-LON0)/(LON1-LON0)*W, (LAT1-y)/(LAT1-LAT0)*H)

def ring_path(ring):
    pts = [proj(x, y) for x, y in ring.coords]
    return "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + "Z"

def clean_path(geom, exterior_only=False):
    geom = geom.simplify(0.06, preserve_topology=True)
    polys = list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]
    polys = [p for p in polys if p.area > 0.08]
    out = []
    for poly in polys:
        out.append(ring_path(poly.exterior))
        if not exterior_only:
            for ring in poly.interiors:
                if ring.length > 0.5:
                    out.append(ring_path(ring))
    return "".join(out)

def main():
    data = json.loads(Path(sys.argv[1]).read_text())
    states = {f["properties"]["name"]: shape(f["geometry"])
              for f in data["features"]
              if f["properties"].get("admin") == "United States of America"}
    geoms = {tid: unary_union([states[s] for s in names])
             for tid, names in GROUPS.items()}
    paths = {tid: clean_path(g) for tid, g in geoms.items()}
    anchors = {}
    for tid, g in geoms.items():
        p = g.representative_point()
        x, y = proj(p.x, p.y)
        anchors[tid] = {"x": round(x, 1), "y": round(y, 1)}
    borders = {}
    for region, tids in REGIONS.items():
        union = unary_union([geoms[t] for t in tids])
        borders[region] = {"path": clean_path(union.buffer(-0.10), exterior_only=True)}
    adj = {tid: [] for tid in GROUPS}
    ids = list(GROUPS)
    for i, a in enumerate(ids):
        for b in ids[i+1:]:
            if geoms[a].intersection(geoms[b]).length > 0.02 \
                    or geoms[a].distance(geoms[b]) < 0.08:
                adj[a].append(b)
                adj[b].append(a)
    out = "// Generated from Natural Earth public-domain state geometry. Exterior region outlines only.\n"
    out += "export const US_TERRITORY_PATHS = " + json.dumps(paths) + ";\n"
    out += "export const US_TERRITORY_ANCHORS = " + json.dumps(anchors) + ";\n"
    out += "export const US_REGION_BORDERS = " + json.dumps(borders) + ";\n"
    out += "export const US_ADJACENCY = " + json.dumps(adj) + ";\n"
    (ROOT / "js/us-map-shapes.js").write_text(out)
    print("clean shapes", len(paths))

if __name__ == "__main__":
    main()
