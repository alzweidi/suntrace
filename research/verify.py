"""replay the anonymous disclosure with the python standard library alone."""

import argparse
import json
import math
from pathlib import Path
import random
import sys

DEFAULT = Path(__file__).resolve().with_name("evidence.json")
MARKETS = ("US", "UK")
BASE = (5, 75, 100, "standard")
RULES = {(n, r, r + 25, "standard") for n in (3, 5, 7) for r in (50, 75, 100)}
RULES.add((5, 75, 100, "distance"))
FIXED = "eligible signals flagsRejected tempRejected tempMissing prePeer cells".split()
COUNTS = (
    FIXED
    + (
        "preSupported supported unsupported wideSupported nearSupported missing "
        "missingBoth missingOne failed partialFail priority priorityCells"
    ).split()
)
RATES = "coveragePct allPct supportedPct lowPct highPct".split()
CELLS = ["cellCounts", "reselectionChanges"]
DRAWS = 5000


def require(ok, message):
    if not ok:
        raise ValueError(message)


def fields(row, names):
    require(type(row) is dict and row.keys() == set(names), "missing or unexpected fields")


def integers(values, signed=False):
    require(all(type(n) is int and (signed or n >= 0) for n in values), "invalid count")


def check_values(row, expected):
    for key, value in expected.items():
        x = row[key]
        if type(value) is list:
            require(type(x) is list and len(x) == len(value), f"bad interval in {key}")
            check_values(dict(enumerate(x)), dict(enumerate(value)))
        elif type(value) is float:
            require(
                type(x) in (int, float) and math.isclose(x, value, abs_tol=1e-9, rel_tol=0),
                f"incorrect {key}, expected {value}",
            )
        else:
            require(type(x) is type(value) and x == value, f"incorrect {key}, expected {value}")


def group(g, baseline):
    fields(g, COUNTS + RATES + (CELLS if baseline else []))
    integers(g[k] for k in COUNTS)
    e, s, p = g["eligible"], g["supported"], g["priority"]
    near, far = g["nearSupported"], g["wideSupported"]
    require(0 < s <= min(near, far) and near + far - s <= e, "inconsistent peer coverage")
    require(g["signals"] <= e and g["preSupported"] <= s, "too many candidates")
    require(g["partialFail"] <= g["failed"], "too many partial failures")
    require(g["missingOne"] + g["partialFail"] <= near + far - 2 * s, "one-test count too large")
    require(g["missingBoth"] <= e - near - far + s, "zero-test count too large")
    require(
        0 < g["cells"] <= e
        and g["priorityCells"] <= min(g["cells"], p)
        and bool(g["priorityCells"]) == bool(p),
        "invalid cell count",
    )
    check_values(
        g,
        dict(
            unsupported=e - s,
            signals=g["prePeer"] + g["tempRejected"] + g["flagsRejected"] + g["tempMissing"],
            prePeer=p + g["failed"] + g["missing"],
            preSupported=p + g["failed"] - g["partialFail"],
            missing=g["missingOne"] + g["missingBoth"],
            coveragePct=100 * s / e,
            allPct=100 * p / e,
            supportedPct=100 * p / s,
            lowPct=100 * p / e,
            highPct=100 * (p + g["missing"]) / e,
        ),
    )
    if baseline:
        rows = g["cellCounts"]
        changes = g["reselectionChanges"]
        require(
            type(rows) is list
            and type(changes) is list
            and len(rows) == len(changes) == g["cells"],
            "misaligned cells",
        )
        ordered = []
        for r, c in zip(rows, changes):
            require(
                type(r) is list and type(c) is list and len(r) == 3 and len(c) == 2,
                "invalid cell format",
            )
            integers(r)
            integers(c, signed=True)
            require(0 < r[0] and r[2] <= r[1] <= r[0], "inconsistent cell counts")
            ordered.append(r + c)
        require(ordered == sorted(ordered), "unexpected cell ordering")
        require(tuple(map(sum, zip(*rows))) == (e, s, p), "cell totals disagree")
        check_values(g, dict(priorityCells=sum(r[2] > 0 for r in rows)))
    return e, s, p


def contrast(us, uk):
    if not us[1] or not uk[1]:
        return None
    return tuple(100 * (us[2] / us[i] - uk[2] / uk[i]) for i in (0, 1))


def comparison(row, baseline=False):
    fields(
        row,
        [
            "US",
            "UK",
            "minimum",
            "nearKm",
            "farKm",
            "matching",
            "allDelta",
            "supportedDelta",
            "boundsDelta",
            "reversal",
        ]
        + (["year", "robustness", "influence", "bootstrap"] if baseline else []),
    )
    integers([row["minimum"], row["nearKm"], row["farKm"]])
    rule = (row["minimum"], row["nearKm"], row["farKm"], row["matching"])
    require(rule in RULES and (not baseline or rule == BASE), "unexpected comparison rule")
    us, uk = row["US"], row["UK"]
    all_gap, supported = contrast(group(us, baseline), group(uk, baseline))
    check_values(
        row,
        dict(
            allDelta=all_gap,
            supportedDelta=supported,
            reversal=all_gap < 0 < supported,
            boundsDelta=[us["lowPct"] - uk["highPct"], us["highPct"] - uk["lowPct"]],
        ),
    )
    return rule


def rules(year):
    comparison(year, True)
    variants = year["robustness"]
    require(type(variants) is list and len(variants) == len(RULES), "incomplete rule grid")
    seen = set()
    for r in variants:
        rule = comparison(r)
        seen.add(rule)
        for m in MARKETS:
            fixed = COUNTS if rule == BASE else FIXED
            check_values(r[m], {k: year[m][k] for k in fixed})
    require(seen == RULES, "duplicate rule in grid")


def deletions(year, reselect):
    totals = [[year[m][k] for k in ("eligible", "supported", "priority")] for m in MARKETS]
    for index, m in enumerate(MARKETS):
        e, s, p = totals[index]
        for (a, b, c), (ds, dp) in zip(year[m]["cellCounts"], year[m]["reselectionChanges"]):
            retained = totals.copy()
            retained[index] = [e - a, s - b + ds * reselect, p - c + dp * reselect]
            eligible, supported, priority = retained[index]
            require(0 <= priority <= supported <= eligible, "impossible retained counts")
            yield contrast(*retained)


def draws(year, seed):
    rng = random.Random(seed)

    def sample(rows):
        e = s = p = 0
        n = len(rows)
        for _ in range(n):
            a, b, c = rows[int(rng.random() * n)]
            e += a
            s += b
            p += c
        return e, s, p

    for _ in range(DRAWS):
        yield contrast(sample(year["US"]["cellCounts"]), sample(year["UK"]["cellCounts"]))


def replay(summary, pairs, **parameters):
    required = ["valid", "reversals", "allDelta", "supportedDelta"]
    fields(summary, required + list(parameters))
    check_values(summary, parameters)
    valid = [pair for pair in pairs if pair is not None]
    n = len(valid)
    check_values(summary, dict(valid=n, reversals=sum(a < 0 < b for a, b in valid)))
    # nearest rank, one-based ceil(p * n), expressed using integer arithmetic.
    lo, hi = ((n - 1) // 40, (39 * n - 1) // 40) if "draws" in parameters else (0, n - 1)
    for index, key in enumerate(("allDelta", "supportedDelta")):
        values = sorted(pair[index] for pair in valid)
        check_values(summary, {key: [values[lo], values[hi]] if n else [None, None]})
    return f"{summary['reversals']}/{n}"


def overlap(rows, years):
    fields(rows, MARKETS)
    for m, d in rows.items():
        fields(
            d,
            (
                "eligibleBoth eligible2025Only eligible2026Only supportedBoth priorityBoth "
                "sharedEligiblePriority2025 sharedEligiblePriority2026 "
                "sharedSupportedPriority2025 sharedSupportedPriority2026"
            ).split(),
        )
        integers(d.values())
        e, s, p = d["eligibleBoth"], d["supportedBoth"], d["priorityBoth"]
        require(p <= s <= e, "invalid shared counts")
        single_support = 0
        for y in years:
            g = y[m]
            year = y["year"]
            only = d[f"eligible{year}Only"]
            common = d[f"sharedEligiblePriority{year}"]
            supported = d[f"sharedSupportedPriority{year}"]
            require(e + only == g["eligible"] and s <= g["supported"], "invalid year overlap")
            # each site supported in just one year uses one of the e - s places.
            single_support += max(common - supported, g["supported"] - s - only)
            require(
                p <= supported <= min(common, s)
                and common <= min(g["priority"], e)
                and g["priority"] - supported <= g["supported"] - s
                and g["priority"] - common <= only,
                "invalid priority overlap",
            )
        require(single_support <= e - s, "too few sites with shared support")
        require(
            d["sharedSupportedPriority2025"] + d["sharedSupportedPriority2026"] - p <= s,
            "too many distinct priorities in overlap",
        )


def rehearsal(data, screen):
    fields(data, ["design", "training", "screen", "target", "markets"])
    check_values(
        data, dict(design="retrospective", training=[2022, 2023, 2024], screen=2025, target=2026)
    )
    fields(data["markets"], MARKETS)
    findings = []
    for m in MARKETS:
        groups = data["markets"][m]
        n = screen[m]["priority"]
        fields(groups, ["priority", "sunlight", "calendar", "controls", "all", "differences"])
        for method in ("priority", "sunlight", "calendar", "controls", "all"):
            r = groups[method]
            counts = ["selected", "usable", "positive", "negative", "unknown"]
            fields(r, counts + ["ratePct", "lowPct", "highPct"])
            integers(r[k] for k in counts)
            total = screen[m]["eligible"] if method == "all" else n
            usable = r["positive"] + r["negative"]
            require(0 < usable <= total, "invalid usable rehearsal count")
            check_values(
                r,
                dict(
                    selected=total,
                    usable=usable,
                    unknown=total - usable,
                    ratePct=100 * r["positive"] / usable,
                    lowPct=100 * r["positive"] / total,
                    highPct=100 * (total - r["negative"]) / total,
                ),
            )
            require(
                all(r[k] <= groups["all"][k] for k in ("positive", "negative", "unknown")),
                "rehearsal subgroup too large",
            )
        fields(groups["differences"], ["sunlight", "calendar"])
        a = groups["priority"]
        for method, d in groups["differences"].items():
            b = groups[method]
            fields(d, ["overlap", "lowPp", "highPp"])
            shared = d["overlap"]
            integers([shared])
            # shared unknown outcomes cancel. these margins pin down their number.
            minimum = max(
                0, shared - min(a["positive"], b["positive"]) - min(a["negative"], b["negative"])
            )
            maximum = min(shared, a["unknown"], b["unknown"])
            require(minimum == maximum, "shared unknown count is impossible or ambiguous")
            delta = a["positive"] - b["positive"]
            check_values(
                d,
                dict(
                    lowPp=100 * (delta - b["unknown"] + minimum) / n,
                    highPp=100 * (delta + a["unknown"] - minimum) / n,
                ),
            )
        findings.append(
            f"{m} rehearsal · {a['positive']}/{a['usable']} positives among usable priorities, "
            f"{a['unknown']} unknown. Both paired bounds match."
        )
    return findings


def verify(data):
    fields(data, ["years", "overlap"] + (["rehearsal"] if "rehearsal" in data else []))
    years = data["years"]
    require(type(years) is list and len(years) == 2, "expected two annual samples")
    for year, y in enumerate(years, 2025):
        rules(y)
        check_values(y, {"year": year})
    overlap(data["overlap"], years)
    findings = []
    for y in years:
        year = y["year"]
        for m in MARKETS:
            g = y[m]
            findings.append(
                f"{year} {m} · Priority share {g['priority']}/{g['eligible']} eligible "
                f"({g['allPct']:.2f}%), {g['priority']}/{g['supported']} supported ({g['supportedPct']:.2f}%). "
                f"Eligible bounds {g['lowPct']:.2f} to {g['highPct']:.2f}%."
            )
        hits = sum(r["reversal"] for r in y["robustness"])
        findings.append(
            f"{year} · US minus UK {y['allDelta']:+.2f} points overall, "
            f"{y['supportedDelta']:+.2f} points with support. Reversal under {hits}/{len(RULES)} rules."
        )
        fields(y["influence"], ["frozen", "reselected"])
        for mode in ("frozen", "reselected"):
            count = sum(y[m]["cells"] for m in MARKETS)
            result = replay(y["influence"][mode], deletions(y, mode == "reselected"), trials=count)
            findings.append(f"{year} · {result} reversals after single cell deletions ({mode}).")
        seed = 20261219 + year
        result = replay(y["bootstrap"], draws(y, seed), seed=seed, draws=DRAWS)
        findings.append(
            f"{year} · {result} reversals with resampled cells. Both percentile ranges match."
        )
    findings.append("Cross-year counts satisfy overlap constraints.")
    if "rehearsal" in data:
        findings.extend(rehearsal(data["rehearsal"], years[0]))
    return findings


def unique(pairs):
    row = dict(pairs)
    require(len(row) == len(pairs), "duplicate JSON field")
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, nargs="?", default=DEFAULT)
    args = parser.parse_args()
    try:
        data = json.loads(args.file.read_text(encoding="utf-8"), object_pairs_hook=unique)
        findings = verify(data)
    except (OSError, ValueError, TypeError, KeyError, ArithmeticError) as error:
        print(f"Audit failed. {error}", file=sys.stderr)
        return 1
    print(*findings, sep="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
