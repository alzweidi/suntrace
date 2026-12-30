# Replay the comparison offline

For the working paper, run `python3 -B research/reproduce.py` from the project root. This first checks the exact bytes of both JSON files against the SHA-256 digests for the edition. It then recomputes the selection statistics below and compares the shared counts in the supplement. A matching digest establishes which files were used. It does not validate meter readings or recreate the underlying site data.

## Check the selection arithmetic separately

Keep `verify.py` and `evidence.json` together. From the directory above `research`, run the following with Python 3.10 or later.

```sh
python3 -B research/verify.py
```

The script uses the standard library, reads the JSON next to it and makes no network requests. To audit another copy, supply its path as a positional argument. All checks run before the first finding is printed. An inconsistency produces an error on standard error and a nonzero exit code. A selection-only file omits the two rehearsal findings.

## What to look for

In January–August 2026, switching the denominator from every eligible site to those with both peer comparisons changes the US priority rate from **5/436** to **5/106**. The UK rate changes from **10/361** to **10/354**. The ordering reverses. The priority counts stay fixed.

1. **Check the funnel.** Every site that cleared the pre-peer checks either passed, had a known peer failure or had an unresolved peer result. A known failure on either test settles the decision even if the other is missing. The bounds divide priorities alone, then priorities plus unresolved cases, by the full eligible count. The US minus UK range pairs opposite endpoints.
2. **Vary the rule.** The verifier checks the ten supplied comparisons, including the baseline. Three neighbour minima (3, 5, 7) cross three radius pairs (50/75, 75/100, 100/125 km). The last comparison drops matching restrictions at the baseline minimum of five and radii of 75 and 100 km. Only a strictly negative overall difference and strictly positive supported difference count as a reversal. Six rules show it in 2026.
3. **Remove one weather cell.** Each anonymous `cellCounts` row gives eligible, supported and priority counts. Remove each row once from its market. For the reselection calculation, also add the aligned pair in `reselectionChanges` to the surviving supported and priority counts. Check both ranges of differences and the number of reversals. All 215 deletions in 2026 retain the reversal under each method.
4. **Change cell weights.** For each year seed Python’s random generator with `20261219 + year`. For each of 5,000 draws sample whole rows with replacement, US first and UK second. Draw each market’s original row count. Select index `int(random() * count)` using the published order, including duplicate rows. Keep peer results fixed. Exclude draws with an undefined denominator. For each difference use ranks ⌈0.025 × valid⌉ and ⌈0.975 × valid⌉, counting from one. The 2026 reversal survives 3,678 draws. These percentiles describe sensitivity to cell weights. They have no guaranteed statistical coverage.
5. **Check repeated observations.** Cross-year overlap counts must be consistent with both annual samples. In the optional retrospective rehearsal, check group sizes, usable and unknown outcomes, rates and bounds. Shared unknowns cancel when comparing equal-sized lists. For each pair the overlap minus the largest possible shared known count gives a lower bound on shared unknowns, floored at zero. The upper bound is the smallest of the overlap and each list’s unknown count. The bounds coincide in these data. The verifier rejects an ambiguous disclosure.

Counts and reversal flags must agree exactly. Numerical rates and endpoints use an absolute tolerance of one billionth of a percentage point. The output rounds percentages for reading.

## Limits

This audit reproduces aggregate arithmetic and resampling. It cannot authenticate source records, identify shared sites, rerun matching, verify supplied neighbour changes, establish physical causes or confirm losses. The two markets use different reporting units. The years share many sites and the retrospective outcomes were already available. Treat the results as evidence about review selection. Preserve the anonymity of small cells.
