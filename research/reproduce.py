"""verify the paper's aggregate inputs first, then print the central exhibits."""

import json
from hashlib import sha256
from math import isclose
from pathlib import Path

from verify import require, unique, verify

ROOT = Path(__file__).resolve().parent


# the paper fixes one snapshot. verify.py also accepts other compatible disclosures.
FINGERPRINTS = {
    "evidence.json": "6263dc93ba252df2de2ae5672ea105bf95c83d193a870756ebcec57d638a118c",
    "supplement.json": "b394dd7cf5fefeba19c1bf90fe8e083eaeea1bfafd6b243685517a6f401670f7",
}


def read_reviewed(name):
    payload = (ROOT / name).read_bytes()
    require(
        sha256(payload).hexdigest() == FINGERPRINTS[name],
        f"{name} differs from the version used in the paper",
    )
    return json.loads(payload, object_pairs_hook=unique)


def load():
    core, extra = read_reviewed("evidence.json"), read_reviewed("supplement.json")
    messages = verify(core)
    for i, row in enumerate(extra["access"]):
        y, m = core["years"][i // 2], ["US", "UK"][i % 2]
        g = y[m]
        distance = y["robustness"][-1]
        require(distance["matching"] == "distance", "wrong rule")
        require((row["market"], row["year"]) == (m, y["year"]), "access order")
        for a, b in (("eligible", "eligible"), ("matched", "supported"), ("candidates", "prePeer")):
            require(row[a] == g[b], "inconsistent selection stages")
        require(row["distance"] == distance[m]["supported"], "distance disagreement")
        require(
            0
            <= row["sparseCandidates"]
            <= row["unsupportedCandidates"]
            == g["prePeer"] - g["preSupported"],
            "pre-peer counts disagree",
        )
        if m == "US":
            for single in ("ba", "mounting"):
                require(row["matched"] <= row[single] <= row["distance"], "matching order")
        n, d, s = row["eligible"], row["distance"], row["matched"]
        require(isclose(100 * (s / n) * (g["priority"] / s), g["allPct"]), "rate identity")
        messages.append(
            f"{row['year']} {m}: {n - d} too sparse + {d - s} removed by matching + {s} supported = {n}"
        )
    require(len(extra["access"]) == 4, "access panels")
    audit = extra["audit"]
    for m, groups in audit["markets"].items():
        require(m in ("US", "UK"), "market")
        for label in ("priority", "sunlight", "calendar", "controls", "all"):
            a, r = groups[label], core["rehearsal"]["markets"][m][label]
            require(
                (a["selected"], a["unknown"], a["repeats"])
                == (r["selected"], r["unknown"], r["positive"]),
                "replay counts",
            )
            require(
                0 <= a["strict"] <= a["repeats"]
                and max(a["zeroRepeats"], a["negativeRepeats"])
                <= a["repeats"] - a["strict"]
                <= a["zeroRepeats"] + a["negativeRepeats"],
                "positive-only check",
            )
        require(
            groups["sunlight"] == groups["calendar"]
            and groups["samePicks"] == groups["calendar"]["selected"],
            "simple rank overlap",
        )
        messages.append(
            f"{m} positive-only repeats: {groups['priority']['strict']} priority, "
            f"{groups['calendar']['strict']} for each simple rule"
        )
    t = audit["timing"]
    require(
        max(t["lateRego"], t["lateRo"]) <= t["lateEither"] <= t["lateRego"] + t["lateRo"],
        "release date overlap",
    )
    for i, row in enumerate(extra["benchmark"]):
        y, m = core["years"][i // 2], ["US", "UK"][i % 2]
        require(
            (row["year"], row["market"], row["sites"], row["cells"])
            == (y["year"], m, y[m]["eligible"], y[m]["cells"]),
            "benchmark cohort",
        )
    return core, extra, messages


def worked_case():
    # independent one-site, two-window example. all numbers are invented.
    sale = 8 * (100 - 75) * 0.5 * 0.8
    contribution = sale * (50 + 2 - 5 - 7)
    npv = -2000 + (contribution - 200) / 1.1 + (0.95 * contribution - 200) / 1.1**2
    once = -2000 + (contribution - 200) / 1.1 - 200 / 1.1**2
    rate = (2000 + 200 / 1.1 + 200 / 1.1**2) / (sale / 1.1 + 0.95 * sale / 1.1**2) + 5 + 7 - 2
    return sale, npv, once, rate


if __name__ == "__main__":
    try:
        _, _, checks = load()
    except (ValueError, OSError) as exc:
        raise SystemExit(f"Audit stopped. {exc}") from exc
    print(*checks, sep="\n")
    sold, repeated, once, price = worked_case()
    print(
        f"Example: {sold:.0f} MWh, repeated NPV {repeated:.2f}, "
        f"once {once:.2f}, break-even {price:.2f}/MWh"
    )
    for name, digest in FINGERPRINTS.items():
        print(digest, name)
