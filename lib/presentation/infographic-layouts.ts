// AI infographics: the backend's JSON (ai.presentation.infographic, feed-reminder-up lib/ai/infographic.ts) as an
// editable slide of native shapes, text, a table and line icons. Five layouts: cycle, steps, timeline, comparison,
// tableCards; plus "grid" (numbered icon cards in 1-4 columns) used by Beautify's list redesign. Every colour comes from the theme with its role (theme switching restyles the slide), everything
// stays inside the 1280 x 720 slide, and text sizes are chosen so the text fits its box (Bangla measured wider).
// Pure: used by the app, the tests and the PowerPoint fixture.
import { ICON_PATHS, type IconName } from "./infographic-icons";
import { header, HEADER_TITLE } from "./layouts";
import { newId, SLIDE_H, SLIDE_W, type ImageElement, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement, type TextRun } from "./model";
import { contrastRatio, themed, themedRun, washRole, type ColorRole, type Theme } from "./themes";

export const INFOGRAPHIC_LAYOUTS = ["cycle", "steps", "timeline", "comparison", "tableCards"] as const;
export type InfographicLayout = (typeof INFOGRAPHIC_LAYOUTS)[number];
export const LAYOUT_NAMES: Record<InfographicLayout, string> = { cycle: "Cycle", steps: "Steps", timeline: "Timeline", comparison: "Comparison", tableCards: "Table + cards" };

export type InfographicItem = { heading: string; body: string; icon: string };
export type InfographicColumn = { heading: string; body?: string; icon: string; points: string[] };
type Head = { title: string; subtitle?: string; footer?: string };
export type Infographic =
    | (Head & { layout: "cycle"; centre?: string; items: InfographicItem[] })
    | (Head & { layout: "steps"; items: InfographicItem[] })
    | (Head & { layout: "timeline"; items: InfographicItem[] })
    | (Head & { layout: "comparison"; items: InfographicColumn[] })
    | (Head & { layout: "tableCards"; items: InfographicItem[]; table: string[][] })
    // Beautify only (not offered by the AI infographic): 1-8 numbered icon cards; `columns` 1 = a numbered list of rows.
    | (Head & { layout: "grid"; items: InfographicItem[]; columns?: number });

const PT = SLIDE_H / 540;           // units per point
const L = 64, R = SLIDE_W - 64;     // side margins
const W = R - L;                    // 1152
const FOOTER = { y: 640, h: 44 };
const BN = /[ঀ-৿]/;

export const isIconName = (n: string | undefined): n is IconName => !!n && Object.prototype.hasOwnProperty.call(ICON_PATHS, n);
const iconOf = (n: string): IconName => (isIconName(n) ? n : "lightbulb");

// ---------------------------------------------------------------- text measuring

// Rough height of `parts` (each its own paragraph run of lines) in a box `w` wide. Bangla lines are measured taller
// (it falls back to Nirmala UI / Vrinda in PowerPoint); its vowel signs make a code unit narrower than a Latin letter. Padding: app 6 units, PowerPoint 4 pt.
// `snug`: closer to what PowerPoint draws (used to centre a text box), not the safe estimate used for sizing.
export function textBoxHeight(parts: { text: string; pt: number; bold?: boolean }[], w: number, snug = false): number {
    let h = 0;
    for (const p of parts) {
        const bn = BN.test(p.text);
        const charW = p.pt * PT * (bn ? 0.5 : snug ? 0.48 : 0.52) * (p.bold ? 1.06 : 1);
        const per = Math.max(3, Math.floor((w - 14) / charW));
        const lines = p.text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil((l.length * (snug ? 1 : 1.08)) / per)), 0);
        h += lines * p.pt * PT * (bn ? (snug ? 1.3 : 1.42) : snug ? 1.2 : 1.22);
    }
    return Math.ceil(h + 14);
}

// The largest size in `sizes` (points, largest first) at which `make(size)` fits `h`; the smallest otherwise.
function fit(sizes: number[], w: number, h: number, make: (pt: number) => { text: string; pt: number; bold?: boolean }[]): number {
    for (const s of sizes) if (textBoxHeight(make(s), w) <= h) return s;
    return sizes[sizes.length - 1];
}

// ---------------------------------------------------------------- elements

let zNext = 1;
const z = () => zNext++;

const shape = (kind: ShapeElement["shape"], r: { x: number; y: number; w: number; h: number }, style: ShapeElement["style"], extra: Partial<ShapeElement> = {}): ShapeElement =>
    ({ id: newId(), kind: "shape", shape: kind, ...round(r), rotation: 0, z: z(), style, ...extra });

const text = (t: string, r: { x: number; y: number; w: number; h: number }, style: TextElement["style"], runs?: TextRun[], slot?: string): TextElement =>
    ({ id: newId(), kind: "text", text: t, ...(runs ? { runs } : {}), ...round(r), rotation: 0, z: z(), style, ...(slot ? { slot } : {}) });

const round = (r: { x: number; y: number; w: number; h: number }) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });

// A line icon (shape "icon") in a theme colour.
export function iconElement(name: string, r: { x: number; y: number; w: number; h: number }, theme: Theme, color: ColorRole = "onAccent"): ShapeElement {
    return shape("icon", r, themed(theme, { color }), { icon: iconOf(name) });
}

// A filled circle with an icon in the middle (icon at 55% of the circle).
function badge(name: string, cx: number, cy: number, d: number, theme: Theme, fill: ColorRole = "accent2", glyph: ColorRole = "onAccent"): SlideElement[] {
    const s = d * 0.54;
    return [
        shape("ellipse", { x: cx - d / 2, y: cy - d / 2, w: d, h: d }, themed(theme, { fill })),
        iconElement(name, { x: cx - s / 2, y: cy - s / 2, w: s, h: s }, theme, glyph),
    ];
}

const cardShape = (r: { x: number; y: number; w: number; h: number }, theme: Theme, fill: ColorRole = "cardFill") =>
    shape("roundRect", r, { radius: 16, ...themed(theme, { fill, borderColor: "cardBorder" }) });

// Heading (bold, accent2, 2 pt larger) + body as one text element with runs.
type HB = { heading: string; body: string };
const hbParts = (it: HB, s: number) => [{ text: it.heading, pt: s + 2, bold: true }, ...(it.body ? [{ text: it.body, pt: s }] : [])];
// One size for a group of cards (the largest at which every one fits `h`), so the cards look alike.
const groupSize = (items: HB[], sizes: number[], w: number, h: number) => Math.min(...items.map((it) => fit(sizes, w, h, (s) => hbParts(it, s))));
// The height the cards of a group need at `pt`: the tallest one.
const groupNeed = (items: HB[], pt: number, w: number) => Math.max(0, ...items.map((it) => textBoxHeight(hbParts(it, pt), w)));

// `r` is the space for the text; the box is the text's own height, centred vertically in that space.
function headed(it: HB, pt: number, r: { x: number; y: number; w: number; h: number }, theme: Theme, align: "left" | "center" = "left", middle = true): TextElement {
    // the box keeps the safe height; it is placed so the text as drawn (top-aligned) sits in the middle
    const th = Math.min(r.h, textBoxHeight(hbParts(it, pt), r.w));
    const drawn = Math.min(th, textBoxHeight(hbParts(it, pt), r.w, true));
    const y = middle ? Math.max(r.y, Math.min(r.y + r.h - th, r.y + (r.h - drawn) / 2)) : r.y;
    const t = it.body ? `${it.heading}\n${it.body}` : it.heading;
    const runs: TextRun[] = [themedRun(theme, it.heading, "accent2", { b: true }), ...(it.body ? [themedRun(theme, `\n${it.body}`, "bodyColor")] : [])];
    return text(t, { x: r.x, y, w: r.w, h: th }, { fontSize: pt, align, ...themed(theme, { color: "bodyColor" }) }, runs);
}

// Title (fitted to the header box), logo, optional subtitle; returns the y where content may start.
function head(g: Head, theme: Theme): { els: SlideElement[]; top: number } {
    const els = header(g.title, theme);
    const title = els.find((e): e is TextElement => e.kind === "text" && e.slot === "title")!;
    title.style = { ...title.style, fontSize: fit([30, 26, 22, 20], HEADER_TITLE.w, HEADER_TITLE.h + 8, (s) => [{ text: g.title, pt: s, bold: true }]) };
    title.z = z();
    els.forEach((e) => { if (e.kind === "image") e.z = 50; });
    if (!g.subtitle) return { els, top: 132 };
    const pt = fit([16, 15, 14, 13, 12], 1060, 34, (s) => [{ text: g.subtitle!, pt: s, bold: true }]);
    els.push(text(g.subtitle, { x: L, y: 104, w: 1060, h: 34 }, { fontSize: pt, bold: true, ...themed(theme, { color: "mutedColor" }) }, undefined, "subtitle"));
    return { els, top: 146 };
}

function footer(g: Head, theme: Theme): SlideElement[] {
    if (!g.footer) return [];
    const pt = fit([15, 14, 13, 12, 11], W, FOOTER.h, (s) => [{ text: g.footer!, pt: s }]);
    return [text(g.footer, { x: L, y: FOOTER.y, w: W, h: FOOTER.h }, { fontSize: pt, italic: true, align: "center", ...themed(theme, { color: "mutedColor" }) }, undefined, "footer")];
}

// ---------------------------------------------------------------- layouts

// 5 cards around a centre circle, clockwise from the top left (the 4th under the circle), connectors to the circle.
function cycle(g: Extract<Infographic, { layout: "cycle" }>, theme: Theme, top: number, bottom: number): SlideElement[] {
    const items = g.items.slice(0, 5);
    const CW = 430, CH = Math.min(140, Math.floor((bottom - top - 6 - 2 * 14) / 3));
    const y0 = top + Math.max(6, (bottom - top - 3 * CH - 2 * 14) / 2);
    const rows = [y0, y0 + CH + 14], low = y0 + 2 * (CH + 14);
    const left = L, right = R - CW, cx = SLIDE_W / 2;
    const cy = Math.round((rows[0] + rows[1] + CH) / 2);
    const ring = Math.min(140, (low - cy) - 8, cx - left - CW - 24), r = ring - 16;
    const els: SlideElement[] = [
        shape("ellipse", { x: cx - ring, y: cy - ring, w: 2 * ring, h: 2 * ring }, themed(theme, { fill: "accent@40" })),
        shape("ellipse", { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, themed(theme, { fill: "accent2" })),
    ];
    const centre = (g.centre ?? "").trim() || g.title.split(/\s+/).slice(0, 3).join(" ");
    const cw = 2 * r * 0.8;
    const cpt = fit([22, 20, 18, 16, 14, 12], cw, 2 * r * 0.72, (s) => [{ text: centre, pt: s, bold: true }]);
    const ch = Math.min(2 * r * 0.72, textBoxHeight([{ text: centre, pt: cpt, bold: true }], cw));
    els.push(text(centre, { x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch }, { fontSize: cpt, bold: true, align: "center", ...themed(theme, { color: "onAccent" }) }));
    const slots: [number, number][] = [[left, rows[0]], [right, rows[0]], [right, rows[1]], [cx - CW / 2, low], [left, rows[1]]];
    // connectors behind everything (z 0): side cards to the ring, ring to the bottom card
    for (const [x, y] of [0, 1, 2, 4].filter((k) => k < items.length).map((k) => slots[k])) {
        const ly = y + CH / 2, dy = ly - cy, dx = Math.sqrt(Math.max(0, ring * ring - dy * dy));
        const x1 = x === left ? left + CW : cx + dx, x2 = x === left ? cx - dx : right;
        els.push({ ...shape("rect", { x: x1, y: ly - 2, w: Math.max(4, x2 - x1), h: 4 }, themed(theme, { fill: "accent" })), z: 0 });
    }
    if (items.length >= 4) els.push({ ...shape("rect", { x: cx - 2, y: cy + ring, w: 4, h: Math.max(4, low - (cy + ring)) }, themed(theme, { fill: "accent" })), z: 0 });
    const d = Math.min(64, CH - 36), tw = CW - 30 - d - 12;
    const list = items.map((it, i) => ({ heading: `${i + 1}. ${it.heading}`, body: it.body }));
    const pt = groupSize(list, [15, 14, 13, 12, 11, 10], tw, CH - 16);
    items.forEach((it, i) => {
        const [x, y] = slots[i];
        els.push(cardShape({ x, y, w: CW, h: CH }, theme, "tableStripe"));
        els.push(...badge(it.icon, x + 18 + d / 2, y + CH / 2, d, theme, i % 2 ? "accent" : "accent2"));
        els.push(headed(list[i], pt, { x: x + 30 + d, y: y + 8, w: tw, h: CH - 16 }, theme));
    });
    return els;
}

// Numbered cards in a row with chevrons between them and a badge on each card's top edge; the cards are as tall as
// their text needs and the row is centred in the space.
function steps(g: Extract<Infographic, { layout: "steps" }>, theme: Theme, top: number, bottom: number): SlideElement[] {
    const items = g.items.slice(0, 5);
    const n = Math.max(1, items.length), gap = 40, d = 84;
    const cw = (W - (n - 1) * gap) / n, tw = cw - 24;
    const inner = d / 2 + 42;                       // badge half + "STEP n" line
    const room = bottom - top - d / 2 - 10;         // card height available
    const pt = groupSize(items, n >= 5 ? [15, 14, 13, 12, 11, 10] : [18, 17, 16, 15, 14, 13, 12, 11], tw, room - inner - 16);
    const h = Math.min(room, Math.max(260, inner + groupNeed(items, pt, tw) + 28));
    const y = top + d / 2 + 10 + (room - h) / 2;
    const els: SlideElement[] = [];
    items.forEach((it, i) => {
        const x = L + i * (cw + gap);
        els.push(cardShape({ x, y, w: cw, h }, theme));
        els.push(...badge(it.icon, x + cw / 2, y, d, theme, "accent2"));
        els.push(text(`STEP ${i + 1}`, { x: x + 8, y: y + d / 2 + 8, w: cw - 16, h: 28 }, { fontSize: 12, bold: true, align: "center", ...themed(theme, { color: "accent" }) }));
        els.push(headed(it, pt, { x: x + 12, y: y + inner, w: tw, h: h - inner - 12 }, theme, "center", false));
        if (i < n - 1) els.push(iconElement("chevron-right", { x: x + cw + 4, y: y + h / 2 - 16, w: gap - 8, h: 32 }, theme, "accent"));
    });
    return els;
}

// A line across the slide with a badge per item; the time (heading) in a pill above, the text in a card below.
function timeline(g: Extract<Infographic, { layout: "timeline" }>, theme: Theme, top: number, bottom: number): SlideElement[] {
    const items = g.items.slice(0, 6);
    const n = Math.max(1, items.length), slot = W / n, d = n >= 6 ? 56 : 64, cw = slot - 16;
    const pillH = 46, above = pillH + 22 + d / 2 + d / 2 + 18;      // pill top to card top
    const room = bottom - top - 4 - above;
    const bodies = items.map((it) => ({ heading: "", body: it.body }));
    const sizes = n >= 5 ? [15, 14, 13, 12, 11, 10] : [17, 16, 15, 14, 13, 12, 11];
    const pt = Math.min(...bodies.map((b) => fit(sizes, cw - 16, room - 16, (s) => [{ text: b.body, pt: s }])));
    const need = Math.max(...bodies.map((b) => textBoxHeight([{ text: b.body, pt }], cw - 16)));
    const cardH = Math.min(room, Math.max(150, need + 28));
    const pillY = top + 4 + (room - cardH) / 2, lineY = pillY + pillH + 22 + d / 2, cardY = lineY + d / 2 + 18;
    const ppt = Math.min(...items.map((it) => fit([16, 15, 14, 13, 12, 11, 10], cw, pillH, (s) => [{ text: it.heading, pt: s, bold: true }])));
    const els: SlideElement[] = [shape("rect", { x: L, y: lineY - 3, w: W, h: 6 }, themed(theme, { fill: "accent" }))];
    items.forEach((it, i) => {
        const cx = L + slot * (i + 0.5), x = cx - cw / 2;
        els.push(text(it.heading, { x, y: pillY, w: cw, h: pillH }, { fontSize: ppt, bold: true, align: "center", radius: 23, ...themed(theme, { color: "onAccent", fill: "accent2" }) }));
        els.push(shape("rect", { x: cx - 2, y: pillY + pillH, w: 4, h: lineY - pillY - pillH }, themed(theme, { fill: "accent2" })));
        els.push(...badge(it.icon, cx, lineY, d, theme, i % 2 ? "accent" : "accent2"));
        els.push(cardShape({ x, y: cardY, w: cw, h: cardH }, theme, "tableStripe"));
        const th = Math.min(cardH - 16, textBoxHeight([{ text: it.body, pt }], cw - 16));
        const drawn = Math.min(th, textBoxHeight([{ text: it.body, pt }], cw - 16, true));
        els.push(text(it.body, { x: x + 8, y: Math.max(cardY + 8, Math.min(cardY + cardH - 8 - th, cardY + (cardH - drawn) / 2)), w: cw - 16, h: th }, { fontSize: pt, align: "center", ...themed(theme, { color: "bodyColor" }) }));
    });
    return els;
}

// 2-3 columns: a coloured header with icon and heading, an optional line, then the points as bullets.
function comparison(g: Extract<Infographic, { layout: "comparison" }>, theme: Theme, top: number, bottom: number): SlideElement[] {
    const cols = g.items.slice(0, 3);
    const n = Math.max(1, cols.length), gap = 32, headH = 92;
    const cw = (W - (n - 1) * gap) / n, tw = cw - 32, room = bottom - top - 6;
    const pointsOf = (c: InfographicColumn) => c.points.slice(0, 5).map((p) => `• ${p}`).join("\n");
    const partsOf = (c: InfographicColumn, s: number) => [...(c.body ? [{ text: c.body, pt: s }] : []), { text: pointsOf(c), pt: s }];
    const sizes = n === 3 ? [18, 17, 16, 15, 14, 13, 12, 11, 10] : [20, 19, 18, 17, 16, 15, 14, 13, 12, 11];
    const pt = Math.min(...cols.map((c) => fit(sizes, tw, room - headH - 28 - (c.body ? 6 : 0), (s) => partsOf(c, s))));
    const need = Math.max(...cols.map((c) => textBoxHeight(partsOf(c, pt), tw) + (c.body ? 6 : 0)));
    const h = Math.min(room, Math.max(300, headH + need + 36));
    const y = top + 6 + (room - h) / 2;
    const hx = 98, hw = cw - hx - 14;
    // the middle column stands out in the accent colour when white (onAccent) text reads well on it
    const second: ColorRole = contrastRatio(theme.accent, theme.onAccent) >= 3 ? "accent" : "titleColor";
    const hpt = Math.min(...cols.map((c) => fit([24, 22, 20, 18, 16, 14, 13], hw, headH - 12, (s) => [{ text: c.heading, pt: s, bold: true }])));
    const els: SlideElement[] = [];
    cols.forEach((c, i) => {
        const x = L + i * (cw + gap);
        els.push(cardShape({ x, y, w: cw, h }, theme));
        els.push(shape("roundRect", { x, y, w: cw, h: headH }, { radius: 16, ...themed(theme, { fill: i === 1 ? second : "accent2" }) }));
        els.push(...badge(c.icon, x + 24 + 30, y + headH / 2, 60, theme, "onAccent@30", "onAccent"));
        const hh = Math.min(headH - 12, textBoxHeight([{ text: c.heading, pt: hpt, bold: true }], hw));
        els.push(text(c.heading, { x: x + hx, y: y + (headH - hh) / 2, w: hw, h: hh }, { fontSize: hpt, bold: true, ...themed(theme, { color: "onAccent" }) }));
        let by = y + headH + 16;
        if (c.body) {
            const bh = textBoxHeight([{ text: c.body, pt }], tw);
            els.push(text(c.body, { x: x + 16, y: by, w: tw, h: bh }, { fontSize: pt, italic: true, ...themed(theme, { color: "mutedColor" }) }));
            by += bh + 6;
        }
        els.push(text(pointsOf(c), { x: x + 16, y: by, w: tw, h: Math.max(30, y + h - 14 - by) }, { fontSize: pt, ...themed(theme, { color: "bodyColor" }) }));
    });
    return els;
}

// A table on the left (header row first), cards with icons on the right; both centred in the space.
function tableCards(g: Extract<Infographic, { layout: "tableCards" }>, theme: Theme, top: number, bottom: number): SlideElement[] {
    const rows = normTable(g.table);
    const items = g.items.slice(0, 4);
    const room = bottom - top - 6;
    const tw = 640, tx = L, cols = Math.max(1, ...rows.map((r) => r.length));
    const rowH = Math.max(34, Math.min(56, Math.floor(room / Math.max(1, rows.length))));
    const th = Math.min(room, rowH * rows.length);
    // the size at which the longest cell fits its column on one or two lines
    const longest = rows.flat().reduce((a, c) => (c.length > a.length ? c : a), "");
    const tpt = fit([16, 15, 14, 13, 12, 11, 10], tw / cols, rowH - 4, (s) => [{ text: longest, pt: s }]);
    const table: TableElement = { id: newId(), kind: "table", rows, headerRow: true, x: tx, y: Math.round(top + 6 + (room - th) / 2), w: tw, h: th, rotation: 0, z: z(), style: { fontSize: tpt, ...themed(theme, { color: "bodyColor" }) }, slot: "table" };
    const els: SlideElement[] = [table];
    const cx = tx + tw + 32, cw = R - cx, n = Math.max(1, items.length), gap = 14;
    const maxCh = (room - (n - 1) * gap) / n, d = Math.min(56, maxCh - 24), tw2 = cw - 26 - d - 10;
    const pt = groupSize(items, [16, 15, 14, 13, 12, 11, 10], tw2, maxCh - 12);
    const ch = Math.min(maxCh, Math.max(d + 28, groupNeed(items, pt, tw2) + 20));
    const y0 = top + 6 + (room - (n * ch + (n - 1) * gap)) / 2;
    items.forEach((it, i) => {
        const y = y0 + i * (ch + gap);
        els.push(cardShape({ x: cx, y, w: cw, h: ch }, theme, "tableStripe"));
        els.push(...badge(it.icon, cx + 14 + d / 2, y + ch / 2, d, theme, i % 2 ? "accent" : "accent2"));
        els.push(headed(it, pt, { x: cx + 26 + d, y: y + 6, w: tw2, h: ch - 12 }, theme));
    });
    return els;
}

// Numbered icon cards (Beautify's list redesign): up to 8 items in `columns` columns (default: 3 for 3, 5 and 6 items,
// 2 otherwise); a short last row is centred. Each card: a number badge, an icon in a tinted circle and the heading +
// text. 1-2 columns: badge and icon on the left, the text beside them; 3-4 columns: badge and icon on top, the text
// under them. One text size for all cards; the cards fill the space evenly.
function grid(g: Extract<Infographic, { layout: "grid" }>, theme: Theme, top: number, bottom: number): SlideElement[] {
    const items = g.items.slice(0, 8);
    const n = Math.max(1, items.length);
    const cols = Math.max(1, Math.min(n, 4, Math.round(g.columns ?? (n === 3 || n === 5 || n === 6 ? 3 : 2))));
    const rows = Math.ceil(n / cols);
    const gapX = 24, gapY = rows >= 4 ? 14 : 20;
    const cw = (W - (cols - 1) * gapX) / cols;
    const room = bottom - top - 8;
    const maxCh = (room - (rows - 1) * gapY) / rows;
    const stacked = cols >= 3;
    const pad = 18;
    const d = Math.round(Math.max(28, Math.min(stacked ? 52 : 60, stacked ? 52 : maxCh - 28, maxCh - 14)));   // number badge
    const ic = Math.round(d * 0.82);                                                                            // icon circle
    const tx = stacked ? pad : pad + d + 12 + ic + 16;
    const tw = cw - tx - pad;
    const textTop = stacked ? 14 + d + 12 : 10;
    const room2 = maxCh - textTop - (stacked ? 12 : 10);
    // one column (a numbered list): the heading in its own column beside the text, each on one or two lines
    const oneCol = cols === 1;
    const hw = oneCol ? Math.round(Math.min(360, tw * 0.35)) : 0, bw = tw - hw - 20;
    const rowParts = (it: HB, s: number) => [{ text: it.heading, pt: s, bold: true }];
    const sizes = oneCol ? [18, 17, 16, 15, 14, 13, 12, 11, 10] : stacked ? [16, 15, 14, 13, 12, 11, 10] : n <= 4 ? [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10] : [17, 16, 15, 14, 13, 12, 11, 10];
    // a row: the headings' size, and the texts' (no larger than the headings)
    const hpt = oneCol ? Math.min(...items.map((it) => fit([20, ...sizes.slice(0, -1)], hw, room2, (s) => rowParts(it, s)))) : 0;
    const pt = oneCol ? Math.min(hpt, ...items.filter((it) => it.body).map((it) => fit(sizes, bw, room2, (s) => [{ text: it.body, pt: s }]))) : groupSize(items, sizes, tw, room2);
    const need = oneCol ? Math.max(...items.map((it) => Math.max(textBoxHeight(rowParts(it, hpt), hw), it.body ? textBoxHeight([{ text: it.body, pt }], bw) : 0))) : groupNeed(items, pt, tw);
    const ch = Math.min(maxCh, Math.max(stacked ? textTop + need + 14 : Math.max(d + 20, need + 20), stacked ? 190 : oneCol ? 76 : 150));
    const y0 = top + 8 + (room - (rows * ch + (rows - 1) * gapY)) / 2;
    const npt = fit([22, 20, 18, 16, 14, 12], d, d, (s) => [{ text: "08", pt: s, bold: true }]);
    const els: SlideElement[] = [];
    items.forEach((it, i) => {
        const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - cols * (rows - 1) : cols;
        const x0 = L + (W - (inRow * cw + (inRow - 1) * gapX)) / 2;
        const x = x0 + (i % cols) * (cw + gapX), y = y0 + row * (ch + gapY);
        els.push(cardShape({ x, y, w: cw, h: ch }, theme));
        // number badge
        const bx = x + pad, by = stacked ? y + 14 : y + (ch - d) / 2;
        els.push(shape("ellipse", { x: bx, y: by, w: d, h: d }, themed(theme, { fill: "accent2" })));
        const num = String(i + 1).padStart(2, "0");
        const nh = Math.min(d, textBoxHeight([{ text: num, pt: npt, bold: true }], d, true));
        els.push(text(num, { x: bx, y: by + (d - nh) / 2, w: d, h: nh }, { fontSize: npt, bold: true, align: "center", ...themed(theme, { color: "onAccent" }) }));
        // icon in a tinted circle: beside the badge, or top right of a stacked card
        const cx = stacked ? x + cw - pad - ic : bx + d + 12, cy = stacked ? by + (d - ic) / 2 : y + (ch - ic) / 2;
        const s = ic * 0.56;
        els.push(shape("ellipse", { x: cx, y: cy, w: ic, h: ic }, themed(theme, { fill: "accent@30" })));
        els.push(iconElement(it.icon, { x: cx + (ic - s) / 2, y: cy + (ic - s) / 2, w: s, h: s }, theme, "accent2"));
        if (!oneCol) {
            els.push(headed(it, pt, { x: x + tx, y: y + textTop, w: tw, h: ch - textTop - (stacked ? 12 : 10) }, theme, "left", !stacked));
            return;
        }
        // a row: heading and text each centred in the row's height
        const middle = (t: string, w: number, size: number, bold: boolean) => {
            const th = Math.min(ch - 8, textBoxHeight([{ text: t, pt: size, bold }], w));
            const drawn = Math.min(th, textBoxHeight([{ text: t, pt: size, bold }], w, true));
            return Math.max(y + 4, Math.min(y + ch - 4 - th, y + (ch - drawn) / 2));
        };
        const hh = Math.min(ch - 8, textBoxHeight(rowParts(it, hpt), hw));
        els.push(text(it.heading, { x: x + tx, y: middle(it.heading, hw, hpt, true), w: hw, h: hh }, { fontSize: hpt, bold: true, ...themed(theme, { color: "accent2" }) }));
        if (it.body) {
            const bh = Math.min(ch - 8, textBoxHeight([{ text: it.body, pt }], bw));
            els.push(text(it.body, { x: x + tx + hw + 20, y: middle(it.body, bw, pt, false), w: bw, h: bh }, { fontSize: pt, ...themed(theme, { color: "bodyColor" }) }));
        }
    });
    return els;
}

const normTable = (t: string[][]): string[][] => {
    const rows = (t ?? []).slice(0, 8).map((r) => (Array.isArray(r) ? r : []).slice(0, 4).map((c) => String(c ?? "").replace(/\s+/g, " ").trim()));
    const w = Math.max(1, ...rows.map((r) => r.length));
    return rows.filter((r) => r.some(Boolean)).map((r) => Array.from({ length: w }, (_, k) => r[k] ?? ""));
};

// ---------------------------------------------------------------- slide

// The layout's elements (no title, logo or footer) between `top` and `bottom`, 64 units from the slide's sides.
// Beautify uses it to redesign a slide in place (keeping the slide's own title and logo).
export function infographicBody(g: Infographic, theme: Theme, top: number, bottom: number): SlideElement[] {
    return g.layout === "cycle" ? cycle(g, theme, top, bottom)
        : g.layout === "steps" ? steps(g, theme, top, bottom)
        : g.layout === "timeline" ? timeline(g, theme, top, bottom)
        : g.layout === "comparison" ? comparison(g, theme, top, bottom)
        : g.layout === "grid" ? grid(g, theme, top, bottom)
        : tableCards(g, theme, top, bottom);
}

// The infographic as a slide (type "custom", layoutId "infographic:<layout>"). `background`: a photo behind
// everything, covered by a wash of the theme's background so the text stays readable.
export function infographicSlide(g: Infographic, theme: Theme, opts: { background?: { uri: string; naturalW: number; naturalH: number } } = {}): Slide {
    zNext = 2;
    const { els, top } = head(g, theme);
    const foot = footer(g, theme);
    const bottom = foot.length ? FOOTER.y - 12 : SLIDE_H - 40;
    const body = infographicBody(g, theme, top, bottom);
    const back: SlideElement[] = [];
    if (opts.background) {
        const p = opts.background;
        const img = p.naturalW / p.naturalH, target = SLIDE_W / SLIDE_H;
        const cut = img > target ? { l: (1 - target / img) / 2, r: (1 - target / img) / 2, t: 0, b: 0 } : { l: 0, r: 0, t: (1 - img / target) / 2, b: (1 - img / target) / 2 };
        const photo: ImageElement = { id: newId(), kind: "image", uri: p.uri, naturalW: p.naturalW, naturalH: p.naturalH, crop: cut, flipH: false, flipV: false, x: 0, y: 0, w: SLIDE_W, h: SLIDE_H, rotation: 0, z: -2, style: {}, slot: "background" };
        // the lightest wash that keeps the slide's dark text readable over a mid-tone photo (was a fixed 82%, which
        // hid the photo); the cards carry their own fill
        back.push(photo, { ...shape("rect", { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H }, themed(theme, { fill: washRole(theme, "background", [theme.bodyColor, theme.titleColor]) })), z: -1, slot: "wash", locked: true });
    }
    return { id: newId(), type: "custom", layoutId: `infographic:${g.layout}`, title: g.title, transition: "fade", elements: [...back, ...els, ...body, ...foot] };
}

// ---------------------------------------------------------------- icon geometry (PowerPoint)

export type IconPoint = { x: number; y: number; moveTo?: boolean } | { x: number; y: number; curve: { type: "cubic"; x1: number; y1: number; x2: number; y2: number } } | { close: true };

// An icon's paths as custom-geometry points in inches inside a box `w` x `h` inches (pptxgenjs `points`).
export function iconPoints(name: string, w: number, h: number): IconPoint[] {
    const sx = w / 24, sy = h / 24;
    const out: IconPoint[] = [];
    for (const d of ICON_PATHS[iconOf(name)]) {
        for (const m of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
            const v = m[2].trim() ? m[2].trim().split(/\s+/).map(Number) : [];
            if (m[1] === "Z") out.push({ close: true });
            else if (m[1] === "M") out.push({ x: v[0] * sx, y: v[1] * sy, moveTo: true });
            else if (m[1] === "L") out.push({ x: v[0] * sx, y: v[1] * sy });
            else out.push({ x: v[4] * sx, y: v[5] * sy, curve: { type: "cubic", x1: v[0] * sx, y1: v[1] * sy, x2: v[2] * sx, y2: v[3] * sy } });
        }
    }
    return out;
}

// ---------------------------------------------------------------- suggestions

// Topic ideas for the infographic sheet, the deck's season first.
export const infographicTopics = (season: string): string[] => [`${season} management`, "Brooding management", "Biosecurity checklist", "Vaccination schedule"];
