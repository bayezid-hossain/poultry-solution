// The template against the standard monthly deck (Nafi-Ul-Habib_Nov_2026.pptx): slide order and titles, the
// numbers two slides share (one computation, month-figures.ts), the Area Wise Volume cards, and a new officer with no
// data getting every standard slide with its structure and nothing of anyone else's.
// Run: npx tsx scripts/verify-presentation-standard.ts
// Then look at the slides: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1 -Path tmp/standard.pptx -ExpectFile tmp/standard-expect.json -Basic
// (and the same for tmp/standard-empty.pptx: a new officer with no data).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { draftSlide, insightSlides } from "../lib/presentation/ai-facts";
import { applyDraft, applyInsights } from "../lib/presentation/ai-apply";
import * as G from "../lib/presentation/generators";
import { applyLayout, layoutVariants } from "../lib/presentation/layout-variants";
import { listItems, monthCards } from "../lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type ChartElement, type Deck, type Slide, type TableElement, type TextElement } from "../lib/presentation/model";
import { monthFigures, pctText } from "../lib/presentation/month-figures";
import JSZip from "jszip";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { STD_ASSET_FILE } from "../lib/presentation/std-assets";
import { buildDeck, carryOver, EMPTY_AUTO, refreshSource } from "../lib/presentation/templates";
import { getTheme } from "../lib/presentation/themes";
import { auto, extras, farmers, placedThisMonth, targets } from "./standard-fixture";

const theme = getTheme("newhope");
const deck = buildDeck({ month: "2026-11", officerName: "Test Officer", department: "CBF Department, New Hope Farms BD Ltd", themeId: "newhope", auto, targets });
const empty = buildDeck({ month: "2026-11", officerName: "New Officer", department: "CBF Department", themeId: "newhope", auto: EMPTY_AUTO, targets: {} });

const by = (d: Deck, src: string) => d.slides.filter((s) => s.source === src);
const one = (d: Deck, src: string) => by(d, src)[0];
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const texts = (s: Slide) => s.elements.filter((e): e is TextElement => e.kind === "text");
const inside = (e: { x: number; y: number; w: number; h: number }) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W + 0.5 && e.y + e.h <= SLIDE_H + 0.5;
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;

// ---- the standard deck's 36 slides, in order (app title where it differs on purpose: comment = the standard's)
const STANDARD = [
    "Monthly Presentation", "Contents", "Doc Placement November", "Working Area", "Area Wise Other Company Capacity",
    "Monthly Target and Achievement", "Area Wise Volume This Month", "My Area-Based Farmer No & Capacity",
    "This Year Month Wise Doc Placement", "Doc and Feed Stock and Running Doc Input In This Month", // 10-11: one report, "(continued)"
    "Empty Farmer List", "Total Farm List and Equipment", "Own Farms Equipment", "Broiler Customer List",
    "Broiler Contract Farming Other Companies Policy", // "Faming" in the standard
    "Month Wise Daily Avg. Farm Visit", "Analysis of Production Record", "This Month Production Record",
    "Jan To Dec Broiler Performance", "Other Company Production Record In This Month",
    "Monthly Feed Sale/Ton", // "... Under Bhaluka Brach" (the officer's branch) in the standard
    "Faced with problems from Jan To Dec - 2026", "Jan – Dec Addition Farm List", "Jan – Dec Cancelation Farm List",
    "Yearly FCR record", "My Area Yearly Price Summary", "Problems and Winter Management",
    "Winter Management: Key to Success for Local Broiler Farms", "Brooding Management Is Everything in Winter",
    "Problems & Solution", "Target and Work Plan", "Targets December, 2026", "Continue……", "Market Visit", "Thank You All",
];
// app slides the standard does not have (asked for by the officers)
const APP_ONLY = ["Regular Customers"];
const mainTitles = (d: Deck) => d.slides.map((s) => s.title ?? "").filter((t) => !/\(continued\)$/.test(t) && !APP_ONLY.includes(t));
assert.deepEqual(mainTitles(deck), STANDARD, "slide order and titles as the standard deck");
assert.deepEqual(mainTitles(empty), STANDARD, "a new officer without data gets every standard slide");
assert.equal(deck.slides.findIndex((s) => s.title === "Regular Customers"), deck.slides.findIndex((s) => s.title === "Broiler Customer List") + 1, "Regular Customers right after the customer list");
console.log(`slide order ok (${deck.slides.length} slides with data, ${empty.slides.length} without)`);

// ---- one computation for the numbers several slides show
{
    const f = monthFigures("2026-11", auto, targets);
    assert.equal(f.target, 40000, "November target carried forward from September");
    assert.equal(f.docIn, placedThisMonth);
    assert.equal(f.achievedPct, 124);
    assert.equal(f.areas.reduce((n, a) => n + a.doc, 0), f.docIn, "areas add up to DOC IN");

    const tva = one(deck, "targetVsAchievement");
    assert.deepEqual(chartOf(tva).series[0].values, [f.target, f.docIn], "slide 6 bars");
    assert.deepEqual(tableOf(tva).rows, [["", "DOC Target", "DOC IN", "Target Achieved"], ["", String(f.target), String(f.docIn), pctText(f)]], "slide 6 table (as the standard)");
    assert.equal(tableOf(tva).linkedChartId, undefined, "slide 6 table is its own, like the standard");
    assert.deepEqual(chartOf(tva).pointColors, ["chart2", "chart1"], "DOC Target dark green, DOC IN light green");
    assert.ok(chartOf(tva).valueLabels?.bold, "bold value labels");
    assert.equal(texts(tva).find((e) => e.slot === "kpi")!.text, "124%", "slide 6 circle");

    const av = one(deck, "areaVolume");
    const rows = G.statRows(av);
    assert.deepEqual(rows.slice(0, 3), [["November Actual Target", "40000 Pcs"], ["Doc Input", "49540 Pcs"], ["Targets Achievement", "124%"]], "slide 7 cards = slide 6");
    assert.equal(rows.slice(3).reduce((n, r) => n + Number(r[1].replace(/\D/g, "")), 0), f.docIn, "slide 7 areas add up to DOC IN");
    assert.deepEqual(rows.slice(3).map((r) => r[0]), ["Churkhai", "Bhaluka", "Ghatail", "Trishal", "Boilor"]);

    const doc = chartOf(one(deck, "docByMonth"));
    assert.equal(doc.series[0].values[10], f.docIn, "slide 9: November actual = DOC IN");
    assert.equal(doc.series[1].values[10], f.target, "slide 9: November target = the target");
    assert.equal(doc.series[1].values[11], null, "no target drawn for December yet (as the standard)");
    const perf = tableOf(one(deck, "annualPerformance"));
    assert.equal(perf.rows.find((r) => r[0] === "November")![1], String(f.docIn), "slide 20: November chicks in = DOC IN");

    // the placement report and the annual report disagree: every slide still shows the placement total
    const odd = { ...auto, annual: { monthlyData: auto.annual.monthlyData.map((r) => (r.monthNumber === 10 ? { ...r, chicksIn: 23800 } : r)) } };
    const d2 = buildDeck({ month: "2026-11", officerName: "T", department: "", themeId: "newhope", auto: odd, targets });
    assert.equal(chartOf(one(d2, "docByMonth")).series[0].values[10], placedThisMonth);
    assert.equal(chartOf(one(d2, "targetVsAchievement")).series[0].values[1], placedThisMonth);
    assert.equal(G.statRows(one(d2, "areaVolume"))[1][1], `${placedThisMonth} Pcs`);

    // "Update from my data" on slide 6 updates slide 7 and the month-wise DOC chart too (they show the same numbers)
    const later = { ...auto, placedThisMonth: 52000, placements: { farmers: [...auto.placements.farmers, { farmerId: farmers.items[0].id, totalDoc: 2460 }] } };
    const r = refreshSource(deck, "targetVsAchievement", later);
    assert.deepEqual(chartOf(one(r, "targetVsAchievement")).series[0].values, [40000, 52000]);
    assert.equal(G.statRows(one(r, "areaVolume"))[1][1], "52000 Pcs", "slide 7 follows slide 6");
    assert.equal(chartOf(one(r, "docByMonth")).series[0].values[10], 52000, "slide 9 follows slide 6");
    assert.equal(r.slides.length, deck.slides.length);
    const r2 = refreshSource(deck, "areaVolume", later);
    assert.equal(chartOf(one(r2, "targetVsAchievement")).series[0].values[1], 52000, "and the other way round");
    console.log("shared numbers ok");
}

// ---- slide 6 and 7 structure
{
    const tva = one(deck, "targetVsAchievement");
    assert.ok(tva.elements.some((e) => e.kind === "image" && e.slot === "picture" && e.x > 700), "achievement picture on the right");
    assert.ok(tva.elements.some((e) => e.slot === "kpiLabel"), "Target Achieved label");
    for (const e of tva.elements) assert.ok(inside(e), `slide 6 ${e.slot} inside`);
    // its layouts keep everything inside and apart
    const list = layoutVariants(tva).map((v) => v.id);
    assert.deepEqual(list, ["targetAchievement", "targetWide", "targetCards"]);
    for (const id of list) {
        const s = applyLayout(tva, id, theme);
        const main = s.elements.filter((e) => ["chart", "table", "kpi", "picture", "kpiLabel"].includes(e.slot ?? ""));
        for (const e of s.elements) assert.ok(inside(e), `${id}: ${e.slot} inside`);
        // (the "Big number" card carries its label on it)
        const onCard = (x: string, y: string) => id === "targetCards" && [x, y].sort().join() === "kpi,kpiLabel";
        for (let a = 0; a < main.length; a++) for (let b = a + 1; b < main.length; b++) assert.ok(onCard(main[a].slot!, main[b].slot!) || !overlap(main[a], main[b]), `${id}: ${main[a].slot} / ${main[b].slot}`);
    }
    const back = applyLayout(applyLayout(tva, "targetCards", theme), "targetAchievement", theme);
    for (const e of tva.elements.filter((x) => !x.slot?.startsWith("deco:"))) {
        const n = back.elements.find((x) => x.id === e.id)!;
        assert.deepEqual([n.x, n.y, n.w, n.h], [e.x, e.y, e.w, e.h], `back in place: ${e.slot}`);
    }
    // AI insights panel: in the picture's column, nothing overlaps
    const ins = applyInsights(tva, ["DOC IN 49540 against 40000", "124% achieved"], theme);
    const p = ins.elements.find((e) => e.kind === "text" && e.aiRole === "insights")!;
    assert.ok(inside(p) && p.x >= 700);
    for (const e of ins.elements.filter((x) => ["chart", "table", "kpi", "picture"].includes(x.slot ?? ""))) assert.ok(!overlap(p, e), `insights / ${e.slot}`);

    const av = one(deck, "areaVolume");
    const cards = av.elements.filter((e) => /^stat\d+:card$/.test(e.slot ?? ""));
    assert.equal(cards.length, 3 + 5, "3 KPI cards + 5 area cards");
    assert.equal(cards[2].style.roles?.fill, "accent2", "achievement on the dark card");
    const dots = av.elements.filter((e) => /:dot$/.test(e.slot ?? ""));
    assert.deepEqual(dots.map((d) => d.style.roles?.fill), ["chart2", "chart1", "chart4", "chart3", "mutedColor"], "dot colours are theme roles");
    for (const e of av.elements) assert.ok(inside(e), `slide 7 ${e.slot} inside`);
    // AI payload: label / value rows
    const payload = insightSlides(deck).find((x) => x.slideId === av.id)!;
    assert.deepEqual(payload.rows![1], ["Doc Input", "49540 Pcs"]);

    // many areas: two rows, at most 10 cards, the rest as "Others"
    const many = Array.from({ length: 13 }, (_, i) => ({ name: `Area ${i + 1}`, doc: 1000 - i * 10 }));
    const big = G.areaVolume({ farmers: [] }, { items: [] }, { placed: many.reduce((n, a) => n + a.doc, 0), target: 20000, month: "2026-11", areas: many }, theme);
    const rows = G.statRows(big);
    assert.equal(rows.length, 3 + 10);
    assert.deepEqual(rows[12], ["Others", `${many.slice(9).reduce((n, a) => n + a.doc, 0)} Pcs`]);
    const bigCards = big.elements.filter((e) => /^stat\d+:card$/.test(e.slot ?? ""));
    assert.equal(new Set(bigCards.slice(3).map((c) => c.y)).size, 2, "two rows");
    for (const e of big.elements) assert.ok(inside(e), `many areas: ${e.slot} inside`);
    for (let a = 0; a < bigCards.length; a++) for (let b = a + 1; b < bigCards.length; b++) assert.ok(!overlap(bigCards[a], bigCards[b]));
    console.log("slide 6 / 7 structure ok");
}

// ---- other standard layouts
{
    assert.equal(chartOf(one(deck, "fcrByMonth")).chartType, "bar", "Yearly FCR record: bars, as the standard");
    assert.equal(chartOf(one(deck, "priceSummary")).chartType, "bar", "price summary stays a bar chart (asked for)");
    assert.ok(!one(deck, "farmVisit").elements.some((e) => e.kind === "table"), "farm visit: chart only");
    assert.ok(texts(one(deck, "farmVisit")).some((e) => e.text === "January To December-2026"));
    assert.ok(!tableOf(by(deck, "runningStock")[0]).rows[0].includes("Last Stock Updated"), "no Last Stock Updated column");
    const ef = by(deck, "emptyFarmers").flatMap((s) => tableOf(s).rows);
    assert.equal(ef[ef.length - 1][1], "Total:", "empty farmer list ends with a Total row");
    for (const title of ["Targets December, 2026", "Continue……"]) {
        const s = deck.slides.find((x) => x.title === title)!;
        assert.equal(listItems(s).length, 7, `${title}: 7 cards`);
        // AI drafts read and write the cards
        const d = draftSlide(s)!;
        assert.equal(d.text!.split("\n").length, 7);
        const s2 = applyDraft(s, { text: "1. One\n2. Two\n3. Three" });
        assert.deepEqual(listItems(s2).map((e) => e.text), ["1. One", "2. Two", "3. Three"]);
        assert.equal(s2.elements.filter((e) => e.slot === "item:card").length, 3);
    }
    const sections = deck.slides.filter((s) => s.type === "section");
    assert.equal(sections.length, 4);
    for (const s of sections) assert.ok(s.elements.some((e) => e.kind === "image" && e.slot === "panel" && e.uri.startsWith("asset:std-")), `${s.title}: standard picture`);
    assert.ok(deck.slides[deck.slides.length - 1].elements.some((e) => e.kind === "image" && e.uri === "asset:std-thank-you"));
    // next month: the targets title moves on a month, the work plan title stays
    const dec = carryOver(deck, { month: "2026-12", auto, targets: {} });
    assert.ok(dec.slides.some((s) => s.title === "Targets January, 2027"), dec.slides.map((s) => s.title).join(" | "));
    assert.ok(dec.slides.some((s) => s.title === "Doc Placement December"));
    console.log("standard layouts ok");
}

// ---- no data: every standard slide, structure intact, nothing of anyone else's
{
    const NO_DATA: string[] = [];
    const FIXTURE_WORDS = /(FARM [A-Z]+ \d|IDLE FARM|Trader (One|Two|Three)|Churkhai|Ghatail|Boilor|Nafi|Maimuna|Bhaluka Brach)/i;
    for (const s of empty.slides) {
        for (const e of s.elements) {
            const words = e.kind === "text" ? e.text : e.kind === "table" ? e.rows.flat().join(" ") : e.kind === "chart" ? [...e.categories, ...e.series.map((x) => x.name)].join(" ") : "";
            assert.ok(!FIXTURE_WORDS.test(words), `${s.title}: no other officer's data (${words.slice(0, 80)})`);
            if (e.kind === "chart") {
                assert.ok(e.categories.length >= 2 && e.series.length >= 1, `${s.title}: chart structure`);
                assert.ok(e.series.every((x) => x.values.every((v) => v == null)), `${s.title}: chart values blank`);
            }
            if (e.kind === "table") assert.ok(e.rows.length >= 2 && e.rows[0].some((h) => h.trim()), `${s.title}: header and a row to type into`);
        }
        if (s.source && !NO_DATA.includes(s.title ?? "")) NO_DATA.push(s.title ?? "");
    }
    for (const src of ["docByMonth", "feedByMonth", "fcrByMonth", "priceSummary"]) assert.equal(chartOf(one(empty, src)).categories.length, 12, `${src}: 12 months`);
    assert.equal(tableOf(one(empty, "annualPerformance")).rows.length, 13, "performance: 12 empty month rows");
    assert.equal(G.statRows(one(empty, "areaVolume")).length, 3 + 5, "area volume: 5 empty area cards");
    assert.equal(monthCards(one(empty, "problemsByMonth")).length, 12, "problems: 12 empty month cards");
    console.log(`no-data deck ok; automatic slides shown empty: ${NO_DATA.join("; ")}`);
}

async function write(d: Deck, name: string) {
    const logo = `data:image/png;base64,${readFileSync("assets/presentation/new-hope-logo.png").toString("base64")}`;
    const assets = Object.fromEntries(Object.entries(STD_ASSET_FILE).map(([uri, f]) => [uri, `data:image/${f.endsWith(".png") ? "png" : "jpeg"};base64,${readFileSync(`assets/presentation/${f}`).toString("base64")}`]));
    const b64 = await buildPptxBase64(d, {}, { logoDataUrl: logo, assets });
    mkdirSync("tmp", { recursive: true });
    writeFileSync(`tmp/${name}.pptx`, Buffer.from(b64, "base64"));
    writeFileSync(`tmp/${name}-expect.json`, JSON.stringify({ slides: d.slides.filter((s) => !s.hidden).length }));
}

// ---- the remaining standard details: slide 8's two axes, the problem cards, the feed title's branch, frames
{
    const fc = chartOf(one(deck, "farmerCapacity"));
    assert.deepEqual(fc.series.map((x) => x.name), ["Total Quantity", "Farmer No"], "slide 8: quantity, then farmer no");
    assert.ok(fc.secondAxis, "slide 8: farmer no on the second axis");
    const pb = one(deck, "problemsByMonth");
    assert.equal(monthCards(pb).length, 12, "slide 23: 12 month cards");
    assert.ok(monthCards(pb).every((e) => inside(e)));
    assert.equal(pb.elements.filter((e) => e.slot === "month:card" && e.style.roles?.fill === "tableStripe").length, 1, "December (after the deck month) tinted");
    // the officer's own branch from the account's department line; none: no branch in the title (never a fixed one)
    const withBranch = buildDeck({ month: "2026-11", officerName: "T", department: "CBF Department, Acme Feeds, Trishal Branch", themeId: "newhope", auto, targets });
    assert.equal(one(withBranch, "feedByMonth").title, "Monthly Feed Sale/Ton Under Trishal Branch");
    assert.equal(one(carryOver(withBranch, { month: "2026-12", auto, targets: {} }), "feedByMonth").title, "Monthly Feed Sale/Ton Under Trishal Branch", "branch kept on carry over");
    assert.equal(one(refreshSource(withBranch, "feedByMonth", auto), "feedByMonth").title, "Monthly Feed Sale/Ton Under Trishal Branch", "and on refresh");
    assert.equal(one(deck, "feedByMonth").title, "Monthly Feed Sale/Ton", "no branch known: none shown");
    assert.ok(!deck.slides.some((s) => /Bhaluka Bra/.test(s.title ?? "")));
    // section pictures sit in a white rounded frame
    for (const s of deck.slides.filter((x) => x.type === "section")) {
        const pic = s.elements.find((e) => e.slot === "panel" && e.kind === "image"), frame = s.elements.find((e) => e.slot === "frame");
        if (!pic) continue;
        assert.ok(frame && frame.x < pic.x && frame.y < pic.y && frame.x + frame.w > pic.x + pic.w && frame.z < pic.z, `${s.title}: framed picture`);
    }
    console.log("slide 8 axes, problem cards, feed branch, section frames ok");
}

(async () => {
    void extras;
    // bundled pictures stay small (app size)
    for (const f of Object.values(STD_ASSET_FILE)) assert.ok(readFileSync(`assets/presentation/${f}`).length <= 150 * 1024, `${f} <= 150 KB`);
    await write(deck, "standard");
    // slide 8 in the file: a chart with two value axes
    const zip = await JSZip.loadAsync(readFileSync("tmp/standard.pptx"));
    const xmls = await Promise.all(Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f)).map((f) => zip.file(f)!.async("string")));
    assert.ok(xmls.some((x) => (x.match(/<c:valAx>/g) ?? []).length === 2 && x.includes("Farmer No") && x.includes("Total Quantity")), "slide 8 chart has a second value axis");
    await write(empty, "standard-empty");
    console.log("STANDARD DECK CHECKS PASSED (wrote tmp/standard.pptx and tmp/standard-empty.pptx)");
})().catch((e) => { console.error(e); process.exit(1); });
