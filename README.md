# suntrace

by abedalaziz alzweidi

suntrace estimates how much electricity a solar site would usually produce given the sunlight it received. if output falls short, it checks whether nearby sites saw a similar drop.

five us plants and ten uk stations qualified for priority review from january to august 2026. the uk had the higher review rate across all 797 eligible sites. count only sites with enough comparable neighbours and the us rate comes out higher. **only the denominator changes.**

[offline demo](Suntrace.html) · [69-second walkthrough](examples/walkthrough.mp4) · [working paper](research/Suntrace-paper.pdf) · [reproduce the figures](#check-the-result)

![the same five us and ten uk priorities, counted first among all eligible sites and then among those with both local comparisons](examples/study.png)

on github, open the offline demo link, choose **download raw file** and open the saved file in a browser. the first site is fictional. choose **study** to explore the anonymised results from real sites.

## where the ranking changes

suntrace checks each site against at least five comparable neighbours within 75 km, then repeats the check within 100 km. to qualify for review, the estimated shortfall must remain at least 20% in both comparisons and after a separate temperature adjustment. reporting checks also apply.

only 24% of eligible us plants had enough neighbours for both checks, compared with 98% of uk stations.

| share reaching priority review | us | uk |
| --- | ---: | ---: |
| among all eligible sites | 5 / 436 = 1.15% | 10 / 361 = 2.77% |
| among sites with both comparisons | 5 / 106 = 4.72% | 10 / 354 = 2.82% |

of the 330 us plants without both comparisons, 256 had fewer than five eligible neighbours within 75 km. the other 74 fell short when matching on mounting type and balancing authority. uk neighbours had to be in the same constituent nation.

in **study**, keep the radii at 75 and 100 km and lower the minimum from five neighbours to three. one more us plant qualifies for review, but the number with both comparisons rises from 106 to 220. the us share falls to 6 / 220 = 2.73%, just below the uk’s 2.82%. the ranking reverses under six of the ten rules tested.

under the original rule, 23 sites reached the local checks. fifteen passed, one failed and seven lacked enough evidence for a decision. six of those seven were us plants. even if all six passed, the us rate across all eligible plants would reach only 11 / 436 = 2.52%, below the uk’s 2.77%. this calculation keeps all earlier screening decisions fixed.

the two countries use different reporting systems. these review rates describe a selected sample and cannot tell us how often solar equipment fails.

## check the result

run the audit from the project root with python 3.11 or later. it uses only the standard library and works offline.

```sh
python3 -B research/reproduce.py
```

the audit checks the two input files against their published checksums before repeating the calculations. two [sensitivity checks](research/AUDIT.md) show how much the result depends on geography.

- remove one weather cell at a time and reselect neighbours. the 2026 reversal survives all 215 deletions.
- resample whole cells with replacement and keep the original neighbours. the reversal survives 3,678 of 5,000 draws. this tests sensitivity to the weight of each cell.

the [counts](research/evidence.json) and [supplement](research/supplement.json) let you check the arithmetic, including how the counts changed when neighbours were reselected. the files contain too little detail to reconstruct the peer groups or verify individual meter readings. raw records, site names and review notes stay private.

## did the screen pick better sites for review?

in the [historical replay](research/Suntrace-paper.pdf), all three us plants with the largest percentage shortfalls in 2025 fell short again in 2026. two of the three priority plants did. both lists used the same 2022–24 baseline to judge the 2026 results.

all three plants in the simple ranking reported zero output in at least one month of 2026. if a repeat requires positive output every month, the priority list finds two repeats and the simple ranking finds none. this extra test was chosen after the results were known. it could exclude a genuine outage.

the working paper has not been peer reviewed.

## follow one site

select july in the first investigation, [copper finch](examples/demo-preview.png). for each july from 2023 to 2025, divide output by solar irradiation. the middle of the three ratios comes from 2025. multiply it by the irradiation in july 2026.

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

in [finance](examples/finance.png), select **us** and choose **load three-site example**. the three fictional plants have a combined estimated gap of 92,909.78 megawatt-hours. recovering half and losing 20% of that recovery to export limits leaves 37,163.91 megawatt-hours to sell. at $40 per megawatt-hour, first-year gross sales would be $1,486,556.

the project costs $2 million upfront and $30,000 a year for three years. each megawatt-hour sold contributes $35 after variable costs and forgone compensation. if deliveries continue, they fall by 1% each year. the discount rate is 8%.

| scenario with the same three-year cost commitment | net present value |
| --- | ---: |
| delivery in three january–august windows | +$1,243,112 |
| delivery in the first window only | −$872,927 |
| three windows with expected generation 10% lower | −$5,482 |
| three windows with only the site that passed both peer checks | −$1,325,288 |

cinder bench and saltbush flats account for 77% of the estimated gap. they share a weather cell and have just one comparable neighbour each. export the scenario csv to check each site’s contribution. then choose **priority only** in the site selector to see what happens if only copper finch delivers and the three-year cost commitment stays in place. the [cash flows and assumptions](FINANCE.md) explain the break-even price and the shared weather test.

these scenarios establish neither a fault nor a loss. investigating either would require meter records, dispatch instructions, contract terms and an engineering review.

## build and test

python runs the [screen](src/model.py) and [peer selection](src/selection.py) on [fictional records](src/demo.py). the browser handles the [map](src/web/explore.mjs), [study](src/web/study.mjs) and [cash flows](src/web/finance.mjs). the [builder](src/portfolio.py) checks the study files and media against their checksums.

run the tests from the project root with python 3.11+ and node 22.

```sh
python3 -B -m unittest discover -s tests
node --test tests/*.test.mjs
```

run the first two commands once to install the build tools and browsers. the final three rebuild the html and source zip in `portfolio/` and run the browser checks.

```sh
npm install --no-save --no-package-lock esbuild@0.28.1 playwright@1.66.1
npx playwright install chromium webkit
python3 -B -m src.portfolio
node tests/portfolio.cjs
node tests/study.cjs
```

the browser tests cover the worked cases, both years and all ten rules. you can also rebuild the paper and record the walkthrough.

- **paper** — with reportlab 5.1.3 installed, run `python3 -B research/paper.py portfolio/paper.pdf`.
- **walkthrough** — with ffmpeg and ffprobe installed, run `node tests/record-demo.cjs` after building.

## licence

suntrace is source-available under an [evaluation and non-commercial research licence](LICENSE). you can run it for personal study, non-commercial teaching, independent verification and private evaluation within those terms. **commercial use requires a separate written agreement and payment of the agreed fee.** redistribution and public hosting require prior written permission except where the licence allows them. contact [alzweidi](https://github.com/alzweidi) for terms.

[geist](src/GEIST-LICENSE.txt), [lucide](src/LUCIDE-LICENSE.txt) and [natural earth](BASEMAP.md) retain their own terms. the working paper lists the data sources and acknowledgements.
