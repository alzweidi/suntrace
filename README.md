# suntrace

suntrace screens solar sites for unusually low output. in a study of 797 sites, the uk had the higher priority review rate. count only sites with enough neighbours for comparison and the us leads.

**the same fifteen sites make the shortlist either way.**

[offline demo](Suntrace.html) · [69-second walkthrough](examples/walkthrough.mp4) · [working paper](research/Suntrace-paper.pdf) · [reproduce the figures](#check-the-result)

![the same five us and ten uk priorities, counted first among all eligible sites and then among those with both local comparisons](examples/study.png)

on github, open the demo link and choose **download raw file**. open the saved file in a browser. it starts with a fictional investigation. choose **study** for the real figures.

## where the ranking changes

a site reaches priority when a persistent gap between reported and expected generation survives reporting checks, a temperature adjustment and two comparisons with nearby sites.

in january–august 2026, just 24% of eligible us plants had both comparisons, against 98% of uk stations.

| question | us | uk |
| --- | ---: | ---: |
| how often did an eligible site reach priority? | 5 / 436 = 1.15% | 10 / 361 = 2.77% |
| how often did a site with both comparisons reach priority? | 5 / 106 = 4.72% | 10 / 354 = 2.82% |

most of the us exclusions happen before matching. 256 plants had too few neighbours within 75 km. requiring the same mounting type and balancing authority removed another 74. uk neighbours had to be in the same constituent nation.

**try to break the result.** in **study**, keep the radii at 75 and 100 km and lower the minimum from five neighbours to three. the us gains a priority case, but the comparison group more than doubles. six out of 220 is 2.73%, just below the uk’s 2.82%. the reversal holds under six of the ten rules tested.

**what about missing comparisons?** of the 23 sites that reached the peer checks under the original rule, 15 passed, one failed and seven remained unresolved. even if all six unresolved us cases passed, 11 out of 436 is 2.52%. the uk already has 2.77%. that bound holds the earlier screening decisions fixed.

these are review rates in a selected sample. the reporting systems differ, and neither rate tells us how often solar equipment fails.

## check the result

from the project root, run this with python 3.11 or later. it uses the standard library and needs no download.

```sh
python3 -B research/reproduce.py
```

the [audit notes](research/AUDIT.md) explain how to reproduce the bounds, remove one weather cell at a time and resample whole cells. in 2026 the reversal survives all 215 single-cell deletions with peers reselected, and 3,678 of 5,000 draws with peers held fixed. the second figure measures sensitivity to the weight of each cell.

the [counts](research/evidence.json) and [supplement](research/supplement.json) let you check the arithmetic. they cannot authenticate a meter reading or reconstruct the original peer groups. raw records, real site names and review notes stay private.

in the [historical replay](research/Suntrace-paper.pdf), a simple ranking found three repeat us shortfalls in three picks. the priority screen found two. all three simple picks included a zero.

## follow one site

at [copper finch](examples/demo-preview.png), select july. the estimate multiplies that month’s sunlight by the median output per unit of sunlight in the same month over the previous three years. months above estimate offset those below it. the screen requires a gap of at least 20% overall and at least 15% in six of eight months.

- on the [map](examples/peer-map.png), remove each neighbour in turn. the adjusted gap stays between 22.36% and 23.81%.
- switch to willow reach to see why uk certificate coverage matters. the ro series checks the rego figure. adding both would count the same electricity twice.
- switch to juniper wash. a reported zero stays in the calculation and blocks a value scenario. a missing reading leaves the month unobserved.

all 20 site examples are fictional. the study uses a 19 december 2026 snapshot of preliminary us eia net generation, uk ofgem certified output and nasa power weather data. the paper describes the eligibility rules and source vintages.

## would you spend $2 million?

open [finance](examples/finance.png) and choose **load three-site example**. assume 50% recovery, 20% blocked from export and $40 per delivered megawatt-hour. first-year gross sales would be $1,486,556.

| change one assumption, keeping the three-year cost commitment | net present value |
| --- | ---: |
| delivery in three january–august windows | +$1,243,112 |
| delivery in the first window only | −$872,927 |
| reduce expected generation by 10% throughout | −$5,482 |
| include only the site that passed both peer checks | −$1,325,288 |

the two sites without enough neighbours account for 77% of the estimated gap. they also share a weather cell. select **priority only** to remove both, or export the csv to check each contribution. see the [cash flows and assumptions](FINANCE.md) for the break-even price and shared weather test.

confirming a loss or a remedy would require meter records, dispatch instructions, contract terms and an engineering investigation.

## build and test

python runs the [screen](src/model.py) and [peer selection](src/selection.py) on [fictional records](src/demo.py). the browser handles the [map](src/web/explore.mjs), [study](src/web/study.mjs) and [cash flows](src/web/finance.mjs). the [builder](src/portfolio.py) checks the research and media against reviewed digests.

run the tests from the project root with python 3.11+ and node 22.

```sh
python3 -B -m unittest discover -s tests
node --test tests/*.test.mjs
```

to rebuild the html and source zip in `portfolio/` and run the browser checks, install the build tools once.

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

the [licence](LICENSE) permits personal study, non-commercial research and teaching, independent verification and private evaluation. **commercial use requires a separate written agreement and payment of the agreed fee.** contact [alzweidi](https://github.com/alzweidi) for terms.

[geist](src/GEIST-LICENSE.txt), [lucide](src/LUCIDE-LICENSE.txt) and [natural earth](BASEMAP.md) retain their own terms. the paper includes the data acknowledgements and disclosure of assistance.
