// Beautify for charts: the chart's own data, shown better. Options turn on the clean look (fainter grid, one number
// format, value labels that never overlap, a legend only with several series), mark the best month of the first
// series with a highlight colour and a "Best: Nov" callout (lower is better for FCR, mortality, deaths, loss, cost),
// and draw a barTarget chart's target as one dashed line labelled "Target". Only display flags change (model.ts
// ChartElement clean / highlightBest / targetLine): categories, values and linked tables are never touched, and the
// colours come from the theme when drawn (chart-style.ts), so a theme switch restyles them. Pure.
import { bestPoint, lowerIsBetter } from "./chart-style";
import type { ChartElement, ChartHighlight, Slide } from "./model";
import type { Theme } from "./themes";

export type ChartBeautifyOption = { name: string; slide: Slide };

const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(\s*[-'’]?\s*\d{2,4})?$/i;
const looksMonthly = (c: ChartElement) => c.categories.length >= 3 && c.categories.filter((x) => MONTH.test(x.trim())).length >= c.categories.length * 0.6;

// Which way is best for the chart's first series: its name, then the slide title.
// The title counts only when it is about that series (a one-series chart, or a series without a name).
export function betterOf(chart: ChartElement, slide: Pick<Slide, "title">): ChartHighlight["better"] {
    const name = chart.series[0]?.name ?? "";
    const titleCounts = chart.series.length === 1 || !name.trim();
    return lowerIsBetter(name) || (titleCounts && lowerIsBetter(slide.title)) ? "lower" : "higher";
}

const chartsOf = (slide: Slide) => slide.elements.filter((e): e is ChartElement => e.kind === "chart" && !e.locked && e.series.length > 0 && e.categories.length > 0);

// The slide with every chart patched; null when no chart changes.
function withCharts(slide: Slide, patch: (c: ChartElement) => Partial<ChartElement> | null): Slide | null {
    let changed = false;
    const elements = slide.elements.map((e) => {
        if (e.kind !== "chart" || !chartsOf(slide).includes(e)) return e;
        const p = patch(e);
        if (!p) return e;
        const next: ChartElement = { ...e, ...p };
        for (const k of Object.keys(p) as (keyof ChartElement)[]) if (p[k] === undefined) delete next[k];
        if (JSON.stringify(next) === JSON.stringify(e)) return e;
        changed = true;
        return next;
    });
    return changed ? { ...slide, elements } : null;
}

// Beautify options for a slide's charts: only those that apply and change something; empty without a chart.
export function chartBeautifyOptions(slide: Slide, theme: Theme): ChartBeautifyOption[] {
    void theme;   // colours are resolved from the deck's theme when drawn; nothing theme-specific is stored
    const charts = chartsOf(slide);
    if (!charts.length) return [];
    const out: ChartBeautifyOption[] = [];
    const add = (name: string, s: Slide | null) => {
        if (s && !out.some((o) => JSON.stringify(o.slide) === JSON.stringify(s))) out.push({ name, slide: s });
    };
    const hasTarget = (c: ChartElement) => c.chartType === "barTarget" && c.series.length >= 2;
    // 1. best month (or best point) highlighted, values shown, clean look; target line on barTarget charts
    const highlighted = withCharts(slide, (c) => {
        const highlightBest: ChartHighlight = { better: betterOf(c, slide) };
        if (!bestPoint({ ...c, highlightBest })) return null;
        return { clean: true, showValues: true, highlightBest, targetLine: hasTarget(c) ? true : undefined };
    });
    const monthly = charts.some(looksMonthly);
    add(monthly ? "Highlight best month" : "Highlight best", highlighted);
    // 2. values + target line (barTarget) / clean values (other charts), no highlight
    if (charts.some(hasTarget)) add("Values + target", withCharts(slide, (c) => ({ clean: true, showValues: true, highlightBest: undefined, targetLine: hasTarget(c) ? true : undefined })));
    else add("Clean values", withCharts(slide, () => ({ clean: true, showValues: true, highlightBest: undefined })));
    return out;
}
