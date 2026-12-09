// Charts and the tables that mirror their data. A table with `linkedChartId` is rewritten from that
// chart every time the chart's data is saved, so the two never disagree. Pure functions on a slide.
import { newId, SLIDE_H, type ChartElement, type ChartSeries, type Slide, type TableElement } from "./model";
import { themed, type Theme } from "./themes";

const ROW_H = 38;
const GAP = 20;

export function chartTableRows(chart: Pick<ChartElement, "categories" | "series">): string[][] {
    return [["", ...chart.categories], ...chart.series.map((s) => [s.name, ...chart.categories.map((_, i) => (s.values[i] == null ? "" : String(s.values[i])))])];
}

export function linkedTable(slide: Slide, chartId: string): TableElement | undefined {
    return slide.elements.find((e): e is TableElement => e.kind === "table" && e.linkedChartId === chartId);
}

const fitHeight = (t: TableElement, rows: number) => Math.max(t.h, Math.min(SLIDE_H - t.y - 10, ROW_H * rows));

// Saves new chart data and rewrites every table linked to that chart.
export function applyChartData(slide: Slide, chartId: string, data: { categories: string[]; series: ChartSeries[] }): Slide {
    const rows = chartTableRows(data);
    return {
        ...slide,
        elements: slide.elements.map((e) => {
            if (e.id === chartId && e.kind === "chart") return { ...e, categories: data.categories, series: data.series };
            if (e.kind === "table" && e.linkedChartId === chartId) return { ...e, rows, headerRow: true, h: fitHeight(e, rows.length) };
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
        return { ...slide, elements: slide.elements.map((e) => (e.id === linked.id ? { ...e, linkedChartId: undefined } : e)) };
    }
    const free = slide.elements.find((e): e is TableElement => e.kind === "table" && !e.linkedChartId);
    if (free) {
        return { ...slide, elements: slide.elements.map((e) => (e.id === free.id ? { ...free, linkedChartId: chartId, rows, headerRow: true, h: fitHeight(free, rows.length) } : e)) };
    }
    const y = Math.min(chart.y + chart.h + GAP, SLIDE_H - ROW_H * 2 - 10);
    const table: TableElement = {
        id: newId(), kind: "table", rows, headerRow: true, linkedChartId: chartId,
        x: chart.x, y, w: chart.w, h: Math.max(ROW_H, Math.min(SLIDE_H - y - 10, ROW_H * rows.length)),
        rotation: 0, z: Math.max(0, ...slide.elements.map((e) => e.z)) + 1, style: { fontSize: 10, ...themed(theme, { color: "bodyColor" }) }, slot: "table",
    };
    return { ...slide, elements: [...slide.elements, table] };
}

export function setSeriesColor(chart: ChartElement, index: number, color: string | null): ChartElement {
    const colors = Array.from({ length: Math.max(chart.series.length, index + 1) }, (_, i) => chart.seriesColors?.[i] ?? null);
    colors[index] = color;
    return { ...chart, seriesColors: colors };
}

export const seriesColor = (chart: ChartElement, i: number, palette: string[]) => chart.seriesColors?.[i] ?? palette[i % palette.length];
