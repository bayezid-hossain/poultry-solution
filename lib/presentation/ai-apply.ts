// Applying AI results to slides. Pure functions; the caller commits the result as one undo step.
import { bodyTextOf, draftColumns } from "./ai-facts";
import { applyLayout, currentLayout } from "./layout-variants";
import { coverCrop, newImageElement } from "./images";
import { listItems, monthCardParts, monthCards, setListItems, tableSlides, withMonthCardValue } from "./layouts";
import { newId, SLIDE_H, SLIDE_W, updateSlide, type ChartElement, type Deck, type Slide, type SlideElement, type TableElement, type TextElement, type TextRun } from "./model";
import { setPlainText } from "./rich-text";
import { cleanMerges, concatTables, mergesOf, mergesOrUndefined, normalizeTable, sliceTable, tablePage, type MergedTable, type Merge } from "./table-merge";
import { themed, themedRun, type Theme } from "./themes";

export const INSIGHTS_HEADING = "Key insights";

const MARGIN = 64;                 // slide side margin used by the layouts
const RIGHT = SLIDE_W - MARGIN;    // 1216
const GAP = 16;
const PANEL_W = 376;               // chart keeps 1216 - 64 - 376 - 16 = 760 units (about two thirds)
const BOTTOM = SLIDE_H - 10;
const PT = 720 / 540;              // units per point (7.5in tall slide)
const MIN_TABLE_H = 76;

type Bullet = string | { text: string };
const area = (e: SlideElement) => e.w * e.h;
const largest = <T extends SlideElement>(els: T[]): T | undefined => [...els].sort((a, b) => area(b) - area(a))[0];
const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Rough height of wrapped text in a filled box (app padding 6 units, PowerPoint margins 4pt / 12pt).
export function textHeight(lines: string[], w: number, fontSize: number): number {
    const perLine = Math.max(8, Math.floor((w - 2 * 12 * PT) / (fontSize * PT * 0.52)));
    const count = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
    return Math.ceil(count * fontSize * PT * 1.25 + 2 * 8 * PT);
}

function panelText(bullets: string[], theme: Theme): { text: string; runs: TextRun[] } {
    const rest = bullets.map((b) => `\n• ${b}`).join("");
    return { text: INSIGHTS_HEADING + rest, runs: [themedRun(theme, INSIGHTS_HEADING, "accent2", { b: true }), { t: rest }] };
}

const MAX_BULLET = 160;
const truncate = (t: string, n: number) => (t.length <= n ? t : t.slice(0, Math.max(0, n - 1)).trimEnd() + "…");

// Biggest font (14..10 pt) whose text fits `maxH`. At 10 pt, the last bullet is cut until it fits; the box
// height is never less than the estimated text height.
function fitPanel(bullets: string[], w: number, maxH: number, theme: Theme, fonts = [14, 13, 12, 11, 10]): { text: string; runs: TextRun[]; fontSize: number; h: number } {
    const list = bullets.map((b) => truncate(b, MAX_BULLET));
    let pt = panelText(list, theme);
    for (const fontSize of fonts) {
        const h = textHeight(pt.text.split("\n"), w, fontSize);
        if (h <= maxH) return { ...pt, fontSize, h };
    }
    const fontSize = fonts[fonts.length - 1];
    let last = list[list.length - 1].length;
    while (last > 20 && textHeight(pt.text.split("\n"), w, fontSize) > maxH) {
        last = Math.floor(last * 0.8);
        list[list.length - 1] = truncate(list[list.length - 1], last);
        pt = panelText(list, theme);
    }
    return { ...pt, fontSize, h: textHeight(pt.text.split("\n"), w, fontSize) };
}

// "Key insights" panel. Chart slides: the chart narrows to about two thirds and the panel takes the right
// third, beside the chart (the linked table below is unchanged). Table-only slides: a strip under the table,
// shortening the table only when the strip would not fit. Re-running replaces only the element marked
// aiRole "insights"; the officer's own text is never touched. No bullets: the panel is removed.
export function applyInsights(slide: Slide, input: Bullet[], theme: Theme): Slide {
    const bullets = input.map((b) => (typeof b === "string" ? b : b.text).trim()).filter(Boolean).slice(0, 3);
    const isPanel = (e: SlideElement): e is TextElement => e.kind === "text" && e.aiRole === "insights";
    const existing = slide.elements.find(isPanel);
    const rest: SlideElement[] = slide.elements.filter((e) => !isPanel(e)); // duplicated panels collapse into one
    if (!bullets.length) return { ...slide, elements: rest };
    const { text, runs } = panelText(bullets, theme);
    const lines = text.split("\n");
    const z = existing?.z ?? Math.max(0, ...slide.elements.map((e) => e.z)) + 1;
    const make = (r: { x: number; y: number; w: number; h: number }, f: { text: string; runs: TextRun[]; fontSize: number }): TextElement => ({
        id: existing?.id ?? newId(), kind: "text", text: f.text, runs: f.runs, aiRole: "insights", ...r, rotation: 0, z,
        style: { fontSize: f.fontSize, radius: 16, ...themed(theme, { color: "bodyColor", fill: "tableStripe", borderColor: "cardBorder" }) }, slot: "insights",
    });

    // The standard target slide (chart, KPI circle, picture): the panel takes the top of the picture's column and the
    // slide's own layout places everything (layout-variants.ts targetAchievement).
    if (rest.some((e) => e.slot === "picture") && rest.some((e) => e.slot === "kpi")) {
        const layout = currentLayout({ ...slide, elements: rest });
        if (layout?.id.startsWith("target")) {
            const fit = fitPanel(bullets, 492, 300, theme, [13, 12, 11, 10]);
            return applyLayout({ ...slide, elements: [...rest, make({ x: 735, y: 146, w: 492, h: fit.h }, fit)] }, layout.id, theme);
        }
    }

    const chart = largest(rest.filter((e): e is ChartElement => e.kind === "chart"));
    if (chart) {
        const w = Math.min(chart.w, RIGHT - PANEL_W - GAP - chart.x);
        if (w >= 300) {
            const px = chart.x + w + GAP, pw = RIGHT - px, bottom = Math.min(BOTTOM, chart.y + chart.h);
            // Start level with the chart, below anything else already in that column (e.g. "Target Achieved").
            let py = chart.y;
            for (const e of rest) {
                if (e.id === chart.id) continue;
                if (overlaps({ x: px, y: py, w: pw, h: bottom - py }, e) && e.y + e.h + GAP < bottom - 80) py = Math.max(py, e.y + e.h + GAP);
            }
            const fit = fitPanel(bullets, pw, bottom - py, theme);
            const panel = make({ x: px, y: py, w: pw, h: fit.h }, fit);
            return { ...slide, elements: [...rest.map((e) => (e.id === chart.id ? { ...chart, w } : e)), panel] };
        }
    }

    // Strip under the table (or under the lowest element when there is no table).
    const table = largest(rest.filter((e): e is TableElement => e.kind === "table"));
    const x = table?.x ?? MARGIN, w = table?.w ?? RIGHT - MARGIN;
    const fit = fitPanel(bullets, w, 200, theme, [12, 11, 10]);
    const h = fit.h;
    let elements = rest;
    let y: number;
    if (table) {
        let th = table.h;
        if (table.y + th + GAP + h > BOTTOM) th = Math.max(MIN_TABLE_H, BOTTOM - h - GAP - table.y);
        y = Math.min(table.y + th + GAP, BOTTOM - h);
        if (th !== table.h) elements = rest.map((e) => (e.id === table.id ? { ...table, h: th } : e));
    } else {
        // Text-only slide: shrink the body text box to its text so the strip below does not overlap it.
        const body = bodyTextOf({ ...slide, elements: rest });
        if (body) {
            const bh = Math.max(120, textHeight(body.text.split("\n"), body.w, body.style.fontSize ?? 18));
            if (bh < body.h) elements = rest.map((e) => (e.id === body.id ? { ...body, h: bh } : e));
        }
        const low = Math.max(MARGIN * 2, ...elements.map((e) => e.y + e.h));
        y = Math.min(low + GAP, BOTTOM - h);
    }
    return { ...slide, elements: [...elements, make({ x, y, w, h }, fit)] };
}

// Draft result for one narrative slide. Text: replaces the body text box (the largest text that is not the
// title), keeping formatting where the words survive. Rows: replaces the rows under the header, padded or cut
// to the table's columns; a result that repeats the header does not duplicate it.
export function applyDraft(slide: Slide, result: { text?: string; rows?: string[][] }): Slide {
    if (result.rows?.length) {
        const table = largest(slide.elements.filter((e): e is TableElement => e.kind === "table"));
        if (!table) return slide;
        const width = Math.max(1, ...table.rows.map((r) => r.length));
        const cols = draftColumns(table.rows); // the columns that were sent; others keep their values
        const header = table.headerRow ? table.rows[0] : undefined;
        const existing = table.rows.slice(header ? 1 : 0);
        const same = (a: string[], b: string[]) => a.length >= 1 && cols.every((c, j) => String(a[j] ?? "").trim().toLowerCase() === (b[c] ?? "").trim().toLowerCase());
        const fresh = header && same(result.rows[0], header) ? result.rows.slice(1) : result.rows;
        const body = fresh.map((r, i) => {
            const out = Array.from({ length: width }, (_, k) => existing[i]?.[k] ?? "");
            cols.forEach((c, j) => { out[c] = String(r[j] ?? ""); });
            return out;
        });
        const rows = header ? [header, ...body] : body;
        const perRow = table.h / Math.max(1, table.rows.length);
        const h = Math.max(perRow, Math.min(BOTTOM - table.y, perRow * rows.length));
        // new body rows: only the header row's merged cells still apply
        const merges = mergesOrUndefined(header ? mergesOf(table).filter((m) => m.r === 0 && m.rowSpan === 1) : []);
        return { ...slide, elements: slide.elements.map((e) => (e.id === table.id ? { ...table, rows, h, merges } : e)) };
    }
    if (result.text != null && result.text.trim()) {
        // a card list (Targets, Continue……): one card per line
        // month cards (problems by month): "January: ..." lines fill the matching cards
        const cards = monthCards(slide);
        if (cards.length) {
            const byLabel = new Map<string, string>();
            for (const line of result.text.split("\n")) {
                const i = line.indexOf(":");
                if (i > 0) byLabel.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
            }
            const next = new Map(cards.map((c) => [c.id, byLabel.has(monthCardParts(c).label.toLowerCase()) ? withMonthCardValue(c, byLabel.get(monthCardParts(c).label.toLowerCase())!) : c]));
            return { ...slide, elements: slide.elements.map((e) => next.get(e.id) ?? e) };
        }
        if (listItems(slide).length) return setListItems(slide, result.text.split("\n").map((l) => l.trim()).filter(Boolean));
        const body = bodyTextOf(slide);
        if (!body) return slide;
        return { ...slide, elements: slide.elements.map((e) => (e.id === body.id ? { ...body, ...setPlainText(body, result.text!) } : e)) };
    }
    return slide;
}

// Rewritten rows back into a table: `cols` are the column indices that were sent (rewriteInput); the other
// columns (phone numbers) and rows beyond the result are kept as they were.
export function applyRewriteRows(table: TableElement, cols: number[], rows: string[][]): string[][] {
    return table.rows.map((r, i) => {
        const next = rows[i];
        if (!next) return r;
        const out = [...r];
        cols.forEach((c, j) => { if (next[j] != null) out[c] = String(next[j]); });
        return out;
    });
}

// A generated (or picked) photo into a card: a photo card (rounded rectangle) becomes an image at the card's
// place and layer, cover-cropped; an existing image keeps its box and gets the new photo.
export function applyImageToCard(deck: Deck, slideId: string, cardId: string, photo: { uri: string; naturalW: number; naturalH: number }): Deck {
    const slide = deck.slides.find((s) => s.id === slideId);
    const card = slide?.elements.find((e) => e.id === cardId);
    if (!slide || !card || (card.kind !== "shape" && card.kind !== "image")) return deck;
    const crop = coverCrop(photo.naturalW, photo.naturalH, card);
    const next: SlideElement = card.kind === "image"
        ? { ...card, uri: photo.uri, naturalW: photo.naturalW, naturalH: photo.naturalH, crop, flipH: false, flipV: false }
        : { ...newImageElement(photo, { x: card.x, y: card.y, w: card.w, h: card.h }, card.z), crop, ...(card.slot ? { slot: card.slot } : {}), ...(card.animation ? { animation: card.animation } : {}) };
    return updateSlide(deck, slideId, { elements: slide.elements.map((e) => (e.id === cardId ? next : e)) });
}

// ---- table from a photo

export const PHOTO_MAX_COLS = 12;
const PHOTO_MAX_ROWS = 200;      // a register page is far below this; keeps a bad answer from building 50 slides
const PHOTO_PER_SLIDE = 14;      // body rows per continuation slide (as tableSlides)
const PHOTO_ROW_MIN = 26, PHOTO_ROW_MAX = 40;

// Rows read from a photo, cleaned: cells are single-line trimmed text, empty rows dropped, every row `width`
// columns (padded or cut; default the widest row, at most 12).
export function normalizePhotoRows(rows: unknown[][], width?: number): string[][] {
    return normalizePhotoTable(rows, undefined, width).rows;
}

// normalizePhotoRows with the merged cells read (`merges`, see table-merge.ts): a row covered by a vertical span
// is never dropped as empty, merges follow the rows kept, spans are cut to the width, covered cells blank.
export function normalizePhotoTable(rows: unknown[][], merges?: unknown, width?: number): MergedTable {
    const all = rows.slice(0, PHOTO_MAX_ROWS + 1).map((r) => (Array.isArray(r) ? r : []).map((c) => String(c ?? "").replace(/\s+/g, " ").trim()));
    const filled = all.filter((r) => r.some((c) => c !== ""));
    const w = Math.max(1, width ?? Math.min(PHOTO_MAX_COLS, Math.max(1, ...filled.map((r) => r.length))));
    const padded = all.map((r) => Array.from({ length: w }, (_, k) => r[k] ?? ""));
    const ms = cleanMerges(merges, padded.length, w);
    const inSpan = new Uint8Array(padded.length);
    for (const m of ms) if (m.rowSpan > 1) for (let i = m.r; i < m.r + m.rowSpan; i++) inSpan[i] = 1;
    const newIndex: number[] = [];
    const kept: string[][] = [];
    padded.forEach((r, i) => {
        if (inSpan[i] || r.some((c) => c !== "")) { newIndex[i] = kept.length; kept.push(r); } else newIndex[i] = -1;
    });
    const moved = ms.filter((m) => newIndex[m.r] >= 0).map((m) => ({ ...m, r: newIndex[m.r] }));
    return kept.length ? normalizeTable(kept, moved) : { rows: [], merges: [] };
}

const sameRow = (a: string[], b: string[]) => a.length === b.length && a.every((c, k) => c.trim().toLowerCase() === (b[k] ?? "").trim().toLowerCase());

// The whole table after "Fill from photo": the table's own header row is kept and the photo's rows replace
// the body, at the table's column count. `hinted`: the header was sent as hint.headers, so the answer's first
// row is that header and is dropped; otherwise it is dropped only when it repeats the header. A table without
// a header row takes every row read (the photo's own header included).
export function photoRowsForTable(table: Pick<TableElement, "rows" | "headerRow">, photoRows: unknown[][], hinted: boolean): string[][] {
    return photoTableForTable(table, photoRows, undefined, hinted).rows;
}

// photoRowsForTable with merged cells: the photo's merges follow its rows; the table's own header merges stay.
export function photoTableForTable(table: Pick<TableElement, "rows" | "headerRow" | "merges">, photoRows: unknown[][], merges: unknown, hinted: boolean): MergedTable {
    const width = Math.max(1, ...table.rows.map((r) => r.length));
    const read = normalizePhotoTable(photoRows, merges, width);
    if (!table.headerRow) return read;
    const header = Array.from({ length: width }, (_, k) => table.rows[0]?.[k] ?? "");
    const drop = read.rows.length > 0 && (hinted || sameRow(read.rows[0], header));
    const body = drop ? sliceTable(read, 1, read.rows.length) : read;
    const own = mergesOf(table).filter((m) => m.r === 0 && m.rowSpan === 1);
    return concatTables({ rows: [header], merges: own }, body);
}

// Puts `rows` (header first when the table has one) into the table: as many body rows as fit under the table
// stay on this slide (row height kept between 26 and 40 units, at most 14 rows), the rest go to "(continued)"
// table slides (layouts.tableSlides, 14 rows each) for the caller to insert after this slide.
// `merges` (table-merge.ts) are the merged cells of `rows`; spans cut by a page break repeat their text. Without
// them, the table keeps only its header row's merges.
export function applyPhotoRows(slide: Slide, tableId: string, rows: string[][], theme: Theme, merges?: Merge[]): { slide: Slide; extra: Slide[] } {
    const table = slide.elements.find((e): e is TableElement => e.id === tableId && e.kind === "table");
    if (!table || !rows.length) return { slide, extra: [] };
    const headN = table.headerRow ? 1 : 0;
    const own = merges ?? (table.headerRow ? mergesOf(table).filter((m) => m.r === 0 && m.rowSpan === 1) : []);
    const all = normalizeTable(rows, own);
    const bodyN = all.rows.length - headN;
    const rowH = Math.min(PHOTO_ROW_MAX, Math.max(PHOTO_ROW_MIN, table.h / Math.max(1, table.rows.length)));
    const room = Math.max(rowH, BOTTOM - table.y);
    const fit = Math.max(1, Math.min(PHOTO_PER_SLIDE, Math.floor(room / rowH) - headN));
    const here = tablePage(all, headN, 0, fit);
    const h = Math.max(rowH, Math.min(room, rowH * here.rows.length));
    const next = { ...slide, elements: slide.elements.map((e) => (e.id === table.id ? { ...table, rows: here.rows, merges: mergesOrUndefined(here.merges), h } : e)) };
    const title = (slide.title ?? "").trim() || "Table";
    const extra: Slide[] = [];
    for (let i = fit; i < bodyN; i += PHOTO_PER_SLIDE) {
        const page = tablePage(all, headN, i, i + PHOTO_PER_SLIDE);
        extra.push(...tableSlides({ title: `${title} (continued)`, rows: page.rows, merges: page.merges, headerRow: table.headerRow }, theme));
    }
    return { slide: next, extra };
}

// New table slides from a photo (title "Table", the first row read as the header), continued every 14 rows.
export const photoTableSlides = (photoRows: unknown[][], theme: Theme, merges?: unknown): Slide[] => {
    const t = normalizePhotoTable(photoRows, merges);
    return t.rows.length ? tableSlides({ title: "Table", rows: t.rows, merges: t.merges, headerRow: true, rowsPerSlide: PHOTO_PER_SLIDE }, theme) : [];
};

// Inserts slides after `afterId` (or at the end when it is gone).
export function insertSlidesAfter(deck: Deck, afterId: string, slides: Slide[]): Deck {
    if (!slides.length) return deck;
    const i = deck.slides.findIndex((s) => s.id === afterId);
    const at = i < 0 ? deck.slides.length : i + 1;
    return { ...deck, slides: [...deck.slides.slice(0, at), ...slides, ...deck.slides.slice(at)], updatedAt: new Date().toISOString() };
}
