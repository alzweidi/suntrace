"""build a public svg basemap from three pinned natural earth files. see the basemap notes."""

from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import shapely as geo
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "private/cartography"
OUTPUT = ROOT / "src/web/boundaries.mjs"
REGIONS = "ne_10m_admin_1_states_provinces"
LAND = "ne_10m_admin_0_countries"
LAKES = "ne_10m_lakes"
DIGESTS = {
    REGIONS: "efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05",
    LAND: "ce1ac7036499a0edd641fbc093cd209a98f96a49d2eca8480aaacad35138a7f6",
    LAKES: "0803a06f9c3cb4671d89b68c48b142aad9366ba40f665245e12a913fbc61722a",
}
EXTENTS = {"US": (-132, 18, -61, 56), "UK": (-15, 45, 9, 64), "HI": (-161, 18, -154, 23)}


def records(layer, fields, *, where=None, extent=None):
    filename = CACHE / (layer + ".zip")
    if sha256(filename.read_bytes()).hexdigest() != DIGESTS[layer]:
        raise ValueError(f"Check the release and digest of {filename.name}")
    args = [
        "ogr2ogr",
        "-f",
        "GeoJSON",
        "/vsistdout/",
        "/vsizip/" + str(filename),
        "-select",
        fields,
    ]
    if where:
        args.extend(["-where", where])
    if extent:
        args.extend(["-spat", *map(str, extent)])
    for feature in json.loads(subprocess.check_output(args))["features"]:
        polygon = shape(feature["geometry"])
        if not polygon.is_valid:
            polygon = geo.make_valid(polygon)
        yield feature["properties"], polygon


def polygons(geometry):
    if geometry.geom_type == "Polygon" and not geometry.is_empty:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygons(part)


def trim(geometry, region, minimum):
    # clip only to the public map extent. island selection never depends on points.
    cut = geometry.intersection(geo.box(*EXTENTS[region]))
    pieces = [p for p in polygons(cut) if p.area >= minimum]
    return geo.MultiPolygon(pieces)


def feature(key, label, geometry):
    rings = []
    for poly in polygons(geo.set_precision(geometry, 0.0001).normalize()):
        for ring in (poly.exterior, *poly.interiors):
            rings.append([[round(x, 4), round(y, 4)] for x, y in ring.coords])
    return {"id": key, "name": label, "rings": rings}


def administrative():
    grouped = {"US": defaultdict(list), "UK": defaultdict(list)}
    for row, geometry in records(
        REGIONS, "postal,name,geonunit,adm0_a3", where="adm0_a3 IN ('USA','GBR')"
    ):
        if row["adm0_a3"] == "GBR":
            nation = row["geonunit"]
            grouped["UK"][nation, nation].append(geometry)
        elif row["postal"] != "AK":
            grouped["US"][row["postal"], row["name"]].append(geometry)
    return grouped


def build_region(region, grouped):
    us = region == "US"
    tolerance = 0.035 if us else 0.012
    island = 0.001 if us else 0.0003
    land, lakes = [], []
    for (key, label), areas in sorted(grouped.items()):
        clipped = trim(geo.union_all(areas), "HI" if key == "HI" else region, island)
        land.append((key, label, clipped))
    count = len(land)
    for row, geometry in records(LAND, "ADM0_A3,ADMIN", extent=EXTENTS[region]):
        if row["ADM0_A3"] in ("USA", "GBR"):
            continue
        clipped = trim(geometry, region, island * 3)
        if not clipped.is_empty:
            land.append((row["ADM0_A3"], row["ADMIN"], clipped))
    # align national and regional borders before simplifying each shared edge once.
    aligned = geo.coverage_clean(
        [p for _, _, p in land], snapping_distance=0.0001, gap_width=0.0001
    )
    simplified = geo.coverage_simplify(aligned, tolerance)
    shapes = []
    for (key, label, original), reduced in zip(land, simplified):
        if key == "HI":
            reduced = original.simplify(0.006)
        shapes.append(feature(key, label, reduced))

    # reconstruct the emitted rings to catch overlaps or seams after rounding.
    outlines = [geo.build_area(geo.MultiLineString(item["rings"])) for item in shapes]
    if not geo.coverage_is_valid(outlines):
        raise ValueError(f"Misaligned borders in {region}")

    for row, geometry in records(LAKES, "ne_id,name", extent=EXTENTS[region]):
        clipped = trim(geometry, region, 0.055 if us else 0.003)
        if not clipped.is_empty:
            lakes.append(
                feature(
                    str(row["ne_id"]),
                    row["name"] or "Lake",
                    clipped.simplify(0.025 if us else 0.006),
                )
            )
    return {region: shapes[:count], "context" + region: shapes[count:], "lakes" + region: lakes}


def main():
    result = {}
    for region, grouped in administrative().items():
        result.update(build_region(region, grouped))
    if len(result["US"]) != 50 or len(result["UK"]) != 4:
        raise ValueError("Unexpected administrative coverage")
    for layer, items in result.items():
        if not all(row["rings"] for row in items):
            raise ValueError(f"Missing rings for {layer}")
    text = (
        "export const boundaries = "
        + json.dumps(result, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    OUTPUT.write_text(text, encoding="utf-8")
    print(f"Built {OUTPUT.name} ({len(text):,} bytes)")


if __name__ == "__main__":
    main()
