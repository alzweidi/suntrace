# Suntrace basemap

Made with [Natural Earth](https://www.naturalearthdata.com/). Natural Earth
publishes its map data in the [public domain](https://www.naturalearthdata.com/about/terms-of-use/).
The simplified outlines in `src/web/boundaries.mjs` contain only geography.
They require no tiles, online geocoder or map service.

## Inputs

The map uses three 1:10 million scale releases. The build checks each ZIP
against the SHA-256 digest recorded in `tools/boundaries.py`.

| Source | Release | Use |
| --- | --- | --- |
| [Admin 1 states and provinces](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip) | 5.1.1 | US states and DC, UK subdivisions dissolved into four nations |
| [Admin 0 countries](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip) | 5.1.1 | Surrounding territories |
| [Lakes](https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_lakes.zip) | 5.0.0 | Major inland waters, including the Great Lakes |

## Rebuild locally

The application ships with the generated file. For a rebuild, place the three
ZIPs in `private/cartography/` under their original names. The script runs
offline with GDAL's `ogr2ogr` command and Shapely. The tested versions were
GDAL 3.13.3 and Shapely 2.2.0 with GEOS 3.14.1.

With Shapely in the local uv cache, run this command from the project root.

```sh
uv --offline run --with shapely==2.2.0 python -B tools/boundaries.py
```

The script groups UK subdivisions by Natural Earth's `geonunit`, dissolves
internal borders and aligns the remaining edges with neighbouring countries.
Simplification operates on the shared land coverage. The tolerance is 0.035°
for the continental US view, 0.012° for the UK and 0.006° for Hawaii.
Coordinates are WGS 84 longitude and latitude, rounded to four decimal
places. Each feature contains closed exterior and interior rings. Use the
SVG `evenodd` fill rule and draw lakes over land.

The US layer covers the contiguous states, DC and the main Hawaiian islands.
The UK layer covers England, Northern Ireland, Scotland and Wales, including
Shetland. Surrounding countries and lakes are clipped to the view extents.
Small islands, minor waters and distant Hawaiian atolls are omitted.

## Interpretation

These outlines provide regional context. A marker can appear across a
boundary because of coastline generalisation, approximate coordinates or
a discrepancy in the recorded region. Check the original records and
site boundary before changing an assignment. The geometry generator
never reads site coordinates, operational records or analyst reviews.
