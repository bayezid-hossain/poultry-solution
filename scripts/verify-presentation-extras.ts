// More auto-fill (officer.reports.presentationExtras) and Beautify (tidy + AI actions). Run: npx tsx scripts/verify-presentation-extras.ts
import assert from "node:assert/strict";
import { applyBeautifyAction, beautifyInput, beautifySlide, grounded, GRID, isFixed, numbersIn, sanitizeActions, tidySlide, withBackground } from "../lib/presentation/beautify";
import { normalizeExtras, type PresentationExtras } from "../lib/presentation/extras";
import * as G from "../lib/presentation/generators";
import { chartTableSlide, LOGO_URI, monthCardLines, monthCards, sectionSlide, tableSlides, textSlide, titleSlide } from "../lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type ChartElement, type Slide, type SlideElement, type TableElement, type TextElement } from "../lib/presentation/model";
import { buildDeck, carryOver, keepTypedCells, refreshSource, type AutoData } from "../lib/presentation/templates";
import { effectiveTargets, latestTarget, mergeTargets, targetHistory } from "../lib/presentation/targets";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const textsOf = (s: Slide) => s.elements.filter((e): e is TextElement => e.kind === "text").map((e) => e.text);
const inside = (s: Slide) => s.elements.every((e) => e.slot === "ring" || e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W + 0.5 && e.y + e.h <= SLIDE_H + 0.5);
const months12 = <T>(f: (m: number) => T) => Array.from({ length: 12 }, (_, i) => f(i + 1));

// ---------------------------------------------------------------- extras normalising

{
    assert.equal(normalizeExtras(null), undefined);
    assert.equal(normalizeExtras("x"), undefined);
    const n = normalizeExtras({ feedSalesByMonth: [{ month: 13, bags: 1, tons: 1 }, { month: 1, bags: "40", tons: "2" }, "junk"], customers: Array.from({ length: 30 }, (_, i) => ({ party: `P${i}`, birds: 1 })), emptyFarmers: [{ name: "A", lastCycleEnd: "2026-11-03" }, { name: "" }] })!;
    assert.deepEqual(n.feedSalesByMonth, [{ month: 1, bags: 40, tons: 2 }], "bad months and rows dropped, strings read as numbers");
    assert.equal(n.customers.length, 20, "customers capped at 20");
    assert.equal(n.emptyFarmers.length, 1);
    assert.equal(n.emptyFarmers[0].lastCycleEnd, "2026-11-03", "Dhaka date kept as it is");
    assert.deepEqual(n.additions, [], "missing lists are empty");
}

// ---------------------------------------------------------------- fixtures

const farmers = { items: [
    { id: "a", name: "MAIMUNA POULTRY", location: "Bhaluka", activeCyclesCount: 2, mainStock: 186 },
    { id: "b", name: "ARIFUR RAHMAN", location: "bhaluka ", activeCyclesCount: 0, mainStock: 40 },
    { id: "c", name: "ROFYQUL", location: "Trishal", activeCyclesCount: 0, mainStock: 3 },
    { id: "d", name: "NOOR FARM", location: null, activeCyclesCount: 1, mainStock: 0 },
] };
const extras: PresentationExtras = {
    feedSalesByMonth: months12((m) => ({ month: m, bags: m === 1 ? 40 : m === 11 ? 1234 : 0, tons: m === 1 ? 2 : m === 11 ? 61.7 : 0 })),
    farmCapacity: [{ farmerId: "a", capacity: 3000 }, { farmerId: "b", capacity: 1500 }, { farmerId: "c", capacity: 1000 }, { farmerId: "d", capacity: 0 }],
    emptyFarmers: [
        { farmerId: "c", name: "ROFYQUL", location: "Trishal", capacity: 1000, lastCycleEnd: "2026-11-03", feedLeftTons: 0.15, daysEmpty: 12 },
        { farmerId: "b", name: "ARIFUR RAHMAN", location: "Bhaluka", capacity: 1500, lastCycleEnd: "2026-09-20", feedLeftTons: 2, daysEmpty: 56 },
    ],
    visitsByMonth: months12((m) => ({ month: m, visits: m <= 11 ? 60 : 0, visitDays: m <= 11 ? 22 : 0, avgPerDay: m <= 11 ? 2.7 : 0 })),
    problemsByMonth: months12((m) => ({ month: m, items: m === 1 ? ["Gumboro", "IB"] : m === 7 ? ["Heat stress"] : [] })),
    additions: months12((m) => ({ month: m, farmers: m === 3 ? [{ name: "ZED POULTRY", capacity: 2000 }, { name: "ALPHA FARM", capacity: 1200 }] : m === 7 ? [{ name: "GAMMA FARM", capacity: 1500 }] : [] })),
    cancellations: months12((m) => ({ month: m, farmers: m === 5 ? [{ name: "OLD FARM", capacity: 800 }] : [] })),
    customers: [
        { party: "Rahim Traders", location: "Bhaluka Bazar", birds: 12000, saleDays: 6, perDay: 2000 },
        { party: "Karim", location: "-", birds: 900, saleDays: 1, perDay: 900 },
    ],
};

// ---------------------------------------------------------------- generators with extras

{
    // feed sale from deliveries
    const feed = chartOf(G.feedByMonth({ monthlyData: [] }, theme, extras));
    assert.equal(feed.series[0].values[0], 2);
    assert.equal(feed.series[0].values[10], 61.7);
    assert.equal(feed.series[0].values[1], null, "no delivery: a gap, not 0");
    // fallback: feed consumed from the annual report
    const old = chartOf(G.feedByMonth({ monthlyData: [{ monthNumber: 0, chicksIn: 1, chicksSold: 1, averageAge: 1, totalBirdWeight: 1, feedConsumption: 2000, survivalRate: 1, epi: 1, fcr: 1, averagePrice: 1 }] }, theme));
    assert.equal(old.series[0].values[0], 100);

    // empty farmers: new columns, longest empty first
    const empty = tableOf(G.emptyFarmers(farmers, theme, extras)[0]);
    assert.deepEqual(empty.rows[0], ["SL", "Farm Name", "Capacity", "Location", "Last Cycle Ended", "Feed Left (Ton)", "Days Empty"]);
    assert.deepEqual(empty.rows[1], ["1", "ARIFUR RAHMAN", "1500", "Bhaluka", "20/09/2026", "2.00", "56"]);
    assert.deepEqual(empty.rows[2], ["2", "ROFYQUL", "1000", "Trishal", "03/11/2026", "0.15", "12"]);
    const emptyOld = tableOf(G.emptyFarmers(farmers, theme)[0]);
    assert.deepEqual(emptyOld.rows[1], ["1", "ARIFUR RAHMAN", "", "bhaluka", "", "2.00", ""], "fallback: feed left from main stock");

    // farmer no & capacity per area
    const fc = chartOf(G.farmerCapacity(farmers, theme, extras));
    assert.deepEqual(fc.categories, ["Bhaluka", "Trishal", "Total"]);
    // as on the standard slide: Total Quantity (birds) on the left axis, Farmer No on the second axis
    assert.deepEqual(fc.series.map((s) => s.name), ["Total Quantity", "Farmer No"]);
    assert.deepEqual(fc.series[1].values, [2, 1, 4]);
    assert.deepEqual(fc.series[0].values, [4500, 1000, 5500], "summed capacity per area, total of all farmers");
    assert.ok(fc.secondAxis, "Farmer No on a second axis");
    assert.deepEqual(chartOf(G.farmerCapacity(farmers, theme)).series[0].values, [null, null, null], "fallback: no capacity");

    // farm list: quantity = capacity, 0 = blank
    const fl = tableOf(G.farmList(farmers, theme, extras)[0]);
    assert.deepEqual(fl.rows[1], ["MAIMUNA POULTRY", "3000", "Bhaluka", "", "", ""]);
    assert.equal(fl.rows.find((r) => r[0] === "NOOR FARM")![1], "", "capacity 0 (no cycles yet) is blank");

    // farm visits per day
    const fv = G.farmVisit("2026-11", theme, extras);
    assert.equal(fv.source, "farmVisit");
    assert.equal(chartOf(fv).series[0].values[0], 2.7);
    assert.equal(chartOf(fv).series[0].values[11], null);
    assert.ok(textsOf(fv).includes("January To December-2026"));

    // problems by month
    const pb = G.problemsByMonth("2026-11", theme, extras);
    // 12 month cards, as on the standard slide
    assert.equal(monthCards(pb).length, 12);
    const body = monthCardLines(pb)!;
    assert.equal(body.split("\n").length, 12);
    assert.ok(body.startsWith("January: Gumboro, IB\nFebruary: \n"));
    assert.ok(body.includes("July: Heat stress"));

    // additions: one row per farmer, month + monthly total merged, grand total
    const add = G.additions(farmers, "2026-11", theme, extras);
    const at = tableOf(add[0]);
    assert.deepEqual(at.rows[0], ["Month", "Name", "Capacity", "Total"]);
    assert.deepEqual(at.rows[3], ["March", "ZED POULTRY", "2000", "3200"]);
    assert.deepEqual(at.rows[4], ["", "ALPHA FARM", "1200", ""]);
    assert.deepEqual(at.merges, [{ r: 3, c: 0, rowSpan: 2, colSpan: 1 }, { r: 3, c: 3, rowSpan: 2, colSpan: 1 }]);
    const allRows = add.flatMap((s) => tableOf(s).rows.slice(1));
    assert.equal(allRows.length, 12 + 1 + 1, "12 months, one extra row for March's second farmer, total");
    assert.deepEqual(allRows[allRows.length - 1], ["Total", "3 farms", "", "4700"]);
    assert.ok(add.every((s) => s.source === "additions" && inside(s)));
    // fallback: names joined per month (today's table)
    const addOld = tableOf(G.additions({ items: [{ id: "x", name: "NEW ONE", activeCyclesCount: 0, createdAt: "2026-02-10T08:00:00Z" }] }, "2026-11", theme)[0]);
    assert.deepEqual(addOld.rows[2], ["February", "NEW ONE", "", ""]);

    // cancellations
    const ct = G.cancellations(theme, extras).flatMap((s) => tableOf(s).rows);
    assert.deepEqual(ct.find((r) => r[0] === "May"), ["May", "OLD FARM", "800", "800"]);
    assert.deepEqual(tableOf(G.cancellations(theme)[0]).rows[0], ["Month", "Name", "Capacity"], "fallback: today's empty list");

    // customers
    const cu = tableOf(G.customers(theme, extras)[0]);
    assert.deepEqual(cu.rows[1], ["Rahim Traders", "2000", "Bhaluka Bazar", "", "regular"]);
    assert.deepEqual(cu.rows[2], ["Karim", "900", "", "", ""]);
    assert.equal(tableOf(G.customers(theme)[0]).rows.length, 4, "fallback: header + 3 empty rows");
}

// ---------------------------------------------------------------- deck, refresh, carry over

const auto: AutoData = { annual: { monthlyData: [] }, production: [], placements: { farmers: [] }, active: { items: [] }, farmers, policies: [], placedThisMonth: 0, extras };
const deck = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto, targets: {} });
{
    const sources = new Set(deck.slides.map((s) => s.source));
    for (const k of ["emptyFarmers", "farmerCapacity", "farmList", "farmVisit", "problemsByMonth", "additions", "cancellations", "customers", "feedByMonth"]) assert.ok(sources.has(k), `automatic: ${k}`);
    for (const s of deck.slides) assert.ok(inside(s), `fits: ${s.title}`);
    // a deck without extras (older server) still builds, same slides
    const old = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: { ...auto, extras: undefined }, targets: {} });
    assert.deepEqual(old.slides.map((s) => s.title), deck.slides.map((s) => s.title));

    // typed equipment and mobile numbers survive a refresh and the next month
    const typed = structuredClone(deck);
    const fl = typed.slides.find((s) => s.source === "farmList")!;
    tableOf(fl).rows[1] = ["MAIMUNA POULTRY", "3000", "Bhaluka", "4", "2", "Yes"];
    const cu = typed.slides.find((s) => s.source === "customers")!;
    tableOf(cu).rows[1][3] = "01711-000000";
    const more = { ...extras, farmCapacity: extras.farmCapacity.map((c) => (c.farmerId === "a" ? { ...c, capacity: 3500 } : c)) };
    const refreshed = refreshSource(typed, "farmList", { ...auto, extras: more });
    assert.deepEqual(tableOf(refreshed.slides.find((s) => s.source === "farmList")!).rows[1], ["MAIMUNA POULTRY", "3500", "Bhaluka", "4", "2", "Yes"], "capacity from the data, equipment kept");
    const next = carryOver(typed, { month: "2026-12", auto, targets: {} });
    assert.equal(tableOf(next.slides.find((s) => s.source === "customers")!).rows[1][3], "01711-000000", "mobile kept next month");
    assert.equal(tableOf(next.slides.find((s) => s.source === "farmList")!).rows[1][3], "4");
    // only the listed columns, only into empty cells
    const kept = keepTypedCells("farmList", [fl], G.farmList(farmers, theme, extras));
    assert.equal(tableOf(kept[0]).rows[1][1], "3000", "data wins over a typed quantity");
    const ef = G.emptyFarmers(farmers, theme, extras);
    assert.equal(keepTypedCells("emptyFarmers", [fl], ef), ef, "other reports: nothing kept");
}

// ---------------------------------------------------------------- beautify: tidy

const allNumbers = (s: Slide) => s.elements.flatMap((e) => (e.kind === "text" ? numbersIn(e.text) : e.kind === "table" ? e.rows.flatMap((r) => r.flatMap(numbersIn)) : e.kind === "chart" ? e.series.flatMap((x) => x.values.map(String)) : [])).sort();
const overlap = (a: SlideElement, b: SlideElement) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

{
    // a messy text slide: an off-grid box, one hanging off the slide, an empty box, three uneven cards in a column
    const s = textSlide({ title: "Farm Notes", body: "DOC placed 4200 Pcs in Bhaluka" }, theme);
    const body = s.elements.find((e) => e.kind === "text" && e.slot === "body")! as TextElement;
    Object.assign(body, { x: 70, y: 143, w: 500, h: 120 });
    const mk = (id: string, x: number, y: number, w: number, h: number, t: string): TextElement => ({ id, kind: "text", text: t, x, y, w, h, rotation: 0, z: 3, style: { fontSize: 16 } });
    s.elements.push(mk("off", 1100, 650, 300, 100, "Off the edge 12"));
    s.elements.push(mk("empty", 700, 400, 200, 60, "   "));
    s.elements.push(mk("c1", 700, 140, 400, 60, "One 1"), mk("c2", 700, 213, 400, 60, "Two 2"), mk("c3", 700, 330, 400, 60, "Three 3"));
    const lockedEl = mk("lock", 33, 601, 180, 40, "Locked 7");
    lockedEl.locked = true;
    s.elements.push(lockedEl);
    const before = structuredClone(s);
    const t = tidySlide(s);
    assert.ok(inside(t), "everything inside the slide");
    assert.ok(!t.elements.some((e) => e.id === "empty"), "empty text box removed");
    const logo = t.elements.find((e) => e.kind === "image" && e.uri === LOGO_URI)!;
    assert.deepEqual(logo, before.elements.find((e) => e.id === logo.id), "logo untouched");
    assert.deepEqual(t.elements.find((e) => e.id === "lock"), lockedEl, "locked untouched");
    const tb = t.elements.find((e) => e.id === body.id)!;
    assert.equal(tb.x % GRID, 0, "on the grid");
    assert.equal(tb.y % GRID, 0);
    const title = t.elements.find((e) => e.kind === "text" && e.slot === "title")!;
    assert.deepEqual([title.x, title.y], [64, 34], "title at the theme's header place");
    const cs = ["c1", "c2", "c3"].map((id) => t.elements.find((e) => e.id === id)!);
    const g1 = cs[1].y - (cs[0].y + cs[0].h), g2 = cs[2].y - (cs[1].y + cs[1].h);
    assert.ok(Math.abs(g1 - g2) <= 1, `equal gaps (${g1}, ${g2})`);
    // no overlap that was not there before
    for (const a of t.elements) for (const b of t.elements) {
        if (a.id >= b.id || !overlap(a, b)) continue;
        const a0 = before.elements.find((e) => e.id === a.id)!, b0 = before.elements.find((e) => e.id === b.id)!;
        assert.ok(overlap(a0, b0), `no new overlap: ${a.id} / ${b.id}`);
    }
    assert.deepEqual(allNumbers(t).filter((n) => n), allNumbers(before).filter((n) => n), "numbers unchanged by tidy");

    // a tidy slide stays as it is (title slide: texts lined up with the logo, not pulled onto the grid)
    const ts = titleSlide({ title: "Monthly Presentation", subtitle: "November - 2026", presenter: "X", department: "D" }, theme);
    const tt = tidySlide(ts);
    for (const e of tt.elements) assert.equal(e.x, ts.elements.find((o) => o.id === e.id)!.x, "title slide texts stay lined up with the logo");
    // designed slides (custom) are not snapped
    const custom: Slide = { ...textSlide({ title: "X", body: "y" }, theme), type: "custom" };
    const cb = custom.elements.find((e) => e.slot === "body")!;
    cb.x = 71;
    assert.equal(tidySlide(custom).elements.find((e) => e.id === cb.id)!.x, 71);
    // table height: whole equal rows
    const tab = tableSlides({ title: "T", rows: [["a", "b"], ["1", "2"], ["3", "4"]], headerRow: true }, theme)[0];
    tableOf(tab).h = 125;
    const th = tableOf(tidySlide(tab));
    assert.equal(th.h % th.rows.length, 0);
}

// ---------------------------------------------------------------- beautify: actions

{
    const s = textSlide({ title: "Monthly Summary", body: "This month we placed 4200 Pcs DOC at MAIMUNA POULTRY and the FCR was 1.52 which is good" }, theme);
    const body = s.elements.find((e) => e.kind === "text" && e.slot === "body")! as TextElement;
    const title = s.elements.find((e) => e.kind === "text" && e.slot === "title")! as TextElement;
    const logo = s.elements.find((e) => e.kind === "image")!;

    // sanitize: drops what is not allowed
    const raw = [
        { type: "layout", variant: "textCard" },
        { type: "layout", variant: "nope" },
        { type: "emphasize", elementId: body.id, words: ["4200 Pcs", "not there"] },
        { type: "shorten", elementId: body.id, text: "Placed 4200 Pcs DOC at MAIMUNA POULTRY, FCR 1.52" },
        { type: "bullets", elementId: body.id, items: ["a", "b"] },                        // second rewrite of one element
        { type: "shorten", elementId: title.id, text: "Summary 99" },                       // invents a number
        { type: "icon", elementId: logo.id, icon: "bird" },                                 // the logo
        { type: "card", elementId: "missing" },
        { type: "explode" },
        null,
    ];
    const ok = sanitizeActions(s, raw);
    assert.deepEqual(ok.map((a) => a.type), ["layout", "emphasize", "shorten"]);
    assert.deepEqual((ok[1] as { words: string[] }).words, ["4200 Pcs"]);
    assert.ok(!sanitizeActions(s, [{ type: "shorten", elementId: body.id, text: "We placed DOC at the farm, FCR 1.52" }]).length, "dropped: number 4200 and the name are missing");
    assert.ok(grounded("Bhaluka placed 1,200 Pcs", "1200 Pcs placed in Bhaluka"));
    assert.ok(!grounded("Bhaluka placed 1,200 Pcs", "1300 Pcs placed in Bhaluka"));

    // each applier
    const lay = applyBeautifyAction(s, { type: "layout", variant: "textCard" }, theme);
    assert.equal(lay.layoutId, "textCard");
    const em = applyBeautifyAction(s, { type: "emphasize", elementId: body.id, words: ["4200 Pcs"] }, theme).elements.find((e) => e.id === body.id) as TextElement;
    assert.equal(em.text, body.text, "emphasis keeps the text");
    const run = em.runs!.find((r) => r.t === "4200 Pcs")!;
    assert.ok(run.b && run.c && run.cr, "bold, accent colour with its theme role");
    const sh = applyBeautifyAction(s, { type: "shorten", elementId: body.id, text: "Placed 4200 Pcs DOC at MAIMUNA POULTRY, FCR 1.52" }, theme).elements.find((e) => e.id === body.id) as TextElement;
    assert.equal(sh.text, "Placed 4200 Pcs DOC at MAIMUNA POULTRY, FCR 1.52");
    const bu = applyBeautifyAction(s, { type: "bullets", elementId: body.id, items: ["4200 Pcs DOC at MAIMUNA POULTRY", "FCR 1.52"] }, theme).elements.find((e) => e.id === body.id) as TextElement;
    assert.equal(bu.text, "• 4200 Pcs DOC at MAIMUNA POULTRY\n• FCR 1.52");
    const ic = applyBeautifyAction(s, { type: "icon", elementId: body.id, icon: "bird" }, theme);
    const icon = ic.elements.find((e) => e.kind === "shape" && e.shape === "icon")!;
    const moved = ic.elements.find((e) => e.id === body.id)!;
    assert.ok(icon.x + icon.w <= moved.x && moved.x + moved.w === body.x + body.w, "icon left of the text, text narrowed");
    const cd = applyBeautifyAction(s, { type: "card", elementId: body.id }, theme);
    const card = cd.elements.find((e) => e.slot === "card")!;
    const inner = cd.elements.find((e) => e.id === body.id)!;
    assert.ok(card.kind === "shape" && card.shape === "roundRect" && card.z < inner.z, "card behind the text");
    assert.ok(inner.x > card.x && inner.x + inner.w < card.x + card.w, "text inset in the card");

    const ch = chartTableSlide({ title: "FCR", chartType: "bar", categories: ["Jan", "Feb"], series: [{ name: "FCR", values: [1.5, 1.6] }] }, theme);
    const chart = chartOf(ch);
    assert.equal(sanitizeActions(ch, [{ type: "chartType", elementId: chart.id, chartType: "pie" }]).length, 0);
    const ct = applyBeautifyAction(ch, sanitizeActions(ch, [{ type: "chartType", elementId: chart.id, chartType: "line" }])[0], theme);
    assert.equal(chartOf(ct).chartType, "line");
    assert.deepEqual(chartOf(ct).series, chart.series, "chart data unchanged");

    // whole pass: numbers unchanged, locked / logo untouched, inside, payload compact
    const full = beautifySlide(s, [{ type: "layout", variant: "textCard" }, { type: "emphasize", elementId: body.id, words: ["FCR"] }, { type: "icon", elementId: body.id, icon: "lightbulb" }], theme);
    assert.deepEqual(allNumbers(full.slide), allNumbers(s), "numbers unchanged");
    assert.deepEqual(full.slide.elements.find((e) => e.id === logo.id), logo);
    assert.ok(inside(full.slide));
    assert.ok(full.slide.elements.filter(isFixed).length >= 1);
    const input = beautifyInput(s);
    assert.ok(input.variants.includes("textCard") && input.elements.every((e) => e.kind !== "image"), "payload: variants, no logo");
    assert.equal(input.width, 1280);
    assert.ok(JSON.stringify(input).length < 8000);

    // background picture on a section slide, under a wash
    const sec = withBackground(sectionSlide({ title: "Target and Work Plan" }, theme), { uri: "file:///bg.jpg", naturalW: 1024, naturalH: 1024 }, theme);
    const bg = sec.elements.find((e) => e.slot === "background")!, wash = sec.elements.find((e) => e.slot === "wash")!;
    assert.ok(bg.kind === "image" && bg.w === SLIDE_W && bg.h === SLIDE_H && bg.crop.t > 0, "cover crop");
    assert.ok(bg.z < wash.z && wash.z < Math.min(...sec.elements.filter((e) => e !== bg && e.slot !== "wash").map((e) => e.z)));
    assert.equal(withBackground(sec, { uri: "file:///b2.jpg", naturalW: 1, naturalH: 1 }, theme).elements.filter((e) => e.slot === "background").length, 1, "replaced, not stacked");
}

// ---------------------------------------------------------------- DOC targets carry forward

{
    // no targets at all
    assert.deepEqual(effectiveTargets([], 2026), {});
    assert.equal(latestTarget([{}, undefined], "2026-05"), undefined);
    // carry forward inside a year; months before the first target stay empty
    const a = { "2026-03": 40000 }, b = { "2026-07": 45000 };
    const eff = effectiveTargets([a, b], 2026);
    assert.equal(eff["2026-02"], undefined);
    assert.equal(eff["2026-03"], 40000);
    assert.equal(eff["2026-06"], 40000);
    assert.equal(eff["2026-07"], 45000);
    assert.equal(eff["2026-12"], 45000);
    // across years: January 2027 takes December's carried value
    assert.equal(effectiveTargets([a, b], 2027)["2027-01"], 45000);
    assert.equal(latestTarget([a, b], "2028-05"), 45000);
    // a typed value overrides from that month on; later maps win for the same month; bad values ignored
    assert.equal(latestTarget([a, b, { "2026-09": 30000 }], "2026-08"), 45000);
    assert.equal(latestTarget([a, b, { "2026-09": 30000 }], "2026-10"), 30000);
    assert.equal(latestTarget([{ "2026-07": 1 }, b], "2026-07"), 45000);
    assert.deepEqual(mergeTargets([{ "2026-13": 5, "x": 1, "2026-01": NaN, "2026-02": 0, "2026-04": 10 } as Record<string, number>]), { "2026-04": 10 });
    // from all saved decks, newer edits winning
    const hist = targetHistory([{ updatedAt: "2026-12-01", targets: { "2026-05": 50000 } }, { updatedAt: "2026-06-01", targets: { "2026-05": 1000, "2026-02": 2000 } }, { updatedAt: "2026-01-01" }]);
    assert.deepEqual(hist, { "2026-02": 2000, "2026-05": 50000 });

    // generators: target slides use the effective targets; the deck stores only typed ones
    const auto0: AutoData = { annual: { monthlyData: [] }, production: [], placements: { farmers: [] }, active: { items: [] }, farmers: { items: [] }, policies: [], placedThisMonth: 30000, targetHistory: { "2026-03": 40000 } };
    const d = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: auto0, targets: {} });
    assert.deepEqual(d.targets, {}, "only typed targets stored");
    const tva = d.slides.find((s) => s.source === "targetVsAchievement")!;
    assert.deepEqual(chartOf(tva).series[0].values, [40000, 30000], "carried target");
    assert.ok(textsOf(tva).some((t) => t.includes("75%")));
    const doc = chartOf(d.slides.find((s) => s.source === "docByMonth")!);
    assert.deepEqual(doc.series[1].values, [null, null, 40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000, 40000, null], "no target after the deck month");
    const docTable = tableOf(d.slides.find((s) => s.source === "docByMonth")!);
    assert.ok(docTable.rows.some((r) => r[0] === "Target" && r[11] === "40000"), "linked table row follows");
    assert.ok(textsOf(d.slides.find((s) => s.source === "areaVolume")!).some((t) => /^40,?000 Pcs$/.test(t)), "area volume: target card");
    // a target typed for a month overrides from then on, also on carry over and refresh
    const typed = buildDeck({ month: "2026-11", officerName: "X", department: "D", themeId: "newhope", auto: auto0, targets: { "2026-10": 35000 } });
    assert.deepEqual(chartOf(typed.slides.find((s) => s.source === "docByMonth")!).series[1].values.slice(8), [40000, 35000, 35000, null]);
    const dec = carryOver(typed, { month: "2026-12", auto: { ...auto0, targetHistory: undefined }, targets: {} });
    assert.deepEqual(chartOf(dec.slides.find((s) => s.source === "targetVsAchievement")!).series[0].values[0], 35000, "carried into the next month");
    const jan = carryOver(dec, { month: "2027-01", auto: auto0, targets: {} });
    assert.deepEqual(chartOf(jan.slides.find((s) => s.source === "targetVsAchievement")!).series[0].values[0], 35000, "and into the next year");
    const re = refreshSource(jan, "docByMonth", { ...auto0, targetHistory: { "2026-10": 50000 } });
    assert.equal(chartOf(re.slides.find((s) => s.source === "docByMonth")!).series[1].values[0], 35000, "the deck's own typed targets win over other decks'");
}

console.log("presentation extras + beautify + targets: all assertions passed");
