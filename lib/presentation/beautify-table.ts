// Beautify of report tables (no AI): the "styled" table look (table-look.ts) and a strip of big-number KPI cards
// above the chart / table, its numbers copied from the slide's own table (never computed or rounded: the cell's number
// with thousands separators, as the chart shows it, kpiNumber). Cell text never changes; linked tables keep their link (only their look changes).
// Pure functions: used by Beautify, the tests and the PowerPoint fixture.
import { cellNumber } from "./chart-link";
import { tiedNames } from "./chart-style";
import { isFixed, isLogo } from "./beautify";
import { estimateTextHeight, fitFontSize, KPI_STRIP_SLOT, slotMap } from "./layout-variants";
import { newId, SLIDE_H, SLIDE_W, type Rect, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement } from "./model";
import { filledRows } from "./table-merge";
import { contextSense, isNotMetric, PERIOD, tableShape, valueSense, type TableLike } from "./table-look";
import { themed, type Theme } from "./themes";

const LEFT = 64, RIGHT = SLIDE_W - 64, TOP = 130, BOTTOM = SLIDE_H - 20;
const CARD_H = 112, CARD_GAP = 24, STRIP_GAP = 20;
export const KPI_SLOT = KPI_STRIP_SLOT;
const MAX_KPIS = 4;

const bottom = (r: Rect) => r.y + r.h;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < bottom(b) - 0.5 && b.y < bottom(a) - 0.5;
const tablesOf = (s: Slide) => s.elements.filter((e): e is TableElement => e.kind === "table" && !isFixed(e));
const hasKpis = (s: Slide) => s.elements.some((e) => e.slot?.startsWith(KPI_SLOT)) || [...slotMap(s).values()].includes("kpi");

// ---------------------------------------------------------------- styled table

// Every table of the slide (not locked ones, tables of one row) in the "styled" look. A chart's table with one series
// whose name has no direction ("Ton") takes the slide title's ("Monthly Feed Sale": higher is better) as `better`, the
// same rule as the chart highlight, so table, KPI cards and chart agree. The same slide object when nothing changes.
export function styleTables(slide: Slide): Slide {
    let changed = false;
    const elements = slide.elements.map((e) => {
        if (e.kind !== "table" || isFixed(e) || e.look === "styled" || e.rows.length < 2) return e;
        changed = true;
        const next: TableElement = { ...e, look: "styled" as const };
        const shape = tableShape(e);
        if (shape.series) {
            const series = filledRows(e.rows, e.merges).slice(e.headerRow ? 1 : 0).filter((r, i) => (e.headerRow ? i + 1 : i) !== shape.totalRow && !/target/i.test(r[0] ?? "") && r.slice(1).some((c) => cellNumber(c) != null));
            const sense = series.length === 1 && valueSense(series[0][0]) === "neutral" ? contextSense(series[0][0], slide.title, true) : "neutral";
            if (sense !== "neutral") next.better = sense;
        }
        return next;
    });
    return changed ? { ...slide, elements } : slide;
}

// ---------------------------------------------------------------- KPI numbers

// `value`: the number shown (kpiNumber of the cell), `r` / `c`: the cell it came from.
export type Kpi = { value: string; label: string; r: number; c: number };
const TIME = PERIOD;

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
// A KPI card's number: the cell's text with thousands separators in its whole part ("46300" -> "46,300", "১২৫০০" ->
// "১২,৫০০"), its decimals, digits (Bangla stay Bangla), sign and unit as they are ("1.53", "95.50%"). Text that is
// not one plain number (already grouped, a date, a range) is kept as it is; `plain` (a year, an id) keeps it too.
export function kpiNumber(text: string, plain = false): string {
    const s = text.trim();
    const m = /^([^\d০-৯]*?)([\d০-৯]+)((?:\.[\d০-৯]+)?)([^\d০-৯,.]*)$/.exec(s);
    if (plain || !m || m[2].length < 4) return s;
    const [, pre, int, frac, post] = m;
    const bangla = /[০-৯]/.test(int);
    const ascii = bangla ? [...int].map((ch) => String(Math.max(0, BN_DIGITS.indexOf(ch)))).join("") : int;
    const grouped = ascii.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return pre + (bangla ? grouped.replace(/\d/g, (d) => BN_DIGITS[Number(d)]) : grouped) + frac + post;
}
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(\s*[-']?\s*\d{2,4})?$/i;

// The numbers a KPI strip shows, copied from the table (max 4, at least 2 or none):
// - a chart's table (a series per row): each series' Total column, its latest month (or, when the categories are not
//   months, its highest category), the target of that month, then the highest / lowest month;
// - a record table: the Total row's numbers; else, when its rows are periods (months, dates), the latest one's (label:
//   column header and row name); a list of farmers without a Total row has none. Columns with a known meaning (FCR,
//   survival, EPI...) come first; serial number, id, phone, age, days, date, year, house and capacity columns are left
//   out (table-look.ts isNotMetric).
export function pickKpis(t: TableLike): Kpi[] {
    if (!t.headerRow || t.rows.length < 2) return [];
    const shape = tableShape(t);
    const rows = filledRows(t.rows, t.merges);
    const raw = t.rows;
    const head = rows[0] ?? [];
    const nCols = Math.max(0, ...rows.map((r) => r.length));
    const num = (r: number, c: number) => cellNumber(raw[r]?.[c] ?? "");
    const cell = (r: number, c: number) => (raw[r]?.[c] ?? "").trim();
    const out: Kpi[] = [];
    // a year / id column or row (never picked, but a series named "Year") keeps its digits as they are
    const plain = (r: number, c: number) => isNotMetric(head[c]) || isNotMetric(rows[r]?.[0]);
    const push = (r: number, c: number, label: string) => {
        if (out.length >= MAX_KPIS || num(r, c) == null || out.some((k) => k.r === r && k.c === c)) return;
        out.push({ value: kpiNumber(cell(r, c), plain(r, c)), label: label.replace(/\s+/g, " ").trim(), r, c });
    };
    const body = rows.map((_, i) => i).filter((r) => r > 0 && r !== shape.totalRow);
    if (shape.series) {
        const cats = Array.from({ length: nCols }, (_, c) => c).filter((c) => c > 0 && c !== shape.totalCol);
        const months = cats.length > 0 && cats.every((c) => !cell(0, c) || MONTH.test(cell(0, c)));
        const named = body.filter((r) => cats.some((c) => num(r, c) != null) && !isNotMetric(rows[r][0]));
        const primary = named.filter((r) => !/target/i.test(rows[r][0] ?? ""));
        const targets = named.filter((r) => /target/i.test(rows[r][0] ?? ""));
        const name = (r: number) => (rows[r][0] ?? "").trim() || "Value";
        const valued = (r: number) => cats.filter((c) => num(r, c) != null);
        // a series' direction: its name, else the one stored with the styled look (styleTables)
        const senseOf = (r: number) => (valueSense(name(r)) === "neutral" && t.better ? t.better : valueSense(name(r)));
        if (shape.totalCol != null) for (const r of primary) push(r, shape.totalCol, /^total\b/i.test(name(r)) ? name(r) : `Total ${name(r)}`);
        for (const r of primary) {
            const cs = valued(r);
            if (!cs.length) continue;
            if (months) push(r, cs[cs.length - 1], `${name(r)} · ${cell(0, cs[cs.length - 1])} (latest)`);
            else {
                // not months: the best category when the direction is known (lowest FCR), else the highest
                const low = senseOf(r) === "lower";
                const c = cs.reduce((a, b) => ((low ? num(r, b)! < num(r, a)! : num(r, b)! > num(r, a)!) ? b : a));
                push(r, c, `${name(r)} · ${cell(0, c)} (${senseOf(r) === "neutral" ? "highest" : "best"})`);
            }
        }
        if (months && primary.length) {
            const lastC = valued(primary[0]).at(-1);
            if (lastC != null) for (const r of targets) push(r, lastC, `${name(r)} · ${cell(0, lastC)}`);
        }
        for (const r of primary) {
            const cs = valued(r);
            if (cs.length < 2) continue;
            const hi = cs.reduce((a, b) => (num(r, b)! > num(r, a)! ? b : a)), lo = cs.reduce((a, b) => (num(r, b)! < num(r, a)! ? b : a));
            if (num(r, hi) === num(r, lo)) continue;
            const sense = senseOf(r);
            const order = sense === "lower" ? [lo, hi] : [hi, lo];
            // best / worst only when the direction is known (table-look.ts valueSense); else highest / lowest
            const good = sense === "lower" ? lo : hi;
            const word = (c: number) => (sense === "neutral" ? (c === hi ? "highest" : "lowest") : c === good ? "best" : "worst");
            for (const c of order) {
                // a value tied over several months names them all ("Sep–Dec"), and one already on a card (the latest
                // month) is not shown twice
                const tied = cs.filter((x) => num(r, x) === num(r, c));
                const same = out.find((k) => k.r === r && num(k.r, k.c) === num(r, c));
                if (same) {
                    // the latest month is also the best: "FCR · Nov (latest, best)"
                    if (tied.includes(same.c)) same.label = same.label.replace(/\(latest\)$/, `(latest, ${word(c)})`);
                    continue;
                }
                const when = tiedNames(head, tied) || `${cell(0, tied[0])} +${tied.length - 1}`;
                push(r, tied[tied.length - 1], `${name(r)} · ${when} (${word(c)})`);
            }
        }
    } else {
        // columns whose meaning is known (FCR, survival, EPI...) first, then the others, in table order
        const cols = Array.from({ length: nCols }, (_, c) => c).filter((c) => !(c === 0 && shape.labelCol) && !isNotMetric(head[c]) && (head[c] ?? "").trim() !== "")
            .sort((a, b) => Number(valueSense(head[a]) === "neutral") - Number(valueSense(head[b]) === "neutral") || a - b);
        if (shape.totalRow != null) {
            for (const c of cols) push(shape.totalRow, c, head[c]);
        } else if (shape.labelCol && body.some((r) => TIME.test((rows[r][0] ?? "").trim()))) {
            // the latest period of a month-by-month table (a list of farmers has no "latest" row)
            const last = [...body].reverse().find((r) => cols.some((c) => num(r, c) != null));
            const rowName = last != null && shape.labelCol ? (rows[last][0] ?? "").trim() : "";
            if (last != null) for (const c of cols) push(last, c, rowName ? `${head[c]} · ${rowName}` : head[c]);
        }
    }
    return out.length >= 2 ? out : [];
}

// ---------------------------------------------------------------- KPI strip

// The table the KPIs come from: the chart's linked table, else the slide's "table" slot, else the biggest table.
function sourceTable(slide: Slide): TableElement | undefined {
    const tables = tablesOf(slide);
    const slots = slotMap(slide);
    return tables.find((t) => t.linkedChartId) ?? tables.find((t) => slots.get(t.id) === "table") ?? [...tables].sort((a, b) => b.w * b.h - a.w * a.h)[0];
}

const VALUE_Y = 6, VALUE_H = 52, LABEL_Y = 58;
const LABEL_SIZE = 13, LABEL_MIN = 12;
const textW = (cardW: number) => cardW - 48;
// "Our Price · Dec (latest, highest)" -> "Our Price\nDec · latest, highest": the series name on its own line.
const twoLines = (label: string) => {
    const m = /^(.+?) · (.+?)(?: \((.+)\))?$/.exec(label);
    return m ? `${m[1]}\n${m[2]}${m[3] ? ` · ${m[3]}` : ""}` : label;
};
// The strip's text: ONE label size and ONE number size for every card (the longest label / number decides), at least
// 12 pt for the labels. When a label does not fit one line at that size, every label with a "·" puts its series name
// on a line of its own (same layout across the strip).
export function stripText(kpis: Kpi[], cardW: number): { labels: string[]; labelSize: number; valueSize: number } {
    const w = textW(cardW), h = CARD_H - LABEL_Y - 4;
    const fits = (t: string, size: number) => estimateTextHeight(t, w, size) <= h;
    const oneLine = (t: string, size: number) => estimateTextHeight(t, w, size) <= estimateTextHeight("x", w, size);
    let labels = kpis.map((k) => k.label);
    if (!labels.every((t) => oneLine(t, LABEL_MIN))) labels = labels.map(twoLines);
    let labelSize = LABEL_SIZE;
    while (labelSize > LABEL_MIN && !labels.every((t) => fits(t, labelSize))) labelSize--;
    // still too long at 12 pt (a very long series name): all labels smaller together, never below 10
    while (labelSize > 10 && !labels.every((t) => fits(t, labelSize))) labelSize--;
    const valueSize = Math.min(...kpis.map((k) => fitFontSize(k.value, w, VALUE_H, 28, 16)));
    return { labels, labelSize, valueSize };
}

function cardElements(k: Kpi, label: string, labelSize: number, valueSize: number, r: Rect, z: number, theme: Theme): SlideElement[] {
    const id = () => newId();
    const card: ShapeElement = { id: id(), kind: "shape", shape: "roundRect", ...r, rotation: 0, z, slot: `${KPI_SLOT}:card`, style: { radius: 16, ...themed(theme, { fill: "cardFill", borderColor: "cardBorder" }) } };
    const bar: ShapeElement = { id: id(), kind: "shape", shape: "roundRect", x: r.x + 18, y: r.y + 22, w: 6, h: r.h - 44, rotation: 0, z: z + 1, slot: `${KPI_SLOT}:bar`, style: { radius: 3, ...themed(theme, { fill: "accent" }) } };
    const tx = r.x + 34, tw = textW(r.w);
    const value: TextElement = {
        id: id(), kind: "text", text: k.value, x: tx, y: r.y + VALUE_Y, w: tw, h: VALUE_H, rotation: 0, z: z + 2, slot: `${KPI_SLOT}:value`,
        style: { fontSize: valueSize, bold: true, font: "title", ...themed(theme, { color: "titleColor" }) },
    };
    const text: TextElement = {
        id: id(), kind: "text", text: label, x: tx, y: r.y + LABEL_Y, w: tw, h: r.h - LABEL_Y - 4, rotation: 0, z: z + 2, slot: `${KPI_SLOT}:label`,
        style: { fontSize: labelSize, ...themed(theme, { color: "mutedColor" }) },
    };
    return [card, bar, value, text];
}

// Moves content down / shrinks it vertically: [from, to] maps onto [ny, ny + (to - from) * k]. Text sizes refit.
function squeeze(e: SlideElement, from: number, ny: number, k: number): SlideElement {
    const y = Math.round(ny + (e.y - from) * k), h = Math.max(20, Math.round(e.h * k));
    if (e.kind === "text") {
        const size = e.style.fontSize ?? 18;
        return { ...e, y, h, style: { ...e.style, fontSize: fitFontSize(e.text, e.w, h, size, Math.min(10, size)) } };
    }
    return { ...e, y, h } as SlideElement;
}

// `kpiStrip`: 2-4 big-number cards (rounded card, accent bar, the number, a small label) across the top of the content
// of a chart + table (or table) slide, the numbers copied from its table (pickKpis). The chart (and anything else
// above the table) moves down and gets shorter to make room; when that would squash it, all the content below the
// strip shrinks together. Title, logo and locked elements never move; nothing overlaps; everything stays inside the
// slide. Null when it does not apply: no table, too few numbers, KPI cards already there (or the "Target Achieved"
// KPI), or no room.
export function kpiStrip(slide: Slide, theme: Theme): Slide | null {
    if (slide.type !== "chartTable" && slide.type !== "table") return null;
    if (hasKpis(slide)) return null;
    const table = sourceTable(slide);
    if (!table) return null;
    const kpis = pickKpis(table);
    if (!kpis.length) return null;

    // header band: title, logo, a subtitle line just under the title
    const inHeader = (e: SlideElement) => (e.y < 120 && bottom(e) <= 140) || (e.slot === "subtitle" && e.y < 150);
    const header = slide.elements.filter((e) => isLogo(e) || inHeader(e));
    const content = slide.elements.filter((e) => !header.includes(e));
    if (!content.length || content.some((e) => isFixed(e) || e.rotation)) return null;
    const stripTop = Math.max(TOP, ...header.filter((e) => e.x < RIGHT && e.x + e.w > LEFT).map((e) => Math.ceil(bottom(e) + 6)));
    const newTop = stripTop + CARD_H + STRIP_GAP;
    const oldTop = Math.min(...content.map((e) => e.y));
    const end = Math.min(SLIDE_H - 4, Math.max(BOTTOM, ...content.map(bottom)));

    let moved: SlideElement[] | null = null;
    // 1. Only what is above the lowest table moves (the table keeps its place and size).
    const low = [...tablesOf(slide)].filter((t) => content.includes(t)).sort((a, b) => b.y - a.y)[0];
    if (low) {
        const above = content.filter((e) => bottom(e) <= low.y + 1);
        const rest = content.filter((e) => !above.includes(e));
        if (above.length && rest.every((e) => e.y >= low.y - 1)) {
            const aboveBottom = Math.max(...above.map(bottom));
            const gap = Math.max(16, Math.min(24, low.y - aboveBottom));
            const k = (low.y - gap - newTop) / (aboveBottom - oldTop);
            const fits = above.every((e) => e.kind !== "chart" || e.h * k >= 180);
            if (k > 0 && k <= 1 && fits) moved = content.map((e) => (above.includes(e) ? squeeze(e, oldTop, newTop, k) : e));
        }
    }
    // 2. Everything below the strip shrinks together (table rows stay readable).
    if (!moved) {
        const k = (end - newTop) / (end - oldTop);
        const readable = content.every((e) => e.kind !== "table" || (e.h * k) / Math.max(1, e.rows.length) >= 24);
        const chartOk = content.every((e) => e.kind !== "chart" || e.h * k >= 160);
        if (!(k > 0.5 && k <= 1) || !readable || !chartOk) return null;
        moved = content.map((e) => squeeze(e, oldTop, newTop, k));
    }

    const n = kpis.length;
    const cw = (RIGHT - LEFT - (n - 1) * CARD_GAP) / n;
    let z = Math.max(0, ...slide.elements.map((e) => e.z)) + 1;
    const cards: SlideElement[] = [];
    const text = stripText(kpis, Math.round(cw));
    kpis.forEach((k, i) => {
        cards.push(...cardElements(k, text.labels[i], text.labelSize, text.valueSize, { x: Math.round(LEFT + i * (cw + CARD_GAP)), y: stripTop, w: Math.round(cw), h: CARD_H }, z, theme));
        z += 3;
    });
    const strip: Rect = { x: LEFT, y: stripTop, w: RIGHT - LEFT, h: CARD_H };
    const kept = slide.elements.map((e) => moved!.find((m) => m.id === e.id) ?? e);
    if (kept.some((e) => overlaps(e, strip))) return null;
    return { ...slide, elements: [...kept, ...cards] };
}

// ---------------------------------------------------------------- options for Beautify

export type TableBeautifyOption = { key: "styledTable" | "kpiCards"; name: string; detail: string; slide: Slide };

// One line for the review: what the styled look marks on this table (best / worst only when a column's direction is known).
function styledDetail(slide: Slide): string {
    const shapes = tablesOf(slide).map(tableShape);
    const kinds = new Set(shapes.flatMap((t) => t.extremes.map((x) => x.kind)));
    const totals = shapes.some((t) => t.totalRow != null || t.totalCol != null);
    const marks = kinds.has("best") || kinds.has("worst") ? ", best / worst marked" : kinds.size ? ", highest / lowest marked" : totals ? ", totals in bold" : "";
    return `Table: coloured header, ${marks ? "bands" : "banded rows"}${marks}`;
}

// The table designs Beautify can offer for a slide (each one visibly different from it), or [] when the slide has no
// table: "Styled table" (when its tables are not styled yet) and "KPI cards + styled table" (when kpiStrip applies).
export function tableBeautifyOptions(slide: Slide, theme: Theme): TableBeautifyOption[] {
    if (!tablesOf(slide).length) return [];
    const out: TableBeautifyOption[] = [];
    const styled = styleTables(slide);
    if (styled !== slide) out.push({ key: "styledTable", name: "Styled table", detail: styledDetail(styled), slide: styled });
    const kpi = kpiStrip(styled, theme);
    if (kpi) {
        const n = kpi.elements.filter((e) => e.slot === `${KPI_SLOT}:card`).length;
        const where = kpi.elements.some((e) => e.kind === "chart") ? "above the chart" : "above the table";
        out.push({ key: "kpiCards", name: styled !== slide ? "KPI cards + styled table" : "KPI cards", detail: `${n} big-number cards from the table ${where}`, slide: kpi });
    }
    return out;
}
