# From an estimated gap to a spending limit

How much could a proposed intervention justify spending upfront? The
calculator tests that question against explicit assumptions. An estimated
gap can come from weather, reporting, dispatch or a model error. It does
not establish that a plant has a fault or that an intervention can recover
electricity. Gross value, operating margin and discounted cash flow are
separate hypothetical results.

## Start with the downside

1. Set recovery to zero. Gross value should be zero. Upfront and annual
   commitments still count against the project.
2. Set compensation per MWh equal to the flat price and leave incentives
   and variable costs at zero. Any extra sales would replace compensation
   of equal value, so operating margin is zero.
3. Enter a longer horizon. Compare the result with the case where only the
   first January–August window contributes energy. If the investment needs
   the gap to recur, investigate that assumption before relying on the NPV.

## Worked example

Every number in this example is invented. Use a single currency throughout.

| Step | Calculation | Result |
| --- | --- | ---: |
| Eight-month gap | 8 × (100 MWh estimated − 75 MWh observed) | 200 MWh |
| Technically recovered | 200 × 50% | 100 MWh |
| Deliverable after dispatch restrictions | 100 × (1 − 20%) | 80 MWh |
| Gross energy value | 80 × 50 per MWh | 4,000 |
| Operating margin | 80 × (50 price + 2 incentives − 5 compensation − 7 variable cost) | 3,200 |
| First year net cash flow | 3,200 − 200 fixed costs | 3,000 |
| Second year if the gap repeats | 3,200 × 95% − 200 | 2,840 |

Pay 2,000 today. With an annual discount rate of 10%, a two-year term and
5% annual degradation, the incremental net present value is
**−2,000 + 3,000 / 1.10 + 2,840 / 1.10² = 3,074.38**.
With no further energy after the first window, the second year's fixed
cost remains. NPV falls to **−2,000 + 3,000 / 1.10 − 200 / 1.10² = 561.98**.

Keeping all other inputs fixed, the repeat case breaks even at a flat price
of **27.32 per MWh**, a recovery share of **21.65%**, or an upfront spend
of **5,074.38**. These are alternative one-input thresholds. Combining them
would change the answer.

## Eligibility and pricing

The calculation accepts one or more distinct, eligible site details from
a single market and data source. It checks the catalogue's pricing and
screening decisions, monthly reconciliation, positive observations, weather
cell and matching currency. All sites must cover the same January–August
window. The selection fails as a whole if a site cannot be priced.

UK certified output uses the usable single-month REGO series. All eight
RO observations must be present and their combined MWh must agree within
5%. The two schemes can rely on the same meter. Adding their energy would
double count output.

A flat price applies to each site's net period gap. Above-estimate months
offset lower months before any floor. A negative custom price passes
through, so additional delivery can reduce gross value. Generic low,
central and high rates are uniform sensitivities. The separate reference
option requires a supplied rate for every month of every selected site and
eight matching reconstruction checks. It prices each signed monthly gap
before summing. Historical reference rates do not establish a settlement
price. The fictional walkthrough has no such references.

The model applies recovery first. One haircut then removes the share of
technically recovered energy assumed to be unavailable for export due to
dispatch or curtailment. Do not enter the same constraint twice. A zero
haircut leaves all recovered MWh available. A 100% haircut leaves none.
Incentives add to value only on delivered MWh. Compensation already earned
but given up on those MWh and incremental variable costs reduce the margin.
The model retains negative margins.

## Discounting and break-even

Each year contains one January–August window. The default term is one
year. No September–December energy is inferred. A longer term explicitly
assumes the same opportunity returns, with constant unit economics and
declining volume. The model discounts each net operating cash flow at
year-end. One upfront portfolio cost is charged today and one portfolio
fixed cost is charged at the end of every committed year.

Let `E` be first-window deliverable MWh, `M` its operating margin before
fixed cost, `U` upfront cost, `F` annual fixed cost, `d` annual discount
rate and `g` degradation. Rates in these formulas are fractions. Sum
over years `t = 1 … H`.

| Quantity | Formula |
| --- | --- |
| Discounted volume factor `A` | Σ (1 − g)^(t−1) / (1 + d)^t |
| PV of fixed commitments `B` | Σ F / (1 + d)^t |
| Incremental NPV | M × A − B − U |
| No-repeat NPV | M / (1 + d) − B − U |
| Break-even flat price | (U + B) / (E × A) + compensation + variable cost − incentive |
| Break-even recovery in percent | 100 × (U + B) / (margin at full recovery after haircut × A) |
| Upfront spending limit | M × A − B |

No delivered energy means no break-even flat price. A nonpositive full
recovery margin gives no positive recovery hurdle. A requirement over 100%
is infeasible. Negative operating present value after fixed costs means
even a zero upfront cost would not produce a nonnegative NPV. Those
undefined thresholds return `null`. No terminal value, tax, financing,
inflation, currency conversion or additional seasonal production is assumed.

## How much does shared weather matter?

The three stress cases move estimated sunlight-based output by −s%, 0 and
+s%, leaving measured output fixed. They reprice the same selected sites
without rerunning the screen. For each site, a zero or negative net stressed
gap supplies no extra energy or gross value. One site's excess cannot
cancel another site's positive stressed opportunity.

The table moves every site together. Its illustrative weights are 25%,
50% and 25%. They define a reproducible sensitivity exercise, with no
claim to be measured probabilities, confidence bounds or predictive
percentiles. The same stress persists across all assumed repeat windows.

The calculator also reports exact weighted means and population standard
deviations under two dependence assumptions. For the shared-cell case,
sum the sites in each weather cell separately for each stress, then
calculate the cell variance. Add those variances across independent cells
and take the square root. For the independent-site comparison, repeat with
each site in its own group. The two assumptions have the same mean. Their
spread can differ. For NPV, apply the same calculation to operating margins
and multiply the spread by the discounted volume factor. Fixed commitments
do not change across stress states.

In the worked example, a 10% shift gives gross values of **2,400, 4,000
and 5,600**. Two identical sites sharing one cell have a gross standard
deviation of **2,262.74**. Treating the same sites as independent gives
**1,600**. One standalone site has identical results under either rule.

Cell concentration uses shares of the original estimated MWh gap. The
effective number of cells is one divided by the sum of squared shares.
Two equal cells yield two. Concentrating the entire gap in a single cell
yields one. A weather cell is a modelling group. It does not establish
common ownership, a shared dispatch node or measured correlation.

## Reproduce the arithmetic

Run the following from the project root with Node.js 20 or later and
Python 3.10 or later.

```sh
node --test tests/finance.test.mjs
```

The browser module `src/web/finance.mjs` exports `finance(details, options)`
and `financeDefaults`. The default illustration uses a central price,
50% recovery, 0% haircut, 8% discount, one window, 0% degradation,
10% stress and zero costs, incentives and compensation. They are editable
assumptions. The tests use invented records and the two fictional example
markets. They do not require an operator account or a network connection.

A commercial assessment would require interval meters, feasible output,
dispatch and export limits, the actual settlement terms, curtailment
payments and intervention costs. Monthly data cannot resolve those inputs.
