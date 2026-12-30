"""the disclosure companion must run away from the application and private files."""

import json
import subprocess
import sys
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from research import verify


class DisclosureAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = json.loads(verify.DEFAULT.read_text(encoding="utf-8"))

    def test_standalone_and_explicit_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            script = root / "verify.py"
            script.write_bytes(Path(verify.__file__).read_bytes())
            sample = root / "sample.json"
            sample.write_text(json.dumps(self.report))

            def run(*args):
                return subprocess.run(
                    [sys.executable, "-I", "-B", script, *args],
                    cwd=root,
                    text=True,
                    capture_output=True, check=False,
                )

            ok = run(sample)
            self.assertEqual(ok.returncode, 0, ok.stderr)
            self.assertIn("3678/5000", ok.stdout)
            self.assertIn("215/215", ok.stdout)
            self.assertIn("rehearsal", ok.stdout.lower())
            self.assertIn("5/436", ok.stdout)
            self.assertIn("5/106", ok.stdout)
            sample.write_text('{"years":[],"years":[]}')
            failed = run(sample)
            self.assertNotEqual(failed.returncode, 0)
            self.assertIn("duplicate", failed.stderr.lower())
            self.assertFalse(failed.stdout)
            self.assertEqual(verify.DEFAULT.parent, Path(verify.__file__).resolve().parent)
            self.assertEqual(verify.DEFAULT.name, "evidence.json")

    def test_partial_release_on_selection_alone(self):
        just_selection = {k: v for k, v in self.report.items() if k != "rehearsal"}
        self.assertTrue(verify.verify(just_selection))

    def test_tied_rates_and_undefined_trials_do_not_count_as_reversals(self):
        tied = verify.contrast((3, 3, 1), (6, 6, 2))
        undefined = verify.contrast((2, 0, 0), (3, 3, 1))
        self.assertEqual(tied, (0.0, 0.0))
        self.assertIsNone(undefined)
        draws = [undefined, tied] + [(-i, i) for i in range(1, 40)]
        summary = {"draws": 41, "valid": 40, "reversals": 39, "allDelta": [-39, -1], "supportedDelta": [0, 38]}
        self.assertEqual(verify.replay(summary, draws, draws=41), "39/40")
        with self.assertRaises(ValueError):
            verify.replay(dict(summary, supportedDelta=[1, 39]), draws, draws=41)

    def test_mutations_do_not_pass(self):
        cases = [
            (("US", "eligible"), 378),
            (("US", "flagsRejected"), 1),
            (("US", "tempMissing"), False),
            (("US", "missingBoth"), 9),
            (("US", "partialFail"), 0),
            (("UK", "lowPct"), 0),
            (("US", "supportedPct"), 3.53),
            (("UK", "priorityCells"), 7),
            (("boundsDelta", 1), 0.2),
            (("reversal",), False),
            (("US", "cellCounts", 0, 0), 2),
            (("US", "reselectionChanges", 0, 0), -1000),
            (("robustness", 1, "minimum"), 3),
            (("robustness", 1, "US", "supportedPct"), 1),
            (("robustness", 1, "US", "signals"), 13),
            (("influence", "reselected", "reversals"), 195),
            (("bootstrap", "draws"), 4999),
            (("bootstrap", "seed"), 123),
            (("bootstrap", "reversals"), 2695),
            (("bootstrap", "allDelta", 1), 0.001),
            (("bootstrap", "valid"), 4999),
        ]
        for path, new in cases:
            with self.subTest(path=path):
                data = deepcopy(self.report)
                container = data["years"][0]
                for step in path[:-1]:
                    container = container[step]
                old = container[path[-1]]
                self.assertNotEqual((type(old), old), (type(new), new))
                container[path[-1]] = new
                with self.assertRaises(ValueError):
                    verify.verify(data)

    def test_extraneous_identifiers_and_inconsistent_overlap(self):
        data = deepcopy(self.report)
        data["years"][0]["UK"]["site_name"] = "extra"
        with self.assertRaises(ValueError):
            verify.verify(data)
        data = deepcopy(self.report)
        data["overlap"]["US"]["eligibleBoth"] -= 1
        with self.assertRaises(ValueError):
            verify.verify(data)
        data = deepcopy(self.report)
        # two very high-coverage samples cannot have this little shared support.
        data["overlap"]["UK"]["supportedBoth"] = 330
        with self.assertRaises(ValueError):
            verify.verify(data)
        data = deepcopy(self.report)
        data["rehearsal"]["markets"]["UK"]["differences"]["calendar"]["lowPp"] = -27.2727272727
        with self.assertRaises(ValueError):
            verify.verify(data)

    def test_paper_audit_checks_both_files_before_printing_results(self):
        root = verify.DEFAULT.parent
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for name in ("verify.py", "reproduce.py", "evidence.json", "supplement.json"):
                (folder / name).write_bytes((root / name).read_bytes())

            def run_audit():
                return subprocess.run(
                    [sys.executable, "-B", str(folder / "reproduce.py")],
                    text=True, capture_output=True, check=False, cwd=root,
                )

            ok = run_audit()
            self.assertEqual(ok.returncode, 0, ok.stderr)
            self.assertIn("3678/5000", ok.stdout)
            extra = json.loads((folder / "supplement.json").read_bytes())
            missing_uk = deepcopy(extra)
            del missing_uk["audit"]["markets"]["UK"]
            for name, changed in [
                ("supplement.json", json.dumps({**extra, "benchmark": []}).encode()),
                ("supplement.json", json.dumps(missing_uk).encode()),
                ("evidence.json", verify.DEFAULT.read_bytes() + b" "),
            ]:
                with self.subTest(file=name):
                    target = folder / name
                    target.write_bytes(changed)
                    failed = run_audit()
                    target.write_bytes((root / name).read_bytes())
                    self.assertNotEqual(failed.returncode, 0)
                    self.assertEqual(failed.stdout, "")
                    self.assertIn(name, failed.stderr)
