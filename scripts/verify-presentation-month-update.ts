// "Update from my data" fills only the deck's month on month-by-month slides. Run: npx tsx scripts/verify-presentation-month-update.ts
import assert from "node:assert/strict";
import { chartTableRows } from "../lib/presentation/chart-link";
import type { PresentationExtras } from "../lib/presentation/extras";
import { applyImportChoices } from "../lib/presentation/import-apply";
import { monthCardLines, monthCards, tableSlides, textSlide } from "../lib/presentation/layouts";
import type { ChartElement, Deck, Slide, TableElement, TextElement } from "../lib/presentation/model";
import { differsText, isMonthWise, monthIndexOf, monthMerge } from "../lib/presentation/month-merge";
import { buildDeck, carryOver, carryOverPlan, planChanged, refreshPlan, refreshSource, type AutoData } from "../lib/presentation/templates";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const m12 = <T>(f: (m: number) => T) => Array.from({ length: 12 }, (_, i) => f(i + 1));
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const of = (d: Deck, source: string) => d.slides.filter((s) => s.source === source);
const one = (d: Deck, source: string) => of(d, source)[0];
const series = (d: Deck, source: string, i = 0) => chartOf(one(d, source)).series[i].values;

// Report data for months 1..upTo of 2026; `k` scales every number so two data sets differ everywhere.
function data(upTo: number, k: number, extra: { production?: number } = {}): AutoData {
    const months = m12((m) => m).filter((m) => m <= upTo);
    const extras: PresentationExtras = {
        feedSalesByMonth: m12((m) => ({ month: m, bags: m <= upTo ? 100 * m * k : 0, tons: 0 })),
        farmCapacity: [], emptyFarmers: [],
        visitsByMonth: months.map((m) => ({ month: m, visits: 10, visitDays: 5, avgPerDay: m * k })),
        problemsByMonth: months.map((m) => ({ month: m, items: [`P${m}x${k}`] })),
        additions: [], cancellations: [], customers: [],
    };
    return {
        annual: { monthlyData: months.map((m) => ({ monthNumber: m - 1, chicksIn: 1000 * m * k, chicksSold: 900 * m * k, averageAge: 30 + k, totalBirdWeight: 2000 * k, feedConsumption: 50 * m * k, survivalRate: 95, epi: 300 + k, fcr: 1.4 + k / 100, averagePrice: 150 + k })) },
        production: Array.from({ length: 3 * k }, (_, i) => ({ farmerName: `F${k}-${i}`, doc: 1000, survivalRate: 95, averageWeight: 2, fcr: 1.5, epi: 300, age: 30 })),
        placements: { farmers: [] },
        active: { items: [{ farmerId: "a", farmerName: `RUN${k}`, doc: 1000 * k, age: 10, farmerMainStock: 5 }] },
        farmers: { items: [] },
        policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: String(140 + k) }],
        placedThisMonth: 1000 * upTo * k,   // the deck month's DOC in, as in the annual report
        extras,
        ...(extra.production ? { production: Array.from({ length: extra.production }, (_, i) => ({ farmerName: `X${i}`, doc: 1, survivalRate: 95, averageWeight: 2, fcr: 1.5, epi: 300, age: 30 })) } : {}),
    };
}
const deckFor = (month: string, auto: AutoData, targets: Record<string, number> = {}) =>
    buildDeck({ month, officerName: "Officer", department: "CBF", themeId: "newhope", auto, targets });
const tons = (m: number, k: number) => Math.round(100 * m * k * 50 / 1000 * 100) / 100;

// ---------------------------------------------------------------- month labels
{
    assert.equal(monthIndexOf("Jan"), 0);
    assert.equal(monthIndexOf("January"), 0);
    assert.equal(monthIndexOf("Sept"), 8);
    assert.equal(monthIndexOf("Nov-26"), 10);
    assert.equal(monthIndexOf("November 2026"), 10);
    assert.equal(monthIndexOf("জানুয়ারি"), 0);
    assert.equal(monthIndexOf("জানুয়ারী"), 0, "spelling with dirgho-i");
    assert.equal(monthIndexOf("ডিসেম্বর"), 11);
    for (const x of ["Total", "Actual", "", "Target", "Jan To Dec"]) assert.equal(monthIndexOf(x), null, x);
    assert.ok(["docByMonth", "feedByMonth", "fcrByMonth", "priceSummary", "farmVisit", "annualPerformance", "problemsByMonth"].every(isMonthWise));
    assert.ok(!["runningStock", "productionRecord", "emptyFarmers", "farmList", "additions", "customers", "regularCustomers", "targetVsAchievement"].some(isMonthWise));
    assert.equal(differsText([{ month: "2026-01", count: 3 }, { month: "2026-03", count: 2 }]), "Jan, Mar (5 values)");
    assert.equal(differsText([{ month: "2026-02", count: 1 }]), "Feb (1 value)");
}

// ---------------------------------------------------------------- refresh the same month: only October changes
const A = data(10, 1), B = data(10, 2);
const targets = { "2026-01": 500, "2026-10": 9000 };
const deck = deckFor("2026-10", A, targets);
{
    const plan = carryOverPlan(deck, { month: "2026-10", auto: B, targets: {} });
    const m = plan.month;
    // feed sale: Jan..Sep as on the slide (A), October fresh (B), Nov/Dec empty; Total recomputed
    const feed = series(m, "feedByMonth");
    assert.deepEqual(feed, m12((i) => (i <= 10 ? tons(i, i === 10 ? 2 : 1) : null)));
    const ft = tableOf(one(m, "feedByMonth"));
    assert.deepEqual(ft.rows, chartTableRows(chartOf(one(m, "feedByMonth"))), "linked table equals the chart");
    assert.equal(ft.rows[0].at(-1), "Total");
    assert.equal(Number(ft.rows[1].at(-1)), Math.round(feed.reduce<number>((a, v) => a + (v ?? 0), 0) * 100) / 100, "total from the merged values");
    // DOC placement: actual Jan..Sep kept, Oct fresh; target row Oct from targets, earlier kept
    assert.deepEqual(series(m, "docByMonth", 0), m12((i) => (i <= 10 ? 1000 * i * (i === 10 ? 2 : 1) : null)));
    assert.deepEqual(series(m, "docByMonth", 1), series(deck, "docByMonth", 1), "same targets: unchanged");
    assert.deepEqual(series(m, "fcrByMonth"), m12((i) => (i <= 10 ? (i === 10 ? 1.42 : 1.41) : null)));
    assert.deepEqual(series(m, "priceSummary", 1), m12((i) => (i <= 10 ? (i === 10 ? 152 : 151) : null)), "avg price");
    assert.deepEqual(series(m, "priceSummary", 0), m12((i) => (i === 10 ? 142 : 141)), "our price: Oct fresh; Nov, Dec keep what the slide shows");
    assert.deepEqual(series(m, "farmVisit"), m12((i) => (i <= 10 ? i * (i === 10 ? 2 : 1) : null)));
    // annual performance: one row per month, Jan..Sep as on the slide, October fresh
    const ap = tableOf(one(m, "annualPerformance")).rows;
    assert.equal(ap.length, 11);
    assert.equal(ap[1][1], "1000");
    assert.equal(ap[10][0], "October");
    assert.equal(ap[10][1], "20000");
    // problems by month
    const lines = monthCardLines(one(m, "problemsByMonth"))!.split("\n");
    assert.equal(lines[0], "January: P1x1");
    assert.equal(lines[9], "October: P10x2");
    assert.equal(lines[10], "November: ");
    // snapshot slides: replaced whole
    assert.equal(tableOf(one(m, "runningStock")).rows[1][0], "RUN2");
    assert.equal(tableOf(one(m, "productionRecord")).rows.length, 7);
    assert.ok(one(m, "targetVsAchievement").elements.some((e) => e.kind === "text" && e.slot === "kpi" && e.text === "222%"));
    // differences: Jan..Sep (Oct is the deck month; our price for Nov/Dec too)
    assert.deepEqual(plan.differs.map((d) => d.month), [...m12((i) => `2026-${String(i).padStart(2, "0")}`)].filter((x) => x !== "2026-10"));
    // Jan: feed, doc actual, fcr, our price, avg price, visits, 8 annual-performance cells (survival % is the same), problems
    assert.equal(plan.differs[0].count, 1 + 1 + 1 + 1 + 1 + 1 + 8 + 1);
    assert.deepEqual(plan.differs.at(-1), { month: "2026-12", count: 1 }, "our price for December");
    assert.deepEqual(plan.restructured, []);
    assert.ok(planChanged(plan));
    // "all months": today's behaviour (every report slide rebuilt from B)
    const fresh = deckFor("2026-10", B, targets);
    for (const src of ["feedByMonth", "docByMonth", "fcrByMonth", "priceSummary", "farmVisit"]) {
        assert.deepEqual(chartOf(one(plan.all, src)).series, chartOf(one(fresh, src)).series, src);
        if (src !== "farmVisit") assert.deepEqual(tableOf(one(plan.all, src)).rows, tableOf(one(fresh, src)).rows, src);   // farm visit: chart only
    }
    assert.deepEqual(tableOf(one(plan.all, "annualPerformance")).rows, tableOf(one(fresh, "annualPerformance")).rows);
    assert.equal(monthCardLines(one(plan.all, "problemsByMonth")), monthCardLines(one(fresh, "problemsByMonth")));
    // an older deck's "January: …" text list (or an imported slide of cards without slots) feeds the new cards
    {
        const oldText = textSlide({ title: "Faced with problems", body: m12((i) => `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][i - 1]}: old${i}`).join("\n"), source: "problemsByMonth" }, theme);
        const fresh2 = one(fresh, "problemsByMonth");
        const mm = monthMerge("problemsByMonth", [oldText], [fresh2], "2026-10");
        const got = monthCardLines(mm.merged[0])!.split("\n");
        assert.equal(got[0], "January: old1", "old text list kept");
        assert.equal(got[9], "October: P10x2", "deck month fresh");
        assert.equal(monthCards(mm.merged[0]).length, 12);
        const unslotted = { ...fresh2, elements: fresh2.elements.map((e) => ({ ...e, slot: undefined })) };
        const mm2 = monthMerge("problemsByMonth", [unslotted], [one(deckFor("2026-10", data(10, 5)), "problemsByMonth")], "2026-10");
        assert.equal(monthCardLines(mm2.merged[0])!.split("\n")[0], "January: P1x2", "cards read without slots");
    }
    assert.equal(plan.month.slides.length, plan.all.slides.length);
    // refreshing with the same data: nothing differs, no prompt
    const same = carryOverPlan(deck, { month: "2026-10", auto: A, targets: {} });
    assert.deepEqual(same.differs, []);
    assert.ok(!planChanged(same));
}

// ---------------------------------------------------------------- one slide: refreshPlan / refreshSource
{
    const p = refreshPlan(deck, "feedByMonth", B)!;
    assert.deepEqual(p.differs.map((d) => d.count), Array(9).fill(1));
    assert.deepEqual(series(p.month, "feedByMonth"), m12((i) => (i <= 10 ? tons(i, i === 10 ? 2 : 1) : null)));
    assert.deepEqual(series(p.all, "feedByMonth"), m12((i) => (i <= 10 ? tons(i, 2) : null)));
    // other slides untouched
    assert.equal(one(p.month, "fcrByMonth"), one(deck, "fcrByMonth"));
    assert.deepEqual(series(refreshSource(deck, "feedByMonth", B), "feedByMonth"), series(p.month, "feedByMonth"), "default: this month only");
    assert.deepEqual(series(refreshSource(deck, "feedByMonth", B, "all"), "feedByMonth"), series(p.all, "feedByMonth"));
    assert.equal(refreshPlan(deck, "nope", B), null);
    // a value the officer corrected on an earlier month stays
    const typed = { ...deck, slides: deck.slides.map((s) => (s.source === "fcrByMonth" ? { ...s, elements: s.elements.map((e) => (e.kind === "chart" ? { ...e, series: [{ name: "FCR", values: e.series[0].values.map((v, i) => (i === 2 ? 1.33 : v)) }] } : e)) } : s)) };
    const q = refreshPlan(typed, "fcrByMonth", A)!;
    assert.equal(series(q.month, "fcrByMonth")[2], 1.33);
    assert.deepEqual(q.differs, [{ month: "2026-03", count: 1 }]);
    // an earlier month empty on the slide but in the data: offered, not filled
    const blank = { ...deck, slides: deck.slides.map((s) => (s.source === "fcrByMonth" ? { ...s, elements: s.elements.map((e) => (e.kind === "chart" ? { ...e, series: [{ name: "FCR", values: e.series[0].values.map((v, i) => (i === 4 ? null : v)) }] } : e)) } : s)) };
    const r = refreshPlan(blank, "fcrByMonth", A)!;
    assert.equal(series(r.month, "fcrByMonth")[4], null);
    assert.equal(series(r.all, "fcrByMonth")[4], 1.41);
    assert.deepEqual(r.differs, [{ month: "2026-05", count: 1 }]);
    // snapshot: replaced, no differences
    const s = refreshPlan(deck, "runningStock", B)!;
    assert.deepEqual(s.differs, []);
    assert.equal(tableOf(one(s.month, "runningStock")).rows[1][0], "RUN2");
}

// ---------------------------------------------------------------- restructured table: fresh set, flagged
{
    const changed = { ...deck, slides: deck.slides.map((s) => (s.source === "feedByMonth" ? { ...s, elements: s.elements.filter((e) => e.kind !== "chart").map((e) => (e.kind === "table" ? { ...e, linkedChartId: undefined, rows: [["", "Q1", "Q2"], ["Ton", "1", "2"]] } : e)) } : s)) };
    const p = refreshPlan(changed, "feedByMonth", B)!;
    assert.deepEqual(p.restructured, ["Monthly Feed Sale/Ton"]);
    assert.ok(planChanged(p));
    assert.deepEqual(series(p.month, "feedByMonth"), series(p.all, "feedByMonth"), "fallback: full replace");
    const plan = carryOverPlan(changed, { month: "2026-10", auto: B, targets: {} });
    assert.deepEqual(plan.restructured, ["Monthly Feed Sale/Ton"]);
    // a renamed series is a change too
    const renamed = { ...deck, slides: deck.slides.map((s) => (s.source === "priceSummary" ? { ...s, elements: s.elements.map((e) => (e.kind === "chart" ? { ...e, series: e.series.map((x, i) => ({ ...x, name: i ? "Market" : x.name })) } : e)) } : s)) };
    assert.equal(refreshPlan(renamed, "priceSummary", B)!.restructured.length, 1);
}

// ---------------------------------------------------------------- hidden, duplicated and "(continued)" slides
{
    const big = deckFor("2026-10", data(10, 1, { production: 20 }), targets);
    assert.equal(of(big, "productionRecord").length, 2, "production record spills onto a (continued) slide");
    const dup = (d: Deck, src: string) => {
        const i = d.slides.findIndex((s) => s.source === src);
        return { ...d, slides: [...d.slides.slice(0, i + 1), { ...d.slides[i], id: "copy" }, ...d.slides.slice(i + 1)] };
    };
    const hid = { ...dup(big, "fcrByMonth"), slides: dup(big, "fcrByMonth").slides.map((s) => (s.source === "docByMonth" ? { ...s, hidden: true } : s)) };
    const plan = carryOverPlan(hid, { month: "2026-10", auto: B, targets: {} });
    assert.equal(of(plan.month, "fcrByMonth").length, 1, "duplicate merged into one fresh set");
    assert.equal(one(plan.month, "docByMonth").hidden, true, "hidden kept");
    assert.equal(one(plan.all, "docByMonth").hidden, true);
    assert.equal(of(plan.month, "productionRecord").length, 1, "continued slides replaced by one fresh set");
    assert.equal(series(plan.month, "fcrByMonth")[0], 1.41);
}

// ---------------------------------------------------------------- new month from last month's deck
{
    const C = data(11, 3);
    const nov = carryOver(deck, { month: "2026-11", auto: C, targets: {} });
    assert.equal(nov.month, "2026-11");
    assert.deepEqual(series(nov, "feedByMonth"), m12((i) => (i <= 10 ? tons(i, 1) : i === 11 ? tons(11, 3) : null)), "Jan..Oct kept, Nov filled");
    assert.deepEqual(series(nov, "docByMonth", 0), m12((i) => (i <= 10 ? 1000 * i : i === 11 ? 33000 : null)));
    assert.deepEqual(tableOf(one(nov, "feedByMonth")).rows, chartTableRows(chartOf(one(nov, "feedByMonth"))));
    const ap = tableOf(one(nov, "annualPerformance")).rows;
    assert.equal(ap.length, 12);
    assert.equal(ap[11][0], "November");
    assert.equal(ap[11][1], "33000");
    assert.equal(ap[10][1], "10000");
    assert.equal(tableOf(one(nov, "runningStock")).rows[1][0], "RUN3", "snapshot replaced");
    // a target typed for November fills it; months after the deck month stay blank (as on the standard chart)
    const novT = carryOver(deck, { month: "2026-11", auto: C, targets: { "2026-11": 7000 } });
    assert.deepEqual(series(novT, "docByMonth", 1).slice(9), [9000, 7000, null]);
    // a new year starts from the data
    const dec = deckFor("2026-12", data(12, 1));
    const jan = carryOver(dec, { month: "2027-01", auto: data(0, 2), targets: {} });
    assert.deepEqual(series(jan, "feedByMonth"), m12(() => null), "January 2027: nothing kept from 2026");
}

// ---------------------------------------------------------------- import: this month only against the imported slides
{
    // an imported Feed Sale table with "Nov-26" style headers and months as rows of another
    const feed = tableSlides({ title: "Monthly Feed Sale (Ton)", rows: [["", ...m12((m) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]}-26`), "Total"], ["Ton", ...m12((m) => (m <= 11 ? "7" : "")), "77"]], headerRow: true }, theme)[0];
    const fcr = tableSlides({ title: "Yearly FCR record", rows: [["Month", "FCR"], ...m12((m) => [["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"][m - 1], m <= 11 ? "1.5" : ""])], headerRow: true }, theme)[0];
    const odd = tableSlides({ title: "My Area Yearly Price Summary", rows: [["Area", "Price"], ["North", "150"]], headerRow: true }, theme)[0];
    const imported: Deck = { ...deck, month: "2026-11", slides: [feed, fcr, odd] };
    const out = applyImportChoices({ deck: imported, report: [{ slideIndex: 0, title: feed.title!, skipped: [], recognisedSource: "feedByMonth" }, { slideIndex: 1, title: fcr.title!, skipped: [], recognisedSource: "fcrByMonth" }, { slideIndex: 2, title: odd.title!, skipped: [], recognisedSource: "priceSummary" }], fileMonth: "2026-11", stats: {} as never, mediaUris: [] }, { month: "2026-12", updateReports: true, auto: data(12, 1) });
    assert.deepEqual(series(out, "feedByMonth"), [...m12(() => 7).slice(0, 11), tons(12, 1)], "imported Jan..Nov kept, December from the data");
    assert.equal(tableOf(one(out, "feedByMonth")).rows[1].at(-1), String(77 + tons(12, 1)));
    assert.deepEqual(series(out, "fcrByMonth"), [...m12(() => 1.5).slice(0, 11), 1.41], "Bangla month rows matched");
    assert.deepEqual(series(out, "priceSummary", 0), m12(() => 141), "unmatched table: rebuilt from the data");
}

// ---------------------------------------------------------------- monthMerge directly
{
    const a = deckFor("2026-10", A), b = deckFor("2026-10", B);
    const r = monthMerge("runningStock", of(a, "runningStock"), of(b, "runningStock"), "2026-10");
    assert.equal(r.merged, r.all);
    assert.deepEqual(r.differs, []);
    const n = monthMerge("feedByMonth", [], of(b, "feedByMonth"), "2026-10");
    assert.equal(n.merged, n.all, "no old slides: fresh");
}

console.log("verify-presentation-month-update: all checks passed");
