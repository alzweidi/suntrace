import json
import unittest
from pathlib import Path
from unittest.mock import patch
from src import portfolio


class Release(unittest.TestCase):
    def test_only_anonymous_counts_are_available_in_the_study(self):
        study = json.loads(portfolio._payload())["study"]
        self.assertNotIn("cellCounts", json.dumps(study))
        self.assertNotIn("DEMO", json.dumps(study))
        self.assertEqual(len(study["years"][1]["robustness"]), 10)
        counts = study["years"][1]["US"]
        self.assertEqual((counts["eligible"], counts["supported"]), (436, 106))
        self.assertFalse(any(k in study for k in ("sites", "prices", "registration")))

    def test_changed_disclosure_stops_the_build(self):
        old = Path.read_bytes
        def alter(p):
            return old(p) + (b" " if p.name == "evidence.json" else b"")
        with patch.object(Path, "read_bytes", alter):
            with self.assertRaisesRegex(ValueError, "disclosure"):
                portfolio._payload()
