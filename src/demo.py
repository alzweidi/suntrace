"""deterministic portfolio examples. all site, weather, energy and price inputs are invented."""

from .catalog import Catalog
from .model import Snapshot, days

FEATURED = ("US-DEMO-01", "UK-DEMO-01", "US-DEMO-02")

NAMES = {
    "US": (
        "Copper Finch",
        "Juniper Wash",
        "Amber Rim",
        "Slate Pass",
        "Sundial",
        "Porcelain Ridge",
        "Sage Creek",
        "Tall Mesa",
        "Painted Rim",
        "Cinder Bench",
        "Saltbush Flats",
    ),
    "UK": (
        "Willow Reach",
        "Bramble Field",
        "Silverbell",
        "Lark Beck",
        "Hazel Down",
        "Kingfisher Bank",
        "Thyme Hill",
        "Mallow Green",
        "Heather Lane",
    ),
}
# invented map positions in arizona, wales and england, in site number order.
# the 75 km and 100 km comparisons use these same locations.
COORDINATES = {
    "US": [
        (33.2, -111.68),
        (33.26, -111.58),
        (33.39, -111.74),
        (33.37, -111.98),
        (33.52, -111.4),
        (33.53, -112.13),
        (33.78, -111.51),
        (33.9, -111.69),
        (33.97, -111.96),
        (34.42, -113.68),
        (34.66, -113.54),
    ],
    "UK": [
        (51.97, -3.62),
        (52.06, -3.55),
        (52.11, -3.39),
        (52.1, -4.06),
        (52.32, -3.3),
        (52.4, -4.03),
        (52.57, -3.54),
        (52.65, -3.91),
        (52.44, -2.57),
    ],
}
DAILY_SUN = {
    "US": (3.4, 4.6, 5.8, 6.5, 7.4, 7.9, 7.6, 6.8),
    "UK": (0.9, 1.6, 2.9, 3.7, 4.8, 5.3, 5.1, 4.3),
}
AIR_TEMP = {
    "US": (10, 13, 17, 20, 24, 30, 32, 30),
    "UK": (5, 6, 9, 11, 14, 16, 19, 17),
}


def _weather(market, year, month, cell):
    daily = DAILY_SUN[market][month - 1]
    # using the date keeps the weather the same each time the demo is built.
    daily *= 1 + (((year * 7 + month * 3) % 19) - 9) * 0.012
    temp = AIR_TEMP[market][month - 1] + ((year + month) % 7 - 3) * 0.5
    if cell == "DEMO_US_WEST":
        daily *= 1 + 0.02 * ((year + 2 * month) % 5 - 2)
        temp -= 2
    elif (market, year, month) == ("US", 2026, 3):
        daily *= 0.65  # a cloudy march affects the original arizona group.
    return daily, temp


def _response(key, year, month, n):
    if year == 2026:
        if key == "US-DEMO-01" and month >= 3:
            return 0.70  # six months at 70% of the usual sunlight response.
        if key == "UK-DEMO-01":
            return (0.73, 0.66, 0.71, 0.62, 0.76, 0.63, 0.71, 0.78)[month - 1]
        if key == "US-DEMO-02" and month >= 4:
            return 0.62 if month == 4 else 0
        if key == "US-DEMO-10":
            return 0.75
        if key == "US-DEMO-11":
            return 0.72
        if key == "UK-DEMO-02":
            return 0.74  # persistent shortfall with an incomplete ro series.
        if key == "UK-DEMO-09":
            return 1.08
    # the three historical responses have a median of 1 each month.
    # that makes the 30% drop easy to check, allowing for rounding.
    if key == "US-DEMO-01" and 2023 <= year <= 2025:
        return 1 + ((year + month) % 3 - 1) * 0.046
    return 1 + ((year * (n + 2) + month * n) % 13 - 6) * 0.009


def _certificate(scheme, amount, issued):
    return dict(
        scheme=scheme,
        certified_mwh=amount,
        status="usable" if amount else "pending",
        rows_used="1" if amount else "0",
        last_issue=issued if amount else "",
    )


class _SyntheticSnapshot(Snapshot):
    """build the input tables in memory, then use the ordinary screening pipeline."""

    def __init__(self):
        self.sites, self.panel, self.weather = {}, {}, {}
        self.inventory, self.certs, self.pairs = {}, {}, {}
        self.references = []
        self.rates = {
            "US": dict(currency="USD", low_per_mwh=25, base_per_mwh=40, high_per_mwh=60),
            "UK": dict(currency="GBP", low_per_mwh=35, base_per_mwh=60, high_per_mwh=90),
        }
        for market, names in NAMES.items():
            for n, name in enumerate(names, 1):
                self._site(market, n, name)

    def _site(self, market, n, name):
        key = f"{market}-DEMO-{n:02}"
        uk = market == "UK"
        ro_key = f"UK-DEMO-RO-{n:02}" if uk else ""
        cell = "DEMO_US_WEST" if key in ("US-DEMO-10", "US-DEMO-11") else f"DEMO_{market}"
        mw = 12 + (7 * n % 28) if uk else 38 + (17 * n % 68)
        start = 2014 + n % 7
        lat, lon = COORDINATES[market][n - 1]
        site = dict(key=key, name=f"Demo · {name}", weather_cell=cell, lat=lat, lon=lon)
        if uk:
            # a station across the border has no eligible same-nation match.
            site.update(
                country="England" if n == 9 else "Wales",
                scheme="REGO",
                tic_mw=str(mw),
                commissioned=f"{start}-04-01",
                location_basis="postcode",
            )
            self.pairs[key] = dict(ro_key=ro_key)
        else:
            site.update(state="AZ", nameplate_mw=str(mw), kind_2025="tracker", ba="DEMO")
        self.sites[key] = site

        for year in range(2022, 2027):
            capacity = mw - 10 if key == "US-DEMO-08" and year < 2026 else mw
            if not uk:
                self.inventory[key, str(year)] = dict(
                    year=str(year),
                    mw=str(capacity),
                    dc_mw=str(round(capacity * 1.24, 2)),
                    technology="tracker" if year < 2026 else "undisclosed",
                    statuses="OP",
                    latest_start=str(start),
                    other_or_storage="0",
                    frequency="M_prelim" if year == 2026 else "M",
                )

            for month in range(1, 9):
                date = f"{year}-{month:02}"
                daily, temp = _weather(market, year, month, cell)
                ghi = round(daily * days(date), 4)
                weather = dict(ghi_kwh_m2=str(ghi), weather_status="ok", t2m_c=str(temp))
                self.weather[cell, date] = weather
                yield_per_mw = ghi * (0.93 if uk else 1.07) * _response(key, year, month, n)
                if key == "US-DEMO-05" and year == 2026:
                    yield_per_mw = min(yield_per_mw, 165)  # simulated production cap.
                amount = round(capacity * yield_per_mw)
                observed = str(amount)
                ro = ""
                if uk:
                    issued = f"{year}-{month+1:02}-18"
                    ro = str(round(amount * 0.993, 2))
                    if key == "UK-DEMO-08" and date == "2026-06":
                        observed = ""  # ro cannot fill a gap in the rego series.
                    if key == "UK-DEMO-02" and date == "2026-08":
                        ro = ""
                    self.certs[key, date] = _certificate("REGO", observed, issued)
                    self.certs[ro_key, date] = _certificate("RO", ro, issued)
                self.panel[key, date] = dict(
                    key=key,
                    month=date,
                    market=market,
                    region=site["country"] if uk else site["state"],
                    observed_mwh=observed,
                    capacity_mw=str(capacity),
                    weather_cell=cell,
                    basis="REGO_certified" if uk else "net_generation",
                    frequency="single_month" if uk else self.inventory[key, str(year)]["frequency"],
                    observation_status=(
                        self.certs[key, date]["status"]
                        if uk
                        else ("positive" if amount else "zero")
                    ),
                    location_basis="postcode" if uk else "EIA_plant",
                    ro_check_key=ro_key,
                    ro_check_mwh=ro,
                    **weather,
                )


class DemoCatalog:
    """expose simulated data via the same interface as the local study."""

    def __init__(self):
        snapshot = _SyntheticSnapshot()
        self._catalog = Catalog(snapshot, checks={}, featured=FEATURED)
        self._sites = snapshot.sites

    def locations(self):
        points = {
            key: dict(lat=site["lat"], lon=site["lon"], basis="fictional")
            for key, site in self._sites.items()
        }
        return dict(points=points, audit=None)

    @staticmethod
    def _row(record):
        return dict(record, synthetic=True, locationBasis="fictional")

    def summary(self):
        return [self._row(row) for row in self._catalog.summary()]

    def detail(self, key):
        return self._row(self._catalog.detail(key))

    def report(self):
        report = self._catalog.report()
        return dict(report, synthetic=True, sites=[self._row(s) for s in report["sites"]])

    def metrics(self):
        return dict(self._catalog.metrics(), synthetic=True)
