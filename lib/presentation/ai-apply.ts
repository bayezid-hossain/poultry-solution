// Applying AI results to slides. Pure functions; the caller commits the result as one undo step.
import { bodyTextOf } from "./ai-facts";
import { coverCrop, newImageElement } from "./images";
import { newId, SLIDE_H, SLIDE_W, updateSlide, type ChartElement, type Deck, type Slide, type SlideElement, type TableElement, type TextElement, type TextRun } from "./model";
import { setPlainText } from "./rich-text";
import type { Theme } from "./themes";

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
function textHeight(lines: string[], w: number, fontSize: number): number {
    const perLine = Math.max(8, Math.floor((w - 2 * 12 * PT) / (fontSize * PT * 0.52)));
    const count = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
    return Math.ceil(count * fontSize * PT * 1.25 + 2 * 8 * PT);
}

function panelText(bullets: string[], theme: Theme): { text: string; runs: TextRun[] } {
    const rest = bullets.map((b) => `\n• ${b}`).join("");
    return { text: INSIGHTS_HEADING + rest, runs: [{ t: INSIGHTS_HEADING, b: true, c: theme.accent2 }, { t: rest }] };
}

// Biggest font (14..10 pt) whose text fits `maxH`; at 10 pt the box takes what it needs up to maxH.
function fitFont(lines: string[], w: number, maxH: number): { fontSize: number; h: number } {
    for (const fontSize of [14, 13, 12, 11, 10]) {
        const h = textHeight(lines, w, fontSize);
        if (h <= maxH) return { fontSize, h };
    }
    return { fontSize: 10, h: maxH };
}

// "Key insights" panel. Chart slides: the chart narrows to about two thirds and the panel takes the right
// third, beside the chart (the linked table below is unchanged). Table-only slides: a strip under the table,
// shortening the table only when the strip would not fit. Re-running replaces only the element marked
// aiRole "insights"; the officer's own text is never touched. No bullets: the panel is removed.
export function applyInsights(slide: Slide, input: Bullet[], theme: Theme): Slide {
    const bullets = input.map((b) => (typeof b === "string" ? b : b.text).trim()).filter(Boolean).slice(0, 3);
    const existing = slide.elements.find((e): e is TextElement => e.kind === "text" && e.aiRole === "insights");
    const rest = slide.elements.filter((e) => e !== existing);
    if (!bullets.length) return { ...slide, elements: rest };
    const { text, runs } = panelText(bullets, theme);
    const lines = text.split("\n");
    const z = existing?.z ?? Math.max(0, ...slide.elements.map((e) => e.z)) + 1;
    const make = (r: { x: number; y: number; w: number; h: number }, fontSize: number): TextElement => ({
        id: existing?.id ?? newId(), kind: "text", text, runs, aiRole: "insights", ...r, rotation: 0, z,
        style: { fontSize, color: theme.bodyColor, fill: theme.tableStripe, borderColor: "#D7E6D2", radius: 16 },
    });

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
            const { fontSize, h } = fitFont(lines, pw, bottom - py);
            const panel = make({ x: px, y: py, w: pw, h }, fontSize);
            return { ...slide, elements: [...rest.map((e) => (e.id === chart.id ? { ...chart, w } : e)), panel] };
        }
    }

    // Strip under the table (or under the lowest element when there is no table).
    const table = largest(rest.filter((e): e is TableElement => e.kind === "table"));
    const x = table?.x ?? MARGIN, w = table?.w ?? RIGHT - MARGIN;
    const fontSize = 12;
    const h = Math.min(textHeight(lines, w, fontSize), 200);
    let elements = rest;
    let y: number;
    if (table) {
        let th = table.h;
        if (table.y + th + GAP + h > BOTTOM) th = Math.max(MIN_TABLE_H, BOTTOM - h - GAP - table.y);
        y = Math.min(table.y + th + GAP, BOTTOM - h);
        if (th !== table.h) elements = rest.map((e) => (e.id === table.id ? { ...table, h: th } : e));
    } else {
        const low = Math.max(MARGIN * 2, ...rest.map((e) => e.y + e.h));
        y = Math.min(low + GAP, BOTTOM - h);
    }
    return { ...slide, elements: [...elements, make({ x, y, w, h }, fontSize)] };
}

// Draft result for one narrative slide. Text: replaces the body text box (the largest text that is not the
// title), keeping formatting where the words survive. Rows: replaces the rows under the header, padded or cut
// to the table's columns; a result that repeats the header does not duplicate it.
export function applyDraft(slide: Slide, result: { text?: string; rows?: string[][] }): Slide {
    if (result.rows?.length) {
        const table = largest(slide.elements.filter((e): e is TableElement => e.kind === "table"));
        if (!table) return slide;
        const cols = Math.max(1, ...table.rows.map((r) => r.length));
        const fit = (r: string[]) => Array.from({ length: cols }, (_, i) => String(r[i] ?? ""));
        const header = table.headerRow ? table.rows[0] : undefined;
        const same = (a: string[], b: string[]) => a.length >= 1 && fit(a).every((c, i) => c.trim().toLowerCase() === (b[i] ?? "").trim().toLowerCase());
        const body = (header && same(result.rows[0], header) ? result.rows.slice(1) : result.rows).map(fit);
        const rows = header ? [header, ...body] : body;
        const perRow = table.h / Math.max(1, table.rows.length);
        const h = Math.max(perRow, Math.min(BOTTOM - table.y, perRow * rows.length));
        return { ...slide, elements: slide.elements.map((e) => (e.id === table.id ? { ...table, rows, h } : e)) };
    }
    if (result.text != null && result.text.trim()) {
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
        : { ...newImageElement(photo, { x: card.x, y: card.y, w: card.w, h: card.h }, card.z), crop };
    return updateSlide(deck, slideId, { elements: slide.elements.map((e) => (e.id === cardId ? next : e)) });
}
