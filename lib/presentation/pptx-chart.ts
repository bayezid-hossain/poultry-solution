// Beautified charts in the exported .pptx (model.ts ChartElement clean / highlightBest / targetLine; chart-style.ts
// decides what is shown, the same as ChartView). Two parts:
// - chartLook: pptxgenjs options for addChart (number format, label size, grid, legend, the dashed target line);
// - injectChartStyles: what pptxgenjs 3.12 cannot write, added to the chart XML of the written file: the best
//   point's own colour (<c:dPt>, every tied point), its "Best: Nov" callout and the "Target" label (rich-text <c:dLbl>), and the
//   value labels left out so none overlap (<c:dLbl><c:delete/>). Charts are found by shape name (pptx-anim.ts).
// Pure TypeScript (JSZip only): runs on Hermes and in Node.
import type PptxGenJS from "pptxgenjs";
import JSZip from "jszip";
import { calloutColor, cleanBaseColor, cleanGridColor, formatCode, formatValue, highlightColor, isBeautified, isBestPoint, labelPlan, lineSeries, showLegend, stepDecimals, targetColor, valueAxis, valueFormat } from "./chart-style";
import { slideBackground, type ChartElement, type Slide } from "./model";
import { shapeName } from "./pptx-anim";
import type { Theme } from "./themes";

const hex = (c: string) => c.replace("#", "").slice(0, 6).toUpperCase();

export type ChartLook = { common: Partial<PptxGenJS.IChartOpts>; target: Partial<PptxGenJS.IChartOpts>; line: Partial<PptxGenJS.IChartOpts> };

// Option overrides for a beautified chart; null for a plain one (exported as before).
export function chartLook(el: ChartElement, theme: Theme): ChartLook | null {
    if (!isBeautified(el)) return null;
    const plan = labelPlan(el);
    const fs = el.style.fontSize ?? 10;
    const common: Partial<PptxGenJS.IChartOpts> = { dataLabelFontSize: plan.pt };
    if (el.clean) {
        const axis = valueAxis(el);
        Object.assign(common, {
            dataLabelFormatCode: formatCode(valueFormat(el)),
            valGridLine: { color: hex(cleanGridColor(theme)), size: 0.5 },
            valAxisLineShow: false, valAxisLabelFontSize: Math.max(7, fs - 1),
            // the app's axis (chart-style.ts valueAxis): same range and round steps
            valAxisMinVal: axis.min, valAxisMaxVal: axis.max, valAxisMajorUnit: axis.step,
            valAxisLabelFormatCode: stepDecimals(axis.step) ? `#,##0.${"0".repeat(stepDecimals(axis.step))}` : "#,##0",
            catAxisLineShow: true, catAxisLineColor: hex(cleanBaseColor(theme)), catAxisLabelColor: hex(theme.bodyColor),
            showLegend: showLegend(el),
        } satisfies Partial<PptxGenJS.IChartOpts>);
    }
    const target: Partial<PptxGenJS.IChartOpts> = el.targetLine
        ? { chartColors: [hex(targetColor(el, theme))], lineSize: 2.5, lineDash: "dash", lineDataSymbol: "none", lineDataSymbolSize: 2 }
        : {};
    // line charts: labels above the points, as in the app (PowerPoint puts them to the right)
    const line: Partial<PptxGenJS.IChartOpts> = { dataLabelPosition: "t" };
    return { common, target, line };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const run = (t: string, pt: number, color: string, font: string, bold: boolean) =>
    `<a:r><a:rPr lang="en-US" sz="${Math.round(pt * 100)}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill><a:latin typeface="${esc(font)}"/></a:rPr><a:t>${esc(t)}</a:t></a:r>`;
const SHOW = (val: boolean) => `<c:showLegendKey val="0"/><c:showVal val="${val ? 1 : 0}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>`;
const fillXml = (c: string) => `<c:spPr><a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill></c:spPr>`;
// A label with its own text (one paragraph per line); pos: "outEnd" for bars, "t" / "r" for line points.
// fill: a box in the slide colour behind it (so the target line passes behind the label, not through it).
const richLabel = (idx: number, lines: { t: string; color: string; bold: boolean }[], pt: number, font: string, pos: string, fill?: string) =>
    `<c:dLbl><c:idx val="${idx}"/><c:layout/><c:tx><c:rich><a:bodyPr/><a:lstStyle/>${lines.map((l) => `<a:p><a:pPr><a:defRPr/></a:pPr>${run(l.t, pt, l.color, font, l.bold)}</a:p>`).join("")}</c:rich></c:tx>${fill ? fillXml(fill) : ""}<c:dLblPos val="${pos}"/>${SHOW(true)}</c:dLbl>`;
const deleted = (idx: number) => `<c:dLbl><c:idx val="${idx}"/><c:delete val="1"/></c:dLbl>`;

// The chart XML of one beautified chart, with per-point colours and labels added.
// background: the slide colour, behind bar labels a target line crosses.
export function patchChartXml(xml: string, el: ChartElement, theme: Theme, background = theme.background): string {
    const plan = labelPlan(el);
    const fmt = valueFormat(el);
    const n = el.categories.length;
    const lines = lineSeries(el);
    const best = plan.best;
    const hl = best ? highlightColor(el, theme) : "";
    const font = theme.bodyFont;
    return xml.replace(/<c:ser>([\s\S]*?)<\/c:ser>/g, (whole, inner: string) => {
        const si = Number(/<c:idx val="(\d+)"\/>/.exec(inner)?.[1] ?? -1);
        if (si < 0 || si >= el.series.length) return whole;
        const isLine = lines.includes(si);
        const values = el.series[si].values.slice(0, n);
        const dPts: string[] = [];
        const dLbls: string[] = [];
        const isTarget = el.chartType === "barTarget" && si >= 1;
        // bar labels of a chart with a target line get a box in the slide colour: the dashed line passes behind them
        const boxed = !!el.targetLine && el.chartType === "barTarget" && si === 0 ? background : undefined;
        if (isTarget) {
            if (el.targetLine) {
                const last = values.map((v, i) => (v != null && Number.isFinite(v) ? i : -1)).filter((i) => i >= 0).pop();
                if (last != null) dLbls.push(richLabel(last, [{ t: "Target", color: targetColor(el, theme), bold: true }], plan.pt, font, "r"));
            }
        } else {
            values.forEach((v, i) => {
                if (isBestPoint(best, si, i)) {
                    dPts.push(isLine
                        ? `<c:dPt><c:idx val="${i}"/><c:marker><c:symbol val="circle"/><c:size val="10"/><c:spPr><a:solidFill><a:srgbClr val="${hex(hl)}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="${hex(theme.background)}"/></a:solidFill></a:ln></c:spPr></c:marker><c:bubble3D val="0"/></c:dPt>`
                        : `<c:dPt><c:idx val="${i}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${hex(hl)}"/></a:solidFill></c:spPr></c:dPt>`);
                    // every tied point in the highlight colour; the callout only on the last one (its value in bold)
                    const value = el.showValues && v != null ? [{ t: formatValue(v, fmt), color: theme.bodyColor, bold: true }] : [];
                    const lbl = i === best!.index ? [{ t: best!.label, color: calloutColor(el, theme), bold: true }, ...value] : value;
                    if (lbl.length) dLbls.push(richLabel(i, lbl, plan.pt, font, isLine ? "t" : "outEnd", boxed));
                } else if (el.showValues && v != null && !plan.show[si]?.[i]) dLbls.push(deleted(i));
            });
        }
        if (!dPts.length && !dLbls.length && !boxed) return whole;
        let body = inner;
        if (boxed) body = body.replace(/(<c:dLbls>[\s\S]*?<c:numFmt [^>]*\/>)/, `$1${fillXml(boxed)}`);
        // the series' <c:dLbls>: per-point labels go first inside it; none written (should not happen): add one
        if (!/<c:dLbls>/.test(body)) body = body.replace(/<c:cat>/, `<c:dLbls>${SHOW(false)}</c:dLbls><c:cat>`);
        body = body.replace(/<c:dLbls>/, `<c:dLbls>${dLbls.join("")}`);
        if (isLine) {
            // schema order of a line series: ... spPr, marker, dPt, dLbls, cat ... (pptxgenjs writes dLbls before
            // marker and an invertIfNegative a line series does not have)
            body = body.replace(/<c:invertIfNegative val="\d"\/>/, "");
            const lbls = /<c:dLbls>[\s\S]*?<\/c:dLbls>/.exec(body)![0];
            body = body.replace(lbls, "");
            const marker = /<c:marker>[\s\S]*?<\/c:marker>/.exec(body)?.[0];
            body = marker ? body.replace(marker, `${marker}${dPts.join("")}${lbls}`) : body.replace(/<c:cat>/, `${dPts.join("")}${lbls}<c:cat>`);
        } else {
            body = body.replace(/<c:dLbls>/, `${dPts.join("")}<c:dLbls>`);
        }
        return `<c:ser>${body}</c:ser>`;
    });
}

// Chart part of each beautified chart shape of one slide: graphicFrame name -> r:id -> chart path.
function chartPaths(slideXml: string, relsXml: string, charts: ChartElement[]): Map<string, ChartElement> {
    const out = new Map<string, ChartElement>();
    for (const frame of slideXml.match(/<p:graphicFrame>[\s\S]*?<\/p:graphicFrame>/g) ?? []) {
        const name = /<p:cNvPr id="\d+" name="([^"]*)"/.exec(frame)?.[1];
        const rid = /<c:chart [^>]*r:id="([^"]+)"/.exec(frame)?.[1];
        const el = charts.find((c) => shapeName(c.id) === name);
        if (!el || !rid) continue;
        const target = new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(relsXml)?.[1]
            ?? new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(relsXml)?.[1];
        if (!target) continue;
        out.set(target.startsWith("/") ? target.slice(1) : `ppt/slides/${target}`.replace(/[^/]+\/\.\.\//g, ""), el);
    }
    return out;
}

/**
 * Adds the per-point colours and labels of beautified charts to a .pptx written by buildPptx. `slides` are the
 * exported slides in file order (hidden slides left out). Returns the file as base64; unchanged without such charts.
 */
export async function injectChartStyles(pptxBase64: string, slides: Pick<Slide, "elements" | "type" | "background">[], theme: Theme): Promise<string> {
    const beautified = (s: Pick<Slide, "elements" | "type" | "background">) => s.elements.filter((e): e is ChartElement => e.kind === "chart" && isBeautified(e) && e.series.length > 0 && e.categories.length > 0);
    if (!slides.some((s) => beautified(s).length)) return pptxBase64;
    const zip = await JSZip.loadAsync(pptxBase64, { base64: true });
    for (let i = 0; i < slides.length; i++) {
        const charts = beautified(slides[i]);
        if (!charts.length) continue;
        const slideXml = await zip.file(`ppt/slides/slide${i + 1}.xml`)?.async("string");
        const rels = await zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`)?.async("string");
        if (!slideXml || !rels) continue;
        for (const [path, el] of chartPaths(slideXml, rels, charts)) {
            const f = zip.file(path);
            if (f) zip.file(path, patchChartXml(await f.async("string"), el, theme, slideBackground(slides[i], theme)));
        }
    }
    return zip.generateAsync({ type: "base64", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
