"""aggregate diagnostics for the geographic selection step. run python3 -b -m src.selection."""

from collections import Counter
from itertools import islice
import json
from math import ceil
from random import Random
from statistics import median

from .model import distance

MARKETS = ("US", "UK")
BASE = (5, 75, 100, "standard")
RULES = [
    (n, near, far, "standard") for near, far in ((50, 75), (75, 100), (100, 125)) for n in (3, 5, 7)
] + [(5, 75, 100, "distance")]


def classify(total, near, wide):
    """first binding condition. a known rejection takes precedence over missing evidence."""
    if not total["signal"]:
        return "below"
    if total["flags"]:
        return "flagsRejected"
    if total["tempPct"] is None:
        return "tempMissing"
    if total["tempPct"] < 20:
        return "tempRejected"
    if any(v is not None and v < 20 for v in (near, wide)):
        return "failed"
    if near is None or wide is None:
        return "missing"
    return "priority"


def candidates(site, sites, market):
    """a distance-ordered pool deep enough to refill all twelve places after a deletion."""
    fields = ("ba", "kind_2025") if market == "US" else ("country",)
    edges = []
    for key, other in sites.items():
        if other is site:
            continue
        km = distance(site, other)
        if 0.5 < km <= 125:
            edges.append((km, key, all(site[f] == other[f] for f in fields)))
    return sorted(edges)


def nearest(edges, sites, radius, matching="standard", omit=None):
    eligible = (
        key
        for km, key, match in edges
        if km <= radius and (match or matching == "distance") and sites[key]["weather_cell"] != omit
    )
    return list(islice(eligible, 12))


def peer_pct(row, ratios, minimum):
    if len(ratios) < minimum:
        return None
    energy = sum(
        m["expected"] * median(values)
        for m, values in zip(row["months"], zip(*ratios, strict=True), strict=True)
    )
    if energy <= 0:
        return None
    return 100 * (energy - row["total"]["observed"]) / energy


class Population:
    """one year, one market. only the candidate pool changes in peer sensitivities."""

    def __init__(self, snapshot, cohort, market):
        self.rows = {k: r for k, r in cohort.items() if k[:2] == market}
        self.sites = {k: snapshot.sites[k] for k in self.rows}
        self.cells = {k: s["weather_cell"] for k, s in self.sites.items()}
        self.ratios = {
            k: [m["observed"] / m["expected"] for m in r["months"]] for k, r in self.rows.items()
        }
        self.edges = {k: candidates(s, self.sites, market) for k, s in self.sites.items()}
        self.baseline = {k: self.outcome(k, BASE) for k in self.rows}
        for k, r in self.rows.items():
            result = self.baseline[k]
            if (result["near"], result["wide"], result["priority"]) != (
                r["tight"] is not None,
                r["local"] is not None,
                r["priority"],
            ) or result["peers"] != [p["key"] for p in r["peers"]]:
                raise ValueError("Peer reconstruction disagrees with the baseline")
        self.supported = {k for k, r in self.baseline.items() if r["supported"]}
        self.priority = {k for k, r in self.baseline.items() if r["priority"]}

    def outcome(self, key, rule, omit=None):
        minimum, near, far, matching = rule
        edges = self.edges[key]
        peers = nearest(edges, self.sites, far, matching, omit)
        tighter = nearest(edges, self.sites, near, matching, omit)
        row = self.rows[key]

        def score(group):
            return peer_pct(row, [self.ratios[p] for p in group], minimum)

        wide = score(peers)
        tight = wide if peers == tighter else score(tighter)
        supported = wide is not None and tight is not None
        status = classify(row["total"], tight, wide)
        return dict(
            status=status,
            near=tight is not None,
            wide=wide is not None,
            supported=supported,
            priority=status == "priority",
            peers=peers,
        )

    def cell_counts(self):
        # a removed cell can only change a retained site's comparison if it supplied
        # a selected neighbour. refill from the full candidate list in those cases.
        grouped = {c: [0, 0, 0, 0, 0] for c in self.cells.values()}
        for key, result in self.baseline.items():
            cell = self.cells[key]
            grouped[cell][0] += 1
            grouped[cell][1] += result["supported"]
            grouped[cell][2] += result["priority"]
            for other in {self.cells[p] for p in result["peers"]} - {cell}:
                changed = self.outcome(key, BASE, omit=other)
                grouped[other][3] += changed["supported"] - result["supported"]
                grouped[other][4] += changed["priority"] - result["priority"]
        # sort on counts alone. no geographic codes, names, coordinates or site keys.
        ordered = sorted(grouped.values())
        return [r[:3] for r in ordered], [r[3:] for r in ordered]

    def summary(self, rule):
        results = self.baseline if rule == BASE else {k: self.outcome(k, rule) for k in self.rows}
        counts = Counter(r["status"] for r in results.values())
        n = len(results)
        available = sum(r["supported"] for r in results.values())
        pre = counts["priority"] + counts["failed"] + counts["missing"]
        partial = sum(r["status"] == "failed" and not r["supported"] for r in results.values())
        both = sum(
            r["status"] == "missing" and not (r["near"] or r["wide"]) for r in results.values()
        )
        passed = counts["priority"]
        return dict(
            eligible=n,
            signals=n - counts["below"],
            flagsRejected=counts["flagsRejected"],
            tempRejected=counts["tempRejected"],
            tempMissing=counts["tempMissing"],
            prePeer=pre,
            preSupported=pre - counts["missing"] - partial,
            supported=available,
            unsupported=n - available,
            wideSupported=sum(r["wide"] for r in results.values()),
            nearSupported=sum(r["near"] for r in results.values()),
            missing=counts["missing"],
            missingBoth=both,
            missingOne=counts["missing"] - both,
            failed=counts["failed"],
            partialFail=partial,
            priority=passed,
            cells=len(set(self.cells.values())),
            priorityCells=len({self.cells[k] for k, r in results.items() if r["priority"]}),
            coveragePct=rate(available, n),
            allPct=rate(passed, n),
            supportedPct=rate(passed, available),
            lowPct=rate(passed, n),
            highPct=rate(passed + counts["missing"], n),
        )


def rate(k, n):
    return 100 * k / n if n else None


def contrast(us, uk):
    """percentage-point differences computed from integer counts so exact ties stay ties."""

    def delta(i):
        return rate(us[2] * uk[i] - uk[2] * us[i], us[i] * uk[i])

    all_gap, supported_gap = delta(0), delta(1)
    reversed_order = None if supported_gap is None else all_gap < 0 < supported_gap
    return all_gap, supported_gap, reversed_order


def totals(group):
    return group["eligible"], group["supported"], group["priority"]


def comparison(populations, rule):
    groups = {m: populations[m].summary(rule) for m in MARKETS}
    us, uk = groups["US"], groups["UK"]
    all_gap, supported_gap, reversal = contrast(totals(us), totals(uk))
    return dict(
        minimum=rule[0],
        nearKm=rule[1],
        farKm=rule[2],
        matching=rule[3],
        **groups,
        allDelta=all_gap,
        supportedDelta=supported_gap,
        reversal=reversal,
        boundsDelta=[us["lowPct"] - uk["highPct"], us["highPct"] - uk["lowPct"]],
    )


def summarize_trials(trials, bootstrap=False):
    valid = [r for r in trials if r[2] is not None]

    def interval(i):
        if not valid:
            return [None, None]
        values = sorted(r[i] for r in valid)
        if bootstrap:
            return [values[ceil(p * len(values)) - 1] for p in (0.025, 0.975)]
        return [values[0], values[-1]]

    return dict(
        valid=len(valid),
        reversals=sum(r[2] for r in valid),
        allDelta=interval(0),
        supportedDelta=interval(1),
    )


def influence(row):
    """drop a single cell in one market. keep its counterpart unchanged."""
    output = {}
    for method in ("frozen", "reselected"):
        trials = []
        for market in MARKETS:
            group = row[market]
            for cell, change in zip(group["cellCounts"], group["reselectionChanges"], strict=True):
                counts = {m: totals(row[m]) for m in MARKETS}
                e, s, p = [a - b for a, b in zip(counts[market], cell)]
                if method == "reselected":
                    s += change[0]
                    p += change[1]
                counts[market] = (e, s, p)
                trials.append(contrast(counts["US"], counts["UK"]))
        output[method] = dict(trials=len(trials), **summarize_trials(trials))
    return output


def bootstrap(cells, seed, draws):
    """resample whole weather cells within market. keep peer outcomes fixed."""
    random = Random(seed)

    def sample(counts):
        rows = random.choices(counts, k=len(counts))
        return tuple(map(sum, zip(*rows)))

    trials = [contrast(sample(cells["US"]), sample(cells["UK"])) for _ in range(draws)]
    return dict(draws=draws, seed=seed, **summarize_trials(trials, bootstrap=True))


def overlap(earlier, later):
    common = earlier.rows.keys() & later.rows.keys()
    supported = earlier.supported & later.supported
    return dict(
        eligibleBoth=len(common),
        eligible2025Only=len(earlier.rows) - len(common),
        eligible2026Only=len(later.rows) - len(common),
        supportedBoth=len(supported),
        priorityBoth=len(earlier.priority & later.priority),
        sharedEligiblePriority2025=len(common & earlier.priority),
        sharedEligiblePriority2026=len(common & later.priority),
        sharedSupportedPriority2025=len(supported & earlier.priority),
        sharedSupportedPriority2026=len(supported & later.priority),
    )


def analyse(snapshot):
    years = []
    prior = {}
    for year in (2025, 2026):
        _, cohort = snapshot.screen(year)
        groups = {market: Population(snapshot, cohort, market) for market in MARKETS}
        row = dict(year=year, **comparison(groups, BASE))
        row["robustness"] = [comparison(groups, rule) for rule in RULES]
        for market in MARKETS:
            row[market]["cellCounts"], row[market]["reselectionChanges"] = groups[
                market
            ].cell_counts()
        row["influence"] = influence(row)
        row["bootstrap"] = bootstrap(
            {m: row[m]["cellCounts"] for m in MARKETS}, 20261219 + year, 5000
        )
        years.append(row)
        if year == 2025:
            prior = groups
    return dict(years=years, overlap={m: overlap(prior[m], groups[m]) for m in MARKETS})


if __name__ == "__main__":
    from .demo import _SyntheticSnapshot

    print(json.dumps(analyse(_SyntheticSnapshot()), indent=2, allow_nan=False))
