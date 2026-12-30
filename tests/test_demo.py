"""check the fictional inputs, coverage rules and peer comparisons."""

import json
import unittest
from itertools import pairwise
from pathlib import Path
from unittest.mock import patch

from src.demo import DemoCatalog, _SyntheticSnapshot
from src.model import distance


class PortfolioDemo(unittest.TestCase):
    def setUp(self):
        self.catalog = DemoCatalog()
        self.report = self.catalog.report()

    def test_directory_and_details_run_without_the_private_snapshot(self):
        with patch("builtins.open", side_effect=AssertionError("Unexpected data read")), patch(
            "pathlib.Path.open", side_effect=AssertionError("Unexpected data read")
        ):
            catalog = DemoCatalog()
            rows = catalog.summary()
            details = [catalog.detail(row["key"]) for row in rows]
            report = catalog.report()
            metrics = catalog.metrics()
            locations = catalog.locations()
        self.assertIsNone(locations["audit"])
        self.assertEqual(locations["points"].keys(), {r["key"] for r in rows})
        self.assertTrue(report["synthetic"])
        self.assertTrue(metrics["synthetic"])
        self.assertEqual(report, self.report)
        self.assertEqual([s["market"] for s in report["sites"]], ["US", "UK", "US"])
        self.assertGreater(len(rows), len(report["sites"]))
        self.assertEqual(len(rows), len({r["key"] for r in rows}))
        with self.assertRaises(KeyError):
            catalog.detail("not-a-demo-site")
        for row, detail in zip(rows, details):
            self.assertIn("Demo", row["name"])
            self.assertRegex(row["key"], r"^(US|UK)-DEMO-\d{2}$")
            self.assertTrue(row["synthetic"] and detail["synthetic"])
            self.assertEqual(row["key"], detail["key"])
            self.assertTrue({"age", "missing", "zeros", "locationBasis", "canPrice"} <= row.keys())
            self.assertNotIn("operator", detail)
            self.assertNotIn("postcode", detail)
            self.assertTrue(all(m["check"] is None for m in detail.get("months", [])))
        json.dumps([report, rows, details, metrics], allow_nan=False)

    def test_map_points_match_their_regions_and_the_peer_calculation(self):
        boundary_file = Path(__file__).resolve().parents[1] / "src/web/boundaries.mjs"
        outlines = json.loads(boundary_file.read_text().split(" = ", 1)[1].rstrip(";\n"))
        points = self.catalog.locations()["points"]
        self.assertEqual(len({(p["lat"], p["lon"]) for p in points.values()}), 20)
        for row in self.catalog.summary():
            point = points[row["key"]]
            self.assertEqual(set(point), {"lat", "lon", "basis"})
            self.assertEqual(point["basis"], "fictional")
            self.assertEqual(row["locationBasis"], "fictional")
            area = next(r for r in outlines[row["market"]] if r["id"] == row["region"])
            x, y = point["lon"], point["lat"]
            # match the svg's even-odd fill rule, including holes and offshore islands.
            crossings = sum(
                (ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay)
                for ring in area["rings"]
                for (ax, ay), (bx, by) in pairwise(ring)
            )
            self.assertEqual(crossings % 2, 1, row["key"])
            for peer in self.catalog.detail(row["key"]).get("peers", []):
                self.assertAlmostEqual(distance(point, points[peer["key"]]), peer["km"])
        for market in ("US", "UK"):
            origin = points[f"{market}-DEMO-01"]
            for i in range(2, 10):
                km = distance(origin, points[f"{market}-DEMO-{i:02}"])
                self.assertAlmostEqual(km, (i - 1) * 11.12, delta=1)
        first = self.report["sites"][0]
        self.assertEqual(round(first["local"]["pct"], 2), 22.82)
        self.assertEqual(round(first["tight"]["pct"], 2), 22.46)
        validation = self.catalog.metrics()["validation"]
        self.assertEqual(
            {(r["market"], r["year"]): r["peerSites"] for r in validation},
            {("US", 2025): 9, ("UK", 2025): 8, ("US", 2026): 8, ("UK", 2026): 7},
        )

    def test_finance_pair_share_weather_and_leave_original_peers_unchanged(self):
        rows = [s for s in self.catalog.summary() if s["canPrice"]]
        self.assertEqual(
            sorted(s["key"] for s in rows),
            ["UK-DEMO-01", "US-DEMO-01", "US-DEMO-10", "US-DEMO-11"],
        )
        copper, cinder, saltbush = [
            self.catalog.detail(f"US-DEMO-{n:02}") for n in (1, 10, 11)
        ]
        self.assertNotEqual(copper["cell"], cinder["cell"])
        self.assertEqual(cinder["cell"], saltbush["cell"])
        self.assertNotEqual(copper["months"][2]["ghi"], cinder["months"][2]["ghi"])
        self.assertEqual(
            [m["ghi"] for m in cinder["months"]], [m["ghi"] for m in saltbush["months"]]
        )
        self.assertEqual(len(copper["peers"]), 7)
        self.assertAlmostEqual(copper["gap"], 21042.615684945602)
        points = self.catalog.locations()["points"]
        for site, neighbour in ((cinder, saltbush), (saltbush, cinder)):
            self.assertEqual([p["key"] for p in site["peers"]], [neighbour["key"]])
            self.assertTrue(site["unresolved"])
            self.assertFalse(site["priority"])
            self.assertTrue(all(m["observed"] > 0 for m in site["months"]))
            for n in range(1, 10):
                self.assertGreater(
                    distance(points[site["key"]], points[f"US-DEMO-{n:02}"]), 100
                )

    def test_recomputed_cases_and_neighbours(self):
        us, uk, _ = self.report["sites"]
        for site in (us, uk):
            self.assertTrue(site["priority"])
            self.assertTrue(site["total"]["canPrice"])
            self.assertEqual(site["pricing"]["currency"], "GBP" if site == uk else "USD")
            self.assertIsNone(site["pricing"]["reference"])
            self.assertEqual(len(site["pricing"]["presets"]), 3)
            self.assertGreaterEqual(len(site["peers"]), 5)
            self.assertGreaterEqual(site["tight"]["pct"], 20)
            self.assertEqual(site["months"][1]["history"][1]["days"], 29)
            for i, month in enumerate(site["months"]):
                past = month["history"]
                self.assertEqual([r["month"][:4] for r in past], ["2023", "2024", "2025"])
                median = sorted(p["observed"] / p["ghi"] for p in past)[1]
                self.assertAlmostEqual(month["expected"], median * month["ghi"])
                for peer in site["peers"]:
                    other = self.catalog.detail(peer["key"])
                    self.assertEqual(other["market"], site["market"])
                    obs = other["months"][i]
                    self.assertAlmostEqual(peer["ratios"][i], obs["observed"] / obs["expected"])
        self.assertEqual(us["total"]["count"], 6)
        self.assertEqual(uk["total"]["count"], 8)
        self.assertEqual(uk["total"]["observed"], sum(m["observed"] for m in uk["months"]))
        self.assertIsNotNone(uk["total"]["roDiff"])

    def test_zero_output_and_missing_primary_are_different(self):
        held = self.report["sites"][2]
        self.assertEqual(held["total"]["count"], 5)
        self.assertFalse(held["total"]["signal"])
        self.assertEqual([m["observed"] for m in held["months"][4:]], [0] * 4)
        self.assertEqual(held["total"]["flags"], ["nonpositive"])
        self.assertNotIn("pricing", held)
        missing = self.catalog.detail("UK-DEMO-08")
        self.assertEqual(missing["reason"], "incomplete_observations")
        self.assertEqual(missing["missing"], 1)
        for field in ("pricing", "months", "total"):
            self.assertNotIn(field, missing)

    def test_incomplete_ro_blocks_pricing_and_expansion_blocks_comparison(self):
        uk = self.catalog.detail("UK-DEMO-02")
        self.assertTrue(uk["total"]["signal"])
        self.assertIn("incomplete_ro", uk["total"]["flags"])
        self.assertFalse(uk["priority"])
        self.assertNotIn("pricing", uk)
        expansion = self.catalog.detail("US-DEMO-08")
        self.assertEqual(expansion["reason"], "capacity_change")
        self.assertNotIn("total", expansion)

    def test_individual_performance_survives_missing_neighbours(self):
        isolated = self.catalog.detail("UK-DEMO-09")
        self.assertLess(isolated["total"]["gap"], 0)
        self.assertEqual(isolated["peers"], [])
        self.assertIsNone(isolated["local"])
        self.assertIsNone(isolated["tight"])
        self.assertNotIn("pricing", isolated)
        self.assertIsNotNone(self.catalog.detail("UK-DEMO-01")["local"])

    def test_clipping_can_create_a_large_gap_with_too_few_low_months(self):
        capped = self.catalog.detail("US-DEMO-05")
        self.assertGreaterEqual(capped["total"]["pct"], 20)
        self.assertLess(capped["total"]["count"], 6)
        self.assertNotIn("pricing", capped)
        limit = 165 * capped["capacity"]
        self.assertEqual(max(m["observed"] for m in capped["months"]), limit)
        self.assertGreater(max(m["expected"] for m in capped["months"]), limit)


class SyntheticInputs(unittest.TestCase):
    def test_six_month_drop_and_distinct_exclusions_before_export(self):
        source = _SyntheticSnapshot()
        rows, eligible = source.screen(2026)
        self.assertEqual(rows["US-DEMO-08"]["reason"], "capacity_change")
        self.assertEqual(rows["UK-DEMO-08"]["reason"], "incomplete_observations")
        self.assertEqual(rows["UK-DEMO-08"]["month"], "2026-06")
        self.assertEqual(len(eligible), 18)
        self.assertEqual(
            [k for k, s in eligible.items() if s["priority"]], ["US-DEMO-01", "UK-DEMO-01"]
        )
        months = eligible["US-DEMO-01"]["months"]
        self.assertTrue(all(abs(m["pct"] - 30) < 0.1 for m in months[2:]))
        self.assertLess(months[1]["pct"], 15)

    def test_cloudy_month_does_not_confuse_weather_with_output_loss(self):
        source = _SyntheticSnapshot()
        control = source.evaluate("US-DEMO-03", 2026)
        cloudy = control["months"][2]
        self.assertLess(cloudy["observed"], 0.80 * cloudy["calendar"])
        self.assertLess(abs(cloudy["pct"]), 10)
        self.assertFalse(control["total"]["signal"])

    def test_capacity_tolerance_and_last_reported_mounting_type(self):
        snapshot = _SyntheticSnapshot()
        key = "US-DEMO-01"
        self.assertEqual(snapshot.inventory[key, "2026"]["technology"], "undisclosed")
        self.assertIsNone(snapshot.identity_check(key, 2026))
        history = snapshot.inventory[key, "2025"]
        history["technology"] = "fixed"
        self.assertEqual(snapshot.identity_check(key, 2026), "ambiguous_technology")
        history["technology"] = "tracker"
        reference = snapshot.inventory[key, "2026"]["mw"]
        for tail, result in ((".001", None), (".0011", "capacity_change")):
            history["mw"] = reference + tail
            self.assertEqual(snapshot.identity_check(key, 2026), result)

    def test_uk_location_and_commissioning_before_the_reference_years(self):
        snapshot = _SyntheticSnapshot()
        key = "UK-DEMO-01"
        station = snapshot.sites[key]
        station["commissioned"] = "2023-01-01"
        self.assertEqual(snapshot.identity_check(key, 2026), "vintage_or_status")
        station["commissioned"] = "2022-12-31"
        for basis in ("postcode", "repd_reviewed"):
            station["location_basis"] = basis
            self.assertIsNone(snapshot.identity_check(key, 2026))
        station["location_basis"] = "provisional"
        self.assertEqual(snapshot.identity_check(key, 2026), "verify_location")
