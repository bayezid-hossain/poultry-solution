import { chartTableRows } from "./chart-link";
import { newId, type ChartElement, type ChartSeries, type ChartType, type ImageElement, type Slide, type SlideElement, type TableElement, type TextElement } from "./model";
import type { Theme } from "./themes";

// Logo asset key; the renderer and exporter resolve it (see SlideCanvas and export.ts).
export const LOGO_URI = "asset:new-hope-logo";

const text = (t: string, r: { x: number; y: number; w: number; h: number }, style: TextElement["style"], z = 2): TextElement =>
    ({ id: newId(), kind: "text", text: t, ...r, rotation: 0, z, style });

const logo = (r = { x: 1160, y: 22, w: 92, h: 102 }): ImageElement =>
    ({ id: newId(), kind: "image", uri: LOGO_URI, naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, ...r, rotation: 0, z: 5, style: {}, locked: true });

const header = (title: string, theme: Theme): SlideElement[] => [
    text(title, { x: 64, y: 34, w: 1060, h: 72 }, { fontSize: 30, bold: true, color: theme.titleColor, font: "title" }),
    logo(),
];

const base = (type: Slide["type"], layoutId: string, title: string, elements: SlideElement[], source?: string): Slide =>
    ({ id: newId(), type, layoutId, title, source, transition: "fade", elements });

export function titleSlide(p: { title: string; subtitle: string; presenter: string; department: string }, theme: Theme): Slide {
    return base("title", "title", p.title, [
        logo({ x: 76, y: 62, w: 116, h: 128 }),
        text(p.title, { x: 76, y: 240, w: 900, h: 80 }, { fontSize: 44, bold: true, color: "#FFFFFF", font: "title" }),
        text(p.subtitle, { x: 76, y: 322, w: 900, h: 80 }, { fontSize: 44, bold: true, color: theme.accent, font: "title" }),
        text("Presented by:", { x: 76, y: 458, w: 600, h: 30 }, { fontSize: 12, bold: true, color: "#CFE7C4" }),
        text(p.presenter, { x: 76, y: 500, w: 900, h: 46 }, { fontSize: 22, bold: true, color: "#FFFFFF" }),
        text(p.department, { x: 76, y: 556, w: 900, h: 36 }, { fontSize: 14, color: "#DDEBD8" }),
    ]);
}

export function sectionSlide(p: { title: string }, theme: Theme): Slide {
    return base("section", "section", p.title, [
        logo({ x: 90, y: 64, w: 100, h: 110 }),
        { id: newId(), kind: "shape", shape: "ellipse", x: 90, y: 222, w: 24, h: 24, rotation: 0, z: 1, style: { fill: theme.accent, radius: 12 } },
        text(p.title, { x: 90, y: 260, w: 740, h: 200 }, { fontSize: 40, bold: true, color: "#FFFFFF", font: "title" }),
        { id: newId(), kind: "shape", shape: "roundRect", x: 850, y: 150, w: 360, h: 420, rotation: 0, z: 1, style: { fill: "#FFFFFF22", radius: 24 } },
    ]);
}

export function contentsSlide(p: { items: string[] }, theme: Theme): Slide {
    const half = Math.ceil(p.items.length / 2);
    // Up to 7 rows keep the 74-unit pitch; longer lists shrink the pitch so the last row stays on the slide.
    const step = Math.min(74, Math.floor((700 - 140) / Math.max(1, half)));
    const h = Math.min(58, step - 10);
    const items: SlideElement[] = p.items.map((t, i) => {
        const col = i < half ? 0 : 1, row = i < half ? i : i - half;
        return text(`${i + 1}. ${t}`, { x: 64 + col * 590, y: 140 + row * step, w: 560, h }, { fontSize: h < 50 ? 14 : 16, bold: true, color: theme.bodyColor, fill: theme.tableStripe, radius: 12 });
    });
    return base("contents", "contents", "Contents", [...header("Contents", theme), ...items], "contents");
}

export function tableSlides(p: { title: string; rows: string[][]; headerRow: boolean; rowsPerSlide?: number; source?: string }, theme: Theme): Slide[] {
    const per = p.rowsPerSlide ?? 14;
    const head = p.headerRow ? p.rows.slice(0, 1) : [];
    const body = p.headerRow ? p.rows.slice(1) : p.rows;
    const pages = Math.max(1, Math.ceil(body.length / per));
    return Array.from({ length: pages }, (_, i) => {
        const title = i === 0 ? p.title : `${p.title} (continued)`;
        const rows = [...head, ...body.slice(i * per, (i + 1) * per)];
        const table: TableElement = { id: newId(), kind: "table", rows, headerRow: p.headerRow, x: 64, y: 130, w: 1152, h: Math.min(560, 38 * rows.length), rotation: 0, z: 2, style: { fontSize: 12, color: theme.bodyColor } };
        return base("table", "table", title, [...header(title, theme), table], p.source);
    });
}

export function chartTableSlide(p: { title: string; chartType: ChartType; categories: string[]; series: ChartSeries[]; source?: string }, theme: Theme): Slide {
    const chart: ChartElement = { id: newId(), kind: "chart", chartType: p.chartType, categories: p.categories, series: p.series, showValues: true, x: 64, y: 130, w: 1152, h: 400, rotation: 0, z: 2, style: { fontSize: 10 } };
    const rows = chartTableRows(chart);
    const table: TableElement = { id: newId(), kind: "table", rows, headerRow: true, linkedChartId: chart.id, x: 64, y: 560, w: 1152, h: Math.min(150, 38 * rows.length), rotation: 0, z: 2, style: { fontSize: 10, color: theme.bodyColor } };
    return base("chartTable", "chartTable", p.title, [...header(p.title, theme), chart, table], p.source);
}

export function textSlide(p: { title: string; body: string; source?: string }, theme: Theme): Slide {
    return base("text", "text", p.title, [...header(p.title, theme), text(p.body, { x: 64, y: 140, w: 1152, h: 540 }, { fontSize: 18, color: theme.bodyColor, bullets: false })], p.source);
}

// Photo placeholders: rounded cards the officer fills with photos (image tool replaces the card)
export function photosSlide(p: { title: string; count: 1 | 2 | 3 | 4 }, theme: Theme): Slide {
    const cells = p.count === 4 ? [[64, 140], [652, 140], [64, 420], [652, 420]] : p.count === 3 ? [[64, 160], [460, 160], [856, 160]] : p.count === 2 ? [[64, 160], [652, 160]] : [[64, 140]];
    const w = p.count === 4 || p.count === 2 ? 564 : p.count === 3 ? 360 : 1152;
    const h = p.count === 4 ? 250 : p.count === 1 ? 540 : 400;
    const cards: SlideElement[] = cells.map(([x, y]) => ({ id: newId(), kind: "shape", shape: "roundRect", x, y, w, h, rotation: 0, z: 1, style: { fill: "#FFFFFF", borderColor: "#D7E6D2", radius: 18 } }));
    return base("photos", `photos${p.count}`, p.title, [...header(p.title, theme), ...cards]);
}
// Photo cards with an editable caption under each card (name / capacity / location lines),
// plus an optional subtitle line under the title. 2x2 grid that fits a 1280x720 slide.
export function captionedPhotosSlide(p: { title: string; subtitle?: string; caption: string }, theme: Theme): Slide {
    const cells = [[64, 150], [652, 150], [64, 428], [652, 428]];
    const els: SlideElement[] = [...header(p.title, theme)];
    if (p.subtitle) els.push(text(p.subtitle, { x: 64, y: 102, w: 1060, h: 36 }, { fontSize: 14, italic: true, color: theme.bodyColor }));
    for (const [x, y] of cells) {
        els.push({ id: newId(), kind: "shape", shape: "roundRect", x, y, w: 564, h: 196, rotation: 0, z: 1, style: { fill: "#FFFFFF", borderColor: "#D7E6D2", radius: 18 } });
        els.push(text(p.caption, { x, y: y + 200, w: 564, h: 66 }, { fontSize: 10, color: theme.bodyColor }));
    }
    return base("photos", "photos4", p.title, els);
}
