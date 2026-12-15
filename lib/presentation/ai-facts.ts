// Deck -> request payloads for the backend `ai.presentation` procedures. Pure functions.
// Only titles, numbers and slide text are sent; phone-number columns are removed here (privacy), and every
// string and array is capped to the backend's zod limits so a request is never rejected for its size.
import type { ChartElement, Deck, Slide, SlideElement, TableElement, TextElement } from "./model";
import { statRows } from "./generators";
import { listItems, monthCardLines } from "./layouts";
import { filledRows } from "./table-merge";

export type InsightSlide = {
    slideId: string;
    title: string;
    kind: "chart" | "table";
    categories?: string[];
    series?: { name: string; values: (number | null)[] }[];
    rows?: string[][];
};

export type DraftKind = "targets" | "workPlan" | "problemsByMonth" | "problemsSolution";
export type DraftSlide = { slideId: string; kind: DraftKind; text?: string; rows?: string[][] };
type ByMonth<T> = Record<string, T>;
export type DraftFacts = {
    month: string;
    thisMonth?: { docTarget: number | null; docIn: number | null };
    docVsTarget?: ByMonth<{ actual: number | null; target: number | null }>;
    fcrByMonth?: ByMonth<number>;
    survivalByMonth?: ByMonth<string>;
    avgPriceByMonth?: ByMonth<number>;
    ourPriceByMonth?: ByMonth<number>;
    feedTonByMonth?: ByMonth<number>;
};
export type DraftPayload = { facts: DraftFacts; slides: DraftSlide[] };

export type RewriteInput = { text: string } | { rows: string[][]; cols: number[] };

// Automatic slides that carry the deck's numbers. Any other slide with a chart counts as a data slide too.
export const DATA_SOURCES = ["docByMonth", "targetVsAchievement", "areaVolume", "productionRecord", "annualPerformance", "feedByMonth", "fcrByMonth", "priceSummary"];

// Backend caps (trpc/routers/ai-presentation.ts)
const CAP = {
    slides: 20, title: 200, categories: 40, category: 40, series: 8, seriesName: 60, values: 40,
    rows: 16, cols: 12, cell: 120,
    draftText: 3000, draftRows: 30, draftCols: 4, draftCell: 300,
    rewriteText: 3000, rewriteRows: 31, rewriteCols: 12, rewriteCell: 200,
    facts: 8000,
};

const PHONE_HEADER = /mobile|phone|ফোন|মোবাইল|contact\s*no/i;

const capRows = (rows: string[][], maxRows: number, maxCols: number, maxCell: number) =>
    rows.slice(0, maxRows).map((r) => r.slice(0, maxCols).map((c) => String(c ?? "").slice(0, maxCell)));

// Indices of the columns that are not phone numbers (judged by the first row, the header).
function keptColumns(rows: string[][]): number[] {
    const width = Math.max(0, ...rows.map((r) => r.length));
    const head = rows[0] ?? [];
    return Array.from({ length: width }, (_, i) => i).filter((i) => !PHONE_HEADER.test(head[i] ?? ""));
}

// Columns of a draft table that are sent (and mapped back by applyDraft): phone columns dropped, first 4.
export const draftColumns = (rows: string[][]): number[] => keptColumns(rows).slice(0, CAP.draftCols);

// Removes columns whose header looks like a phone number column (Mobile, Phone, ফোন).
export function stripPhoneColumns(rows: string[][]): string[][] {
    const keep = keptColumns(rows);
    return rows.map((r) => keep.map((i) => r[i] ?? ""));
}

const isVisible = (s: Slide) => !s.hidden;
const cleanTitle = (s: Slide) => (s.title ?? "").replace(/\s*\(continued\)\s*$/i, "").trim();
const area = (e: SlideElement) => e.w * e.h;
const largest = <T extends SlideElement>(els: T[]): T | undefined => [...els].sort((a, b) => area(b) - area(a))[0];
const chartOf = (s: Slide) => largest(s.elements.filter((e): e is ChartElement => e.kind === "chart"));
const tableOf = (s: Slide) => largest(s.elements.filter((e): e is TableElement => e.kind === "table"));
// The slide's body text: the largest text element that is not the title and not an AI panel.
export function bodyTextOf(s: Slide): TextElement | undefined {
    return largest(s.elements.filter((e): e is TextElement => e.kind === "text" && e.text !== s.title && !e.aiRole));
}
const isDataSlide = (s: Slide) => (!!s.source && DATA_SOURCES.includes(s.source)) || s.elements.some((e) => e.kind === "chart");

// "Label: value" lines of a text slide (area volume) as two-column rows.
const textRows = (t: string): string[][] =>
    t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
        const i = l.indexOf(":");
        return i < 0 ? [l] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    });

function chartPayload(slideId: string, title: string, c: ChartElement): InsightSlide {
    return {
        slideId, title, kind: "chart",
        categories: c.categories.slice(0, CAP.categories).map((x) => String(x).slice(0, CAP.category)),
        series: c.series.slice(0, CAP.series).map((s) => ({ name: s.name.slice(0, CAP.seriesName), values: s.values.slice(0, CAP.values).map((v) => (v == null || !Number.isFinite(v) ? null : v)) })),
    };
}

// One payload per visible data slide. Continuation slides of one automatic source ("(continued)") are merged
// into one table payload under the first slide's id.
export function insightSlides(deck: Deck): InsightSlide[] {
    const out: InsightSlide[] = [];
    const merged = new Map<string, { slide: Slide; rows: string[][] }>();
    for (const s of deck.slides.filter(isVisible).filter(isDataSlide)) {
        const title = cleanTitle(s).slice(0, CAP.title);
        const chart = chartOf(s);
        if (chart) {
            out.push(chartPayload(s.id, title, chart));
            continue;
        }
        const table = tableOf(s);
        // merged cells repeat their text on every row they cover (a farmer's name on each cycle row)
        // card slides (Area Wise Volume): label / value of each card
        const stats = table ? [] : statRows(s);
        const rows = table ? filledRows(table.rows, table.merges) : stats.length ? stats : textRows(bodyTextOf(s)?.text ?? "");
        if (!rows.length) continue;
        const prev = s.source ? merged.get(s.source) : undefined;
        if (prev) {
            prev.rows.push(...(table?.headerRow ? rows.slice(1) : rows));
            continue;
        }
        const entry = { slide: s, rows: rows.map((r) => [...r]) };
        if (s.source) merged.set(s.source, entry);
        out.push({ slideId: s.id, title, kind: "table", rows: entry.rows });
    }
    // Merged rows are complete now: strip phones, then cap.
    for (const p of out) if (p.rows) p.rows = capRows(stripPhoneColumns(p.rows), CAP.rows, CAP.cols, CAP.cell);
    return out.slice(0, CAP.slides);
}

// ---- drafts

const DRAFT_MATCH: [DraftKind, (s: Slide) => boolean][] = [
    ["targets", (s) => cleanTitle(s).startsWith("Targets")],
    ["workPlan", (s) => cleanTitle(s) === "Work Plan" || /^continue/i.test(cleanTitle(s))],
    ["problemsByMonth", (s) => cleanTitle(s).startsWith("Faced with problems")],
    ["problemsSolution", (s) => cleanTitle(s).startsWith("Problems & Solution")],
];

export function draftKindOf(s: Slide): DraftKind | undefined {
    return DRAFT_MATCH.find(([, m]) => m(s))?.[0];
}

export function draftSlide(s: Slide): DraftSlide | undefined {
    const kind = draftKindOf(s);
    if (!kind) return undefined;
    const table = tableOf(s);
    if (table) return { slideId: s.id, kind, rows: capRows(stripPhoneColumns(table.rows), CAP.draftRows, CAP.draftCols, CAP.draftCell) };
    const cards = monthCardLines(s);
    if (cards != null) return { slideId: s.id, kind, text: cards.slice(0, CAP.draftText) };
    const items = listItems(s);
    if (items.length) return { slideId: s.id, kind, text: items.map((e) => e.text).join("\n").slice(0, CAP.draftText) };
    const body = bodyTextOf(s);
    return { slideId: s.id, kind, text: (body?.text ?? "").slice(0, CAP.draftText) };
}

const num = (v: string | number | null | undefined) => {
    const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
    return v == null || v === "" || !Number.isFinite(n) ? null : n;
};
const firstChart = (deck: Deck, source: string) => {
    const s = deck.slides.find((x) => x.source === source);
    return s ? chartOf(s) : undefined;
};
function seriesByMonth(c: ChartElement | undefined, pick: (names: string[]) => number): ByMonth<number> | undefined {
    if (!c) return undefined;
    const s = c.series[pick(c.series.map((x) => x.name))];
    if (!s) return undefined;
    const out: ByMonth<number> = {};
    c.categories.forEach((cat, i) => { const v = s.values[i]; if (v != null && Number.isFinite(v)) out[cat] = v; });
    return Object.keys(out).length ? out : undefined;
}
const named = (re: RegExp, fallback: number) => (names: string[]) => { const i = names.findIndex((n) => re.test(n)); return i < 0 ? fallback : i; };

// Compact numbers the drafts may use: DOC vs target, FCR, survival and prices by month (from the deck's own
// charts and tables, so the officer's edits count).
export function draftFacts(deck: Deck): DraftFacts {
    const facts: DraftFacts = { month: deck.month };
    const tva = firstChart(deck, "targetVsAchievement");
    if (tva?.series[0]) facts.thisMonth = { docTarget: num(tva.series[0].values[0]), docIn: num(tva.series[0].values[1]) };
    const doc = firstChart(deck, "docByMonth");
    if (doc) {
        const a = doc.series[named(/actual/i, 0)(doc.series.map((s) => s.name))], t = doc.series[named(/target/i, 1)(doc.series.map((s) => s.name))];
        const by: ByMonth<{ actual: number | null; target: number | null }> = {};
        doc.categories.forEach((cat, i) => {
            const actual = num(a?.values[i]), target = num(t?.values[i]);
            if (actual != null || target != null) by[cat] = { actual, target };
        });
        if (Object.keys(by).length) facts.docVsTarget = by;
    }
    facts.fcrByMonth = seriesByMonth(firstChart(deck, "fcrByMonth"), () => 0);
    const perf = deck.slides.filter((s) => s.source === "annualPerformance").map(tableOf).filter((t): t is TableElement => !!t);
    const col = perf[0]?.rows[0]?.findIndex((h) => /surviv/i.test(h)) ?? -1;
    if (col > 0) {
        const by: ByMonth<string> = {};
        for (const t of perf) for (const r of t.rows.slice(t.headerRow ? 1 : 0)) if (r[0] && r[col]) by[r[0]] = r[col];
        if (Object.keys(by).length) facts.survivalByMonth = by;
    }
    const price = firstChart(deck, "priceSummary");
    facts.avgPriceByMonth = seriesByMonth(price, named(/avg|average/i, 1));
    facts.ourPriceByMonth = seriesByMonth(price, named(/our/i, 0));
    facts.feedTonByMonth = seriesByMonth(firstChart(deck, "feedByMonth"), () => 0);
    for (const k of Object.keys(facts) as (keyof DraftFacts)[]) if (facts[k] === undefined) delete facts[k];
    // Keep under the backend cap: drop the least important groups first.
    const dropOrder: (keyof DraftFacts)[] = ["feedTonByMonth", "ourPriceByMonth", "avgPriceByMonth", "survivalByMonth", "fcrByMonth", "docVsTarget", "thisMonth"];
    for (const k of dropOrder) {
        if (JSON.stringify(facts).length <= CAP.facts) break;
        delete facts[k];
    }
    return facts;
}

// The narrative slides (Targets, Work Plan, Problems by month, Problems & Solution) plus the facts they draw on.
export function draftPayload(deck: Deck): DraftPayload {
    const seen = new Set<DraftKind>();
    const slides: DraftSlide[] = [];
    for (const s of deck.slides.filter(isVisible)) {
        const d = draftSlide(s);
        if (!d || seen.has(d.kind)) continue;
        seen.add(d.kind);
        slides.push(d);
    }
    return { facts: draftFacts(deck), slides: slides.slice(0, 6) };
}

// ---- rewrite

// Text or table rows for `rewrite`. Phone columns stay on the phone: `cols` are the sent columns' indices,
// so applyRewriteRows (ai-apply.ts) can put the result back around them.
export function rewriteInput(el: TextElement | TableElement): RewriteInput {
    if (el.kind === "text") return { text: el.text.slice(0, CAP.rewriteText) };
    const cols = keptColumns(el.rows).slice(0, CAP.rewriteCols);
    const rows = el.rows.slice(0, CAP.rewriteRows).map((r) => cols.map((i) => String(r[i] ?? "").slice(0, CAP.rewriteCell)));
    return { rows, cols };
}
