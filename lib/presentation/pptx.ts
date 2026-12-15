import PptxGenJS from "pptxgenjs";
import JSZip from "jszip";
import { seriesColor } from "./chart-link";
import { iconPoints } from "./infographic-layouts";
import { LOGO_URI } from "./layouts";
import { slideBackground, type ChartElement, type Deck, type ElementStyle, type Slide, type SlideElement, type TableElement, type TextRun } from "./model";
import { injectAnimations, shapeName } from "./pptx-anim";
import { chartLook, injectChartStyles } from "./pptx-chart";
import { runsOf, splitRunLines } from "./rich-text";
import { mergesOf } from "./table-merge";
import { tableLook, type CellLook } from "./table-look";
import { getTheme, roleColor, type Theme } from "./themes";

// Slide space is 1280 x 720 units on a 13.333 x 7.5 in slide: 96 units per inch.
const inch = (u: number) => u / 96;
type Box = { x: number; y: number; w: number; h: number };

// "#RRGGBB" -> "RRGGBB"; "#RRGGBBAA" keeps only the colour (see fillOf for the alpha).
const hex = (c?: string) => (c ? c.replace("#", "").slice(0, 6).toUpperCase() : undefined);

// pptxgenjs fill: alpha byte -> transparency percent (0 = opaque).
function fillOf(c?: string): PptxGenJS.ShapeFillProps | undefined {
    if (!c) return undefined;
    const h = c.replace("#", "");
    const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
    const transparency = Math.round((1 - alpha / 255) * 100);
    return transparency > 0 ? { color: h.slice(0, 6).toUpperCase(), transparency } : { color: h.slice(0, 6).toUpperCase() };
}

function addElement(pptx: PptxGenJS, slide: PptxGenJS.Slide, el: SlideElement, theme: Theme, images: Record<string, string>, logo?: string) {
    const box: Box = { x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h) };
    const rotate = el.rotation ? el.rotation : undefined;
    // Shape name = element id: pptx-anim.ts finds the shape of an animated element by it.
    const objectName = shapeName(el.id);
    switch (el.kind) {
        case "text": {
            const rounded = !!el.style.radius && !!el.style.fill;
            const color = hex(el.style.color) ?? hex(theme.bodyColor);
            const runs = runsOf(el);
            // Formatted words: one text object per run, paragraphs split at line breaks. Every run carries its full
            // bold/italic/colour because pptxgenjs fills a falsy run option from the box options (so a word could
            // not be un-bolded in a bold box); the box options below therefore leave those keys out.
            const rich = !!el.runs?.length && runs === el.runs;   // runsOf returns el.runs only when they match the text
            slide.addText(rich ? richText(runs, el.style, color) : el.text, {
                ...box, rotate, objectName,
                fontSize: el.style.fontSize ?? 18,
                ...(rich ? {} : { bold: el.style.bold, italic: el.style.italic, color, bullet: el.style.bullets ? true : undefined }),
                align: el.style.align ?? "left",
                // filled cards (contents items) centre their text vertically like the app does
                valign: el.style.fill ? "middle" : "top",
                fontFace: el.style.font === "title" ? theme.titleFont : theme.bodyFont,
                fill: fillOf(el.style.fill),
                line: el.style.borderColor ? { color: hex(el.style.borderColor)!, width: 1 } : undefined,
                shape: rounded ? pptx.ShapeType.roundRect : undefined,
                rectRadius: rounded ? inch(el.style.radius!) : undefined, // inches in 3.12 (despite the 0-1 doc)
                margin: el.style.fill ? [4, 12, 4, 12] : 4, // points
            });
            return;
        }
        case "image": {
            const data = el.uri === LOGO_URI ? logo : images[el.id];
            if (data) slide.addImage({ ...box, rotate, data, objectName });
            return;
        }
        case "shape": {
            if (el.shape === "icon") {
                // The icon's lucide paths as one custom-geometry shape: outline only, stroke 2/24 of the box like the
                // app (round caps and joins are added by pptx-anim.ts, which pptxgenjs cannot write).
                const stroke = Math.max(0.75, (Math.min(el.w, el.h) * (2 / 24) * 72) / 96);
                slide.addShape("custGeom" as PptxGenJS.ShapeType, { // missing from the 3.12 typings; written by pptxgenjs
                    ...box, rotate, objectName, points: iconPoints(el.icon ?? "", box.w, box.h) as PptxGenJS.ShapeProps["points"],
                    fill: { color: "FFFFFF", transparency: 100 }, line: { color: hex(el.style.color ?? theme.accent)!, width: stroke },
                });
                return;
            }
            const type = el.shape === "ellipse" ? pptx.ShapeType.ellipse : el.shape === "line" ? pptx.ShapeType.line : el.shape === "roundRect" ? pptx.ShapeType.roundRect : pptx.ShapeType.rect;
            if (el.shape === "line") {
                // The app draws the line through the middle of its box (SlideCanvas); a PowerPoint line runs corner
                // to corner, so give it no height.
                slide.addShape(type, { ...box, y: box.y + box.h / 2, h: 0, rotate, objectName, line: { color: hex(el.style.borderColor ?? el.style.fill ?? theme.accent)!, width: 2 } });
                return;
            }
            slide.addShape(type, {
                ...box, rotate, objectName,
                fill: fillOf(el.style.fill) ?? { color: "FFFFFF", transparency: 100 },
                line: el.style.borderColor ? { color: hex(el.style.borderColor)!, width: 1, transparency: fillOf(el.style.borderColor)?.transparency } : { type: "none" },
                rectRadius: el.shape === "roundRect" && el.style.radius ? inch(el.style.radius) : undefined,
            });
            return;
        }
        case "table": {
            const rows = tableRows(el, theme);
            if (!rows.length) return;
            slide.addTable(rows, {
                x: box.x, y: box.y, w: box.w, rowH: box.h / rows.length, objectName,
                fontSize: el.style.fontSize ?? 12, fontFace: theme.bodyFont, color: hex(theme.bodyColor), // tables follow the theme, like SlideCanvas
                border: { type: "solid", pt: 0.5, color: hex(theme.tableBorder) }, autoPage: false, align: "center", valign: "middle",
                margin: 0.04, // inches (values < 1 are inches for table cells)
            });
            return;
        }
        case "chart":
            addChart(pptx, slide, el, theme, box);
            return;
    }
}

// Runs -> pptxgenjs text objects. breakLine ends a paragraph; bullets are set on every run of a bulleted
// paragraph (pptxgenjs writes paragraph properties per run). New option objects each time: pptxgenjs mutates them.
function richText(runs: TextRun[], style: ElementStyle, color: string | undefined): PptxGenJS.TextProps[] {
    const lines = splitRunLines(runs);
    const out: PptxGenJS.TextProps[] = [];
    lines.forEach((line, li) => {
        const parts = line.length ? line : [{ t: "" }];
        parts.forEach((r, k) => {
            out.push({
                text: r.t,
                options: {
                    bold: r.b ?? !!style.bold,
                    italic: r.i ?? !!style.italic,
                    underline: r.u ? { style: "sng" } : undefined,
                    color: hex(r.c) ?? color,
                    bullet: style.bullets ? true : undefined,
                    breakLine: k === parts.length - 1 && li < lines.length - 1 ? true : undefined,
                },
            });
        });
    });
    return out;
}

// Merged cells: the top-left cell carries rowspan / colspan and the cells it covers are left out of the row
// arrays (pptxgenjs adds the hMerge / vMerge cells itself), so a row can be shorter than the table.
function tableRows(el: TableElement, theme: Theme): PptxGenJS.TableRow[] {
    const merges = mergesOf(el);
    const width = Math.max(1, ...el.rows.map((r) => r.length));
    const rows = merges.length ? el.rows.map((r) => Array.from({ length: width }, (_, j) => r[j] ?? "")) : el.rows;
    const span = new Map(merges.map((m) => [`${m.r},${m.c}`, m]));
    const covered = new Set<string>();
    for (const m of merges) for (let i = m.r; i < m.r + m.rowSpan; i++) for (let j = m.c; j < m.c + m.colSpan; j++) if (i !== m.r || j !== m.c) covered.add(`${i},${j}`);
    const look = el.look ? tableLook(el, theme) : null;   // Beautify's "styled" look (table-look.ts), as SlideCanvas
    return rows.map((r, i) => {
        // new option objects per cell: pptxgenjs mutates them
        const fill = () => i === 0 && el.headerRow
            ? { bold: true, color: hex(theme.tableHeaderColor), fill: { color: hex(theme.tableHeaderFill)! } }
            : { fill: { color: hex(i % 2 === 0 ? theme.tableStripe : theme.tableRow)! } };
        const out: PptxGenJS.TableCell[] = [];
        r.forEach((text, j) => {
            if (covered.has(`${i},${j}`)) return;
            const m = span.get(`${i},${j}`);
            out.push({ text, options: { ...fill(), ...(look ? lookOptions(look, i, j, m?.rowSpan ?? 1, theme) : {}), ...(m && m.rowSpan > 1 ? { rowspan: m.rowSpan } : {}), ...(m && m.colSpan > 1 ? { colspan: m.colSpan } : {}) } });
        });
        return out;
    });
}

// A "styled" cell: its colours, weight and alignment, and horizontal rules only (a heavier one over a total row; the
// cell above it gets the same line as its bottom so PowerPoint draws one line).
function lookOptions(look: Map<string, CellLook>, i: number, j: number, rowSpan: number, theme: Theme): PptxGenJS.TableCellProps {
    const lk = look.get(`${i},${j}`);
    if (!lk) return {};
    const thin = (): PptxGenJS.BorderProps => ({ type: "solid", pt: 0.5, color: hex(theme.tableBorder) });
    const rule = (r?: CellLook["ruleTop"]): PptxGenJS.BorderProps => (r ? { type: "solid", pt: r.pt, color: hex(r.color) } : thin());
    const below = look.get(`${i + rowSpan},${j}`)?.ruleTop;
    return {
        bold: lk.bold, color: hex(lk.color), fill: { color: hex(lk.fill)! }, align: lk.align,
        border: [rule(lk.ruleTop), { type: "none" }, rule(below), { type: "none" }],
        ...(lk.align === "left" ? { margin: [0.04, 0.04, 0.04, 0.1] } : {}),
    };
}

function addChart(pptx: PptxGenJS, slide: PptxGenJS.Slide, el: ChartElement, theme: Theme, box: Box) {
    // pptxgenjs throws while writing the chart workbook for an empty chart; leave it out instead.
    if (!el.series.length || !el.categories.length) return;
    // null stays null: pptxgenjs writes an empty point and displayBlanksAs "gap" leaves a hole
    // instead of a zero bar / a dip to zero.
    const data = el.series.map((s) => ({ name: s.name, labels: el.categories, values: s.values.map((v) => (v == null ? null : v)) as number[] }));
    // One colour per series, like ChartView. A single-series chart gets a one-entry list: with more entries
    // pptxgenjs colours every bar differently (varyColors).
    // A colour per bar (pointColors) on a one-series bar chart: the per-bar list makes pptxgenjs vary the colours.
    const perPoint = el.series.length === 1 && el.chartType === "bar" && !!el.pointColors?.length;
    const colors = perPoint
        ? el.categories.map((_, i) => hex((el.pointColors?.[i] && roleColor(theme, el.pointColors[i])) || seriesColor(el, 0, theme.chartColors))!)
        : el.series.map((_, i) => hex(seriesColor(el, i, theme.chartColors))!);
    const fs = el.style.fontSize ?? 10;
    const common: PptxGenJS.IChartOpts = {
        ...box, // chart frames cannot be rotated in PowerPoint; rotation is ignored for charts
        objectName: shapeName(el.id),
        showValue: el.showValues, dataLabelFontSize: el.valueLabels?.size ?? Math.max(7, fs - 1), dataLabelColor: hex(theme.bodyColor), dataLabelFontBold: !!el.valueLabels?.bold,
        dataLabelFormatCode: el.valueLabels?.thousands ? "#,##0" : "General", // the default "#,##0" rounds 69.7 -> 70 and FCR 1.56 -> 2
        catAxisLabelFontFace: theme.bodyFont, valAxisLabelFontFace: theme.bodyFont, dataLabelFontFace: theme.bodyFont, legendFontFace: theme.bodyFont,
        showLegend: el.series.length > 1, legendPos: "t", legendFontSize: fs, legendColor: hex(theme.bodyColor),
        catAxisLabelFontSize: fs, valAxisLabelFontSize: fs, catAxisLabelColor: hex(theme.mutedColor), valAxisLabelColor: hex(theme.mutedColor),
        valGridLine: { color: hex(theme.gridColor)!, size: 0.5 }, catAxisLineShow: true,
        displayBlanksAs: "gap", chartColors: colors,
    };
    // Beautified charts (pptx-chart.ts): number format, label size, grid, legend, dashed target line.
    const look = chartLook(el, theme);
    if (look) Object.assign(common, look.common);
    if (el.secondAxis && el.chartType === "bar" && data.length >= 2 && !look) {
        // Last series on a second value axis (right). Two bar groups on two axes would be drawn over each other, so
        // each group gets an empty series in the other group's place (they stand side by side); the export hides the
        // empty series' legend entries (hideBlankLegendEntries).
        const blank = (name: string) => ({ name, labels: el.categories, values: el.categories.map(() => null) as unknown as number[] });
        const main = data.slice(0, -1), last = data[data.length - 1];
        const types: PptxGenJS.IChartMulti[] = [
            { type: pptx.ChartType.bar, data: [...main, blank(" ")], options: { barDir: "col", barGapWidthPct: 60, chartColors: [...colors.slice(0, -1), colors[colors.length - 1]] } },
            { type: pptx.ChartType.bar, data: [...main.map((_, i) => blank(" ".repeat(i + 2))), last], options: { barDir: "col", barGapWidthPct: 60, secondaryValAxis: true, secondaryCatAxis: true, chartColors: [...colors.slice(0, -1), colors[colors.length - 1]] } },
        ];
        const axes = {
            valAxes: [
                { showValAxisTitle: false, valAxisLabelFormatCode: "#,##0", valGridLine: { color: hex(theme.gridColor)!, size: 0.5 } },
                { showValAxisTitle: false, valAxisLabelFormatCode: "#,##0", valGridLine: { style: "none" } },
            ],
            catAxes: [{ catAxisTitle: "" }, { catAxisHidden: true }],
            showLegend: true, legendPos: "t",
        };
        const o = { ...common, ...axes } as any;
        slide.addChart(types, o, o);
        return;
    }
    if (el.chartType === "barTarget" && data.length >= 2) {
        // Combo chart: actual = clustered bars, target = dashed line with markers over the bars, same axes.
        // Target values are not labelled (they collide with the bar labels; the table below lists them).
        const types: PptxGenJS.IChartMulti[] = [
            { type: pptx.ChartType.bar, data: [data[0]], options: { barDir: "col", barGapWidthPct: 60, chartColors: [colors[0]] } },
            { type: pptx.ChartType.line, data: data.slice(1), options: { showValue: false, chartColors: [colors[1]], lineSize: 2, lineDash: "dash", lineDataSymbol: "dash", lineDataSymbolSize: 14, lineDataSymbolLineColor: colors[1], ...look?.target } },
        ];
        // Multi-type signature: addChart(types, options). The options go in the `data` slot (pptxgenjs reads
        // `data || options`); passing them in both slots also gets `_type` set on the object it uses.
        slide.addChart(types, common as any, common);
        return;
    }
    if (el.chartType === "line") {
        slide.addChart(pptx.ChartType.line, data, { ...common, lineSize: 2, lineDataSymbol: "circle", lineDataSymbolSize: 7, ...look?.line });
        return;
    }
    slide.addChart(pptx.ChartType.bar, data, { ...common, barDir: "col", barGapWidthPct: 60 });
}

function addSlide(pptx: PptxGenJS, s: Slide, theme: Theme, images: Record<string, string>, logo?: string) {
    const slide = pptx.addSlide();
    slide.background = { color: hex(slideBackground(s, theme))! };
    // Transitions and animations: pptxgenjs 3.12 has no API for them; pptx-anim.ts adds them to the written file.
    for (const el of [...s.elements].sort((a, b) => a.z - b.z)) addElement(pptx, slide, el, theme, images, logo);
}

/**
 * Deck -> .pptx as base64. `images` maps image element ids to data URLs with crop and flip already applied.
 * The logo (LOGO_URI) comes from `opts.logoDataUrl`, the standard deck's pictures (std-assets.ts "asset:" uris) from
 * `opts.assets` (uri -> data URL).
 */
export async function buildPptxBase64(deck: Deck, photos: Record<string, string>, opts: { logoDataUrl?: string; assets?: Record<string, string> } = {}): Promise<string> {
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
    pptx.title = deck.title;
    pptx.author = deck.officerName;
    const theme = getTheme(deck.themeId);
    const slides = deck.slides.filter((s) => !s.hidden);
    const images = { ...photos };
    for (const s of slides) for (const el of s.elements) if (el.kind === "image" && opts.assets?.[el.uri] && !images[el.id]) images[el.id] = opts.assets[el.uri];
    for (const s of slides) addSlide(pptx, s, theme, images, opts.logoDataUrl);
    const b64 = (await pptx.write({ outputType: "base64", compression: true })) as string;
    const styled = await injectChartStyles(b64, slides, theme);
    const twoAxes = slides.some((s) => s.elements.some((e) => e.kind === "chart" && e.secondAxis));
    return injectAnimations(twoAxes ? await hideBlankLegendEntries(styled) : styled, slides);
}

// Second-axis charts carry empty, blank-named series that only space the two bar groups apart (addChart): their
// legend entries are deleted so the legend lists the real series only.
async function hideBlankLegendEntries(b64: string): Promise<string> {
    const zip = await JSZip.loadAsync(b64, { base64: true });
    for (const path of Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))) {
        const xml = await zip.file(path)!.async("string");
        const blank = [...xml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)]
            .map((m) => ({ idx: /<c:idx val="(\d+)"/.exec(m[0])?.[1], name: /<c:tx>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/.exec(m[0])?.[1] }))
            .filter((x) => x.idx != null && x.name != null && !x.name.trim());
        if (!blank.length || !xml.includes("<c:legendPos")) continue;
        const entries = blank.map((x) => `<c:legendEntry><c:idx val="${x.idx}"/><c:delete val="1"/></c:legendEntry>`).join("");
        zip.file(path, xml.replace(/(<c:legendPos val="[a-z]+"\/>)/, `$1${entries}`));
    }
    return zip.generateAsync({ type: "base64", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
