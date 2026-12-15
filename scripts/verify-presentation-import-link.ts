// Tests for linking imported charts to the tables that show their numbers (lib/presentation/import-link.ts,
// chart-link.ts applyTableEdit / applyChartData on cell-mapped tables, import-apply.ts).
// Run: npx tsx scripts/verify-presentation-import-link.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import JSZip from "jszip";
import { checkDrawnChart, drawnChartNote, replaceDrawnChart, type DrawnCheck } from "../lib/presentation/drawn-chart";
import { applyChartData, applyTableEdit, chartFromTable, chartTableRows, linkedTable, toggleTableLink } from "../lib/presentation/chart-link";
import { applyImportChoices } from "../lib/presentation/import-apply";
import { formatLike, labelKey, linkImportedCharts, looseNumber, mappedLinkCount, matchChartTable } from "../lib/presentation/import-link";
import { chartTableSlide } from "../lib/presentation/layouts";
import type { ChartElement, Deck, Slide, TableElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { importPptx, type SaveMedia } from "../lib/presentation/pptx-import";
import { buildDeck, type AutoData } from "../lib/presentation/templates";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const REFERENCE = "Nafi-Ul-Habib_Nov_2026.pptx";
const save: SaveMedia = async (m) => ({ uri: `file:///x.${m.ext}`, naturalW: m.width, naturalH: m.height });
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// A slide with a chart and an UNLINKED table holding `rows` (as an imported slide is).
const slideWith = (chart: { chartType: ChartElement["chartType"]; categories: string[]; series: ChartElement["series"] }, rows: string[][], extra: Partial<TableElement> = {}): Slide => {
    const s = chartTableSlide({ title: "T", ...chart }, theme);
    return { ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, rows, linkedChartId: undefined, ...extra } : e)) };
};
const editCell = (rows: string[][], r: number, c: number, v: string) => rows.map((row, i) => row.map((x, j) => (i === r && j === c ? v : x)));

(async () => {
    // ---- 1. numbers and labels
    assert.equal(looseNumber("37,300"), 37300);
    assert.equal(looseNumber("৩৭৩০০"), 37300, "Bangla digits");
    assert.equal(looseNumber("124%"), 124);
    assert.equal(looseNumber("49,540 Pcs"), 49540, "unit after");
    assert.equal(looseNumber("Tk 151"), 151, "unit before");
    assert.equal(looseNumber("80.75 Ton"), 80.75);
    assert.equal(looseNumber(""), null);
    assert.equal(looseNumber("Week 2"), null, "a label with a number");
    assert.equal(looseNumber("Jan"), null);
    assert.equal(formatLike(50000, "49,540 Pcs"), "50,000 Pcs");
    assert.equal(formatLike(125.2, "124%", 0), "125%");
    assert.equal(formatLike(1234, "৩৭৩০০"), "১২৩৪");
    assert.equal(labelKey("March"), labelKey("Mar"));
    assert.equal(labelKey("Sept"), labelKey("September"));
    assert.equal(labelKey(" DOC  IN "), "doc in");

    // ---- 2. the standard deck: its charts are drawn with shapes (no chart parts), so nothing is linked at import
    if (!existsSync(REFERENCE)) {
        console.log(`(${REFERENCE} not found: standard deck checks skipped)`);
    } else {
        const rr = await importPptx(readFileSync(REFERENCE).toString("base64"), { saveMedia: save });
        assert.equal(rr.stats.charts, 0, "the standard deck has no chart objects");
        const linked = rr.deck.slides.map((s, i) => [i + 1, mappedLinkCount(linkImportedCharts(s))]).filter(([, n]) => n);
        assert.deepEqual(linked, [], "no links without chart objects");

        // ---- 2a. its DRAWN charts read by position and compared with the tables
        const checks = rr.deck.slides.map((s) => checkDrawnChart(s));
        const kinds = Object.fromEntries(checks.map((c, i) => [i + 1, c?.kind]).filter(([, k]) => k));
        assert.deepEqual(kinds, { 5: "agree", 6: "agree", 8: "differ", 9: "agree", 26: "differ", 27: "differ" }, "drawn chart verdicts");
        const diffsOf = (n: number) => (checks[n - 1] as Extract<DrawnCheck, { kind: "differ" }>).diffs.map((d) => [d.series, d.category, d.chart, d.table]);
        assert.deepEqual(diffsOf(8), [["Total Quantity", "Bhaluka", "16,700", "21,500"], ["Total Quantity", "Total", "75,000", "60,000"]]);
        assert.deepEqual(diffsOf(26), [["FCR", "Oct", "1.60", ""], ["FCR", "Nov", "1.46", ""]]);
        assert.deepEqual(diffsOf(27), [["Avg Price", "Oct", "133.82", ""], ["Avg Price", "Nov", "125.39", ""]]);
        assert.equal(drawnChartNote(checks[25]), "The chart shows Oct 1.60, Nov 1.46 but the table is empty there.");
        assert.equal(drawnChartNote(checks[26]), "The chart shows Avg Price Oct 133.82, Avg Price Nov 125.39 but the table is empty there.");
        assert.equal(drawnChartNote(checks[7]), "The chart shows Total Quantity Bhaluka 16,700 (table 21,500), Total Quantity Total 75,000 (table 60,000).");
        const r9 = (checks[8] as Extract<DrawnCheck, { kind: "agree" }>).reading;
        assert.deepEqual(r9.series.map((x) => [x.name, x.kind]), [["Actual", "bar"], ["Target", "marker"]]);
        assert.equal(r9.series[0].labels[10], null, "Nov's bar has no number on it");
        assert.equal(r9.categories.length, 12, "Dec kept (no bar yet)");
        assert.deepEqual((checks[5] as Extract<DrawnCheck, { kind: "agree" }>).reading.categories, ["DOC Target", "DOC IN"], "the label under the 124% circle is not a category");

        // replaced: a real chart where the drawing was, linked; nothing but the drawing removed
        for (const n of [6, 9]) {
            const s = rr.deck.slides[n - 1];
            const parts = new Set((checks[n - 1] as Extract<DrawnCheck, { kind: "agree" }>).reading.parts);
            const out = replaceDrawnChart(s);
            const ch = chartOf(out), t = tableOf(out);
            assert.equal(t.linkedChartId, ch.id, `slide ${n}: linked`);
            assert.ok(t.chartMap, `slide ${n}: cell map`);
            assert.deepEqual(t.rows, tableOf(s).rows, `slide ${n}: table unchanged`);
            for (const e of s.elements) if (!parts.has(e.id) && e.kind !== "table") assert.ok(out.elements.some((x) => x === e), `slide ${n}: ${e.kind} ${e.kind === "text" ? e.text : ""} kept`);
            assert.equal(out.elements.length, s.elements.length - parts.size + 1);
            assert.ok(ch.x >= 0 && ch.y > 100 && ch.y + ch.h <= tableOf(s).y + 6, `slide ${n}: chart in the drawing's place`);
        }
        const r6 = replaceDrawnChart(rr.deck.slides[5]);
        assert.ok(r6.elements.some((e) => e.kind === "text" && e.text === "124%") && r6.elements.some((e) => e.kind === "text" && e.text === "Target Achieved"), "KPI circle kept");
        assert.deepEqual(chartOf(r6).series[0].values, [40000, 49540]);
        assert.deepEqual(tableOf(r6).chartMap!.formulas?.map((f) => f.op), ["pct"], "124% recomputed from the chart's bars");
        const s9 = replaceDrawnChart(rr.deck.slides[8]);
        assert.equal(chartOf(s9).chartType, "barTarget");
        assert.equal(chartOf(s9).series[0].values[10], 49540, "Nov from the table");
        assert.deepEqual(chartOf(s9).seriesColors, ["#7AC143", "#1F5C3A"], "drawn colours kept");
        const e9 = applyTableEdit(s9, tableOf(s9).id, editCell(tableOf(s9).rows, 1, 12, "41000"));
        assert.equal(chartOf(e9).series[0].values[11], 41000, "editing the table updates the replaced chart");
        // differing slides stay as imported unless the officer chose Fill
        for (const n of [8, 26, 27]) assert.equal(replaceDrawnChart(rr.deck.slides[n - 1]), rr.deck.slides[n - 1], `slide ${n} kept as is`);
        const f26 = replaceDrawnChart(rr.deck.slides[25], true);
        assert.deepEqual(tableOf(f26).rows[1].slice(10), ["1.60", "1.46", ""], "Oct / Nov written like their neighbours");
        assert.deepEqual(chartOf(f26).series[0].values.slice(8), [1.59, 1.6, 1.46, null]);
        assert.equal(tableOf(f26).linkedChartId, chartOf(f26).id);
        assert.deepEqual(tableOf(f26).rows[0], tableOf(rr.deck.slides[25]).rows[0]);
        const f8 = replaceDrawnChart(rr.deck.slides[7], true);
        assert.deepEqual(tableOf(f8).rows[1], ["Total Quantity", "16,700", "18,000", "6,500", "14,500", "3,000", "9,000", "75,000"], "conflicts overwritten with the chart's numbers");
        assert.deepEqual(tableOf(f8).rows[2], tableOf(rr.deck.slides[7]).rows[2], "Farmer No untouched");
        const f27 = replaceDrawnChart(rr.deck.slides[26], true);
        assert.equal(chartOf(f27).chartType, "line");
        assert.deepEqual(tableOf(f27).rows[2].slice(10), ["133.82", "125.39", ""]);
        assert.deepEqual(chartOf(f27).series[0].values, Array(12).fill(151), "Our Price from the table");
        // a value label that sits on no bar: unreadable, kept as is with the Make chart hint
        const moved = { ...rr.deck.slides[25], elements: rr.deck.slides[25].elements.map((e) => (e.kind === "text" && e.text === "1.53" ? { ...e, x: e.x + 45 } : e)) };
        const un = checkDrawnChart(moved);
        assert.equal(un?.kind, "unreadable");
        assert.equal(drawnChartNote(un), "Chart is a drawing; select the table → Make chart to link it.");
        assert.equal(replaceDrawnChart(moved, true), moved);
        // through the import: defaults replace 5, 6, 9; Fill chosen on 8, 26, 27 replaces them too
        const deck = applyImportChoices(rr, { month: "2026-12", updateReports: false });
        const linkedAt = (d: Deck) => d.slides.map((s, i) => (s.elements.some((e) => e.kind === "table" && e.linkedChartId && e.chartMap) ? i + 1 : 0)).filter(Boolean);
        assert.deepEqual(linkedAt(deck), [5, 6, 9]);
        const filledDeck = applyImportChoices(rr, { month: "2026-12", updateReports: false, fillDrawn: [7, 25, 26] });
        assert.deepEqual(linkedAt(filledDeck), [5, 6, 8, 9, 26, 27]);
        assert.equal(filledDeck.slides[25].elements.filter((e) => e.kind !== "chart").length, rr.deck.slides[25].elements.length - (checks[25] as Extract<DrawnCheck, { kind: "differ" }>).reading.parts.length);

        // "Make chart" on its tables: a table in its own layout is linked cell by cell, never rewritten
        // slide 8: area capacity with a Total column (Farmer No total holds: 48; Total Quantity's 60,000 does not: 72,500)
        const s8 = rr.deck.slides[7];
        const t8 = tableOf(s8);
        const made8 = chartFromTable(s8, t8.id)!;
        const lt8 = made8.slide.elements.find((e): e is TableElement => e.id === t8.id)!;
        const c8 = made8.slide.elements.find((e): e is ChartElement => e.id === made8.chartId)!;
        assert.ok(lt8.chartMap, "slide 8 table: cell map");
        assert.deepEqual(lt8.rows, t8.rows, "slide 8 table untouched by Make chart");
        assert.deepEqual(c8.categories, ["Bhaluka", "Trishal", "Madhupur", "Churkhai", "Angargara", "Boilor"]);
        assert.deepEqual(lt8.chartMap!.formulas?.map((f) => [f.cell, f.op]), [[[2, 7], "sum"]], "only the Total that held is a formula");
        const e8 = applyChartData(made8.slide, c8.id, { categories: c8.categories, series: [c8.series[0], { ...c8.series[1], values: c8.series[1].values.map((v, i) => (i === 0 ? 20 : v)) }] });
        const et8 = e8.elements.find((e): e is TableElement => e.id === t8.id)!;
        assert.deepEqual(et8.rows[2], ["Farmer No", "20", "8", "5", "7", "5", "5", "50"], "chart edit: mapped cell written, Total recomputed");
        assert.deepEqual(et8.rows[1], t8.rows[1], "Total Quantity row (and its 60,000 as typed) untouched");
        assert.deepEqual(et8.rows[0], t8.rows[0], "header with Total kept");
        // table edit on the officer's number with thousands separators
        const te8 = applyTableEdit(made8.slide, t8.id, editCell(t8.rows, 1, 1, "22,000"));
        assert.equal(chartOf({ ...te8, elements: te8.elements.filter((e) => e.id === c8.id) }).series[0].values[0], 22000, "table edit -> chart");
        assert.equal(te8.elements.find((e): e is TableElement => e.id === t8.id)!.rows[1][7], "60,000", "a Total that did not add up stays as typed");

        // slide 6: DOC Target / DOC IN / Target Achieved 124% (= DOC IN / DOC Target)
        const s6 = rr.deck.slides[5];
        const made6 = chartFromTable(s6, tableOf(s6).id)!;
        assert.ok(made6, "slide 6 chart made");
        // slides 26 / 27: blank cells for months still to come
        for (const n of [26, 27]) {
            const s = rr.deck.slides[n - 1];
            const m = chartFromTable(s, tableOf(s).id)!;
            const t = m.slide.elements.find((e): e is TableElement => e.id === tableOf(s).id)!;
            assert.deepEqual(t.rows, tableOf(s).rows, `slide ${n}: table untouched`);
            assert.equal(t.linkedChartId, m.chartId);
        }
        console.log("standard deck: drawn charts on 5/6/9 replaced and linked, 8/26/27 kept with notes (Fill links them); Make chart keeps the tables");
    }

    // ---- 3. our own exported deck re-imported: its chart + table slides come back linked
    const row = (monthNumber: number, chicksIn: number, feedConsumption: number, fcr: number, averagePrice: number) =>
        ({ month: "", monthNumber, chicksIn, chicksSold: chicksIn - 500, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption, survivalRate: 93.5, epi: 333, fcr, averagePrice, totalRevenue: 0 });
    const auto = {
        annual: { monthlyData: [row(0, 37300, 2000, 1.56, 130.6), row(1, 38000, 1394, 1.66, 138.4), row(2, 41200, 1800, 1.52, 141), row(10, 49540, 1615, 1.46, 125.39)] },
        production: [], placements: { farmers: [] }, active: { items: [] }, farmers: { items: [] }, policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: "151" }], placedThisMonth: 49540,
    } as unknown as AutoData;
    const own = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "newhope", targets: { "2026-01": 40000, "2026-11": 40000 }, auto });
    const ownImported = await importPptx(await buildPptxBase64(own, {}), { saveMedia: save });
    const withBoth = own.slides.map((s, i) => [i, s] as const).filter(([, s]) => s.elements.some((e) => e.kind === "chart") && s.elements.some((e) => e.kind === "table"));
    assert.ok(withBoth.length >= 4, `chart + table slides in our deck: ${withBoth.length}`);
    const ownDeck = applyImportChoices(ownImported, { month: "2026-12", updateReports: false });
    for (const [i, s] of withBoth) {
        const t = tableOf(ownDeck.slides[i]);
        assert.ok(t.linkedChartId && t.chartMap, `slide ${i + 1} (${s.title}) linked after import`);
        assert.equal(t.linkedChartId, chartOf(ownDeck.slides[i]).id);
        assert.deepEqual(t.rows, tableOf(ownImported.deck.slides[i]).rows, `slide ${i + 1}: table cells as imported`);
    }
    // the feed slide's Total column (tableTotal) is a sum formula per series
    const fi = own.slides.findIndex((s) => s.source === "feedByMonth");
    assert.equal(tableOf(ownDeck.slides[fi]).chartMap!.formulas?.[0]?.op, "sum", "feed Total column recomputed");
    console.log(`own deck re-imported: ${withBoth.length} chart + table slides linked (${withBoth.map(([i]) => i + 1).join(", ")})`);

    // ---- 4. layouts of its own, through a real .pptx round trip
    const kpi = slideWith({ chartType: "bar", categories: ["DOC Target", "DOC IN"], series: [{ name: "DOC", values: [40000, 49540] }] },
        [["", "DOC Target", "DOC IN", "Target Achieved"], ["", "40,000 Pcs", "49,540 Pcs", "124%"]]);
    const actual = [37300, 38000, 31720, 39000, 28520, 25680, 35840, 35000, 33200, 38400, 49540, null];
    const target = [40000, 40000, 40000, 40000, 35000, 30000, 35000, 35000, 40000, 40000, 40000, null];
    const bn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
    const sum = (v: (number | null)[]) => v.reduce<number>((a, b) => a + (b ?? 0), 0);
    // transposed, Bangla digits, blank December, a Total row
    const transposed = slideWith({ chartType: "barTarget", categories: MONTHS, series: [{ name: "Actual", values: actual }, { name: "Target", values: target }] },
        [["Month", "Actual", "Target"], ...MONTHS.map((m, i) => [m, actual[i] == null ? "" : bn(actual[i]!), target[i] == null ? "" : String(target[i])]), ["Total", bn(sum(actual)), String(sum(target))]],
        { merges: [] });
    const base = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "newhope", targets: {}, auto });
    const deck: Deck = { ...base, slides: [kpi, transposed] };
    const rt = await importPptx(await buildPptxBase64(deck, {}), { saveMedia: save });
    const linkedRt = applyImportChoices(rt, { month: "2026-12", updateReports: false });
    const [k, tr] = linkedRt.slides;

    // 4a. KPI table: values with units, the % cell a formula
    const kt = tableOf(k), kc = chartOf(k);
    assert.equal(kt.linkedChartId, kc.id, "KPI table linked");
    assert.equal(kt.chartMap!.orientation, "rows");
    assert.deepEqual(kt.chartMap!.values, [[[1, 1], [1, 2]]]);
    assert.deepEqual(kt.chartMap!.formulas?.map((f) => [f.cell, f.op, f.refs]), [[[1, 3], "pct", [[1, 2], [1, 1]]]], "Target Achieved = DOC IN / DOC Target");
    const k2 = applyTableEdit(k, kt.id, editCell(kt.rows, 1, 2, "50,000 Pcs"));
    assert.deepEqual(chartOf(k2).series[0].values, [40000, 50000], "table cell -> chart");
    assert.deepEqual(tableOf(k2).rows[1], ["", "40,000 Pcs", "50,000 Pcs", "125%"], "% recomputed");
    const k3 = applyChartData(k2, kc.id, { categories: ["DOC Target", "DOC IN"], series: [{ name: "DOC", values: [45000, 50000] }] });
    assert.deepEqual(tableOf(k3).rows, [["", "DOC Target", "DOC IN", "Target Achieved"], ["", "45,000 Pcs", "50,000 Pcs", "111%"]], "chart data -> mapped cells only, formatted like them");
    // the officer types their own % (that no longer fits): kept, and no longer recomputed
    const k4 = applyTableEdit(k3, kt.id, editCell(tableOf(k3).rows, 1, 3, "about 110"));
    assert.equal(tableOf(k4).chartMap!.formulas, undefined);
    const k5 = applyTableEdit(k4, kt.id, editCell(tableOf(k4).rows, 1, 1, "40,000 Pcs"));
    assert.equal(tableOf(k5).rows[1][3], "about 110", "typed % left as typed");
    assert.equal(chartOf(k5).series[0].values[0], 40000);

    // 4b. transposed table with Bangla digits, blank December and a Total row
    const tt = tableOf(tr), tc = chartOf(tr);
    assert.equal(tt.linkedChartId, tc.id, "transposed table linked");
    assert.equal(tt.chartMap!.orientation, "cols");
    assert.deepEqual(tt.chartMap!.categories[0], [1, 0]);
    assert.deepEqual(tt.chartMap!.series, [[0, 1], [0, 2]]);
    assert.deepEqual(tt.chartMap!.formulas?.map((f) => [f.cell, f.op]), [[[13, 1], "sum"], [[13, 2], "sum"]]);
    const tr2 = applyTableEdit(tr, tt.id, editCell(tt.rows, 12, 1, "৫০০০০"));
    assert.equal(chartOf(tr2).series[0].values[11], 50000, "December typed in Bangla -> chart");
    assert.equal(tableOf(tr2).rows[13][1], bn(sum(actual) + 50000), "Total recomputed in Bangla digits");
    assert.equal(tableOf(tr2).rows[13][2], String(sum(target)), "other Total unchanged");
    const tr3 = applyChartData(tr2, tc.id, { categories: MONTHS, series: [chartOf(tr2).series[0], { name: "Target", values: target.map((v, i) => (i === 11 ? 45000 : v)) }] });
    assert.equal(tableOf(tr3).rows[12][2], "45000", "December target written");
    assert.equal(tableOf(tr3).rows[13][2], String(sum(target) + 45000));
    assert.deepEqual(tableOf(tr3).rows.slice(0, 12), tableOf(tr2).rows.slice(0, 12), "other cells untouched");
    // renaming a month in the table renames the category; renaming a series in the chart renames its header cell
    const tr4 = applyTableEdit(tr3, tt.id, editCell(tableOf(tr3).rows, 1, 0, "January"));
    assert.equal(chartOf(tr4).categories[0], "January");
    const tr5 = applyChartData(tr4, tc.id, { categories: chartOf(tr4).categories, series: [{ ...chartOf(tr4).series[0], name: "DOC IN" }, chartOf(tr4).series[1]] });
    assert.equal(tableOf(tr5).rows[0][1], "DOC IN");
    // rows added / removed in the table editor: the map follows the labels
    const withNote = [...tableOf(tr5).rows.slice(0, 13), ["Note", "", ""], tableOf(tr5).rows[13]];
    const tr6 = applyTableEdit(tr5, tt.id, withNote);
    assert.deepEqual(tableOf(tr6).chartMap!.formulas?.map((f) => f.cell), [[14, 1], [14, 2]], "Total row moved down");
    const tr7 = applyTableEdit(tr6, tt.id, editCell(tableOf(tr6).rows, 2, 1, "40000"));
    assert.equal(chartOf(tr7).series[0].values[1], 40000);
    assert.equal(looseNumber(tableOf(tr7).rows[14][1]), sum(actual) + 50000 + 2000, "Total still recomputed after the row was added");
    const noFeb = tableOf(tr7).rows.filter((_, i) => i !== 2);
    const tr8 = applyTableEdit(tr7, tt.id, noFeb);
    assert.equal(chartOf(tr8).categories.length, 11, "deleted month row leaves the chart");
    assert.ok(!chartOf(tr8).categories.includes("Feb"));
    assert.equal(chartOf(tr8).series[0].values[1], 31720, "March is now second");
    // merges, header row and position kept through every edit
    for (const s of [k3, tr3, tr8]) {
        const before = s === k3 ? kt : tt;
        assert.equal(tableOf(s).headerRow, before.headerRow);
        assert.deepEqual(tableOf(s).merges, before.merges);
        assert.equal(tableOf(s).x, before.x);
    }

    // 4c. unlink: the chart stops writing to the table; the chart's own Unlink does the same
    const un = toggleTableLink(tr3, tc.id, theme);
    const ut = un.elements.find((e): e is TableElement => e.id === tt.id)!;
    assert.equal(ut.linkedChartId, undefined);
    assert.equal(ut.chartMap, undefined);
    const un2 = applyChartData(un, tc.id, { categories: ["A"], series: [{ name: "x", values: [1] }] });
    assert.deepEqual(tableOf(un2).rows, ut.rows, "unlinked table untouched");
    // relinking an imported table that still shows the chart: cell by cell again, not rewritten
    const re = toggleTableLink(un, tc.id, theme);
    assert.ok(tableOf(re).chartMap && tableOf(re).linkedChartId === tc.id);
    assert.deepEqual(tableOf(re).rows, ut.rows);

    // 4d. the .pptx of a linked slide is the same as of the unlinked one (the link is not exported)
    const slideXml = async (s: Slide) => {
        const zip = await JSZip.loadAsync(await buildPptxBase64({ ...base, slides: [s] }, {}), { base64: true });
        const strip = (x: string) => x.replace(/ (id|name)="[^"]*"/g, "");
        return strip(await zip.file("ppt/slides/slide1.xml")!.async("string"));
    };
    assert.equal(await slideXml(k), await slideXml(rt.deck.slides[0]), "linked imported slide exports the same");

    // ---- 5. no link when the numbers differ, or two tables match equally well
    const other = slideWith({ chartType: "bar", categories: ["Jan", "Feb", "Mar"], series: [{ name: "FCR", values: [1.56, 1.66, 1.53] }] }, [["", "Jan", "Feb", "Mar"], ["FCR", "1.56", "1.70", "1.53"]]);
    assert.equal(mappedLinkCount(linkImportedCharts(other)), 0, "a different number: not linked");
    assert.ok(matchChartTable(chartOf(other), { rows: [["", "Jan", "Feb", "Mar"], ["FCR", "1.56", "", ""]] }) === null, "one number is not enough");
    assert.ok(matchChartTable(chartOf(other), { rows: [["", "Jan", "Feb", "Mar"], ["FCR", "1.56", "1.66", ""]] }), "blank future month tolerated");
    assert.ok(matchChartTable(chartOf(other), { rows: [["", "Jan", "Feb", "Mar"], ["FCR", "1.561", "1.66", "1.53"]] }) === null, "more decimals that differ: not the same number");
    assert.ok(matchChartTable({ categories: ["Jan", "Feb"], series: [{ name: "FCR", values: [1.5612, 1.6649] }] }, { rows: [["", "Jan", "Feb"], ["FCR", "1.56", "1.66"]] }), "rounded in the table: same number");
    const twice = { ...other, elements: [...other.elements.map((e) => (e.kind === "table" ? { ...e, rows: [["", "Jan", "Feb", "Mar"], ["FCR", "1.56", "1.66", "1.53"]] } : e)), { ...tableOf(other), id: "t2", rows: [["", "Jan", "Feb", "Mar"], ["FCR", "1.56", "1.66", "1.53"]] }] };
    assert.equal(mappedLinkCount(linkImportedCharts(twice)), 0, "ambiguous: two equal tables");

    // ---- 6. app-made links behave as before
    const app = chartTableSlide({ title: "DOC", chartType: "barTarget", categories: ["Jan", "Feb"], series: [{ name: "Actual", values: [1, 2] }, { name: "Target", values: [3, null] }] }, theme);
    const appT = tableOf(app);
    assert.equal(appT.chartMap, undefined, "classic link has no map");
    assert.equal(linkImportedCharts(app), app, "already linked: untouched");
    const app2 = applyChartData(app, chartOf(app).id, { categories: ["Jan", "Feb", "Mar"], series: [{ name: "Actual", values: [5, 6, 7] }] });
    assert.deepEqual(tableOf(app2).rows, [["", "Jan", "Feb", "Mar"], ["Actual", "5", "6", "7"]], "classic linked table rewritten from the chart");
    const appEdit = applyTableEdit(app, appT.id, [["x"]]);
    assert.deepEqual(chartOf(appEdit), chartOf(app), "table editor on a classic table does not touch the chart");
    // relinking a table in the plain chart layout keeps the classic (rewriting) link
    const appRe = toggleTableLink(toggleTableLink(app, chartOf(app).id, theme), chartOf(app).id, theme);
    assert.equal(tableOf(appRe).chartMap, undefined);
    assert.deepEqual(tableOf(appRe).rows, chartTableRows(chartOf(app)));
    assert.equal(linkedTable(appRe, chartOf(app).id)?.id, appT.id);

    console.log("presentation import link checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
