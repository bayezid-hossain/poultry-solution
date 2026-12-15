// Beautify's table styling ("styled" look, TableElement.look). Nothing is stored per cell: the look is worked out
// from the cells every time the table is drawn (SlideCanvas) or exported (pptx.ts), so editing values, inserting or
// deleting rows, merging cells, a linked chart rewriting the table and theme switches all keep it right. Colours come
// from theme roles (and two semantic pairs, good / bad, picked for light or dark slides). Pure functions.
//
// The look: header row in the accent colour (accent2 when the theme's text on accent would be hard to read), banded
// body rows, horizontal rules only, a left-aligned label column, the highest and lowest value of each performance
// column (series tables of a chart: of each series row) highlighted (see tableShape: which ones), and a "Total" row / column in bold on a tint with a rule.
// Header words decide what is good: FCR, mortality, death, loss, cost -> lower is better; survival, EPI, weight,
// profit, sale, visits -> higher is better; anything else is just highest / lowest (neutral colours).
import { cellNumber, TOTAL_HEADER } from "./chart-link";
import type { TableElement } from "./model";
import { filledRows, mergesOf, visibleCells } from "./table-merge";
import { blend, contrastRatio, luminance, roleColor, type ColorRole, type Theme } from "./themes";

export type TableLook = "styled";
export type Extreme = "best" | "worst" | "high" | "low";
export type CellLook = {
    fill: string; color: string; bold: boolean; align: "left" | "center";
    ruleTop?: { color: string; pt: number };      // a stronger line above the cell (total row, under the header)
    extreme?: Extreme;
};

const LOWER_BETTER = /(fcr|mortal|death|\bdead\b|loss|\bcosts?\b)/i;
const HIGHER_BETTER = /(surviv|\bsurv\b|\bepi\b|weight|\bwt\b|profit|\bsales?\b|\bsold\b|visit|achiev|income|revenue)/i;
// Serial numbers, ids and phone numbers are numbers but not values.
const ID_COLUMN = /^(sl|sr|s\/?n|serial|no|#|id|mobile|phone|contact)(\.?\s*(no|number)?\.?)?$/i;
const TOTAL_LABEL = /^\s*((grand\s+)?total|মোট|সর্বমোট)\b/i;
export const isTotalLabel = (s: string | undefined) => TOTAL_LABEL.test(s ?? "") || /^\s*(মোট|সর্বমোট)/.test(s ?? "");
export const isIdHeader = (h: string | undefined) => ID_COLUMN.test((h ?? "").trim());
// Numbers that describe a row rather than measure a result: age, days, dates, years, house / shed numbers, capacity.
// Never highlighted and never on a KPI card (nor are ids).
const NOT_METRIC = /(^|[\s(/])(age|ages|date|dates|year|years|yr|house|shed|capacity|serial)([\s).:/]|$)|^days?\b|^(sl|sr)\b|বয়স|বয়স|তারিখ|^সাল$/i;
export const isNotMetric = (h: string | undefined) => isIdHeader(h) || NOT_METRIC.test((h ?? "").trim());
// A row / category label that is a period: a month name, a date or a year.
export const PERIOD = /^((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s*[-',]?\s*\d{2,4})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}(-\d{2})?|q[1-4]\b.*|(জানুয়ারি|জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর).*)$/i;
const isPeriods = (labels: string[]) => {
    const l = labels.map((x) => x.trim()).filter(Boolean);
    return l.length > 0 && l.filter((x) => PERIOD.test(x)).length / l.length >= 0.6;
};

// Which way is good for a header / series name: "lower" (FCR, mortality, deaths, loss, cost), "higher" (survival, EPI,
// weight, profit, sale / sold, visits) or "neutral" (price, chicks in, ton...: only highest / lowest, never best / worst).
// The ONE direction rule: the styled table, its KPI cards and the chart highlight (beautify-chart.ts) all use it.
export type ValueSense = "lower" | "higher" | "neutral";
export function valueSense(label: string | undefined): ValueSense {
    if (!label) return "neutral";
    if (LOWER_BETTER.test(label)) return "lower";
    if (HIGHER_BETTER.test(label)) return "higher";
    return "neutral";
}

// A series' direction: its own name, else (only when `single`: a chart / table with one series, or a series without
// a name) the slide title. The chart highlight (beautify-chart.ts betterOf) and the styled table (beautify-table.ts
// styleTables, stored as TableElement.better) both use it, so they always agree.
export function contextSense(name: string | undefined, title: string | undefined, single: boolean): ValueSense {
    const own = valueSense(name);
    return own !== "neutral" || !(single || !(name ?? "").trim()) ? own : valueSense(title);
}

export type TableLike = Pick<TableElement, "rows" | "merges" | "headerRow" | "linkedChartId" | "better"> & Partial<Pick<TableElement, "chartMap">>;

const width = (rows: string[][]) => Math.max(0, ...rows.map((r) => r.length));

export type TableShape = {
    series: boolean;              // a chart's table: categories across, one series per row (values compared along a row)
    totalRow: number | null;      // index of the "Total" row
    totalCol: number | null;      // index of a "Total" column (series tables)
    labelCol: boolean;            // the first column holds names, not values
    extremes: { r: number; c: number; kind: Extreme }[];
};

// What the look needs to know about a table: its orientation, total row / column and the cells to highlight.
export function tableShape(t: TableLike): TableShape {
    const rows = filledRows(t.rows, t.merges);
    const merges = mergesOf(t);
    const nCols = width(rows);
    const head = t.headerRow ? 0 : -1;
    const header = head === 0 ? rows[0] ?? [] : [];
    // a transposed imported table (chartMap "cols") runs its series down the columns: not a series table here
    const series = (!!t.linkedChartId && t.chartMap?.orientation !== "cols") || (t.headerRow && nCols >= 3 && !(header[0] ?? "").trim());
    let totalRow: number | null = null;
    for (let r = rows.length - 1; r > head; r--) if (isTotalLabel(rows[r]?.[0])) { totalRow = r; break; }
    const totalCol = t.headerRow && nCols > 2 && (header[nCols - 1] ?? "").trim().toLowerCase() === TOTAL_HEADER.toLowerCase() ? nCols - 1 : null;
    const body = rows.map((_, i) => i).filter((r) => r > head && r !== totalRow);
    const numericShare = (c: number) => {
        const cells = body.map((r) => (rows[r]?.[c] ?? "").trim()).filter(Boolean);
        return cells.length ? cells.filter((v) => cellNumber(v) != null).length / cells.length : 0;
    };
    const labelCol = nCols > 1 && (series || numericShare(0) < 0.6);
    // A covered cell of a merge shares its anchor's value: count each merge once (at its anchor).
    const covered = new Set<string>();
    for (const m of merges) for (let i = m.r; i < m.r + m.rowSpan; i++) for (let j = m.c; j < m.c + m.colSpan; j++) if (i !== m.r || j !== m.c) covered.add(`${i},${j}`);
    const extremes: TableShape["extremes"] = [];
    const mark = (cells: [number, number][], label: string, fallback?: ValueSense) => {
        const vals = cells.map(([r, c]) => ({ r, c, v: covered.has(`${r},${c}`) ? null : cellNumber(rows[r]?.[c] ?? "") })).filter((x): x is { r: number; c: number; v: number } => x.v != null);
        if (vals.length < 3) return;
        const hi = Math.max(...vals.map((x) => x.v)), lo = Math.min(...vals.map((x) => x.v));
        if (hi === lo) return;
        const own = valueSense(label);
        const sense = own === "neutral" && fallback ? fallback : own;
        const kindHi: Extreme = sense === "higher" ? "best" : sense === "lower" ? "worst" : "high";
        const kindLo: Extreme = sense === "higher" ? "worst" : sense === "lower" ? "best" : "low";
        for (const x of vals) if (x.v === hi) extremes.push({ r: x.r, c: x.c, kind: kindHi }); else if (x.v === lo) extremes.push({ r: x.r, c: x.c, kind: kindLo });
    };
    // Highest / lowest only mean something for a performance number: a column / series whose direction is known
    // (FCR, survival...), or any value compared over time (a chart's series across months, a month-by-month record).
    // A list of farmers with no known direction (DOC, age, stock bags) gets no marks; age, days, dates, years, house
    // numbers and ids never do.
    if (series) {
        const cols = Array.from({ length: nCols }, (_, c) => c).filter((c) => c > 0 && c !== totalCol);
        const overTime = !!t.linkedChartId || isPeriods(cols.map((c) => header[c] ?? ""));
        for (const r of body) {
            const name = rows[r]?.[0] ?? "";
            if (/target/i.test(name) || isNotMetric(name)) continue;          // targets are not results
            const sense = valueSense(name) === "neutral" && t.better ? t.better : valueSense(name);
            if (sense === "neutral" && !overTime) continue;
            mark(cols.map((c) => [r, c]), name, t.better);
        }
    } else {
        const overTime = labelCol && isPeriods(body.map((r) => rows[r]?.[0] ?? ""));
        for (let c = labelCol ? 1 : 0; c < nCols; c++) {
            const h = header[c] ?? "";
            if (c === totalCol || isNotMetric(h) || numericShare(c) < 0.6) continue;
            if (valueSense(h) === "neutral" && !overTime) continue;
            mark(body.map((r) => [r, c]), h);
        }
    }
    return { series, totalRow, totalCol, labelCol, extremes };
}

// Highlight colours (good / bad, and a neutral blue for "highest" when the column has no obvious good direction; the
// accent could be red or green and read as a verdict): soft fills with dark text on light slides, deep fills with
// light text on dark ones.
function semantic(theme: Theme) {
    const dark = luminance(theme.background) < 0.2;
    return dark
        ? { goodFill: "#1F4A34", goodText: "#A7F0C2", badFill: "#4D2624", badText: "#FFB8B0", highFill: "#1E3A5C", highText: "#C3DBFF" }
        : { goodFill: "#DDF3E4", goodText: "#14532D", badFill: "#FDE3E0", badText: "#A3231A", highFill: "#E1ECFB", highText: "#1E3A8A" };
}

// A role's colour, tints ("accent@38") mixed over the slide colour into a solid colour (PowerPoint table cells and
// the app then show the same thing).
function role(theme: Theme, r: ColorRole): string {
    const [token, alpha] = r.split("@");
    const base = roleColor(theme, token)!;
    return alpha ? blend(base, theme.background, parseInt(alpha, 16) / 255) : base;
}
// The header colour: the accent when the theme's text on it reads well, else accent2.
export const headerRole = (theme: Theme): ColorRole => (contrastRatio(theme.onAccent, theme.accent) >= 3.5 ? "accent" : "accent2");

// The look of every drawn cell ("r,c" of its top-left cell).
export function tableLook(t: TableLike, theme: Theme): Map<string, CellLook> {
    const shape = tableShape(t);
    const sem = semantic(theme);
    const nCols = width(t.rows);
    const ext = new Map(shape.extremes.map((x) => [`${x.r},${x.c}`, x.kind]));
    const out = new Map<string, CellLook>();
    const totalTint = role(theme, "tableHeaderFill@24");
    for (const cell of visibleCells(t.rows.length, nCols, mergesOf(t))) {
        const { r, c } = cell;
        const key = `${r},${c}`;
        const align = c === 0 && shape.labelCol ? "left" : "center";
        if (r === 0 && t.headerRow) {
            out.set(key, { fill: role(theme, headerRole(theme)), color: role(theme, "onAccent"), bold: true, align });
            continue;
        }
        const body = t.headerRow ? r - 1 : r;
        const look: CellLook = { fill: role(theme, body % 2 === 1 ? "tableStripe" : "tableRow"), color: role(theme, "bodyColor"), bold: c === 0 && shape.labelCol, align };
        const inTotal = r === shape.totalRow || (c === shape.totalCol && !(r === 0 && t.headerRow));
        if (inTotal) {
            look.fill = totalTint;
            look.bold = true;
        }
        if (r === shape.totalRow) look.ruleTop = { color: role(theme, "tableHeaderFill"), pt: 1.5 };
        const k = ext.get(key);
        if (k) {
            look.extreme = k;
            look.bold = true;
            if (k === "best") { look.fill = sem.goodFill; look.color = sem.goodText; }
            else if (k === "worst") { look.fill = sem.badFill; look.color = sem.badText; }
            else if (k === "high") { look.fill = sem.highFill; look.color = sem.highText; }
            else { look.fill = role(theme, "mutedColor@1C"); }
        }
        out.set(key, look);
    }
    return out;
}
