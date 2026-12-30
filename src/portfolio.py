"""bundle the aggregate study, fictional investigations and their source files."""

from base64 import b64encode
from html import escape
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from .assets import with_icons
from .demo import COORDINATES, NAMES, DemoCatalog
from .model import CASES

ROOT = Path(__file__).resolve().parents[1]
STYLESHEETS = ("style.css", "workspace.css", "map.css", "study.css")
WEB = (
    "index.html",
    *STYLESHEETS,
    "field.svg",
    "icons.svg",
    "mark.svg",
    "geist.woff2",
    "app.js",
    "boundaries.mjs",
    "common.mjs",
    "explore.mjs",
    "finance.mjs",
    "geography.mjs",
    "investment.mjs",
    "mapbase.mjs",
    "queue.mjs",
    "review.mjs",
    "scenario.mjs",
    "study.mjs",
    "validation.mjs",
    "workspace.mjs",
)
LICENSES = ("LICENSE", "src/GEIST-LICENSE.txt", "src/LUCIDE-LICENSE.txt")
MEDIA = {
    "examples/demo-preview.png": "54b7ff32ee7e1944a688089e5b2c182959c20a590c915d5f5d24ef46823e2bb2",
    "examples/finance.png": "c1a7e5be588d4e73ef47df4d5f23f2ef94ce07fefb0900e71f361bcd984ab7c1",
    "examples/peer-map.png": "14409b7731def1e2d5637c3028ef8085594b41db3f46ea3a787c9f938b2d1fb4",
    "examples/study.png": "afce26ab51c24dd3d585fdfc2afd175d3806ea7540164fd8cbabd95481379aaa",
    "examples/walkthrough.mp4": "7d831dc33a8503917344b37f8865999d0d510f6f52906b8a2a97be042ddcf88e",
}
SOURCES = (
    "README.md",
    ".gitignore",
    ".gitattributes",
    "src/access.py",
    "src/selection.py",
    "tests/test_verify.py",
    "tests/test_selection.py",
    "tests/test_release.py",
    "tests/study.cjs",
    "research/paper.py",
    "research/verify.py",
    "research/reproduce.py",
    "research/AUDIT.md",
    "research/Suntrace-paper.pdf",
    "research/evidence.json",
    "research/supplement.json",
    "BASEMAP.md",
    "FINANCE.md",
    "tools/boundaries.py",
    "src/assets.py",
    *MEDIA,
    "tests/record-demo.cjs",
    "src/catalog.py",
    "src/demo.py",
    "src/model.py",
    "src/portfolio.py",
    "tests/test_demo.py",
    "tests/controls.test.mjs",
    "tests/finance.test.mjs",
    "tests/geography.test.mjs",
    "tests/portfolio.cjs",
    *LICENSES,
    *("src/web/" + name for name in WEB),
)
POLICY = (
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    "img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
)


def esbuild():
    path = ROOT / "node_modules/.bin/esbuild"
    if path.is_file():
        return path
    installed = shutil.which("esbuild")
    if installed:
        return Path(installed).resolve()
    raise FileNotFoundError("Install esbuild 0.28.1 locally to build the offline page.")


DISCLOSURES = {
    "evidence.json": "6263dc93ba252df2de2ae5672ea105bf95c83d193a870756ebcec57d638a118c",
    "supplement.json": "b394dd7cf5fefeba19c1bf90fe8e083eaeea1bfafd6b243685517a6f401670f7",
    "Suntrace-paper.pdf": "232375f61a4d879cd1d71ac597af22e3340ef57355588e04412dc3f013ef940a",
}


def reviewed(name, data):
    if sha256(data).hexdigest() != DISCLOSURES[name]:
        raise ValueError("Unreviewed disclosure. Verify the study before packaging.")
    return data


def aggregate_study():
    # the browser only needs cohort totals. cell-level counts stay in the audit.
    def load(name):
        return json.loads(reviewed(name, (ROOT / "research" / name).read_bytes()))

    data = load("evidence.json")
    extra = load("supplement.json")
    for year in data["years"]:
        for market in ("US", "UK"):
            for key in ("cellCounts", "reselectionChanges"):
                del year[market][key]
    return dict(years=data["years"], overlap=data["overlap"], access=extra["access"],
                replay=extra["audit"]["markets"], timing=extra["audit"]["timing"])


def _payload():
    demo = DemoCatalog()
    report, queue, metrics = demo.report(), demo.summary(), demo.metrics()
    sites = {r["key"]: demo.detail(r["key"]) for r in queue}
    if report.get("synthetic") is not True or metrics.get("synthetic") is not True:
        raise ValueError("Only simulated reports can be packaged.")
    # keep real market prices and study outputs out of the simulated validation tables.
    if set(metrics) != {"validation", "breakdown", "thresholds", "synthetic"}:
        raise ValueError("Only the simulated validation tables can be packaged.")
    names = {
        f"{market}-DEMO-{n:02}": f"Demo · {name}"
        for market, labels in NAMES.items()
        for n, name in enumerate(labels, 1)
    }
    for record in [*report["sites"], *queue, *sites.values()]:
        if (
            record.get("synthetic") is not True
            or record["key"] not in names
            or record["name"] != names[record["key"]]
            or any(peer["key"] not in names for peer in record.get("peers", []))
            or record.get("pricing", {}).get("reference") is not None
            or any(m.get("check") is not None for m in record.get("months", []))
        ):
            raise ValueError("Expected a fictional site with no source or price reference.")
    locations = demo.locations()
    expected = {
        f"{market}-DEMO-{n:02}": dict(lat=lat, lon=lon, basis="fictional")
        for market, pairs in COORDINATES.items()
        for n, (lat, lon) in enumerate(pairs, 1)
    }
    if expected.keys() != sites.keys() or locations != dict(points=expected, audit=None):
        raise ValueError("Only the fictional map coordinates may be packaged.")
    data = dict(report=report, queue=queue, sites=sites, metrics=metrics,
                locations=locations, study=aggregate_study())
    return json.dumps(data, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")


def _sources():
    # read individual files only. never traverse a working tree or include its metadata.
    files = {}
    for name in SOURCES:
        path = ROOT / name
        if path.resolve() != path:
            raise ValueError(f"Refusing a linked source file at {name}")
        files[name] = path.read_bytes()
    for name in DISCLOSURES:
        reviewed(name, files["research/" + name])
    for name, digest in MEDIA.items():
        if sha256(files[name]).hexdigest() != digest:
            raise ValueError(f"Unreviewed media at {name}")
    if CASES or b"CASES = ()" not in files["src/model.py"].splitlines():
        raise ValueError("Cannot package private study cases.")
    return files


def _bundle(files):
    # resolve imports against the allowlist alone, even during a local rebuild.
    with tempfile.TemporaryDirectory() as staging:
        for name in WEB:
            (Path(staging) / name).write_bytes(files["src/web/" + name])
        return subprocess.check_output(
            [
                esbuild(),
                "app.js",
                "--bundle",
                "--format=esm",
                "--platform=browser",
                "--target=es2022",
                "--minify-whitespace",
                "--charset=utf8",
                "--log-level=warning",
            ],
            cwd=staging,
            text=True,
        )


def _page(files, payload):
    def asset(name):
        return files["src/web/" + name]

    def uri(name, mime="image/svg+xml"):
        return f"data:{mime};base64,{b64encode(asset(name)).decode('ascii')}"

    page = asset("index.html").decode()
    page = page.replace(
        "<head>", f'<head>\n    <meta http-equiv="Content-Security-Policy" content="{POLICY}" />'
    )
    page = page.replace("mark.svg", uri("mark.svg"))
    page = re.sub(r'<link rel="preload"[^>]*>', "", page)
    for name in STYLESHEETS:
        css = asset(name).decode()
        css = re.sub(
            r"""url\(\s*['"]?geist\.woff2['"]?\s*\)""",
            f'url("{uri("geist.woff2", "font/woff2")}")',
            css,
        )
        css = re.sub(r"""url\(\s*['"]?field\.svg['"]?\s*\)""", "var(--demo-field)", css)
        if name == "style.css":
            css = f':root{{--demo-field:url("{uri("field.svg")}")}}\n' + css
        page = page.replace(f'<link rel="stylesheet" href="{name}" />', f"<style>{css}</style>")

    notices = escape("\n".join(files[path].decode() for path in LICENSES))
    paper = b64encode(files["research/Suntrace-paper.pdf"]).decode("ascii")
    page = page.replace("<body>", f'<body><template id="terms">{notices}</template>'
                        f'<template id="paper">{paper}</template>')
    script = f"globalThis.suntraceDemo={payload};\n{_bundle(files)}"
    page = page.replace(
        '<script type="module" src="app.js"></script>', f'<script type="module">{script}</script>'
    )
    page = with_icons(page, asset("icons.svg"))
    if "globalThis.suntraceDemo=" not in page or re.search(
        r'(?:href|src)="(?!#|data:)|url\((?![\'"]?(?:data:|#))', page
    ):
        raise ValueError("The offline page has unresolved resources.")
    return page.encode()


def build(output=None):
    payload = _payload()
    files = _sources()
    files["Suntrace.html"] = _page(files, payload)
    archive = BytesIO()
    with ZipFile(archive, "w") as package:
        for name, content in files.items():
            if re.search(
                rb"\b(?:US-\d{2,}|UK-[A-Z]\d{4,}[A-Z]+)\b", content
            ):
                raise ValueError(f"Study identifier found in {name}")
            entry = ZipInfo(name)
            entry.external_attr = 0o644 << 16
            package.writestr(entry, content, compress_type=ZIP_DEFLATED)
    destination = ROOT / "portfolio" if output is None else Path(output)
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "Suntrace.html").write_bytes(files["Suntrace.html"])
    (destination / "Suntrace-source.zip").write_bytes(archive.getvalue())


if __name__ == "__main__":
    build()
    print("Built portfolio/Suntrace.html and portfolio/Suntrace-source.zip")
