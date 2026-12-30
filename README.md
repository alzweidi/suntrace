# suntrace

by abedalaziz alzweidi

suntrace checks monthly solar output against the same site’s history, adjusted for sunlight. then it asks whether nearby sites saw a similar drop.

of 797 eligible sites, five us plants and ten uk stations reached priority review. the uk had the higher rate overall. restrict the comparison to sites with enough neighbours and the us leads. **the same fifteen sites appear on both lists.**

[offline demo](Suntrace.html) · [69-second walkthrough](examples/walkthrough.mp4) · [working paper](research/Suntrace-paper.pdf) · [reproduce the figures](#check-the-result)

![the same five us and ten uk priorities, counted first among all eligible sites and then among those with both local comparisons](examples/study.png)

on github, follow the offline demo link and choose **download raw file**. open the saved file in a browser. the demo starts with a fictional site. choose **study** for the real, anonymised results.

## where the ranking changes

a site needs at least five comparable neighbours within 75 km and again within 100 km. a shortfall must survive both local comparisons as well as the reporting and temperature checks.

in january–august 2026, just 24% of eligible us plants had both comparisons, against 98% of uk stations.

| share reaching priority review | us | uk |
| --- | ---: | ---: |
| among all eligible sites | 5 / 436 = 1.15% | 10 / 361 = 2.77% |
| among sites with both comparisons | 5 / 106 = 4.72% | 10 / 354 = 2.82% |

of the 330 us plants missing a comparison, 256 had fewer than five eligible neighbours within 75 km. the other 74 fell short once neighbours had to match on mounting type and balancing authority. uk neighbours had to be in the same constituent nation.

in **study**, keep the radii at 75 and 100 km and lower the minimum from five neighbours to three. one more us plant qualifies for review, but the comparison group more than doubles. the us share falls to 6 / 220 = 2.73%, just below the uk’s 2.82%. the ranking reverses under six of the ten rules tested.

under the original rule, 23 sites reached the peer checks. **only one failed an observed test.** fifteen passed and seven lacked enough evidence for a decision. even if all six unresolved us cases passed, the us share would reach only 11 / 436 = 2.52%, below the uk’s observed 2.77%. this bound holds the earlier screening decisions fixed.

the two countries use different reporting systems. these review rates describe a selected sample and cannot tell us how often solar equipment fails.

## check the result

run the audit from the project root with python 3.11 or later. it uses only the standard library and works offline.

```sh
python3 -B research/reproduce.py
```

the audit checks both input files against the digests for this edition, then replays the calculations. two [sensitivity checks](research/AUDIT.md) ask how much the result depends on geography.

- remove one weather cell at a time and reselect neighbours. the 2026 reversal survives all 215 deletions.
- resample whole cells with replacement and keep the original neighbours. the reversal survives 3,678 of 5,000 draws. this tests sensitivity to the weight of each cell.

the [counts](research/evidence.json) and [supplement](research/supplement.json) let you check the arithmetic, including the supplied changes after reselection. you cannot reconstruct the peer groups or authenticate meter readings from these files. raw records, site names and review notes stay private.

**does the screen beat a simple ranking?** in the [historical replay](research/Suntrace-paper.pdf), all three us sites with the largest percentage shortfalls in 2025 fell short again in 2026. two of the three priority sites did. each site in the simple ranking recorded a zero. requiring positive output in every follow-up month reverses the result. that condition was added after examining the outcomes. a zero can reflect a real outage.

the working paper has not been peer reviewed.

## follow one site

select july at [copper finch](examples/demo-preview.png), the fictional plant that opens the demo. divide output by irradiation for each of the three previous july readings. the middle ratio comes from 2025. multiply it by the july 2026 irradiation to see how the estimate was made.

```text
estimated output    (12,867 ÷ 218.6368) × 238.4272  =  14,031.69 megawatt-hours
estimated gap        14,031.69 − 9,822              =   4,209.69 megawatt-hours
```

one month cannot put a site on the shortlist. the initial screen requires a shortfall of at least 20% overall and at least 15% in six or more of the eight months. months above the estimate offset shortfalls elsewhere.

- on the [map](examples/peer-map.png), remove each neighbour in turn. the adjusted gap stays between 22.36% and 23.81%.
- switch to willow reach to check uk certificate coverage. the ro series cross-checks the rego figure. adding them would double-count electricity.
- switch to juniper wash. a reported zero stays in the calculation and blocks a value scenario. a missing reading leaves the month unobserved.

all 20 demo sites are fictional. the study uses a 19 december 2026 snapshot of preliminary us eia net generation, uk ofgem certified output and nasa power weather data. the paper details the eligibility rules and source dates.

## would you spend $2 million?

in [finance](examples/finance.png), select **us** and choose **load three-site example**. assume you recover half the estimated gap, then lose 20% of that recovery to export limits. at $40 per delivered megawatt-hour, first-year gross sales would be $1,486,556.

the fictional project costs $2 million upfront and $30,000 a year for three years. after variable costs and forgone compensation, each delivered megawatt-hour contributes $35. delivery declines 1% each year it recurs. the discount rate is 8%.

| scenario with the same three-year cost commitment | net present value |
| --- | ---: |
| delivery in three january–august windows | +$1,243,112 |
| delivery in the first window only | −$872,927 |
| three windows with expected generation 10% lower | −$5,482 |
| three windows with only the site that passed both peer checks | −$1,325,288 |

the two sites without enough neighbours account for 77% of the estimated gap and share a weather cell. export the scenario csv to check each site’s contribution. then open the site selector and choose **priority only** to exclude both. see the [cash flows and assumptions](FINANCE.md) for the break-even price and the shared weather test.

these scenarios establish neither a fault nor a loss. investigating either would require meter records, dispatch instructions, contract terms and an engineering review.

## build and test

python runs the [screen](src/model.py) and [peer selection](src/selection.py) on [fictional records](src/demo.py). the browser handles the [map](src/web/explore.mjs), [study](src/web/study.mjs) and [cash flows](src/web/finance.mjs). the [builder](src/portfolio.py) checks the research and media against reviewed digests.

run the tests from the project root with python 3.11+ and node 22.

```sh
python3 -B -m unittest discover -s tests
node --test tests/*.test.mjs
```

to rebuild the html and source zip in `portfolio/` and run the browser checks, install the build tools once with the first two commands. rerun the last three after changes.

```sh
npm install --no-save --no-package-lock esbuild@0.28.1 playwright@1.66.1
npx playwright install chromium webkit
python3 -B -m src.portfolio
node tests/portfolio.cjs
node tests/study.cjs
```

the browser tests cover the worked cases, both years and all ten rules. two optional steps recreate the supporting material.

- **paper** — with reportlab 5.1.3 installed, run `python3 -B research/paper.py portfolio/paper.pdf`.
- **walkthrough** — with ffmpeg and ffprobe installed, run `node tests/record-demo.cjs` after building.

## licence

suntrace is source-available under an [evaluation and non-commercial research licence](LICENSE). you can run it for personal study, non-commercial teaching, independent verification and private evaluation within those terms. **commercial use requires a separate written agreement and payment of the agreed fee.** redistribution and public hosting require prior written permission except where the licence allows them. contact [alzweidi](https://github.com/alzweidi) for terms.

[geist](src/GEIST-LICENSE.txt), [lucide](src/LUCIDE-LICENSE.txt) and [natural earth](BASEMAP.md) retain their own terms. the working paper lists the data sources and acknowledgements.
