// How a beautified chart is drawn (model.ts ChartElement clean / highlightBest / targetLine). Shared by the app
// (ChartView) and the PowerPoint export (pptx-chart.ts) so both show the same thing: the best point, its callout,
// which value labels are shown and at what size, the number format and the colours. Pure: no React, no pptxgenjs.
// Colours are not stored on the chart: they come from the theme on every draw, so a theme switch restyles them.
import { seriesColor } from "./chart-link";
import type { ChartElement, ChartHighlight } from "./model";
import { valueSense } from "./table-look";
import { blend, contrastRatio, type Theme } from "./themes";

export const isBeautified = (el: Pick<ChartElement, "clean" | "highlightBest" | "targetLine">) => !!(el.clean || el.highlightBest || el.targetLine);

// Names that mean a lower number is better (FCR, mortality, deaths, loss, cost): the table look's rule (valueSense).
export const lowerIsBetter = (...names: (string | undefined)[]) => names.some((n) => valueSense(n) === "lower");

const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

// Series drawn as bars and as lines (barTarget: the first series is the bars, the rest the target line).
export const barSeries = (el: Pick<ChartElement, "chartType" | "series">) =>
    el.chartType === "line" ? [] : el.chartType === "barTarget" ? [0] : el.series.map((_, i) => i);
export const lineSeries = (el: Pick<ChartElement, "chartType" | "series">) =>
    el.chartType === "line" ? el.series.map((_, i) => i) : el.chartType === "barTarget" ? el.series.map((_, i) => i).slice(1) : [];

// index: the point that carries the callout (the most recent of the tied points); points: every highlighted point
// (all points tied for best); label: "Best: Sep", "Best: Sep–Dec", "Best: Sep, Nov", "Best ×4", or "Highest: ..." when
// the series has no known good direction (better "neutral": price, chicks in...).
export type BestPoint = { series: number; index: number; points: number[]; value: number; label: string };

// The words of a callout: "Best" only when the direction is known.
export const bestWord = (better: ChartHighlight["better"] | undefined) => (better === "neutral" ? "Highest" : "Best");

// "Sep" / "Sep–Dec" (a run of neighbours) / "Sep, Nov" (up to 3) / "" (more, or a category without a name).
// Also the KPI cards' words for tied months (beautify-table.ts).
export function tiedNames(categories: string[], idx: number[]): string {
    const names = idx.map((i) => (categories[i] ?? "").trim());
    if (names.some((n) => !n)) return "";
    if (names.length === 1) return names[0];
    if (idx.every((v, k) => k === 0 || v === idx[k - 1] + 1)) return `${names[0]}–${names[names.length - 1]}`;
    return names.length <= 3 ? names.join(", ") : "";
}

// The best point(s) of the first series (highest, or lowest when `better` is "lower"; "neutral": the highest). Every
// point tied for best is highlighted; the callout goes on the last of them. None without highlightBest, with fewer
// than 3 values, when they are all the same or when more than half of them tie (nothing stands out).
export function bestPoint(el: Pick<ChartElement, "categories" | "series" | "highlightBest">): BestPoint | null {
    if (!el.highlightBest || !el.series.length) return null;
    const n = el.categories.length;
    const vals = el.series[0].values.slice(0, n);
    const pts = vals.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => valid(p.v));
    if (pts.length < 3 || pts.every((p) => p.v === pts[0].v)) return null;
    const low = el.highlightBest.better === "lower";
    const target = low ? Math.min(...pts.map((p) => p.v)) : Math.max(...pts.map((p) => p.v));
    const tied = pts.filter((p) => Math.abs(p.v - target) < 1e-9).map((p) => p.i);
    if (tied.length > pts.length / 2) return null;
    const word = bestWord(el.highlightBest.better);
    const names = tiedNames(el.categories, tied);
    const label = names ? `${word}: ${names}` : tied.length > 1 ? `${word} ×${tied.length}` : word;
    return { series: 0, index: tied[tied.length - 1], points: tied, value: target, label };
}
export const isBestPoint = (best: BestPoint | null | undefined, series: number, index: number) => !!best && best.series === series && best.points.includes(index);

// ---------------------------------------------------------------- numbers

// One format for every value of the chart: as many decimals as the most precise value (at most 2), thousands grouped.
export type ValueFormat = { decimals: number };
export function valueFormat(el: Pick<ChartElement, "series">): ValueFormat {
    let decimals = 0;
    for (const s of el.series) for (const v of s.values) {
        if (!valid(v) || Number.isInteger(v)) continue;
        const d = String(Number(v.toFixed(2))).split(".")[1]?.length ?? 0;
        decimals = Math.max(decimals, d);
    }
    return { decimals: Math.min(2, decimals) };
}
export function formatValue(v: number, f: ValueFormat): string {
    const neg = v < 0;
    const [int, dec] = Math.abs(v).toFixed(f.decimals).split(".");
    return `${neg ? "-" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${dec ? `.${dec}` : ""}`;
}
// The same format as an Office number format code.
export const formatCode = (f: ValueFormat) => (f.decimals ? `#,##0.${"0".repeat(f.decimals)}` : "#,##0");

// ---------------------------------------------------------------- colours

const rgb = (c: string) => [0, 2, 4].map((i) => parseInt(c.replace("#", "").slice(i, i + 2), 16));
const distance = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
function saturation(c: string): number {
    const [r, g, b] = rgb(c).map((v) => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max === min) return 0;
    const l = (max + min) / 2;
    return (max - min) / (1 - Math.abs(2 * l - 1));
}

// The best point's colour: the first theme colour that is vivid and clearly different from every series colour.
export function highlightColor(el: ChartElement, theme: Theme): string {
    const used = el.series.map((_, i) => seriesColor(el, i, theme.chartColors));
    const p = theme.chartColors;
    const candidates = [p[2], theme.accent2, theme.accent, p[3], p[1], p[0], "#F2A93B", "#E8590C"].filter(Boolean);
    return candidates.find((c) => saturation(c) >= 0.35 && used.every((u) => distance(u, c) >= 90)) ?? "#E8590C";
}

// Text in the highlight colour, darkened (towards the body text colour) until it reads on the background.
export function calloutColor(el: ChartElement, theme: Theme, background = theme.background): string {
    const hl = highlightColor(el, theme);
    for (let a = 1; a >= 0; a -= 0.1) {
        const c = blend(hl, theme.bodyColor, a);
        if (contrastRatio(c, background) >= 3.2) return c;
    }
    return theme.bodyColor;
}

export const targetColor = (el: ChartElement, theme: Theme) => seriesColor(el, 1, theme.chartColors);

// Clean look: grid lines fainter than the theme's, a light base line, value-axis numbers muted.
export const cleanGridColor = (theme: Theme, background = theme.background) => blend(theme.gridColor, background, 0.6);
export const cleanBaseColor = (theme: Theme, background = theme.background) => blend(theme.mutedColor, background, 0.45);

// Legend: only with more than one series; a barTarget chart whose target line carries its own label needs none.
export const showLegend = (el: ChartElement) =>
    el.series.length > 1 && !(el.chartType === "barTarget" && el.targetLine);

// ---------------------------------------------------------------- labels

// Text widths in slide units: digits and letters ~0.55 em, separators narrower.
const PT_UNITS = 720 / 540;
export const textWidth = (s: string, pt: number) => [...s].reduce((w, ch) => w + (/[.,:\s]/.test(ch) ? 0.3 : /[A-Z]/.test(ch) ? 0.62 : 0.55), 0) * pt * PT_UNITS;

// A round step near x: 1, 2, 2.5 or 5 times a power of ten.
function niceStep(x: number): number {
    if (!(x > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(x));
    const f = x / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

// Value axis of a clean chart: round steps, about 5 of them, with room above the highest value for its label (two
// lines at the best point). Bars start at 0; a line chart whose values sit far above 0 starts just below them.
export function valueAxis(el: Pick<ChartElement, "chartType" | "series" | "highlightBest">): { min: number; max: number; step: number } {
    const all = el.series.flatMap((s) => s.values.filter(valid));
    const dMax = Math.max(0, ...all), dMin = Math.min(...all, dMax);
    let lo = Math.min(0, dMin);
    if (el.chartType === "line" && dMin > 0) {
        const spread = dMax - dMin || dMax * 0.2;
        if (dMin - spread * 0.5 > 0) lo = dMin - spread * 0.5;
    }
    const hiWanted = Math.max(dMax + (dMax - lo) * (el.highlightBest ? 0.2 : 0.12), lo + 1e-9) || 1;
    let step = niceStep((hiWanted - lo) / 5);
    // at least 4 steps (60,000 in steps of 10,000, not 20,000)
    if (Math.ceil(hiWanted / step) - Math.floor(lo / step) < 4) step = niceStep(step / 2.01);
    const r = (v: number) => Math.round(v * 1e6) / 1e6;
    return { min: r(Math.floor(lo / step) * step), max: r(Math.ceil(hiWanted / step) * step), step };
}
// Decimals a step needs (0.25 -> 2).
export const stepDecimals = (step: number) => Math.min(3, (String(Number(step.toFixed(6))).split(".")[1] ?? "").length);

// Plot geometry of a chart drawn `width` x `height` with text `fs` high (px or units, the same unit throughout).
// ChartView draws with it; labelPlan uses it at the element's own size (units) to see which labels collide.
export function chartGeometry(el: ChartElement, width: number, height: number, fs: number) {
    // Padding, offsets and stroke widths stay proportional to the text size (9 px of text per unit).
    const fontScale = fs / 9;
    const legend = !!el.clean && showLegend(el);
    const padL = 40 * fontScale, padB = 24 * fontScale, padT = (18 + (legend ? 16 : 0)) * fontScale, padR = 8 * fontScale;
    const plotW = Math.max(1, width - padL - padR), plotH = Math.max(1, height - padT - padB);
    const all = el.series.flatMap((s) => s.values.filter(valid));
    // clean charts: round axis steps (the export sets the same axis); others: data range plus 10% headroom
    const axis = el.clean ? valueAxis(el) : null;
    const head = 1.1;
    const top = axis ? axis.max : Math.max(1, ...all) * head;
    const bottom = axis ? axis.min : Math.min(0, ...all) * 1.1;
    const range = top - bottom || 1;
    // grid lines: the axis steps, or 5 lines from the data floor to the data ceiling (headroom left free for labels)
    const ticks = axis
        ? Array.from({ length: Math.round((axis.max - axis.min) / axis.step) + 1 }, (_, i) => Math.round((axis.min + i * axis.step) * 1e6) / 1e6)
        : [0, 0.25, 0.5, 0.75, 1].map((f) => bottom / 1.1 + (top / head - bottom / 1.1) * f);
    const n = Math.max(1, el.categories.length);
    const slot = plotW / n;
    return { fs, fontScale, legend, padL, padB, padT, padR, plotW, plotH, top, bottom, range, ticks, axis, n, slot, y: (v: number) => padT + plotH - ((v - bottom) / range) * plotH };
}

export type LabelPlan = {
    pt: number;                 // value label size (points)
    show: boolean[][];          // [series][category]: value label shown
    best: BestPoint | null;     // highlighted point (its callout is drawn above its value label)
    catEvery: number;           // every n-th category name on the axis (1 = all)
};

// Which value labels a chart shows, so none overlap: full size when they fit, else up to 20% smaller, else only the
// first series of a clustered bar chart, else every k-th label. The best point's label always shows, and the
// labels its callout would cover are left out. The plot geometry is ChartView's, at the element's own size.
export function labelPlan(el: ChartElement): LabelPlan {
    const pt0 = el.style.fontSize ?? 10;
    const g = chartGeometry(el, el.w, el.h, pt0 * PT_UNITS);
    const { n, slot } = g;
    const bars = barSeries(el);
    const lines = el.chartType === "barTarget" ? [] : lineSeries(el);   // target values are never labelled
    const labelled = [...bars, ...lines];
    const fmt = valueFormat(el);
    const best = bestPoint(el);
    const show = el.series.map(() => Array.from({ length: n }, () => false));
    const catW = Math.max(0, ...el.categories.map((c) => textWidth(c, pt0)));
    const catEvery = Math.max(1, Math.ceil(catW / (slot * 0.95)));
    if (!el.showValues) return { pt: pt0, show, best, catEvery };
    const widest = (series: number[], pt: number) =>
        Math.max(0, ...series.flatMap((s) => el.series[s].values.slice(0, n).filter(valid).map((v) => textWidth(formatValue(v, fmt), pt))));
    const barW = (slot * 0.6) / Math.max(1, bars.length);
    // barTarget: the values sit inside the bars (barTargetPlacement), so they must fit the bar width
    const room = el.chartType === "barTarget" ? barW * 0.95 : bars.length > 1 ? barW * 1.15 : slot * 0.92;
    const minPt = Math.max(7, Math.round(pt0 * 0.8 * 2) / 2);
    let pt = pt0, keep = labelled, step = 1;
    const fits = (p: number) => widest(labelled, p) <= room;
    if (!fits(pt0)) {
        pt = [pt0 * 0.9, minPt].map((p) => Math.max(7, Math.round(p * 2) / 2)).find(fits) ?? minPt;
        if (!fits(pt)) {
            if (bars.length > 1 && widest([bars[0]], pt) <= slot * 0.92) keep = [bars[0]];
            else {
                keep = labelled.slice(0, 1);
                step = Math.max(2, Math.ceil(widest(keep, pt) / (slot * 0.92)));
            }
        }
    }
    if (n > 12) step = Math.max(step, Math.ceil(n / 12));
    for (const s of keep) el.series[s].values.slice(0, n).forEach((v, i) => { show[s][i] = valid(v) && i % step === 0; });
    if (best) {
        for (const i of best.points) show[best.series][i] = true;
        // The callout sits on the line above the best value: hide labels of any series whose box it would cover.
        const lineH = pt * PT_UNITS * 1.2;
        const labelTop = (s: number, v: number) => (bars.includes(s) ? Math.min(g.y(v), g.y(0)) : g.y(v)) - 4 - lineH;
        const cTop = labelTop(best.series, best.value) - lineH, cBottom = cTop + lineH;
        const half = textWidth(best.label, pt) / 2;
        const barX = (s: number) => (bars.length > 1 ? (bars.indexOf(s) - (bars.length - 1) / 2) * barW : 0);
        for (const s of labelled) for (let i = 0; i < n; i++) {
            if (isBestPoint(best, s, i)) continue;
            const v = el.series[s].values[i];
            if (!valid(v) || !show[s][i]) continue;
            const dx = Math.abs((i - best.index) * slot + barX(s) - barX(best.series));
            const t = labelTop(s, v);
            if (dx < half + textWidth(formatValue(v, fmt), pt) / 2 + 2 && t < cBottom && t + lineH > cTop) show[s][i] = false;
        }
    }
    return { pt, show, best, catEvery };
}

// ---------------------------------------------------------------- bar + target charts: values inside the bars

// Every barTarget chart (plain or beautified) shows its values inside the bars, near the top, so the dashed target
// line never runs through them. A bar too short for its label gets it just above, unless the target line passes
// there (then none). The best point (highlightBest) keeps its value above the bar under its "Best" callout.
// Inside a bar the label moves down when the target line crosses the top spot: just under the line ("under", `shift`
// below the inside-end spot), else the centre, else the base.
// "best": that label; null: no label (missing value, thinned out, or values off).
export type BarLabelPos = "inEnd" | "under" | "ctr" | "inBase" | "above" | "hidden" | "best" | null;
export const insideBarLabels = (el: Pick<ChartElement, "chartType" | "series">) => el.chartType === "barTarget" && el.series.length >= 2;

// Text inside a bar: the theme's text-on-accent or body colour, whichever reads better (>= 3:1); else white or black.
export function insideLabelColor(bar: string, theme: Theme): string {
    const pick = (cs: string[]) => cs.reduce((b, c) => (contrastRatio(c, bar) > contrastRatio(b, bar) ? c : b));
    const themed = pick([theme.onAccent, theme.bodyColor]);
    return contrastRatio(themed, bar) >= 3 ? themed : pick(["#FFFFFF", "#000000"]);
}

// Height of the target line at x (geometry g): a polyline through the category centres (targetLine) or a short
// segment per category (plain charts); null where there is none.
function targetYAt(el: ChartElement, g: ReturnType<typeof chartGeometry>, x: number): number | null {
    const t = el.series[1]?.values ?? [];
    const pos = (x - g.padL) / g.slot - 0.5;           // in category steps from the first centre
    if (el.targetLine) {
        const i = Math.floor(pos), f = pos - i;
        const a = t[i], b = t[i + 1];
        if (valid(a) && valid(b)) return g.y(a + (b - a) * f);
        const near = t[Math.round(pos)];
        return valid(near) && Math.abs(pos - Math.round(pos)) < 0.01 ? g.y(near) : null;
    }
    const i = Math.round(pos);
    return valid(t[i]) && Math.abs(pos - i) <= 0.38 ? g.y(t[i]) : null;
}

// Where each bar's value label goes; g: the chart's geometry at its drawn size, k: drawn px per slide unit.
export function barTargetPlacement(el: ChartElement, g: ReturnType<typeof chartGeometry>, k = 1): { pt: number; pos: BarLabelPos[]; shift: number[] } {
    const plan = labelPlan(el);
    const fmt = valueFormat(el);
    const lh = plan.pt * PT_UNITS * k * 1.2, pad = 3 * g.fontScale, lw = 2 * g.fontScale;
    const y0 = g.y(0);
    const shift = el.categories.map(() => 0);
    const pos = el.categories.map((_, i): BarLabelPos => {
        const v = el.series[0]?.values[i];
        if (!el.showValues || !valid(v) || !plan.show[0]?.[i]) return null;
        if (isBestPoint(plan.best, 0, i)) return "best";
        const cx = g.padL + (i + 0.5) * g.slot, half = (textWidth(formatValue(v, fmt), plan.pt) * k) / 2;
        // a label box from `top` down: clear of the target line?
        const clear = (top: number) => ![-half, -half / 2, 0, half / 2, half].some((dx) => {
            const ty = targetYAt(el, g, cx + dx);
            return ty != null && ty > top - lw && ty < top + lh + lw;
        });
        const yv = g.y(v);
        if (v > 0 && y0 - yv >= lh + 2 * pad) {
            if (clear(yv + pad)) return "inEnd";
            // just under the line: below its lowest point over the label's width
            const ys = [-half, 0, half].map((dx) => targetYAt(el, g, cx + dx)).filter((t): t is number => t != null);
            const under = Math.max(...ys) + lw + pad * 0.5;
            if (ys.length && under + lh <= y0 - pad && clear(under)) { shift[i] = under - (yv + pad); return "under"; }
            if (y0 - yv >= 3 * lh && clear((yv + y0) / 2 - lh / 2)) return "ctr";
            if (y0 - yv >= 2 * lh + 2 * pad && clear(y0 - pad - lh)) return "inBase";
            return "inEnd";
        }
        // too short: just above the bar, if the target line does not pass there
        return clear(Math.min(yv, y0) - pad - lh) ? "above" : "hidden";
    });
    return { pt: plan.pt, pos, shift };
}

export type BarLabelSpec = { key: string; x: number; y: number; text: string; color: string; bold: boolean; size: number; anchor: "middle" | "end"; swatch?: { x1: number; x2: number; y: number }; box?: { x: number; y: number; w: number; h: number; fill: string } };

// The value labels of a barTarget chart as ChartView draws them (g: geometry at the drawn size, px), plus the target's
// own "Target" label on plain charts (a targetLine chart draws its label with the line).
export function barTargetLabelSpecs(el: ChartElement, theme: Theme, g: ReturnType<typeof chartGeometry>): BarLabelSpec[] {
    const k = g.fs / ((el.style.fontSize ?? 10) * PT_UNITS);
    const { pt, pos, shift } = barTargetPlacement(el, g, k);
    const fmt = valueFormat(el);
    const size = pt * PT_UNITS * k, pad = 3 * g.fontScale, y0 = g.y(0);
    const best = bestPoint(el);
    const out: BarLabelSpec[] = [];
    pos.forEach((p, i) => {
        const v = el.series[0].values[i];
        if (!p || p === "hidden" || !valid(v)) return;
        const x = g.padL + (i + 0.5) * g.slot, text = formatValue(v, fmt);
        if (p === "inEnd" || p === "under" || p === "ctr" || p === "inBase") {
            const lh = size * 1.2, top = p === "inEnd" || p === "under" ? g.y(v) + pad + shift[i] : p === "ctr" ? (g.y(v) + y0) / 2 - lh / 2 : y0 - pad - lh;
            out.push({ key: `bt${i}`, x, y: top + size * 0.85, text, color: insideLabelColor(seriesColor(el, 0, theme.chartColors), theme), bold: false, size, anchor: "middle" });
            return;
        }
        const yb = Math.min(g.y(v), y0) - pad;
        const callout = p === "best" && best?.index === i;
        // above the bar: on a box in the slide colour (the best one's box also covers its callout line)
        const w = Math.max(textWidth(text, pt), callout ? textWidth(best!.label, pt) : 0) * k + 4 * g.fontScale;
        const h = size * (callout ? 2.3 : 1.15) + pad;
        out.push({ key: `bt${i}`, x, y: yb, text, color: theme.bodyColor, bold: p === "best", size, anchor: "middle", box: { x: x - w / 2, y: yb - h + pad * 0.6, w, h, fill: theme.background } });
    });
    if (!el.targetLine && el.series[1].values.some(valid)) {
        // plain chart: "Target" named once at the top right, over a dashed swatch (the export's legend does the same)
        const sw = 2.2 * g.fs, xr = g.padL + g.plotW, yl = g.padT - 6 * g.fontScale;
        out.push({ key: "btTarget", x: xr, y: yl + size * 0.35, text: "Target", color: targetColor(el, theme), bold: true, size, anchor: "end",
            swatch: { x1: xr - textWidth("Target", pt) * k - 4 * g.fontScale - sw, x2: xr - textWidth("Target", pt) * k - 4 * g.fontScale, y: yl } });
    }
    return out;
}
