import { chartTableRows } from "./chart-link";
import { normalizeTable, tablePage } from "./table-merge";
import { newId, type TableMerge, type ChartElement, type ChartSeries, type ChartType, type ImageElement, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement, type TextRun } from "./model";
import { STD_ASSET_SIZE, STD_ASSETS, type StdAsset } from "./std-assets";
import { themed, themedRun, type ColorRole, type Theme } from "./themes";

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

// Thin ring outlines on the title background, as on the standard deck's title and section slides.
const rings = (theme: Theme, list: [number, number, number][]): ShapeElement[] =>
    list.map(([x, y, d]) => ({ id: newId(), kind: "shape", shape: "ellipse", x, y, w: d, h: d, rotation: 0, z: 0, style: themed(theme, { borderColor: "onTitle@26" }), slot: "ring", locked: true }));
const TITLE_RINGS: [number, number, number][] = [[694, 0, 694], [788, 94, 506], [960, -98, 352], [-120, 454, 440]];

export function titleSlide(p: { title: string; subtitle: string; presenter: string; department: string }, theme: Theme): Slide {
    return base("title", "title", p.title, [
        ...rings(theme, TITLE_RINGS),
        logo({ x: 76, y: 62, w: 116, h: 128 }),
        text(p.title, { x: 76, y: 240, w: 900, h: 80 }, { fontSize: 44, bold: true, font: "title", ...themed(theme, { color: "onTitle" }) }, 2, "title"),
        text(p.subtitle, { x: 76, y: 322, w: 900, h: 80 }, { fontSize: 44, bold: true, font: "title", ...themed(theme, { color: "accent" }) }, 2, "subtitle"),
        text("Presented by:", { x: 76, y: 458, w: 600, h: 30 }, { fontSize: 12, bold: true, ...themed(theme, { color: "onTitleMuted" }) }, 2, "presenterLabel"),
        text(p.presenter, { x: 76, y: 500, w: 900, h: 46 }, { fontSize: 22, bold: true, ...themed(theme, { color: "onTitle" }) }, 2, "presenter"),
        text(p.department, { x: 76, y: 556, w: 900, h: 36 }, { fontSize: 14, ...themed(theme, { color: "onTitleMuted" }) }, 2, "department"),
    ]);
}

// A bundled picture (std-assets.ts) fitted into `box` at its own aspect ratio, centred.
export function stdPicture(uri: StdAsset, box: { x: number; y: number; w: number; h: number }, slot: string, z = 2): ImageElement {
    const n = STD_ASSET_SIZE[uri];
    const k = Math.min(box.w / n.w, box.h / n.h);
    const w = Math.round(n.w * k), h = Math.round(n.h * k);
    return { id: newId(), kind: "image", uri, naturalW: n.w, naturalH: n.h, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + (box.h - h) / 2), w, h, rotation: 0, z, style: {}, slot };
}

// Section divider: group logo, dot, title on the left; the standard deck's picture on the right inside a soft circle
// (without a picture: the empty panel the officer can fill).
// The white rounded frame behind a section picture, as on the standard deck.
export const FRAME_PAD = 8;
const framed = (pic: ImageElement, theme: Theme): ShapeElement =>
    ({ ...shape("roundRect", { x: pic.x - FRAME_PAD, y: pic.y - FRAME_PAD, w: pic.w + 2 * FRAME_PAD, h: pic.h + 2 * FRAME_PAD }, { radius: 22, ...themed(theme, { fill: "onTitle" }) }, 1), slot: "frame" });
export function sectionSlide(p: { title: string; picture?: StdAsset }, theme: Theme): Slide {
    const pic: SlideElement[] = p.picture
        ? [
            { id: newId(), kind: "shape", shape: "ellipse", x: 774, y: 126, w: 470, h: 470, rotation: 0, z: 1, style: themed(theme, { fill: "onTitle@14" }), slot: "glow" },
            framed(stdPicture(p.picture, { x: 808, y: 150, w: 420, h: 420 }, "panel"), theme),
            stdPicture(p.picture, { x: 808, y: 150, w: 420, h: 420 }, "panel"),
        ]
        : [{ id: newId(), kind: "shape", shape: "roundRect", x: 850, y: 150, w: 360, h: 420, rotation: 0, z: 1, style: { radius: 24, ...themed(theme, { fill: "onTitle@22" }) }, slot: "panel" }];
    return base("section", "section", p.title, [
        ...rings(theme, TITLE_RINGS),
        { ...stdPicture(STD_ASSETS.groupLogo, { x: 84, y: 64, w: 102, h: 102 }, "logo", 5), locked: true },
        { id: newId(), kind: "shape", shape: "ellipse", x: 90, y: 222, w: 24, h: 24, rotation: 0, z: 1, style: { radius: 12, ...themed(theme, { fill: "accent" }) }, slot: "dot" },
        text(p.title, { x: 90, y: 260, w: 620, h: 200 }, { fontSize: 44, bold: true, font: "title", ...themed(theme, { color: "onTitle" }) }, 2, "title"),
        ...pic,
    ]);
}

export function contentsSlide(p: { items: string[] }, theme: Theme): Slide {
    const half = Math.ceil(p.items.length / 2);
    // Up to 7 rows keep the 74-unit pitch; longer lists shrink the pitch so the last row stays on the slide.
    const step = Math.min(74, Math.floor((700 - 140) / Math.max(1, half)));
    const h = Math.min(58, step - 10);
    const items: SlideElement[] = p.items.map((t, i) => {
        const col = i < half ? 0 : 1, row = i < half ? i : i - half;
        // white cards with a border, the number in the accent colour (as the standard deck)
        const num = `${i + 1}. `;
        return { ...text(`${num}${t}`, { x: 54 + col * 603, y: 140 + row * step, w: 570, h }, { fontSize: h < 50 ? 15 : 17, radius: 12, ...themed(theme, { color: "bodyColor", fill: "cardFill", borderColor: "cardBorder" }) }), runs: [themedRun(theme, num, "titleColor", { b: true }), { t }] };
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

// ---- standard deck layouts (Nafi-Ul-Habib_Nov_2026.pptx)

export const cardShape = (r: { x: number; y: number; w: number; h: number }, theme: Theme, slot: string, fill: ColorRole = "cardFill", radius = 16): ShapeElement =>
    ({ ...shape("roundRect", r, { radius, ...themed(theme, { fill, borderColor: "cardBorder" }) }, 1), slot });

// One card per line ("Targets", "Continue……"): a white card, a coloured dot and the line with its number in the accent
// colour. Lines are text elements with slot "item" (in order); setListItems rewrites them.
export const LIST_TOP = 136, LIST_STEP = 76, LIST_H = 64;
// Text boxes are top-aligned: the box is one line tall and centred in its card, so the line sits in the middle.
const itemPt = (h: number) => (h < 50 ? 15 : 17);
const itemTextBox = (y: number, h: number) => {
    const th = Math.min(h, Math.round(itemPt(h) * (720 / 540) * 1.15 + 14));
    return { x: 120, y: Math.round(y + (h - th) / 2), w: 1090, h: th };
};
function listItemEls(lines: string[], theme: Theme, dot: ColorRole): SlideElement[] {
    const step = lines.length > 7 ? Math.max(44, Math.floor((700 - LIST_TOP) / lines.length)) : LIST_STEP;
    const h = Math.min(LIST_H, step - 10);
    return lines.flatMap((line, i) => {
        const y = LIST_TOP + i * step;
        const num = /^\s*\d+\.\s*/.exec(line)?.[0] ?? "";
        const runs: TextRun[] = num ? [themedRun(theme, num, "titleColor", { b: true }), { t: line.slice(num.length) }] : [{ t: line }];
        return [
            cardShape({ x: 54, y, w: 1173, h }, theme, "item:card", "cardFill", 12),
            { ...shape("ellipse", { x: 77, y: y + h / 2 - 11, w: 22, h: 22 }, themed(theme, { fill: dot }), 2), slot: "item:dot" },
            { ...text(line, itemTextBox(y, h), { fontSize: itemPt(h), ...themed(theme, { color: "bodyColor" }) }, 3, "item"), runs },
        ];
    });
}
export function cardListSlide(p: { title: string; lines: string[]; dot?: ColorRole; source?: string }, theme: Theme): Slide {
    return base("custom", "cardList", p.title, [...header(p.title, theme), ...listItemEls(p.lines, theme, p.dot ?? "chart3")], p.source);
}
// The list's lines (item texts top to bottom).
export const listItems = (s: Slide): TextElement[] => s.elements.filter((e): e is TextElement => e.kind === "text" && e.slot === "item").sort((a, b) => a.y - b.y);
// A card list with other lines: cards, dots and texts rebuilt in the same colours (no theme needed).
export function setListItems(s: Slide, lines: string[]): Slide {
    const old = listItems(s);
    const card = s.elements.find((e) => e.slot === "item:card"), dot = s.elements.find((e) => e.slot === "item:dot");
    if (!old.length || !card || !dot) return s;
    const kept = s.elements.filter((e) => e.slot !== "item" && e.slot !== "item:card" && e.slot !== "item:dot");
    const step = lines.length > 7 ? Math.max(44, Math.floor((700 - LIST_TOP) / lines.length)) : LIST_STEP;
    const h = Math.min(LIST_H, step - 10);
    const numRun = old[0].runs?.[0];
    const els = lines.flatMap((line, i): SlideElement[] => {
        const y = LIST_TOP + i * step;
        const num = /^\s*\d+\.\s*/.exec(line)?.[0] ?? "";
        const runs: TextRun[] = num && numRun ? [{ ...numRun, t: num }, { t: line.slice(num.length) }] : [{ t: line }];
        return [
            { ...card, id: newId(), y, h },
            { ...dot, id: newId(), y: y + h / 2 - dot.h / 2 },
            { ...old[0], id: newId(), text: line, runs, ...itemTextBox(y, h), style: { ...old[0].style, fontSize: itemPt(h) } },
        ];
    });
    return { ...s, elements: [...kept, ...els] };
}

// "Working Area": the intro line, one card per area (number in the accent colour, name in bold) and a picture card on
// the right for the officer's area map.
export function workingAreaSlide(p: { areas: string[] }, theme: Theme): Slide {
    const list = p.areas.length ? p.areas.slice(0, 4) : ["", "", ""];
    const step = list.length > 3 ? 96 : 124, h = step - 24;
    const els: SlideElement[] = [
        ...header("Working Area", theme),
        text("This year My working area was :", { x: 54, y: 152, w: 540, h: 44 }, { fontSize: 18, ...themed(theme, { color: "mutedColor" }) }, 2, "subtitle"),
        photoCard({ x: 639, y: 145, w: 588, h: 516 }, theme),
    ];
    list.forEach((a, i) => {
        const y = 226 + i * step, num = `${i + 1}.`;
        els.push(cardShape({ x: 54, y, w: 536, h }, theme, "item:card", "cardFill", 16));
        els.push({ ...text(`${num}${a}`, { x: 88, y: y + Math.round((h - 50) / 2), w: 490, h: 50 }, { fontSize: 26, bold: true, ...themed(theme, { color: "titleColor" }) }, 3, "item"), runs: [themedRun(theme, num, "accent"), { t: a }] });
    });
    return base("custom", "workingArea", "Working Area", els);
}

// "Market Visit": four cards, a photo on the left of each and the farm's name, capacity and location beside it.
export function marketVisitSlide(p: { title: string; subtitle: string; caption: string }, theme: Theme): Slide {
    const els: SlideElement[] = [...header(p.title, theme), text(p.subtitle, { x: 54, y: 104, w: 1060, h: 40 }, { fontSize: 15, ...themed(theme, { color: "mutedColor" }) }, 2, "subtitle")];
    for (const [x, y] of [[54, 168], [655, 168], [54, 437], [655, 437]]) {
        els.push(cardShape({ x, y, w: 572, h: 245 }, theme, "card", "cardFill", 18));
        els.push({ ...photoCard({ x: x + 30, y: y + 28, w: 324, h: 189 }, theme), z: 2 });
        els.push(text(p.caption, { x: x + 366, y: y + 50, w: 196, h: 150 }, { fontSize: 13, ...themed(theme, { color: "mutedColor" }) }, 3, "caption"));
    }
    return base("photos", "marketVisit", p.title, els);
}

// "Thank You All": the standard deck's photo across the slide, its grid of light squares and a white band with the words.
export function thankYouSlide(p: { title: string }, theme: Theme): Slide {
    const cell = (c: number, r: number, fill: ColorRole): ShapeElement => ({ ...shape("rect", { x: c * 256, y: r * 120, w: 256, h: 120 }, themed(theme, { fill }), 2), slot: "tile" });
    const els: SlideElement[] = [
        stdPicture(STD_ASSETS.thankYou, { x: 0, y: 0, w: 1280, h: 720 }, "picture", 0),
        cell(0, 0, "tableStripe"), cell(4, 0, "gridColor"), cell(4, 4, "cardFill"), cell(0, 5, "accent@99"), cell(4, 5, "chart3@33"),
        { ...shape("rect", { x: 0, y: 240, w: 768, h: 240 }, themed(theme, { fill: "cardFill" }), 2), slot: "band" },
        text(p.title, { x: 70, y: 292, w: 680, h: 130 }, { fontSize: 54, bold: true, italic: true, font: "title", ...themed(theme, { color: "titleColor" }) }, 3, "title"),
    ];
    return base("custom", "thankYou", p.title, els);
}

// ---- month cards ("Faced with problems from Jan To Dec"): 12 cards, 4 x 3, as on the standard deck. Each card is
// one text: "<Month>:" in bold title colour, then that month's text on the next line. Months after `current`
// (0-11) sit on a tinted card. month-merge.ts and the AI drafts read and write the cards through these helpers.
export const MONTH_CARD = "month";
export function monthCardsSlide(p: { title: string; months: string[]; values: string[]; current?: number; source?: string }, theme: Theme): Slide {
    const els: SlideElement[] = [...header(p.title, theme)];
    p.months.forEach((m, i) => {
        const x = 54 + (i % 4) * 299, y = 140 + Math.floor(i / 4) * 188;
        const later = p.current != null && i > p.current;
        els.push(cardShape({ x, y, w: 276, h: 163 }, theme, `${MONTH_CARD}:card`, later ? "tableStripe" : "cardFill", 16));
        const label = `${m}:`, value = p.values[i] ?? "";
        els.push({ ...text(`${label}\n${value}`, { x: x + 28, y: y + 22, w: 228, h: 124 }, { fontSize: 16, ...themed(theme, { color: "bodyColor" }) }, 3, MONTH_CARD), runs: [themedRun(theme, label, "titleColor", { b: true }), { t: `\n${value}` }] });
    });
    return base("custom", "monthCards", p.title, els, p.source);
}
export const monthCards = (s: Slide): TextElement[] =>
    s.elements.filter((e): e is TextElement => e.kind === "text" && e.slot === MONTH_CARD).sort((a, b) => a.y - b.y || a.x - b.x);
// A card's label ("January") and its text.
export function monthCardParts(e: TextElement): { label: string; value: string } {
    const i = e.text.indexOf(":");
    return i < 0 ? { label: e.text.trim(), value: "" } : { label: e.text.slice(0, i).trim(), value: e.text.slice(i + 1).replace(/\s*\n\s*/g, " ").trim() };
}
// The card with another text: its label run (formatting) kept.
export function withMonthCardValue(e: TextElement, value: string): TextElement {
    const i = e.text.indexOf(":");
    const label = i < 0 ? e.text : e.text.slice(0, i + 1);
    const first = e.runs?.[0];
    return { ...e, text: `${label}\n${value}`, runs: [{ ...(first ?? {}), t: label }, { t: `\n${value}` }] };
}
// The cards as "January: …" lines (AI drafts), or null when the slide has none.
export function monthCardLines(s: Slide): string | null {
    const cards = monthCards(s);
    return cards.length ? cards.map((e) => { const p = monthCardParts(e); return `${p.label}: ${p.value}`; }).join("\n") : null;
}
