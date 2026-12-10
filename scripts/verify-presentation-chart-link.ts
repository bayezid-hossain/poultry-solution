import assert from "node:assert/strict";
import { applyChartData, cellNumber, chartFromTable, chartTableRows, linkedTable, setSeriesColor, tableChartData, toggleTableLink } from "../lib/presentation/chart-link";
import { chartTableSlide } from "../lib/presentation/layouts";
import type { ChartElement, ShapeElement, Slide, SlideElement, TableElement, TextElement } from "../lib/presentation/model";
import { getTheme } from "../lib/presentation/themes";
import { duplicateSlide, newDeck } from "../lib/presentation/model";
import { carryOver, EMPTY_AUTO } from "../lib/presentation/templates";

const theme = getTheme("newhope");
const slide = chartTableSlide({ title: "DOC", chartType: "barTarget", categories: ["Jan", "Feb"], series: [{ name: "Actual", values: [1, 2] }, { name: "Target", values: [3, null] }] }, theme);
const chart = slide.elements.find((e) => e.kind === "chart") as ChartElement;
const table = slide.elements.find((e) => e.kind === "table") as TableElement;

// new chart+table slides come linked
assert.equal(table.linkedChartId, chart.id, "chartTableSlide links its table to its chart");
assert.equal(linkedTable(slide, chart.id)?.id, table.id);
assert.deepEqual(chartTableRows(chart), [["", "Jan", "Feb"], ["Actual", "1", "2"], ["Target", "3", ""]]);

// saving chart data rewrites the linked table
const data = { categories: ["Jan", "Feb", "Mar"], series: [{ name: "Actual", values: [5, 6, 7] }] };
const s2 = applyChartData(slide, chart.id, data);
const c2 = s2.elements.find((e) => e.id === chart.id) as ChartElement;
const t2 = s2.elements.find((e) => e.id === table.id) as TableElement;
assert.deepEqual(c2.categories, ["Jan", "Feb", "Mar"]);
assert.deepEqual(t2.rows, [["", "Jan", "Feb", "Mar"], ["Actual", "5", "6", "7"]], "linked table follows the chart");
assert.ok(t2.headerRow, "linked table keeps a header row");

// an unlinked table is left alone
const unlinked = toggleTableLink(slide, chart.id, theme);
assert.equal(linkedTable(unlinked, chart.id), undefined, "toggle unlinks");
const s3 = applyChartData(unlinked, chart.id, data);
const t3 = s3.elements.find((e) => e.id === table.id) as TableElement;
assert.deepEqual(t3.rows, table.rows, "unlinked table unchanged");

// toggling again links the existing table and syncs it
const relinked = toggleTableLink(unlinked, chart.id, theme);
assert.equal(linkedTable(relinked, chart.id)?.id, table.id, "re-links the existing table");
assert.deepEqual((relinked.elements.find((e) => e.id === table.id) as TableElement).rows, chartTableRows(chart));

// with no table on the slide, linking creates one below the chart
const chartOnly: Slide = { ...slide, elements: slide.elements.filter((e) => e.kind !== "table") };
const created = toggleTableLink(chartOnly, chart.id, theme);
const nt = linkedTable(created, chart.id)!;
assert.ok(nt, "a linked table is created");
assert.ok(nt.y >= chart.y + chart.h, "below the chart");
assert.ok(nt.y + nt.h <= 720, "inside the slide");
assert.deepEqual(nt.rows, chartTableRows(chart));

// series colours
const coloured = setSeriesColor(chart, 1, "#FF0000");
assert.deepEqual(coloured.seriesColors, [null, "#FF0000"]);
assert.equal(chart.seriesColors, undefined, "original untouched");

// ---- numbers in table cells
assert.equal(cellNumber("37,300"), 37300);
assert.equal(cellNumber(" 1.56 "), 1.56);
assert.equal(cellNumber("124%"), 124);
assert.equal(cellNumber("-3"), -3);
assert.equal(cellNumber(""), null);
assert.equal(cellNumber("yes"), null);
assert.equal(cellNumber("41.50 BDT"), null);
assert.deepEqual(tableChartData({ rows: [["", "Jan", "Feb", "Mar"], ["Actual", "37,300", "", "x"], ["Note", "a", "b", "c"], ["Target", "40000", "40,000", "1.5"]] }), {
    categories: ["Jan", "Feb", "Mar"],
    series: [{ name: "Actual", values: [37300, null, null] }, { name: "Target", values: [40000, 40000, 1.5] }],
}, "rows without numbers are left out, gaps are null");
assert.equal(tableChartData({ rows: [["Problems", "Solution"], ["Late bills", "Pay on time"]] }), null, "no numbers, no chart");

// ---- an imported slide: title, a chart drawn with shapes above an unlinked table
const tableOnly = (rows: string[][], extra: SlideElement[] = [], box = { x: 53, y: 574, w: 1174, h: 109 }): { slide: Slide; table: TableElement } => {
    const t: TableElement = { id: "t1", kind: "table", rows, headerRow: true, ...box, rotation: 0, z: 3, style: { fontSize: 12 } };
    const title: TextElement = { id: "title", kind: "text", text: "This Year Month Wise Doc Placement", x: 47, y: 44, w: 1058, h: 62, rotation: 0, z: 1, style: {} };
    const bg = { id: "bg", kind: "image", uri: "file:///bg.png", naturalW: 1280, naturalH: 720, crop: { l: 0, t: 0, r: 0, b: 0 }, x: 0, y: 0, w: 1280, h: 720, rotation: 0, z: 0, style: {}, locked: true } as SlideElement;
    return { slide: { ...slide, elements: [bg, title, ...extra, t] }, table: t };
};
const bar = (id: string, x: number, h: number): ShapeElement => ({ id, kind: "shape", shape: "rect", x, y: 523 - h, w: 56, h, rotation: 0, z: 2, style: { fill: "#7AC143" } });
const label = (id: string, text: string, x: number, y: number): TextElement => ({ id, kind: "text", text, x, y, w: 103, h: 34, rotation: 0, z: 2, style: {} });
const photo: ShapeElement = { id: "card", kind: "shape", shape: "roundRect", x: 600, y: 200, w: 300, h: 200, rotation: 0, z: 2, style: {} };
const note = label("note", "Good month for placements", 400, 150);
const drawn = [bar("b1", 142, 261), bar("b2", 233, 266), label("v1", "37300", 136, 487), label("c1", "Jan", 119, 529), label("c2", "Feb", 210, 529), label("y1", "40,000", 47, 228), label("lg", "Actual", 1028, 132)];
const imp = tableOnly([["", "Jan", "Feb"], ["Actual", "37,300", "38,000"], ["Target", "40000", "40000"]], [...drawn, photo, note]);
const made = chartFromTable(imp.slide, imp.table.id)!;
assert.ok(made, "a chart is made");
const mc = made.slide.elements.find((e) => e.id === made.chartId) as ChartElement;
const mt = made.slide.elements.find((e) => e.id === imp.table.id) as TableElement;
assert.equal(mc.kind, "chart");
assert.deepEqual(mc.categories, ["Jan", "Feb"]);
assert.deepEqual(mc.series, [{ name: "Actual", values: [37300, 38000] }, { name: "Target", values: [40000, 40000] }]);
assert.equal(mc.chartType, "barTarget", "Actual + Target reads as bars with a target line");
assert.equal(mt.linkedChartId, mc.id, "the table is linked to the new chart");
assert.equal(linkedTable(made.slide, mc.id)?.id, imp.table.id);
assert.deepEqual(mt.rows, imp.table.rows, "the table keeps its own cells until the chart data is edited");
assert.ok(mc.y >= 106 && mc.y + mc.h <= mt.y, "above the table, below the title");
assert.ok(mc.x >= 0 && mc.x + mc.w <= 1280 && mc.y + mc.h <= 720, "inside the slide");
assert.equal(made.replaced, drawn.length, "the drawn chart's bars and labels are replaced");
for (const id of ["bg", "title", "card", "note"]) assert.ok(made.slide.elements.some((e) => e.id === id), `${id} is kept`);
assert.ok(mc.z > Math.max(...made.slide.elements.filter((e) => e.id !== mc.id).map((e) => e.z)), "chart on top");
// editing the chart data afterwards rewrites the table
const edited = applyChartData(made.slide, mc.id, { categories: ["Jan", "Feb"], series: [{ name: "Actual", values: [1, 2] }] });
assert.deepEqual((edited.elements.find((e) => e.id === imp.table.id) as TableElement).rows, [["", "Jan", "Feb"], ["Actual", "1", "2"]]);

// no numbers: nothing to chart
assert.equal(chartFromTable(tableOnly([["Problems", "Solution"], ["Late bills", "Pay on time"]]).slide, "t1"), null);
// a tall table with no room above or below: the table narrows to the left half, the chart takes the right
const tall = tableOnly([["Farm", "Fan", "Shower"], ["Salim", "14", "yes"], ["Jasim", "10", "no"]], [], { x: 80, y: 130, w: 1120, h: 560 });
const side = chartFromTable(tall.slide, "t1")!;
const sc = side.slide.elements.find((e) => e.id === side.chartId)!;
const st = side.slide.elements.find((e) => e.id === "t1")!;
assert.ok(st.w < 1120 && st.x + st.w <= sc.x, "table narrowed, chart beside it");
assert.ok(sc.x + sc.w <= 1280 && sc.y >= 0 && sc.y + sc.h <= 720, "beside chart inside the slide");
assert.deepEqual((sc as ChartElement).series.map((s) => s.name), ["Salim", "Jasim"]);
// a narrow table with no room: the chart goes on top, the table moves down
const narrow = tableOnly([["", "A"], ["x", "1"]], [], { x: 100, y: 130, w: 400, h: 560 });
const stacked = chartFromTable(narrow.slide, "t1")!;
const kc = stacked.slide.elements.find((e) => e.id === stacked.chartId)!;
const kt = stacked.slide.elements.find((e) => e.id === "t1")!;
assert.ok(kc.y + kc.h <= kt.y && kt.y + kt.h <= 720 && kc.x + kc.w <= 1280, "chart above, table moved down, inside the slide");

// ---- linking an empty chart to a table fills the chart from the table
const emptyChart: ChartElement = { ...chart, id: "c0", categories: [], series: [] };
const pair: Slide = { ...slide, elements: [emptyChart, { ...table, id: "t0", linkedChartId: undefined, rows: [["", "Jan", "Feb"], ["Actual", "37,300", "38000"]] }] };
const filled = toggleTableLink(pair, "c0", theme);
const fc = filled.elements.find((e) => e.id === "c0") as ChartElement;
assert.equal(linkedTable(filled, "c0")?.id, "t0", "linked");
assert.deepEqual(fc.categories, ["Jan", "Feb"], "empty chart takes the table's categories");
assert.deepEqual(fc.series, [{ name: "Actual", values: [37300, 38000] }]);
assert.deepEqual((filled.elements.find((e) => e.id === "t0") as TableElement).rows, [["", "Jan", "Feb"], ["Actual", "37,300", "38000"]], "table kept as typed");
// a chart whose values are all empty counts as empty too
const blank = { ...emptyChart, categories: ["Jan"], series: [{ name: "A", values: [null] }] };
const filled2 = toggleTableLink({ ...pair, elements: [blank, pair.elements[1]] }, "c0", theme);
assert.deepEqual((filled2.elements.find((e) => e.id === "c0") as ChartElement).series[0].values, [37300, 38000]);
// a chart with data still wins (chart -> table), and an empty chart + table without numbers fills the table from the chart
const wordy = { ...pair, elements: [emptyChart, { ...(pair.elements[1] as TableElement), rows: [["a", "b"], ["c", "d"]] }] };
const linkedWordy = toggleTableLink(wordy, "c0", theme);
assert.equal(linkedTable(linkedWordy, "c0")?.id, "t0");
assert.deepEqual((linkedWordy.elements.find((e) => e.id === "c0") as ChartElement).series, [], "nothing to take from a table without numbers");

// ---- copies keep the link: duplicateSlide and carryOver (next month, Refresh, import) give new ids
const pairOk = (sl: Slide) => {
    const t = sl.elements.find((e): e is TableElement => e.kind === "table" && !!e.linkedChartId);
    return !!t && sl.elements.some((e) => e.kind === "chart" && e.id === t.linkedChartId);
};
const linkDeck = { ...newDeck({ month: "2026-11", officerName: "x", themeId: "newhope" }), slides: [slide] };
const dup = duplicateSlide(linkDeck, slide.id);
assert.notEqual(dup.slides[1].elements[0].id, slide.elements[0].id, "copy has new ids");
assert.ok(pairOk(dup.slides[1]), "duplicated slide: table linked to the copied chart");
assert.ok(pairOk(dup.slides[0]), "original still linked");
const carried = carryOver({ ...linkDeck, slides: [{ ...slide, source: undefined }] }, { month: "2026-12", auto: EMPTY_AUTO, targets: {} });
const manualCopy = carried.slides.find((x) => x.elements.some((e) => e.kind === "chart"))!;
assert.ok(pairOk(manualCopy), "carried-over manual slide: table linked to the copied chart");

console.log("presentation chart link: all assertions passed");
