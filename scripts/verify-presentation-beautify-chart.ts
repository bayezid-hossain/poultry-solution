// Beautify of charts: best month highlighted with a real "Best: <month>" callout, target line, clean labels
// (beautify-chart.ts, chart-style.ts, pptx-chart.ts). Run: npx tsx scripts/verify-presentation-beautify-chart.ts
// Then look at the slides: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1
//   -Path tmp/beautify-chart.pptx -ExpectFile tmp/beautify-chart-expect.json -Basic
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import JSZip from "jszip";
import { betterOf, chartBeautifyOptions } from "../lib/presentation/beautify-chart";
import { barTargetLabelSpecs, barTargetPlacement, insideLabelColor, bestPoint, chartGeometry, formatValue, highlightColor, isBeautified, labelPlan, lowerIsBetter, textWidth, valueFormat, calloutColor } from "../lib/presentation/chart-style";
import * as G from "../lib/presentation/generators";
import { chartTableSlide } from "../lib/presentation/layouts";
import { newDeck, SLIDE_H, SLIDE_W, type ChartElement, type Slide, type TableElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { chartLook, patchChartXml } from "../lib/presentation/pptx-chart";
import { contrastRatio, getTheme, listThemes, restyleDeck } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;

// ---------------------------------------------------------------- fixtures from the real generators
// Jan..Nov reported, December not yet. FCR is lowest (best) in Nov; DOC placement highest in Oct; our price highest in Sep.
const FCR = [1.56, 1.66, 1.62, 1.58, 1.61, 1.55, 1.52, 1.6, 1.49, 1.51, 1.45];
const DOC = [37300, 38000, 41250, 39800, 42100, 40500, 43900, 45200, 44800, 48650, 46300];
const AVG = [130.6, 138.4, 141.2, 136.8, 129.5, 133.3, 140.1, 145.6, 151.2, 148.9, 144.7];
const annual = { monthlyData: FCR.map((fcr, m) => ({ monthNumber: m, chicksIn: DOC[m], chicksSold: DOC[m] - 900, averageAge: 31, totalBirdWeight: 60000, feedConsumption: 2000, survivalRate: 95, epi: 330, fcr, averagePrice: AVG[m] })) };
const targets = Object.fromEntries(Array.from({ length: 12 }, (_, m) => [`2026-${String(m + 1).padStart(2, "0")}`, m < 6 ? 40000 : 45000]));
const policies = [{ effectiveFrom: "2026-01-01T00:00:00Z", baseSellPrice: "151" }, { effectiveFrom: "2026-05-01T00:00:00Z", baseSellPrice: "156.5" }, { effectiveFrom: "2026-09-01T00:00:00Z", baseSellPrice: "162" }];

const fcrSlide = G.fcrByMonth(annual, theme);
const docSlide = G.docPlacementByMonth(annual, targets, theme, 2026);
const priceSlide = G.priceSummary(annual, policies, 2026, theme);
const feedSlide = G.feedByMonth({ monthlyData: annual.monthlyData.map((r, m) => ({ ...r, feedConsumption: 1800 + ((m * 397) % 900) })) }, theme);
// a dense chart: 24 fortnights of mortality, labels must thin out
const dense = chartTableSlide({ title: "Fortnightly Mortality (%)", chartType: "bar", categories: Array.from({ length: 24 }, (_, i) => `W${i * 2 + 1}`), series: [{ name: "Mortality %", values: Array.from({ length: 24 }, (_, i) => Math.round((3.2 + Math.sin(i / 2) * 1.4 + (i === 17 ? -1.6 : 0)) * 100) / 100) }] }, theme);

assert.equal(chartOf(fcrSlide).chartType, "bar", "FCR is a bar chart, as in the standard deck");
assert.equal(chartOf(docSlide).chartType, "barTarget");
assert.equal(chartOf(priceSlide).series.length, 2);

// ---------------------------------------------------------------- lower / higher is better
assert.ok(lowerIsBetter("FCR") && lowerIsBetter("Mortality %") && lowerIsBetter("Feed Cost") && lowerIsBetter("Deaths") && lowerIsBetter("Weight loss"));
assert.ok(!lowerIsBetter("Our Price") && !lowerIsBetter("Actual") && !lowerIsBetter("Ton") && !lowerIsBetter("Farmer No"));
assert.equal(betterOf(chartOf(fcrSlide), fcrSlide), "lower", "FCR: lower is better");
assert.equal(betterOf(chartOf(dense), dense), "lower", "mortality: lower is better");
assert.equal(betterOf(chartOf(docSlide), docSlide), "neutral", "DOC placement: no known direction");
assert.equal(betterOf(chartOf(priceSlide), priceSlide), "neutral", "price: no known direction");
assert.equal(betterOf(chartOf(feedSlide), feedSlide), "higher", "feed sale: higher is better");
// a one-series chart whose series has a neutral name: the title decides
assert.equal(betterOf({ ...chartOf(feedSlide), series: [{ name: "Value", values: [1, 2, 3] }] }, { title: "Monthly death count" }), "lower");
// several series: the title is not about the first one
assert.equal(betterOf(chartOf(priceSlide), { title: "Price and cost" }), "neutral");

// ---------------------------------------------------------------- options
const options = new Map<string, { name: string; slide: Slide }[]>();
for (const s of [fcrSlide, docSlide, priceSlide, feedSlide, dense]) options.set(s.source ?? s.title ?? "", chartBeautifyOptions(s, theme));
const opt = (s: Slide, name: string) => {
    const o = chartBeautifyOptions(s, theme).find((x) => x.name === name);
    assert.ok(o, `${s.title}: option "${name}" in [${chartBeautifyOptions(s, theme).map((x) => x.name).join(", ")}]`);
    return o!.slide;
};
assert.deepEqual(chartBeautifyOptions(fcrSlide, theme).map((o) => o.name), ["Highlight best month", "Clean values"]);
assert.deepEqual(chartBeautifyOptions(docSlide, theme).map((o) => o.name), ["Highlight highest month", "Values + target"]);
assert.deepEqual(chartBeautifyOptions(dense, theme).map((o) => o.name), ["Highlight best", "Clean values"], "W1..W47 are not months");
assert.deepEqual(chartBeautifyOptions(G.contents(["A", "B"], theme), theme), [], "no chart: no options");
// a chart with fewer than 3 values has no best point to show: only the clean look
const tiny = G.targetVsAchievement({ placed: 49540, target: 40000 }, theme);
assert.deepEqual(chartBeautifyOptions(tiny, theme).map((o) => o.name), ["Clean values"]);
// an option already applied is not offered again
const fcrBest = opt(fcrSlide, "Highlight best month");
assert.ok(!chartBeautifyOptions(fcrBest, theme).some((o) => o.name === "Highlight best month"), "applied option not offered again");
assert.ok(chartBeautifyOptions(fcrBest, theme).some((o) => o.name === "Clean values"), "the other look still offered");
// a locked chart is left alone
assert.deepEqual(chartBeautifyOptions({ ...fcrSlide, elements: fcrSlide.elements.map((e) => (e.kind === "chart" ? { ...e, locked: true } : e)) }, theme), []);

// ---------------------------------------------------------------- data never changes
function unchangedData(before: Slide, after: Slide, label: string) {
    const a = chartOf(before), b = chartOf(after);
    assert.deepEqual(b.categories, a.categories, `${label}: categories`);
    assert.deepEqual(b.series, a.series, `${label}: numbers`);
    assert.deepEqual(b.seriesColors, a.seriesColors, `${label}: series colours`);
    assert.deepEqual([b.x, b.y, b.w, b.h], [a.x, a.y, a.w, a.h], `${label}: chart box`);
    assert.deepEqual(tableOf(after), tableOf(before), `${label}: linked table unchanged`);
    assert.equal(tableOf(after).linkedChartId, b.id, `${label}: still linked`);
    assert.equal(after.elements.length, before.elements.length);
    for (const e of after.elements) assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W && e.y + e.h <= SLIDE_H, `${label}: ${e.kind} inside the slide`);
    for (const e of after.elements.filter((x) => x.kind !== "chart")) assert.deepEqual(e, before.elements.find((x) => x.id === e.id), `${label}: ${e.kind} untouched`);
}
const docBest = opt(docSlide, "Highlight highest month"), docTarget = opt(docSlide, "Values + target");
const priceBest = opt(priceSlide, "Highlight highest month"), feedBest = opt(feedSlide, "Highlight best month"), denseBest = opt(dense, "Highlight best");
const fcrClean = opt(fcrSlide, "Clean values");
for (const [b, a, l] of [[fcrSlide, fcrBest, "fcr"], [docSlide, docBest, "doc"], [docSlide, docTarget, "doc target"], [priceSlide, priceBest, "price"], [feedSlide, feedBest, "feed"], [dense, denseBest, "dense"], [fcrSlide, fcrClean, "fcr clean"]] as const) unchangedData(b, a, l);

// ---------------------------------------------------------------- the best point
const best = (s: Slide) => bestPoint(chartOf(s))!;
assert.deepEqual(best(fcrBest), { series: 0, index: 10, points: [10], value: 1.45, label: "Best: Nov" }, "FCR: the lowest month");
assert.deepEqual(best(docBest), { series: 0, index: 9, points: [9], value: 48650, label: "Highest: Oct" }, "DOC: the highest month of Actual (not Target), not called best");
assert.equal(best(priceBest).series, 0);
const ours = chartOf(priceSlide).series[0].values;
assert.equal(best(priceBest).value, Math.max(...ours.filter((v): v is number => v != null)), "price: highest of Our Price");
assert.equal(best(denseBest).label, `Best: ${chartOf(dense).categories[best(denseBest).index]}`);
assert.equal(best(denseBest).value, Math.min(...chartOf(dense).series[0].values.filter((v): v is number => v != null)), "mortality: the lowest");
// the callout is a real category of the chart and the value a real value
for (const s of [fcrBest, docBest, priceBest, feedBest, denseBest]) {
    const c = chartOf(s), b = best(s);
    for (const name of b.label.replace(/^(Best|Highest): /, "").split(/–|, /)) assert.ok(c.categories.includes(name), `${s.title}: callout "${b.label}" names real categories`);
    assert.equal(c.series[b.series].values[b.index], b.value);
}
assert.equal(chartOf(docBest).targetLine, true, "barTarget: target line on");
assert.equal(chartOf(docTarget).highlightBest, undefined);
assert.equal(chartOf(fcrClean).highlightBest, undefined);
assert.equal(chartOf(fcrBest).targetLine, undefined, "no target line on a line chart");
// the best point follows data edits (computed on every draw)
const edited: ChartElement = { ...chartOf(fcrBest), series: [{ name: "FCR", values: [...FCR.slice(0, 3), 1.31, ...FCR.slice(4)] }] };
assert.equal(bestPoint(edited)!.label, "Best: Apr");
// nothing stands out: no highlight
assert.equal(bestPoint({ ...edited, series: [{ name: "FCR", values: [1.5, 1.5, 1.5, null] }] }), null);
// plain charts are not beautified (old decks look as before)
assert.ok(!isBeautified(chartOf(fcrSlide)) && chartLook(chartOf(fcrSlide), theme) === null);

// ---------------------------------------------------------------- number format
assert.deepEqual(valueFormat(chartOf(docSlide)), { decimals: 0 });
assert.equal(formatValue(48650, { decimals: 0 }), "48,650");
assert.deepEqual(valueFormat(chartOf(fcrSlide)), { decimals: 2 });
assert.equal(formatValue(1.5, { decimals: 2 }), "1.50");
assert.equal(formatValue(-1234.5, { decimals: 1 }), "-1,234.5");

// ---------------------------------------------------------------- labels never overlap
function labelBoxes(el: ChartElement) {
    const plan = labelPlan(el);
    const g = chartGeometry(el, el.w, el.h, (el.style.fontSize ?? 10) * (720 / 540));
    const fmt = valueFormat(el);
    const bars = el.chartType === "line" ? [] : el.chartType === "barTarget" ? [0] : el.series.map((_, i) => i);
    const barW = (g.slot * 0.6) / Math.max(1, bars.length);
    const lineH = plan.pt * (720 / 540) * 1.2;
    const boxes: { x: number; y: number; w: number; h: number; what: string }[] = [];
    el.series.forEach((s, si) => s.values.forEach((v, i) => {
        if (v == null || !plan.show[si]?.[i]) return;
        const bi = bars.indexOf(si);
        const cx = bi >= 0 ? g.padL + i * g.slot + g.slot * 0.2 + bi * barW + barW / 2 : g.padL + i * g.slot + g.slot / 2;
        const top = (bi >= 0 ? Math.min(g.y(v), g.y(0)) : g.y(v)) - 4 - lineH;
        const w = textWidth(formatValue(v, fmt), plan.pt);
        boxes.push({ x: cx - w / 2, y: top, w, h: lineH, what: `${s.name} ${el.categories[i]}` });
        if (plan.best && plan.best.series === si && plan.best.index === i) {
            const cw = textWidth(plan.best.label, plan.pt);
            boxes.push({ x: cx - cw / 2, y: top - lineH, w: cw, h: lineH, what: "callout" });
        }
    }));
    return { plan, boxes };
}
for (const s of [fcrBest, docBest, priceBest, feedBest, denseBest, fcrClean, docTarget]) {
    const el = chartOf(s);
    const { plan, boxes } = labelBoxes(el);
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
        const p = boxes[a], q = boxes[b];
        const hit = p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
        assert.ok(!hit, `${s.title}: labels "${p.what}" and "${q.what}" overlap`);
    }
    assert.ok(plan.best == null || plan.show[plan.best.series][plan.best.index], `${s.title}: best value labelled`);
    assert.ok(plan.pt >= 7, "labels at least 7 pt");
}
// the dense chart thins its labels; the 12-month charts keep all of theirs
assert.ok(labelPlan(chartOf(denseBest)).show[0].filter(Boolean).length <= 13, "24 bars: at most every other label");
assert.equal(labelPlan(chartOf(fcrBest)).show[0].filter(Boolean).length, 11, "FCR: every month labelled");
// two series of 12 bars: the second series' labels would collide, only the first series keeps its labels
const pricePlan = labelPlan(chartOf(priceBest));
assert.ok(pricePlan.show[0].filter(Boolean).length >= 10);

// ---------------------------------------------------------------- theme switch restyles (nothing stored)
const deckOf = (slides: Slide[], themeId = "newhope") => ({ ...newDeck({ month: "2026-11", officerName: "Officer", themeId }), slides });
const dark = restyleDeck(deckOf([docBest]), "dark");
assert.deepEqual(chartOf(dark.slides[0]).highlightBest, chartOf(docBest).highlightBest, "flags survive the theme switch");
assert.equal(chartOf(dark.slides[0]).seriesColors, undefined, "no colours stored on the chart");
const colours = new Set<string>();
for (const t of listThemes()) {
    const el = chartOf(docBest);
    const hl = highlightColor(el, t);
    colours.add(hl);
    for (let i = 0; i < el.series.length; i++) assert.notEqual(hl.toUpperCase(), t.chartColors[i].toUpperCase(), `${t.id}: highlight differs from series ${i}`);
    assert.ok(contrastRatio(calloutColor(el, t), t.background) >= 3, `${t.id}: callout readable`);
    const look = chartLook(el, t)!;
    assert.ok(look.common.valGridLine, `${t.id}: grid`);
}
assert.ok(colours.size >= 3, "highlight follows the theme");
// an officer's own series colour is respected and the highlight avoids it
const own = { ...chartOf(feedBest), seriesColors: ["#F2A93B"] };
assert.notEqual(highlightColor(own, theme), "#F2A93B");

// ---------------------------------------------------------------- bar + target: values inside the bars (every such chart)
{
    // the import case: actual close to the target in some months (the dashed line runs near the bar tops)
    const IMP = [37300, 38000, 31720, 39000, 28520, 25680, 35840, 35000, 33200, 38400, 49540, null];
    const TGT = [40000, 40000, 40000, 40000, 35000, 30000, 35000, 35000, 40000, 40000, 40000, null];
    const plain = chartOf(chartTableSlide({ title: "This Year Month Wise Doc Placement", chartType: "barTarget", categories: chartOf(docSlide).categories, series: [{ name: "Actual", values: IMP }, { name: "Target", values: TGT }] }, theme));
    for (const el of [plain, chartOf(docSlide), chartOf(docBest), chartOf(docTarget)]) {
        const g = chartGeometry(el, el.w, el.h, (el.style.fontSize ?? 10) * (720 / 540));
        const { pt, pos, shift } = barTargetPlacement(el, g);
        const lh = pt * (720 / 540) * 1.2, pad = 3 * g.fontScale;
        pos.forEach((p, i) => {
            const v = el.series[0].values[i];
            if (v == null) { assert.equal(p, null); return; }
            assert.ok(p !== null, `${el.categories[i]}: placed`);
            if (p === "inEnd" || p === "under") {
                // inside the bar, and the target line does not cross the label (its value at this category)
                const top = g.y(v) + pad + shift[i];
                assert.ok(top + lh <= g.y(0), `${el.categories[i]}: inside the bar`);
                const t = el.series[1].values[i];
                if (t != null) assert.ok(g.y(t) < top - 1 || g.y(t) > top + lh + 1, `${el.categories[i]}: target ${t} clear of the label ${v}`);
            }
        });
        // labels with separators and readable on the bar
        const specs = barTargetLabelSpecs(el, theme, g);
        for (const sp of specs.filter((x) => !x.box && x.key !== "btTarget")) {
            assert.match(sp.text, /^\d{1,3}(,\d{3})*$/, `"${sp.text}" with separators`);
            assert.ok(contrastRatio(sp.color, theme.chartColors[0]) >= 3, "inside text readable on the bar");
        }
        assert.equal(specs.filter((x) => x.text === "Target").length, el.targetLine ? 0 : 1, "one Target label (a target line labels itself)");
    }
    assert.ok(barTargetPlacement(plain, chartGeometry(plain, plain.w, plain.h, 10 * (720 / 540))).pos.includes("under"), "July 35,840: moved under the line");
    // a bar too short for its label: above it when clear of the line, else none
    const short = { ...plain, series: [{ name: "Actual", values: [40000, 900, 41000, 800] }, { name: "Target", values: [40000, 40000, 40000, 2000] }], categories: ["Jan", "Feb", "Mar", "Apr"] };
    const sp = barTargetPlacement(short, chartGeometry(short, short.w, short.h, 10 * (720 / 540))).pos;
    assert.equal(sp[1], "above", "short bar, line far above: label above");
    assert.equal(sp[3], "hidden", "short bar, line right there: no label");
    for (const t of listThemes()) for (const c of t.chartColors) assert.ok(contrastRatio(insideLabelColor(c, t), c) >= 3, `${t.id} ${c}: inside label contrast`);
    // the export: inside end, separators, the line crossing moved, plain bar charts untouched
    const fake = `<c:barChart><c:ser><c:idx val="0"/><c:spPr/><c:invertIfNegative val="0"/><c:dLbls><c:numFmt formatCode="General" sourceLinked="0"/><c:txPr><a:bodyPr/></c:txPr><c:showLegendKey val="0"/><c:showVal val="1"/></c:dLbls><c:cat/></c:ser></c:barChart><c:lineChart><c:ser><c:idx val="1"/><c:spPr/><c:dLbls><c:showVal val="0"/></c:dLbls><c:marker/><c:cat/></c:ser></c:lineChart>`;
    const x = patchChartXml(fake, plain, theme);
    assert.match(x, /<c:numFmt formatCode="#,##0" sourceLinked="0"\/>(?:(?!<c:dLbl>)[\s\S])*<c:dLblPos val="inEnd"\/><c:showLegendKey/, "series labels inside end with separators");
    assert.match(x, /<c:dLbl><c:idx val="6"\/><c:layout><c:manualLayout><c:x val="0"\/><c:y val="0\.\d+"\/>/, "July moved under the line");
    assert.ok(!x.includes("<a:t>Target</a:t>"), "plain chart: the legend names the target");
    const plainBar = `<c:barChart><c:ser><c:idx val="0"/><c:dLbls><c:showVal val="1"/></c:dLbls><c:cat/></c:ser></c:barChart>`;
    assert.equal(patchChartXml(plainBar, chartOf(feedSlide), theme), plainBar, "plain bar chart unchanged");
}

// ---------------------------------------------------------------- PowerPoint
(async () => {
    // the chart XML gets the highlight colour, the callout, the target label and the thinned labels
    const doc = chartOf(docBest);
    const fakeSer = (idx: number, line: boolean) => `<c:ser><c:idx val="${idx}"/><c:spPr/>${line ? "" : `<c:invertIfNegative val="0"/>`}<c:dLbls><c:showVal val="1"/></c:dLbls>${line ? "<c:marker><c:symbol val=\"none\"/></c:marker>" : ""}<c:cat/></c:ser>`;
    const xml = patchChartXml(`<c:barChart>${fakeSer(0, false)}</c:barChart><c:lineChart>${fakeSer(1, true)}</c:lineChart>`, doc, theme);
    const hl = highlightColor(doc, theme).slice(1);
    assert.match(xml, new RegExp(`<c:dPt><c:idx val="9"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${hl}"/>`), "October bar in the highlight colour");
    assert.match(xml, /<a:t>Highest: Oct<\/a:t>[\s\S]*<a:t>48,650<\/a:t>/, "callout + value");
    assert.match(xml, /<c:dLbl><c:idx val="11"\/>[\s\S]*?<a:t>Target<\/a:t>[\s\S]*?<c:dLblPos val="r"\/>/, "Target label at the last target point");
    assert.ok(xml.indexOf("<c:dPt>") < xml.indexOf("<c:dLbls>"), "dPt before dLbls");
    const lineSer = /<c:lineChart>([\s\S]*)<\/c:lineChart>/.exec(xml)![1];
    assert.ok(lineSer.indexOf("</c:marker>") < lineSer.indexOf("<c:dLbls>") && !lineSer.includes("invertIfNegative"), "line series in schema order");
    const denseXml = patchChartXml(`<c:barChart>${fakeSer(0, false)}</c:barChart>`, chartOf(denseBest), theme);
    assert.ok((denseXml.match(/<c:delete val="1"\/>/g) ?? []).length >= 10, "dense chart: thinned labels deleted");

    const slides = [fcrBest, docBest, priceBest, feedBest, denseBest, docTarget, fcrSlide, docSlide];
    const deck = deckOf(slides);
    const b64 = await buildPptxBase64(deck, {});
    const zip = await JSZip.loadAsync(b64, { base64: true });
    const charts = await Promise.all(Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f)).sort((a, b) => Number(/(\d+)\.xml/.exec(a)![1]) - Number(/(\d+)\.xml/.exec(b)![1])).map((f) => zip.file(f)!.async("string")));
    assert.equal(charts.length, slides.length);
    assert.ok(charts[0].includes("<a:t>Best: Nov</a:t>") && charts[0].includes("<a:t>1.45</a:t>"), "FCR callout in the file");
    assert.ok(charts[0].includes('formatCode="#,##0.00"'), "FCR labels with 2 decimals");
    assert.ok(charts[1].includes("<a:t>Highest: Oct</a:t>") && charts[1].includes("<a:t>Target</a:t>") && charts[1].includes('<a:prstDash val="dash"/>'));
    assert.ok(!charts[6].includes("Best:") && !charts[7].includes("<c:dPt>"), "plain charts exported as before");
    // a dark deck: the highlight colour of the dark theme
    const darkB64 = await buildPptxBase64(restyleDeck(deckOf([docBest]), "dark"), {});
    const darkZip = await JSZip.loadAsync(darkB64, { base64: true });
    const darkChart = await darkZip.file(Object.keys(darkZip.files).find((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))!)!.async("string");
    assert.ok(darkChart.includes(highlightColor(doc, getTheme("dark")).slice(1)), "dark theme highlight in the file");
    mkdirSync("tmp", { recursive: true });
    writeFileSync("tmp/beautify-chart.pptx", Buffer.from(b64, "base64"));
    writeFileSync("tmp/beautify-chart-dark.pptx", Buffer.from(darkB64, "base64"));
    writeFileSync("tmp/beautify-chart-expect.json", JSON.stringify({ slides: slides.length }));
    writeFileSync("tmp/beautify-chart-dark-expect.json", JSON.stringify({ slides: 1 }));
    console.log("beautify chart: all checks passed; wrote tmp/beautify-chart.pptx and tmp/beautify-chart-dark.pptx");
})().catch((e) => { console.error(e); process.exit(1); });
