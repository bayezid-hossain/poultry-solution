import assert from "node:assert/strict";
import * as G from "../lib/presentation/generators";
import { buildDeck, carryOver, type AutoData } from "../lib/presentation/templates";
import { sectionSlide } from "../lib/presentation/layouts";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");

// ---- generators
const annual = { monthlyData: [
    { month: "January", monthNumber: 0, chicksIn: 37300, chicksSold: 39550, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption: 2000, survivalRate: 93.5, epi: 333, fcr: 1.56, averagePrice: 130.6, totalRevenue: 0 },
    { month: "February", monthNumber: 1, chicksIn: 38000, chicksSold: 31800, averageAge: 31.3, totalBirdWeight: 42068, feedConsumption: 1394, survivalRate: 81.6, epi: 253, fcr: 1.66, averagePrice: 138.4, totalRevenue: 0 },
] }; // monthNumber is 0-based in the API (January = 0)
const targets = { "2026-01": 40000, "2026-02": 40000 };

const doc = G.docPlacementByMonth(annual, targets, theme, 2026);
const docChart = doc.elements.find((e) => e.kind === "chart")!;
assert.ok(docChart.kind === "chart" && docChart.chartType === "barTarget");
assert.deepEqual(docChart.kind === "chart" && docChart.series.map((s) => s.values.slice(0, 2)), [[37300, 38000], [40000, 40000]]);
assert.equal(docChart.kind === "chart" && docChart.categories.length, 12, "all 12 months");

// a full year of 0-based months: January (0) .. December (11)
const fullYear = { monthlyData: Array.from({ length: 12 }, (_, m) => ({ ...annual.monthlyData[0], month: "", monthNumber: m, chicksIn: m === 0 ? 1000 : m === 11 ? 1200 : 1100 })) };
const fullChart = G.docPlacementByMonth(fullYear, {}, theme, 2026).elements.find((e) => e.kind === "chart")!;
assert.equal(fullChart.kind === "chart" && fullChart.series[0].values[0], 1000, "January (monthNumber 0) under Jan");
assert.equal(fullChart.kind === "chart" && fullChart.series[0].values[11], 1200, "December (monthNumber 11) under Dec");
const fullPerf = G.annualPerformance(fullYear, theme)[0].elements.find((e) => e.kind === "table")!;
assert.equal(fullPerf.kind === "table" && fullPerf.rows[1][0], "January");
assert.equal(fullPerf.kind === "table" && fullPerf.rows[12][0], "December");

const tva = G.targetVsAchievement({ placed: 49540, target: 40000 }, theme);
assert.ok(tva.elements.some((e) => e.kind === "text" && e.text.includes("124%")));
assert.ok(G.targetVsAchievement({ placed: 100, target: 0 }, theme).elements.some((e) => e.kind === "text" && e.text.includes("-")), "no target shows a dash, not Infinity");

const feed = G.feedByMonth(annual, theme);
const feedChart = feed.elements.find((e) => e.kind === "chart")!;
assert.deepEqual(feedChart.kind === "chart" && feedChart.series[0].values.slice(0, 2), [100, 69.7], "bags converted to tons (50 kg bags)");

const perf = G.annualPerformance(annual, theme);
const perfTable = perf[0].elements.find((e) => e.kind === "table")!;
assert.equal(perfTable.kind === "table" && perfTable.rows[1][0], "January");
assert.equal(perfTable.kind === "table" && perfTable.rows[1][5], "100.0", "feed tons with one decimal");

const fcr = G.fcrByMonth(annual, theme);
assert.ok(fcr.elements.some((e) => e.kind === "chart" && e.chartType === "line"));

const price = G.priceSummary(annual, [{ effectiveFrom: "2026-01-01T00:00:00Z", baseSellPrice: "151" }], 2026, theme);
const priceChart = price.elements.find((e) => e.kind === "chart")!;
assert.deepEqual(priceChart.kind === "chart" && priceChart.series.map((s) => s.name), ["Our Price", "Avg Price"]);
assert.equal(priceChart.kind === "chart" && priceChart.series[0].values[0], 151);

const prod = G.productionRecord([{ farmerName: "ADIB ENTERPRISE", doc: 4200, survivalRate: 96.35, averageWeight: 1.77, fcr: 1.42, epi: 385.14, age: 31.33 }], theme);
const prodTable = prod[0].elements.find((e) => e.kind === "table")!;
assert.deepEqual(prodTable.kind === "table" && prodTable.rows[1], ["ADIB ENTERPRISE", "4200", "96.35%", "1.77", "1.42", "385.14", "31.33"]);

const active = { items: [
    { farmerId: "a", farmerName: "MAIMUNA POULTRY", farmerLocation: "Bhaluka", doc: 1200, age: 1, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
    { farmerId: "a", farmerName: "MAIMUNA POULTRY", farmerLocation: "Bhaluka", doc: 1480, age: 30, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
] };
const running = G.runningStock(active, theme);
const runTable = running[0].elements.find((e) => e.kind === "table")!;
assert.deepEqual(runTable.kind === "table" && runTable.rows[1], ["MAIMUNA POULTRY", "1200", "1", "186.00", "29/11/2026"]);
assert.deepEqual(runTable.kind === "table" && runTable.rows[2], ["", "1480", "30", "", ""], "same farmer's next cycle leaves farmer cells blank");

// invalid dates and non-finite numbers render as blanks, never "Invalid Date"/"NaN"
const badRun = G.runningStock({ items: [{ farmerId: "z", farmerName: "Z", doc: 10, age: 2, farmerMainStock: Number.NaN, mainStockUpdatedAt: "garbage" }] }, theme)[0].elements.find((e) => e.kind === "table")!;
assert.ok(badRun.kind === "table" && !/NaN|Invalid|Infinity/.test(badRun.rows[1].join("|")), "bad stock/date render blank: " + JSON.stringify(badRun.kind === "table" && badRun.rows[1]));
const badProd = G.productionRecord([{ farmerName: "X", doc: 1, survivalRate: Number.NaN, averageWeight: Infinity, fcr: 1, epi: 1, age: 1 }], theme)[0].elements.find((e) => e.kind === "table")!;
assert.ok(badProd.kind === "table" && !/NaN|Infinity/.test(badProd.rows[1].join("|")), "NaN survival renders blank: " + JSON.stringify(badProd.kind === "table" && badProd.rows[1]));
const badPerf = G.annualPerformance({ monthlyData: [{ ...annual.monthlyData[0], survivalRate: Number.NaN, fcr: Infinity }] }, theme)[0].elements.find((e) => e.kind === "table")!;
assert.ok(badPerf.kind === "table" && !/NaN|Infinity/.test(badPerf.rows[1].join("|")), "NaN in annual table renders blank");

const farmers = { items: [
    { id: "a", name: "MAIMUNA POULTRY", location: "Bhaluka", activeCyclesCount: 2, mainStock: 186 },
    { id: "b", name: "ARIFUR RAHMAN", location: "Bhaluka", activeCyclesCount: 0, mainStock: 0 },
    { id: "c", name: "ROFYQUL", location: null, activeCyclesCount: 0, mainStock: 3 },
] };
const empty = G.emptyFarmers(farmers, theme);
const emptyTable = empty[0].elements.find((e) => e.kind === "table")!;
assert.equal(emptyTable.kind === "table" && emptyTable.rows.length, 3, "header + 2 empty farmers");
assert.deepEqual(emptyTable.kind === "table" && emptyTable.rows[2], ["2", "ROFYQUL", "", "", "-"]);

const placements = { summary: { totalDoc: 3500 }, farmers: [{ farmerId: "a", farmerName: "MAIMUNA POULTRY", totalDoc: 2000 }, { farmerId: "b", farmerName: "ARIFUR RAHMAN", totalDoc: 1000 }, { farmerId: "c", farmerName: "ROFYQUL", totalDoc: 500 }] };
const area = G.areaVolume(placements, farmers, { placed: 3500, target: 4000 }, theme);
const areaText = area.elements.filter((e) => e.kind === "text").map((e) => (e.kind === "text" ? e.text : "")).join("\n");
assert.match(areaText, /Bhaluka: 3000 Pcs/);
assert.match(areaText, /Unknown area: 500 Pcs/);
assert.match(areaText, /Targets Achievement : 88%/);

// locations are grouped ignoring case and extra whitespace
const spelled = { items: [
    { id: "p", name: "P", location: "Bhaluka", activeCyclesCount: 1 },
    { id: "q", name: "Q", location: " bhaluka ", activeCyclesCount: 1 },
    { id: "r", name: "R", location: "BHALUKA", activeCyclesCount: 1 },
    { id: "s", name: "S", location: "Bhaluka", activeCyclesCount: 1 },
] };
const areaText2 = G.areaVolume({ farmers: [{ farmerId: "p", totalDoc: 100 }, { farmerId: "q", totalDoc: 200 }, { farmerId: "r", totalDoc: 300 }, { farmerId: "s", totalDoc: 400 }] }, spelled, { placed: 1000, target: 0 }, theme)
    .elements.filter((e) => e.kind === "text").map((e) => (e.kind === "text" ? e.text : "")).join("\n");
assert.match(areaText2, /Bhaluka: 1000 Pcs/);
assert.equal((areaText2.match(/bhaluka/gi) ?? []).length, 1, "one line per area: " + areaText2);

const contents = G.contents(["DOC Placements & Overview", "Feed Stock"], theme);
assert.ok(contents.elements.some((e) => e.kind === "text" && e.text === "1. DOC Placements & Overview"));

// section title box is wide enough for "Doc Placement November - 2026" and clears the right panel
const sec = sectionSlide({ title: "Doc Placement November - 2026" }, theme);
const secTitle = sec.elements.find((e) => e.kind === "text")!;
const secPanel = sec.elements.find((e) => e.kind === "shape" && e.shape === "roundRect")!;
assert.ok(secTitle.w >= 700, "section title box w >= 700");
assert.ok(secTitle.x + secTitle.w <= secPanel.x, "title box does not overlap the panel");
assert.ok(secPanel.x + secPanel.w <= 1280, "panel stays on the slide");

// ---- templates
const auto: AutoData = { annual, production: [], placements, active, farmers, policies: [], placedThisMonth: 3500 };
const built = buildDeck({ month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope", auto, targets: { "2026-11": 4000 } });
assert.equal(built.slides[0].type, "title");
assert.equal(built.slides[1].type, "contents");
assert.ok(built.slides.some((s) => s.source === "docByMonth"));
assert.ok(built.slides.some((s) => s.title === "Total Farm List and Equipment"), "manual equipment table present");
assert.ok(built.slides.some((s) => s.title === "Thank You All"));
const contentsSlide0 = built.slides[1];
assert.ok(contentsSlide0.elements.some((e) => e.kind === "text" && /Problems and Solution/.test(e.text)));

// next month keeps manual slides and text, regenerates automatic ones
const edited = { ...built, slides: built.slides.map((s) => (s.title === "Problems & Solution" ? { ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, rows: [["Problems", "Solution"], ["Late bills", "Pay faster"]] } : e)) } : s)) };
const next = carryOver(edited, { month: "2026-12", auto, targets: { "2026-12": 4500 } });
assert.equal(next.month, "2026-12");
assert.equal(next.carriedFromDeckId, built.id);
assert.notEqual(next.id, built.id);
const ps = next.slides.find((s) => s.title === "Problems & Solution")!;
assert.ok(ps.elements.some((e) => e.kind === "table" && e.rows[1][0] === "Late bills"), "manual content carried over");
assert.ok(next.slides[0].elements.some((e) => e.kind === "text" && e.text === "December - 2026"), "title regenerated for the new month");
// DOC targets live in the deck and carry over (merged with the new month's target)
assert.deepEqual(built.targets, { "2026-11": 4000 }, "buildDeck stores targets");
assert.deepEqual(next.targets, { "2026-11": 4000, "2026-12": 4500 }, "carryOver merges targets");
const nextDocChart = next.slides.find((s) => s.source === "docByMonth")!.elements.find((e) => e.kind === "chart")!;
assert.ok(nextDocChart.kind === "chart");
const tgt = nextDocChart.series.find((s) => s.name === "Target")!;
assert.equal(tgt.values[10], 4000, "November target from the previous deck");
assert.equal(tgt.values[11], 4500, "December target typed now");
// a newly typed target for a month already in the deck wins
assert.deepEqual(carryOver(next, { month: "2027-01", auto, targets: { "2026-12": 4800 } }).targets, { "2026-11": 4000, "2026-12": 4800 });
// decks saved before targets existed still carry over
const legacy = { ...built } as typeof built; delete (legacy as any).targets;
assert.deepEqual(carryOver(legacy, { month: "2026-12", auto, targets: {} }).targets, {});
// title slide presenter and department survive the carry over (detected by y position)
assert.ok(next.slides[0].elements.some((e) => e.kind === "text" && e.text === "Test Officer"), "presenter kept");
assert.ok(next.slides[0].elements.some((e) => e.kind === "text" && e.text === "CBF Department"), "department kept");

// month labels on copied manual slides move to the new month
assert.ok(next.slides.some((s) => s.type === "section" && s.title === "Doc Placement December - 2026" && s.elements.some((e) => e.kind === "text" && e.text === "Doc Placement December - 2026")), "section slide label updated");
assert.ok(next.slides.some((s) => s.title === "Targets December - 2026" && s.elements.some((e) => e.kind === "text" && e.text === "Targets December - 2026")), "targets slide label updated");
assert.ok(!next.slides.some((s) => (s.title ?? "").includes("November - 2026") || s.elements.some((e) => e.kind === "text" && e.text.includes("November - 2026"))), "no stale month label left");

// hidden auto slides stay hidden after regeneration (all slides of that source)
const hid = { ...built, slides: built.slides.map((s) => (s.source === "docByMonth" || s.source === "runningStock" ? { ...s, hidden: true } : s)) };
const nextHid = carryOver(hid, { month: "2026-12", auto, targets: {} });
assert.ok(nextHid.slides.filter((s) => s.source === "docByMonth").every((s) => s.hidden === true), "docByMonth stays hidden");
assert.ok(nextHid.slides.filter((s) => s.source === "runningStock").every((s) => s.hidden === true), "runningStock stays hidden");
assert.ok(nextHid.slides.filter((s) => s.source === "feedByMonth").every((s) => !s.hidden), "visible stays visible");

// title slide edits survive: copied with new ids, only the month label changes
const t0 = built.slides[0];
const editedTitle = { ...built, slides: [{ ...t0, elements: [...t0.elements.map((e) => (e.kind === "text" && e.text === "Monthly Presentation" ? { ...e, text: "Monthly Review", style: { ...e.style, color: "#FF0000" } } : e)), { id: "extra", kind: "text" as const, text: "Bhaluka Zone", x: 76, y: 620, w: 400, h: 30, rotation: 0, z: 2, style: { fontSize: 12 } }] }, ...built.slides.slice(1)] };
const nextTitle = carryOver(editedTitle, { month: "2026-12", auto, targets: {} }).slides[0];
assert.equal(nextTitle.type, "title");
assert.ok(nextTitle.elements.some((e) => e.kind === "text" && e.text === "Monthly Review" && e.style.color === "#FF0000"), "edited title kept");
assert.ok(nextTitle.elements.some((e) => e.kind === "text" && e.text === "Bhaluka Zone"), "added element kept");
assert.ok(nextTitle.elements.some((e) => e.kind === "text" && e.text === "December - 2026"), "month label replaced");
assert.ok(nextTitle.elements.every((e) => !t0.elements.some((o) => o.id === e.id)) && nextTitle.id !== t0.id, "new ids");

console.log("presentation generators: all assertions passed");
