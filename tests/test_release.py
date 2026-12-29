import json
import re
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

        with (
            patch.object(Path, "read_bytes", alter),
            self.assertRaisesRegex(ValueError, "disclosure"),
        ):
            portfolio._payload()

    def test_study_and_film_travel_with_the_source(self):
        files = portfolio._sources()
        required = {
            "LICENSE",
            "src/LUCIDE-LICENSE.txt",
            "src/GEIST-LICENSE.txt",
            "examples/study.png",
            "examples/walkthrough.mp4",
            "tests/record-demo.cjs",
            "research/Suntrace-paper.pdf",
            "research/reproduce.py",
            "research/verify.py",
        }
        self.assertFalse(required.difference(files), required.difference(files))
        for name in files:
            self.assertFalse(Path(name).is_absolute())
            self.assertFalse(
                {"private", "checks", ".git", "prep", "data", ".."} & set(Path(name).parts)
            )
        for target in re.findall(r"\]\(([^)]+)\)", files["README.md"].decode()):
            if target.startswith(("https://", "#")):
                continue
            self.assertIn(target.split("#")[0], {*files, "Suntrace.html"})

    def test_unreviewed_media_stops_the_build(self):
        old = Path.read_bytes

        def alter(p):
            return old(p) + (b" " if p.name == "walkthrough.mp4" else b"")

        with patch.object(Path, "read_bytes", alter), self.assertRaisesRegex(ValueError, "media"):
            portfolio._sources()

    def test_working_paper_credit_and_status(self):
        paper = (portfolio.ROOT / "research/Suntrace-paper.pdf").read_bytes()
        readme = (portfolio.ROOT / "README.md").read_text(encoding="utf-8")
        author = "Abedalaziz Alzweidi"
        status = "has not been peer reviewed"
        self.assertIn(author.lower(), readme)
        self.assertIn(status, readme)
        self.assertTrue(f"/Author ({author})".encode() in paper, "check the pdf author")
        self.assertTrue(status.encode() in paper, "check the pdf subject")
