"""read-only, snapshot-scoped projections for the local investigation workspace."""

from decimal import Decimal
from statistics import median

from .model import (
    CASES,
    CURRENCY,
    Snapshot,
    index,
    is_priority,
    number,
    passes_screen,
    validation,
    wape,
)


def verify(month, record):
    """the independent recount gates case pricing, never the reconstructed series."""
    if not record:
        return None
    observed = number(record["raw_observed_mwh"])
    expected = number(record["recalculated_mwh"])
    if observed is None or expected is None:
        return None
    # spotcheck.py records 1 only after its raw-source assertions. require that
    # result and independently check both values, including the 0.01 boundary.
    delta = max(
        abs(Decimal(str(month[field])) - Decimal(str(value)))
        for field, value in (("observed", observed), ("expected", expected))
    )
    match = str(record.get("match")) == "1" and delta <= Decimal("0.01")
    return dict(observed=observed, expected=expected, delta=float(delta), match=match)


def _coverage(snapshot, key):
    """keep reported states separate from eligibility, including measured zeros."""
    for year in range(2023, 2027):
        for m in range(1, 9):
            month = f"{year}-{m:02}"
            row = snapshot.panel.get((key, month), {})
            yield dict(
                month=month,
                observed=number(row.get("observed_mwh")),
                status=row.get("observation_status", "missing"),
            )


def unresolved(result):
    """a missing peer result can change the decision only if every observed gate passes."""
    if not result.get("total"):
        return False
    local, tight = result.get("local"), result.get("tight")
    if local is not None and tight is not None:
        return False
    # test the upper bound. never change an actual score or assign priority.
    passing = {"pct": 20}
    return is_priority(result["total"], local or passing, tight or passing)


def _summary(snapshot, key, result, can_price):
    site = snapshot.sites[key]
    uk = key.startswith("UK-")
    if uk:
        commissioned = site["commissioned"][:4]
        location = site["location_basis"]
    else:
        commissioned = snapshot.inventory.get((key, "2026"), {}).get("latest_start")
        location = snapshot.panel.get((key, "2026-01"), {}).get("location_basis", "EIA_plant")
    readings = [r["observed"] for r in _coverage(snapshot, key)]
    missing, zeros = readings.count(None), readings.count(0)
    total = result.get("total", {})
    return dict(
        key=key,
        name=site["name"],
        market=key[:2],
        region=site["country"] if uk else site["state"],
        capacity=number(site["tic_mw"] if uk else site["nameplate_mw"]),
        age=2026 - int(commissioned) if commissioned else None,
        locationBasis=location,
        missing=missing,
        zeros=zeros,
        reason=result["reason"],
        month=result.get("month"),
        observed=total.get("observed"),
        expected=total.get("expected"),
        gap=total.get("gap"),
        pct=total.get("pct"),
        count=total.get("count"),
        priority=result.get("priority", False),
        signal=total.get("signal", False),
        unresolved=unresolved(result),
        flags=total.get("flags", []),
        canPrice=can_price,
        peerCount=len(result["peers"]) if total else None,
        localPct=result["local"]["pct"] if result.get("local") else None,
    )


def _verified_prices(snapshot, key, months, checks):
    """check evidence independently of the screen so other thresholds can reuse it."""
    rates = snapshot.price_inputs(key, months)
    if not rates:
        return None
    # a missed or mismatched check for a worked case must not silently become
    # an unchecked generic scenario. other qualifying leads have presets only.
    requires_check = (
        key in CASES[:2] or rates["reference"] or any((key, m["month"]) in checks for m in months)
    )
    if requires_check and not all(m["check"] and m["check"]["match"] for m in months):
        return None
    return rates


def _detail(snapshot, summary, result, previous, rates):
    key = summary["key"]
    detail = dict(summary, **result, cell=snapshot.sites[key]["weather_cell"], previous=previous)
    if "total" in result:
        detail["total"] = dict(result["total"], canPrice=summary["canPrice"])
    else:
        detail["coverage"] = list(_coverage(snapshot, key))
    if summary["market"] == "UK":
        detail["roKey"] = snapshot.pairs.get(key, {}).get("ro_key")
    else:
        # do not include operator names, addresses or source reconciliation rows.
        detail["inventory"] = [
            {field: row[field] for field in ("year", "mw", "dc_mw", "technology")}
            for year in range(2023, 2027)
            if (row := snapshot.inventory.get((key, str(year))))
        ]
    if rates:
        detail["pricing"] = rates
    return detail


def _errors(totals):
    observed = sum(t["observed"] for t in totals)
    return dict(
        sites=len(totals),
        calendar=wape(totals, "calendar"),
        sunlight=wape(totals, "expected"),
        bias=100 * sum(t["gap"] for t in totals) / observed if observed > 0 else None,
        median=median(abs(t["pct"]) for t in totals),
    )


def _peer_metrics(results):
    # matched samples for the local test. the full-cohort wapes cannot serve
    # as comparators because some sites have fewer than five neighbours.
    paired = [dict(r["total"], local=r["local"]["expected"]) for r in results if r["local"]]
    return dict(
        peerSites=len(paired),
        peerCalendar=wape(paired, "calendar"),
        peerSunlight=wape(paired, "expected"),
        peerTemp=wape(paired, "stress"),
        peerLocal=wape(paired, "local"),
    )


def _size(mw):
    if mw is None:
        return "Unknown"
    if mw < 10:
        return "<10 MW"
    if mw < 50:
        return "10–<50 MW"
    if mw < 100:
        return "50–<100 MW"
    return "≥100 MW"


def _groups(snapshot, key, year):
    site = snapshot.sites[key]
    if key.startswith("UK-"):
        return site["country"], _size(number(site["tic_mw"])), "Unreported"
    mw = snapshot.inventory[key, str(year)]["mw"]
    kind = {"fixed": "Fixed tilt", "tracker": "Single-axis tracking"}.get(
        site["kind_2025"], "Unreported"
    )
    return site["state"], _size(number(mw)), kind


def _metrics(snapshot, cohorts, blocked=frozenset()):
    scores, breakdown, thresholds = [], [], []
    for year, cohort in cohorts.items():
        for market in CURRENCY:
            group = {k: r for k, r in cohort.items() if k[:2] == market}
            if not group:
                continue
            results = group.values()
            totals = [r["total"] for r in results]
            scores.append(
                dict(
                    year=year,
                    market=market,
                    signals=sum(t["signal"] for t in totals),
                    priority=sum(r["priority"] for r in results),
                    **_errors(totals),
                    **_peer_metrics(results),
                )
            )
            segments = {}
            for key, r in group.items():
                for dimension, label in zip(
                    ("region", "size", "technology"), _groups(snapshot, key, year)
                ):
                    segments.setdefault((dimension, label), []).append(r["total"])
            for (dimension, label), values in sorted(segments.items()):
                breakdown.append(
                    dict(
                        year=year,
                        market=market,
                        dimension=dimension,
                        group=label,
                        **_errors(values),
                    )
                )
            if year == 2026:
                for period in (15, 20, 25):
                    for months in (4, 6, 8):
                        thresholds.append(
                            dict(
                                market=market,
                                period=period,
                                months=months,
                                signals=sum(
                                    passes_screen(t["pct"], t["count"], period, months)
                                    for t in totals
                                ),
                                priority=sum(
                                    is_priority(r["total"], r["local"], r["tight"], period, months)
                                    for key, r in group.items()
                                    if key not in blocked
                                ),
                            )
                        )
    return dict(validation=scores, breakdown=breakdown, thresholds=thresholds)


class Catalog:
    """build from primary inputs once. only the selected site's detail travels with a request."""

    def __init__(self, snapshot=None, checks=None, featured=CASES):
        snapshot = snapshot if snapshot is not None else Snapshot()
        _, past = snapshot.screen(2025)
        results, _ = snapshot.screen(2026)
        if checks is None:
            checks = index("checks/case_source_check.csv", "key", "month")
        current, blocked = {}, set()
        self._summary = []
        self._details = {}
        for key, result in results.items():
            rates = None
            if "months" in result:
                months = [
                    dict(m, check=verify(m, checks.get((key, m["month"]))))
                    for m in result["months"]
                ]
                inputs = _verified_prices(snapshot, key, months, checks)
                if inputs is None:
                    blocked.add(key)
                if result["total"]["canPrice"]:
                    rates = inputs
                result = dict(
                    result, months=months, priority=result["priority"] and rates is not None
                )
                current[key] = result
            row = _summary(snapshot, key, result, rates is not None)
            row["centralRate"] = rates["presets"][1] if rates else None
            self._summary.append(row)
            previous = past.get(key, {}).get("total")
            self._details[key] = _detail(snapshot, row, result, previous, rates)
        self._metrics = _metrics(snapshot, {2025: past, 2026: current}, blocked)
        self._report = dict(
            sites=[self.detail(key) for key in featured],
            past=validation(past),
            current=validation(current),
            priority=sum(r["priority"] for r in current.values()),
            septemberMissing=sum(
                month == "2026-09" and not row["ghi_kwh_m2"]
                for (_, month), row in snapshot.weather.items()
            ),
        )

    def report(self):
        return self._report

    def summary(self):
        return self._summary

    def detail(self, key):
        return self._details[key]

    def metrics(self):
        return self._metrics
