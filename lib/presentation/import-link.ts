// Charts and tables that show the same numbers in an imported (or hand-made) slide, linked WITHOUT rewriting the
// table. PowerPoint files keep a chart and its table apart; officers lay the table out their own way: transposed, with
// a "Total" or "Target Achieved 124%" column, units ("49540 Pcs"), thousands separators, Bangla digits, blank cells for
// months still to come. `matchChartTable` finds which cells hold the chart's categories, series names and values
// (TableElement.chartMap, model.ts); `tableEditToChart` / `chartDataToTable` keep exactly those cells and the chart
// in step, and cells that were a sum or a percentage of mapped cells when linked are recomputed. Pure functions.
import type { ChartElement, ChartFormula, ChartMap, ChartSeries, Slide, TableCell, TableElement } from "./model";

type ChartData = { categories: string[]; series: ChartSeries[] };
type Grid = string[][];

// ---------- numbers and labels ----------

const BN = "০১২৩৪৫৬৭৮৯";
const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
// unit before (Tk, ৳) / after (%, Pcs, Ton, টন) a number with optional thousands separators
const NUM_RE = /^([^\d.+-]{0,8}?)([-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[-+]?\.\d+)([^\d]{0,10})$/;

type Parsed = { n: number; decimals: number; prefix: string; suffix: string; commas: boolean; bangla: boolean };

function parse(cell: string): Parsed | null {
    const raw = cell.trim();
    if (!raw) return null;
    const m = NUM_RE.exec(toAscii(raw));
    if (!m) return null;
    // a word with a number in it is a label, not a value ("Week 2", "2026 plan"); short units are fine
    if (/[a-z]{4,}/i.test(m[1]) || /[a-z]{6,}/i.test(m[3])) return null;
    const n = Number(m[2].replace(/,/g, ""));
    if (!Number.isFinite(n)) return null;
    return { n, decimals: (m[2].split(".")[1] ?? "").length, prefix: m[1], suffix: m[3], commas: m[2].includes(","), bangla: /[০-৯]/.test(raw) };
}

// A table cell as a number: "37,300", "১২৪%", "49540 Pcs", "Tk 151"; null when it is not one.
export const looseNumber = (cell: string): number | null => parse(cell)?.n ?? null;

// The cell shows `v` (to the decimals it shows).
const near = (x: Parsed, v: number) => Math.abs(x.n - v) <= 0.5 * 10 ** -x.decimals + 1e-9 * Math.max(1, Math.abs(v));

const withCommas = (num: string) => {
    const [i, d] = num.split(".");
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d != null ? `.${d}` : "");
};

// `v` written like `sample` (its unit, separators, digits); `decimals` fixed, else as many as the number needs.
export function formatLike(v: number, sample?: string, decimals?: number): string {
    const p = sample ? parse(sample) : null;
    let num = decimals != null ? v.toFixed(decimals) : String(Math.round(v * 1e6) / 1e6);
    if (p?.commas) num = withCommas(num);
    if (p?.bangla) num = num.replace(/\d/g, (d) => BN[Number(d)]);
    return p ? `${p.prefix}${num}${p.suffix}` : num;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
// Labels compared loosely: case, spaces, a trailing dot, and month names ("Mar" = "March", "Sept" = "September").
export function labelKey(s: string): string {
    const t = toAscii(s).toLowerCase().replace(/[\s ]+/g, " ").trim().replace(/[.:]+$/, "");
    if (/^[a-z]{3,9}$/.test(t)) {
        const i = MONTHS.findIndex((m) => m.startsWith(t));
        if (i >= 0) return `#m${i + 1}`;
    }
    return t;
}

// ---------- grid helpers ----------

const cellKey = (c: TableCell) => `${c[0]},${c[1]}`;
const at = (g: Grid, c: TableCell | null | undefined) => (c ? g[c[0]]?.[c[1]] ?? "" : "");
const widthOf = (g: Grid) => Math.max(0, ...g.map((r) => r.length));
const transpose = (g: Grid): Grid => Array.from({ length: widthOf(g) }, (_, c) => g.map((r) => r[c] ?? ""));
const swap = (c: TableCell | null): TableCell | null => (c ? [c[1], c[0]] : null);
function put(g: Grid, c: TableCell, v: string) {
    while (g.length <= c[0]) g.push([]);
    const row = g[c[0]];
    while (row.length <= c[1]) row.push("");
    row[c[1]] = v;
}
const mapCells = (m: ChartMap, f: (c: TableCell | null) => TableCell | null): ChartMap => ({
    ...m,
    categories: m.categories.map(f),
    series: m.series.map(f),
    values: m.values.map((r) => r.map(f)),
    ...(m.formulas ? { formulas: m.formulas.map((x) => ({ ...x, cell: f(x.cell)!, refs: x.refs.map((r) => f(r)!) })) } : {}),
});

// ---------- matching ----------

type Oriented = { categories: TableCell[]; series: (TableCell | null)[]; values: (TableCell | null)[][]; matches: number };

// Categories across one row (found by label), each series one row whose cells show its values: no cell may show a
// different number; blanks on either side are allowed (months still to come). Cells in `g`'s coordinates.
function matchRows(chart: ChartData, g: Grid): Oriented | null {
    const keys = chart.categories.map(labelKey);
    if (!keys.length || keys.some((k) => !k) || new Set(keys).size !== keys.length) return null;
    const width = widthOf(g);
    let best: Oriented | null = null;
    for (let hr = 0; hr < g.length; hr++) {
        const head = Array.from({ length: width }, (_, c) => labelKey(g[hr][c] ?? ""));
        const cols = keys.map((k) => head.indexOf(k));
        if (cols.some((c) => c < 0)) continue;
        const nameCell = (r: number, name: string): TableCell | null => {
            const k = labelKey(name);
            if (!k) return null;
            for (let c = 0; c < width; c++) if (!cols.includes(c) && labelKey(g[r][c] ?? "") === k) return [r, c];
            return null;
        };
        const used = new Set([hr]);
        const rowsOf: (number | null)[] = [];
        let matches = 0, shown = 0, named = 0;
        for (const s of chart.series) {
            // the row showing most of its values (its name breaks a tie); a row with its name and no other number is
            // fine too (a chart and a table still to be filled in)
            let bestR = -1, bestScore = 0, bestM = 0;
            for (let r = 0; r < g.length; r++) {
                if (used.has(r)) continue;
                let m = 0, bad = false;
                cols.forEach((c, ci) => {
                    const v = s.values[ci];
                    const x = parse(g[r][c] ?? "");
                    if (v == null || !Number.isFinite(v) || !x) return;
                    if (near(x, v)) m++; else bad = true;
                });
                const score = m * 2 + (nameCell(r, s.name) ? 1 : 0);
                if (!bad && score > bestScore) { bestScore = score; bestM = m; bestR = r; }
            }
            if (bestR >= 0) {
                used.add(bestR);
                matches += bestM;
                shown += s.values.filter((v) => v != null).length;
                if (nameCell(bestR, s.name)) named++;
            }
            rowsOf.push(bestR >= 0 ? bestR : null);
        }
        // Enough evidence: two numbers at least and at least half of the linked series' values; or, for a chart with
        // no numbers yet, every series found by its name.
        const empty = shown === 0 && matches === 0 && named === chart.series.length && rowsOf.every((r) => r != null);
        if (!empty && (matches < 2 || matches * 2 < shown)) continue;
        if (best && best.matches >= matches) continue;
        best = {
            categories: cols.map((c) => [hr, c]),
            series: rowsOf.map((r, j) => (r == null ? null : nameCell(r, chart.series[j].name))),
            values: rowsOf.map((r) => cols.map((c): TableCell | null => (r == null ? null : [r, c]))),
            matches,
        };
    }
    return best;
}

const PERCENTISH = /%|achiev|percent|ratio/i;

// Cells that are the sum of the mapped cells in their row or column, or a percentage of two of them ("Target
// Achieved 124%" = DOC IN / DOC Target), checked on the numbers as the table shows them, to the decimals shown.
function findFormulas(g: Grid, map: Omit<ChartMap, "formulas">): ChartFormula[] {
    const mapped = map.values.flat().filter((c): c is TableCell => !!c);
    const taken = new Set([...mapped, ...map.categories, ...map.series].filter((c): c is TableCell => !!c).map(cellKey));
    const num = (c: TableCell) => parse(at(g, c));
    const out: ChartFormula[] = [];
    for (let r = 0; r < g.length; r++) {
        for (let c = 0; c < g[r].length; c++) {
            if (taken.has(`${r},${c}`)) continue;
            const x = parse(g[r][c]);
            if (!x) continue;
            const labels = [...g[r], ...g.map((row) => row[c] ?? "")].filter((t) => !parse(t));
            const percent = /%/.test(g[r][c]) || labels.some((t) => PERCENTISH.test(t));
            let found: ChartFormula | null = null;
            for (const refs of [mapped.filter((m) => m[0] === r), mapped.filter((m) => m[1] === c)]) {
                if (found || refs.length < 2) continue;
                if (percent) {
                    for (const a of refs) for (const b of refs) {
                        const na = num(a), nb = num(b);
                        if (!found && a !== b && na && nb && nb.n !== 0 && near(x, (na.n / nb.n) * 100)) found = { cell: [r, c], op: "pct", refs: [a, b], sample: g[r][c] };
                    }
                }
                const nums = refs.map(num).filter((p): p is Parsed => !!p);
                if (!found && !percent && nums.length >= 2 && near(x, nums.reduce((s, p) => s + p.n, 0))) found = { cell: [r, c], op: "sum", refs, sample: g[r][c] };
            }
            if (found) out.push(found);
        }
    }
    return out;
}

/**
 * Which cells of `table` show `chart`'s data, or null when the table does not show it. Categories are found by label
 * (in a row, or in a column for a transposed table), each series by its values. `matches`: the number of values
 * the table shows the same as the chart (to compare candidate tables).
 */
export function matchChartTable(chart: ChartData, table: Pick<TableElement, "rows">): { map: ChartMap; matches: number } | null {
    const g = table.rows;
    const byRows = matchRows(chart, g);
    const t = matchRows(chart, transpose(g));
    const byCols = t && { categories: t.categories.map((c) => swap(c)!), series: t.series.map(swap), values: t.values.map((r) => r.map(swap)), matches: t.matches };
    const pick = byRows && (!byCols || byRows.matches >= byCols.matches) ? { o: byRows, orientation: "rows" as const } : byCols ? { o: byCols, orientation: "cols" as const } : null;
    if (!pick) return null;
    const base = { orientation: pick.orientation, categories: pick.o.categories, series: pick.o.series, values: pick.o.values };
    const formulas = findFormulas(g, base);
    return { map: formulas.length ? { ...base, formulas } : base, matches: pick.o.matches };
}

/**
 * Links each chart of an imported slide to the table that shows its numbers (non-destructive: chartMap).
 * A chart that already has a linked table, or that two tables match equally well, is left alone.
 */
export function linkImportedCharts(slide: Slide): Slide {
    let els = slide.elements;
    for (const chart of slide.elements) {
        if (chart.kind !== "chart" || els.some((e) => e.kind === "table" && e.linkedChartId === chart.id)) continue;
        const found = els
            .filter((e): e is TableElement => e.kind === "table" && !e.linkedChartId)
            .map((t) => ({ t, m: matchChartTable(chart, t) }))
            .filter((x): x is { t: TableElement; m: NonNullable<ReturnType<typeof matchChartTable>> } => !!x.m)
            .sort((a, b) => b.m.matches - a.m.matches);
        if (!found.length || (found.length > 1 && found[1].m.matches === found[0].m.matches)) continue;
        const { t, m } = found[0];
        els = els.map((e) => (e.id === t.id ? { ...t, linkedChartId: chart.id, chartMap: m.map } : e));
    }
    return els === slide.elements ? slide : { ...slide, elements: els };
}

// Tables on the slide linked to a chart cell by cell.
export const mappedLinkCount = (slide: Slide) => slide.elements.filter((e) => e.kind === "table" && !!e.linkedChartId && !!e.chartMap).length;

// ---------- keeping the two in step ----------

// Old index -> new index of rows (or columns) after the officer inserted or deleted some: the longest run of equal
// labels in order (LCS). Same count: unchanged positions (labels may have been edited).
function axisMap(oldKeys: string[], newKeys: string[]): number[] {
    if (oldKeys.length === newKeys.length) return oldKeys.map((_, i) => i);
    const n = oldKeys.length, m = newKeys.length;
    const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = oldKeys[i] === newKeys[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = new Array<number>(n).fill(-1);
    for (let i = 0, j = 0; i < n && j < m;) {
        if (oldKeys[i] === newKeys[j]) out[i++] = j++;
        else if (L[i + 1][j] >= L[i][j + 1]) i++;
        else j++;
    }
    return out;
}

// Where each cell of the table went when the officer added or removed rows or columns (null: deleted).
type CellMove = (c: TableCell | null) => TableCell | null;
function cellMove(map: ChartMap, oldRows: Grid, newRows: Grid): CellMove {
    if (oldRows.length === newRows.length && widthOf(oldRows) === widthOf(newRows)) return (c) => c;
    const tr = map.orientation === "cols";
    const og = tr ? transpose(oldRows) : oldRows, ng = tr ? transpose(newRows) : newRows;
    const m = tr ? mapCells(map, swap) : map;
    // series run along rows: rows are told apart by their label column, columns by the category header row
    const lc = m.series.find((c) => c)?.[1] ?? 0;
    const hr = m.categories.find((c) => c)?.[0] ?? 0;
    const rowMap = axisMap(og.map((r) => labelKey(r[lc] ?? "")), ng.map((r) => labelKey(r[lc] ?? "")));
    const nhr = rowMap[hr] ?? -1;
    const colMap = nhr < 0 ? new Array<number>(widthOf(og)).fill(-1)
        : axisMap(Array.from({ length: widthOf(og) }, (_, c) => labelKey(og[hr][c] ?? "")), Array.from({ length: widthOf(ng) }, (_, c) => labelKey(ng[nhr][c] ?? "")));
    const f = (c: TableCell | null): TableCell | null => {
        if (!c) return null;
        const r = rowMap[c[0]] ?? -1, k = colMap[c[1]] ?? -1;
        return r < 0 || k < 0 ? null : [r, k];
    };
    return tr ? (c) => swap(f(swap(c))) : f;
}

// A formula's value from the table as it is now; null when its cells have no numbers (left as typed then).
function evaluate(g: Grid, f: ChartFormula): number | null {
    const nums = f.refs.map((c) => looseNumber(at(g, c)));
    if (f.op === "sum") return nums.some((n) => n != null) ? nums.reduce<number>((s, n) => s + (n ?? 0), 0) : null;
    const [a, b] = nums;
    return a != null && b != null && b !== 0 ? (a / b) * 100 : null;
}

// Rewrites the formula cells whose mapped cells changed (`changed`: cell keys).
function recompute(g: Grid, formulas: ChartFormula[] | undefined, changed: Set<string>) {
    for (const f of formulas ?? []) {
        if (!f.refs.some((r) => changed.has(cellKey(r)))) continue;
        const v = evaluate(g, f);
        if (v == null) continue;
        put(g, f.cell, formatLike(v, f.sample, parse(f.sample)?.decimals ?? 0));
    }
}

const clone = (g: Grid): Grid => g.map((r) => [...r]);

/**
 * The officer saved the table (`newRows`): mapped cells that changed go into the chart (numbers, category and series
 * names), categories / series whose cells were deleted leave the chart, and formula cells are recomputed (a formula
 * cell the officer typed a number into that no longer fits is kept as typed and stops being a formula).
 * Null when no mapped cell is left (the link ends; the chart keeps its data).
 */
export function tableEditToChart(chart: ChartData, oldRows: Grid, newRows: Grid, map: ChartMap): { data: ChartData; rows: Grid; map: ChartMap; keptSeries: number[] } | null {
    const move = cellMove(map, oldRows, newRows);
    const nm = mapCells({ ...map, formulas: undefined }, move);
    const g = clone(newRows);
    // categories / series that are gone from the table
    const keepCat = chart.categories.map((_, i) => !(map.categories[i] && !nm.categories[i]) && !(map.values.some((r) => r[i]) && !nm.values.some((r) => r[i])));
    const keepSer = chart.series.map((_, j) => !(map.series[j] && !nm.series[j]) && !(map.values[j]?.some((c) => c) && !nm.values[j]?.some((c) => c)));
    const changed = new Set<string>();
    const series = chart.series.map((s, j) => {
        const name = nm.series[j] && at(g, nm.series[j]).trim() !== at(oldRows, map.series[j]).trim() ? at(g, nm.series[j]).trim() || s.name : s.name;
        const values = s.values.map((v, i) => {
            const nc = nm.values[j]?.[i], oc = map.values[j]?.[i];
            if (!nc || at(g, nc) === at(oldRows, oc)) return v;
            changed.add(cellKey(nc));
            return looseNumber(at(g, nc));
        });
        return { name, values };
    });
    const categories = chart.categories.map((c, i) => (nm.categories[i] && at(g, nm.categories[i]).trim() !== at(oldRows, map.categories[i]).trim() ? at(g, nm.categories[i]).trim() || c : c));
    // formula cells the officer changed: kept as typed; still a formula only if the typed number fits it
    const formulas = (map.formulas ?? []).flatMap((f): ChartFormula[] => {
        const cell = move(f.cell), refs = f.refs.map(move);
        if (!cell || refs.some((r) => !r)) return [];
        const moved: ChartFormula = { ...f, cell, refs: refs as TableCell[] };
        const typed = at(g, cell);
        if (typed === at(oldRows, f.cell)) return [moved];
        const v = evaluate(g, moved), x = parse(typed);
        return v != null && !!x && near(x, v) ? [moved] : [];
    });
    recompute(g, formulas, changed);
    const ci = categories.map((_, i) => i).filter((i) => keepCat[i]);
    const sj = series.map((_, j) => j).filter((j) => keepSer[j]);
    const out: ChartMap = {
        orientation: nm.orientation,
        categories: ci.map((i) => nm.categories[i]),
        series: sj.map((j) => nm.series[j]),
        values: sj.map((j) => ci.map((i) => nm.values[j]?.[i] ?? null)),
        ...(formulas.length ? { formulas } : {}),
    };
    if (!out.values.flat().some((c) => c)) return null;
    return { data: { categories: ci.map((i) => categories[i]), series: sj.map((j) => ({ name: series[j].name, values: ci.map((i) => series[j].values[i]) })) }, rows: g, map: out, keptSeries: sj };
}

// Index of each new item in the old list: same count -> same position, else by label (-1: new).
function indexMap(oldLabels: string[], newLabels: string[]): number[] {
    if (oldLabels.length === newLabels.length) return newLabels.map((_, i) => i);
    const keys = oldLabels.map(labelKey);
    return newLabels.map((l) => {
        const k = labelKey(l);
        return k && keys.filter((x) => x === k).length === 1 ? keys.indexOf(k) : -1;
    });
}

/**
 * New chart data (the chart's data editor) written into a mapped table: only the mapped cells whose value or label
 * changed, formatted like the cells around them; formula cells recomputed; every other cell untouched. A new
 * category or series is placed where the table already has a row / column with its label, else it stays chart-only.
 */
export function chartDataToTable(rows: Grid, map: ChartMap, old: ChartData, data: ChartData): { rows: Grid; map: ChartMap } {
    const g = clone(rows);
    const tr = map.orientation === "cols";
    const ci = indexMap(old.categories, data.categories), sj = indexMap(old.series.map((s) => s.name), data.series.map((s) => s.name));
    // where a new label sits: a category in the header line, a series in the label line
    const findLabel = (label: string, line: "cat" | "ser"): TableCell | null => {
        const k = labelKey(label);
        const ref = line === "cat" ? map.categories.find((c) => c) : map.series.find((c) => c);
        if (!k || !ref) return null;
        const used = new Set((line === "cat" ? map.categories : map.series).filter((c): c is TableCell => !!c).map(cellKey));
        const fixed = line === "cat" ? (tr ? ref[1] : ref[0]) : (tr ? ref[0] : ref[1]);
        const n = line === "cat" ? (tr ? g.length : widthOf(g)) : (tr ? widthOf(g) : g.length);
        for (let i = 0; i < n; i++) {
            const c: TableCell = (line === "cat") !== tr ? [fixed, i] : [i, fixed];
            if (!used.has(cellKey(c)) && labelKey(at(g, c)) === k) return c;
        }
        return null;
    };
    const categories = data.categories.map((l, i) => (ci[i] >= 0 ? map.categories[ci[i]] : findLabel(l, "cat")));
    const series = data.series.map((s, j) => (sj[j] >= 0 ? map.series[sj[j]] : findLabel(s.name, "ser")));
    // the line (row, or column when transposed) of a series and the cross line of a category
    const serLine = (j: number) => {
        const c = series[j] ?? (sj[j] >= 0 ? map.values[sj[j]]?.find((x) => x) : null);
        return c ? (tr ? c[1] : c[0]) : null;
    };
    const catLine = (i: number) => {
        const c = categories[i] ?? (ci[i] >= 0 ? map.values.map((r) => r[ci[i]]).find((x) => x) : null);
        return c ? (tr ? c[0] : c[1]) : null;
    };
    const values = data.series.map((_, j) => data.categories.map((_, i): TableCell | null => {
        const known = sj[j] >= 0 && ci[i] >= 0 ? map.values[sj[j]]?.[ci[i]] : null;
        if (known) return known;
        const s = serLine(j), c = catLine(i);
        return s == null || c == null ? null : tr ? [c, s] : [s, c];
    }));
    const changed = new Set<string>();
    data.series.forEach((s, j) => {
        const sample = values[j].map((c) => at(rows, c)).find((t) => parse(t)) ?? values.flat().map((c) => at(rows, c)).find((t) => parse(t));
        s.values.forEach((v, i) => {
            const cell = values[j][i];
            if (!cell) return;
            const was = sj[j] >= 0 && ci[i] >= 0 ? old.series[sj[j]]?.values[ci[i]] : undefined;
            if (was !== undefined && (was ?? null) === (v ?? null)) return;
            const text = v == null ? "" : formatLike(v, parse(at(rows, cell)) ? at(rows, cell) : sample);
            if (text === at(g, cell)) return;
            put(g, cell, text);
            changed.add(cellKey(cell));
        });
        const sc = series[j];
        if (sc && sj[j] >= 0 && s.name !== old.series[sj[j]]?.name) put(g, sc, s.name);
    });
    data.categories.forEach((l, i) => {
        const c = categories[i];
        if (c && ci[i] >= 0 && l !== old.categories[ci[i]]) put(g, c, l);
    });
    recompute(g, map.formulas, changed);
    return { rows: g, map: { orientation: map.orientation, categories, series, values, ...(map.formulas?.length ? { formulas: map.formulas } : {}) } };
}

// The chart's series colours kept with their series when some series left the chart.
export const keepColours = (chart: Pick<ChartElement, "seriesColors">, kept: number[]) =>
    chart.seriesColors ? kept.map((j) => chart.seriesColors![j] ?? null) : undefined;
