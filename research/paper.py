"""typeset this edition from its two fixed aggregate disclosures, entirely offline."""

import sys
from hashlib import sha256
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph
from reproduce import load, worked_case

ROOT = Path(__file__).resolve().parent
report, supplement, _ = load()
for filename, fingerprint in [
    ("evidence.json", "6263dc93ba252df2de2ae5672ea105bf95c83d193a870756ebcec57d638a118c"),
    ("supplement.json", "b394dd7cf5fefeba19c1bf90fe8e083eaeea1bfafd6b243685517a6f401670f7"),
]:
    if sha256((ROOT / filename).read_bytes()).hexdigest() != fingerprint:
        raise ValueError(
            "Results changed. Review the text and tables before issuing a new edition."
        )

dest = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Suntrace-paper.pdf"
dest.parent.mkdir(exist_ok=True, parents=True)
c = canvas.Canvas(str(dest), pagesize=A4, invariant=1, pageCompression=1)
AUTHOR = "Abedalaziz Alzweidi"
TITLE = "Who gets a solar performance review?"
SUBTITLE = "Geographic selection in US and UK photovoltaic screening"
STATUS = "This working paper has not been peer reviewed."
c.setTitle(f"{TITLE} {SUBTITLE}")
c.setAuthor(AUTHOR)
c.setSubject(STATUS)
c.setCreator("Suntrace")
c.setDateFormatter(lambda *args: "D:20261229")
w, h = A4
left = 63
right = w - left
body = right - left
mid = w / 2
ink, grey, line_colour, accent = "#171D22", "#404E57", "#A5AEB1", "#00594F"
roman, italic, bold = "Times-Roman", "Times-Italic", "Times-Bold"
early, late = report["years"]
page = 0
pos = 0


def line(x1, y1, x2, y2, col=line_colour, weight=0.5):
    c.setLineWidth(weight)
    c.setStrokeColor(HexColor(col))
    c.line(x1, h - y1, x2, h - y2)


def label(x, y, text, font=roman, size=10, col=ink, align="left"):
    text = str(text)
    length = stringWidth(text, font, size)
    start = x - {"left": 0, "centre": 0.5, "right": 1}[align] * length
    if start < left - 1 or start + length > right + 1:
        raise ValueError(f"page {page}: label outside text area: {text}")
    c.setFont(font, size)
    c.setFillColor(HexColor(col))
    c.drawString(start, h - y, text)


def para(text, size=11.7, leading=15, space=8, font=roman, colour=ink, inset=0):
    global pos
    p = Paragraph(
        text,
        ParagraphStyle(
            "body",
            fontName=font,
            fontSize=size,
            leading=leading,
            textColor=HexColor(colour),
            splitLongWords=False,
        ),
    )
    _, dy = p.wrap(body - 2 * inset, 1000)
    p.drawOn(c, left + inset, h - pos - dy)
    pos += dy + space


def note(text, space=10):
    para(text, 10.1, 12.7, space, roman, grey)


def title(text):
    global pos
    label(left, pos + 15, text, bold, 14)
    pos += 24


def caption(number, text, kind="Table"):
    global pos
    prefix = f"{kind} {number}."
    label(left, pos + 13, prefix, bold, 11.4, accent)
    label(left + stringWidth(prefix, bold, 11.4) + 6, pos + 13, text, italic, 11.4)
    pos += 22


def begin(name):
    global page, pos
    if page:
        finish()
    page += 1
    c.bookmarkPage(str(page))
    c.addOutlineEntry(name, str(page))
    if page == 1:
        label(left, 45, "Suntrace", bold, 11, accent)
        label(right, 45, "Working paper 1     ·     29 December 2026", roman, 10, grey, "right")
    else:
        label(left, 45, AUTHOR, italic, 10, grey)
        label(
            right, 45, "Geographic selection in photovoltaic screening", italic, 10, grey, "right"
        )
    line(left, 52, right, 52, grey, 0.55)
    pos = 68
    if page > 1:
        label(left, pos + 20, str(page - 1), roman, 18, accent)
        label(left + 26, pos + 20, name, bold, 21)
        pos += 35


def finish():
    if pos > 780:
        raise ValueError(f"page {page} overflow at {pos}")
    print(f"page {page} body ends at {pos:.0f}")
    line(left, 786, right, 786)
    label(left, 802, "Suntrace   ·   Working paper 1", roman, 9.3, grey)
    label(right, 802, page, roman, 10, ink, "right")
    c.showPage()


def table(headers, rows, widths, rh=21, groups=(), size=10.4):
    global pos
    sizes = [body * n / sum(widths) for n in widths]
    line(left, pos, right, pos, ink, 0.8)
    for j, row in enumerate([headers, *rows]):
        if j in groups:
            line(left, pos, right, pos, line_colour, 0.35)
        x = left
        for i, (text, dx) in enumerate(zip(row, sizes, strict=True)):
            font = bold if j == 0 else roman
            fs = size - 0.35 if j == 0 else size
            if stringWidth(str(text), font, fs) > dx - 8:
                raise ValueError((page, text, dx))
            label(
                x + 4 if not i else x + dx - 4,
                pos + rh / 2 + fs * 0.34,
                text,
                font,
                fs,
                ink,
                "left" if not i else "right",
            )
            x += dx
        pos += rh
        if j == 0:
            line(left, pos, right, pos, grey)
    line(left, pos, right, pos, ink, 0.7)
    pos += 8


def formula(text, number):
    global pos
    label(mid, pos + 15, text, italic, 13, ink, "centre")
    label(right, pos + 15, f"({number})", roman, 11, grey, "right")
    pos += 29


def pct(v):
    return f"{v:.2f}%"


def span(interval):
    return " to ".join(f"{n:+.2f}" for n in interval)


def slope():
    global pos
    first, second = left + 112, right - 112
    for x, heading in [(first, "All eligible sites"), (second, "Both comparisons available")]:
        label(x, pos + 12, heading, italic, 11, ink, "centre")
        line(x, pos + 25, x, pos + 136)
    for market, col in (("US", accent), ("UK", ink)):
        g = late[market]
        start = pos + 145 - 24 * g["allPct"]
        end = pos + 145 - 24 * g["supportedPct"]
        if market == "UK":
            c.setDash(4, 2.5)
        line(first, start, second, end, col, 1.7)
        c.setDash()
        for x, y, d, k, n in [
            (first, start, -1, "allPct", "eligible"),
            (second, end, 1, "supportedPct", "supported"),
        ]:
            align = "right" if d < 0 else "left"
            c.setStrokeColor(HexColor(col))
            c.setFillColor(HexColor(col if market == "US" else "#FFFFFF"))
            c.circle(x, h - y, 3.25, stroke=1, fill=1)
            label(x + d * 11, y + 1, market + "   " + pct(g[k]), bold, 12.6, col, align)
            label(x + d * 11, y + 14, f"{g['priority']} of {g[n]}", roman, 10, grey, align)
    pos += 151


begin(TITLE)
label(left, 104, TITLE, bold, 27.5)
label(left, 129, SUBTITLE, italic, 16, grey)
label(left, 164, AUTHOR, roman, 14.3)
label(left, 183, STATUS, italic, 10.7, grey)
pos = 204
title("Abstract")
para(
    "A solar plant may drop out of a performance comparison simply because it has too few "
    "neighbours. This paper examines that selection effect in 436 US plants and 361 UK "
    "stations over January–August 2026. A screen for persistently low generation gave "
    "priority to five US plants (1.15%) and ten UK stations (2.77%). Restricting the "
    "denominator to sites with both required local comparisons reversed the ordering. The US "
    "share rose to 4.72% and the UK share to 2.82%."
)
para(
    "The distinction matters because the two rates answer different questions. The first rate "
    "uses all eligible sites. The second asks how often a site reaches priority when a local "
    "comparison is possible. The reversal survived the removal of any single weather cell, "
    "yet disappeared under four of ten specifications, including a reduction in the minimum "
    "group size from five neighbours to three."
)
caption(1, "Share of sites selected for review, January–August 2026", "Figure")
slope()
note(
    "Each line holds the number of priorities fixed while the denominator changes. The US "
    "minus UK difference changes from –1.62 to +1.89 percentage points. All differences use "
    "unrounded rates."
)
title("The selection problem")
para(
    "Of the 23 sites that reached the local checks, 15 passed, one failed and seven lacked a "
    "conclusive comparison. An analyst who sees only the shortlist cannot tell an adverse "
    "comparison from a missing one. Keeping the unresolved cases visible lets us ask whether "
    "completing the checks could change the result."
)
para(
    "Even if all six unresolved US plants passed, the US share would reach only 2.52% of "
    "eligible sites. The UK share is already higher. These bounds concern the screening "
    "procedure. Neither rate estimates the frequency of equipment faults."
)

begin("Data and screening method")
para(
    "The analysis uses the records available on 19 December 2026. It covers January to August "
    "in 2025 and 2026. September is excluded because the September 2026 irradiation series "
    "was missing in all 415 weather cells in the source extract."
)
title("What counts as a site")
para(
    "The US sample starts with 1,303 plants in the preliminary September 2026 release of the "
    "Energy Information Administration’s generation survey. Output is net photovoltaic "
    "generation. Plant inventories must show consistent capacity and mounting type across the "
    "relevant years. Plants with evidence of storage or mixed generation are excluded [1]."
)
para(
    "The UK sample starts with 552 registered stations. A station can represent one phase of "
    "a development. Output is the energy covered by Ofgem’s Renewable Energy Guarantees of "
    "Origin (REGOs) for the month of generation. Certificates issued later can change an "
    "earlier observation. Multi-month batches are never split between months. An unresolved "
    "batch makes that month unusable [2, 3]."
)
para(
    "Each site needs at least 5 MW of capacity and 32 readings covering the same eight months "
    "in four successive years. Historical output must be positive. A reported zero in the "
    "review period remains an observation. A missing reading cannot stand in for zero. Output "
    "above 102% of continuous nameplate generation fails a check on units."
)
title("Expected monthly generation")
para(
    "Let <i>A</i> denote observed generation in MWh and <i>H</i> monthly global horizontal "
    "irradiation in kWh/m². Monthly irradiation equals the NASA POWER daily average at the "
    "centre of the assigned one-degree cell multiplied by the number of days in the month "
    "[4]. For month <i>m</i>, the index <i>y</i> runs over the three preceding years."
)
formula("E(m) = H(m) × median { A(m, y) / H(m, y) }", 1)
para(
    "The period shortfall equals one minus the ratio of total reported to total expected "
    "generation. Months above the estimate offset months below it. A calendar benchmark "
    "replaces irradiation with days. Both estimates inherit any persistent underperformance "
    "in the reference years. Horizontal irradiation alone cannot capture tracking, tilt, snow "
    "or clipping [5]."
)
title("Conditions for review")
para(
    "An initial signal requires a period shortfall of at least 20%, with at least six months "
    "15% or more below estimate. A non-positive month blocks progression. UK sites also need "
    "eight matched Renewables Obligation (RO) months whose total agrees with the REGO total "
    "to within 5%. Both schemes can use the same meter. The RO series provides a check and "
    "adds no energy to the estimate."
)
para(
    "For the temperature check, multiply each historical ratio by (1 – 0.004 × ΔT) before "
    "taking the median. Here ΔT is the current monthly air temperature minus its historical "
    "counterpart in °C. The coefficient is an assumption. The period shortfall must remain at "
    "least 20% under this adjustment and each of the two local comparisons."
)

begin("Geographic selection")
para(
    "Each site can draw neighbours from the entire eligible sample, even those that fail a "
    "later test. Each search takes up to twelve nearest sites more than 0.5 km away. The 75 "
    "km and 100 km searches each require five neighbours and can select the same group."
)
para(
    "In each month, the local adjustment multiplies the site’s expected generation by the "
    "median observed-to-expected ratio among its neighbours. The adjusted monthly estimates "
    "then replace the original estimates in the period calculation. As in peer benchmarking "
    "[6], a shared outage can depress the benchmark itself."
)
caption(1, "Sites with at least five eligible neighbours within 75 km")
table(
    ["Period", "Eligible", "Distance", "Area only", "Type only", "Matched"],
    [
        [
            str(q["year"]) + "  " + q["market"],
            q["eligible"],
            q["distance"],
            q.get("ba", "–"),
            q.get("mounting", "–"),
            q["matched"],
        ]
        for q in supplement["access"]
    ],
    [82, 67, 72, 78, 79, 68],
    21,
    groups=(3,),
)

note(
    "Distance counts all sites with enough neighbours before matching. The next two columns "
    "apply one US restriction at a time, either a common balancing authority or the same 2025 "
    "mounting type. The final column applies both. For UK stations it requires a common "
    "constituent nation."
)
title("The effect of distance and matching")
para(
    "Of the 330 US plants lacking at least one comparison in 2026, 256 (77.6%) had fewer than "
    "five eligible neighbours within 75 km. Matching removed a further 74. The two "
    "restrictions overlap. Requiring the same balancing authority alone removed 39, while "
    "requiring the same mounting type alone removed 42. In the UK, distance excluded five "
    "stations and matching excluded two more."
)
para(
    "Of the eleven US candidates reaching the local checks, all six without both comparisons "
    "lacked five neighbours even before matching. This also held for the one unresolved UK "
    "candidate. In 2025, only six of eleven US candidates lacking a comparison were that "
    "isolated."
)
title("Why the ordering changes")
para(
    "Of <i>N</i> eligible sites, <i>S</i> have both comparisons and <i>P</i> reach priority. "
    "Since every priority site has both comparisons, the overall selection rate has two "
    "components."
)
formula("P / N  =  (S / N) × (P / S)", 2)
para(
    "Among sites with both comparisons, the US priority rate was 1.67 times the UK rate. But "
    "only 24.31% of US plants had both comparisons, against 98.06% of UK stations. The "
    "difference in access more than offsets the difference in conditional rates."
)
note(
    "US locations come from plant records. Most UK locations are postcode approximations. A "
    "location error can move a site across a search radius or weather-cell boundary. The "
    "observed density also depends on register coverage, the minimum size and the "
    "availability of records."
)

begin("Bounds on unresolved cases")
para(
    "A site must pass both local tests. Failure at either radius settles the decision, even "
    "if the other comparison is missing. Cases with a missing test and no observed failure "
    "remain unresolved."
)
caption(2, "From initial signals to priority review")
annual = [(f"{y['year']}  {m}", y[m]) for y in report["years"] for m in ("US", "UK")]
table(
    ["Period", "Signals", "Referred", "Failed", "Unresolved", "Priority", "P / N", "P / S"],
    [
        [
            name,
            g["signals"],
            g["prePeer"],
            g["failed"],
            g["missing"],
            g["priority"],
            pct(g["allPct"]),
            pct(g["supportedPct"]),
        ]
        for name, g in annual
    ],
    [65, 48, 53, 46, 67, 46, 49, 49],
    20,
    groups=(3,),
)

note(
    "‘Referred’ counts sites passing the reporting and temperature checks. Failed, unresolved "
    "and priority cases partition that column. In 2025 one US plant lacked a comparison at 75 "
    "km but failed at 100 km. The last two columns use the denominators defined in equation "
    "(2)."
)
title("How many more sites could pass?")
para(
    "All five comparable US candidates passed in 2026, as did ten of eleven in the UK. Of the "
    "eight candidates who did not advance, seven lacked a conclusive comparison. Only one "
    "failed an observed test."
)
para(
    "Let <i>M</i> denote the unresolved cases. Keep the sample, earlier decisions and "
    "observed results fixed. Counting either none or all of these cases as passes gives the "
    "following bounds. They require no assumption that cases are missing at random [7]."
)
formula("P / N   ≤   share after completion   ≤   (P + M) / N", 3)
caption(3, "Possible shares among all eligible sites")
table(
    ["Period", "US", "UK", "US minus UK, points"],
    [
        [
            y["year"],
            *[pct(y[m]["lowPct"]) + " to " + pct(y[m]["highPct"]) for m in ("US", "UK")],
            span(y["boundsDelta"]),
        ]
        for y in report["years"]
    ],
    [70, 124, 124, 137],
    21,
)

note(
    "The last column subtracts opposite endpoints of the two national ranges, in percentage "
    "points. A site without a comparison group may have no meaningful score under the stated "
    "rule. Completion is hypothetical."
)
para(
    "Even with all six outstanding cases resolved in its favour, the US could have only 11 "
    "passes out of 436. It would need 13 to match the UK minimum of 10 out of 361. In 2025, "
    "by contrast, the bounds on the difference include zero and allow either ordering."
)
title("Changing the rule changes the population")
para(
    "Removing the matching restrictions leaves the 2026 priority counts at five and ten but "
    "raises the comparable populations to 180 and 356. The US conditional rate falls 0.03 "
    "percentage points below the UK rate. Changing the rule can change the ordering even when "
    "resolving the missing cases cannot."
)


def rule_plot():
    """plot all ten specifications on a single percentage point scale."""
    global pos
    x0 = left + 201
    step = 67
    label(left, pos + 10, "Radii (km)", bold, 10)
    label(left + 114, pos + 10, "Minimum", bold, 10, ink, "centre")
    label(right, pos + 10, "US – UK", bold, 10, ink, "right")
    for tick in range(4):
        x = x0 + tick * step
        label(x, pos + 10, str(tick), roman, 10, grey, "centre")
        line(
            x, pos + 15, x, pos + 181, grey if not tick else line_colour, 0.55 if not tick else 0.3
        )
    for i, rule in enumerate(late["robustness"]):
        y = pos + 23 + i * 15 + (i // 3) * 6
        if i % 3 == 0:
            if i:
                line(left, y - 11, right, y - 11, line_colour, 0.4)
            label(
                left,
                y + 3,
                ["50 and 75", "75 and 100", "100 and 125", "Distance only"][i // 3],
                roman,
                10.4,
            )
        base = i == 4
        v = rule["supportedDelta"]
        x = x0 + step * v
        label(
            left + 114,
            y + 3,
            "5 (original)" if base else rule["minimum"],
            bold if base else roman,
            10.3,
            ink,
            "centre",
        )
        line(x0, y, x, y, accent if base else grey, 1.3 if base else 0.7)
        c.setStrokeColor(HexColor(accent if base else ink))
        c.setFillColor(HexColor(accent if base else (ink if v > 0 else "#FFFFFF")))
        c.circle(x, h - y, 3.15 if base else 2.35, stroke=1, fill=1)
        label(
            right,
            y + 3,
            f"{v:+.2f}",
            bold if base else roman,
            10.3,
            accent if base else ink,
            "right",
        )
    pos += 191


begin("Sensitivity to the choice of neighbours")
para(
    "With the same radii but only three neighbours required, one more US site reaches "
    "priority. The denominator rises from 106 to 220. The resulting US share of 2.73% falls "
    "just below the UK share of 2.82%."
)
caption(
    2, "Difference in priority rates among comparable sites, 2026 (percentage points)", "Figure"
)
rule_plot()
note(
    "Positive values indicate a higher US share. The original rule requires five neighbours "
    "within 75 and 100 km. The final row uses 75 and 100 km without matching. The UK share "
    "among all eligible sites was higher throughout. Six of ten rules reversed the ordering "
    "in 2026 and all ten did in 2025. The samples overlap."
)
title("Dependence on the weather grid")
para(
    "Removing a weather cell can change the comparison group of a plant outside it. The "
    "deletion test therefore removes each cell in turn, replaces missing neighbours where "
    "possible and repeats the screen. Every 2026 deletion preserved the reversal. Four "
    "deletions broke it in 2025."
)
caption(4, "US minus UK differences after changing the sample of cells, in percentage points")
trials = []
for y in report["years"]:
    for name, r in [("Delete", y["influence"]["reselected"]), ("Resample", y["bootstrap"])]:
        trials.append(
            [
                str(y["year"]) + "   " + name,
                f"{r['reversals']:,} / {r['valid']:,}",
                span(r["allDelta"]),
                span(r["supportedDelta"]),
            ]
        )
table(
    ["Year and test", "Reversals", "All eligible", "Both comparisons"],
    trials,
    [105, 84, 120, 123],
    20,
)

note(
    "Deletion rows give the smallest and largest differences. Resampling rows give the 2.5th "
    "and 97.5th percentiles of 5,000 draws of whole cells with replacement within each "
    "market. Each draw preserves the original peer decisions. The two ranges in a row are "
    "marginal, so their endpoints need not occur in the same draw."
)
para(
    "The 2026 priorities occupy only four US and seven UK cells. Shifting several weights can "
    "overturn the ordering. Peer links cross cell boundaries, so the ranges describe "
    "sensitivity to composition and have no calibrated confidence level [8]."
)
note(
    "Thirteen of the fifteen priorities used identical groups at both radii. Of 171 peer "
    "links, 122 fell within the target’s cell. Fourteen priorities stayed above the 100 km "
    "threshold after every single omission without replacement. Excluding seven UK locations "
    "with conflicting geography changed eight groups and no priority decisions."
)

begin("Repeat shortfalls under a fixed review budget")
para(
    "A comparison of review lists requires an outcome that can be observed without rerunning "
    "the selection rule. The outcome here is a further shortfall in January–August 2026 of at "
    "least 20% overall and at least 15% in six or more months. It uses sunlight alone. "
    "Holding the 2022–24 reference years fixed prevents a weak 2025 from lowering the 2026 "
    "benchmark."
)
para(
    "Each ranking receives the same number of places as the 2025 priority list, three in the "
    "US and eleven in the UK. Sites with unknown outcomes keep their places. The two simple "
    "rankings, by calendar and sunlight shortfall, chose the same sites in each market."
)
caption(5, "Selection in 2025 and subsequent shortfalls in 2026")
rows = []
for market in ("US", "UK"):
    groups = supplement["audit"]["markets"][market]
    for name, g in [
        ("Priority", groups["priority"]),
        ("Simple ranks", groups["sunlight"]),
        ("Unflagged ranks", groups["flagFree"]["sunlight"]),
        ("Controls", groups["controls"]),
    ]:
        rows.append(
            [
                market + "   " + name,
                g["selected"],
                g["repeats"],
                g["unknown"],
                g["strict"],
                g["priorityOverlap"],
            ]
        )
table(
    ["Selection", "Slots", "Repeats", "Unknown", "Positive only", "Overlap"],
    rows,
    [122, 51, 62, 62, 73, 54],
    19.5,
    groups=(5,),
)

note(
    "Positive only counts repeats with positive output in all eight months. Overlap counts "
    "sites also on the priority list. Unflagged ranks exclude non-positive output and failed "
    "UK certificate checks. Controls exclude initial signals and flagged records. They favour "
    "a match on state or nation, then the smallest difference in log capacity."
)
title("How zero output affects the US result")
para(
    "The simple rankings found three repeats. The priority list found two. Two of the three "
    "simple picks already carried a flag in 2025 and all three recorded a zero in 2026. Both "
    "repeats on the priority list had positive output throughout 2026."
)
para(
    "Excluding flagged sites before ranking produces a tie at two repeats each. Keeping the "
    "original rankings but requiring positive output in the outcome year gives two repeats "
    "for priority and none for either simple ranking. Both checks were chosen after seeing "
    "the results. A zero can record a genuine outage, so the second check could remove "
    "precisely the cases that warrant attention."
)
title("Overlapping UK lists")
para(
    "Ten of eleven selections were common to both lists. Three shared outcomes were unknown "
    "and cancel in the difference. One further priority outcome was unknown. The priority "
    "advantage could therefore be zero or one repeat, a range of 0 to 9.09 percentage points. "
    "The US difference of –33.33 points also amounts to one case."
)
note(
    "Across all eligible sites in 2025, 17 of 376 observed US outcomes and 15 of 347 observed "
    "UK outcomes met the repeat criterion. One US outcome and 33 UK outcomes were unknown. "
    "Only one site per market reached priority in both years under the separate rolling "
    "screen."
)

begin("Timing, estimation error and sample overlap")
title("When the certificates became available")
para(
    "This historical comparison uses one snapshot. Of the 380 eligible UK stations in 2025, "
    "28 had a January–August REGO observation whose last issue came after 31 December 2025. "
    "Those issues affected 62 station-months. The corresponding RO count was 23 stations. In "
    "total, 32 stations had a late issue in at least one scheme."
)
para(
    "None of the eleven UK priorities had a late REGO issue of its own. Six, however, used at "
    "least one neighbour within 100 km with a late issue. An analyst at the end of 2025 could "
    "not have reproduced the current file exactly. The snapshot cannot tell us whether "
    "earlier records would have supported the same decisions."
)
caption(6, "Weighted absolute percentage error in January–August generation totals")
table(
    ["Period", "Scored", "Cells", "Calendar", "Sunlight", "Pooled ridge"],
    [
        [
            str(r["year"]) + "  " + r["market"],
            r["sites"],
            r["cells"],
            pct(r["calendar"]),
            pct(r["sunlight"]),
            pct(r["pooled"]),
        ]
        for r in supplement["benchmark"]
    ],
    [77, 56, 47, 68, 72, 84],
    21,
    groups=(3,),
)

note(
    "The numerator sums absolute errors in site totals. The denominator sums reported "
    "generation across the same sites. Each pooled ridge model estimates daily yield from "
    "irradiation, weather and site attributes outside the target weather cell, with penalty "
    "0.01. The two site models can use the target’s historical generation."
)
para(
    "Sunlight reduced UK error by more than two percentage points in both years. In the US it "
    "made little difference in 2025 and raised the error slightly in 2026. The pooled model "
    "performed worse in all four comparisons, but faced a harder task. Error weighted by "
    "generation gives greater weight to large sites than the review counts do."
)
title("How wide were the historical error ranges?")
para(
    "Divide each site’s absolute error in 2025 by its expected generation. The largest ratio "
    "in each cell is its calibration error. For a 2026 target cell, exclude its own "
    "calibration error and order the remaining <i>n</i> cell errors. The error at rank 0.90 × "
    "(<i>n</i> + 1), rounded up, sets the half-width of a symmetric range around the target "
    "estimate."
)
para(
    "The median half-width was 23.68% in the US and 68.31% in the UK. All sites in a cell "
    "fell inside their respective ranges in 88.11% of US cells and 93.33% of UK cells. Both "
    "median half-widths exceed the initial 20% screening threshold. Future coverage remains "
    "unknown."
)
title("Comparing the same sites twice")
para(
    "The two cohorts share 374 US plants and 347 UK stations. Of these, 84 and 340 "
    "respectively had both comparisons in both years. Retaining the original peer groups, the "
    "restricted US and UK priority counts were 3 and 7 in 2025, and 5 and 10 in 2026. The US "
    "share remains higher in this subset, which conditions on future eligibility. The windows "
    "also share baseline observations."
)

begin("From a shortfall to a spending decision")
para(
    "A monthly shortfall cannot tell us how much electricity a repair could recover, whether "
    "the grid would accept it or what a contract would pay. The following example uses "
    "invented quantities and prices to isolate each assumption."
)
title("Energy available for sale")
para(
    "Add each site’s monthly gaps, offsetting shortfalls with months above estimate. Apply "
    "the recovery fraction to any positive balance and deduct the share still blocked by "
    "export restrictions."
)
para(
    "Suppose expected generation is 100 MWh and reported generation is 75 MWh in each of "
    "eight months. The period gap is 200 MWh. A 50% recovery would yield 100 MWh, of which "
    "20% remains blocked. The additional electricity available for sale is therefore 80 MWh."
)
caption(7, "Illustrative discounted cash flows for one site, in US dollars")
sale, npv, once, rate = worked_case()
table(
    ["Window", "MWh sold", "Sales", "Net cash", "Discounted cash"],
    [
        ["Inception", "–", "–", "–2,000", "–2,000.00"],
        ["Year 1", "80", "4,000", "3,000", "2,727.27"],
        ["Year 2", "76", "3,800", "2,840", "2,347.11"],
    ],
    [85, 87, 64, 73, 102],
    21,
)

note(
    "Each year contains one January–August delivery window. Cash flows fall at year-end. Both "
    "years include a $200 fixed cost. The initial cost is paid immediately. There is no "
    "terminal value or assumed output in the four months outside each window. Tax, financing "
    "and inflation are excluded [9]."
)
para(
    "Each additional MWh earns $50 from sales and a $2 incentive. Forgone compensation is $5 "
    "and variable cost is $7 per MWh, leaving a contribution of $40. First-year sales of "
    "$4,000 thus yield $3,000 after the fixed cost. A 5% decline in delivery reduces "
    "second-year net cash flow to $2,840."
)
title("The value of a second delivery window")
para(
    f"Discounting at 10% and deducting the $2,000 initial outlay gives a net present value of <b>${npv:,.2f}</b>. If delivery stops after the first window, the second fixed payment remains and net present value falls to <b>${once:,.2f}</b>. With no delivery, the three committed payments have a present value of –$2,347.11. With both windows, the break-even sale price is ${rate:.2f} per MWh."
)
title("Two sites exposed to the same weather")
para(
    "Reducing expected generation by 10%, leaving it unchanged or raising it by 10% gives "
    "first-year sales of $2,400, $4,000 and $5,600. Assign those outcomes illustrative "
    "weights of 25%, 50% and 25%. For two identical sites the standard deviation of combined "
    "sales is $1,600 under independent shocks. It rises to $2,262.74 if both move together."
)
para(
    "The weights are assumptions and the site list stays fixed. A real decision requires "
    "interval meters, dispatch instructions, export limits, outage records and settlement "
    "terms. A monthly shortfall alone establishes neither a fault nor a financial loss."
)
note(
    "The companion audit reproduces this example. The separate three-site example in the "
    "software uses a different cost structure and a three-year term. Both are hypothetical."
)

begin("Conclusions and prospective evaluation")
para(
    "The largest difference between the two samples lies in access to local comparisons. In "
    "2026, 330 eligible US plants lacked at least one comparison, against seven UK stations. "
    "Of the 16 candidates with both comparisons, 15 passed. In this sample the requirement "
    "excluded more candidates for lack of evidence than it rejected on observed performance."
)
para(
    "For a review team, the practical implication is to record unresolved candidates "
    "separately. Their absence from a shortlist should not count as evidence of ordinary "
    "performance. Nor does the conditional US lead imply that more US equipment failed. The "
    "two reporting systems measure different quantities and the ordering depends on the "
    "neighbour rule."
)
title("A prospective test")
para(
    "A local record fixes the 797 eligible sites, the 15 priorities, two simple rankings at "
    "the same review budget in each market and 15 matched controls. The test will score "
    "January–August 2027 against the 2023–25 sunlight baseline. Unknown outcomes retain their "
    "places. A positive lower bound on both differences in repeat rates favours priority. A "
    "negative upper bound against a simpler ranking favours that ranking. Otherwise a tie or "
    "an unresolved comparison remains possible."
)
para(
    "The evidence cut-off is 31 December 2027, with one revision to 30 June 2028. A separate "
    "blinded assessment of technical faults requires independent operator evidence. The "
    "record predates the outcome window but has no external timestamp. Its digest alone "
    "cannot establish when it was created or validate the underlying records."
)
note("Local record, SHA-256   " + supplement["registration"], 5)
title("References and data sources")
para(
    '[1]   US Energy Information Administration. Generation and plant inventories. Forms <link href="https://www.eia.gov/electricity/data/eia923/" color="#00594F">923</link>, <link href="https://www.eia.gov/electricity/data/eia860/index.php" color="#00594F">860</link> and <link href="https://www.eia.gov/electricity/data/eia860m/" color="#00594F">860M</link>.',
    10.2,
    12.2,
    3,
)
refs = [
    (
        "2",
        "Ofgem. Renewable Electricity Register. Accredited stations and certificate exports.",
        "https://rer.ofgem.gov.uk/Reports/Dashboard",
    ),
    (
        "3",
        "Ofgem. Renewable Energy Guarantees of Origin. Scheme definitions and guidance.",
        "https://www.ofgem.gov.uk/environmental-and-social-schemes/renewable-energy-guarantees-origin-rego",
    ),
    (
        "4",
        "NASA POWER. Monthly surface irradiation and air temperature. SYN1deg and MERRA-2.",
        "https://power.larc.nasa.gov/docs/services/api/temporal/monthly/",
    ),
    (
        "5",
        "Sandia PV Performance Modeling Collaborative. Performance ratio and irradiance basis.",
        "https://pvpmc.sandia.gov/modeling-guide/5-ac-system-output/pv-performance-metrics/performance-ratio/",
    ),
    (
        "6",
        "Leloux, J. et al. (2020). Performance to Peers (P2P): A benchmark approach to fault detections applied to photovoltaic system fleets. <i>Solar Energy</i> 202, 522–539.",
        "https://doi.org/10.1016/j.solener.2020.03.015",
    ),
    (
        "7",
        "Horowitz, J. L. &amp; Manski, C. F. (1998). Censoring of outcomes and regressors due to survey nonresponse: Identification and estimation using weights and imputations. <i>Journal of Econometrics</i> 84, 37–58.",
        "https://doi.org/10.1016/S0304-4076(97)00077-8",
    ),
    (
        "8",
        "Cameron, A. C. &amp; Miller, D. L. (2015). A Practitioner’s Guide to Cluster-Robust Inference. <i>Journal of Human Resources</i> 50, 317–372.",
        "https://doi.org/10.3368/jhr.50.2.317",
    ),
    (
        "9",
        "OpenStax. Principles of Managerial Accounting, §11.4. Discounted cash flows.",
        "https://openstax.org/books/principles-managerial-accounting/pages/11-4-use-discounted-cash-flow-models-to-make-capital-investment-decisions",
    ),
]

for i, text, url in refs:
    para(f'[{i}]   <link href="{url}" color="{accent}">{text}</link>', 10.2, 12.2, 3)
pos += 6
title("Reproduction and acknowledgements")
note(
    "Run <font name='Courier' size='9'>python3 -B reproduce.py</font> in the research folder to check the aggregate calculations and cell resampling. Anonymised counts cannot authenticate source records or reconstruct individual peer groups. "
    + STATUS,
    6,
)
note(
    "Other sources include DESNZ, ONS, the Renewable Energy Foundation (www.ref.org.uk), "
    "EIA/ICE, GridInfo and The AIC. Contains OS data © Crown copyright and database right "
    "2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains "
    "National Statistics data © Crown copyright and database right 2026."
)
finish()
c.save()
