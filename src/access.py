"""separate the local density requirement from each matching rule, with no production inputs."""
import json
from .model import distance


def access_counts(site, edges, market):
    near = [other for km, other in edges if 0.5 < km <= 75]
    fields = [(), ("country",)] if market == "UK" else [
        (), ("ba",), ("kind_2025",), ("ba", "kind_2025")
    ]
    return [int(sum(all(site[f] == other[f] for f in group) for other in near) >= 5)
            for group in fields]


def audit_access(snapshot):
    result = []
    for year in (2025, 2026):
        _, rows = snapshot.screen(year)
        for market in ("US", "UK"):
            pool = {key: snapshot.sites[key] for key in rows if key.startswith(market + "-")}
            labels = (["distance", "ba", "mounting", "matched"] if market == "US"
                      else ["distance", "matched"])
            counts = dict.fromkeys(labels, 0)
            candidates = sparse = unsupported = 0
            for key, site in pool.items():
                edges = ((distance(site, other), other) for k, other in pool.items() if k != key)
                flags = access_counts(site, edges, market)
                for name, flag in zip(labels, flags, strict=True):
                    counts[name] += flag
                row = rows[key]
                # sufficient counts need not imply positive peer energy in another snapshot.
                if bool(flags[-1]) != (row["tight"] is not None and row["local"] is not None):
                    raise ValueError("Count and usable support differ. Revisit the decomposition.")
                t = row["total"]
                if t["signal"] and not t["flags"] and t["tempPct"] is not None and t["tempPct"] >= 20:
                    candidates += 1
                    sparse += 1 - flags[0]
                    unsupported += 1 - flags[-1]
            result.append(dict(year=year, market=market, eligible=len(pool), **counts,
                               candidates=candidates, sparseCandidates=sparse,
                               unsupportedCandidates=unsupported))
    return result


if __name__ == "__main__":
    from .demo import _SyntheticSnapshot

    print(json.dumps(audit_access(_SyntheticSnapshot()), indent=2))
