// Officers' feedback on v1.0.66 (12 items). Run: npx tsx scripts/verify-presentation-feedback.ts
import assert from "node:assert/strict";
import { draftFacts } from "../lib/presentation/ai-facts";
import { beautifyInput, beautifySlide, grounded, sanitizeActions, visiblyChanged, withBackground } from "../lib/presentation/beautify";
import { applyChartData, chartTableRows, tableChartData } from "../lib/presentation/chart-link";
import type { PresentationExtras } from "../lib/presentation/extras";
import * as G from "../lib/presentation/generators";
import { applyImportChoices } from "../lib/presentation/import-apply";
import { infographicSlide } from "../lib/presentation/infographic-layouts";
import { listItems, sectionSlide, tableSlides, textSlide, titleSlide } from "../lib/presentation/layouts";
import { isTextLike, layoutVariants } from "../lib/presentation/layout-variants";
import { indexAfterDelete, newDeck, removeSlide, type ChartElement, type Deck, type ShapeElement, type Slide, type TableElement, type TextElement } from "../lib/presentation/model";
import { guessMonthWithoutYear, monthOfWord, relabelMonth } from "../lib/presentation/month-label";
import { buildDeck, carryOver, EMPTY_AUTO, keepTypedCells, WORK_PLAN_TITLE, type AutoData } from "../lib/presentation/templates";
import { blend, contrastRatio, dominantColor, EDITOR_DARK, editorBackground, getTheme } from "../lib/presentation/themes";
import { SAMPLE_INFOGRAPHICS } from "./infographic-samples";

const theme = getTheme("newhope");
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const m12 = <T>(f: (m: number) => T) => Array.from({ length: 12 }, (_, i) => f(i + 1));
const extras = (p: Partial<PresentationExtras>): PresentationExtras => ({
    feedSalesByMonth: m12((m) => ({ month: m, bags: 0, tons: 0 })), farmCapacity: [], emptyFarmers: [], visitsByMonth: [], problemsByMonth: [], additions: [], cancellations: [], customers: [], ...p,
});
const farmers = { items: [
    { id: "a", name: "MAIMUNA POULTRY", location: "Bhaluka", activeCyclesCount: 2, mainStock: 186, createdAt: "2026-02-03T06:00:00Z" },
    { id: "b", name: "ARIFUR RAHMAN", location: "Bhaluka", activeCyclesCount: 0, mainStock: 40, createdAt: "2025-05-01T06:00:00Z" },
    { id: "c", name: "NOOR FARM", location: "Trishal", activeCyclesCount: 1, mainStock: 0, createdAt: "2026-11-10T06:00:00Z" },
    { id: "d", name: "BABUL", location: "Trishal", activeCyclesCount: 0, mainStock: 3, createdAt: "2026-11-20T06:00:00Z" },
] };

// ---------------------------------------------------------------- 1. empty farmers: inactive farms empty at most 60 days
{
    assert.equal(G.EMPTY_FARM_MAX_DAYS, 60);
    const ef = (name: string, daysEmpty: number | null, lastCycleEnd: string | null) => ({ farmerId: name, name, location: "Bhaluka", capacity: 1000, lastCycleEnd, feedLeftTons: 0.5, daysEmpty });
    const ex = extras({ emptyFarmers: [ef("TEN", 10, "2026-12-04"), ef("SIXTY", 60, "2026-10-15"), ef("SIXTY-ONE", 61, "2026-10-14"), ef("OLD", 200, "2026-05-28"), ef("NEW NEVER RAN", 5, null), ef("OLD NEVER RAN", 400, null), ef("UNKNOWN", null, null)] });
    const t = tableOf(G.emptyFarmers(farmers, theme, ex)[0]);
    assert.deepEqual(t.rows.slice(1, -1).map((r) => r[1]), ["SIXTY", "TEN", "NEW NEVER RAN"], "only farms empty <= 60 days (a farm that never ran: registered <= 60 days ago), longest first");
    assert.deepEqual(t.rows.slice(1, -1).map((r) => r[0]), ["1", "2", "3"], "numbered after the cut");
    assert.deepEqual(t.rows[t.rows.length - 1].slice(0, 3), ["", "Total:", "3000"], "Total row, as on the standard slide");
    // older servers (no extras): every farm without a running cycle, as before
    assert.deepEqual(tableOf(G.emptyFarmers(farmers, theme)[0]).rows.slice(1, -1).map((r) => r[1]), ["ARIFUR RAHMAN", "BABUL"]);
}

// ---------------------------------------------------------------- 2. total farm list: active cycles only
{
    const ex = extras({ farmCapacity: [{ farmerId: "a", capacity: 3000 }, { farmerId: "c", capacity: 1200 }, { farmerId: "b", capacity: 900 }] });
    const t = tableOf(G.farmList(farmers, theme, ex)[0]);
    assert.deepEqual(t.rows.slice(1).map((r) => [r[0], r[1]]), [["MAIMUNA POULTRY", "3000"], ["NOOR FARM", "1200"]], "farms with a running cycle only, capacity kept");
    assert.deepEqual(tableOf(G.farmList(farmers, theme)[0]).rows.slice(1).map((r) => r[0]), ["MAIMUNA POULTRY", "NOOR FARM"], "older servers too");
}

// ---------------------------------------------------------------- 3. regular customers slide
{
    const ex = extras({ customers: [
        { party: "Rahim Traders", location: "Bhaluka Bazar", birds: 42000, saleDays: 18, perDay: 2333 },
        { party: "Karim Store", location: "-", birds: 900, saleDays: 1, perDay: 900 },
        { party: "Hasan Broiler", location: "Trishal", birds: 15000, saleDays: 3, perDay: 5000 },
        { party: "Two Days", location: "", birds: 5000, saleDays: 2, perDay: 2500 },
    ] });
    const rc = G.regularCustomers(theme, ex);
    assert.equal(rc[0].title, "Regular Customers");
    assert.equal(rc[0].source, "regularCustomers");
    const t = tableOf(rc[0]);
    assert.deepEqual(t.rows[0], G.REGULAR_CUSTOMER_HEAD);
    assert.deepEqual(t.rows.slice(1), [["Rahim Traders", "18", "42000", "2333", "Bhaluka Bazar", ""], ["Hasan Broiler", "3", "15000", "5000", "Trishal", ""]], "3+ sale days, most days first");
    assert.equal(tableOf(G.regularCustomers(theme)[0]).rows.length, 4, "no data: header + 3 empty rows");
    // right after the customer list in a new deck
    const auto = { ...EMPTY_AUTO, extras: ex } as AutoData;
    const deck = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "newhope", targets: {}, auto });
    const ci = deck.slides.findIndex((s) => s.source === "customers");
    assert.equal(deck.slides[ci + 1].source, "regularCustomers");
    // a deck made before the slide existed gets it after its customer list next month (once)
    const old: Deck = { ...deck, slides: deck.slides.filter((s) => s.source !== "regularCustomers") };
    const next = carryOver(old, { month: "2026-12", auto, targets: {} });
    const ni = next.slides.findIndex((s) => s.source === "customers");
    assert.equal(next.slides[ni + 1].source, "regularCustomers");
    assert.equal(next.slides.filter((s) => s.source === "regularCustomers").length, 1);
    assert.equal(carryOver(next, { month: "2027-01", auto, targets: {} }).slides.filter((s) => s.source === "regularCustomers").length, 1, "not added twice");
    // typed mobile numbers are kept when the slide is rebuilt
    const typed = rc.map((s) => ({ ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, rows: e.rows.map((r, i) => (i === 1 ? [...r.slice(0, 5), "01711-000000"] : r)) } : e)) }));
    assert.equal(tableOf(keepTypedCells("regularCustomers", typed, G.regularCustomers(theme, ex))[0]).rows[1][5], "01711-000000");
}

// ---------------------------------------------------------------- 4. feed sale tons = bags x 50 / 1000, with a year total
{
    // known bags: 1394 bags = 69.7 t, 3 bags = 0.15 t (not rounded to 0.2), 2000 bags = 100 t
    const ex = extras({ feedSalesByMonth: m12((m) => ({ month: m, bags: m === 1 ? 2000 : m === 2 ? 1394 : m === 3 ? 3 : 0, tons: 0 })) });
    const s = G.feedByMonth({ monthlyData: [] }, theme, ex);
    const c = chartOf(s);
    assert.deepEqual(c.series[0].values.slice(0, 4), [100, 69.7, 0.15, null], "tons from bags, 2 decimals, no data = gap");
    assert.equal(c.tableTotal, true);
    const t = tableOf(s);
    assert.equal(t.rows[0][13], "Total", "a Total column after December");
    assert.equal(t.rows[1][13], "169.85", "year total in tons");
    assert.equal(t.rows[1][1], "100");
    // the server's tons are used when it sends no bags
    assert.deepEqual(chartOf(G.feedByMonth({ monthlyData: [] }, theme, extras({ feedSalesByMonth: m12((m) => ({ month: m, bags: 0, tons: m === 5 ? 12.35 : 0 })) }))).series[0].values[4], 12.35);
    // older servers: feed consumed (bags) from the annual report, the same conversion
    const row = (monthNumber: number, feedConsumption: number) => ({ monthNumber, chicksIn: 1, chicksSold: 1, averageAge: 1, totalBirdWeight: 1, feedConsumption, survivalRate: 1, epi: 1, fcr: 1, averagePrice: 1 });
    const old = G.feedByMonth({ monthlyData: [row(0, 1394), row(1, 3)] }, theme);
    assert.deepEqual(chartOf(old).series[0].values.slice(0, 2), [69.7, 0.15]);
    assert.equal(tableOf(old).rows[1][13], "69.85");
    assert.equal(tableOf(G.annualPerformance({ monthlyData: [row(1, 3)] }, theme)[0]).rows[1][5], "0.15", "performance table: same tons");
    // editing the chart keeps the Total column in step; reading the table back skips it
    const edited = applyChartData(s, c.id, { categories: c.categories, series: [{ name: "Ton", values: c.categories.map((_, i) => (i < 2 ? 10 : null)) }] });
    assert.equal(tableOf(edited).rows[1][13], "20");
    assert.equal(tableChartData(tableOf(edited))!.categories.length, 12, "Total is not a month");
    assert.deepEqual(chartTableRows({ categories: ["A"], series: [{ name: "S", values: [1] }] }), [["", "A"], ["S", "1"]], "other charts: no total");
    // AI facts: months only
    const deck = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "newhope", targets: {}, auto: { ...EMPTY_AUTO, extras: ex } as AutoData });
    assert.deepEqual(draftFacts(deck).feedTonByMonth, { January: 100, February: 69.7, March: 0.15 });
}

// ---------------------------------------------------------------- 5. addition farm list: by registration date
{
    // with the extra data the server lists farmers by farmer.created_at (feed-reminder-up presentation-extras.ts)
    const ex = extras({ additions: m12((m) => ({ month: m, farmers: m === 11 ? [{ name: "NOOR FARM", capacity: 1200 }, { name: "BABUL", capacity: null }] : [] })) });
    const t = tableOf(G.additions(farmers, "2026-11", theme, ex)[0]);
    assert.deepEqual(t.rows.slice(1).filter((r) => r[1]).map((r) => r.slice(0, 3)), [["November", "NOOR FARM", "1200"], ["", "BABUL", ""], ["Total", "2 farms", ""]]);
    // older servers: the farmer list's join date (createdAt), deck year, up to the deck month
    const o = tableOf(G.additions(farmers, "2026-11", theme)[0]);
    assert.equal(o.rows[2][1], "MAIMUNA POULTRY", "February: registered 3 Feb (its first cycle does not matter)");
    assert.equal(o.rows[11][1], "NOOR FARM, BABUL");
    assert.ok(!o.rows.some((r) => r[1].includes("ARIFUR")), "registered in 2025");
}

// ---------------------------------------------------------------- 6. yearly price summary: bars
{
    const c = chartOf(G.priceSummary({ monthlyData: [] }, [{ effectiveFrom: "2026-01-01", baseSellPrice: "140" }], 2026, theme));
    assert.equal(c.chartType, "bar");
    assert.deepEqual(c.series.map((s) => s.name), ["Our Price", "Avg Price"], "grouped bars: our price next to the average");
}

// ---------------------------------------------------------------- 7. delete a slide in the editor
{
    assert.equal(indexAfterDelete(2, 5), 2, "the next slide takes its place");
    assert.equal(indexAfterDelete(4, 5), 3, "deleting the last: the new last one");
    assert.equal(indexAfterDelete(0, 2), 0);
    assert.equal(indexAfterDelete(0, 1), 0);
    const d = newDeck({ month: "2026-11", officerName: "T", themeId: "newhope" });
    const three = { ...d, slides: [textSlide({ title: "A", body: "a" }, theme), textSlide({ title: "B", body: "b" }, theme), textSlide({ title: "C", body: "c" }, theme)] };
    const after = removeSlide(three, three.slides[1].id);
    assert.deepEqual(after.slides.map((s) => s.title), ["A", "C"]);
    assert.equal(after.slides[indexAfterDelete(1, 3)].title, "C");
}

// ---------------------------------------------------------------- 8. background picture shows
{
    const photo = { uri: "file:///bg.jpg", naturalW: 1344, naturalH: 768 };
    const title = titleSlide({ title: "Monthly Presentation", subtitle: "December - 2026", presenter: "Test Officer", department: "CBF Department, New Hope, Bhaluka Branch" }, theme);
    const bg = withBackground(title, photo, theme);
    const img = bg.elements.find((e) => e.slot === "background")!;
    const washes = bg.elements.filter((e): e is ShapeElement => e.slot === "wash");
    const z = (e: { z: number }) => e.z;
    assert.equal(img.kind, "image");
    assert.ok(washes.length >= 2 && washes.every((w) => w.locked && w.z > img.z), "washes above the picture, locked");
    assert.ok(bg.elements.filter((e) => e.slot !== "background" && e.slot !== "wash").every((e) => e.z > Math.max(...washes.map(z))), "slide content above the wash");
    assert.equal(Math.min(...bg.elements.map(z)), img.z, "the picture is the bottom layer (drawn first in the app and in PowerPoint)");
    const alphaAt = (x: number) => {
        const w = washes.find((s) => x >= s.x && x < s.x + s.w);
        return w ? parseInt(w.style.fill!.slice(7, 9), 16) / 255 : 0;
    };
    // the old single wash was 78% everywhere: the picture was all but invisible
    assert.ok(alphaAt(1240) <= 0.2, `picture clearly visible beside the text (wash ${alphaAt(1240)})`);
    const textX = 100;
    const a = alphaAt(textX);
    for (const photoColor of ["#404040", "#C0C0C0"]) {
        const under = blend(theme.titleBackground, photoColor, a);
        assert.ok(contrastRatio(theme.onTitle, under) >= 3, `title text readable over a ${photoColor} photo`);
    }
    assert.ok(washes.every((w) => w.x >= 0 && w.x + w.w <= 1280 + 0.5) && Math.abs(washes.reduce((n, w) => n + w.w, 0) - 1280) <= 2, "bands cover the slide once");
    // a second picture replaces the first (no stacking)
    const again = withBackground(bg, { uri: "file:///b2.jpg", naturalW: 1, naturalH: 1 }, theme);
    assert.equal(again.elements.filter((e) => e.slot === "background").length, 1);
    assert.equal(again.elements.filter((e) => e.slot === "wash").length, washes.length);
    // beautify on a slide with a picture leaves the picture and the wash alone
    const tidied = beautifySlide(again, [], theme).slide;
    assert.deepEqual(tidied.elements.filter((e) => e.slot === "wash" || e.slot === "background").map((e) => [e.x, e.w]), again.elements.filter((e) => e.slot === "wash" || e.slot === "background").map((e) => [e.x, e.w]));
    assert.ok(!beautifyInput(again).elements.some((e) => e.role === "wash" || e.role === "background"));
    // section slide
    const sec = withBackground(sectionSlide({ title: "Target and Work Plan" }, theme), photo, theme);
    assert.ok(sec.elements.some((e) => e.slot === "background"));
    // infographic photo: the wash is no longer a fixed 82%
    const info = infographicSlide(SAMPLE_INFOGRAPHICS[0], theme, { background: photo });
    const iw = info.elements.find((e) => e.slot === "wash")!;
    const ia = parseInt(iw.style.fill!.slice(7, 9), 16);
    assert.ok(ia < 0xd0 && ia >= 0x59, `infographic wash lighter (${ia.toString(16)})`);
    assert.ok(contrastRatio(theme.bodyColor, blend(theme.background, "#404040", ia / 255)) >= 3);
}

// ---------------------------------------------------------------- 9. text editor background by contrast
{
    assert.equal(dominantColor([{ t: "white words here", c: "#FFFFFF" }, { t: "x" }], "#1F2933"), "#FFFFFF");
    assert.equal(dominantColor([{ t: "a" }, { t: "bb", c: "#ff0000" }, { t: "plain text" }], "#1F2933"), "#1F2933");
    assert.equal(editorBackground("#FFFFFF", "#FFFFFF", theme.titleBackground), theme.titleBackground, "white text on a white slide: dark box");
    assert.equal(editorBackground("#FFFFFF", "#F7FAF7"), EDITOR_DARK);
    assert.equal(editorBackground("#FFD700", "#FFFFFF", theme.titleBackground), theme.titleBackground, "yellow text: dark box");
    assert.equal(editorBackground("#1F2933", "#14432A"), "#FFFFFF", "dark text on a dark fill: white box");
    assert.equal(editorBackground("#FFFFFF", "#14432A"), "#14432A", "readable already: the slide colour stays");
    assert.equal(editorBackground("#1F2933", "#F7FAF7"), "#F7FAF7");
    assert.equal(editorBackground("#FFFFFF", "#FFFFFF", "#EEEEEE"), EDITOR_DARK, "a light 'dark' colour is not used");
}

// ---------------------------------------------------------------- 10. month names follow the new month
{
    const r = relabelMonth;
    assert.equal(r("Targets November - 2026", "2026-11", "2026-12"), "Targets December - 2026");
    assert.equal(r("Doc Placement October", "2026-10", "2026-11"), "Doc Placement November", "no year");
    assert.equal(r("Targets December, 2026", "2026-12", "2027-01"), "Targets January, 2027", "comma, year moves");
    assert.equal(r("Targets December 2026", "2026-12", "2027-01"), "Targets January 2027");
    assert.equal(r("Nov 2026 report", "2026-11", "2026-12"), "Dec 2026 report", "short stays short");
    assert.equal(r("NOVEMBER-2026", "2026-11", "2026-12"), "DECEMBER-2026", "case kept");
    assert.equal(r("Novemer - 2026", "2026-11", "2026-12"), "December - 2026", "misspelt month");
    assert.equal(r("Faced with problems from Jan To Dec - 2026", "2026-12", "2027-01"), "Faced with problems from Jan To Dec - 2027", "year range moves to the new year");
    assert.equal(r("January To December - 2026", "2026-11", "2026-12"), "January To December - 2026", "range: same year, untouched");
    assert.equal(r("Jan – Dec Addition Farm List", "2026-12", "2027-01"), "Jan – Dec Addition Farm List");
    assert.equal(r("Oct - Nov plan", "2026-11", "2026-12"), "Oct - Nov plan", "range ends are not this month");
    assert.equal(r("Sales in Nov 2025 and November 2026", "2026-11", "2026-12"), "Sales in Nov 2025 and December 2026", "another year's month stays");
    assert.equal(r("Farmers may visit in May", "2026-05", "2026-06"), "Farmers may visit in June", "lower-case 'may' is a word");
    assert.equal(r("January: Gumboro\nFebruary: IB\nNovember: CRD", "2026-11", "2026-12"), "January: Gumboro\nFebruary: IB\nNovember: CRD", "a month-by-month list is left alone");
    assert.equal(r("The Augusta farm", "2026-08", "2026-09"), "The Augusta farm");
    assert.equal(r("Marketing plan", "2026-03", "2026-04"), "Marketing plan");
    assert.equal(monthOfWord("Sept")?.month, 8);
    assert.equal(guessMonthWithoutYear(["Monthly Presentation", "Doc Placement October", "Targets"], "2026-11"), "2026-10");
    assert.equal(guessMonthWithoutYear(["Doc Placement December"], "2027-01"), "2026-12", "a later month is last year's");
    assert.equal(guessMonthWithoutYear(["Jan To Dec Broiler Performance"], "2026-11"), null);

    // "From last month" on a deck whose titles and texts were written by hand (as the officers' own decks are)
    const d = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "newhope", targets: {}, auto: EMPTY_AUTO });
    const setTitle = (s: Slide, t: string): Slide => ({ ...s, title: t, elements: s.elements.map((e) => (e.kind === "text" && e.slot === "title" ? { ...e, text: t } : e)) });
    const edited: Deck = { ...d, slides: d.slides.map((s) => {
        if ((s.title ?? "").startsWith("Doc Placement")) return setTitle(s, "Doc Placement November");
        if ((s.title ?? "").startsWith("Targets")) return setTitle(s, "Targets November, 2026");
        if (s.type === "title") return { ...s, elements: s.elements.map((e) => (e.kind === "text" && e.slot === "subtitle" ? { ...e, text: "Nov, 2026" } : e)) };
        if (s.title === WORK_PLAN_TITLE) { const last = listItems(s).at(-1)!; return { ...s, elements: s.elements.map((e) => (e.id === last.id && e.kind === "text" ? { ...e, text: `${e.text} Finish November work before 30 November.`, runs: undefined } : e)) }; }
        return s;
    }) };
    const tbl = tableSlides({ title: "My notes", rows: [["Month", "Note"], ["November", "keep"]], headerRow: true }, theme)[0];
    edited.slides.push(tbl);
    const next = carryOver(edited, { month: "2026-12", auto: EMPTY_AUTO, targets: {} });
    const titles = next.slides.map((s) => s.title);
    assert.ok(titles.includes("Doc Placement December"), "section without year");
    assert.ok(titles.includes("Targets December, 2026"), "comma form");
    const sub = next.slides[0].elements.find((e): e is TextElement => e.kind === "text" && e.slot === "subtitle")!;
    assert.equal(sub.text, "Dec, 2026", "title slide month line");
    assert.equal(next.slides[0].elements.find((e): e is TextElement => e.kind === "text" && e.slot === "presenter")!.text, "T");
    const wp = listItems(next.slides.find((s) => s.title === WORK_PLAN_TITLE)!).at(-1)!;
    assert.ok(wp.text.endsWith("Finish December work before 30 December."), "month words inside text boxes");
    assert.deepEqual(tableOf(next.slides.find((s) => s.title === "My notes")!).rows[1], ["November", "keep"], "table cells never change");
    assert.ok(next.slides.some((s) => s.title === "Faced with problems from Jan To Dec - 2026"));
    // December -> January: the year moves everywhere
    const jan = carryOver(next, { month: "2027-01", auto: EMPTY_AUTO, targets: {} });
    assert.ok(jan.slides.some((s) => s.title === "Targets January, 2027"));
    assert.ok(jan.slides.some((s) => s.title === "Doc Placement January"));
    assert.equal(jan.slides[0].elements.find((e): e is TextElement => e.kind === "text" && e.slot === "subtitle")!.text, "Jan, 2027");

    // an imported deck that names its month without a year ("Doc Placement October")
    const imp: Deck = { ...newDeck({ month: "2026-11", officerName: "T", themeId: "newhope" }), slides: [
        { ...setTitle(sectionSlide({ title: "x" }, theme), "Doc Placement October"), type: "custom", layoutId: "imported" },
        { ...setTitle(textSlide({ title: "x", body: "Visit every farm in October." }, theme), "Targets October"), type: "custom", layoutId: "imported" },
    ] };
    const out = applyImportChoices({ deck: imp, report: imp.slides.map((s, i) => ({ slideIndex: i, title: s.title ?? "", skipped: [] })), fileMonth: null, stats: { slides: 2, texts: 0, shapes: 0, tables: 0, pictures: 0, charts: 0, skipped: 0 }, mediaUris: [] }, { month: "2026-11", updateReports: false });
    assert.deepEqual(out.slides.map((s) => s.title), ["Doc Placement November", "Targets November"]);
    assert.ok(out.slides[1].elements.some((e) => e.kind === "text" && e.text === "Visit every farm in November."));
    // formatting survives a relabel
    const fmt = { ...d, slides: [{ ...textSlide({ title: "Targets November - 2026", body: "x" }, theme), elements: [{ id: "t", kind: "text" as const, text: "Targets November - 2026", runs: [{ t: "Targets " }, { t: "November - 2026", c: "#FF0000" }], x: 0, y: 0, w: 100, h: 50, rotation: 0, z: 1, style: {} }] }] };
    const fr = carryOver(fmt, { month: "2027-01", auto: EMPTY_AUTO, targets: {} }).slides[0].elements[0] as TextElement;
    assert.equal(fr.text, "Targets January - 2027");
    assert.deepEqual(fr.runs, [{ t: "Targets " }, { t: "January - 2027", c: "#FF0000" }]);
}

// ---------------------------------------------------------------- 11. running stock: no last-update column
{
    const active = { items: [{ farmerId: "a", farmerName: "MAIMUNA POULTRY", doc: 1200, age: 1, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29" }, { farmerId: "a", farmerName: "MAIMUNA POULTRY", doc: 900, age: 9, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29" }] };
    const slides = G.runningStock({ items: [...active.items, ...Array.from({ length: 20 }, (_, i) => ({ farmerId: `f${i}`, farmerName: `F${String(i).padStart(2, "0")}`, doc: 100, age: 3, farmerMainStock: 1, mainStockUpdatedAt: "2026-11-01" }))] }, theme);
    assert.ok(slides.length >= 2, "continued slide");
    for (const s of slides) {
        const t = tableOf(s);
        assert.deepEqual(t.rows[0], ["Farmer", "DOC", "Age", "Main Stock (bags)"]);
        assert.ok(t.rows.every((r) => r.length === 4));
        assert.ok((t.merges ?? []).every((m) => m.c < 4));
    }
}

// ---------------------------------------------------------------- 12. beautify changes text slides
{
    const targets = "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. Ensure 100% farmer brooding training.";
    const slide = textSlide({ title: "Targets November - 2026", body: targets }, theme);
    const body = slide.elements.find((e) => e.slot === "body")!;
    // the AI's numbered-list bullets were dropped: list numbers counted as facts
    assert.ok(grounded(targets, ["Keep mortality under 5%", "Achieve FCR under 1.55", "Ensure 100% farmer brooding training"].join("\n")));
    assert.ok(!grounded(targets, ["Keep mortality low", "Achieve FCR under 1.55", "Ensure 100% farmer brooding training"].join("\n")), "real numbers still count");
    // made-up placeholders and dropped month labels (a live reply on the problems slide) are refused
    const months = "January: Gumboro\nFebruary: \nMarch: Cold stress";
    assert.ok(!grounded(months, "January: (issue)\nFebruary: (issue)\nMarch: (issue)"));
    assert.ok(!grounded(months, "January: Gumboro\nMarch: Cold stress"));
    // live replies (Groq, 2026-12-14) for Targets: bullets + emphasis + layout, now applied
    const live = [{ type: "bullets", elementId: body.id, items: ["Keep mortality under 5%", "Achieve FCR under 1.55", "Ensure 100% farmer brooding training"] }, { type: "emphasize", elementId: body.id, words: ["5%"] }];
    const done = beautifySlide(slide, live, theme, 600);
    assert.deepEqual(done.actions.map((a) => a.type), ["layout", "bullets", "emphasize"], "Card layout added for a plain text slide");
    assert.equal(done.slide.layoutId, "textCard");
    assert.ok(done.changed);
    assert.ok((done.slide.elements.find((e) => e.id === body.id) as TextElement).text.startsWith("• Keep mortality under 5%"));
    // nothing from the AI: still a visible change (the Card layout)
    const none = beautifySlide(slide, [], theme);
    assert.equal(none.slide.layoutId, "textCard");
    assert.ok(none.changed);
    // already in a designed layout and nothing to do: "already looks good"
    const again = beautifySlide(none.slide, [], theme);
    assert.equal(again.changed, false);
    assert.equal(visiblyChanged(slide, slide), false);
    // long texts (Work Plan, 450+ characters): rewritten when the server read them (textCap 600), not by older servers
    const long = Array.from({ length: 7 }, (_, i) => `${i + 1}. Search and develop new farmers in area number ${i + 10} to expand the business.`).join("\n");
    const ls = textSlide({ title: "Work Plan", body: long }, theme);
    const lb = ls.elements.find((e) => e.slot === "body")!;
    const items = long.split("\n").map((l) => l.replace(/^\d+\. /, ""));
    assert.ok(long.length > 300);
    assert.equal(sanitizeActions(ls, [{ type: "bullets", elementId: lb.id, items }], 600).length, 1);
    assert.equal(sanitizeActions(ls, [{ type: "bullets", elementId: lb.id, items }]).length, 0, "older server read only 300 characters");
    assert.ok(beautifyInput(ls).elements.find((e) => e.id === lb.id)!.text!.length > 300);
    // imported text slides (type "custom") get the text layouts
    const imported: Slide = { ...textSlide({ title: "Work Plan", body: long }, theme), type: "custom", layoutId: "imported", elements: textSlide({ title: "Work Plan", body: long }, theme).elements.filter((e) => e.kind === "text").map((e) => ({ ...e, slot: undefined })) };
    imported.elements.push({ id: "lg", kind: "image", uri: "file:///logo.png", naturalW: 10, naturalH: 10, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 1160, y: 20, w: 90, h: 90, rotation: 0, z: 3, style: {} });
    assert.ok(isTextLike(imported));
    assert.deepEqual(layoutVariants(imported).map((v) => v.id), ["text", "textCard", "textTitleLeft"]);
    const ib = beautifySlide(imported, [{ type: "layout", variant: "textTitleLeft" }], theme);
    assert.equal(ib.slide.layoutId, "textTitleLeft");
    assert.ok(ib.changed);
    assert.ok(ib.slide.elements.some((e) => e.id === "lg" && e.x === 1160), "the imported logo stays");
    // not text-like: a table or a photo slide
    assert.equal(isTextLike(tableSlides({ title: "T", rows: [["a"]], headerRow: true }, theme)[0]), false);
    assert.equal(isTextLike({ ...imported, elements: [...imported.elements, { id: "p", kind: "image", uri: "file:///p.jpg", naturalW: 10, naturalH: 10, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 100, y: 200, w: 600, h: 400, rotation: 0, z: 2, style: {} }] }), false);
}

console.log("presentation feedback (12 items): all assertions passed");
