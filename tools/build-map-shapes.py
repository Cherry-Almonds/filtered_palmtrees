#!/usr/bin/env python3
"""Build js/map-shapes.js from Natural Earth public-domain geography.

Source data (download separately, not committed):
  ne_50m_admin_0_countries.geojson
  ne_50m_admin_1_states_provinces.geojson
from https://github.com/nvkelso/natural-earth-vector
Natural Earth data is public domain.

Usage:
  pip install shapely
  python3 tools/build-map-shapes.py countries50.geojson states.geojson

Countries are grouped/split into the 42 classic territories. Large
countries (Canada, Russia, Australia, Sudan, Kazakhstan) are split by
lon/lat boxes; the United States uses state polygons. Continent
borders are the exact union boundary of their territory geometries.
"""
import json
import sys
from pathlib import Path

from shapely.geometry import box, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
LON_MIN, LON_MAX, LAT_TOP, LAT_BOTTOM = -180, 180, 84, -58
W, H = 1200, 620


def load(path, name_key):
    data = json.loads(Path(path).read_text())
    return {f["properties"][name_key]: shape(f["geometry"]) for f in data["features"]}


def load_admin1(path):
    data = json.loads(Path(path).read_text())
    return {(f["properties"]["admin"], f["properties"]["name"]):
            shape(f["geometry"]) for f in data["features"]}


COUNTRIES = {}
STATES = {}
USED = set()


def C(*names):
    parts = []
    for name in names:
        if name not in COUNTRIES:
            raise KeyError(f"country not found: {name}")
        USED.add(name)
        parts.append(COUNTRIES[name])
    return unary_union(parts)


def split(geom, lon_min=-180, lon_max=180, lat_min=-90, lat_max=90):
    return geom.intersection(box(lon_min, lat_min, lon_max, lat_max))


def S(country, *names):
    return unary_union([STATES[(country, name)] for name in names])


def russia_region(territory_id):
    parts = []
    for (country, _name), geom in STATES.items():
        if country != "Russia":
            continue
        lon, lat = geom.centroid.x, geom.centroid.y
        if lon < 0:
            region = "kamchatka"  # Chukotka wraps past 180 degrees
        elif lon < 42:
            region = "ukraine"
        elif lon < 72:
            region = "ural"
        elif lon < 100:
            region = "siberia"
        elif lon < 125:
            region = "yakutsk" if lat >= 60 else "irkutsk"
        elif lon < 150:
            region = "yakutsk" if lat >= 65 else "irkutsk" if lat >= 55 else "kamchatka"
        else:
            region = "kamchatka"
        if region == territory_id:
            parts.append(geom)
    return unary_union(parts)


WESTERN_STATES = [
    "Washington", "Oregon", "California", "Nevada", "Idaho", "Montana",
    "Wyoming", "Utah", "Colorado", "Arizona", "New Mexico", "North Dakota",
    "South Dakota", "Nebraska", "Kansas", "Oklahoma", "Texas", "Hawaii",
]


def territories():
    C("Canada", "Russia", "Australia")  # subdivided via admin-1 regions
    sudan = C("Sudan")
    kazakhstan = C("Kazakhstan")
    all_states = [name for (country, name) in STATES if country == "United States of America"]
    eastern_states = [s for s in all_states if s not in WESTERN_STATES + ["Alaska"]]

    return {
        "alaska": S("United States of America", "Alaska"),
        "northwest-territory": S("Canada", "Yukon", "Northwest Territories", "Nunavut"),
        "alberta": S("Canada", "British Columbia", "Alberta", "Saskatchewan"),
        "ontario": S("Canada", "Manitoba", "Ontario"),
        "quebec": S("Canada", "Québec", "New Brunswick", "Nova Scotia",
                    "Prince Edward Island", "Newfoundland and Labrador"),
        "greenland": C("Greenland"),
        "western-united-states": S("United States of America", *WESTERN_STATES),
        "eastern-united-states": S("United States of America", *eastern_states),
        "central-america": C(
            "Mexico", "Guatemala", "Belize", "Honduras", "El Salvador",
            "Nicaragua", "Costa Rica", "Panama", "Cuba", "Haiti",
            "Dominican Rep.", "Bahamas", "Jamaica", "Puerto Rico",
            "Trinidad and Tobago", "Aruba", "Curaçao", "Antigua and Barb.",
            "Barbados", "Dominica", "Grenada", "Montserrat", "Saint Lucia",
            "St. Kitts and Nevis", "St. Pierre and Miquelon",
            "St. Vin. and Gren.", "Turks and Caicos Is.",
        ),
        "venezuela": C("Colombia", "Venezuela", "Guyana", "Suriname"),
        "peru": C("Ecuador", "Peru", "Bolivia"),
        "brazil": C("Brazil", "Paraguay", "Uruguay"),
        "argentina": C("Argentina", "Chile", "Falkland Is."),
        "iceland": C("Iceland"),
        "great-britain": C("United Kingdom", "Ireland", "Isle of Man"),
        "scandinavia": C("Norway", "Sweden", "Finland", "Denmark", "Faeroe Is.", "Åland"),
        "northern-europe": C(
            "Germany", "Poland", "Netherlands", "Belgium", "Luxembourg",
            "Czechia", "Austria", "Switzerland", "Slovakia", "Hungary",
            "Lithuania", "Latvia", "Estonia",
        ),
        "western-europe": C("France", "Spain", "Portugal", "Andorra", "Monaco", "Liechtenstein"),
        "southern-europe": C(
            "Italy", "Greece", "Albania", "Bosnia and Herz.", "Croatia",
            "Slovenia", "Montenegro", "Serbia", "Kosovo", "North Macedonia",
            "Bulgaria", "Romania", "Moldova", "San Marino", "Vatican", "Malta",
        ),
        "ukraine": unary_union([
            C("Ukraine", "Belarus"),
            russia_region("ukraine"),
        ]),
        "north-africa": unary_union([
            C("W. Sahara", "Morocco", "Algeria", "Tunisia", "Libya",
              "Mauritania", "Mali", "Niger", "Chad", "Burkina Faso",
              "Senegal", "Gambia", "Guinea", "Guinea-Bissau", "Sierra Leone",
              "Liberia", "Côte d'Ivoire", "Ghana", "Togo", "Benin", "Nigeria"),
            split(sudan, lon_max=28),
        ]),
        "egypt": unary_union([C("Egypt"), split(sudan, lon_min=28)]),
        "congo": C(
            "Cameroon", "Central African Rep.", "Gabon", "Congo",
            "Dem. Rep. Congo", "Eq. Guinea", "São Tomé and Principe",
        ),
        "east-africa": C(
            "S. Sudan", "Ethiopia", "Eritrea", "Djibouti", "Somalia",
            "Somaliland", "Kenya", "Uganda", "Rwanda", "Burundi", "Tanzania",
        ),
        "south-africa": C(
            "Angola", "Zambia", "Malawi", "Mozambique", "Zimbabwe",
            "Botswana", "Namibia", "South Africa", "Lesotho", "eSwatini",
        ),
        "madagascar": C("Madagascar", "Comoros", "Mauritius", "Seychelles"),
        "ural": unary_union([
            russia_region("ural"),
            split(kazakhstan, lon_max=55),
        ]),
        "siberia": russia_region("siberia"),
        "yakutsk": russia_region("yakutsk"),
        "irkutsk": russia_region("irkutsk"),
        "kamchatka": russia_region("kamchatka"),
        "mongolia": C("Mongolia"),
        "china": C("China", "Taiwan", "Hong Kong", "Macao",
                   "North Korea", "South Korea"),
        "afghanistan": unary_union([
            C("Afghanistan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan",
              "Tajikistan"),
            split(kazakhstan, lon_min=55),
        ]),
        "middle-east": C(
            "Turkey", "Syria", "Iraq", "Iran", "Saudi Arabia", "Yemen",
            "Oman", "United Arab Emirates", "Qatar", "Bahrain", "Kuwait",
            "Israel", "Palestine", "Jordan", "Lebanon", "Cyprus", "N. Cyprus",
            "Georgia", "Armenia", "Azerbaijan",
        ),
        "india": C("India", "Pakistan", "Nepal", "Bhutan", "Bangladesh",
                   "Sri Lanka", "Maldives", "Siachen Glacier"),
        "siam": C("Myanmar", "Thailand", "Laos", "Vietnam", "Cambodia",
                  "Malaysia", "Singapore", "Brunei"),
        "japan": C("Japan"),
        "indonesia": C("Indonesia", "Philippines", "Timor-Leste", "Palau",
                       "Micronesia", "Marshall Is.", "Guam", "N. Mariana Is."),
        "new-guinea": C("Papua New Guinea", "Solomon Is.", "Vanuatu"),
        "western-australia": S("Australia", "Western Australia",
                               "Northern Territory", "South Australia"),
        "eastern-australia": unary_union([
            S("Australia", "Queensland", "New South Wales", "Victoria",
              "Tasmania", "Australian Capital Territory",
              "Jervis Bay Territory"),
            C("New Zealand", "New Caledonia", "Fiji", "Samoa", "Tonga",
              "Cook Is.", "Niue", "Norfolk Island", "American Samoa",
              "Fr. Polynesia", "Kiribati", "Wallis and Futuna Is.",
              "Pitcairn Is.", "Ashmore and Cartier Is.", "Indian Ocean Ter.",
              "Nauru", "Tuvalu"),
        ]),
    }


CONTINENT_OF = {
    "north-america": ["alaska", "northwest-territory", "alberta", "ontario",
                      "quebec", "greenland", "western-united-states",
                      "eastern-united-states", "central-america"],
    "south-america": ["venezuela", "peru", "brazil", "argentina"],
    "europe": ["iceland", "great-britain", "scandinavia", "northern-europe",
               "western-europe", "southern-europe", "ukraine"],
    "africa": ["north-africa", "egypt", "congo", "east-africa",
               "south-africa", "madagascar"],
    "asia": ["ural", "siberia", "yakutsk", "irkutsk", "kamchatka",
             "mongolia", "china", "afghanistan", "middle-east", "india",
             "siam", "japan"],
    "australia": ["indonesia", "new-guinea", "western-australia",
                  "eastern-australia"],
}

# Label anchors as lon/lat, chosen on land inside each territory.
ANCHORS = {
    "alaska": (-152, 65), "northwest-territory": (-112, 66),
    "alberta": (-118, 54), "ontario": (-88, 51), "quebec": (-70, 53),
    "greenland": (-40, 73), "western-united-states": (-112, 39),
    "eastern-united-states": (-82, 37), "central-america": (-102, 22),
    "venezuela": (-68, 7), "peru": (-73, -10), "brazil": (-53, -11),
    "argentina": (-65, -36), "iceland": (-18, 65),
    "great-britain": (-2, 54), "scandinavia": (16, 63),
    "northern-europe": (17, 51), "western-europe": (1, 44),
    "southern-europe": (19, 43), "ukraine": (32, 50),
    "north-africa": (8, 24), "egypt": (30, 27), "congo": (23, -2),
    "east-africa": (39, 2), "south-africa": (25, -27),
    "madagascar": (47, -19), "ural": (58, 58), "siberia": (88, 64),
    "yakutsk": (122, 68), "irkutsk": (112, 56), "kamchatka": (159, 60),
    "mongolia": (105, 47), "china": (106, 33), "afghanistan": (67, 41),
    "middle-east": (45, 29), "india": (79, 22), "siam": (101, 16),
    "japan": (138, 38), "indonesia": (113, -2), "new-guinea": (144, -6),
    "western-australia": (122, -25), "eastern-australia": (147, -27),
}

CONTINENT_LABELS = {
    "north-america": (-108, 76), "south-america": (-38, -28),
    "europe": (12, 70), "africa": (18, -38), "asia": (95, 78),
    "australia": (134, -42),
}

SHORT_LABELS = {
    "northwest-territory": "NW Territory",
    "western-united-states": "W. United States",
    "eastern-united-states": "E. United States",
    "central-america": "Central America",
    "great-britain": "Great Britain",
    "northern-europe": "N. Europe",
    "western-europe": "W. Europe",
    "southern-europe": "S. Europe",
    "north-africa": "North Africa",
    "east-africa": "East Africa",
    "south-africa": "South Africa",
    "middle-east": "Middle East",
    "new-guinea": "New Guinea",
    "western-australia": "W. Australia",
    "eastern-australia": "E. Australia",
}


# Robinson projection coefficients (fx, fy) every 5 degrees of latitude.
ROBINSON = [
    (1.0000, 0.0000), (0.9986, 0.0620), (0.9954, 0.1240), (0.9900, 0.1860),
    (0.9822, 0.2480), (0.9730, 0.3100), (0.9600, 0.3720), (0.9427, 0.4340),
    (0.9216, 0.4958), (0.8962, 0.5571), (0.8679, 0.6176), (0.8350, 0.6769),
    (0.7986, 0.7346), (0.7597, 0.7903), (0.7186, 0.8435), (0.6732, 0.8936),
    (0.6213, 0.9394), (0.5722, 0.9761), (0.5322, 1.0000),
]


def project(lon, lat):
    """Robinson projection: pleasing, familiar world-map dimensions
    instead of the stretched/smushed equirectangular look."""
    import math
    lat = max(-90, min(90, lat))
    index = abs(lat) / 5
    lower = min(int(index), len(ROBINSON) - 2)
    frac = index - lower
    fx = ROBINSON[lower][0] + (ROBINSON[lower + 1][0] - ROBINSON[lower][0]) * frac
    fy = ROBINSON[lower][1] + (ROBINSON[lower + 1][1] - ROBINSON[lower][1]) * frac
    if lat < 0:
        fy = -fy
    # X range about +-2.666, Y range about +-1.3523.
    scale = 225
    x = W / 2 + 0.8487 * fx * math.radians(lon) * scale
    y = H / 2 - 1.3523 * fy * scale
    return round(x, 1), round(y, 1)


def clean(geom):
    geom = geom.intersection(box(LON_MIN, LAT_BOTTOM, LON_MAX, LAT_TOP))
    geom = geom.buffer(0)
    geom = geom.simplify(0.16, preserve_topology=True)
    parts = []
    geoms = geom.geoms if geom.geom_type in ("MultiPolygon", "GeometryCollection") else [geom]
    for part in geoms:
        if part.geom_type == "Polygon" and part.area >= 0.12:
            parts.append(part)
        elif part.geom_type == "MultiPolygon":
            parts.extend(p for p in part.geoms if p.area >= 0.12)
    return unary_union(parts) if parts else geom


def ring_path(coords):
    pts = [project(lon, lat) for lon, lat in coords]
    # Drop consecutive duplicates after rounding.
    deduped = [pts[0]]
    for pt in pts[1:]:
        if pt != deduped[-1]:
            deduped.append(pt)
    if len(deduped) < 3:
        return ""
    return "M" + "L".join(f"{x},{y}" for x, y in deduped) + "Z"


def geom_path(geom):
    geoms = geom.geoms if geom.geom_type == "MultiPolygon" else [geom]
    paths = []
    for part in geoms:
        if part.geom_type != "Polygon":
            continue
        paths.append(ring_path(part.exterior.coords))
        for interior in part.interiors:
            paths.append(ring_path(interior.coords))
    return "".join(p for p in paths if p)


def boundary_path(geom):
    """Outline only: buffer the continent union slightly so nearby
    islands merge, then keep exterior rings of meaningful size.
    No internal territory borders, no per-island gold fill lines."""
    outline = geom.buffer(0.7).simplify(0.3, preserve_topology=True)
    parts = outline.geoms if outline.geom_type == "MultiPolygon" else [outline]
    paths = []
    for part in parts:
        if part.geom_type != "Polygon" or part.area < 12:
            continue
        paths.append(ring_path(part.exterior.coords))
    return "".join(p for p in paths if p)


def main():
    global COUNTRIES, STATES
    COUNTRIES = load(sys.argv[1], "NAME")
    STATES = load_admin1(sys.argv[2])
    terr = {tid: clean(geom) for tid, geom in territories().items()}

    excluded = {"United States of America", "Antarctica", "Fr. S. Antarctic Lands", "S. Geo. and the Is.",
                "Br. Indian Ocean Ter.", "Saint Helena", "Bermuda",
                "Anguilla", "British Virgin Is.", "Cayman Is.", "U.S. Virgin Is.",
                "St-Barthélemy", "St-Martin", "Sint Maarten", "Guernsey",
                "Jersey", "Heard I. and McDonald Is.", "Cabo Verde"}
    unassigned = sorted(set(COUNTRIES) - USED - excluded)
    if unassigned:
        print("Unassigned countries:", unassigned, file=sys.stderr)

    out = []
    out.append("// Territory geometry derived from Natural Earth public-domain")
    out.append("// geography (ne_50m_admin_0_countries, ne_110m_admin_1).")
    out.append("// Regenerate with tools/build-map-shapes.py. Paths are SVG")
    out.append("// path data in a 1200 x 620 viewBox, Robinson projection.")
    out.append("")
    out.append("export const TERRITORY_PATHS = {")
    for tid, geom in terr.items():
        out.append(f'  "{tid}": "{geom_path(geom)}",')
    out.append("};")
    out.append("")
    out.append("export const TERRITORY_ANCHORS = {")
    for tid, (lon, lat) in ANCHORS.items():
        x, y = project(lon, lat)
        out.append(f'  "{tid}": {{ x: {x}, y: {y} }},')
    out.append("};")
    out.append("")
    out.append("export const SHORT_LABELS = " + json.dumps(SHORT_LABELS, indent=2) + ";")
    out.append("")
    out.append("// Continent borders outline the continent landmass only")
    out.append("// (buffered union exterior, no internal territory lines).")
    out.append("// Gold until claimed, then the claiming player's color.")
    out.append("export const CONTINENT_BORDERS = {")
    for continent_id, ids in CONTINENT_OF.items():
        union = clean(unary_union([terr[tid] for tid in ids]))
        x, y = project(*CONTINENT_LABELS[continent_id])
        out.append(f'  "{continent_id}": {{')
        out.append(f'    labelX: {x}, labelY: {y},')
        out.append(f'    path: "{boundary_path(union)}",')
        out.append("  },")
    out.append("};")
    out.append("")
    target = ROOT / "js" / "map-shapes.js"
    target.write_text("\n".join(out))
    print(f"Wrote {target} ({target.stat().st_size // 1024} KiB)")


if __name__ == "__main__":
    main()
