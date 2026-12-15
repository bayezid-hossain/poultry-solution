// Charts DRAWN with shapes in an imported PowerPoint (bars as rectangles, points as small circles, value labels,
// category labels under the axis, a legend, gridlines with axis numbers): every chart of the standard deck is one.
// `checkDrawnChart` reads such a chart by position and compares it with the slide's table; when they agree (or the
// officer chose to fill the table from the chart) `replaceDrawnChart` puts a real chart in its place, linked to the
// table cell by cell (import-link.ts). A reading is only trusted when every value label clearly belongs to one bar
// or point; anything else is "unreadable" and the slide stays as imported. Pure functions.
import { formatLike, labelKey, looseNumber, matchChartTable } from "./import-link";
import { newId, type ChartElement, type ChartType, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement } from "./model";

type Kind = "bar" | "marker" | "point";
export type DrawnSeries = { name: string; color: string; kind: Kind; values: (number | null)[]; labels: (string | null)[] };
export type DrawnReading = { categories: string[]; series: DrawnSeries[]; parts: string[]; rect: { x: number; y: number; w: number; h: number }; fontSize: number; z: number };
// A value the drawn chart shows that the table does not: `table` "" = the cell is empty.
export type DrawnDiff = { series: string; category: string; chart: string; table: string; cell: [number, number] };
export type DrawnCheck =
    | { kind: "agree"; tableId: string; reading: DrawnReading }
    | { kind: "differ"; tableId: string; reading: DrawnReading; diffs: DrawnDiff[] }
    | { kind: "unreadable"; tableId: string };

const cx = (e: SlideElement) => e.x + e.w / 2;
const cy = (e: SlideElement) => e.y + e.h / 2;
const inX = (x: number, e: SlideElement, pad = 0) => x >= e.x - pad && x <= e.x + e.w + pad;
const fillOf = (e: SlideElement) => (e.style.fill ?? "").toUpperCase();
const lineColour = (e: SlideElement) => (e.style.borderColor ?? e.style.color ?? "").toUpperCase();
const isNum = (e: SlideElement): boolean => e.kind === "text" && looseNumber(e.text) != null;
const decimals = (s: string) => (s.replace(/[০-৯]/g, "0").replace(/,/g, "").match(/\.(\d+)/)?.[1].length ?? 0);
// the same number to the decimals both show ("1.60" = "1.6")
const same = (a: string, b: string) => {
    const x = looseNumber(a), y = looseNumber(b);
    return x != null && y != null && Math.abs(x - y) <= 0.5 * 10 ** -Math.min(decimals(a), decimals(b)) + 1e-9;
};

// Reads the drawn chart above `table`; null when there is none, "unreadable" when it cannot be read with certainty.
function readDrawn(slide: Slide, table: TableElement): DrawnReading | "unreadable" | null {
    const els = slide.elements.filter((e) => e.id !== table.id && !e.locked && e.y > 100 && e.y + e.h <= table.y + 6);
    const texts = els.filter((e): e is TextElement => e.kind === "text" && e.rotation === 0 && !!e.text.trim() && !e.text.includes("\n"));
    const shapes = els.filter((e): e is ShapeElement => e.kind === "shape");
    const markLike = (s: ShapeElement) => (s.shape === "rect" && !!fillOf(s) && s.w >= 4 && s.w <= 200 && s.h >= 0)
        || (s.shape === "ellipse" && !!fillOf(s) && s.w <= 24 && s.h <= 24);

    // legend: a small marker right before a name
    const legend: { text: TextElement; marker: ShapeElement }[] = [];
    for (const t of texts) {
        if (isNum(t)) continue;
        const m = shapes.find((s) => markLike(s) && s.w <= 25 && s.h <= 25 && s.x + s.w >= t.x - 30 && s.x + s.w <= t.x + 4 && Math.abs(cy(s) - cy(t)) <= 10);
        if (m) legend.push({ text: t, marker: m });
    }
    const legendIds = new Set(legend.flatMap((l) => [l.text.id, l.marker.id]));
    const candidates = shapes.filter((s) => markLike(s) && !legendIds.has(s.id));

    // category labels: the row of words with the most marks above them
    const words = texts.filter((t) => !isNum(t) && !legendIds.has(t.id));
    const rows: TextElement[][] = [];
    for (const t of [...words].sort((a, b) => cy(a) - cy(b))) {
        const r = rows.find((g) => Math.abs(cy(g[0]) - cy(t)) <= 6);
        if (r) r.push(t); else rows.push([t]);
    }
    let cats: TextElement[] | null = null, best = 1;
    for (const r of rows) {
        if (r.length < 2) continue;
        const n = candidates.filter((m) => cy(m) < cy(r[0]) && r.some((t) => inX(cx(m), t))).length;
        if (n > best || (n === best && cats && cy(r[0]) > cy(cats[0]))) { best = n; cats = r; }
    }
    if (!cats) return null;
    cats.sort((a, b) => a.x - b.x);
    const catY = Math.min(...cats.map((t) => t.y));
    const spanL = Math.min(...cats.map((t) => t.x)), spanR = Math.max(...cats.map((t) => t.x + t.w));
    const marks = candidates.filter((m) => cx(m) >= spanL && cx(m) <= spanR && cy(m) < catY);
    if (marks.length < 2) return null;

    // each mark in one category column
    const catOf = (x: number): number | null => {
        const hits = cats!.map((t, i) => ({ i, d: Math.abs(cx(t) - x) })).filter(({ i }) => inX(x, cats![i])).sort((a, b) => a.d - b.d);
        if (!hits.length || (hits.length > 1 && hits[1].d - hits[0].d < 2)) return null;
        return hits[0].i;
    };
    const markCat = new Map<string, number>();
    for (const m of marks) {
        const c = catOf(cx(m));
        if (c == null) return "unreadable";
        markCat.set(m.id, c);
    }

    // series: one per colour
    let colours = [...new Set(marks.map(fillOf))];
    // one series with a colour per bar (no legend, each colour in its own categories, all bars): one colour group
    const oneSeries = colours.length > 1 && !legend.length && marks.every((m) => m.shape === "rect" && m.h > 8) && new Set(marks.map((m) => markCat.get(m.id))).size === marks.length;
    if (oneSeries) colours = [colours[0]];
    const series = colours.map((color) => {
        const ms = oneSeries ? marks : marks.filter((m) => fillOf(m) === color);
        const kind: Kind = ms.every((m) => m.shape === "ellipse") ? "point" : ms.every((m) => m.shape === "rect" && m.h <= 8) ? "marker" : "bar";
        const leg = legend.find((l) => fillOf(l.marker) === color);
        return { color, kind, marks: ms, name: leg?.text.text.trim() ?? "", legendX: leg?.text.x ?? null, mixed: ms.some((m) => m.shape !== ms[0].shape) };
    });
    if (series.some((s) => s.mixed || new Set(s.marks.map((m) => markCat.get(m.id))).size !== s.marks.length)) return "unreadable";
    series.sort((a, b) => (a.legendX != null && b.legendX != null ? a.legendX - b.legendX : (a.kind === "bar" ? 0 : 1) - (b.kind === "bar" ? 0 : 1)));
    const seriesOf = new Map(series.flatMap((s, j) => s.marks.map((m) => [m.id, j] as const)));

    // axis: numbers beside the marks lined up with the gridlines
    const minX = Math.min(...marks.map((m) => m.x)), maxX = Math.max(...marks.map((m) => m.x + m.w));
    const grid = shapes.filter((s) => s.shape === "line" && s.rotation === 0 && s.h <= 10 && s.w >= 0.5 * (spanR - spanL));
    // numbers beside the marks, on a gridline or in a column of axis numbers (a second axis); not a lone KPI number
    const beside = texts.filter((t) => isNum(t) && (t.x + t.w <= minX || t.x >= maxX) && cy(t) <= catY);
    const axisTexts = beside.filter((t) => grid.some((g) => Math.abs(cy(g) - cy(t)) <= 8) || beside.filter((o) => Math.abs(o.x - t.x) <= 4).length >= 3);
    const scalePts = axisTexts.flatMap((t) => (grid.some((g) => Math.abs(cy(g) - cy(t)) <= 8) ? [{ v: looseNumber(t.text)!, y: cy(t) }] : []));
    let scale: { at: (y: number) => number; span: number } | null = null;
    if (new Set(scalePts.map((p) => p.v)).size >= 2) {
        const a = scalePts.reduce((p, q) => (q.y > p.y ? q : p)), b = scalePts.reduce((p, q) => (q.y < p.y ? q : p));
        if (a.y !== b.y) scale = { at: (y) => a.v + ((a.y - y) * (b.v - a.v)) / (a.y - b.y), span: Math.abs(b.v - a.v) };
    }
    const plotTop = Math.min(...marks.map((m) => m.y), ...grid.map((g) => g.y));

    // value labels: each clearly on one mark (or, for a line without a point there, at the end of its line)
    const markIds = new Set(marks.map((m) => m.id));
    const big = shapes.filter((s) => !markIds.has(s.id) && s.w > 60 && s.h > 60);   // a KPI circle, a card
    const valueTexts = texts.filter((t) => isNum(t) && !axisTexts.includes(t) && cx(t) >= spanL - 40 && cx(t) <= spanR + 40 && cy(t) >= plotTop - 60 && cy(t) < catY
        && !big.some((b) => inX(cx(t), b) && cy(t) >= b.y && cy(t) <= b.y + b.h));
    const segments = shapes.filter((s) => s.shape === "line" && !grid.includes(s) && cy(s) < catY);
    const values = series.map(() => cats!.map((): string | null => null));
    const labelIds: string[] = [];
    const put = (t: TextElement, j: number, c: number) => {
        if (values[j][c] != null) return false;
        values[j][c] = t.text.trim();
        labelIds.push(t.id);
        return true;
    };
    // candidate marks per label: over it horizontally, at most 45 px away vertically
    type Cand = { m: ShapeElement; d: number; err: number | null };
    let open = valueTexts.map((t) => {
        const v = looseNumber(t.text)!;
        const near: Cand[] = marks.filter((m) => inX(cx(t), m, 6)).map((m) => {
            const d = cy(t) >= m.y && cy(t) <= m.y + m.h ? 0 : Math.min(Math.abs(cy(t) - m.y), Math.abs(cy(t) - (m.y + m.h)));
            const implied = scale ? scale.at(series[seriesOf.get(m.id)!].kind === "bar" ? m.y : cy(m)) : null;
            return { m, d, err: implied != null && scale!.span ? Math.abs(implied - v) / scale!.span : null };
        }).filter((c) => c.d <= 45);
        return { t, near };
    });
    // A label goes to its only mark, or to the mark its number fits (on the axis) or sits on clearly better than
    // the others. Marks taken by a label drop out of the other labels' choices; repeated until nothing changes.
    const taken = new Set<string>();
    const decide = (near: Cand[]): ShapeElement | null | "ambiguous" => {
        const free = near.filter((n) => !taken.has(n.m.id));
        if (!free.length) return near.length ? "ambiguous" : null;
        if (free.length === 1) return free[0].m;
        const byErr = free.every((n) => n.err != null) ? [...free].sort((a, b) => a.err! - b.err!) : null;
        if (byErr && byErr[0].err! <= 0.05 && byErr[1].err! >= 3 * byErr[0].err! && byErr[1].err! - byErr[0].err! >= 0.01) return byErr[0].m;
        const byD = [...free].sort((a, b) => a.d - b.d);
        return byD[1].d >= byD[0].d + 15 ? byD[0].m : "ambiguous";
    };
    for (let changed = true; changed;) {
        changed = false;
        open = open.filter(({ t, near }) => {
            if (!near.length) return true;
            const m = decide(near);
            if (!m || m === "ambiguous") return true;
            if (!put(t, seriesOf.get(m.id)!, markCat.get(m.id)!)) return true;
            taken.add(m.id);
            changed = true;
            return false;
        });
    }
    for (const { t, near } of open) {
        if (near.length) return "unreadable";
        // no mark under it: the end of a line of one series' colour, in one category column
        const ends = segments.flatMap((s) => {
            const a = (s.rotation * Math.PI) / 180, dx = (Math.cos(a) * s.w) / 2, dy = (Math.sin(a) * s.w) / 2;
            return [[cx(s) - dx, cy(s) - dy], [cx(s) + dx, cy(s) + dy]].map(([x, y]) => ({ s, d: Math.hypot(x - cx(t), y - cy(t)) }));
        }).filter((e) => e.d <= 30);
        const js = [...new Set(ends.map((e) => series.findIndex((s) => s.kind !== "bar" && s.color === lineColour(e.s))))];
        const c = catOf(cx(t));
        if (js.length !== 1 || js[0] < 0 || c == null) return "unreadable";
        if (series[js[0]].marks.some((m) => markCat.get(m.id) === c) || !put(t, js[0], c)) return "unreadable";
    }

    // the chart's categories: columns with a mark or a value (a label under a KPI circle is not one)
    const used = cats.map((t, i) => series.some((s, j) => s.marks.some((m) => markCat.get(m.id) === i) || values[j][i] != null)
        || !big.some((b) => inX(cx(t), b) && b.y + b.h <= t.y + 4));
    const keep = cats.map((_, i) => i).filter((i) => used[i]);
    const labelSet = new Set(labelIds.map((id) => slide.elements.find((e) => e.id === id)!));
    const backs = shapes.filter((s) => !markIds.has(s.id) && (s.shape === "roundRect" || s.shape === "rect") && s.w <= 90 && s.h <= 40
        && [...labelSet].some((t) => inX(cx(t), s) && cy(t) >= s.y - 4 && cy(t) <= s.y + s.h + 4));
    const segs = segments.filter((s) => series.some((x) => x.kind !== "bar" && x.color === lineColour(s)));
    const parts = [
        ...marks, ...labelSet, ...backs, ...segs, ...grid, ...axisTexts,
        ...legend.flatMap((l) => [l.text, l.marker]), ...keep.map((i) => cats![i]),
    ];
    const x0 = Math.min(...parts.map((p) => p.x)), y0 = Math.min(...parts.map((p) => p.y));
    const x1 = Math.max(...parts.map((p) => p.x + p.w)), y1 = Math.max(...parts.map((p) => p.y + p.h));
    return {
        categories: keep.map((i) => cats![i].text.trim()),
        series: series.map((s, j) => ({
            name: s.name, color: s.color, kind: s.kind,
            labels: keep.map((i) => values[j][i]),
            values: keep.map((i) => (values[j][i] == null ? null : looseNumber(values[j][i]!))),
        })),
        parts: [...new Set(parts.map((p) => p.id))],
        rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
        fontSize: cats[0].style.fontSize ?? 11,
        z: Math.min(...parts.map((p) => p.z)),
    };
}

// Where the reading's categories and series are in the table: [row, col] per series x category (rows or transposed).
function align(reading: DrawnReading, rows: string[][]): ([number, number] | null)[][] | null {
    const width = Math.max(0, ...rows.map((r) => r.length));
    const keys = reading.categories.map(labelKey);
    for (const tr of [false, true]) {
        const g = tr ? Array.from({ length: width }, (_, c) => rows.map((r) => r[c] ?? "")) : rows;
        const w = Math.max(0, ...g.map((r) => r.length));
        for (let hr = 0; hr < g.length; hr++) {
            const head = Array.from({ length: w }, (_, c) => labelKey(g[hr][c] ?? ""));
            const cols = keys.map((k) => head.indexOf(k));
            if (cols.some((c) => c < 0)) continue;
            const others = g.map((_, r) => r).filter((r) => r !== hr);
            const numbered = others.filter((r) => cols.some((c) => looseNumber(g[r][c] ?? "") != null));
            const used = new Set<number>();
            const rowOf = reading.series.map((s) => {
                const k = labelKey(s.name);
                let r = k ? others.find((x) => !used.has(x) && g[x].some((cell, c) => !cols.includes(c) && labelKey(cell) === k)) : undefined;
                if (r == null && reading.series.length === 1 && numbered.length === 1) r = numbered[0];
                if (r == null) {
                    // the one row showing most of its numbers
                    const score = numbered.filter((x) => !used.has(x)).map((x) => ({ x, n: cols.filter((c, i) => s.labels[i] != null && same(g[x][c] ?? "", s.labels[i]!)).length })).sort((a, b) => b.n - a.n);
                    if (score.length && score[0].n > 0 && (score.length === 1 || score[1].n < score[0].n)) r = score[0].x;
                }
                if (r != null) used.add(r);
                return r;
            });
            if (rowOf.some((r) => r == null)) continue;
            return rowOf.map((r) => cols.map((c): [number, number] => (tr ? [c, r!] : [r!, c])));
        }
    }
    return null;
}

/** The drawn chart above the slide's table compared with the table; null when the slide has no table or no drawn chart. */
export function checkDrawnChart(slide: Slide): DrawnCheck | null {
    if (slide.elements.some((e) => e.kind === "chart")) return null;
    const tables = slide.elements.filter((e): e is TableElement => e.kind === "table" && !e.linkedChartId);
    if (tables.length !== 1) return null;
    const table = tables[0];
    const reading = readDrawn(slide, table);
    if (!reading) return null;
    if (reading === "unreadable") return { kind: "unreadable", tableId: table.id };
    const cells = align(reading, table.rows);
    if (!cells) return { kind: "unreadable", tableId: table.id };
    const diffs: DrawnDiff[] = [];
    reading.series.forEach((s, j) => s.labels.forEach((label, i) => {
        if (label == null) return;   // nothing written on that bar: the table's number stands
        const cell = cells[j][i]!;
        const t = (table.rows[cell[0]]?.[cell[1]] ?? "").trim();
        if (!same(t, label)) diffs.push({ series: s.name || (table.rows[cell[0]]?.[0] ?? "").trim(), category: reading.categories[i], chart: label, table: looseNumber(t) == null ? "" : t, cell });
    }));
    return diffs.length ? { kind: "differ", tableId: table.id, reading, diffs } : { kind: "agree", tableId: table.id, reading };
}

/**
 * The drawn chart replaced by a real chart at its place, linked to the table cell by cell: when chart and table agree,
 * or (`fill`) after writing the chart's numbers into the table cells that are empty or different. Everything that is
 * not part of the drawn chart stays. Unchanged when there is nothing to replace.
 */
export function replaceDrawnChart(slide: Slide, fill = false): Slide {
    const check = checkDrawnChart(slide);
    if (!check || check.kind === "unreadable" || (check.kind === "differ" && !fill)) return slide;
    const table = slide.elements.find((e): e is TableElement => e.id === check.tableId)!;
    const r = check.reading;
    let rows = table.rows;
    if (check.kind === "differ") {
        rows = rows.map((row) => [...row]);
        for (const d of check.diffs) {
            const [ri, ci] = d.cell;
            // like a number next to it in the same row
            const sample = [...rows[ri].slice(ci + 1), ...rows[ri].slice(0, ci).reverse()].find((x) => looseNumber(x) != null);
            while (rows[ri].length <= ci) rows[ri].push("");
            rows[ri][ci] = d.table ? formatLike(looseNumber(d.chart)!, d.table) : sample ? formatLike(looseNumber(d.chart)!, sample, decimals(d.chart)) : d.chart;
        }
    }
    const cells = align(r, rows);
    if (!cells) return slide;
    const at = (c: [number, number] | null) => (c ? rows[c[0]]?.[c[1]] ?? "" : "");
    const bars = r.series.filter((s) => s.kind === "bar").length;
    const chartType: ChartType = bars === r.series.length ? "bar" : bars === 0 ? "line" : "barTarget";
    const order = r.series.map((_, j) => j).sort((a, b) => (chartType === "barTarget" ? (r.series[a].kind === "bar" ? 0 : 1) - (r.series[b].kind === "bar" ? 0 : 1) : 0));
    const series = order.map((j) => ({
        name: r.series[j].name || (rows[cells[j][0]![0]]?.[0] ?? "").trim() || `Series ${j + 1}`,
        values: r.categories.map((_, i) => looseNumber(at(cells[j][i])) ?? r.series[j].values[i]),
    }));
    const data = { categories: r.categories, series };
    const map = matchChartTable(data, { rows });
    if (!map) return slide;
    const chart: ChartElement = {
        id: newId(), kind: "chart", chartType, categories: data.categories, series, showValues: true, seriesColors: order.map((j) => r.series[j].color || null),
        ...r.rect, rotation: 0, z: r.z, style: { fontSize: r.fontSize }, slot: "chart",
        // Two bar series of very different size (slide 8: bird numbers vs farmer numbers): the smaller, last one
        // goes on a second axis, as the drawing had it, so its bars are not flat.
        ...(secondAxisFits(chartType, series) ? { secondAxis: true } : {}),
    };
    const gone = new Set(r.parts);
    return {
        ...slide,
        elements: [...slide.elements.filter((e) => !gone.has(e.id)).map((e) => (e.id === table.id ? { ...table, rows, linkedChartId: chart.id, chartMap: map.map } : e)), chart],
    };
}

// The review's note for a slide's drawn chart (null: nothing to say).
export function drawnChartNote(check: DrawnCheck | null): string | null {
    if (!check) return null;
    if (check.kind === "unreadable") return "Chart is a drawing; select the table → Make chart to link it.";
    if (check.kind === "agree") return "The drawn chart becomes a real chart, linked to the table.";
    const multi = check.reading.series.length > 1;
    const name = (d: DrawnDiff) => `${multi && d.series ? `${d.series} ` : ""}${d.category}`;
    const empty = check.diffs.filter((d) => !d.table).map((d) => `${name(d)} ${d.chart}`);
    const conflict = check.diffs.filter((d) => d.table).map((d) => `${name(d)} ${d.chart} (table ${d.table})`);
    const text = [
        empty.length ? `the chart shows ${empty.join(", ")} but the table is empty there` : "",
        conflict.length ? `the chart shows ${conflict.join(", ")}` : "",
    ].filter(Boolean).join("; ");
    return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

function secondAxisFits(chartType: ChartType, series: { values: (number | null)[] }[]): boolean {
    if (chartType !== "bar" || series.length !== 2) return false;
    const top = (v: (number | null)[]) => Math.max(0, ...v.map((x) => x ?? 0));
    const a = top(series[0].values), b = top(series[1].values);
    return b > 0 && a / b >= 10;
}
