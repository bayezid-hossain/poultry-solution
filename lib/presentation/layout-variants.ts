// Layout variants: other arrangements of a slide's content (title, section, text, chart + table, photos).
// Switching keeps every element and its content: elements are found by their slot (recorded by the templates,
// guessed for older slides), moved and resized; decoration shapes ("deco:*") belong to a variant and are
// replaced; elements with no slot (the officer's own) stay where they are. Pure functions.
import { LOGO_URI } from "./layouts";
import { STD_ASSETS } from "./std-assets";
import { newId, SLIDE_H, SLIDE_W, type ElementStyle, type Rect, type ShapeElement, type Slide, type SlideElement, type TextElement } from "./model";
import { themed, type ColorRole, type Theme } from "./themes";

export type LayoutVariant = { id: string; name: string };

const PT = SLIDE_H / 540;          // units per point
const GAP = 24;
const LEFT = 64, RIGHT = SLIDE_W - 64, TOP = 130, BOTTOM = SLIDE_H - 20;
const HEADER = { x: 64, y: 34, w: 1060, h: 72 };
const LOGO = { x: 1160, y: 22, w: 92, h: 102 };
const R = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });

// ---------------------------------------------------------------- text size

// Estimated height of `text` in a text box `w` wide at `size` pt (box padding 6 units, ~0.5 em per character,
// 1.15 line height). Rough on purpose: it only has to say whether text that fitted still fits.
export function estimateTextHeight(text: string, w: number, size: number): number {
    const px = size * PT;
    const perLine = Math.max(4, Math.floor((w - 12) / (px * 0.5)));
    const lines = text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
    return lines * px * 1.15 + 12;
}

// The largest size from `size` down to `min` (whole points) at which the text fits the box.
export function fitFontSize(text: string, w: number, h: number, size: number, min = 10): number {
    let s = Math.round(size);
    const floor = Math.min(min, s);
    while (s > floor && estimateTextHeight(text, w, s) > h) s--;
    return s;
}

// ---------------------------------------------------------------- slots

const isDeco = (e: SlideElement) => !!e.slot?.startsWith("deco:");
// Beautify's KPI cards (beautify-table.ts kpiStrip): slots "kpiStrip:card|bar|value|label". A layout keeps them where
// they are and lays the chart / table out below them.
export const KPI_STRIP_SLOT = "kpiStrip";
const isKpiStrip = (e: SlideElement) => !!e.slot?.startsWith(`${KPI_STRIP_SLOT}:`);
const STRIP_GAP = 20;
const isLogo = (e: SlideElement) => e.kind === "image" && (e.uri === LOGO_URI || e.uri === STD_ASSETS.groupLogo);
const area = (e: Rect) => e.w * e.h;
const bySize = <T extends Rect>(a: T[]) => [...a].sort((x, y) => area(y) - area(x));
const reading = <T extends Rect>(a: T[]) => [...a].sort((p, q) => (Math.abs(p.y - q.y) > 20 ? p.y - q.y : p.x - q.x));
const isHeaderTitle = (s: Slide, e: SlideElement) => e.kind === "text" && (e.text === s.title || (e.y < 110 && (e.style.fontSize ?? 0) >= 22));
const isPhoto = (e: SlideElement) => (e.kind === "shape" && e.shape === "roundRect") || (e.kind === "image" && !isLogo(e));

// An imported (or other free-form) slide that is laid out like a text slide: a header title, one main text box and
// at most two other small texts, a logo (small picture) or thin decoration lines, and nothing else (no table, chart,
// photo or card).
// It gets the text slide's layouts (Beautify and the Layout button).
export function isTextLike(slide: Slide): boolean {
    if (slide.type === "text") return true;
    if (slide.type !== "custom" || slide.layoutId.startsWith("infographic") || slide.layoutId === "keyPoints" || slide.layoutId === "brooding") return false;
    const els = slide.elements.filter((e) => !isLogo(e) && !isDeco(e) && e.slot !== "background" && e.slot !== "wash");
    // small pictures (an imported logo) may stay where they are; a photo makes it a photo slide
    if (els.some((e) => e.kind === "table" || e.kind === "chart" || (e.kind === "image" && area(e) > SLIDE_W * SLIDE_H * 0.05))) return false;
    if (els.some((e) => e.kind === "shape" && Math.min(e.w, e.h) > 12)) return false;
    const texts = els.filter((e): e is TextElement => e.kind === "text" && !!e.text.trim());
    const title = texts.find((e) => isHeaderTitle(slide, e));
    const rest = bySize(texts.filter((e) => e !== title));
    if (!title || !rest.length || rest.length > 3) return false;
    const body = rest[0];
    return area(body) >= SLIDE_W * SLIDE_H * 0.2 && rest.slice(1).every((e) => area(e) < area(body) / 4);
}

// slot of every element that has one: recorded, or guessed from the slide type and the element.
export function slotMap(slide: Slide): Map<string, string> {
    const m = new Map<string, string>();
    for (const e of slide.elements) {
        if (e.slot) m.set(e.id, e.slot);
        else if (e.kind === "text" && e.aiRole === "insights") m.set(e.id, "insights");
        else if (isLogo(e)) m.set(e.id, "logo");
    }
    const free = slide.elements.filter((e) => !m.has(e.id));
    const texts = free.filter((e): e is TextElement => e.kind === "text");
    const has = (slot: string) => [...m.values()].includes(slot);
    const set = (e: SlideElement | undefined, slot: string) => { if (e && !m.has(e.id) && !has(slot)) m.set(e.id, slot); };
    switch (isTextLike(slide) ? "text" : slide.type) {
        case "title": {
            const order = ["title", "subtitle", "presenterLabel", "presenter", "department"];
            reading(texts).forEach((e, i) => order[i] && set(e, order[i]));
            break;
        }
        case "section":
            set(free.find((e) => e.kind === "shape" && e.shape === "ellipse" && e.w <= 60), "dot");
            set(bySize(free.filter((e) => e.kind === "shape" && e.shape === "roundRect" || (e.kind === "image" && !isLogo(e))))[0], "panel");
            set(bySize(texts)[0], "title");
            break;
        case "text":
            set(texts.find((e) => isHeaderTitle(slide, e)), "title");
            set(bySize(texts.filter((e) => !m.has(e.id)))[0], "body");
            break;
        case "chartTable": {
            set(texts.find((e) => isHeaderTitle(slide, e)), "title");
            const chart = bySize(free.filter((e) => e.kind === "chart"))[0];
            set(chart, "chart");
            const tables = free.filter((e) => e.kind === "table");
            set(tables.find((t) => t.kind === "table" && t.linkedChartId === chart?.id) ?? bySize(tables)[0], "table");
            set(texts.find((e) => /^Target Achieved/i.test(e.text)), "kpi");
            break;
        }
        case "photos": {
            set(texts.find((e) => isHeaderTitle(slide, e)), "title");
            for (const p of free.filter(isPhoto)) m.set(p.id, "photo");
            set(texts.find((e) => !m.has(e.id) && e.y >= 90 && e.y < 145 && e.y + e.h <= 160), "subtitle");
            const photos = slide.elements.filter((e) => m.get(e.id) === "photo");
            for (const t of texts) {
                if (m.has(t.id)) continue;
                const under = photos.find((p) => t.x < p.x + p.w && p.x < t.x + t.w && t.y >= p.y + p.h - 10 && t.y <= p.y + p.h + 40);
                if (under) m.set(t.id, "caption");
            }
            break;
        }
    }
    return m;
}

// ---------------------------------------------------------------- plans

type Place = { rect: Rect; style?: Partial<ElementStyle>; size?: number };   // size: the variant's font size (pt)
type Plan = { places: Map<string, Place>; decos: SlideElement[] };
type Info = { slide: Slide; theme: Theme; one: (slot: string) => SlideElement | undefined; all: (slot: string) => SlideElement[] };
type Variant = { name: string; build: (i: Info) => Plan };

const deco = (slot: string, shape: ShapeElement["shape"], r: Rect, fill: ColorRole, theme: Theme, z: number, radius?: number, border?: ColorRole): ShapeElement =>
    ({ id: newId(), kind: "shape", shape, ...r, rotation: 0, z, slot: `deco:${slot}`, style: { ...(radius ? { radius } : {}), ...themed(theme, { fill, ...(border ? { borderColor: border } : {}) }) } });

function plan(i: Info, entries: [string, Place | undefined][], decos: SlideElement[] = []): Plan {
    const places = new Map<string, Place>();
    for (const [slot, p] of entries) {
        const e = i.one(slot);
        if (e && p) places.set(e.id, p);
    }
    return { places, decos };
}

// ---- title slide (title background)

const TITLE_SIZES = { title: 44, subtitle: 44, presenterLabel: 12, presenter: 22, department: 14 };
function titleVariant(xs: { logo: Rect; x: number; w: number; label: Rect; align: "left" | "center"; top: number }, decos: (t: Theme) => SlideElement[]): Variant["build"] {
    return (i) => plan(i, [
        ["logo", { rect: xs.logo }],
        ["title", { rect: R(xs.x, xs.top, xs.w, 80), style: { align: xs.align }, size: TITLE_SIZES.title }],
        ["subtitle", { rect: R(xs.x, xs.top + 82, xs.w, 80), style: { align: xs.align }, size: TITLE_SIZES.subtitle }],
        ["presenterLabel", { rect: xs.label, style: { align: xs.align }, size: TITLE_SIZES.presenterLabel }],
        ["presenter", { rect: R(xs.x, xs.top + 260, xs.w, 46), style: { align: xs.align }, size: TITLE_SIZES.presenter }],
        ["department", { rect: R(xs.x, xs.top + 316, xs.w, 36), style: { align: xs.align }, size: TITLE_SIZES.department }],
    ], decos(i.theme));
}

// ---- section slide

// A picture keeps its shape: fitted (centred) into the box. Other elements take the box.
function fitIn(e: SlideElement | undefined, box: Rect): Rect {
    if (!e || e.kind !== "image" || !(e.naturalW > 0 && e.naturalH > 0)) return box;
    const k = Math.min(box.w / e.naturalW, box.h / e.naturalH);
    const w = Math.round(e.naturalW * k), h = Math.round(e.naturalH * k);
    return R(Math.round(box.x + (box.w - w) / 2), Math.round(box.y + (box.h - h) / 2), w, h);
}
// The standard deck's section slide: group logo, dot, title; its picture (on a soft glow) or an empty panel on the right.
type SectionPlace = { logo: Rect; dot: Rect; title: Rect; titleSize: number; panel: Rect; picture: Rect; glow: Rect; align: "left" | "center" };
function sectionVariant(p: SectionPlace): Variant["build"] {
    return (i) => {
        const panel = i.one("panel"), pic = panel?.kind === "image";
        const picR = pic ? fitIn(panel, p.picture) : p.panel;
        const pad = 8;   // layouts.ts FRAME_PAD: the white frame around the picture
        return plan(i, [
            ["logo", { rect: fitIn(i.one("logo"), p.logo) }], ["dot", { rect: p.dot }],
            ["title", { rect: p.title, style: { align: p.align }, size: p.titleSize }],
            ["panel", { rect: picR }],
            ["frame", { rect: R(picR.x - pad, picR.y - pad, picR.w + 2 * pad, picR.h + 2 * pad) }],
            ["glow", { rect: p.glow }],
        ]);
    };
}
const sectionHasPicture = (s: Slide) => s.elements.some((e) => e.slot === "panel" && e.kind === "image");

// ---- text slide

function textVariant(p: { title: Rect; titleSize: number; body: Rect }, decos: (t: Theme) => SlideElement[] = () => []): Variant["build"] {
    return (i) => plan(i, [["logo", { rect: LOGO }], ["title", { rect: p.title, size: p.titleSize }], ["body", { rect: p.body }]], decos(i.theme));
}

// ---- chart + table

const rowsOf = (e?: SlideElement) => (e && e.kind === "table" ? e.rows.length : 0);
const colsOf = (e?: SlideElement) => (e && e.kind === "table" ? Math.max(0, ...e.rows.map((r) => r.length)) : 0);
const PANEL_W = 376;
const KPI_PLAIN: Partial<ElementStyle> = { fill: undefined, borderColor: undefined, radius: undefined, align: "right" };

// The AI "Key insights" panel beside a chart: the chart gives up the right part of its box (as ai-apply does).
function besideChart(chart: Rect, panel: SlideElement | undefined, top = chart.y): { chart: Rect; panel?: Rect } {
    if (!panel || chart.w - PANEL_W - 16 < 300) return { chart };
    const w = chart.w - PANEL_W - 16;
    return { chart: R(chart.x, chart.y, w, chart.h), panel: R(chart.x + w + 16, top, PANEL_W, Math.min(panel.h, chart.y + chart.h - top)) };
}

const chartClassic: Variant["build"] = (i) => {
    const t = i.one("table"), kpi = i.one("kpi"), ins = i.one("insights");
    const th = t ? Math.min(150, 38 * rowsOf(t)) : 0;
    const kpiR = R(880, 140, 336, 60);
    const b = besideChart(R(LEFT, TOP, RIGHT - LEFT, t ? 400 : BOTTOM - TOP), ins, kpi ? kpiR.y + kpiR.h + 16 : TOP);
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["chart", { rect: b.chart }],
        ["table", t ? { rect: R(LEFT, 560, RIGHT - LEFT, th) } : undefined],
        ["kpi", { rect: kpiR, style: { ...KPI_PLAIN, ...themed(i.theme, { color: "titleColor" }) }, size: 20 }],
        ["insights", b.panel ? { rect: b.panel } : undefined],
    ]);
};

// Chart left, table (and the KPI and insights) in a column on the right.
const chartLeft: Variant["build"] = (i) => {
    const t = i.one("table"), kpi = i.one("kpi"), ins = i.one("insights");
    const cw = 680, cx = LEFT + cw + GAP, colW = RIGHT - cx;
    // the column is centred on the chart when it is short (no insights panel to fill it)
    const colH = (kpi ? 80 : 0) + (t ? Math.min(BOTTOM - TOP - (kpi ? 80 : 0), 44 * rowsOf(t)) : 0);
    let y = ins ? TOP : Math.max(TOP, Math.round(TOP + (BOTTOM - TOP - colH) / 2));
    const kpiR = kpi ? R(cx, y, colW, 64) : undefined;
    if (kpiR) y += kpiR.h + 16;
    const tr = t ? R(cx, y, colW, Math.min(BOTTOM - y - (ins ? 140 : 0), 44 * rowsOf(t))) : undefined;
    if (tr) y += tr.h + 16;
    const pr = ins ? R(cx, y, colW, BOTTOM - y) : undefined;
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["chart", { rect: R(LEFT, TOP, cw, BOTTOM - TOP) }],
        ["table", tr ? { rect: tr } : undefined],
        ["kpi", kpiR ? { rect: kpiR, style: { ...KPI_PLAIN, align: "left", ...themed(i.theme, { color: "titleColor" }) }, size: 20 } : undefined],
        ["insights", pr ? { rect: pr } : undefined],
    ]);
};

// Table above, chart below.
const tableTop: Variant["build"] = (i) => {
    const t = i.one("table"), kpi = i.one("kpi"), ins = i.one("insights");
    const th = t ? Math.min(150, 38 * rowsOf(t)) : 0;
    const cy = t ? TOP + th + GAP : TOP;
    const b = besideChart(R(LEFT, cy, RIGHT - LEFT, BOTTOM - cy), ins, kpi ? cy + 76 : cy);
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["table", t ? { rect: R(LEFT, TOP, RIGHT - LEFT, th) } : undefined],
        ["chart", { rect: b.chart }],
        ["kpi", { rect: R(880, cy + 10, 336, 60), style: { ...KPI_PLAIN, ...themed(i.theme, { color: "titleColor" }) }, size: 20 }],
        ["insights", b.panel ? { rect: b.panel } : undefined],
    ]);
};

// Wide tables (a column per month): a taller chart over a compact table.
const tallChart: Variant["build"] = (i) => {
    const t = i.one("table"), ins = i.one("insights");
    const rows = rowsOf(t);
    const th = t ? Math.min(132, 30 * rows) : 0;
    const ty = BOTTOM - th;
    const b = besideChart(R(LEFT, TOP, RIGHT - LEFT, (t ? ty - GAP : BOTTOM) - TOP), ins);
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["chart", { rect: b.chart }],
        ["table", t ? { rect: R(LEFT, ty, RIGHT - LEFT, th), style: { fontSize: 9 } } : undefined],
        ["insights", b.panel ? { rect: b.panel } : undefined],
    ]);
};

// Target vs achievement: the KPI as a big number card, the table under it, the chart on the right.
const kpiCards: Variant["build"] = (i) => {
    const t = i.one("table"), ins = i.one("insights");
    const colW = 440, cx = LEFT + colW + GAP;
    let y = TOP;
    const kpiR = R(LEFT, y, colW, 150);
    y += kpiR.h + GAP;
    const tr = t ? R(LEFT, y, colW, Math.min(BOTTOM - y - (ins ? 150 : 0), 44 * rowsOf(t))) : undefined;
    if (tr) y += tr.h + 16;
    const pr = ins ? R(LEFT, y, colW, BOTTOM - y) : undefined;
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["kpi", { rect: kpiR, style: { align: "center", radius: 20, ...themed(i.theme, { color: "onAccent", fill: "accent2" }) }, size: 30 }],
        ["table", tr ? { rect: tr } : undefined],
        ["chart", { rect: R(cx, TOP, RIGHT - cx, BOTTOM - TOP) }],
        ["insights", pr ? { rect: pr } : undefined],
    ]);
};

// Monthly Target and Achievement as the standard deck (generators.ts targetVsAchievement): narrow chart with its
// table under it, the achievement in a circle (on a soft ring) beside the chart, the picture on the right. The ring is
// this variant's decoration; the other two variants keep the picture beside the chart and the KPI as a card.
const KPI_CIRCLE = (t: Theme): Partial<ElementStyle> => ({ align: "center", radius: 84, borderColor: undefined, ...themed(t, { color: "onAccent", fill: "chart3" }) });
const ring = (r: Rect, t: Theme) => deco("ring", "ellipse", r, "chart3@40", t, 2);
const targetClassic: Variant["build"] = (i) => {
    const ins = i.one("insights");
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["chart", { rect: R(64, 124, 430, 456) }],
        ["table", { rect: R(54, 602, 630, 82) }],
        ["kpi", { rect: R(501, 361, 168, 168), style: KPI_CIRCLE(i.theme), size: 32 }],
        ["kpiLabel", { rect: R(496, 550, 180, 32), style: themed(i.theme, { color: "bodyColor" }), size: 13 }],
        ["picture", { rect: ins ? R(899, 146 + ins.h + 16, 328, 328) : R(736, 146, 491, 491) }],
        ["insights", ins ? { rect: R(735, 146, 492, ins.h) } : undefined],
    ], [ring(R(492, 352, 186, 186), i.theme)]);
};
const targetWide: Variant["build"] = (i) => {
    const ins = i.one("insights");
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["chart", { rect: R(64, 124, 680, 456) }],
        ["table", { rect: R(54, 602, 690, 82) }],
        ["kpi", { rect: R(878, 140, 168, 168), style: KPI_CIRCLE(i.theme), size: 32 }],
        ["kpiLabel", { rect: R(855, 318, 214, 32), style: themed(i.theme, { color: "bodyColor" }), size: 13 }],
        ["picture", { rect: R(812, 380, 300, 300) }],
        ["insights", ins ? { rect: R(768, 340, 448, Math.min(ins.h, 340)) } : undefined],
    ], [ring(R(869, 131, 186, 186), i.theme)]);
};
const targetCards: Variant["build"] = (i) => {
    const ins = i.one("insights");
    return plan(i, [
        ["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }],
        ["kpi", { rect: R(64, 130, 440, 150), style: { align: "center", radius: 20, borderColor: undefined, ...themed(i.theme, { color: "onAccent", fill: "accent2" }) }, size: 40 }],
        ["kpiLabel", { rect: R(84, 140, 400, 30), style: themed(i.theme, { color: "onAccent" }), size: 13 }],
        ["table", { rect: R(64, 304, 440, 88) }],
        ["picture", { rect: ins ? R(1216 - 120, 580, 120, 120) : R(144, 416, 280, 280) }],
        ["insights", ins ? { rect: R(64, 416, 440, Math.min(ins.h, 284)) } : undefined],
        ["chart", { rect: R(528, 130, 688, ins ? 430 : 570) }],
    ]);
};

// ---- photos

type Cell = { photo: Rect; caption?: Rect };
const CAP_H = 66;

function photoCells(kind: "grid" | "feature" | "row", n: number, captions: boolean, top: number): Cell[] {
    const cap = captions ? CAP_H + 4 : 0;
    const cell = (x: number, y: number, w: number, h: number): Cell =>
        captions ? { photo: R(x, y, w, h - cap), caption: R(x, y + h - CAP_H, w, CAP_H) } : { photo: R(x, y, w, h) };
    const W = RIGHT - LEFT;
    // The templates' own grids, so going back to "Grid" restores them exactly.
    if (kind === "grid" && captions && n === 4) return [[64, 150], [652, 150], [64, 428], [652, 428]].map(([x, y]) => ({ photo: R(x, y, 564, 196), caption: R(x, y + 200, 564, CAP_H) }));
    if (kind === "grid" && !captions && n <= 4) {
        const cells = n === 4 ? [[64, 140], [652, 140], [64, 420], [652, 420]] : n === 3 ? [[64, 160], [460, 160], [856, 160]] : n === 2 ? [[64, 160], [652, 160]] : [[64, 140]];
        const w = n === 4 || n === 2 ? 564 : n === 3 ? 360 : 1152, h = n === 4 ? 250 : n === 1 ? 540 : 400;
        return cells.map(([x, y]) => ({ photo: R(x, y, w, h) }));
    }
    const H = BOTTOM - top;
    if (kind === "grid") {
        const cols = n <= 2 ? n : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
        const w = (W - (cols - 1) * GAP) / cols, h = (H - (rows - 1) * GAP) / rows;
        return Array.from({ length: n }, (_, k) => cell(LEFT + (k % cols) * (w + GAP), top + Math.floor(k / cols) * (h + GAP), w, h));
    }
    if (kind === "feature") {
        if (n === 1) return [cell(240, top, 800, H)];
        const bigW = 700, sx = LEFT + bigW + GAP, sw = RIGHT - sx, sh = (H - (n - 2) * GAP) / (n - 1);
        return [cell(LEFT, top, bigW, H), ...Array.from({ length: n - 1 }, (_, k) => cell(sx, top + k * (sh + GAP), sw, sh))];
    }
    // row: four or more side by side; fewer are stacked in the left half (room for notes on the right)
    if (n >= 4) {
        const w = (W - (n - 1) * GAP) / n, h = Math.min(H, w * 0.75 + cap);
        const y = top + (H - h) / 2;
        return Array.from({ length: n }, (_, k) => cell(LEFT + k * (w + GAP), y, w, h));
    }
    const w = 560, h = (H - (n - 1) * GAP) / n;
    return Array.from({ length: n }, (_, k) => cell(LEFT, top + k * (h + GAP), w, h));
}

function photoVariant(kind: "grid" | "feature" | "row"): Variant["build"] {
    return (i) => {
        const photos = reading(i.all("photo"));
        const caps = i.all("caption");
        // each caption belongs to the photo it sits under
        const capOf = new Map<string, SlideElement>();
        for (const c of caps) {
            const p = photos.filter((q) => c.x < q.x + q.w && q.x < c.x + c.w && c.y >= q.y + q.h - 10).sort((a, b) => (c.y - (a.y + a.h)) - (c.y - (b.y + b.h)))[0];
            if (p && !capOf.has(p.id)) capOf.set(p.id, c);
        }
        const captions = capOf.size > 0;
        const top = i.one("subtitle") ? 150 : 140;
        const cells = photoCells(kind, photos.length, captions, top);
        const places = new Map<string, Place>();
        photos.forEach((p, k) => {
            places.set(p.id, { rect: cells[k].photo });
            const c = capOf.get(p.id);
            if (c && cells[k].caption) places.set(c.id, { rect: cells[k].caption! });
        });
        const head = plan(i, [["title", { rect: HEADER, size: 30 }], ["logo", { rect: LOGO }], ["subtitle", { rect: R(64, 102, 1060, 36) }]]);
        for (const [k, v] of head.places) places.set(k, v);
        return { places, decos: [] };
    };
}

// ---------------------------------------------------------------- registry

const VARIANTS: Record<string, Variant> = {
    title: { name: "Classic", build: titleVariant({ logo: R(76, 62, 116, 128), x: 76, w: 900, label: R(76, 458, 600, 30), align: "left", top: 240 }, () => []) },
    titleCentered: {
        name: "Centred",
        build: titleVariant({ logo: R(582, 56, 116, 128), x: 140, w: 1000, label: R(340, 440, 600, 30), align: "center", top: 222 },
            (t) => [deco("rule", "rect", R(580, 412, 120, 4), "accent", t, 1)]),
    },
    titleSplit: {
        name: "Split",
        build: titleVariant({ logo: R(160, 296, 116, 128), x: 500, w: 720, label: R(500, 458, 600, 30), align: "left", top: 240 },
            (t) => [deco("band", "rect", R(0, 0, 436, SLIDE_H), "onTitle@14", t, 0), deco("bar", "rect", R(436, 0, 8, SLIDE_H), "accent", t, 1)]),
    },

    section: { name: "Classic", build: sectionVariant({ logo: R(84, 64, 102, 102), dot: R(90, 222, 24, 24), title: R(90, 260, 620, 200), titleSize: 44, panel: R(850, 150, 360, 420), picture: R(808, 150, 420, 420), glow: R(774, 126, 470, 470), align: "left" }) },
    // no picture only: a centred picture would sit under the title
    sectionCentered: { name: "Centred", build: sectionVariant({ logo: R(589, 64, 102, 102), dot: R(628, 210, 24, 24), title: R(190, 290, 900, 110), titleSize: 40, panel: R(140, 256, 1000, 180), picture: R(140, 256, 1000, 180), glow: R(774, 126, 470, 470), align: "center" }) },
    sectionBand: { name: "Band", build: sectionVariant({ logo: R(560, 64, 102, 102), dot: R(560, 222, 24, 24), title: R(560, 260, 660, 200), titleSize: 40, panel: R(0, 0, 480, SLIDE_H), picture: R(40, 160, 400, 400), glow: R(10, 125, 460, 470), align: "left" }) },

    text: { name: "Classic", build: textVariant({ title: HEADER, titleSize: 30, body: R(64, 140, 1152, 540) }) },
    textCard: {
        name: "Card",
        build: textVariant({ title: HEADER, titleSize: 30, body: R(100, 160, 1080, 500) }, (t) => [deco("card", "roundRect", R(64, 132, 1152, 556), "cardFill", t, 1, 18, "cardBorder")]),
    },
    textTitleLeft: {
        name: "Title left",
        build: textVariant({ title: R(40, 150, 330, 300), titleSize: 30, body: R(440, 150, 776, 530) }, (t) => [deco("band", "rect", R(0, 0, 400, SLIDE_H), "tableStripe", t, 0), deco("bar", "rect", R(40, 132, 64, 6), "accent", t, 1)]),
    },

    chartTable: { name: "Classic", build: chartClassic },
    chartLeft: { name: "Chart left", build: chartLeft },
    tableTop: { name: "Table on top", build: tableTop },
    tallChart: { name: "Tall chart", build: tallChart },
    kpiCards: { name: "Big number", build: kpiCards },
    targetAchievement: { name: "Classic", build: targetClassic },
    targetWide: { name: "Chart left", build: targetWide },
    targetCards: { name: "Big number", build: targetCards },

    photosFeature: { name: "Feature", build: photoVariant("feature") },
    photosRow: { name: "Row", build: photoVariant("row") },
    photosGrid: { name: "Grid", build: photoVariant("grid") },
};
for (const n of [1, 2, 3, 4]) VARIANTS[`photos${n}`] = { name: "Grid", build: photoVariant("grid") };

export const layoutName = (id: string) => VARIANTS[id]?.name ?? id;

// The variants a slide can switch between; the first is the slide type's default. Empty: no variants.
export function layoutVariants(slide: Slide): LayoutVariant[] {
    const v = (...ids: string[]) => ids.map((id) => ({ id, name: VARIANTS[id].name }));
    switch (slide.type) {
        case "title": return v("title", "titleCentered", "titleSplit");
        case "section": return sectionHasPicture(slide) ? v("section", "sectionBand") : v("section", "sectionCentered", "sectionBand");
        case "text": return v("text", "textCard", "textTitleLeft");
        case "custom": return isTextLike(slide) ? v("text", "textCard", "textTitleLeft") : [];
        case "chartTable": {
            const m = slotMap(slide);
            const kpi = [...m.values()].includes("kpi");
            // the standard deck's target slide (with its picture)
            if (kpi && [...m.values()].includes("picture")) return v("targetAchievement", "targetWide", "targetCards");
            const table = slide.elements.find((e) => m.get(e.id) === "table");
            if (kpi) return v("chartTable", "chartLeft", "kpiCards");
            return colsOf(table) > 7 ? v("chartTable", "tableTop", "tallChart") : v("chartTable", "chartLeft", "tableTop");
        }
        case "photos": {
            // Market Visit's cards (photo and caption side by side): one fixed layout
            if (slide.layoutId === "marketVisit") return [];
            const m = slotMap(slide);
            const n = slide.elements.filter((e) => m.get(e.id) === "photo").length;
            if (!n) return [];
            const grid = n <= 4 ? `photos${n}` : "photosGrid";
            return [
                { id: grid, name: "Grid" },
                { id: "photosFeature", name: n === 1 ? "Centred" : "Feature" },
                { id: "photosRow", name: n >= 4 ? "Row" : "Stacked" },
            ];
        }
        default: return [];
    }
}

// The variant the slide shows now (its layoutId, or the default when the id is not one of its variants).
export function currentLayout(slide: Slide): LayoutVariant | undefined {
    const list = layoutVariants(slide);
    return list.find((l) => l.id === slide.layoutId) ?? list[0];
}

// The slide in another layout variant; the same slide when the id is not one of its variants.
export function applyLayout(slide: Slide, variantId: string, theme: Theme): Slide {
    const list = layoutVariants(slide);
    // photo grids: any "photosN" id means the grid for the slide's actual photo count
    const id = /^photos\d$/.test(variantId) || variantId === "photosGrid" ? list[0]?.id : variantId;
    if (!id || !list.some((l) => l.id === id)) return slide;
    const slots = slotMap(slide);
    const info: Info = {
        slide, theme,
        one: (slot) => slide.elements.find((e) => slots.get(e.id) === slot),
        all: (slot) => slide.elements.filter((e) => slots.get(e.id) === slot),
    };
    const { places, decos } = VARIANTS[id].build(info);
    // KPI cards across the top: the variant's content area (TOP..BOTTOM) is fitted into the space under them
    const strip = slide.elements.filter(isKpiStrip);
    if (strip.length) {
        const newTop = Math.max(...strip.map((e) => e.y + e.h)) + STRIP_GAP;
        const k = (BOTTOM - newTop) / (BOTTOM - TOP);
        if (k > 0 && k < 1) {
            for (const [eid, p] of places) {
                const slot = slots.get(eid);
                if (slot === "title" || slot === "logo" || p.rect.y + p.rect.h <= TOP) continue;
                const y = newTop + Math.max(0, p.rect.y - TOP) * k;
                places.set(eid, { ...p, rect: R(p.rect.x, y, p.rect.w, Math.max(20, p.rect.h * k)) });
            }
        }
    }
    const elements: SlideElement[] = [];
    for (const e of slide.elements) {
        if (isDeco(e)) continue;
        const p = places.get(e.id);
        if (!p) { elements.push(e); continue; }
        const slot = slots.get(e.id);
        let style = e.style;
        if (p.style) {
            style = { ...e.style, ...p.style, roles: { ...(e.style.roles ?? {}), ...(p.style.roles ?? {}) } };
            for (const [k, v] of Object.entries(p.style)) {
                if (v !== undefined) continue;
                delete (style as Record<string, unknown>)[k];
                if (k === "color" || k === "fill" || k === "borderColor") delete style.roles![k];
            }
            if (!e.style.roles && !p.style.roles) delete style.roles;
        }
        if (e.kind === "text") {
            const size = p.size ?? e.style.fontSize ?? 18;
            const fontSize = fitFontSize(e.text, p.rect.w, p.rect.h, size, slot === "insights" ? 10 : Math.min(12, size));
            style = { ...style, fontSize };
        }
        elements.push({ ...e, ...p.rect, slot: slot ?? e.slot, style } as SlideElement);
    }
    return { ...slide, layoutId: id, elements: [...elements, ...decos] };
}

// The next variant in the slide's list (wrapping round), or the same slide when it has none.
export function nextLayout(slide: Slide, theme: Theme): Slide {
    const list = layoutVariants(slide);
    if (list.length < 2) return slide;
    const cur = currentLayout(slide)!;
    return applyLayout(slide, list[(list.findIndex((l) => l.id === cur.id) + 1) % list.length].id, theme);
}
