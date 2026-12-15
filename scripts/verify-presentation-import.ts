// Tests for the .pptx import (lib/presentation/pptx-import.ts, import-apply.ts).
// Run: npx tsx scripts/verify-presentation-import.ts
// Also writes tmp/import-roundtrip.pptx (reference deck -> import -> our exporter) for scripts/check-pptx.ps1.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import JSZip from "jszip";
import { applyImportChoices, defaultImportMonth, nextMonth } from "../lib/presentation/import-apply";
import type { ChartElement, Deck, ImageElement, TableElement, TextElement } from "../lib/presentation/model";
import { tableSlides } from "../lib/presentation/layouts";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { decodeBase64, detectMonth, imageSize, importErrorCode, importPptx, recogniseSource, type SaveMedia } from "../lib/presentation/pptx-import";
import { buildDeck, refreshSource, reportSourceOf, type AutoData } from "../lib/presentation/templates";
import { getTheme } from "../lib/presentation/themes";

const REFERENCE = "Nafi-Ul-Habib_Nov_2026.pptx";

// Fake media store: remembers the bytes so the round trip can hand them to the exporter.
function mediaStore() {
    const files = new Map<string, { ext: string; base64: string }>();
    const save: SaveMedia = async (m) => {
        const uri = `file:///import/${files.size + 1}.${m.ext}`;
        files.set(uri, { ext: m.ext, base64: m.base64 });
        return { uri, naturalW: m.width, naturalH: m.height };
    };
    return { files, save };
}

const row = (monthNumber: number, chicksIn: number, feedConsumption: number, fcr: number, averagePrice: number) =>
    ({ month: "", monthNumber, chicksIn, chicksSold: chicksIn - 500, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption, survivalRate: 93.5, epi: 333, fcr, averagePrice, totalRevenue: 0 });
const names = Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, name: `FARMER ${i + 1}`, location: i % 2 ? "Bhaluka" : "Trishal" }));
const farmers = { items: names.map((n, i) => ({ ...n, activeCyclesCount: i < 16 ? 1 : 0 })) };
const active = { items: names.slice(0, 16).map((n, i) => ({ farmerId: n.id, farmerName: n.name, farmerLocation: n.location, doc: 1000 + i * 50, age: 5 + i, farmerMainStock: 100 + i * 7, mainStockUpdatedAt: "2026-11-29" })) };
const autoFor = (jan: number): AutoData => ({
    annual: { monthlyData: [row(0, jan, 2000, 1.56, 130.6), row(1, 38000, 1394, 1.66, 138.4), row(2, 41200, 1800, 1.52, 141), row(4, 39900, 1700, 1.58, 128.5), row(10, 1200, 300, 1.5, 132)] },
    production: [], placements: { farmers: active.items.map((a) => ({ farmerId: a.farmerId, totalDoc: a.doc })) }, active, farmers,
    policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: "135" }], placedThisMonth: 1200,
} as unknown as AutoData);

(async () => {
    // ---- 1. pure helpers
    assert.equal(recogniseSource("This Year Month Wise Doc Placement"), "docByMonth");
    assert.equal(recogniseSource("Doc and Feed Stock and Running Doc Input In this month (continued)"), "runningStock");
    assert.equal(recogniseSource("My Area Yearly Price Summery"), "priceSummary");
    assert.equal(recogniseSource("Monthly Feed Sale/Ton Under Bhaluka Brach"), "feedByMonth");
    assert.equal(recogniseSource("Winter Management: Key to Success for Local Broiler Farms"), "seasonManagement");
    assert.equal(recogniseSource("Jan To Dec Broiler Performance"), "annualPerformance");
    assert.equal(recogniseSource("Working Area"), undefined);
    assert.equal(recogniseSource("Problems and Winter Management"), undefined);
    assert.equal(recogniseSource(""), undefined);
    assert.equal(detectMonth(["Monthly Presentation", "November - 2026"]), "2026-11");
    assert.equal(detectMonth(["Jan To Dec - 2026 report", "Sept 2025"]), "2025-09", "the end of a range is not the deck month");
    assert.equal(detectMonth(["no month here"]), null);
    assert.equal(nextMonth("2026-11"), "2026-12");
    assert.equal(nextMonth("2026-12"), "2027-01");
    assert.equal(defaultImportMonth(null, new Date(2026, 4, 3)), "2026-05");
    const logo = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
    assert.deepEqual(imageSize(decodeBase64(logo, 200)), { width: 231, height: 255 });
    // a tiny JPEG header: SOI, APP0 (16 bytes), SOF0 with height 0x0102, width 0x0304
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...Array(14).fill(0), 0xff, 0xc0, 0, 17, 8, 1, 2, 3, 4, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(imageSize(jpg), { width: 0x0304, height: 0x0102 });

    // ---- 2. errors
    const code = async (input: string) => importPptx(input, { saveMedia: mediaStore().save }).then(() => null, importErrorCode);
    assert.equal(await code(Buffer.from("hello").toString("base64")), "notPptx");
    const empty = new JSZip(); empty.file("word/document.xml", "<w/>");
    assert.equal(await code(await empty.generateAsync({ type: "base64" })), "notPptx");
    assert.equal(await code("A".repeat(Math.ceil((51 * 1024 * 1024 * 4) / 3))), "tooLarge");

    // ---- 3. own exporter round trip
    const deck = buildDeck({ month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope", targets: { "2026-01": 40000, "2026-11": 40000 }, auto: autoFor(37300) });
    const b64 = await buildPptxBase64(deck, {}, { logoDataUrl: `data:image/png;base64,${logo}` });
    const progress: number[] = [];
    const store = mediaStore();
    const r = await importPptx(b64, { saveMedia: store.save, onProgress: (d) => progress.push(d), officerName: "Test Officer" });
    assert.equal(r.deck.slides.length, deck.slides.length);
    assert.deepEqual(progress, deck.slides.map((_, i) => i + 1));
    assert.equal(r.fileMonth, "2026-11");
    assert.equal(store.files.size, 1, "the logo used on every slide is saved once");
    deck.slides.forEach((s, i) => assert.equal(r.deck.slides[i].title, s.title, `title of slide ${i + 1}`));
    const theme = getTheme("newhope");
    assert.equal(r.deck.slides[0].background, theme.titleBackground);
    assert.equal(r.deck.slides[1].background, theme.background);
    // table cells
    const ai = deck.slides.findIndex((s) => s.source === "annualPerformance");
    const srcTable = deck.slides[ai].elements.find((e): e is TableElement => e.kind === "table")!;
    const gotTable = r.deck.slides[ai].elements.find((e): e is TableElement => e.kind === "table")!;
    assert.deepEqual(gotTable.rows, srcTable.rows);
    assert.equal(gotTable.headerRow, true);
    assert.ok(Math.abs(gotTable.x - srcTable.x) < 1 && Math.abs(gotTable.w - srcTable.w) < 1, "table position");
    // combo chart: categories, values with gaps, colours
    const di = deck.slides.findIndex((s) => s.source === "docByMonth");
    const srcChart = deck.slides[di].elements.find((e): e is ChartElement => e.kind === "chart")!;
    const gotChart = r.deck.slides[di].elements.find((e): e is ChartElement => e.kind === "chart")!;
    assert.equal(gotChart.chartType, "barTarget");
    assert.deepEqual(gotChart.categories, srcChart.categories);
    assert.deepEqual(gotChart.series.map((s) => s.values), srcChart.series.map((s) => s.values));
    assert.deepEqual(gotChart.series.map((s) => s.name), ["Actual", "Target"]);
    assert.equal(gotChart.showValues, true);
    const fi = deck.slides.findIndex((s) => s.source === "fcrByMonth");
    assert.equal(r.deck.slides[fi].elements.find((e): e is ChartElement => e.kind === "chart")!.chartType, "bar");
    // text: size, colour, bold survive
    const srcTitle = deck.slides[di].elements.find((e): e is TextElement => e.kind === "text")!;
    const gotTitle = r.deck.slides[di].elements.find((e): e is TextElement => e.kind === "text" && e.text === srcTitle.text)!;
    assert.equal(gotTitle.style.fontSize, srcTitle.style.fontSize);
    assert.equal(gotTitle.style.bold, true);
    assert.equal(gotTitle.style.color?.toUpperCase(), srcTitle.style.color?.toUpperCase());
    // recognised report slides
    const auto = new Set(["docByMonth", "targetVsAchievement", "areaVolume", "runningStock", "emptyFarmers", "productionRecord", "annualPerformance", "feedByMonth", "fcrByMonth", "priceSummary", "seasonManagement", "farmerCapacity", "farmList", "customers", "regularCustomers", "farmVisit", "problemsByMonth", "additions", "cancellations"]);
    deck.slides.forEach((s, i) => assert.equal(r.report[i].recognisedSource, s.source && auto.has(s.source) ? s.source : undefined, `recognised source of slide ${i + 1} (${s.title})`));
    assert.equal(r.report.every((x) => x.skipped.length === 0), true, `nothing skipped in our own file: ${JSON.stringify(r.report.filter((x) => x.skipped.length))}`);

    // ---- 3b. merged cells round trip (gridSpan / rowSpan on the top-left a:tc, hMerge / vMerge on the covered ones)
    {
        const multi = { ...autoFor(37300), active: { items: [...active.items, { ...active.items[3], doc: 777, age: 30 }, { ...active.items[3], doc: 555, age: 40 }] } } as unknown as AutoData;
        const md = buildDeck({ month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope", targets: {}, auto: multi });
        const grid = tableSlides({ title: "Merged grid", rows: [["Area", "Farms", "", "Note"], ["Bhaluka", "12", "", "x"], ["", "", "", "y"]], headerRow: true,
            merges: [{ r: 0, c: 1, rowSpan: 1, colSpan: 2 }, { r: 1, c: 0, rowSpan: 2, colSpan: 1 }, { r: 1, c: 1, rowSpan: 2, colSpan: 2 }] }, theme)[0];
        md.slides.push(grid);
        const mb = await buildPptxBase64(md, {}, { logoDataUrl: `data:image/png;base64,${logo}` });
        const mr = await importPptx(mb, { saveMedia: mediaStore().save });
        let compared = 0;
        md.slides.forEach((s, i) => {
            const src = s.elements.find((e): e is TableElement => e.kind === "table");
            const got = mr.deck.slides[i].elements.find((e): e is TableElement => e.kind === "table");
            if (!src?.merges) return;
            assert.deepEqual(got?.merges, src.merges, `merges of slide ${i + 1} (${s.title})`);
            assert.deepEqual(got?.rows, src.rows, `rows of slide ${i + 1}`);
            compared++;
        });
        assert.ok(compared >= 2, `merged tables compared: ${compared}`);
        const rsGot = mr.deck.slides.filter((s) => s.title?.startsWith("Doc and Feed Stock")).flatMap((s) => s.elements.filter((e): e is TableElement => e.kind === "table"));
        assert.ok(rsGot.some((t) => t.merges?.some((m) => m.c === 0 && m.rowSpan === 3)), "running stock: farmer name merged over 3 cycles after import");
        const plain = r.deck.slides[ai].elements.find((e): e is TableElement => e.kind === "table")!;
        assert.equal(plain.merges, undefined, "tables without merged cells import without merges");
    }

    // ---- 4. apply choices
    const newData = autoFor(11111);
    const next = applyImportChoices(r, { month: "2026-12", updateReports: true, auto: { ...newData, placedThisMonth: 22222, annual: { monthlyData: [...newData.annual.monthlyData, row(11, 22222, 300, 1.5, 132)] } } as AutoData });
    assert.equal(next.month, "2026-12");
    const nd = next.slides.find((s) => s.source === "docByMonth")!;
    // month-by-month slides: only the new month comes from the data, earlier months stay as imported (month-merge.ts)
    assert.equal(nd.elements.find((e): e is ChartElement => e.kind === "chart")!.series[0].values[11], 22222, "December from the new data");
    assert.equal(nd.elements.find((e): e is ChartElement => e.kind === "chart")!.series[0].values[0], 37300, "January kept as imported");
    assert.ok(next.slides.some((s) => s.title === "Targets January, 2027"), "manual slides relabelled to the new month (next month's targets)");
    assert.equal(next.slides.filter((s) => s.source === "runningStock").length, deck.slides.filter((s) => s.source === "runningStock").length);
    const kept = applyImportChoices(r, { month: "2026-12", updateReports: false });
    assert.equal(kept.slides.length, r.deck.slides.length);
    assert.ok(kept.slides.every((s) => !s.source), "switch off: slides stay as imported");
    assert.equal(kept.slides[di].elements.find((e): e is ChartElement => e.kind === "chart")!.series[0].values[0], 37300);
    assert.equal(kept.slides[0].background, theme.titleBackground, "background survives the copy");
    kept.slides.forEach((s, i) => assert.equal(s.reportSource, r.report[i].recognisedSource, `kept slide ${i + 1} remembers its report`));
    assert.ok(next.slides.every((s) => !s.reportSource), "switch on: rebuilt slides are plain report slides");

    // ---- 4b. "Update from my data" on one slide (refreshSource)
    const kd = { ...kept, slides: kept.slides.map((s) => (s.reportSource === "runningStock" ? { ...s, hidden: true } : s)) };
    // "Update all months" rebuilds every month; the default (deck month only) keeps January as the slide shows it
    assert.equal(refreshSource(kd, "docByMonth", autoFor(22222)).slides[di].elements.find((e): e is ChartElement => e.kind === "chart")!.series[0].values[0], 37300, "default: earlier months kept");
    const one = refreshSource(kd, "docByMonth", autoFor(22222), "all");
    const oneDoc = one.slides.filter((s) => reportSourceOf(s) === "docByMonth");
    assert.equal(oneDoc.length, 1);
    assert.equal(oneDoc[0].source, "docByMonth", "rebuilt slide is a report slide");
    assert.equal(oneDoc[0].elements.find((e): e is ChartElement => e.kind === "chart")!.series[0].values[0], 22222, "rebuilt from the new data");
    assert.equal(one.slides.findIndex((s) => reportSourceOf(s) === "docByMonth"), di, "same position");
    const linked = new Set(["docByMonth", "targetVsAchievement", "areaVolume"]);   // one DOC-in figure: slides 6, 7 and 9 refresh together
    kd.slides.forEach((s, i) => { if (!linked.has(reportSourceOf(s) ?? "")) assert.equal(one.slides[i], s, `slide ${i + 1} untouched`); });
    assert.ok(one.slides.some((s) => s.source === "targetVsAchievement") && one.slides.some((s) => s.source === "areaVolume"), "linked slides rebuilt too");
    assert.equal(one.slides.length, kd.slides.length);
    // a report spread over continuation slides: all of them replaced by one fresh set, hidden flag kept
    const rsFirst = kd.slides.findIndex((s) => s.reportSource === "runningStock");
    const rs = refreshSource(kd, "runningStock", autoFor(22222));
    const rsSlides = rs.slides.filter((s) => reportSourceOf(s) === "runningStock");
    assert.ok(rsSlides.length >= 1 && rsSlides.every((s) => s.source === "runningStock" && s.hidden), "fresh set, hidden like the first");
    assert.equal(rs.slides.findIndex((s) => reportSourceOf(s) === "runningStock"), rsFirst);
    assert.deepEqual(rs.slides.slice(0, rsFirst), kd.slides.slice(0, rsFirst), "slides before untouched");
    // not a report, or no slide of it: unchanged
    assert.equal(refreshSource(kd, "nope", autoFor(1)), kd);
    assert.equal(refreshSource({ ...kd, slides: kd.slides.filter((s) => reportSourceOf(s) !== "fcrByMonth") }, "fcrByMonth", autoFor(1)).slides.length, kd.slides.length - kd.slides.filter((s) => reportSourceOf(s) === "fcrByMonth").length);
    // a generated deck (slides with `source`) updates the same way, with the deck's own DOC targets
    const gen = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "corporate", targets: { "2026-01": 40000 }, auto: autoFor(37300) });
    assert.equal(refreshSource(gen, "docByMonth", autoFor(30000)).slides.find((s) => s.source === "docByMonth")!.elements.find((e): e is ChartElement => e.kind === "chart")!.series[0].values[0], 37300, "default: January (an earlier month) kept");
    const g2 = refreshSource(gen, "docByMonth", autoFor(30000), "all");
    const gChart = g2.slides.find((s) => s.source === "docByMonth")!.elements.find((e): e is ChartElement => e.kind === "chart")!;
    assert.equal(gChart.series[0].values[0], 30000);
    assert.equal(gChart.series[1].values[0], 40000, "deck's DOC target kept");
    assert.equal(g2.slides.length, gen.slides.length);

    // ---- 5. reference deck
    if (!existsSync(REFERENCE)) {
        console.log(`(${REFERENCE} not found: reference deck checks skipped)`);
    } else {
        const ref = mediaStore();
        const t0 = Date.now();
        const rr = await importPptx(readFileSync(REFERENCE).toString("base64"), { saveMedia: ref.save });
        console.log(`reference: ${rr.stats.slides} slides in ${Date.now() - t0} ms`, rr.stats, `media files ${ref.files.size}`);
        for (const x of rr.report) console.log(`  ${String(x.slideIndex + 1).padStart(2)} ${x.title.slice(0, 50).padEnd(50)} ${x.recognisedSource ?? ""}${x.skipped.length ? `  skipped: ${x.skipped.join("; ")}` : ""}`);
        assert.equal(rr.deck.slides.length, 36);
        assert.equal(rr.fileMonth, "2026-11");
        assert.equal(rr.report[8].title, "This Year Month Wise Doc Placement");
        assert.equal(rr.report[8].recognisedSource, "docByMonth");
        assert.equal(rr.report[9].recognisedSource, "runningStock");
        assert.equal(rr.report[3].recognisedSource, undefined, "Working Area is a manual slide");
        const t13 = rr.deck.slides[12].elements.find((e): e is TableElement => e.kind === "table")!;
        assert.deepEqual(t13.rows[0], ["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"]);
        assert.equal(t13.headerRow, true);
        const bg = rr.deck.slides[0].elements.find((e): e is ImageElement => e.kind === "image" && !!e.locked);
        assert.ok(bg && bg.x === 0 && bg.y === 0 && Math.round(bg.w) === 1280 && Math.round(bg.h) === 720, "picture background -> locked full-slide image");
        const cropped = rr.deck.slides[35].elements.find((e): e is ImageElement => e.kind === "image" && e.crop.t > 0);
        assert.ok(cropped && Math.abs(cropped.crop.t - 0.125) < 1e-9 && Math.abs(cropped.crop.b - 0.125) < 1e-9, "srcRect -> crop");
        const title = rr.deck.slides[0].elements.find((e): e is TextElement => e.kind === "text" && e.text.includes("November - 2026"))!;
        assert.equal(title.style.fontSize, 54);
        const next2 = applyImportChoices(rr, { month: "2026-12", updateReports: false });
        assert.ok(next2.slides[0].elements.some((e) => e.kind === "text" && e.text.includes("December - 2026")), "title slide relabelled");

        // Round trip for scripts/check-pptx.ps1: our exporter with the imported pictures (crop is not baked here).
        const images: Record<string, string> = {};
        for (const s of rr.deck.slides) for (const e of s.elements) {
            if (e.kind !== "image") continue;
            const f = ref.files.get(e.uri);
            if (f) images[e.id] = `data:image/${f.ext === "jpg" ? "jpeg" : f.ext};base64,${f.base64}`;
        }
        const out = await buildPptxBase64(rr.deck as Deck, images, { logoDataUrl: `data:image/png;base64,${logo}` });
        mkdirSync("tmp", { recursive: true });
        writeFileSync("tmp/import-roundtrip.pptx", Buffer.from(out, "base64"));
        writeFileSync("tmp/import-expect.json", JSON.stringify({ slides: rr.deck.slides.filter((s) => !s.hidden).length }));
        console.log("wrote tmp/import-roundtrip.pptx");
    }
    console.log("presentation import checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
