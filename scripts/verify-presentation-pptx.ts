import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { applyInsights } from "../lib/presentation/ai-apply";
import { beautifySlide, withBackground } from "../lib/presentation/beautify";
import type { PresentationExtras } from "../lib/presentation/extras";
import { infographicSlide } from "../lib/presentation/infographic-layouts";
import { tableSlides, textSlide } from "../lib/presentation/layouts";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { buildDeck, WORK_PLAN_TITLE } from "../lib/presentation/templates";
import { getTheme } from "../lib/presentation/themes";
import { SAMPLE_INFOGRAPHICS } from "./infographic-samples";

const row = (monthNumber: number, chicksIn: number, feedConsumption: number, fcr: number, averagePrice: number) =>
    ({ month: "", monthNumber, chicksIn, chicksSold: chicksIn - 500, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption, survivalRate: 93.5, epi: 333, fcr, averagePrice, totalRevenue: 0 });
// Some months have no data on purpose: charts must leave gaps there, not draw zeros.
// monthNumber is 0-based like the API (January = 0)
const annual = { monthlyData: [row(0, 37300, 2000, 1.56, 130.6), row(1, 38000, 1394, 1.66, 138.4), row(2, 41200, 1800, 1.52, 141), row(4, 39900, 1700, 1.58, 128.5), row(5, 42100, 1950, 1.6, 135.2), row(10, 1200, 300, 1.5, 132)] };
// 20 farmers so the running-stock table spills onto a "(continued)" slide
const names = Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, name: i === 0 ? "MAIMUNA POULTRY" : `FARMER ${i + 1}`, location: i % 2 ? "Bhaluka" : "Trishal" }));
const farmers = { items: names.map((n, i) => ({ ...n, activeCyclesCount: i < 16 ? 1 : 0, mainStock: 100 + i * 7 })) };
const cycles = names.slice(0, 16).map((n, i) => ({ farmerId: n.id, farmerName: n.name, farmerLocation: n.location, doc: 1000 + i * 50, age: 5 + i, farmerMainStock: 100 + i * 7, mainStockUpdatedAt: "2026-11-29" }));
// MAIMUNA POULTRY runs three cycles: its name, main stock and last update are merged cells over three rows
const active = { items: [...cycles, { ...cycles[0], doc: 800, age: 12 }, { ...cycles[0], doc: 600, age: 25 }] };
// extra report data (officer.reports.presentationExtras): the nine automatic slides filled
const m12 = <T>(f: (m: number) => T) => Array.from({ length: 12 }, (_, i) => f(i + 1));
const extras: PresentationExtras = {
    feedSalesByMonth: m12((m) => ({ month: m, bags: m <= 11 ? 1500 + m * 40 : 0, tons: m <= 11 ? (1500 + m * 40) * 0.05 : 0 })),
    farmCapacity: names.map((n, i) => ({ farmerId: n.id, capacity: 1000 + (i % 5) * 500 })),
    emptyFarmers: names.slice(16).map((n, i) => ({ farmerId: n.id, name: n.name, location: n.location, capacity: 1500, lastCycleEnd: `2026-10-${String(10 + i).padStart(2, "0")}`, feedLeftTons: 0.35 * (i + 1), daysEmpty: 30 - i * 4 })),
    visitsByMonth: m12((m) => ({ month: m, visits: m <= 11 ? 50 + m : 0, visitDays: m <= 11 ? 22 : 0, avgPerDay: m <= 11 ? Math.round(((50 + m) / 22) * 10) / 10 : 0 })),
    problemsByMonth: m12((m) => ({ month: m, items: m === 1 ? ["Gumboro", "Cold stress"] : m === 4 ? ["Heat stress", "Coccidiosis", "Low water intake"] : m === 7 ? ["Heat stress"] : m === 10 ? ["Ranikhet (ND)", "CRD"] : [] })),
    additions: m12((m) => ({ month: m, farmers: m === 2 ? [{ name: "NEW DAWN POULTRY", capacity: 2000 }, { name: "SHAPLA FARM", capacity: 1200 }, { name: "KAMAL AGRO", capacity: 1500 }] : m === 6 ? [{ name: "RUPALI POULTRY", capacity: 1000 }] : [] })),
    cancellations: m12((m) => ({ month: m, farmers: m === 5 ? [{ name: "OLD MILL FARM", capacity: 800 }] : [] })),
    customers: [
        { party: "Rahim Traders", location: "Bhaluka Bazar", birds: 42000, saleDays: 18, perDay: 2333 },
        { party: "Hasan Broiler House", location: "Trishal", birds: 15000, saleDays: 9, perDay: 1667 },
        { party: "Karim Store", location: "Gafargaon", birds: 900, saleDays: 1, perDay: 900 },
    ],
};
const deck = buildDeck({
    month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope",
    targets: { "2026-01": 40000, "2026-02": 40000, "2026-03": 40000, "2026-05": 40000, "2026-06": 42000, "2026-11": 40000 },
    auto: { annual, production: [], placements: { farmers: active.items.map((a) => ({ farmerId: a.farmerId, totalDoc: a.doc })) }, active, farmers, policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: "135" }, { effectiveFrom: "2026-06-01", baseSellPrice: "140" }], placedThisMonth: 1200, extras },
});

(async () => {
    // a rotated image element on the market-visit slide
    const logoPng = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
    const mv = deck.slides.find((s) => s.title === "Market Visit")!;
    mv.elements.push({ id: "img1", kind: "image", uri: "file:///x.png", naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 100, y: 160, w: 300, h: 330, rotation: 30, z: 3, style: {} });

    // charts with no series or no categories are skipped, not thrown on
    mv.elements.push({ id: "c-empty", kind: "chart", chartType: "bar", categories: ["Jan"], series: [], showValues: true, x: 700, y: 160, w: 400, h: 300, rotation: 0, z: 4, style: {} });
    mv.elements.push({ id: "c-nocat", kind: "chart", chartType: "line", categories: [], series: [{ name: "X", values: [] }], showValues: false, x: 700, y: 470, w: 400, h: 200, rotation: 0, z: 5, style: {} });

    // per-word formatting: one bold word and one red underlined word in the work plan
    const wp = deck.slides.find((s) => s.title === WORK_PLAN_TITLE)!;
    const body = wp.elements.find((e) => e.kind === "text" && e.text.startsWith("1. Search"))!;
    assert.ok(body.kind === "text");
    if (body.kind === "text") {
        const head = "1. Search and develop new farmers";
        body.runs = [{ t: "1. " }, { t: "Search", b: true }, { t: " and develop new " }, { t: "farmers", c: "#FF0000", u: true }, { t: body.text.slice(head.length) }];
        assert.equal(body.runs.map((r) => r.t).join(""), body.text);
    }

    // an AI "Key insights" panel beside the narrowed month-wise DOC chart
    const di = deck.slides.findIndex((s) => s.source === "docByMonth");
    deck.slides[di] = applyInsights(deck.slides[di], [
        "DOC placement peaked in Jun at 42100 Pcs, above the 42000 target",
        "Mar placed 41200 Pcs, beating the 40000 target",
        "Nov placed only 1200 Pcs against a 40000 target",
    ], getTheme("newhope"));
    console.log("insights panel on slide", di + 1);

    // an AI infographic (cycle: shapes, icons as custom geometry, card text) after the insights slide
    deck.slides.splice(di + 1, 0, infographicSlide(SAMPLE_INFOGRAPHICS[0], getTheme("newhope")));
    console.log("infographic on slide", di + 2);

    // merged cells: a 2 x 2 block, a header spanning two columns and a vertical span (table-merge.ts)
    const mergedRows = [["Area", "Farms", "", "Note"], ["Bhaluka", "12", "1,200", "big block"], ["", "", "", "spans"], ["Trishal", "8", "800", ""]];
    const merged = tableSlides({ title: "Merged cells", rows: mergedRows, headerRow: true, merges: [{ r: 0, c: 1, rowSpan: 1, colSpan: 2 }, { r: 1, c: 0, rowSpan: 2, colSpan: 1 }, { r: 1, c: 1, rowSpan: 2, colSpan: 2 }, { r: 2, c: 3, rowSpan: 2, colSpan: 1 }] }, getTheme("newhope"))[0];
    deck.slides.splice(di + 2, 0, merged);
    console.log("merged cells on slide", di + 3);

    // a beautified slide: tidy + card, icon and highlighted words on a text slide
    const plain = textSlide({ title: "Farm Visit Summary", body: "This month I visited 58 farms in Bhaluka and Trishal. FCR stayed at 1.52 and mortality under 4%. Two farms need better brooding before winter." }, getTheme("newhope"));
    const pb = plain.elements.find((e) => e.slot === "body")!;
    Object.assign(pb, { x: 70, y: 150, w: 700, h: 300 });
    const pretty = beautifySlide(plain, [
        { type: "layout", variant: "textCard" },
        { type: "emphasize", elementId: pb.id, words: ["58 farms", "1.52"] },
        { type: "icon", elementId: pb.id, icon: "stethoscope" },
    ], getTheme("newhope")).slide;
    deck.slides.splice(di + 3, 0, pretty);
    console.log("beautified slide on slide", di + 4, pretty.layoutId);

    // a title slide with a background picture (Beautify "Add a background picture"): picture first, the wash bands
    // over it (strong behind the text, light on the right), the text on top
    const photoJpg = readFileSync("assets/feature graphic.jpeg").toString("base64");
    const withBg = withBackground(deck.slides[0], { uri: "file:///bg.jpg", naturalW: 1024, naturalH: 500 }, getTheme("newhope"));
    const bgId = withBg.elements.find((e) => e.slot === "background")!.id;
    deck.slides.splice(di + 4, 0, withBg);
    console.log("background picture on slide", di + 5);

    const b64 = await buildPptxBase64(deck, { img1: `data:image/png;base64,${logoPng}`, [bgId]: `data:image/jpeg;base64,${photoJpg}` }, { logoDataUrl: `data:image/png;base64,${logoPng}` });
    assert.ok(b64.length > 10000);
    mkdirSync("tmp", { recursive: true });
    writeFileSync("tmp/sample.pptx", Buffer.from(b64, "base64"));
    // merged: [slide, row, col, rows, cols] of every merged area (1-based, as PowerPoint counts), for check-pptx.ps1
    const visible = deck.slides.filter((s) => !s.hidden);
    const mergedAreas = visible.flatMap((s, i) => s.elements.flatMap((e) => (e.kind === "table" ? e.merges ?? [] : []).map((m) => [i + 1, m.r + 1, m.c + 1, m.rowSpan, m.colSpan])));
    assert.ok(mergedAreas.length >= 7 && mergedAreas.some((m) => m[0] !== visible.indexOf(merged) + 1), "merged cells on the running-stock slide too");
    writeFileSync("tmp/sample-expect.json", JSON.stringify({ slides: visible.length, merged: mergedAreas }));
    console.log("wrote tmp/sample.pptx with", deck.slides.length, "slides");
})().catch((e) => { console.error(e); process.exit(1); });
