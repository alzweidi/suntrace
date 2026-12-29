"""offline reconstruction. no check file participates in estimation or screening."""

import csv
import math
from calendar import monthrange
from decimal import Decimal
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
CASES = ()
CURRENCY = {"US": "USD", "UK": "GBP"}


def read(path):
    with (ROOT / path).open(encoding="utf-8-sig", newline="") as handle:
        yield from csv.DictReader(handle)


def index(path, *columns):
    result = {}
    for row in read(path):
        key = tuple(row[c] for c in columns)
        if len(key) == 1:
            key = key[0]
        if key in result:
            raise ValueError(f"Duplicate key in {path}: {key}")
        result[key] = row
    return result


def number(value):
    if value is None or not str(value).strip():
        return None
    n = float(value)
    return n if math.isfinite(n) else None


def days(month):
    return monthrange(*map(int, month.split("-")))[1]


def shortfall(observed, expected):
    return 100 * (expected - observed) / expected if expected and expected > 0 else None


def estimate(now, past):
    """all sunlight fields are monthly totals. day scaling only applies to calendar."""
    ratios = [p["observed"] / p["ghi"] for p in past]
    expected = median(ratios) * now["ghi"]
    calendar = median(p["observed"] / p["days"] for p in past) * now["days"]
    stress = None
    if all(p["temp"] is not None for p in [now, *past]):
        stress = now["ghi"] * median(
            r * (1 - 0.004 * (now["temp"] - p["temp"])) for r, p in zip(ratios, past)
        )
    return dict(
        now,
        history=past,
        expected=expected,
        calendar=calendar,
        stress=stress,
        low=min(ratios) * now["ghi"],
        high=max(ratios) * now["ghi"],
        gap=expected - now["observed"],
        pct=shortfall(now["observed"], expected),
    )


def passes_screen(pct, count, period=20, months=6):
    return pct >= period and count >= months


def is_priority(total, local, tight, period=20, months=6):
    """reapply all three period stress tests when exploring alternative cutoffs."""
    return (
        passes_screen(total["pct"], total["count"], period, months)
        and not total["flags"]
        and local is not None
        and tight is not None
        and total["tempPct"] is not None
        and min(local["pct"], tight["pct"], total["tempPct"]) >= period
    )


def assess(months, market):
    observed = sum(m["observed"] for m in months)
    expected = sum(m["expected"] for m in months)
    seasonal = sum(m["calendar"] for m in months)
    temp = (
        sum(m["stress"] for m in months) if all(m["stress"] is not None for m in months) else None
    )
    low_count = sum(m["pct"] >= 15 for m in months)
    pct = shortfall(observed, expected)
    signal = passes_screen(pct, low_count)
    flags = []
    if any(m["observed"] <= 0 for m in months):
        flags.append("nonpositive")
    ro = ro_diff = None
    if market == "UK":
        if all(m["ro"] is not None for m in months) and observed > 0:
            ro = sum(m["ro"] for m in months)
            ro_diff = 100 * (ro - observed) / observed
            if abs(ro_diff) > 5:
                flags.append("disagreement")
        else:
            flags.append("incomplete_ro")
    return dict(
        observed=observed,
        expected=expected,
        calendar=seasonal,
        gap=expected - observed,
        pct=pct,
        count=low_count,
        signal=signal,
        flags=flags,
        canPrice=signal and not flags,
        stress=temp,
        tempPct=shortfall(observed, temp),
        ro=ro,
        roDiff=ro_diff,
        low=sum(m["low"] for m in months),
        high=sum(m["high"] for m in months),
    )


def distance(a, b):
    y1, x1, y2, x2 = map(math.radians, map(float, [a["lat"], a["lon"], b["lat"], b["lon"]]))
    d = math.sin((y2 - y1) / 2) ** 2 + math.cos(y1) * math.cos(y2) * math.sin((x2 - x1) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(d)))


def local_test(months, peers):
    if len(peers) < 5:
        return None
    adjusted = [m["expected"] * median(p["ratios"][i] for p in peers) for i, m in enumerate(months)]
    if sum(adjusted) <= 0:
        return None
    return dict(
        months=adjusted,
        expected=sum(adjusted),
        pct=shortfall(sum(m["observed"] for m in months), sum(adjusted)),
    )


def cert_ok(record, scheme, amount):
    return bool(
        record
        and record["scheme"] == scheme
        and record["status"] == "usable"
        and int(record["rows_used"] or 0) > 0
        and amount is not None
        and number(record["certified_mwh"]) == amount
    )


class Snapshot:
    def __init__(self):
        def prepared(name, *cols):
            return index(f"data/prepared/{name}.csv", *cols)

        self.sites = prepared("us_plants", "key")
        self.sites.update(
            {k: s for k, s in prepared("uk_stations", "key").items() if s["scheme"] == "REGO"}
        )
        self.inventory = prepared("us_plant_years", "key", "year")
        self.panel = prepared("site_months", "key", "month")
        self.weather = prepared("weather_months", "weather_cell", "month")
        self.certs = prepared("uk_certified_months", "key", "month")
        self.pairs = index("data/reference/uk_scheme_pairs.csv", "rego_key")
        self.rates = index("data/reference/scenario_rates.csv", "market")
        self.references = list(read("data/reference/case_rate_inputs.csv"))
        if any(k not in self.sites for k, _ in self.panel):
            raise ValueError("Observation without a primary site")

    def identity_check(self, key, year):
        site = self.sites[key]
        if key.startswith("UK-"):
            if site["location_basis"] not in {"postcode", "repd_reviewed"}:
                return "verify_location"
            if not site["commissioned"] or int(site["commissioned"][:4]) >= year - 3:
                return "vintage_or_status"
            if (number(site["tic_mw"]) or 0) < 5:
                return "below_5_mw"
            return None
        years = [self.inventory.get((key, str(y))) for y in range(year - 3, year + 1)]
        if any(not r or number(r["mw"]) is None for r in years):
            return "missing_inventory"
        capacity = Decimal(str(years[-1]["mw"]))
        if capacity < 5:
            return "below_5_mw"
        if any(r["other_or_storage"] == "1" for r in years):
            return "mixed_or_storage"
        if any(
            r["statuses"] != "OP" or not r["latest_start"] or int(r["latest_start"]) >= year - 3
            for r in years
        ):
            return "vintage_or_status"
        if any(abs(Decimal(str(r["mw"])) - capacity) > Decimal("0.001") for r in years):
            return "capacity_change"
        kinds = {r["technology"] for r in years if r["year"] != "2026"}
        if len(kinds) != 1 or not kinds <= {"tracker", "fixed"}:
            return "ambiguous_technology"
        if any(r["frequency"] != ("M_prelim" if r["year"] == "2026" else "M") for r in years):
            return "reporting_frequency"
        return None

    def observation(self, key, month):
        row = self.panel.get((key, month))
        if not row:
            return None, "incomplete_observations"
        weather = self.weather.get((row["weather_cell"], month))
        ghi = number(row["ghi_kwh_m2"])
        if (
            not weather
            or row["weather_status"] != "ok"
            or weather["weather_status"] != "ok"
            or not ghi
            or ghi <= 0
            or number(weather["ghi_kwh_m2"]) != ghi
        ):
            return None, "weather_missing"
        observed = number(row["observed_mwh"])
        if observed is None or row["observation_status"] == "missing":
            return None, "incomplete_observations"
        ro = issue = batches = None
        if key.startswith("UK-"):
            cert = self.certs.get((key, month))
            if (
                row["basis"] != "REGO_certified"
                or row["observation_status"] != "usable"
                or row["frequency"] != "single_month"
                or not cert_ok(cert, "REGO", observed)
            ):
                return None, "certificate_coverage"
            issue, batches = cert["last_issue"], int(cert["rows_used"])
            ro_key = row["ro_check_key"]
            candidate = number(row["ro_check_mwh"])
            if (
                ro_key
                and self.pairs.get(key, {}).get("ro_key") == ro_key
                and cert_ok(self.certs.get((ro_key, month)), "RO", candidate)
            ):
                ro = candidate
        elif row["basis"] != "net_generation":
            return None, "measurement_basis"
        capacity = number(row["capacity_mw"])
        if not capacity or observed > 1.02 * capacity * 24 * days(month):
            return None, "above_capacity"
        temp = number(row["t2m_c"])
        return (
            dict(
                month=month,
                observed=observed,
                ghi=ghi,
                days=days(month),
                temp=None if temp == -999 else temp,
                ro=ro,
                issue=issue,
                batches=batches,
                status=row["observation_status"],
                frequency=row["frequency"],
            ),
            None,
        )

    def evaluate(self, key, year):
        reason = self.identity_check(key, year)
        if reason:
            return dict(reason=reason)
        rows = {}
        for y in range(year - 3, year + 1):
            for m in range(1, 9):
                month = f"{y}-{m:02}"
                row, reason = self.observation(key, month)
                if reason:
                    return dict(reason=reason, month=month)
                rows[y, m] = row
        for (y, _), row in rows.items():
            if y < year and row["observed"] <= 0:
                return dict(reason="nonpositive_history", month=row["month"])
        months = [
            estimate(rows[year, m], [rows[y, m] for y in range(year - 3, year)])
            for m in range(1, 9)
        ]
        return dict(reason="included", months=months, total=assess(months, key[:2]))

    def compare(self, key, cohort):
        site = self.sites[key]
        fields = ["country"] if key.startswith("UK-") else ["ba", "kind_2025"]
        candidates = []
        for other in cohort:
            peer = self.sites[other]
            if other == key or key[:2] != other[:2] or any(site[f] != peer[f] for f in fields):
                continue
            km = distance(site, peer)
            if 0.5 < km <= 100:
                candidates.append((km, other))
        peers = []
        for km, other in sorted(candidates)[:12]:
            ratios = [m["observed"] / m["expected"] for m in cohort[other]["months"]]
            peers.append(dict(key=other, km=km, ratios=ratios))
        nearby = [p for p in peers if p["km"] <= 75]
        result = cohort[key]
        wide = local_test(result["months"], peers)
        tight = local_test(result["months"], nearby)
        total = result["total"]
        result.update(
            peers=peers,
            local=wide,
            tight=tight,
            priority=is_priority(total, wide, tight),
        )

    def screen(self, year):
        results = {k: self.evaluate(k, year) for k in self.sites}
        cohort = {k: r for k, r in results.items() if r["reason"] == "included"}
        for k in cohort:
            self.compare(k, cohort)
        return results, cohort

    def price_inputs(self, key, months):
        market = key[:2]
        generic = self.rates[market]
        refs = [r for r in self.references if r["key"] == key]
        if any(r["currency"] != CURRENCY[market] for r in [generic, *refs]):
            raise ValueError("Price currency does not match the site")
        rates = []
        if refs:
            for m in months:
                match = [r for r in refs if r["period_start"] <= m["month"] <= r["period_end"]]
                if len(match) != 1:
                    return None
                rates.append(float(match[0]["per_mwh"]))
        return dict(
            currency=generic["currency"],
            reference=rates or None,
            presets=[float(generic[f"{p}_per_mwh"]) for p in ("low", "base", "high")],
        )


def wape(rows, field):
    """weighted absolute percentage error across site-period totals."""
    observed = sum(row["observed"] for row in rows)
    if observed <= 0 or any(row[field] is None for row in rows):
        return None
    return 100 * sum(abs(row["observed"] - row[field]) for row in rows) / observed


def validation(cohort):
    summary = {}
    for market in CURRENCY:
        rows = [r["total"] for k, r in cohort.items() if k[:2] == market]
        if not rows:
            continue

        summary[market] = dict(
            sites=len(rows),
            calendar=wape(rows, "calendar"),
            sunlight=wape(rows, "expected"),
            signals=sum(t["signal"] for t in rows),
        )
    return summary
