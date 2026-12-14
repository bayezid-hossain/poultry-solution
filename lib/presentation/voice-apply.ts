// Voice to slide and "Convert to table": applying the answers to slides. Pure functions; the caller commits the
// result as one undo step (components/presentation/ai-jobs.ts).
import { applyPhotoRows, normalizePhotoRows, normalizePhotoTable, photoRowsForTable, textHeight } from "./ai-apply";
import { draftKindOf } from "./ai-facts";
import { LOGO_URI } from "./layouts";
import { newId, SLIDE_H, SLIDE_W, type Slide, type SlideElement, type TableElement, type TextElement } from "./model";
import { themed, type Theme } from "./themes";

export type VoiceTarget = "bullets" | "rows" | "pairs";

// "• one\n• two" (the backend's bullets) -> lines without their markers.
export const bulletLines = (text: string): string[] =>
    text.split("\n").map((l) => l.replace(/^\s*(?:[•\-*–]|\d+[.)])\s*/, "").trim()).filter(Boolean);

// The spoken bullets for a text box: replace its text or add them under it. A box with the bullets style gets
// plain lines (it draws its own "• "); any other box gets "• " written in.
export function voiceText(el: Pick<TextElement, "text" | "style">, bullets: string, mode: "replace" | "append"): string {
    const lines = bulletLines(bullets);
    const joined = lines.map((l) => (el.style.bullets ? l : `• ${l}`)).join("\n");
    if (mode === "replace" || !el.text.trim()) return joined;
    return `${el.text.replace(/\s+$/, "")}\n${joined}`;
}

// The Problems & Solution table: on the slide of that name, or a table whose header names both columns.
export function isPairsTable(slide: Slide, table: TableElement): boolean {
    if (draftKindOf(slide) === "problemsSolution") return true;
    const head = table.headerRow ? (table.rows[0] ?? []).join(" ") : "";
    return /problem|সমস্যা/i.test(head) && /solution|সমাধান/i.test(head);
}

// The table's header cells to send with "rows" (the answer then has exactly these columns), or undefined.
export function voiceHeaders(table: TableElement): string[] | undefined {
    if (!table.headerRow) return undefined;
    const h = (table.rows[0] ?? []).slice(0, 12).map((c) => c.replace(/\s+/g, " ").trim().slice(0, 60));
    return h.length && h.every(Boolean) ? h : undefined;
}

// The whole table after a spoken answer: the header row kept, the spoken rows as the body.
// rows: the backend sent the header first when headers were given (dropped here, like a photo with a hint).
// pairs: [problem, solution] rows (no header) go into the problem and solution columns.
export function voiceRowsForTable(table: Pick<TableElement, "rows" | "headerRow">, answer: unknown[][], target: "rows" | "pairs", hinted: boolean): string[][] {
    if (target === "rows") return photoRowsForTable(table, answer, hinted);
    const width = Math.max(2, ...table.rows.map((r) => r.length));
    const header = table.headerRow ? Array.from({ length: width }, (_, k) => table.rows[0]?.[k] ?? "") : undefined;
    const find = (re: RegExp, fallback: number) => { const k = header?.findIndex((c) => re.test(c)) ?? -1; return k >= 0 ? k : fallback; };
    const pc = find(/problem|সমস্যা/i, 0), sc = find(/solution|সমাধান/i, pc === 0 ? 1 : 0);
    const body = normalizePhotoRows(answer, 2).map((r) => {
        const out = Array.from({ length: width }, () => "");
        out[pc] = r[0];
        out[sc] = r[1];
        return out;
    });
    return header ? [header, ...body] : body;
}

// Rows into a table on a slide, rows beyond what fits going to "(continued)" slides (as "Fill from photo").
export const applyVoiceRows = applyPhotoRows;

// A new text box for spoken bullets on a slide: under the lowest content when there is room (at least 100 units),
// otherwise in the body area on top of everything. Font 18 pt down to 12 pt to fit.
export function voiceTextBox(slide: Slide, bullets: string, theme: Theme): TextElement {
    const text = bulletLines(bullets).map((l) => `• ${l}`).join("\n");
    // a background picture or shape is not content; a big text box or table is
    const content = slide.elements.filter((e) => !(e.kind === "image" && e.uri === LOGO_URI) && e.slot !== "title" && ((e.kind !== "image" && e.kind !== "shape") || e.w * e.h < 0.6 * SLIDE_W * SLIDE_H));
    const low = Math.max(132, ...content.map((e) => e.y + e.h)) + 16;
    const x = 64, w = SLIDE_W - 128, bottom = SLIDE_H - 24;
    const below = bottom - low >= 100;
    const y = below ? low : 140, room = bottom - y;
    let fontSize = 18;
    while (fontSize > 12 && textHeight(text.split("\n"), w, fontSize) > room) fontSize--;
    const h = Math.min(room, textHeight(text.split("\n"), w, fontSize));
    const z = Math.max(0, ...slide.elements.map((e) => e.z)) + 1;
    return { id: newId(), kind: "text", text, x, y, w, h, rotation: 0, z, style: { fontSize, ...themed(theme, { color: "bodyColor" }) } };
}

// "Convert to table": the picture becomes a table at its place and layer (x, y, width kept; the table may grow
// down to the slide's bottom), first row read as the header. Rows that do not fit go to "(continued)" slides.
export function imageToTable(slide: Slide, imageId: string, photoRows: unknown[][], theme: Theme, merges?: unknown): { slide: Slide; extra: Slide[]; tableId?: string } {
    const img = slide.elements.find((e) => e.id === imageId && e.kind === "image");
    const read = normalizePhotoTable(photoRows, merges);
    const rows = read.rows;
    if (!img || !rows.length) return { slide, extra: [] };
    const table: TableElement = {
        id: newId(), kind: "table", rows, headerRow: rows.length > 1, x: img.x, y: img.y, w: img.w, h: Math.max(img.h, 26), rotation: 0, z: img.z,
        style: { fontSize: img.w < 600 ? 10 : 12, ...themed(theme, { color: "bodyColor" }) },
        ...(img.slot ? { slot: img.slot } : {}), ...(img.animation ? { animation: img.animation } : {}),
    };
    const swapped: Slide = { ...slide, elements: slide.elements.map((e): SlideElement => (e.id === imageId ? table : e)) };
    const out = applyPhotoRows(swapped, table.id, rows, theme, read.merges);
    return { ...out, tableId: table.id };
}
