// "Update from my data" on month-by-month report slides (Jan..Dec columns or rows): only the deck's own month takes
// the fresh value; every other month keeps what the slide shows (what the officer presented or corrected earlier).
// Snapshot reports (farmer lists of the current month) are replaced whole. Pure functions on slides.
import { applyChartData, cellNumber, TOTAL_HEADER } from "./chart-link";
import { fitFontSize } from "./layout-variants";
import { monthCardParts, monthCards, withMonthCardValue } from "./layouts";
import type { ChartElement, ChartSeries, Slide, TableElement, TextElement } from "./model";
import { monthOfWord } from "./month-label";

// Reports whose slides hold one value per month of the year. Every other report is a snapshot of the deck month.
export const MONTH_WISE_SOURCES = ["docByMonth", "feedByMonth", "fcrByMonth", "priceSummary", "farmVisit", "annualPerformance", "problemsByMonth"] as const;
export const isMonthWise = (source: string) => (MONTH_WISE_SOURCES as readonly string[]).includes(source);

export type MonthDiff = { month: string; count: number };   // month "YYYY-MM": values the data now shows differently
export type MonthMerge = {
    merged: Slide[];        // deck month fresh, other months as on the slide
    all: Slide[];           // every month fresh (the old behaviour)
    differs: MonthDiff[];   // other months where the slide and the data disagree
    restructured: boolean;  // the old slide's table could not be matched (changed by the officer): merged is the fresh set
};

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BANGLA = [["জানুয়ারি"], ["ফেব্রুয়ারি"], ["মার্চ"], ["এপ্রিল"], ["মে"], ["জুন"], ["জুলাই"], ["আগস্ট", "আগষ্ট"], ["সেপ্টেম্বর"], ["অক্টোবর"], ["নভেম্বর"], ["ডিসেম্বর"]];
const bn = (s: string) => s.normalize("NFC").replace(/ী/g, "ি").replace(/\s+/g, "");
const BANGLA_N = BANGLA.map((names) => names.map(bn));

// The month (0-11) a table header or row label names: "Jan", "January", "Sept", "Nov-26", "November 2026", "জানুয়ারি".
// Null for anything else ("Total", "Actual", "").
export function monthIndexOf(label: string): number | null {
    const t = (label ?? "").trim();
    if (!t) return null;
    const word = /^[A-Za-z]+/.exec(t)?.[0];
    if (word) {
        // the whole label must be the month and maybe a year ("Nov-26", "Nov 2026", "Nov'26")
        if (!/^[A-Za-z]+\.?(\s*[-'’,/]?\s*\d{2,4})?$/.test(t)) return null;
        return monthOfWord(word)?.month ?? null;
    }
    const b = bn(t).replace(/[-'’,/]?[\d০-৯]{2,4}$/, "");
    const i = BANGLA_N.findIndex((names) => names.includes(b));
    return i >= 0 ? i : null;
}

const norm = (v: string) => (v ?? "").toLowerCase().replace(/[^a-z0-9ঀ-৿]/g, "");
const isTotalLabel = (v: string) => ["total", "average", "avg", "মোট", "গড়"].includes(norm(v)) || norm(v) === norm(TOTAL_HEADER);
const sameNumber = (a: number | null, b: number | null) => (a == null || b == null ? (a ?? null) === (b ?? null) : Math.abs(a - b) < 1e-6);
const sameCell = (a: string, b: string) => {
    const x = (a ?? "").trim(), y = (b ?? "").trim();
    if (x === y) return true;
    const nx = cellNumber(x), ny = cellNumber(y);
    return nx != null && ny != null && sameNumber(nx, ny);
};
const monthKey = (year: string, i: number) => `${year}-${String(i + 1).padStart(2, "0")}`;
const isTargetSeries = (name: string) => /target|লক্ষ্য/i.test(name);

type Grid = { months: number[]; series: { name: string; values: (number | null)[] }[] };   // values[k] for months[k]

// Month columns (or rows) of a table: the header row (or first column) names the months, every other row (column)
// is a series named by its first cell. Total/average rows and columns are left out. Null when not month-by-month.
function gridOfRows(rows: string[][]): Grid | null {
    if (rows.length < 2) return null;
    const head = rows[0];
    const cols = head.map((h, c) => ({ c, h })).slice(1).filter(({ h }) => !isTotalLabel(h));
    if (!cols.length) return null;
    const months = cols.map(({ h }) => monthIndexOf(h));
    if (months.some((m) => m == null) || new Set(months).size !== months.length) return null;
    const series = rows.slice(1)
        .filter((r) => !isTotalLabel(r[0] ?? "") && (r[0]?.trim() || r.slice(1).some((v) => v?.trim())))
        .map((r) => ({ name: (r[0] ?? "").trim(), values: cols.map(({ c }) => cellNumber(r[c] ?? "")) }));
    return { months: months as number[], series };
}
const transpose = (rows: string[][]) => {
    const w = Math.max(0, ...rows.map((r) => r.length));
    return Array.from({ length: w }, (_, c) => rows.map((r) => r[c] ?? ""));
};
function gridOfTable(t: TableElement): Grid | null {
    return gridOfRows(t.rows) ?? gridOfRows(transpose(t.rows));
}
function gridOfChart(c: ChartElement): Grid | null {
    const months = c.categories.map(monthIndexOf);
    if (!months.length || months.some((m) => m == null) || new Set(months).size !== months.length) return null;
    return { months: months as number[], series: c.series.map((s) => ({ name: s.name, values: c.categories.map((_, i) => s.values[i] ?? null) })) };
}
// What the old slides show, month by month: the first chart with month categories, else the first month table.
function oldGrid(old: Slide[]): Grid | null {
    for (const s of old) for (const e of s.elements) if (e.kind === "chart") { const g = gridOfChart(e); if (g) return g; }
    for (const s of old) for (const e of s.elements) if (e.kind === "table") { const g = gridOfTable(e); if (g) return g; }
    return null;
}

type Counts = Map<number, number>;
const bump = (c: Counts, m: number, n = 1) => c.set(m, (c.get(m) ?? 0) + n);

// Chart (and its linked table) of month values: deck month fresh; other months from `grid`; a target series also
// takes later months fresh (targets carry forward). Null when the old grid does not match.
function mergeChartSlide(fresh: Slide, grid: Grid, deckMonth: number, counts: Counts): Slide | null {
    const chart = fresh.elements.find((e): e is ChartElement => e.kind === "chart");
    if (!chart) return null;
    const fg = gridOfChart(chart);
    if (!fg) return null;
    if (!fg.months.every((m) => grid.months.includes(m))) return null;
    const series: ChartSeries[] = [];
    for (const s of chart.series) {
        const o = grid.series.find((x) => norm(x.name) === norm(s.name)) ?? (chart.series.length === 1 && grid.series.length === 1 ? grid.series[0] : undefined);
        if (!o) return null;
        const values = chart.categories.map((_, i) => {
            const m = fg.months[i];
            const f = s.values[i] ?? null;
            if (m === deckMonth || (m > deckMonth && isTargetSeries(s.name))) return f;
            const v = o.values[grid.months.indexOf(m)] ?? null;
            if (!sameNumber(v, f)) bump(counts, m);
            return v;
        });
        series.push({ name: s.name, values });
    }
    return applyChartData(fresh, chart.id, { categories: chart.categories, series });
}

// Month rows of a table ("January | 1200 | ..."): header + month -> row. Null when no table has a month row or header.
function monthRows(slides: Slide[]): { head: string[]; rows: Map<number, string[]> } | null {
    let head: string[] | null = null;
    const rows = new Map<number, string[]>();
    for (const s of slides) for (const e of s.elements) {
        if (e.kind !== "table" || !e.rows.length) continue;
        const h = e.rows[0];
        if (head && h.map(norm).join("|") !== head.map(norm).join("|")) continue;
        if (!head) head = h;
        for (const r of e.rows.slice(1)) {
            const m = monthIndexOf(r[0] ?? "");
            if (m != null && !rows.has(m)) rows.set(m, r);
        }
    }
    return head ? { head, rows } : null;
}

// Table with one row per month (annual performance): deck month's row fresh, other months' rows as on the slide
// (columns matched by header). Months without a row stay out, as the generator leaves them out.
function mergeMonthRowTable(old: Slide[], fresh: Slide[], deckMonth: number, counts: Counts): Slide[] | null {
    const f = monthRows(fresh), o = monthRows(old);
    if (!f || !o) return null;
    const colOf = f.head.map((h) => o.head.findIndex((x) => norm(x) === norm(h)));
    if (colOf.some((c) => c < 0)) return null;
    const out: string[][] = [f.head];
    for (let m = 0; m < 12; m++) {
        const fr = f.rows.get(m);
        if (m === deckMonth) { if (fr) out.push(fr); continue; }
        const orow = o.rows.get(m);
        const kept = orow ? colOf.map((c, k) => (k === 0 ? (fr?.[0] ?? orow[0]) : orow[c] ?? "")) : null;
        const n = f.head.reduce((acc, _, k) => (k > 0 && !sameCell(kept?.[k] ?? "", fr?.[k] ?? "") ? acc + 1 : acc), 0);
        if (n) bump(counts, m, n);
        if (kept) out.push(kept);
    }
    const first = fresh[0];
    const table = first.elements.find((e): e is TableElement => e.kind === "table");
    if (!table) return null;
    // tableSlides' size for one page (12 months and the header always fit on one)
    return [{ ...first, elements: first.elements.map((e) => (e.id === table.id ? { ...table, rows: out, merges: undefined, h: Math.min(560, 38 * out.length) } : e)) }];
}

// "January: Gumboro, IB" lines (problems by month): month -> what follows the colon.
function monthLines(text: string): Map<number, string> {
    const out = new Map<number, string>();
    for (const line of text.split("\n")) {
        const m = /^\s*([^:]+?)\s*:\s*(.*)$/.exec(line);
        const k = m ? monthIndexOf(m[1]) : null;
        if (m && k != null && !out.has(k)) out.set(k, m[2].trim());
    }
    return out;
}
// The old slides' text per month: a "January: …" list in one text (older decks), or 12 month cards — one text
// per card ("January:" then the month's text), or a label text with the month's text just under it (imported).
const LABEL = /^\s*([^:\n]+?)\s*:\s*([\s\S]*)$/;
function oldMonthTexts(old: Slide[]): Map<number, string> | null {
    for (const s of old) for (const e of s.elements) {
        if (e.kind !== "text") continue;
        const l = monthLines(e.text);
        if (l.size === 12) return l;
    }
    const out = new Map<number, string>();
    for (const s of old) {
        const texts = s.elements.filter((e): e is TextElement => e.kind === "text");
        for (const t of texts) {
            const m = LABEL.exec(t.text);
            const k = m ? monthIndexOf(m[1]) : null;
            if (!m || k == null || out.has(k)) continue;
            let v = m[2].replace(/\s*\n\s*/g, " ").trim();
            if (!v) {
                const under = texts.find((u) => u !== t && !LABEL.test(u.text) && Math.abs(u.x - t.x) < 40 && u.y > t.y && u.y - t.y < 80);
                v = under ? under.text.replace(/\s*\n\s*/g, " ").trim() : "";
            }
            out.set(k, v);
        }
    }
    return out.size === 12 ? out : null;
}
function mergeMonthLines(old: Slide[], fresh: Slide[], deckMonth: number, counts: Counts): Slide[] | null {
    if (!fresh[0]) return null;
    const ol = oldMonthTexts(old);
    if (!ol) return null;
    // month cards (the standard slide): each card but the deck month's keeps the old text
    const cards = monthCards(fresh[0]);
    if (cards.length === 12) {
        const next = new Map<string, TextElement>();
        for (const c of cards) {
            const k = monthIndexOf(monthCardParts(c).label);
            if (k == null || k === deckMonth) continue;
            const v = ol.get(k) ?? "";
            if (v !== monthCardParts(c).value) bump(counts, k);
            next.set(c.id, withMonthCardValue(c, v));
        }
        return [{ ...fresh[0], elements: fresh[0].elements.map((e) => next.get(e.id) ?? e) }, ...fresh.slice(1)];
    }
    const fb = fresh[0].elements.find((e): e is TextElement => e.kind === "text" && e.slot === "body") ?? null;
    if (!fb) return null;
    const lines = fb.text.split("\n").map((line) => {
        const m = /^\s*([^:]+?)\s*:\s*(.*)$/.exec(line);
        const k = m ? monthIndexOf(m[1]) : null;
        if (!m || k == null || k === deckMonth) return line;
        const v = ol.get(k) ?? "";
        if (v !== m[2].trim()) bump(counts, k);
        return `${m[1]}: ${v}`;
    });
    const text = lines.join("\n");
    const style = { ...fb.style, fontSize: fitFontSize(text, fb.w, fb.h, 18, 11) };
    return [{ ...fresh[0], elements: fresh[0].elements.map((e) => (e.id === fb.id ? { ...fb, text, runs: undefined, style } : e)) }, ...fresh.slice(1)];
}

/**
 * Merges a fresh set of one report's slides (`fresh`, built for `month` "YYYY-MM") with the slides it replaces
 * (`old`, made for `oldMonth`, default the same month). Month-by-month reports: the deck month takes the fresh value,
 * every other month keeps the old slide's value (a target row also takes later months fresh); totals are recomputed
 * (linked charts and tables rewritten together). A new year, a snapshot report or no old slides: the fresh set.
 * When the old table cannot be matched (months or rows renamed, columns removed), the fresh set and `restructured`.
 */
export function monthMerge(source: string, old: Slide[], fresh: Slide[], month: string, oldMonth = month): MonthMerge {
    const plain: MonthMerge = { merged: fresh, all: fresh, differs: [], restructured: false };
    if (!isMonthWise(source) || !old.length || !fresh.length || oldMonth.slice(0, 4) !== month.slice(0, 4)) return plain;
    const deckMonth = Number(month.slice(5, 7)) - 1;
    const counts: Counts = new Map();
    let merged: Slide[] | null = null;
    if (source === "annualPerformance") merged = mergeMonthRowTable(old, fresh, deckMonth, counts);
    else if (source === "problemsByMonth") merged = mergeMonthLines(old, fresh, deckMonth, counts);
    else {
        const grid = oldGrid(old);
        const one = grid && fresh.length === 1 ? mergeChartSlide(fresh[0], grid, deckMonth, counts) : null;
        merged = one ? [one] : null;
    }
    if (!merged) return { ...plain, restructured: true };
    const year = month.slice(0, 4);
    const differs = [...counts.entries()].filter(([, n]) => n > 0).sort((a, b) => a[0] - b[0]).map(([m, count]) => ({ month: monthKey(year, m), count }));
    return { merged, all: fresh, differs, restructured: false };
}

// Several reports' differences as one list, by month.
export function sumDiffers(lists: MonthDiff[][]): MonthDiff[] {
    const m = new Map<string, number>();
    for (const l of lists) for (const d of l) m.set(d.month, (m.get(d.month) ?? 0) + d.count);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, count]) => ({ month, count }));
}

export const shortMonth = (month: string) => SHORT[Number(month.slice(5, 7)) - 1] ?? month;

// "Jan, Mar (5 values)" for the prompt.
export function differsText(differs: MonthDiff[]): string {
    const n = differs.reduce((a, d) => a + d.count, 0);
    return `${differs.map((d) => shortMonth(d.month)).join(", ")} (${n} value${n === 1 ? "" : "s"})`;
}
