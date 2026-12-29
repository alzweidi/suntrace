"""typeset this edition from its two fixed aggregate disclosures, entirely offline."""
from hashlib import sha256
from pathlib import Path
import sys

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
        raise ValueError("Results changed. Review the text and tables before issuing a new edition.")

dest = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "Suntrace-paper.pdf"
dest.parent.mkdir(exist_ok=True, parents=True)
c = canvas.Canvas(str(dest), pagesize=A4, invariant=1, pageCompression=1)
c.setTitle("Who gets a solar performance review? Geographic selection in US and UK screening")
c.setAuthor("Suntrace research project")
c.setCreator("Suntrace | Working paper series")
c.setDateFormatter(lambda *args: "D:20261229")
c.setSubject("Working paper 01. Descriptive results from a fixed reporting snapshot.")
w, h = A4
left = 49
right = w-left
body = right-left
ink, blue, rust = "#142E42", "#135C9D", "#A9481C"
grey, border, pale = "#465D6B", "#C9D6DD", "#F0F5F7"
A, B, T, U = "Helvetica", "Helvetica-Bold", "Times-Roman", "Times-Bold"
early, late = report["years"]
page = 0
pos = 0


def line(x1,y1,x2,y2,col=border,lw=.55):
    c.setLineWidth(lw)
    c.setStrokeColor(HexColor(col))
    c.line(x1,h-y1,x2,h-y2)


def fill(x,y,dx,dy,col):
    c.setFillColor(HexColor(col))
    c.rect(x,h-y-dy,dx,dy,fill=1,stroke=0)


def label(x,y,text,font=A,size=10,col=ink,align="left"):
    c.setFont(font,size)
    c.setFillColor(HexColor(col))
    {"left":c.drawString,"right":c.drawRightString,"centre":c.drawCentredString}[align](x,h-y,str(text))


def para(text,size=11.8,leading=15.3,space=9,font=T,color=ink):
    global pos
    p=Paragraph(text,ParagraphStyle("body",fontName=font,fontSize=size,leading=leading,
                textColor=HexColor(color),splitLongWords=False))
    _,dy=p.wrap(body,1000)
    p.drawOn(c,left,h-pos-dy)
    pos+=dy+space


def note(text,space=10):
    para(text,9.4,12.3,space,A,grey)


def title(text):
    global pos
    pos+=4
    label(left,pos+13,text,B,13,ink)
    pos+=22


def tag(text):
    global pos
    label(left,pos+9,text,B,9,rust)
    pos+=20


def begin(section,name,subtitle=None):
    global page,pos
    if page:
        finish()
    page+=1
    c.bookmarkPage(str(page))
    c.addOutlineEntry(name,str(page))
    fill(left,29,10,10,rust)
    label(left+16,38,"SUNTRACE",B,10)
    label(left+91,38,"WORKING PAPER    /    01",A,9,grey)
    label(right,38,section.upper(),B,9,grey,"right")
    line(left,50,right,50,ink,.8)
    pos=66
    if subtitle:
        if stringWidth(name,U,26)>body: raise ValueError(name)
        label(left,pos+23,name,U,26)
        pos+=34
        para(subtitle,11.2,15,15,A,grey)


def finish():
    if pos>782: raise ValueError(f"Page {page} overflow at {pos}")
    print(f"p{page} body ends at {pos:.0f}")
    line(left,790,right,790)
    label(left,806,"29 DECEMBER 2026     /     RESEARCH DRAFT     /     V1.0",B,8.2,grey)
    label(right,806,f"{page:02d}    /    09",B,8.5,ink,"right")
    c.showPage()


def table(headers,rows,widths,rh=21,highlight=(),size=9.6):
    global pos
    sizes=[body*n/sum(widths) for n in widths]
    for j,row in enumerate([headers,*rows]):
        if j==0: fill(left,pos,body,rh,ink)
        elif j in highlight: fill(left,pos,body,rh,"#E4F0F8")
        elif j%2==0: fill(left,pos,body,rh,pale)
        x=left
        for i,(text,dx) in enumerate(zip(row,sizes,strict=True)):
            font=B if j==0 or j in highlight else A
            fs=size-.4 if j==0 else size
            if stringWidth(str(text),font,fs)>dx-9: raise ValueError([page,text,dx])
            label(x+6 if not i else x+dx-6,pos+rh/2+fs*.34,text,font,fs,
                  "#FFFFFF" if j==0 else ink,"left" if not i else "right")
            x+=dx
        pos+=rh
    line(left,pos,right,pos)
    pos+=9


def formula(text):
    global pos
    fill(left,pos,body,32,pale)
    fill(left,pos,2,32,blue)
    label(left+body/2,pos+20,text,B,10.8,ink,"centre")
    pos+=42


def pct(v):
    return f"{v:.2f}%"


def span(interval):
    return " to ".join(f"{n:+.2f}" for n in interval)


def slope():
    global pos
    x1=left+135
    x2=right-135
    y=lambda p:pos+145-24*p
    for x,heading in [(x1,"All eligible sites"),(x2,"Both comparisons available")]:
        label(x,pos+10,heading,B,10,ink,"centre")
        line(x,pos+23,x,pos+135)
    for market,col in (("US",blue),("UK",rust)):
        g=late[market]
        l,r=y(g["allPct"]),y(g["supportedPct"])
        if market=="UK": c.setDash(5,3)
        line(x1,l,x2,r,col,2)
        c.setDash()
        for x,z,d,k,n in [(x1,l,-1,"allPct","eligible"),(x2,r,1,"supportedPct","supported")]:
            align="right" if d<0 else "left"
            c.setFillColor(HexColor(col))
            c.circle(x,h-z,4,stroke=0,fill=1)
            label(x+d*12,z+1,market+"   "+pct(g[k]),B,13,col,align)
            label(x+d*12,z+15,f'{g["priority"]} of {g[n]}',A,10,grey,align)
    pos+=154


begin("Selection and screening","Who gets a solar performance review?")
label(left,94,"Who gets a solar performance review?",U,30)
pos=107
para("Geographic selection in a US and UK comparison of photovoltaic output",13.5,18,14,A,grey)
tag("ABSTRACT")
para("A screening rule that asks for five comparable neighbours has a geographic consequence. Of 436 eligible US reporting identities in January–August 2026, just 106 had both required local comparisons. The corresponding UK count was 354 of 361. The UK produced more review priorities per eligible site. Among sites with both comparisons, the US produced more. This reversal survives deleting any one weather cell, yet disappears under four of ten plausible peer rules.",12.3,16)
para("A second question yields a different answer. Even if all six unresolved US candidates passed, the US share would remain below the observed UK share. The reversal describes access to a comparison. It cannot identify the relative incidence of technical faults. In a historical replay, the preferred ranking also depends on whether the endpoint includes zero-output months.",12.3,16,15)
tag("FIGURE 1     /     PRIORITY SHARE IN 2026")
slope()
note("The same five US and ten UK priorities appear on both sides. The difference, US minus UK, moves from –1.62 to +1.89 percentage points. Lines join two definitions within one period.")
title("Why this matters for a review team")
para("When budgets are tight, an unresolved site can fall out of a shortlist simply because it lacks neighbours. A defensible process records two queues. One contains cases with corroborating comparisons. The other records missing comparisons and the evidence needed to resolve them. Reporting both counts prevents the second group from disappearing into a national performance statistic.")
tag("SCOPE AND VERIFICATION")
note("Study unit · Reporting identity. Source vintage · 19 December 2026. Scope · Two retrospective eight-month windows. Financial illustrations in this paper use invented terms. The study contains no operator verification of a fault or a loss.")

note("A companion includes anonymised cell counts and a standalone Python audit. It reproduces the denominator change, the bounds and 10,000 resampling draws across the two years. Source-level review still requires the private snapshot.")
begin("01    /    Design","What the screen observes","The observational unit is a reporting identity in a calendar month. A plant, a certificate station and a physical project can have different boundaries.")
title("Sources and eligibility")
para("The snapshot includes 1,303 US plants in the September 2026 preliminary EIA-923 universe and 552 UK stations. US output is net PV generation. The UK measure is energy represented by usable Ofgem REGO batches in the output month. A station may represent one phase. Certificate issuance can lag output. A later vintage may change the observation [1–3].")
para("The cohort requires at least 5 MW and 32 usable site-months. Each January–August window uses the same eight months from the preceding three years. Historical observations must be positive. Missing readings stay missing. Reported zeros remain observations. A value above 102% of continuous nameplate output fails a coarse unit check.")
para("US checks require a stable operating inventory, consistent mounting history and monthly reports. Detected mixed generation and storage are excluded. UK checks use accreditation, commissioning, installed capacity, location and single-month certification. The available register cannot establish historical UK capacity stability. Multi-month batches are never prorated. An unresolved batch blocks that month. Partial overlaps between ranges remain a risk.")
title("A site-specific expectation")
para("For month m, let A denote observed MWh and H monthly global horizontal irradiation in kWh/m². Use NASA POWER daily averages times calendar days at the centre of the assigned one-degree cell [4]. The three historical ratios refer to that same calendar month.")
formula("E(m) = H(m) × median of historical A / H       |       Gap share = 1 – sum(A) / sum(E)")
para("The calendar benchmark substitutes days for H. Both methods retain above-estimate months as signed offsets. Horizontal irradiation cannot fully capture tracking, tilt, snow, clipping or module temperature [5]. A site that has persistently underperformed may look ordinary against its history.")
title("From an initial signal to a priority")
para("An initial signal requires at least 20% short overall and six or more months at least 15% short. A non-positive month blocks progression. UK candidates also need eight matched RO months and agreement within 5% of the eight-month REGO total. RO is a cross-check and may share a meter. Its output is never added to REGO.")
para("Apply a temperature stress by multiplying each prior response by 1 – 0.004 × (current minus prior monthly air temperature in °C) before taking the median. Require a gap of at least 20% under that stress and under each local comparison. The temperature coefficient is an assumption.")
note("A priority authorises further review only. The commercial calculator has a broader gate. In 2026, 24 initial signals passed reporting and pricing checks, 23 also passed the temperature check and 15 reached priority.")

begin("02    /    Mechanism","Where comparison becomes impossible","Count the opportunity to be assessed before counting the assessments that pass.")
para("Neighbour benchmarking has precedent in PV monitoring [6]. Here the test is whether a monthly screen gives the same opportunity for comparison across two coverage regimes. For each site take up to twelve nearest eligible identities more than 0.5 km away, first within 100 km and again within 75 km. Require five at each radius. The monthly peer multiplier is the median of their observed-to-expected ratios. Multiply the subject’s expected MWh by that multiplier before recomputing the period gap.")
tag("TABLE 1     /     NUMBER WITH FIVE NEIGHBOURS AT 75 KM")
table(["Period","Eligible","Distance","Area only","Mount only","Matched"],[
    [str(q["year"])+"  "+q["market"],q["eligible"],q["distance"],q.get("ba","–"),q.get("mounting","–"),q["matched"]]
    for q in supplement["access"]],[82,67,72,78,79,68],23,highlight=(3,4))
note("Each middle column starts from the distance-only pool. Area means the same balancing authority. Mount means the same 2025 mounting type. US matching requires both together. UK matching requires the same constituent nation. A separate check confirms the full count rule and usable comparisons coincide here.")
title("Sparse coverage explains most of the access gap")
para("Of 330 US sites without full support in 2026, 256 (77.6%) lacked five eligible neighbours even before matching. The two matching rules jointly removed a further 74. Their individual reductions of 39 and 42 cannot simply be added. In the UK, distance accounts for five exclusions and the nation rule for two.")
para("Among the eleven US candidates still under consideration after reporting and temperature checks, six lacked support. All six failed even the distance-only count. The analogous UK count was one of twelve. In 2025 only six of eleven unsupported US candidates were this sparse. Geography and rule choice matter differently at different stages.")
title("Why the two orderings can coexist")
formula("P / N  =  (S / N) × (P / S)       where P is priorities, S supported and N eligible")
para("The US conditional share is about 1.67 times the UK share. Its support fraction is only about a quarter as large. Their product leaves the US with roughly 41% of the UK yield per eligible identity. This identity separates two descriptive components. Changing a rule can alter the cases admitted and their scores at the same time.")
note("Selection on having neighbours also changes the types of sites compared. The data cannot separate physical dispersion from the effects of minimum size, available records, registry coverage and earlier cohort restrictions.")


begin("03    /    Identification","Could the missing comparisons explain it?","Hold fixed the eligible sample, earlier screens and every observed result. Ask how far the full-cohort rate could move if each unresolved decision were completed.")
tag("TABLE 2     /     ATTRITION THROUGH THE SCREEN")
annual=[(f'{y["year"]}  {m}',y[m]) for y in report["years"] for m in ("US","UK")]
table(["Period","Signals","Pre-peer","Failed","Unresolved","Priority","P / N","P / S"],
      [[name,g["signals"],g["prePeer"],g["failed"],g["missing"],g["priority"],pct(g["allPct"]),pct(g["supportedPct"])]
       for name,g in annual],[65,48,53,46,67,46,49,49],22,highlight=(3,4))
note("Pre-peer denotes candidates left after the reporting and temperature checks. Each becomes a known peer failure, an unresolved case or a priority. In 2025 one US site lacked a close comparison but failed the wider test. One known failure settles the joint rule.")
title("A worst-case calculation")
para("Let M be the number of unresolved candidates. The share that could pass a completed review lies between P/N and (P + M)/N. Allowing the US and UK to reach opposite endpoints bounds the difference. This uses the logic of worst-case bounds [7]. No assumption of random missingness is required. A candidate lacking any peer group may have no well-defined score under the literal rule, so these are limits on a hypothetical completion.")
tag("TABLE 3     /     POSSIBLE SHARES AMONG ALL ELIGIBLE SITES")
table(["Period","US","UK","US minus UK, points"],[
    [y["year"],*[pct(y[m]["lowPct"])+" to "+pct(y[m]["highPct"]) for m in ("US","UK")],span(y["boundsDelta"])]
    for y in report["years"]],[70,124,124,137],25,highlight=(2,))
para("In 2026 the most favourable completion for the US yields 11/436 against at least 10/361 in the UK. To equal or exceed the UK floor would require 13 US passes. Only eleven US cases reached the peer stage. The ordering therefore survives all such completions. In 2025 up to thirteen US cases could pass. The upper endpoint then crosses zero.")
title("What changes when the rule changes?")
para("A different peer rule creates a different comparison. With distance alone in 2026, the numerator counts stay at five and ten, while the supported counts become 180 and 356. The conditional difference falls to –0.03 percentage points. The ordering in Figure 1 vanishes even though the full-cohort difference stays the same.")
note("These bounds concern passage through this particular screening procedure. They impose no restrictions on fault incidence outside the screen, and they say nothing about the value of recovery.")

begin("04    /    Sensitivity","How much does the finding move?","Changing who qualifies, deleting a cluster and changing the weight of clusters answer three different questions. All are exploratory.")
tag("FIGURE 2     /     US MINUS UK PRIORITY SHARE WITH TWO USABLE COMPARISONS")
for j,t in enumerate(("50 / 75 km","75 / 100 km","100 / 125 km")):
    label(left+160+122*j,pos+10,t,B,10,grey,"centre")
for i,n in enumerate((3,5,7)):
    y=pos+19+34*i
    label(left,y+20,f"{n} peers",B,10)
    for j in range(3):
        v=late["robustness"][i+3*j]["supportedDelta"]
        x=left+101+122*j
        fill(x,y,118,30,"#FBE8D8" if v<0 else "#DBEAF6")
        if i==1 and j==1:
            c.setStrokeColor(HexColor(blue))
            c.setLineWidth(1.5)
            c.rect(x,h-y-30,118,30,stroke=1,fill=0)
        label(x+59,y+19,f"{v:+.2f} pp",B,11,rust if v<0 else blue,"centre")
pos+=128
note("The outlined cell is the original 2026 rule. Rows vary the minimum group size and columns vary paired radii. The full-cohort difference is negative throughout. Adding the distance-only test gives six reversals in ten rules. All ten reverse in 2025. These variants reuse observations.")
title("Delete a weather cell, then rebuild the peer sets")
para("Delete one whole cell in one market at a time. First retain the original results for surviving targets. Then remove the deleted sites from the candidate pool, refill up to twelve places and rescore both radii. In 2026 the original reversal survives every deletion in both runs. In 2025 four deletions break it after reselection.")
tag("TABLE 4     /     CELL SENSITIVITY, DIFFERENCES IN PERCENTAGE POINTS")
trials=[]
for y in report["years"]:
    for name,r in [("Refill",y["influence"]["reselected"]),("Reweight",y["bootstrap"])]:
        trials.append([str(y["year"])+"   "+name, f'{r["reversals"]:,} / {r["valid"]:,}',span(r["allDelta"]),span(r["supportedDelta"])])
table(["Year and test","Reversals","Eligible difference","Supported difference"],trials,[105,84,120,123],20)
note("Refill reports extrema. Reweight reports marginal 2.5th and 97.5th percentiles across 5,000 draws. Sample whole cells with replacement in each market, preserving original counts within cells and holding peer links fixed [8]. The companion gives seeds and quantile rules.")
para("In 2026 just four US and seven UK weather cells contain priorities. Reweighting several cells can overturn a comparison that survives every single deletion. Shared grid areas and overlapping peer sets also connect cells. The percentile ranges describe sensitivity to composition. They have no calibrated confidence level.")
note("For 13 of 15 priorities the two radii selected the same group. Of 171 peer links, 122 shared the target’s cell. Fourteen priorities retained the 100 km threshold after every single-peer omission without replacement. Removing seven conflicting UK locations from peer supply changed eight groups and no priority decisions.")

begin("05    /    Historical replay","Which ranking finds another shortfall?","The test budget is three US and eleven UK reviews, equal to each market’s 2025 priorities. Candidate lists use 2025 data. The outcome uses 2026 readings.")
para("Hold the 2022–24 calendar-month sunlight responses fixed. Omitting the 2025 selection year avoids revising expectations downwards after a bad year. A repeat meets the original 20% period and six-month thresholds in 2026 using the sunlight estimate alone. Unknown outcomes keep their slots. This outcome differs from repeating priority status under a rolling baseline.")
tag("TABLE 5     /     COUNTS AT AN EQUAL REVIEW BUDGET")
rows=[]
for market in ("US","UK"):
    groups=supplement["audit"]["markets"][market]
    for name,g in [("Priority",groups["priority"]),("Simple ranks",groups["sunlight"]),
                   ("Flag-free ranks",groups["flagFree"]["sunlight"]),("Controls",groups["controls"])]:
        rows.append([market+"   "+name,g["selected"],g["repeats"],g["unknown"],g["strict"],g["priorityOverlap"]])
table(["Selection","Slots","Repeats","Unknown","Positive only","Overlap"],rows,
      [122,51,62,62,73,54],19.5,highlight=(1,5))
note("Simple ranks order all eligible sites by either sunlight or calendar gap percentage. Their top lists coincide in each market. Overlap counts shared picks with priority. Controls exclude signals and flags, prefer the same state or nation, then nearest log capacity. The flag-free reranking and positive-only outcome are post hoc checks.")
title("The US ordering depends on the endpoint")
para("Both simple rules found three repeats to priority’s two. Each of those three had a zero month. Both priority repeats had strictly positive output throughout. Requiring all months to be positive changes the comparison from 2 versus 3 to 2 versus 0. Filtering flagged records before simple ranking instead gives two raw repeats, a tie. A zero can represent a real outage. Removing zeros is a change in the question, and cannot establish which list identifies more faults.")
title("The UK comparison is largely shared")
para("Ten of eleven UK selections overlap. Four priority outcomes and three simple outcomes are unknown. The three shared unknowns cancel. Across the full budget, priority minus either alternative lies between zero and +9.09 points. In the US the corresponding result is –33.33 points, a single case. Neither sample supports a general superiority claim.")
note("Across the original cohorts there were 17 repeats in 376 observed US outcomes and 15 in 347 UK outcomes. One US and 33 UK outcomes were unknown. The separate rolling screen retained just one priority ID per market across both years.")


begin("06    /    Validity","What could an analyst have known?","This snapshot reconstructs historical comparisons. An analyst working in 2025 would have had different vintages, registry membership and certificate records.")
title("A direct check on publication timing")
para("Among 380 eligible UK identities in 2025, 28 had at least one January–August REGO month with a last issue after 31 December 2025. A total of 62 primary months were affected. For matched RO records, 23 identities had a late issue. The union is 32 sites. The latest relevant issues in the current snapshot are 26 June 2026 for REGO and 10 December 2026 for RO.")
para("None of the eleven priority sites had a late REGO issue of its own, but six selected a 100 km peer with a late issue. Reproducing the current file exactly at the historical cutoff would have been impossible. Earlier or superseded records might have supported a similar result. We cannot reconstruct them here.")
tag("TABLE 6     /     WEIGHTED ABSOLUTE PERCENTAGE ERROR IN EIGHT-MONTH TOTALS")
table(["Period","Scored","Cells","Calendar","Sunlight","Pooled ridge"],
      [[str(r["year"])+"  "+r["market"],r["sites"],r["cells"],pct(r["calendar"]),pct(r["sunlight"]),pct(r["pooled"])]
       for r in supplement["benchmark"]],[77,56,47,68,72,84],21)
note("Sum absolute differences between site-level estimated and reported totals, then divide by total reported MWh. The pooled model learns daily yield outside the target weather cell using irradiation, weather and site attributes. Fixed ridge penalty 0.01. The site baselines have access to the target’s own history.")
para("Sunlight improves UK errors by more than two points in each year. In the US it barely changes the 2025 error and raises it slightly in 2026. A pooled fit faces a harder task and gives larger errors than the sunlight estimate in all four comparisons. An error metric weighted by output does not score a shortlist.")
title("Uncertainty and shared records")
para("Take the largest 2025 absolute site error relative to expected output in each cell. For each 2026 cell use the remaining cells’ ordered errors at rank ceiling(0.90 × (n + 1)). Median half-widths are 23.68% in the US and 68.31% in the UK. Such wide historical ranges make individual attribution precarious. They have no prospective coverage guarantee.")
title("Does cohort turnover account for the result?")
para("Restricting to identities supported in both years gives 3/84 versus 7/340 in 2025 and 5/84 versus 10/340 in 2026, US first. The US share remains larger in this restricted comparison. Both years retain their original peer sets. This check holds target membership fixed, while conditioning on future eligibility.")
note("The cohorts share 374 US and 347 UK identities. A total of 84 US and 340 UK sites have both comparisons in both years. The second cohort reuses 2025 observations as baseline inputs. Two windows therefore do not constitute independent replications.")

begin("07    /    Economics","What would recovery need to deliver?","An estimated gap supplies a stress-test volume. Evidence about achievable export and the marginal price must come from elsewhere. All figures on this page are fictional.")
title("A conditional intervention model")
para("Sum signed monthly gaps, retaining months above expectation. For each site, floor the period volume at zero, apply the recovery fraction and then remove any portion still blocked by export restrictions. Multiply the delivered volume by the applicable marginal price. Subtract foregone compensation and variable costs, add incremental incentives, then subtract fixed costs. Keep USD and GBP separate.")
formula("NPV = – upfront cost + sum over years t of net cash(t) / (1 + discount rate)^t")
para("Each annual step repeats January–August only, with an optional annual decline. The one-off comparison retains the same fixed commitments but drops all energy after the first window. Cash arrives at year-end. There is no terminal value, tax, financing, inflation or assumed production in the four missing months [9].")
tag("TABLE 7     /     FICTIONAL TWO-WINDOW EXAMPLE IN USD")
sale, npv, once, rate=worked_case()
table(["Window","Delivered MWh","Sales","Net cash","Discounted cash"],
      [["Inception","–","–","–2,000","–2,000.00"],
       ["Year 1","80","4,000","3,000","2,727.27"],
       ["Year 2","76","3,800","2,840","2,347.11"]],[85,87,64,73,102],21)
para("Assume eight months at 100 MWh estimated and 75 MWh observed. At 50% recovery with 20% still blocked, 80 MWh reaches the meter. A $50 price plus $2 incentive, less $5 compensation and $7 variable cost gives $40 per MWh. Charge $200 per year, reduce year-two volume by 5% and discount at 10%.")
para(f"With a $2,000 upfront cost the NPV is <b>${npv:,.2f}</b>. With no repeat it falls to <b>${once:,.2f}</b>. The repeated case breaks even at ${rate:.2f}/MWh. With zero delivery, the two fixed payments and upfront cost alone produce an NPV of –$2,347.11.")
title("A constructed distribution, with explicit dependence")
para("Shift expected output by –10%, zero and +10%, assigning weights 25%, 50% and 25%. First-window sales become $2,400, $4,000 and $5,600. For two identical sites, independent shocks give a sales standard deviation of $1,600. Moving them together gives $2,262.74. The weights are illustrative and the sensitivity keeps selection fixed.")
note("For a real decision, reconcile interval meters, outages, export ceilings, dispatch instructions and settlement terms. Peak hub and GB imbalance prices cannot establish a site’s realised revenue. This study has no verified site-level loss or recoverable cash estimate.")

begin("08    /    Conclusions","A test that can still fail","Report access to review alongside screening yield. Treat a missing comparison as an unresolved decision when all other observed tests pass.")
para("The robust finding is an asymmetry in access to comparable neighbours. The conditional ordering itself is sensitive to the peer rule. Under the original rule, even resolving every missing 2026 US peer decision favourably would leave the eligible US share lower. These facts can coexist. Neither ranking measures national photovoltaic reliability.")
title("The next evaluation")
para("A local record fixes 797 eligible sites, five US and ten UK priorities, two equal-budget simple rankings per market and fifteen matched controls. Score January–August 2027 against fixed 2023–25 sunlight responses. Keep unknown slots and compare the full-budget repeat shares. A positive lower bound against both simple rules favours priority in that market. A negative upper bound against a rule favours that rule. Otherwise allow a tie or an unresolved result.")
para("The primary evidence cutoff is 31 December 2027. One revision closes on 30 June 2028. A separate blinded review requires independent operator evidence for a fault or a verified negative. Unknowns remain unknown. The local record has no external timestamp. No 2027 outcome was available at registration.")
note("Local registration SHA-256 · " + supplement["registration"],9)
tag("SOURCES AND REPRODUCTION")
refs=[
 ("1","US EIA. Forms 923, 860 and 860M. Net generation and generator inventories.","https://www.eia.gov/electricity/data/eia923/"),
 ("2","Ofgem. Renewable Electricity Register. Accredited stations and certificate exports.","https://rer.ofgem.gov.uk/Reports/Dashboard"),
 ("3","Ofgem. Renewable Energy Guarantees of Origin. Scheme definitions and guidance.","https://www.ofgem.gov.uk/environmental-and-social-schemes/renewable-energy-guarantees-origin-rego"),
 ("4","NASA POWER Project. Monthly temporal service. Surface irradiation and air temperature.","https://power.larc.nasa.gov/docs/services/api/temporal/monthly/"),
 ("5","Sandia PV Performance Modeling Collaborative. Performance ratio and irradiance basis.","https://pvpmc.sandia.gov/modeling-guide/5-ac-system-output/pv-performance-metrics/performance-ratio/"),
 ("6","Leloux et al. (2020). Performance to Peers. Solar Energy 202, 522–539.","https://doi.org/10.1016/j.solener.2020.03.015"),
 ("7","Horowitz &amp; Manski (1998). Censoring of outcomes and regressors. J. Econometrics 84, 37–58.","https://ideas.repec.org/a/eee/econom/v84y1998i1p37-58.html"),
 ("8","Cameron &amp; Miller (2015). A Practitioner’s Guide to Cluster-Robust Inference. JHR 50, 317–372.","https://doi.org/10.3368/jhr.50.2.317"),
 ("9","OpenStax. Principles of Managerial Accounting, §11.4. Discounted cash flows.","https://openstax.org/books/principles-managerial-accounting/pages/11-4-use-discounted-cash-flow-models-to-make-capital-investment-decisions"),
]
for i,text,url in refs:
    para(f'[{i}]   <link href="{url}" color="{blue}">{text}</link>',9.1,11.3,3,A)
pos+=5
note("Run python3 -B reproduce.py in the companion folder. It replays the aggregate arithmetic and cell resampling. Raw reporting identities, peer links and private operator material are excluded. The supplied counts cannot independently authenticate underlying sources. This working paper has not undergone peer review.",6)
note("Additional sources include DESNZ, ONS, the Renewable Energy Foundation, EIA/ICE, GridInfo and The AIC. Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026.")
finish()
c.save()
