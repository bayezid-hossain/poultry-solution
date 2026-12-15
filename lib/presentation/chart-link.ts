// Charts and the tables that mirror their data. A table with `linkedChartId` is rewritten from that
// chart every time the chart's data is saved, so the two never disagree. A table that also has a `chartMap`
// (import-link.ts: an imported table in its own layout) is never rewritten: only its mapped cells follow the chart,
// and editing those cells updates the chart (applyTableEdit). Pure functions on a slide.
import { chartDataToTable, keepColours, matchChartTable, tableEditToChart } from "./import-link";
import { newId, SLIDE_H, SLIDE_W, type ChartElement, type ChartMap, type ChartSeries, type Slide, type SlideElement, type TableElement, type TableMerge } from "./model";
import { themed, type Theme } from "./themes";

const ROW_H = 38;
const GAP = 20;

export const TOTAL_HEADER = "Total";
// A series' total for the table: the sum of its values, to 2 decimals; "" when it has none.
const seriesTotal = (values: (number | null)[], n: number) => {
    const v = values.slice(0, n).filter((x): x is number => x != null && Number.isFinite(x));
    return v.length ? String(Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100) : "";
};

// The table rows of a chart; with `tableTotal`, a last "Total" column.
export function chartTableRows(chart: Pick<ChartElement, "categories" | "series" | "tableTotal">): string[][] {
    const total = !!chart.tableTotal;
    return [
        ["", ...chart.categories, ...(total ? [TOTAL_HEADER] : [])],
        ...chart.series.map((s) => [s.name, ...chart.categories.map((_, i) => (s.values[i] == null ? "" : String(s.values[i]))), ...(total ? [seriesTotal(s.values, chart.categories.length)] : [])]),
    ];
}

export function linkedTable(slide: Slide, chartId: string): TableElement | undefined {
    return slide.elements.find((e): e is TableElement => e.kind === "table" && e.linkedChartId === chartId);
}

const fitHeight = (t: TableElement, rows: number) => Math.max(t.h, Math.min(SLIDE_H - t.y - 10, ROW_H * rows));

// Saves new chart data and rewrites every table linked to that chart (a cell-mapped table: only its mapped cells).
export function applyChartData(slide: Slide, chartId: string, data: { categories: string[]; series: ChartSeries[] }): Slide {
    const chart = slide.elements.find((e): e is ChartElement => e.id === chartId && e.kind === "chart");
    const rows = chartTableRows({ ...data, tableTotal: chart?.tableTotal });
    return {
        ...slide,
        elements: slide.elements.map((e) => {
            if (e.id === chartId && e.kind === "chart") return { ...e, categories: data.categories, series: data.series };
            if (e.kind === "table" && e.linkedChartId === chartId && e.chartMap && chart) {
                const t = chartDataToTable(e.rows, e.chartMap, chart, data);
                return { ...e, rows: t.rows, chartMap: t.map };
            }
            if (e.kind === "table" && e.linkedChartId === chartId) return { ...e, rows, headerRow: true, merges: undefined, h: fitHeight(e, rows.length) };
            return e;
        }),
    };
}

// Link button: unlinks a linked table; otherwise links the first unlinked table on the slide
// (and fills it from the chart), or creates a linked table below the chart when there is none.
export function toggleTableLink(slide: Slide, chartId: string, theme: Theme): Slide {
    const chart = slide.elements.find((e): e is ChartElement => e.id === chartId && e.kind === "chart");
    if (!chart) return slide;
    const rows = chartTableRows(chart);
    const linked = linkedTable(slide, chartId);
    if (linked) {
        return { ...slide, elements: slide.elements.map((e) => (e.id === linked.id ? unlinkTable(linked) : e)) };
    }
    const free = slide.elements.find((e): e is TableElement => e.kind === "table" && !e.linkedChartId);
    if (free) {
        // An empty chart takes the table's numbers (the officer typed the table first); otherwise the
        // chart's data wins and the table is rewritten from it.
        const fromTable = chartIsEmpty(chart) ? tableChartData(free) : null;
        if (fromTable) {
            return {
                ...slide,
                elements: slide.elements.map((e) => (e.id === chart.id ? { ...chart, ...fromTable } : e.id === free.id ? { ...free, linkedChartId: chartId } : e)),
            };
        }
        // A table that already shows the chart's numbers in its own layout is linked cell by cell, not rewritten.
        const map = nonDestructiveMap(chart, free);
        if (map) return { ...slide, elements: slide.elements.map((e) => (e.id === free.id ? { ...free, linkedChartId: chartId, chartMap: map } : e)) };
        return { ...slide, elements: slide.elements.map((e) => (e.id === free.id ? { ...free, linkedChartId: chartId, rows, headerRow: true, merges: undefined, h: fitHeight(free, rows.length) } : e)) };
    }
    const y = Math.min(chart.y + chart.h + GAP, SLIDE_H - ROW_H * 2 - 10);
    const table: TableElement = {
        id: newId(), kind: "table", rows, headerRow: true, linkedChartId: chartId,
        x: chart.x, y, w: chart.w, h: Math.max(ROW_H, Math.min(SLIDE_H - y - 10, ROW_H * rows.length)),
        rotation: 0, z: Math.max(0, ...slide.elements.map((e) => e.z)) + 1, style: { fontSize: 10, ...themed(theme, { color: "bodyColor" }) }, slot: "table",
    };
    return { ...slide, elements: [...slide.elements, table] };
}

// The cell map for linking `table` to `chart` without rewriting it, when rewriting it (the classic link) would lose
// something: merged cells, or cells the chart does not hold (a Total column, a % achieved, a note row).
function nonDestructiveMap(chart: Pick<ChartElement, "categories" | "series">, table: TableElement): ChartMap | null {
    const map = matchChartTable(chart, table)?.map;
    if (!map) return null;
    const held = new Set([...map.categories, ...map.series, ...map.values.flat()].filter((c) => !!c).map((c) => `${c![0]},${c![1]}`));
    const extra = table.rows.some((r, i) => r.some((cell, j) => cell.trim() !== "" && !held.has(`${i},${j}`)));
    return extra || !!table.merges?.length ? map : null;
}

// A table no longer linked to its chart (keeps its cells).
export function unlinkTable(t: TableElement): TableElement {
    const { linkedChartId: _l, chartMap: _m, ...rest } = t;
    return rest;
}

/**
 * The officer saved a table (the table editor). A table linked cell by cell (chartMap) updates its chart from the
 * mapped cells that changed and recomputes its Total / % cells; it is unlinked when none of its mapped cells is left.
 * Any other table just takes the new cells.
 */
export function applyTableEdit(slide: Slide, tableId: string, rows: string[][], merges?: TableMerge[]): Slide {
    const table = slide.elements.find((e): e is TableElement => e.id === tableId && e.kind === "table");
    if (!table) return slide;
    const cells = { rows, merges: merges?.length ? merges : undefined };
    const chart = table.linkedChartId && table.chartMap ? slide.elements.find((e): e is ChartElement => e.id === table.linkedChartId && e.kind === "chart") : undefined;
    if (!chart || !table.chartMap) return { ...slide, elements: slide.elements.map((e) => (e.id === tableId ? { ...table, ...cells } : e)) };
    const r = tableEditToChart(chart, table.rows, rows, table.chartMap);
    if (!r) return { ...slide, elements: slide.elements.map((e) => (e.id === tableId ? { ...unlinkTable(table), ...cells } : e)) };
    const colours = keepColours(chart, r.keptSeries);
    return {
        ...slide,
        elements: slide.elements.map((e) => (e.id === tableId ? { ...table, ...cells, rows: r.rows, chartMap: r.map }
            : e.id === chart.id ? { ...chart, ...r.data, ...(colours ? { seriesColors: colours } : {}) } : e)),
    };
}

export const chartIsEmpty = (c: Pick<ChartElement, "series">) => c.series.every((s) => s.values.every((v) => v == null));

// A table cell as a chart value: "37,300", "1.56", "124%", " 21500 " are numbers; anything else is a gap.
export function cellNumber(cell: string): number | null {
    const t = cell.replace(/[,\s]/g, "").replace(/%$/, "");
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
}

// Chart data read from a table: the first row holds the categories (after its first cell), each
// following row is a series named by its first cell. Rows without a single number are left out.
// Null when the table has no numbers at all.
export function tableChartData(t: Pick<TableElement, "rows">): { categories: string[]; series: ChartSeries[] } | null {
    if (t.rows.length < 2) return null;
    let width = Math.max(...t.rows.map((r) => r.length));
    // a "Total" column (chartTableRows with tableTotal) is not a category
    if (width > 2 && (t.rows[0][width - 1] ?? "").trim().toLowerCase() === TOTAL_HEADER.toLowerCase()) width--;
    const categories = Array.from({ length: width - 1 }, (_, i) => (t.rows[0][i + 1] ?? "").trim());
    const series = t.rows.slice(1)
        .map((r, i) => ({ name: (r[0] ?? "").trim() || `Series ${i + 1}`, values: categories.map((_, j) => cellNumber(r[j + 1] ?? "")) }))
        .filter((s) => s.values.some((v) => v != null));
    if (!categories.length || !series.length) return null;
    return { categories, series };
}

const MIN_CHART_H = 180;

// "Make chart" on a table: adds a chart of the table's numbers, linked to the table, in the free space
// above the table (or below it, or beside it, or by moving the table down), all inside the slide.
// A chart drawn with shapes in that space (bars, axis lines, number and category labels; common in
// decks made by hand and then imported) is replaced by the real chart. Null when there are no numbers.
export function chartFromTable(slide: Slide, tableId: string): { slide: Slide; chartId: string; replaced: number } | null {
    const table = slide.elements.find((e): e is TableElement => e.id === tableId && e.kind === "table");
    if (!table) return null;
    const data = tableChartData(table);
    if (!data) return null;
    // Top of the free space: below the slide title (a text that ends above the table near the top).
    const titleBottom = Math.max(0, ...slide.elements.filter((e) => e.kind === "text" && e.y < 120 && e.y + e.h <= table.y).map((e) => e.y + e.h));
    const top = titleBottom + 10;
    const bottom = SLIDE_H - 10;
    let rect: { x: number; y: number; w: number; h: number };
    let tablePatch: Partial<TableElement> = {};
    let clearArea = true;
    if (table.y - GAP - top >= MIN_CHART_H) {
        rect = { x: table.x, y: top, w: table.w, h: table.y - GAP - top };
    } else if (bottom - (table.y + table.h + GAP) >= MIN_CHART_H) {
        const y = table.y + table.h + GAP;
        rect = { x: table.x, y, w: table.w, h: bottom - y };
    } else if (table.w >= 600) {
        // Side by side: the table takes the left half of its box, the chart the right half.
        const half = (table.w - GAP) / 2;
        const h = Math.max(MIN_CHART_H, Math.min(table.h, bottom - top));
        rect = { x: table.x + half + GAP, y: Math.max(top, Math.min(table.y, bottom - h)), w: half, h };
        tablePatch = { w: half };
        clearArea = false;
    } else {
        // Chart on top, table moved down below it.
        const h = Math.max(MIN_CHART_H, (bottom - top - GAP) / 2);
        rect = { x: table.x, y: top, w: Math.max(table.w, 400), h };
        rect.x = Math.min(rect.x, SLIDE_W - rect.w);
        const ty = top + h + GAP;
        tablePatch = { y: ty, h: Math.max(ROW_H, bottom - ty) };
        clearArea = false;
    }
    const labels = new Set([...data.categories, ...data.series.map((s) => s.name)].map((x) => x.toLowerCase()).filter(Boolean));
    // Centre within the chart's box (axis and category labels poke out a little), and not bigger than it.
    const inside = (e: SlideElement) => {
        const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
        return cx >= rect.x - 24 && cx <= rect.x + rect.w + 24 && cy >= rect.y - 24 && cy <= rect.y + rect.h + 24 && e.w <= rect.w + 8 && e.h <= rect.h + 8;
    };
    const small = (e: SlideElement) => e.w <= 80 && e.h <= 40;   // markers and value-label boxes
    const drawnChartPart = (e: SlideElement) => clearArea && !e.locked && inside(e) && (
        (e.kind === "shape" && (e.shape === "rect" || e.shape === "line" || ((e.shape === "ellipse" || e.shape === "roundRect") && small(e))))
        || (e.kind === "text" && (!e.text.trim() || cellNumber(e.text) != null || labels.has(e.text.trim().toLowerCase()))));
    const kept = slide.elements.filter((e) => e.id === table.id || !drawnChartPart(e));
    // The drawn chart's look decides the type: dots and no bars was a line chart.
    const drawn = slide.elements.filter((e) => e.id !== table.id && drawnChartPart(e));
    const drawnLine = drawn.some((e) => e.kind === "shape" && e.shape === "ellipse") && !drawn.some((e) => e.kind === "shape" && e.shape === "rect" && e.h > 20 && e.w > 10);
    const twoSeriesTarget = data.series.length === 2 && /target/i.test(data.series[1].name);
    const chart: ChartElement = {
        id: newId(), kind: "chart", chartType: drawnLine ? "line" : twoSeriesTarget ? "barTarget" : "bar", categories: data.categories, series: data.series, showValues: true,
        ...rect, rotation: 0, z: Math.max(0, ...kept.map((e) => e.z)) + 1, style: { fontSize: 10 }, slot: "chart",
    };
    return {
        // A table with its own layout (a Total column, units...) is linked cell by cell, so chart edits never rewrite it.
        slide: { ...slide, elements: [...kept.map((e) => (e.id === table.id ? { ...table, ...tablePatch, linkedChartId: chart.id, ...withMap(nonDestructiveMap(chart, table)) } : e)), chart] },
        chartId: chart.id,
        replaced: slide.elements.length - kept.length,
    };
}

const withMap = (m: ChartMap | null) => (m ? { chartMap: m } : {});

export function setSeriesColor(chart: ChartElement, index: number, color: string | null): ChartElement {
    const colors = Array.from({ length: Math.max(chart.series.length, index + 1) }, (_, i) => chart.seriesColors?.[i] ?? null);
    colors[index] = color;
    return { ...chart, seriesColors: colors };
}

// A series' own colour: a hex, or a palette slot "chart1".."chart9" (follows the theme), else the palette in order.
export const seriesColor = (chart: ChartElement, i: number, palette: string[]) => {
    const c = chart.seriesColors?.[i];
    const slot = c ? /^chart([1-9])$/.exec(c) : null;
    return slot ? palette[(Number(slot[1]) - 1) % palette.length] : c ?? palette[i % palette.length];
};
