// Beautify's options for one slide (beautify-options.ts): list / paragraph / table / chart designs, COMBINED on a chart +
// table slide, the AI's small actions as one more option when it looks different, duplicates dropped, best first, at
// most 4; local options without the AI (older server, failed request). Also: tied best points, Best / Highest wording,
// KPI card words, and layout switches on a slide with KPI cards.
// Run: npx tsx scripts/verify-presentation-beautify-options.ts
// Then look at the slides: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1
//   -Path tmp/beautify-options.pptx -ExpectFile tmp/beautify-options-expect.json -Basic
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import JSZip from "jszip";
import { beautifyInput, beautifySlide, visiblyChanged } from "../lib/presentation/beautify";
import { beautifyOptions, MAX_OPTIONS, type BeautifyOption } from "../lib/presentation/beautify-options";
import { paragraphOf } from "../lib/presentation/beautify-paragraph";
import { listOf } from "../lib/presentation/beautify-redesign";
import { KPI_SLOT, pickKpis } from "../lib/presentation/beautify-table";
import { bestPoint, labelPlan } from "../lib/presentation/chart-style";
import * as G from "../lib/presentation/generators";
import { titleSlide } from "../lib/presentation/layouts";
import { applyLayout, layoutVariants, nextLayout } from "../lib/presentation/layout-variants";
import { newDeck, SLIDE_H, SLIDE_W, type ChartElement, type Rect, type Slide, type SlideElement, type TableElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { patchChartXml } from "../lib/presentation/pptx-chart";
import { tableShape, valueSense } from "../lib/presentation/table-look";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const inside = (e: Rect) => e.x >= -0.5 && e.y >= -0.5 && e.x + e.w <= SLIDE_W + 0.5 && e.y + e.h <= SLIDE_H + 0.5;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const labels = (o: BeautifyOption[]) => o.map((x) => x.label);
const base = { rotation: 0, style: {} };

// ---------------------------------------------------------------- fixtures (real generator output)
// Jan..Nov reported. FCR best in Nov; DOC placement highest in Oct; feed sale best in Oct; Our Price 162 Sep..Dec (a tie).
const FCR = [1.56, 1.66, 1.62, 1.58, 1.61, 1.55, 1.52, 1.6, 1.49, 1.51, 1.45];
const DOC = [37300, 38000, 41250, 39800, 42100, 40500, 43900, 45200, 44800, 48650, 46300];
const AVG = [130.6, 138.4, 141.2, 136.8, 129.5, 133.3, 140.1, 145.6, 151.2, 148.9, 144.7];
const TONS = [62, 50.5, 69.5, 56, 63.75, 71, 66.5, 74, 70.25, 81.5, 77];
const annual = { monthlyData: FCR.map((fcr, m) => ({ monthNumber: m, chicksIn: DOC[m], chicksSold: DOC[m] - 900, averageAge: 31, totalBirdWeight: 60000, feedConsumption: TONS[m] * 20, survivalRate: 95, epi: 330, fcr, averagePrice: AVG[m] })) };
const targets = Object.fromEntries(Array.from({ length: 12 }, (_, m) => [`2026-${String(m + 1).padStart(2, "0")}`, m < 6 ? 40000 : 45000]));
const policies = [{ effectiveFrom: "2026-01-01T00:00:00Z", baseSellPrice: "151" }, { effectiveFrom: "2026-05-01T00:00:00Z", baseSellPrice: "156.5" }, { effectiveFrom: "2026-09-01T00:00:00Z", baseSellPrice: "162" }];

const feed = G.feedByMonth(annual, theme, { feedSalesByMonth: TONS.map((tons, m) => ({ month: m + 1, bags: tons * 20, tons })) });
const fcr = G.fcrByMonth(annual, theme);
const doc = G.docPlacementByMonth(annual, targets, theme, 2026);
const price = G.priceSummary(annual, policies, 2026, theme);
const running = G.runningStock({ items: [
    { farmerId: "a", farmerName: "Maimuna Poultry", doc: 2000, age: 12, farmerMainStock: 40 },
    { farmerId: "a", farmerName: "Maimuna Poultry", doc: 1500, age: 25, farmerMainStock: 40 },
    { farmerId: "b", farmerName: "Rahim Farm", doc: 1200, age: 18, farmerMainStock: 22.5 },
    { farmerId: "c", farmerName: "Karim Agro", doc: 3000, age: 30, farmerMainStock: 61 },
    { farmerId: "d", farmerName: "Sumi Farm", doc: 800, age: 7, farmerMainStock: 9 },
] }, theme)[0];

// an imported "Overview" slide: title, the officer's logo (locked), one paragraph text box
const OVERVIEW = "This month the team focused on farm visits and biosecurity across all our broiler farms. We visited 58 farms and trained 12 new farmers on brooding and vaccination.\n" +
    "Feed sale increased by 18% compared with last month, reaching 420 tons, while mortality dropped to 4.2% thanks to better ventilation and clean water. Two dealers in Bogura started ordering again after the price review. " +
    "Next month we plan to reach the target of 460 tons and keep mortality under 4% by visiting every farm at least twice.";
const paragraph: Slide = {
    id: "para", type: "custom", layoutId: "imported", title: "Overview", transition: "none", background: "#FFFFFF", elements: [
        { ...base, id: "title", kind: "text", text: "Overview", x: 80, y: 30, w: 900, h: 70, z: 1, style: { fontSize: 28, bold: true, color: "#1B5E20" } },
        { ...base, id: "logo", kind: "image", uri: "file:///logo.png", naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 1150, y: 18, w: 96, h: 106, z: 0, locked: true },
        { ...base, id: "body", kind: "text", text: OVERVIEW, x: 80, y: 140, w: 1100, h: 520, z: 3, style: { fontSize: 18, color: "#222222" } },
    ],
};
// slide 36 of an imported deck: 7 goals on cards
const GOALS = ["1.Search and develop new  farmers to expand the business.", "2.Motivate farmers to do business with us.", "3.Ensure proper biosecurity in every farms .",
    "4. Visit every farm regularly and collect data.", "5.Increase feed sale by 20% from last year.", "6.Reduce mortality under 5% .", "7. Full fill my Every Month Target ."];
const slide36: Slide = {
    id: "s36", type: "custom", layoutId: "imported", title: "Continue……", transition: "none", background: "#FFFFFF", elements: [
        { ...base, id: "title", kind: "text", text: "Continue……", x: 80, y: 30, w: 900, h: 70, z: 1, style: { fontSize: 28, bold: true, color: "#1B5E20" } },
        { ...base, id: "logo", kind: "image", uri: "file:///logo.png", naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 1150, y: 18, w: 96, h: 106, z: 0, locked: true },
        ...GOALS.flatMap((g, i): SlideElement[] => [
            { ...base, id: `card${i}`, kind: "shape", shape: "roundRect", x: 180, y: 130 + i * 80, w: 900, h: 66, z: 2 + i * 3, style: { fill: "#FFFFFF", borderColor: "#DDDDDD", radius: 10 } },
            { ...base, id: `goal${i}`, kind: "text", text: g, x: 228, y: 138 + i * 80, w: 830, h: 50, z: 4 + i * 3, style: { fontSize: 18, color: "#222222" } },
        ]),
    ],
};

// ---------------------------------------------------------------- the options of each sample slide (no AI)
const samples: [string, Slide][] = [["feed sale", feed], ["FCR", fcr], ["DOC placement", doc], ["yearly price", price], ["running stock", running], ["paragraph", paragraph], ["slide 36", slide36]];
const offered = new Map<string, BeautifyOption[]>();
for (const [name, s] of samples) {
    const o = beautifyOptions(s, theme);
    offered.set(name, o);
    console.log(`${name}: ${o.map((x) => `${x.label} [${x.detail}]`).join(" | ")}`);
}
const opts = (name: string) => offered.get(name)!;
assert.deepEqual(labels(opts("feed sale")), ["Styled table + best month", "KPI cards + styled table + best month", "Clean values"]);
assert.deepEqual(labels(opts("FCR")), ["Styled table + best month", "KPI cards + styled table + best month", "Clean values"]);
assert.deepEqual(labels(opts("DOC placement")), ["Styled table + highest month", "KPI cards + styled table + highest month", "Values + target"]);
assert.deepEqual(labels(opts("yearly price")), ["Styled table + highest month", "KPI cards + styled table + highest month", "Clean values"]);
assert.deepEqual(labels(opts("running stock")), ["Styled table"], "a farmer list: no KPI cards (no total, no periods)");
assert.deepEqual(tableShape(tableOf(opts("running stock")[0].slide)).extremes, [], "a farmer list: Age / DOC / bags never marked highest / lowest");
assert.equal(opts("running stock")[0].detail, "Table: coloured header, banded rows");
assert.deepEqual(labels(opts("paragraph")), ["Key point", "Two columns", "Highlight card"]);
assert.deepEqual(labels(opts("slide 36")), ["Icon grid", "Icon cards", "Numbered list"]);
for (const [name] of samples) {
    const o = opts(name);
    assert.ok(o.length >= 1 && o.length <= MAX_OPTIONS, `${name}: 1-${MAX_OPTIONS} options`);
    assert.equal(new Set(o.map((x) => x.key)).size, o.length, `${name}: unique keys`);
    for (const x of o) {
        assert.ok(x.detail.length > 0 && x.detail.length <= 120, `${name}/${x.label}: a short one-line detail`);
        assert.ok(visiblyChanged(samples.find(([n]) => n === name)![1], x.slide), `${name}/${x.label}: visibly different`);
        for (const e of x.slide.elements) assert.ok(inside(e), `${name}/${x.label}: ${e.kind} inside the slide`);
        assert.equal(x.slide.id, samples.find(([n]) => n === name)![1].id, "same slide id");
    }
    for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) assert.ok(visiblyChanged(o[i].slide, o[j].slide) || visiblyChanged(o[j].slide, o[i].slide), `${name}: options ${i} and ${j} differ`);
}
// combined: the styled table AND the highlighted chart on one slide; the data never changes
for (const name of ["feed sale", "FCR", "DOC placement", "yearly price"]) {
    const src = samples.find(([n]) => n === name)![1];
    const [styled, kpi, plain] = opts(name);
    assert.equal(tableOf(styled.slide).look, "styled");
    assert.ok(chartOf(styled.slide).highlightBest && chartOf(styled.slide).clean, `${name}: chart highlighted`);
    assert.deepEqual(chartOf(styled.slide).series, chartOf(src).series, `${name}: numbers unchanged`);
    assert.deepEqual(tableOf(styled.slide).rows, tableOf(src).rows, `${name}: table cells unchanged`);
    assert.ok(kpi.slide.elements.some((e) => e.slot === `${KPI_SLOT}:card`), `${name}: KPI cards`);
    assert.equal(tableOf(kpi.slide).look, "styled");
    assert.ok(chartOf(kpi.slide).highlightBest, `${name}: KPI option has the highlight too`);
    assert.ok(!chartOf(plain.slide).highlightBest && tableOf(plain.slide).look === undefined, `${name}: the chart-only option leaves the table`);
    const strip = kpi.slide.elements.filter((e) => e.slot?.startsWith(KPI_SLOT));
    for (const e of kpi.slide.elements.filter((x) => x.kind === "chart" || x.kind === "table")) for (const c of strip) assert.ok(!overlaps(e, c), `${name}: ${e.kind} clear of the KPI cards`);
}
// details say what changes, with the real callout
assert.match(opts("yearly price")[0].detail, /"Highest: Sep–Dec" marked/);
assert.match(opts("FCR")[0].detail, /"Best: Nov" marked/);
assert.match(opts("feed sale")[0].detail, /"Best: October" marked/);

// ---------------------------------------------------------------- the AI: one more option, duplicates dropped, failures fine
// the AI's small actions on the paragraph slide (a layout and an emphasis): offered after the local designs
const input = beautifyInput(paragraph, undefined, paragraphOf(paragraph)!.sentences);
assert.ok(input.sentences && input.sentences.length >= 2 && input.sentences.every((t) => t.length <= 240), "a paragraph slide sends its sentences");
assert.equal(beautifyInput(fcr).sentences, undefined, "other slides send none");
const tidy = beautifySlide(paragraph, [{ type: "emphasize", elementId: "body", words: ["420 tons"] }], theme);
assert.ok(tidy.changed);
const withAi = beautifyOptions(paragraph, theme, { tidy: { slide: tidy.slide, detail: "Tidied; 1 word emphasised" }, keySentence: "Next month we plan to reach the target of 460 tons and keep mortality under 4% by visiting every farm at least twice" });
assert.deepEqual(labels(withAi), ["Key point", "Two columns", "Highlight card", "AI tidy"]);
assert.match(withAi[0].detail, /picked by AI/);
assert.ok(withAi[0].slide.elements.some((e) => e.kind === "text" && e.text.includes("Next month we plan to reach the target of 460 tons")), "the AI's key sentence is the quote");
// a made-up key sentence is ignored (local pick)
const madeUp = beautifyOptions(paragraph, theme, { keySentence: "We are the best team in Bangladesh." });
assert.doesNotMatch(madeUp[0].detail, /AI/);
// the AI's result identical to a local design: not offered twice
assert.deepEqual(labels(beautifyOptions(fcr, theme, { tidy: { slide: opts("FCR")[0].slide, detail: "same" } })), labels(opts("FCR")));
// an AI result that changes nothing visible: not offered
assert.deepEqual(labels(beautifyOptions(fcr, theme, { tidy: { slide: fcr, detail: "nothing" } })), labels(opts("FCR")));
// a title slide: only the AI can help; without it "already looks good" ([])
const title = titleSlide({ title: "Monthly Review", subtitle: "November 2026", presenter: "Officer", department: "Sales" }, theme);
assert.deepEqual(beautifyOptions(title, theme), [], "nothing local for a title slide");
const titleTidy = beautifySlide(title, [{ type: "layout", variant: "titleCentered" }], theme);
assert.deepEqual(labels(beautifyOptions(title, theme, { tidy: { slide: titleTidy.slide, detail: "layout: Centred" } })), ["Tidy"]);
// at most 4 (list: 3 styles + the AI)
const listAi = beautifyOptions(slide36, theme, { tidy: { slide: beautifySlide(slide36, [{ type: "emphasize", elementId: "goal4", words: ["20%"] }], theme).slide, detail: "x" } });
assert.ok(listAi.length <= MAX_OPTIONS);
// the list redesign from the server (headings) still used
assert.ok(listOf(slide36));
// an applied design: offered again only what still differs; a fully designed slide: nothing
const applied = opts("FCR")[0].slide;
assert.ok(!labels(beautifyOptions(applied, theme)).includes("Styled table + best month"));
const done = { ...applied, elements: applied.elements.map((e) => (e.kind === "chart" ? { ...e, clean: true, showValues: true } : e)) };
assert.ok(beautifyOptions(done, theme).every((o) => o.label !== "Styled table + best month"));

// ---------------------------------------------------------------- ties: every tied point highlighted, one callout
const priceBest = bestPoint(chartOf(opts("yearly price")[0].slide))!;
assert.deepEqual(priceBest.points, [8, 9, 10, 11], "Our Price 162 in Sep, Oct, Nov, Dec: all four");
assert.equal(priceBest.index, 11, "callout on the most recent");
assert.equal(priceBest.label, "Highest: Sep–Dec", "price has no known direction: Highest, a run of months");
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const tie = (values: number[], better: "higher" | "lower" | "neutral" = "higher") => bestPoint({ categories: months.slice(0, values.length), series: [{ name: "Visits", values }], highlightBest: { better } });
assert.equal(tie([3, 5, 9, 4, 9, 2])!.label, "Best: Mar, May", "not neighbours: names");
assert.deepEqual(tie([3, 5, 9, 4, 9, 2])!.points, [2, 4]);
assert.equal(tie([9, 1, 9, 2, 9, 3, 9, 4, 2, 1])!.label, "Best ×4", "more than 3 apart: a count");
assert.equal(tie([1, 2, 9, 9, 3])!.label, "Best: Mar–Apr");
assert.equal(tie([1.5, 1.4, 1.6, 1.4, 1.7], "lower")!.label, "Best: Feb, Apr", "lower is better: tied lowest");
assert.equal(tie([1, 2, 9, 3], "neutral")!.label, "Highest: Mar");
assert.equal(tie([9, 9, 9, 1]), null, "most points tied: nothing stands out");
// labels: every tied point keeps its value label; the PowerPoint chart colours all four, one callout
const pc = chartOf(opts("yearly price")[0].slide);
const plan = labelPlan(pc);
for (const i of [8, 9, 10, 11]) assert.ok(plan.show[0][i], `tied point ${i} labelled`);
const fakeSer = (idx: number) => `<c:ser><c:idx val="${idx}"/><c:spPr/><c:invertIfNegative val="0"/><c:dLbls><c:showVal val="1"/></c:dLbls><c:cat/></c:ser>`;
const xml = patchChartXml(`<c:barChart>${fakeSer(0)}${fakeSer(1)}</c:barChart>`, pc, theme);
assert.equal((xml.match(/<c:dPt>/g) ?? []).length, 4, "four bars in the highlight colour");
assert.equal((xml.match(/Highest: Sep–Dec/g) ?? []).length, 1, "one callout");
assert.ok(!xml.includes("Best:"), "never called best");

// ---------------------------------------------------------------- one direction rule (chart, table look, KPI cards)
for (const [label, sense] of [["FCR", "lower"], ["Mortality %", "lower"], ["Deaths", "lower"], ["Weight loss", "lower"], ["Feed Cost", "lower"], ["Survival %", "higher"], ["EPI", "higher"],
    ["Avg Wt (kg)", "higher"], ["Profit", "higher"], ["Feed Sale (Ton)", "higher"], ["Sold", "higher"], ["Farm visits", "higher"], ["Our Price", "neutral"], ["Actual", "neutral"], ["Ton", "neutral"], ["Deadline", "neutral"]] as const) {
    assert.equal(valueSense(label), sense, `${label}: ${sense}`);
}
assert.equal(chartOf(opts("FCR")[0].slide).highlightBest!.better, "lower");
assert.equal(chartOf(opts("yearly price")[0].slide).highlightBest!.better, "neutral");
// KPI cards: FCR (lower is better) -> best / worst; price (unknown) -> highest / lowest
const fk = pickKpis(tableOf(fcr)).map((k) => k.label);
assert.deepEqual(fk, ["FCR · Nov (latest, best)", "FCR · Feb (worst)"], "Nov is the latest and the best: one card says both");
assert.ok(!fk.some((l) => /\((highest|lowest)\)$/.test(l)), "FCR: never highest / lowest");
const pk = pickKpis(tableOf(price)).map((k) => k.label);
console.log(`price cards: ${pk.join(" | ")}`);
// ties: 162 is the latest (Dec) and the highest (Sep-Dec): one card, not "162 Sep (highest)" next to "162 Dec (latest)"
assert.deepEqual(pk, ["Our Price · Dec (latest, highest)", "Avg Price · Nov (latest)", "Our Price · Jan–Apr (lowest)", "Avg Price · Sep (highest)"]);
assert.ok(!pk.some((l) => /\((best|worst)\)$/.test(l)), `price cards: ${pk.join(" | ")}`);
// KPI numbers as the chart shows them (separators, same decimals); one label size / one number size per strip
const kpiTexts = (s: Slide, slot: string) => s.elements.filter((e) => e.slot === `${KPI_SLOT}:${slot}`).map((e) => (e.kind === "text" ? e : null)!);
assert.deepEqual(kpiTexts(opts("DOC placement")[1].slide, "value").map((e) => e.text).slice(0, 2), ["46,300", "45,000"]);
assert.deepEqual(kpiTexts(opts("yearly price")[1].slide, "value").map((e) => e.text), ["162", "144.7", "151", "151.2"]);
for (const name of ["feed sale", "FCR", "DOC placement", "yearly price"]) {
    const s = opts(name)[1].slide;
    for (const slot of ["label", "value"]) assert.equal(new Set(kpiTexts(s, slot).map((e) => e.style.fontSize)).size, 1, `${name}: one ${slot} size`);
    assert.ok(kpiTexts(s, "label")[0].style.fontSize! >= 12, `${name}: labels >= 12 pt`);
}
// the long price label gets the series name on its own line (all labels alike), not a smaller font
assert.deepEqual(kpiTexts(opts("yearly price")[1].slide, "label").map((e) => e.text), ["Our Price\nDec · latest, highest", "Avg Price\nNov · latest", "Our Price\nJan–Apr · lowest", "Avg Price\nSep · highest"]);
const nonMonth = pickKpis({ rows: [["", "Rahim", "Karim", "Sumi"], ["FCR", "1.49", "1.63", "1.45"]], headerRow: true, linkedChartId: "c" }).map((k) => k.label);
assert.equal(nonMonth[0], "FCR · Sumi (best)", "not months, lower is better: the lowest is the best");
const nonMonthPrice = pickKpis({ rows: [["", "A", "B", "C"], ["Price", "150", "162", "158"]], headerRow: true, linkedChartId: "c" }).map((k) => k.label);
assert.equal(nonMonthPrice[0], "Price · B (highest)");
// feed sale: the series is "Ton" (no direction) but the title says sale: chart "Best: Oct" AND the table best / worst agree
const feedStyled = tableOf(opts("feed sale")[0].slide);
assert.equal(feedStyled.better, "higher");
assert.equal(chartOf(opts("feed sale")[0].slide).highlightBest!.better, "higher");
assert.ok(tableShape(feedStyled).extremes.some((x) => x.kind === "best") && !tableShape(feedStyled).extremes.some((x) => x.kind === "high"));
assert.ok(pickKpis(feedStyled).every((k) => !/\((highest|lowest)\)$/.test(k.label)));
assert.equal(tableOf(opts("yearly price")[0].slide).better, undefined, "two series: the title does not decide");
// the styled table marks the FCR row best / worst, the price row high / low
assert.ok(tableShape(tableOf(fcr)).extremes.some((x) => x.kind === "worst"));
assert.ok(tableShape(tableOf(price)).extremes.every((x) => x.kind === "high" || x.kind === "low"));

// ---------------------------------------------------------------- layout switches keep the KPI cards clear
for (const name of ["feed sale", "FCR", "DOC placement", "yearly price"]) {
    let s = opts(name)[1].slide;
    const strip = s.elements.filter((e) => e.slot?.startsWith(KPI_SLOT));
    const stripBottom = Math.max(...strip.map((e) => e.y + e.h));
    const ids = s.elements.map((e) => e.id).sort();
    const variants = layoutVariants(s).map((v) => v.id);
    assert.ok(variants.length >= 2, `${name}: has layouts`);
    for (const v of [...variants, ...variants]) {
        s = applyLayout(s, v, theme);
        assert.deepEqual(s.elements.map((e) => e.id).sort(), ids, `${name} ${v}: every element kept`);
        assert.deepEqual(s.elements.filter((e) => e.slot?.startsWith(KPI_SLOT)), strip, `${name} ${v}: KPI cards unchanged`);
        for (const e of s.elements.filter((x) => x.kind === "chart" || x.kind === "table")) {
            assert.ok(e.y >= stripBottom, `${name} ${v}: ${e.kind} below the cards (${e.y} >= ${stripBottom})`);
            assert.ok(inside(e), `${name} ${v}: ${e.kind} inside`);
            assert.ok(e.kind !== "chart" || e.h >= 200, `${name} ${v}: chart still tall enough (${e.h})`);
            for (const o of s.elements.filter((x) => (x.kind === "chart" || x.kind === "table") && x.id !== e.id)) assert.ok(!overlaps(e, o), `${name} ${v}: chart and table apart`);
        }
    }
    const n = nextLayout(s, theme);
    for (const e of n.elements.filter((x) => x.kind === "chart" || x.kind === "table")) assert.ok(e.y >= stripBottom, `${name} next: ${e.kind} below the cards`);
}
// without KPI cards the layouts are as before
const plainLayout = applyLayout(fcr, "chartLeft", theme);
assert.equal(chartOf(plainLayout).y, 130, "no KPI cards: chart at the top as before");

// ---------------------------------------------------------------- PowerPoint: each slide's options
(async () => {
    const slides: Slide[] = [];
    for (const [, s] of samples) slides.push(s, ...offered.get(samples.find(([, x]) => x === s)![0])!.map((o) => o.slide));
    // a KPI slide after a layout switch
    slides.push(nextLayout(opts("FCR")[1].slide, theme));
    const deck = { ...newDeck({ month: "2026-11", officerName: "Officer", themeId: "newhope" }), slides: slides.map((s, i) => ({ ...s, id: `x${i}` })) };
    const b64 = await buildPptxBase64(deck, {});
    const zip = await JSZip.loadAsync(b64, { base64: true });
    const charts = await Promise.all(Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f)).map((f) => zip.file(f)!.async("string")));
    assert.ok(charts.some((c) => c.includes("<a:t>Highest: Sep–Dec</a:t>")), "price callout in the file");
    assert.ok(charts.some((c) => c.includes("<a:t>Best: Nov</a:t>")), "FCR callout in the file");
    mkdirSync("tmp", { recursive: true });
    writeFileSync("tmp/beautify-options.pptx", Buffer.from(b64, "base64"));
    writeFileSync("tmp/beautify-options-expect.json", JSON.stringify({ slides: slides.length }));
    console.log(`pptx: ${slides.length} slides`);
    console.log("presentation beautify options: all assertions passed");
})().catch((e) => { console.error(e); process.exit(1); });
