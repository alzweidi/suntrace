"""geographic selection diagnostics on the frozen cohort and small counterexamples."""

import unittest
from unittest.mock import patch

from src import selection
from src.demo import _SyntheticSnapshot


class GeographicRules(unittest.TestCase):
    def test_an_unavailable_test_can_coexist_with_a_known_failure(self):
        total = dict(signal=True, flags=[], tempPct=20)
        for near, wide, status in (
            (20, 20, "priority"),
            (19.999, None, "failed"),
            (None, 19.999, "failed"),
            (None, 20, "missing"),
            (20, None, "missing"),
            (None, None, "missing"),
        ):
            self.assertEqual(selection.classify(total, near, wide), status)
        for change, status in (
            (dict(signal=False), "below"),
            (dict(tempPct=None), "tempMissing"),
            (dict(flags=["nonpositive"]), "flagsRejected"),
            (dict(tempPct=19.999), "tempRejected"),
        ):
            self.assertEqual(selection.classify(dict(total, **change), None, None), status)

    def test_zero_peer_is_a_reading_and_four_neighbours_are_insufficient(self):
        row = dict(total=dict(observed=80), months=[dict(expected=100)])
        ratios = [[v] for v in [0, 0.9, 1, 1.1, 9]]
        self.assertEqual(selection.peer_pct(row, ratios, 5), 20)
        self.assertIsNone(selection.peer_pct(row, ratios[1:], 5))
        self.assertIsNone(selection.peer_pct(row, [[0]] * 5, 5))

    def test_neighbor_boundaries_and_replacement_beyond_twelfth(self):
        distances = [0.5, 0.5001, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 75, 100, 100.001]
        sites = {
            i: dict(weather_cell=str(i), kind_2025="fixed", ba="A") for i in range(len(distances))
        }
        sites[-1] = dict(sites[0], weather_cell="origin")
        with patch.object(
            selection, "distance", side_effect=lambda a, b: distances[int(b["weather_cell"])]
        ):
            candidates = selection.candidates(sites[-1], sites, "US")
        self.assertEqual(selection.nearest(candidates, sites, 100), list(range(1, 13)))
        self.assertEqual(selection.nearest(candidates, sites, 75, omit="1"), list(range(2, 13)))
        self.assertEqual(selection.nearest(candidates, sites, 100, omit="1"), list(range(2, 14)))

    def test_support_undefined_and_equal_rates_are_not_reversals(self):
        self.assertIsNone(selection.contrast((10, 0, 0), (10, 5, 2))[1])
        self.assertFalse(selection.contrast((20, 5, 1), (10, 10, 2))[2])
        self.assertTrue(selection.contrast((20, 4, 1), (10, 10, 2))[2])
        self.assertFalse(selection.contrast((20, 2, 2), (10, 10, 1))[2])
        none = selection.bootstrap({"US": [[10, 0, 0]], "UK": [[10, 8, 1]]}, 13, 20)
        self.assertEqual(none["valid"], 0)
        self.assertEqual(none["supportedDelta"], [None, None])

    def test_matching_relaxes_market_specific_attributes_only(self):
        for market, property_name in (("US", "kind_2025"), ("US", "ba"), ("UK", "country")):
            target = dict(kind_2025="fixed", ba="A", country="Wales", weather_cell="M")
            sites = {
                "a": target,
                "b": target.copy(),
                "c": dict(target, **{property_name: "different"}),
            }
            with patch.object(selection, "distance", return_value=1):
                edges = selection.candidates(target, sites, market)
            self.assertEqual(selection.nearest(edges, sites, 75), ["b"])
            self.assertEqual(selection.nearest(edges, sites, 75, matching="distance"), ["b", "c"])

    def test_example_can_be_recomputed_from_synthetic_readings(self):
        snapshot = _SyntheticSnapshot()
        report = selection.analyse(snapshot)
        for period in report['years']:
            _, sites = snapshot.screen(period['year'])
            self.assertEqual(len(period['robustness']), 10)
            for m in ('US', 'UK'):
                local = [s for k, s in sites.items() if k[:2] == m]
                self.assertEqual(period[m]['eligible'], len(local))
                self.assertEqual(period[m]['priority'], sum(s['priority'] for s in local))
