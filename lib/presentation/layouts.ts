import { chartTableRows } from "./chart-link";
import { normalizeTable, tablePage } from "./table-merge";
import { newId, type TableMerge, type ChartElement, type ChartSeries, type ChartType, type ImageElement, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement, type TextRun } from "./model";
import { themed, themedRun, type Theme } from "./themes";

// Logo asset key; the renderer and exporter resolve it (see SlideCanvas and export.ts).
export const LOGO_URI = "asset:new-hope-logo";

const text = (t: string, r: { x: number; y: number; w: number; h: number }, style: TextElement["style"], z = 2, slot?: string): TextElement =>
    ({ id: newId(), kind: "text", text: t, ...r, rotation: 0, z, style, ...(slot ? { slot } : {}) });

const logo = (r = { x: 1160, y: 22, w: 92, h: 102 }): ImageElement =>
    ({ id: newId(), kind: "image", uri: LOGO_URI, naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, ...r, rotation: 0, z: 5, style: {}, locked: true, slot: "logo" });

// The title of a content slide (slot "title") and the logo top-right.
export const HEADER_TITLE = { x: 64, y: 34, w: 1060, h: 72 };
export const header = (title: string, theme: Theme): SlideElement[] => [
    text(title, HEADER_TITLE, { fontSize: 30, bold: true, font: "title", ...themed(theme, { color: "titleColor" }) }, 2, "title"),
    logo(),
];

const base = (type: Slide["type"], layoutId: string, title: string, elements: SlideElement[], source?: string): Slide =>
    ({ id: newId(), type, layoutId, title, source, transition: "fade", elements });

export function titleSlide(p: { title: string; subtitle: string; presenter: string; department: string }, theme: Theme): Slide {
    return base("title", "title", p.title, [
        logo({ x: 76, y: 62, w: 116, h: 128 }),
        text(p.title, { x: 76, y: 240, w: 900, h: 80 }, { fontSize: 44, bold: true, font: "title", ...themed(theme, { color: "onTitle" }) }, 2, "title"),
        text(p.subtitle, { x: 76, y: 322, w: 900, h: 80 }, { fontSize: 44, bold: true, font: "title", ...themed(theme, { color: "accent" }) }, 2, "subtitle"),
        text("Presented by:", { x: 76, y: 458, w: 600, h: 30 }, { fontSize: 12, bold: true, ...themed(theme, { color: "onTitleMuted" }) }, 2, "presenterLabel"),
        text(p.presenter, { x: 76, y: 500, w: 900, h: 46 }, { fontSize: 22, bold: true, ...themed(theme, { color: "onTitle" }) }, 2, "presenter"),
        text(p.department, { x: 76, y: 556, w: 900, h: 36 }, { fontSize: 14, ...themed(theme, { color: "onTitleMuted" }) }, 2, "department"),
    ]);
}

export function sectionSlide(p: { title: string }, theme: Theme): Slide {
    return base("section", "section", p.title, [
        logo({ x: 90, y: 64, w: 100, h: 110 }),
        { id: newId(), kind: "shape", shape: "ellipse", x: 90, y: 222, w: 24, h: 24, rotation: 0, z: 1, style: { radius: 12, ...themed(theme, { fill: "accent" }) }, slot: "dot" },
        text(p.title, { x: 90, y: 260, w: 740, h: 200 }, { fontSize: 40, bold: true, font: "title", ...themed(theme, { color: "onTitle" }) }, 2, "title"),
        { id: newId(), kind: "shape", shape: "roundRect", x: 850, y: 150, w: 360, h: 420, rotation: 0, z: 1, style: { radius: 24, ...themed(theme, { fill: "onTitle@22" }) }, slot: "panel" },
    ]);
}

export function contentsSlide(p: { items: string[] }, theme: Theme): Slide {
    const half = Math.ceil(p.items.length / 2);
    // Up to 7 rows keep the 74-unit pitch; longer lists shrink the pitch so the last row stays on the slide.
    const step = Math.min(74, Math.floor((700 - 140) / Math.max(1, half)));
    const h = Math.min(58, step - 10);
    const items: SlideElement[] = p.items.map((t, i) => {
        const col = i < half ? 0 : 1, row = i < half ? i : i - half;
        return text(`${i + 1}. ${t}`, { x: 64 + col * 590, y: 140 + row * step, w: 560, h }, { fontSize: h < 50 ? 14 : 16, bold: true, radius: 12, ...themed(theme, { color: "bodyColor", fill: "tableStripe" }) });
    });
    return base("contents", "contents", "Contents", [...header("Contents", theme), ...items], "contents");
}

// Table slides, `rowsPerSlide` body rows each, the header row repeated on every one. Merged cells (`merges`, see
// table-merge.ts) crossing a page break are split, the text repeated on the next page's first row.
export function tableSlides(p: { title: string; rows: string[][]; headerRow: boolean; rowsPerSlide?: number; source?: string; merges?: TableMerge[] }, theme: Theme): Slide[] {
    const per = p.rowsPerSlide ?? 14;
    const all = p.merges?.length ? normalizeTable(p.rows, p.merges) : { rows: p.rows, merges: [] };
    const headN = p.headerRow ? Math.min(1, all.rows.length) : 0;
    const bodyN = all.rows.length - headN;
    const pages = Math.max(1, Math.ceil(bodyN / per));
    return Array.from({ length: pages }, (_, i) => {
        const title = i === 0 ? p.title : `${p.title} (continued)`;
        const page = all.merges.length ? tablePage(all, headN, i * per, (i + 1) * per) : { rows: [...all.rows.slice(0, headN), ...all.rows.slice(headN + i * per, headN + (i + 1) * per)], merges: [] };
        const rows = page.rows;
        const table: TableElement = { id: newId(), kind: "table", rows, headerRow: p.headerRow, x: 64, y: 130, w: 1152, h: Math.min(560, 38 * rows.length), rotation: 0, z: 2, style: { fontSize: 12, ...themed(theme, { color: "bodyColor" }) }, slot: "table", ...(page.merges.length ? { merges: page.merges } : {}) };
        return base("table", "table", title, [...header(title, theme), table], p.source);
    });
}

export function chartTableSlide(p: { title: string; chartType: ChartType; categories: string[]; series: ChartSeries[]; source?: string; tableTotal?: boolean }, theme: Theme): Slide {
    const chart: ChartElement = { id: newId(), kind: "chart", chartType: p.chartType, categories: p.categories, series: p.series, showValues: true, x: 64, y: 130, w: 1152, h: 400, rotation: 0, z: 2, style: { fontSize: 10 }, slot: "chart", ...(p.tableTotal ? { tableTotal: true } : {}) };
    const rows = chartTableRows(chart);
    const table: TableElement = { id: newId(), kind: "table", rows, headerRow: true, linkedChartId: chart.id, x: 64, y: 560, w: 1152, h: Math.min(150, 38 * rows.length), rotation: 0, z: 2, style: { fontSize: 10, ...themed(theme, { color: "bodyColor" }) }, slot: "table" };
    return base("chartTable", "chartTable", p.title, [...header(p.title, theme), chart, table], p.source);
}

export function textSlide(p: { title: string; body: string; source?: string }, theme: Theme): Slide {
    return base("text", "text", p.title, [...header(p.title, theme), text(p.body, { x: 64, y: 140, w: 1152, h: 540 }, { fontSize: 18, bullets: false, ...themed(theme, { color: "bodyColor" }) }, 2, "body")], p.source);
}

// An empty photo card (slot "photo"); the image tool replaces it with a photo in the same place.
export const photoCard = (r: { x: number; y: number; w: number; h: number }, theme: Theme): ShapeElement =>
    ({ id: newId(), kind: "shape", shape: "roundRect", ...r, rotation: 0, z: 1, style: { radius: 18, ...themed(theme, { fill: "cardFill", borderColor: "cardBorder" }) }, slot: "photo" });

// Photo placeholders: rounded cards the officer fills with photos (image tool replaces the card)
export function photosSlide(p: { title: string; count: 1 | 2 | 3 | 4 }, theme: Theme): Slide {
    const cells = p.count === 4 ? [[64, 140], [652, 140], [64, 420], [652, 420]] : p.count === 3 ? [[64, 160], [460, 160], [856, 160]] : p.count === 2 ? [[64, 160], [652, 160]] : [[64, 140]];
    const w = p.count === 4 || p.count === 2 ? 564 : p.count === 3 ? 360 : 1152;
    const h = p.count === 4 ? 250 : p.count === 1 ? 540 : 400;
    const cards: SlideElement[] = cells.map(([x, y]) => photoCard({ x, y, w, h }, theme));
    return base("photos", `photos${p.count}`, p.title, [...header(p.title, theme), ...cards]);
}
// Photo cards with an editable caption under each card (name / capacity / location lines),
// plus an optional subtitle line under the title. 2x2 grid that fits a 1280x720 slide.
export function captionedPhotosSlide(p: { title: string; subtitle?: string; caption: string }, theme: Theme): Slide {
    const cells = [[64, 150], [652, 150], [64, 428], [652, 428]];
    const els: SlideElement[] = [...header(p.title, theme)];
    if (p.subtitle) els.push(text(p.subtitle, { x: 64, y: 102, w: 1060, h: 36 }, { fontSize: 14, italic: true, ...themed(theme, { color: "bodyColor" }) }, 2, "subtitle"));
    for (const [x, y] of cells) {
        els.push(photoCard({ x, y, w: 564, h: 196 }, theme));
        els.push(text(p.caption, { x, y: y + 200, w: 564, h: 66 }, { fontSize: 10, ...themed(theme, { color: "bodyColor" }) }, 2, "caption"));
    }
    return base("photos", "photos4", p.title, els);
}

// ---- seasonal management slides (native shapes + text + table, all editable)
// A card body is a heading plus short lines; CARD_PT text keeps one body line under ~36 (key points) or ~48
// (brooding) characters on one line. Card heights fit 3 lines (heading + 2 body lines).
export type CardPoint = { heading: string; body: string };
const CARD_PT = 15;
const CARD_H = 112;

const shape = (kind: ShapeElement["shape"], r: { x: number; y: number; w: number; h: number }, style: ShapeElement["style"], z = 1): ShapeElement =>
    ({ id: newId(), kind: "shape", shape: kind, ...r, rotation: 0, z, style });

// A filled rounded card: bold coloured heading on the first line, bulleted body lines under it.
function card(p: CardPoint, label: string, r: { x: number; y: number; w: number; h: number }, theme: Theme): TextElement {
    const heading = `${label}${p.heading}`;
    const body = p.body.split("\n").map((l) => `• ${l}`).join("\n");
    const runs: TextRun[] = [themedRun(theme, heading, "accent2", { b: true }), { t: `\n${body}` }];
    return { ...text(`${heading}\n${body}`, r, { fontSize: CARD_PT, radius: 16, ...themed(theme, { color: "bodyColor", fill: "tableStripe", borderColor: "cardBorder" }) }, 3), runs };
}

// 5 numbered cards around a centre circle: 2 left, 2 right, 1 under the circle. Subtitle under the title, footer line.
export function keyPointsSlide(p: { title: string; subtitle: string; centre: string; points: CardPoint[]; footer: string; source?: string }, theme: Theme): Slide {
    const W = 430, cx = 640, cy = 304, r = 130, ring = 146;
    const left = 64, right = 1216 - W, rows = [168, 336], bottomY = 470;
    const slots = [[left, rows[0]], [left, rows[1]], [right, rows[0]], [right, rows[1]], [cx - W / 2, bottomY]];
    const els: SlideElement[] = [
        ...header(p.title, theme),
        text(p.subtitle, { x: 64, y: 104, w: 1060, h: 34 }, { fontSize: 15, bold: true, ...themed(theme, { color: "mutedColor" }) }),
        shape("ellipse", { x: cx - ring, y: cy - ring, w: 2 * ring, h: 2 * ring }, themed(theme, { fill: "accent@40" }), 1),
        shape("ellipse", { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, themed(theme, { fill: "accent2" }), 2),
        // unfilled text box sized to its (3) lines, so it sits centred in the circle in the app and in PowerPoint
        text(p.centre, { x: cx - 110, y: cy - 56, w: 220, h: 112 }, { fontSize: 20, bold: true, align: "center", ...themed(theme, { color: "onAccent" }) }, 3),
    ];
    // connectors (thin bars, drawn the same in the app and in PowerPoint) from each side card to the circle edge,
    // and from the circle down to the bottom card
    for (const [x, y] of slots.slice(0, 4)) {
        const ly = y + CARD_H / 2, dy = ly - cy, dx = Math.sqrt(Math.max(0, r * r - dy * dy));
        const x1 = Math.round(x === left ? left + W : cx + dx), x2 = Math.round(x === left ? cx - dx : right);
        els.push(shape("rect", { x: x1, y: ly - 2, w: x2 - x1, h: 4 }, themed(theme, { fill: "accent" }), 0));
    }
    els.push(shape("rect", { x: cx - 2, y: cy + r, w: 4, h: bottomY - (cy + r) }, themed(theme, { fill: "accent" }), 0));
    p.points.slice(0, 5).forEach((pt, i) => els.push(card(pt, `${i + 1}. `, { x: slots[i][0], y: slots[i][1], w: W, h: CARD_H }, theme)));
    els.push(text(p.footer, { x: 64, y: 626, w: 1152, h: 36 }, { fontSize: 15, italic: true, align: "center", ...themed(theme, { color: "mutedColor" }) }));
    return base("custom", "keyPoints", p.title, els, p.source);
}

// Brooding sheet: temperature table (with its caption) and a note card on the left, 3 cards on the right,
// the centre message as a banner under both columns.
export function broodingSlide(p: { title: string; centre: string; sections: CardPoint[]; table: string[][]; tableTitle?: string; note?: CardPoint; source?: string }, theme: Theme): Slide {
    const LW = 540, RX = 636, RW = 1216 - RX, top = 128, bottom = 572, rowH = 34;
    const tableY = top + 36;
    const table: TableElement = { id: newId(), kind: "table", rows: p.table, headerRow: true, x: 64, y: tableY, w: LW, h: rowH * p.table.length, rotation: 0, z: 2, style: { fontSize: 13, ...themed(theme, { color: "bodyColor" }) } };
    const els: SlideElement[] = [
        ...header(p.title, theme),
        text(p.tableTitle ?? "Recommended brooding temperature", { x: 64, y: top, w: LW, h: 32 }, { fontSize: 15, bold: true, ...themed(theme, { color: "accent2" }) }),
        table,
    ];
    if (p.note) els.push(card(p.note, "", { x: 64, y: bottom - CARD_H, w: LW, h: CARD_H }, theme));
    const gap = (bottom - top - 3 * CARD_H) / 2;
    p.sections.slice(0, 3).forEach((s, i) => els.push(card(s, "", { x: RX, y: Math.round(top + i * (CARD_H + gap)), w: RW, h: CARD_H }, theme)));
    els.push(text(p.centre, { x: 380, y: 604, w: 520, h: 44 }, { fontSize: 18, bold: true, radius: 22, align: "center", ...themed(theme, { color: "onAccent", fill: "accent2" }) }, 3));
    return base("custom", "brooding", p.title, els, p.source);
}
