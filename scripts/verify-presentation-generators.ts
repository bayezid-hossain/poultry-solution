import assert from "node:assert/strict";
import * as G from "../lib/presentation/generators";
import { buildDeck, carryOver, departmentLine, farmerAreas, WORK_PLAN_TITLE, type AutoData } from "../lib/presentation/templates";
import { listItems, photosSlide, sectionSlide } from "../lib/presentation/layouts";
import { seasonContent } from "../lib/presentation/season-content";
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
{ const nt = G.targetVsAchievement({ placed: 100, target: 0 }, theme); assert.ok(nt.elements.every((e) => e.kind !== "text" || !/Infinity|NaN/.test(e.text)), "no target: no Infinity"); assert.equal(nt.elements.find((e) => e.kind === "text" && e.slot === "kpi")?.kind === "text" && (nt.elements.find((e) => e.slot === "kpi") as { text: string }).text, "", "no target: the circle is blank"); }

const feed = G.feedByMonth(annual, theme);
const feedChart = feed.elements.find((e) => e.kind === "chart")!;
assert.deepEqual(feedChart.kind === "chart" && feedChart.series[0].values.slice(0, 2), [100, 69.7], "bags converted to tons (50 kg bags)");

const perf = G.annualPerformance(annual, theme);
const perfTable = perf[0].elements.find((e) => e.kind === "table")!;
assert.equal(perfTable.kind === "table" && perfTable.rows[1][0], "January");
assert.equal(perfTable.kind === "table" && perfTable.rows[1][5], "100.00", "feed tons with two decimals (bags x 50 / 1000)");

const fcr = G.fcrByMonth(annual, theme);
assert.ok(fcr.elements.some((e) => e.kind === "chart" && e.chartType === "bar"));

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
assert.deepEqual(runTable.kind === "table" && runTable.rows[1], ["MAIMUNA POULTRY", "1200", "1", "186.00"]);
assert.deepEqual(runTable.kind === "table" && runTable.rows[2], ["", "1480", "30", ""], "same farmer's next cycle: farmer cells covered");
assert.deepEqual(runTable.kind === "table" && runTable.merges, [{ r: 1, c: 0, rowSpan: 2, colSpan: 1 }, { r: 1, c: 3, rowSpan: 2, colSpan: 1 }],
    "farmer name and main stock merged over the farmer's cycles (no last-update column)");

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
assert.equal(emptyTable.kind === "table" && emptyTable.rows.length, 4, "header + 2 empty farmers + Total");
// no extra report data (older server): the new columns, feed left from main stock (3 bags = 0.15 t)
assert.deepEqual(emptyTable.kind === "table" && emptyTable.rows[0], ["SL", "Farm Name", "Capacity", "Location", "Last Cycle Ended", "Feed Left (Ton)", "Days Empty"]);
assert.deepEqual(emptyTable.kind === "table" && emptyTable.rows[2], ["2", "ROFYQUL", "", "-", "", "0.15", ""]);

const placements = { summary: { totalDoc: 3500 }, farmers: [{ farmerId: "a", farmerName: "MAIMUNA POULTRY", totalDoc: 2000 }, { farmerId: "b", farmerName: "ARIFUR RAHMAN", totalDoc: 1000 }, { farmerId: "c", farmerName: "ROFYQUL", totalDoc: 500 }] };
const area = G.areaVolume(placements, farmers, { placed: 3500, target: 4000 }, theme);
const areaText = G.statRows(area).map(([l, v]) => `${l}: ${v}`).join("\n");
assert.match(areaText, /Bhaluka: 3000 Pcs/);
assert.match(areaText, /Unknown area: 500 Pcs/);
assert.match(areaText, /Targets Achievement: 88%/);

// locations are grouped ignoring case and extra whitespace
const spelled = { items: [
    { id: "p", name: "P", location: "Bhaluka", activeCyclesCount: 1 },
    { id: "q", name: "Q", location: " bhaluka ", activeCyclesCount: 1 },
    { id: "r", name: "R", location: "BHALUKA", activeCyclesCount: 1 },
    { id: "s", name: "S", location: "Bhaluka", activeCyclesCount: 1 },
] };
const areaText2 = G.statRows(G.areaVolume({ farmers: [{ farmerId: "p", totalDoc: 100 }, { farmerId: "q", totalDoc: 200 }, { farmerId: "r", totalDoc: 300 }, { farmerId: "s", totalDoc: 400 }] }, spelled, { placed: 1000, target: 0 }, theme))
    .slice(3).map(([l, v]) => `${l}: ${v}`).join("\n");
assert.match(areaText2, /Bhaluka: 1000 Pcs/);
assert.equal((areaText2.match(/bhaluka/gi) ?? []).length, 1, "one line per area: " + areaText2);

const contents = G.contents(["DOC Placements & Overview", "Feed Stock"], theme);
assert.ok(contents.elements.some((e) => e.kind === "text" && e.text === "1. DOC Placements & Overview"));

// section title box is wide enough for "Doc Placement November - 2026" (two lines at most) and clears the right panel
const sec = sectionSlide({ title: "Doc Placement November - 2026" }, theme);
const secTitle = sec.elements.find((e) => e.kind === "text" && e.slot === "title")!;
const secPanel = sec.elements.find((e) => e.slot === "panel")!;
assert.ok(secTitle.w >= 600 && secTitle.h >= 2 * 44 * 1.3, "section title box fits two lines");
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
assert.ok(next.slides.some((s) => s.type === "section" && s.title === "Doc Placement December" && s.elements.some((e) => e.kind === "text" && e.text === "Doc Placement December")), "section slide label updated");
assert.ok(next.slides.some((s) => s.title === "Targets January, 2027" && s.elements.some((e) => e.kind === "text" && e.text === "Targets January, 2027")), "targets slide label updated (next month's targets)");
assert.ok(!next.slides.some((s) => /November - 2026|Doc Placement November|December, 2026/.test(s.title ?? "") || s.elements.some((e) => e.kind === "text" && /November - 2026|Doc Placement November|December, 2026/.test(e.text))), "no stale month label left");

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

// ---- reference template (officer's real monthly deck)
const WINTER = ["Winter Management: Key to Success for Local Broiler Farms", "Brooding Management Is Everything in Winter"];
const SUMMER = ["Summer Management: Beating Heat Stress in Broiler Farms", "Brooding Management in Summer: Avoid Overheating"];
const MONSOON = ["Monsoon Management: Controlling Humidity and Wet Litter", "Brooding Management in Monsoon: Keep It Dry"];
const tx = (s: { elements: { kind: string }[] }) => s.elements.filter((e): e is { kind: "text"; text: string } => e.kind === "text").map((e) => e.text);
const tableOf = (s: { elements: { kind: string }[] }) => s.elements.find((e) => e.kind === "table") as { kind: "table"; rows: string[][] } | undefined;
const chartOf = (s: { elements: { kind: string }[] }) => s.elements.find((e) => e.kind === "chart") as { kind: "chart"; categories: string[]; series: { name: string; values: (number | null)[] }[] } | undefined;
assert.deepEqual(built.slides.map((s) => s.title), [
    "Monthly Presentation", "Contents", "Doc Placement November", "Working Area", "Area Wise Other Company Capacity",
    "Monthly Target and Achievement", "Area Wise Volume This Month", "My Area-Based Farmer No & Capacity", "This Year Month Wise Doc Placement",
    "Doc and Feed Stock and Running Doc Input In This Month", "Empty Farmer List", "Total Farm List and Equipment", "Own Farms Equipment",
    "Broiler Customer List", "Regular Customers", "Broiler Contract Farming Other Companies Policy", "Month Wise Daily Avg. Farm Visit",
    "Analysis of Production Record", "This Month Production Record", "Jan To Dec Broiler Performance", "Other Company Production Record In This Month",
    "Monthly Feed Sale/Ton", "Faced with problems from Jan To Dec - 2026", "Jan – Dec Addition Farm List", "Jan – Dec Cancelation Farm List",
    "Yearly FCR record", "My Area Yearly Price Summary", "Problems and Winter Management", "Winter Management: Key to Success for Local Broiler Farms", "Brooding Management Is Everything in Winter", "Problems & Solution",
    "Target and Work Plan", "Targets December, 2026", "Continue……", "Market Visit", "Thank You All",
]);
const byTitle = (d: typeof built, t: string) => d.slides.find((s) => s.title === t)!;
assert.ok(tx(built.slides[0]).includes("Presented by:") && tx(built.slides[0]).includes("November - 2026"));

// contents: 13 items, season from the deck month, all inside the slide
const contentsItems = (d: typeof built) => tx(d.slides[1]).filter((t) => /^\d+\. /.test(t));
assert.equal(contentsItems(built).length, 13);
assert.equal(contentsItems(built)[3], "4. Winter Management");
assert.equal(contentsItems(built)[12], "13. Target & Workplan");
assert.ok(built.slides[1].elements.every((e) => e.y + e.h <= 720 && e.x + e.w <= 1280), "contents fit on the slide");
const may = buildDeck({ month: "2026-05", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} });
assert.equal(contentsItems(may)[3], "4. Summer Management");
assert.ok(may.slides.some((s) => s.title === "Problems and Summer Management"));
assert.equal(contentsItems(buildDeck({ month: "2026-08", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} }))[3], "4. Monsoon Management");

// working area prefilled from the farmers' locations (grouped ignoring case/spaces, most farmers first)
const locFarmers = { items: [
    { id: "l1", name: "ZED POULTRY", location: "Trishal", activeCyclesCount: 0, createdAt: "2026-03-10T06:00:00Z" },
    { id: "l2", name: "ALPHA FARM", location: " bhaluka", activeCyclesCount: 1, createdAt: "2026-03-20T06:00:00Z" },
    { id: "l3", name: "BETA FARM", location: "Bhaluka ", activeCyclesCount: 2, createdAt: "2025-03-20T06:00:00Z" },
    { id: "l4", name: "GAMMA FARM", location: "Bhaluka", activeCyclesCount: 0, createdAt: "2026-07-05T06:00:00Z" },
    { id: "l5", name: "DELTA FARM", location: null, activeCyclesCount: 1, createdAt: "2026-12-05T06:00:00Z" },
] };
const policyFixture = [
    { effectiveFrom: "2026-01-01T00:00:00Z", baseSellPrice: "140.00", docPricePerBird: "45.00", feedPricePerBag: "3900.00" },
    { effectiveFrom: "2026-10-01T00:00:00Z", baseSellPrice: "151.50", docPricePerBird: "52.00", feedPricePerBag: "4050.00" },
    { effectiveFrom: "2027-01-01T00:00:00Z", baseSellPrice: "999", docPricePerBird: "99", feedPricePerBag: "9999" },
];
const rich = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: { ...auto, farmers: locFarmers, policies: policyFixture, orgName: "New Hope Farms BD Ltd" }, targets: {} });
const wa = byTitle(rich, "Working Area");
assert.equal(wa.source, undefined, "working area is manual");
assert.deepEqual(tx(wa).slice(1), ["This year My working area was :", "1.Bhaluka", "2.Trishal"], "working area: " + JSON.stringify(tx(wa)));
assert.ok(tx(byTitle(built, "Working Area")).includes("1.Bhaluka"));
const noLoc = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: { ...auto, farmers: { items: [] } }, targets: {} });
assert.deepEqual(tx(byTitle(noLoc, "Working Area")).slice(2), ["1.", "2.", "3."], "no locations: three blank area cards");

// other company capacity: manual chart + linked table with the company list
const cap = byTitle(rich, "Area Wise Other Company Capacity");
assert.equal(cap.source, undefined);
assert.deepEqual(chartOf(cap)!.categories, ["CP", "ACI", "Paragon", "Alal 71", "Suguna", "Kazi", "Mars", "Agro Get", "Biswash", "Abir", "Towa", "Other"]);
assert.deepEqual(chartOf(cap)!.series.map((s) => s.name), ["Volume"]);
assert.ok(chartOf(cap)!.series[0].values.every((v) => v === null));
assert.ok(cap.elements.some((e) => e.kind === "table" && e.linkedChartId === cap.elements.find((c) => c.kind === "chart")!.id), "table linked to the chart");

// farmer number per area (+ total); capacity left for the officer
const fno = byTitle(rich, "My Area-Based Farmer No & Capacity");
assert.equal(fno.source, "farmerCapacity");
assert.deepEqual(chartOf(fno)!.categories, ["Bhaluka", "Trishal", "Total"]);
assert.deepEqual(chartOf(fno)!.series.map((s) => s.name), ["Farmer No", "Total Quantity ('000)"]);
assert.deepEqual(chartOf(fno)!.series[0].values, [3, 1, 5], "counts per area, total = all farmers");
assert.deepEqual(chartOf(fno)!.series[1].values, [null, null, null]);
assert.deepEqual(chartOf(byTitle(noLoc, "My Area-Based Farmer No & Capacity"))!.categories, ["Area 1", "Area 2", "Total"]);

// equipment table: farms with a running cycle only (no empty farms), names + locations prefilled, by name
const eq = tableOf(byTitle(rich, "Total Farm List and Equipment"))!;
assert.deepEqual(eq.rows[0], ["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"]);
assert.deepEqual(eq.rows.slice(1).map((r) => r[0]), ["ALPHA FARM", "BETA FARM", "DELTA FARM"], "only farms with an active cycle");
assert.deepEqual(eq.rows[1], ["ALPHA FARM", "", "bhaluka", "", "", ""]);
assert.equal(byTitle(rich, "Total Farm List and Equipment").source, "farmList");
assert.deepEqual(tableOf(byTitle(rich, "Own Farms Equipment"))!.rows, [["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"], ["", "", "", "", "", ""]]);
assert.equal(tableOf(byTitle(rich, "Broiler Customer List"))!.rows.length, 4, "header + 3 empty rows");

// other companies' policy: the officer's own organization first (from their price policy), then competitors
const pol = tableOf(byTitle(rich, "Broiler Contract Farming Other Companies Policy"))!;
assert.deepEqual(pol.rows.map((r) => r[0]), ["Company Name", "New Hope Farms BD Ltd", "C.P Company", "Paragon", "March Feed", "Tamim Agro", "Kazi Farm", "Biswas", "Suguna"]);
assert.deepEqual(pol.rows[1], ["New Hope Farms BD Ltd", "52 BDT", "4050 BDT", "151.5 BDT"]);
assert.deepEqual(tableOf(byTitle(built, "Broiler Contract Farming Other Companies Policy"))!.rows[1], ["Our company", "", "", ""], "no org name, no policy: generic blank row");
// an organization that is also in the competitor list is not listed twice
const paragonDeck = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: { ...auto, orgName: "Paragon Poultry Ltd" }, targets: {} });
const paragonRows = tableOf(byTitle(paragonDeck, "Broiler Contract Farming Other Companies Policy"))!.rows.map((r) => r[0]);
assert.equal(paragonRows[1], "Paragon Poultry Ltd");
assert.ok(!paragonRows.includes("Paragon"), "own organization not repeated as a competitor");
// department line from the account
assert.equal(departmentLine("New Hope Farms BD Ltd", "Mymensingh"), "CBF Department, New Hope Farms BD Ltd, Mymensingh Branch");
assert.equal(departmentLine(null, null), "CBF Department");
assert.equal(departmentLine("  Acme Feeds ", ""), "CBF Department, Acme Feeds");

// farm visit chart
const visit = byTitle(rich, "Month Wise Daily Avg. Farm Visit");
assert.equal(chartOf(visit)!.categories.length, 12);
assert.deepEqual(chartOf(visit)!.series.map((s) => s.name), ["Visits"]);
assert.ok(tx(visit).includes("January To December-2026"));

// problems per month: all 12 months
const prob = tx(byTitle(rich, "Faced with problems from Jan To Dec - 2026")).find((t) => t.startsWith("January:"))!;
assert.equal(prob.split("\n").length, 12);
assert.ok(prob.endsWith("December: "));

// addition list: farmers by the month they were added (deck year, up to the deck month)
const add = tableOf(byTitle(rich, "Jan – Dec Addition Farm List"))!;
assert.deepEqual(add.rows[0], ["Month", "Name", "Capacity", "Total"]);
assert.equal(add.rows.length, 14, "header + 12 months + Total");
assert.deepEqual(add.rows[3], ["March", "ZED POULTRY, ALPHA FARM", "", ""]);
assert.deepEqual(add.rows[7], ["July", "GAMMA FARM", "", ""]);
assert.equal(add.rows[12][1], "", "December is after the November deck");
assert.equal(add.rows[13][0], "Total");
const cancel = tableOf(byTitle(rich, "Jan – Dec Cancelation Farm List"))!;
assert.deepEqual(cancel.rows[0], ["Month", "Name", "Capacity"]);
assert.equal(cancel.rows.length, 14);

// standard text
{
    const items = (t: string) => listItems(byTitle(rich, t)).map((e) => e.text);
    assert.equal(items("Targets December, 2026")[0], "1. Keep mortality under 5%");
    assert.equal(items("Targets December, 2026").at(-1), "7. Maintain target DOC, feed and sale properly.");
    assert.equal(items(WORK_PLAN_TITLE)[0], "1. Search and develop new farmers to expand the business.");
    assert.equal(items(WORK_PLAN_TITLE).at(-1), "7. Fulfil my target every month.");
}

// market visit: subtitle + 4 cards, each with a caption; everything on the slide
const mv = byTitle(rich, "Market Visit");
assert.ok(tx(mv).includes("New farm & Old Farm visit pictures"));
assert.equal(mv.elements.filter((e) => e.kind === "shape" && e.slot === "photo").length, 4);
assert.equal(tx(mv).filter((t) => t === "Name:\nCapacity:  Pcs\nLocation:").length, 4);
assert.ok(mv.elements.every((e) => e.x >= 0 && e.y >= 0 && e.x + e.w <= 1280 && e.y + e.h <= 720), "market visit fits");
// every element of every slide stays on the slide
for (const s of rich.slides) assert.ok(s.elements.every((e) => e.slot === "ring" || e.x + e.w <= 1280 && e.y + e.h <= 720), "fits: " + s.title);

// carry over: season words follow the month
const seasonTitles = (d: typeof built) => [d.slides.find((s) => s.type === "section" && /Management$/.test(s.title ?? ""))!.title, ...d.slides.filter((s) => s.source === "seasonManagement").map((s) => s.title), contentsItems(d)[3]];
const dec = carryOver(rich, { month: "2026-12", auto, targets: {} });
assert.deepEqual(seasonTitles(dec), ["Problems and Winter Management", ...WINTER, "4. Winter Management"]);
const feb = buildDeck({ month: "2026-02", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} });
const mar = carryOver(feb, { month: "2026-03", auto, targets: {} });
assert.deepEqual(seasonTitles(mar), ["Problems and Summer Management", ...SUMMER, "4. Summer Management"]);
// the pair stays right after the section slide, in order, and its content follows the season
const marIdx = mar.slides.findIndex((s) => s.title === "Problems and Summer Management");
assert.deepEqual(mar.slides.slice(marIdx + 1, marIdx + 4).map((s) => s.title), [...SUMMER, "Problems & Solution"]);
assert.ok(tx(mar.slides[marIdx + 1]).some((t) => t.startsWith("1. Cooling & ventilation\n")), "summer key points");
assert.ok(tableOf(mar.slides[marIdx + 2])!.rows[1].join("|") === "Day 1–3|32–33|90–91", "summer brooding table");
assert.ok(tableOf(mar.slides.find((s) => s.title === "Problems & Solution")!)!.rows[1][0].startsWith("The farmer bill is very late"), "problems carried");
assert.ok(!mar.slides.some((s) => /Winter/.test(s.title ?? "") || tx(s).some((t) => /Winter/.test(t))), "no Winter left");
// regenerated from the data on carry over
{
    const carriedNo = dec.slides.find((s) => s.title === "My Area-Based Farmer No & Capacity")!;
    assert.equal(carriedNo.source, "farmerCapacity");
    assert.deepEqual(chartOf(carriedNo)!.series[0].values, chartOf(G.farmerCapacity(auto.farmers, theme))!.series[0].values);
}
// new year: year-wide titles move to the new year without breaking the month label
const jan = carryOver(dec, { month: "2027-01", auto, targets: {} });
assert.ok(jan.slides.some((s) => s.title === "Faced with problems from Jan To Dec - 2027"));
assert.ok(tx(jan.slides.find((s) => s.title === "Month Wise Daily Avg. Farm Visit")!).includes("January To December-2027"));
assert.ok(jan.slides.some((s) => s.title === "Doc Placement January"));

// ---- seasonal management slides
const seasonPair = (d: typeof built) => d.slides.filter((s) => s.source === "seasonManagement");
const december = buildDeck({ month: "2026-12", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} });
{
    const i = december.slides.findIndex((s) => s.title === "Problems and Winter Management");
    assert.deepEqual(december.slides.slice(i + 1, i + 4).map((s) => s.title), [...WINTER, "Problems & Solution"], "section, key points, brooding, problems");
    const [kp, br] = seasonPair(december);
    assert.ok(tx(kp).includes("MANAGEMENT IS EVERYTHING IN WINTER") && tx(kp).includes("Optimizing local broiler production in cold weather."));
    assert.ok(tx(kp).includes("Management\nis everything\nin winter"), "centre circle text");
    assert.equal(kp.elements.filter((e) => e.kind === "shape" && e.shape === "ellipse").length, 2, "circle + ring");
    const cards = kp.elements.filter((e) => e.kind === "text" && /^\d\. /.test(e.text));
    assert.deepEqual(cards.map((e) => (e.kind === "text" ? e.text.split("\n")[0] : "")), ["1. Temperature control", "2. Ventilation", "3. Feed & water", "4. Biosecurity", "5. Health monitoring"]);
    for (const c of cards) assert.ok(c.kind === "text" && c.runs?.[0].b === true && c.runs.map((r) => r.t).join("") === c.text && c.style.fill, "bold heading run, filled card");
    assert.ok(tx(kp).some((t) => t.includes("32–35°C")));
    assert.ok(tx(br).includes("Recommended broiler chick winter temperature") && tx(br).includes("Maximizing chick comfort & growth"));
    assert.deepEqual(tableOf(br)!.rows.map((r) => r[0]), ["Age", "Day 1–3", "Day 4–7", "Day 8–14", "Day 15–21", "Day 22–28", "Day 29–35", "Day 36+"]);
    assert.deepEqual(tableOf(br)!.rows[2], ["Day 4–7", "31–33", "88–91"]);
    assert.ok(tx(br).some((t) => t.startsWith("Heat lamp height check\n")) && tx(br).some((t) => t.startsWith("Pre-arrival & setup\n")));
    // problems & solution: the officer's two standing issues plus an empty row, still a manual slide
    const prob = december.slides.find((s) => s.title === "Problems & Solution")!;
    assert.equal(prob.source, undefined);
    assert.deepEqual(tableOf(prob)!.rows.map((r) => r[0]), ["Problems", "The farmer bill is very late, this is a very bad issue for our company", "Feed load and unload is delayed due to depot transfer", ""]);
    assert.match(tableOf(prob)!.rows[1][1], /^Dear Boss, .* CP, Paragon, Mars\. This needs to be solved ASAP\.$/);
    assert.equal(tableOf(prob)!.rows[2][1], "Feed load and unloading should be on time");
}
assert.deepEqual(seasonPair(buildDeck({ month: "2026-05", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} })).map((s) => s.title), SUMMER);
assert.deepEqual(seasonPair(buildDeck({ month: "2026-08", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} })).map((s) => s.title), MONSOON);
// every season: 5 points, 3 sections, an 8-row table; lines short enough for their cards; everything on the slide
const inside = (s: { title?: string; elements: { x: number; y: number; w: number; h: number }[] }) =>
    s.elements.every((e) => e.x >= 0 && e.y >= 0 && e.w > 0 && e.h > 0 && e.x + e.w <= 1280 && e.y + e.h <= 720);
for (const [season, month] of [["Winter", "2026-12"], ["Summer", "2026-05"], ["Monsoon", "2026-08"]] as const) {
    const c = seasonContent(season);
    assert.equal(c.keyPoints.points.length, 5, season);
    assert.equal(c.brooding.sections.length, 3, season);
    assert.equal(c.brooding.table.length, 8, season);
    for (const p of c.keyPoints.points) { assert.equal(p.body.split("\n").length, 2, p.heading); for (const l of p.body.split("\n")) assert.ok(l.length <= 36, `${season} key point line too long: ${l}`); }
    for (const p of [...c.brooding.sections, c.brooding.note]) { assert.equal(p.body.split("\n").length, 2, p.heading); for (const l of p.body.split("\n")) assert.ok(l.length <= 48, `${season} brooding line too long: ${l}`); }
    assert.ok(c.keyPoints.centre.split("\n").length <= 3 && c.keyPoints.centre.split("\n").every((l) => l.length <= 14), `${season} centre fits the circle`);
    const d = buildDeck({ month, officerName: "X", department: "D", themeId: "newhope", auto, targets: {} });
    for (const s of [...seasonPair(d), d.slides.find((x) => x.title === "Problems & Solution")!]) assert.ok(inside(s), `inside 1280x720: ${s.title}`);
    // cards do not overlap each other or the circle's bounding box
    const boxes = seasonPair(d)[0].elements.filter((e) => (e.kind === "text" && /^\d\. /.test(e.text)) || (e.kind === "shape" && e.shape === "ellipse"));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ring = (a.kind === "shape") && (b.kind === "shape");
        if (!ring) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${season}: card overlap`);
    }
}
// an old deck's empty "<Season> Management" photo slide becomes the season pair on carry over
{
    const old = structuredClone(feb);
    const i = old.slides.findIndex((s) => s.source === "seasonManagement");
    old.slides.splice(i, 2, photosSlide({ title: "Winter Management", count: 2 }, theme));
    const up = carryOver(old, { month: "2026-03", auto, targets: {} });
    assert.deepEqual(seasonPair(up).map((s) => s.title), SUMMER);
    assert.ok(!up.slides.some((s) => s.type === "photos" && /Management$/.test(s.title ?? "")));
}

// placeholder locations ("Nothing", "None", "-", ...) are not working areas
assert.equal(G.isPlaceholderLocation(" Nothing "), true);
for (const v of ["", "-", "--", "none", "NONE", "n/a", "N/A", "na", "null", "unknown", "nil", "No", "0", null, undefined]) assert.equal(G.isPlaceholderLocation(v), true, `placeholder: ${v}`);
for (const v of ["Bhaluka", "Nothingpur", "No. 4 Road", "10 Mile"]) assert.equal(G.isPlaceholderLocation(v), false, `real place: ${v}`);
const junkFarmers = { items: [
    { id: "j1", name: "A", location: "Nothing", activeCyclesCount: 1 },
    { id: "j2", name: "B", location: " none ", activeCyclesCount: 1 },
    { id: "j3", name: "C", location: "N/A", activeCyclesCount: 1 },
    { id: "j4", name: "D", location: "Trishal", activeCyclesCount: 1 },
    { id: "j5", name: "E", location: "-", activeCyclesCount: 1 },
] };
assert.deepEqual(farmerAreas(junkFarmers), [{ name: "Trishal", count: 1 }], "only real places are areas");
const junkDeck = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: { ...auto, farmers: junkFarmers }, targets: {} });
assert.ok(tx(byTitle(junkDeck, "Working Area")).includes("1.Trishal"), "working area: " + JSON.stringify(tx(byTitle(junkDeck, "Working Area"))));
assert.ok(!tx(byTitle(junkDeck, "Working Area")).some((t) => /Nothing|none|N\/A/i.test(t)));
assert.deepEqual(chartOf(byTitle(junkDeck, "My Area-Based Farmer No & Capacity"))!.categories, ["Trishal", "Total"]);
const junkArea = G.statRows(G.areaVolume({ farmers: junkFarmers.items.map((f, i) => ({ farmerId: f.id, totalDoc: 100 * (i + 1) })) }, junkFarmers, { placed: 1500, target: 0 }, theme))
    .map(([l, v]) => `${l}: ${v}`).join("\n");
assert.match(junkArea, /Unknown area: 1100 Pcs/, "placeholders count as unknown area: " + junkArea);
assert.match(junkArea, /Trishal: 400 Pcs/);
assert.ok(!/Nothing|none|N\/A|^-:/im.test(junkArea), junkArea);

// carry over keeps per-word formatting while relabelling the month
const styled = structuredClone(rich);
const tgtSl = styled.slides.find((s) => s.title === "Targets December, 2026")!;
const tgtTitle = tgtSl.elements.find((e) => e.kind === "text" && e.text === "Targets December, 2026")!;
if (tgtTitle.kind === "text") tgtTitle.runs = [{ t: "Targets " }, { t: "December, 2026", c: "#FF0000" }];
const tgtBody = tgtSl.elements.find((e) => e.kind === "text" && e.text.startsWith("1. Keep mortality"))!;
if (tgtBody.kind === "text") tgtBody.runs = [{ t: "1. Keep " }, { t: "mortality", b: true }, { t: tgtBody.text.slice("1. Keep mortality".length) }];
const titleSl = styled.slides[0];
const monthLine = titleSl.elements.find((e) => e.kind === "text" && e.text === "November - 2026")!;
if (monthLine.kind === "text") monthLine.runs = [{ t: "November", u: true }, { t: " - 2026" }];
const carried = carryOver(styled, { month: "2026-12", auto, targets: {} });
const cT = carried.slides.find((s) => s.title === "Targets January, 2027")!;
const cTitle = cT.elements.find((e) => e.kind === "text" && e.text === "Targets January, 2027")!;
assert.deepEqual(cTitle.kind === "text" && cTitle.runs, [{ t: "Targets " }, { t: "January, 2027", c: "#FF0000" }], "relabelled month keeps its colour");
const cBody = cT.elements.find((e) => e.kind === "text" && e.text.startsWith("1. Keep mortality"))!;
assert.deepEqual(cBody.kind === "text" && cBody.runs?.[1], { t: "mortality", b: true }, "untouched formatting survives");
const cMonth = carried.slides[0].elements.find((e) => e.kind === "text" && e.text === "December - 2026")!;
assert.ok(cMonth.kind === "text" && cMonth.runs && cMonth.runs.map((r) => r.t).join("") === "December - 2026", "title slide month line stays consistent");
assert.deepEqual(cMonth.kind === "text" && cMonth.runs?.[0], { t: "December", u: true });
for (const s of carried.slides) for (const e of s.elements) if (e.kind === "text" && e.runs) assert.equal(e.runs.map((r) => r.t).join(""), e.text, "runs match text after carry over");

console.log("presentation generators: all assertions passed");
