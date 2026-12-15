import assert from "node:assert/strict";
import { draftPayload, insightSlides, rewriteInput, stripPhoneColumns } from "../lib/presentation/ai-facts";
import { textHeight, applyDraft, applyImageToCard, applyInsights, applyPhotoRows, applyRewriteRows, insertSlidesAfter, INSIGHTS_HEADING, normalizePhotoRows, photoRowsForTable, photoTableSlides } from "../lib/presentation/ai-apply";
import { coverCrop } from "../lib/presentation/images";
import { listItems, tableSlides, textSlide } from "../lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type ChartElement, type Deck, type ImageElement, type Slide, type SlideElement, type TableElement, type TextElement } from "../lib/presentation/model";
import { buildDeck, WORK_PLAN_TITLE } from "../lib/presentation/templates";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");

// ---- fixture deck (same shape as the pptx fixture), with 20 production rows so that table spills onto a
// "(continued)" slide (13 rows per slide)
const row = (monthNumber: number, chicksIn: number, feedConsumption: number, fcr: number, averagePrice: number, survivalRate = 93.5) =>
    ({ month: "", monthNumber, chicksIn, chicksSold: chicksIn - 500, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption, survivalRate, epi: 333, fcr, averagePrice, totalRevenue: 0 });
const annual = { monthlyData: [row(0, 37300, 2000, 1.56, 130.6, 94.1), row(1, 38000, 1394, 1.66, 138.4, 81.6), row(2, 41200, 1800, 1.52, 141), row(10, 1200, 300, 1.5, 132)] };
const names = Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, name: `FARMER ${i + 1}`, location: i % 2 ? "Bhaluka" : "Trishal" }));
const farmers = { items: names.map((n, i) => ({ ...n, activeCyclesCount: i < 4 ? 1 : 0, mainStock: 100 })) };
const active = { items: names.slice(0, 4).map((n, i) => ({ farmerId: n.id, farmerName: n.name, farmerLocation: n.location, doc: 1000 + i * 50, age: 5 + i, farmerMainStock: 100, mainStockUpdatedAt: "2026-11-29" })) };
const production = (n: number) => Array.from({ length: n }, (_, i) => ({ farmerName: `Farm ${i + 1}`, doc: 1000 + i, survivalRate: 95, averageWeight: 1.9, fcr: 1.5, epi: 350, age: 32 }));
const build = (prodRows: number): Deck => buildDeck({
    month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope",
    targets: { "2026-01": 40000, "2026-02": 40000, "2026-11": 40000 },
    auto: { annual, production: production(prodRows), placements: { farmers: active.items.map((a) => ({ farmerId: a.farmerId, totalDoc: a.doc })) }, active, farmers, policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: "135" }], placedThisMonth: 1200 },
});
const deck = build(20);
const bySource = (d: Deck, src: string) => d.slides.filter((s) => s.source === src);
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart")!;
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const insideSlide = (e: SlideElement) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W && e.y + e.h <= SLIDE_H;
const insightsEls = (s: Slide) => s.elements.filter((e): e is TextElement => e.kind === "text" && e.aiRole === "insights");

// ---- insightSlides
{
    const payload = insightSlides(deck);
    const ids = new Set(payload.map((p) => p.slideId));
    for (const src of ["docByMonth", "targetVsAchievement", "areaVolume", "productionRecord", "annualPerformance", "feedByMonth", "fcrByMonth", "priceSummary"]) {
        assert.ok(ids.has(bySource(deck, src)[0].id), `payload for ${src}`);
    }
    // slides with a chart but no source (manual chart slides) are data slides too
    const farmVisit = deck.slides.find((s) => s.title === "Month Wise Daily Avg. Farm Visit")!;
    assert.ok(ids.has(farmVisit.id), "manual chart slide included");
    // narrative and photo slides are not
    for (const t of [WORK_PLAN_TITLE, "Market Visit", "Problems & Solution"]) assert.ok(!ids.has(deck.slides.find((s) => s.title === t)!.id), `${t} not a data slide`);
    assert.ok(payload.length <= 20, "at most 20 slides");

    const doc = payload.find((p) => p.slideId === bySource(deck, "docByMonth")[0].id)!;
    assert.equal(doc.kind, "chart");
    assert.equal(doc.title, "This Year Month Wise Doc Placement");
    assert.deepEqual(doc.categories?.slice(0, 3), ["Jan", "Feb", "Mar"]);
    assert.deepEqual(doc.series?.map((s) => s.name), ["Actual", "Target"]);
    assert.deepEqual(doc.series?.[0].values.slice(0, 3), [37300, 38000, 41200]);
    assert.equal(doc.rows, undefined, "chart payload has no rows");

    // continuation slides of one source become one payload (rows concatenated, header once)
    const prodSlides = bySource(deck, "productionRecord");
    assert.equal(prodSlides.length, 2, "fixture spills onto a continued slide");
    const prod = payload.filter((p) => prodSlides.some((s) => s.id === p.slideId));
    assert.equal(prod.length, 1, "one payload for the production record");
    assert.equal(prod[0].slideId, prodSlides[0].id);
    assert.equal(prod[0].kind, "table");
    assert.equal(prod[0].title, "This Month Production Record", "no (continued) in the title");
    assert.equal(prod[0].rows!.length, 16, "header + 15 rows (capped)");
    assert.equal(prod[0].rows![0][0], "Farmer");
    assert.equal(prod[0].rows![15][0], "Farm 15");
    assert.equal(prod[0].rows!.filter((r) => r[0] === "Farmer").length, 1, "header once");

    // table-only payloads are capped to 16 rows (header + 15)
    const big = insightSlides(build(45)).find((p) => p.title === "This Month Production Record")!;
    assert.equal(big.rows!.length, 16);

    // the text-only area volume slide is sent as label/value rows
    const area = payload.find((p) => p.slideId === bySource(deck, "areaVolume")[0].id)!;
    assert.equal(area.kind, "table");
    assert.ok(area.rows!.some((r) => r[0] === "Doc Input" && r[1] === "1200 Pcs"), JSON.stringify(area.rows));

    // hidden slides are skipped
    const hidden: Deck = { ...deck, slides: deck.slides.map((s) => (s.source === "fcrByMonth" ? { ...s, hidden: true } : s)) };
    assert.ok(!insightSlides(hidden).some((p) => p.slideId === bySource(deck, "fcrByMonth")[0].id), "hidden slide skipped");

    // caps match the backend: cells <= 120 chars, <= 12 columns, title <= 200
    const wide: Deck = { ...deck, slides: deck.slides.map((s) => s.source !== "annualPerformance" ? s : {
        ...s, title: "T".repeat(300),
        elements: s.elements.map((e) => (e.kind === "table" ? { ...e, rows: [Array.from({ length: 15 }, (_, i) => `H${i}`), Array.from({ length: 15 }, () => "x".repeat(200))] } : e)),
    }) };
    const w = insightSlides(wide).find((p) => p.slideId === bySource(deck, "annualPerformance")[0].id)!;
    assert.equal(w.title.length, 200);
    assert.equal(w.rows![0].length, 12);
    assert.equal(w.rows![1][0].length, 120);
}

// ---- phone columns are removed before sending
{
    assert.deepEqual(stripPhoneColumns([["Name", "Mobile", "Area", "Phone No", "ফোন"], ["A", "01711111111", "X", "01822222222", "0193"]]), [["Name", "Area"], ["A", "X"]]);
    assert.deepEqual(stripPhoneColumns([["Name", "Qty"], ["A", "1"]]), [["Name", "Qty"], ["A", "1"]], "no phone column: unchanged");
    const withPhone: Deck = { ...deck, slides: deck.slides.map((s) => s.source !== "annualPerformance" ? s : {
        ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, rows: e.rows.map((r, i) => [...r.slice(0, 2), i === 0 ? "Mobile" : "01711223344", ...r.slice(2)]) } : e)),
    }) };
    const p = insightSlides(withPhone).find((x) => x.slideId === bySource(deck, "annualPerformance")[0].id)!;
    assert.ok(!p.rows![0].includes("Mobile"), "Mobile column removed");
    assert.ok(!JSON.stringify(p).includes("01711223344"), "no phone number in the payload");
}

// ---- draftPayload
{
    const { facts, slides } = draftPayload(deck);
    const find = (t: (s: Slide) => boolean) => deck.slides.find(t)!.id;
    const kinds = Object.fromEntries(slides.map((s) => [s.kind, s]));
    assert.equal(kinds.targets?.slideId, find((s) => (s.title ?? "").startsWith("Targets")));
    assert.equal(kinds.workPlan?.slideId, find((s) => s.title === WORK_PLAN_TITLE));
    assert.equal(kinds.problemsByMonth?.slideId, find((s) => (s.title ?? "").startsWith("Faced with problems")));
    assert.equal(kinds.problemsSolution?.slideId, find((s) => s.title === "Problems & Solution"));
    assert.ok(kinds.targets.text?.startsWith("1. Keep mortality under 5%"), "targets body text, not the title");
    assert.ok(kinds.problemsByMonth.text?.startsWith("January: "));
    assert.equal(kinds.problemsSolution.text, undefined);
    assert.deepEqual(kinds.problemsSolution.rows?.[0], ["Problems", "Solution"]);
    assert.ok(slides.length <= 6);
    for (const s of slides) if (s.rows) assert.ok(s.rows.length <= 30 && s.rows.every((r) => r.length <= 4));

    assert.deepEqual(facts.month, "2026-11");
    assert.deepEqual(facts.docVsTarget?.Jan, { actual: 37300, target: 40000 });
    assert.deepEqual(facts.docVsTarget?.Mar, { actual: 41200, target: 40000 }, "target carried forward from February");
    assert.deepEqual(facts.docVsTarget?.Apr, { actual: null, target: 40000 }, "no placement yet: the carried target only");
    assert.equal(facts.fcrByMonth?.Feb, 1.66);
    assert.equal(facts.survivalByMonth?.January, "94.10");
    assert.equal(facts.survivalByMonth?.February, "81.60");
    assert.equal(facts.avgPriceByMonth?.Jan, 130.6);
    assert.equal(facts.ourPriceByMonth?.Nov, 135);
    assert.deepEqual(facts.thisMonth, { docTarget: 40000, docIn: 1200 });
    assert.ok(JSON.stringify(facts).length <= 8000, "facts fit the backend cap");
}

// ---- rewriteInput: phone columns kept out, the rest maps back
{
    const t = tableSlides({ title: "Broiler Customer List", rows: [["Farmer Name", "Quantity", "Mobile"], ["rahim", "200", "01711111111"]], headerRow: true }, theme)[0];
    const table = tableOf(t);
    const input = rewriteInput(table);
    assert.ok("rows" in input);
    if ("rows" in input) {
        assert.deepEqual(input.rows, [["Farmer Name", "Quantity"], ["rahim", "200"]]);
        const merged = applyRewriteRows(table, input.cols, [["Farmer Name", "Quantity"], ["Rahim", "200"]]);
        assert.deepEqual(merged, [["Farmer Name", "Quantity", "Mobile"], ["Rahim", "200", "01711111111"]], "phone column comes back untouched");
    }
    const txt = deck.slides.find((s) => s.title === WORK_PLAN_TITLE)!.elements.find((e): e is TextElement => e.kind === "text" && e.text.startsWith("1."))!;
    assert.deepEqual(rewriteInput(txt), { text: txt.text });
}

// ---- applyInsights: chart + table slide
{
    const s = bySource(deck, "docByMonth")[0];
    const chart = chartOf(s), table = tableOf(s);
    const out = applyInsights(s, [{ text: "DOC rose from 37300 in Jan to 41200 in Mar" }, "Feb survival dropped to 81.6%"], theme);
    const c2 = chartOf(out), t2 = tableOf(out);
    assert.ok(Math.abs(c2.w - 760) <= 10, `chart narrowed to about 760 (got ${c2.w})`);
    assert.equal(c2.x, chart.x);
    assert.deepEqual({ ...t2 }, { ...table }, "linked table unchanged");
    const panel = insightsEls(out);
    assert.equal(panel.length, 1);
    const p = panel[0];
    assert.ok(p.x >= 840, `panel at the right (x=${p.x})`);
    assert.ok(p.x >= c2.x + c2.w, "panel does not overlap the chart");
    assert.ok(insideSlide(p), "panel inside 1280x720");
    assert.ok(p.y >= chart.y && p.y + p.h <= table.y, "panel beside the chart, above the table");
    assert.equal(p.text, `${INSIGHTS_HEADING}\n• DOC rose from 37300 in Jan to 41200 in Mar\n• Feb survival dropped to 81.6%`);
    assert.equal(INSIGHTS_HEADING, "Key insights");
    assert.equal(p.runs?.[0].t, "Key insights");
    assert.equal(p.runs?.[0].b, true, "heading is a bold run");
    assert.equal(p.runs!.map((r) => r.t).join(""), p.text, "runs match the text");
    assert.ok(p.style.fill, "light fill");

    // running again replaces the same element; other text untouched
    const again = applyInsights(out, ["Only one bullet now"], theme);
    const panel2 = insightsEls(again);
    assert.equal(panel2.length, 1, "still one insights element");
    assert.equal(panel2[0].id, p.id, "same element replaced");
    assert.equal(panel2[0].text, "Key insights\n• Only one bullet now");
    assert.equal(again.elements.length, out.elements.length);
    const others = (x: Slide) => x.elements.filter((e) => e.kind === "text" && e.aiRole !== "insights");
    assert.deepEqual(others(again), others(s), "officer's text untouched");
    assert.ok(Math.abs(chartOf(again).w - 760) <= 10, "chart not narrowed twice");
    assert.ok(applyInsights(s, ["a", "b", "c", "d", "e"], theme).elements.some((e) => e.kind === "text" && e.aiRole === "insights" && e.text.split("\n").length === 4), "at most 3 bullets");

    // the target slide's own "Target Achieved" text stays visible: the panel goes under it
    const tva = bySource(deck, "targetVsAchievement")[0];
    const own = tva.elements.find((e): e is TextElement => e.kind === "text" && e.text.startsWith("Target Achieved"))!;
    const tp = insightsEls(applyInsights(tva, ["DOC in 1200 against 40000 target"], theme))[0];
    assert.ok(tp.y >= own.y + own.h || tp.x >= own.x + own.w || tp.x + tp.w <= own.x, "panel does not cover the officer's text");
    assert.ok(insideSlide(tp));
}

// ---- applyInsights: table-only slide gets a strip under the table
{
    const s = bySource(deck, "annualPerformance")[0];
    const table = tableOf(s);
    const out = applyInsights(s, ["Survival was best in Jan at 94.10", "FCR was lowest in Nov at 1.50"], theme);
    const p = insightsEls(out)[0];
    assert.ok(p, "strip added");
    assert.ok(p.y >= table.y + table.h, "strip under the table");
    assert.ok(insideSlide(p), "strip inside the slide");
    assert.ok(p.w >= 900, "strip spans the table width");
    assert.deepEqual(tableOf(out), table, "short table unchanged");

    // a full table is shortened so the strip still fits
    const full = tableSlides({ title: "Long", rows: Array.from({ length: 15 }, (_, i) => [`r${i}`, "1"]), headerRow: true }, theme)[0];
    const ft = tableOf(full);
    assert.ok(ft.y + ft.h > SLIDE_H - 100, "fixture table fills the slide");
    const fo = applyInsights(full, ["One", "Two"], theme);
    const fp = insightsEls(fo)[0], ft2 = tableOf(fo);
    assert.ok(ft2.h < ft.h, "table shortened");
    assert.ok(fp.y >= ft2.y + ft2.h && insideSlide(fp), "strip under the shortened table, inside the slide");
    // re-run on the strip keeps one element and does not shrink the table again
    const fo2 = applyInsights(fo, ["Three"], theme);
    assert.equal(insightsEls(fo2).length, 1);
    assert.equal(tableOf(fo2).h, ft2.h);
}

// ---- applyDraft
{
    // the standard Targets slide is a card list: one card per line
    const cards = deck.slides.find((s) => (s.title ?? "").startsWith("Targets"))!;
    const co = applyDraft(cards, { text: "1. Achieve FCR under 1.55\n2. Keep mortality under 4%" });
    assert.deepEqual(listItems(co).map((e) => e.text), ["1. Achieve FCR under 1.55", "2. Keep mortality under 4%"]);
    assert.equal(co.elements.filter((e) => e.slot === "item:card").length, 2);
    assert.ok(co.elements.some((e) => e.kind === "text" && e.text === cards.title), "card list title kept");
    // a plain text slide: one body text
    const targets = textSlide({ title: "Targets", body: "1. Keep mortality under 5%" }, theme);
    const title = targets.elements.find((e): e is TextElement => e.kind === "text" && e.text === targets.title)!;
    const out = applyDraft(targets, { text: "1. Achieve FCR under 1.55\n2. Keep mortality under 4%" });
    assert.ok(out.elements.some((e) => e.id === title.id && e.kind === "text" && e.text === targets.title), "title kept");
    const body = out.elements.filter((e): e is TextElement => e.kind === "text" && e.id !== title.id);
    assert.equal(body.length, 1);
    assert.equal(body[0].text, "1. Achieve FCR under 1.55\n2. Keep mortality under 4%");

    // formatting kept where the words survive
    const fmt: Slide = { ...targets, elements: targets.elements.map((e) => (e.kind === "text" && e.id !== title.id ? { ...e, runs: [{ t: "1.", b: true }, { t: e.text.slice(2) }] } : e)) };
    const fo = applyDraft(fmt, { text: "1. New line" });
    const fb = fo.elements.find((e): e is TextElement => e.kind === "text" && e.id !== title.id)!;
    assert.equal(fb.text, "1. New line");
    assert.equal(fb.runs?.[0].b, true, "bold number kept");
    assert.equal(fb.runs!.map((r) => r.t).join(""), fb.text);

    // table slide: rows below the header replaced, header kept
    const ps = deck.slides.find((s) => s.title === "Problems & Solution")!;
    const t = tableOf(ps);
    const to = applyDraft(ps, { rows: [["Bill is late", "Pay within 3 days"], ["Feed delay", "Plan depot transfer early", "extra"]] });
    const t2 = tableOf(to);
    assert.deepEqual(t2.rows, [["Problems", "Solution"], ["Bill is late", "Pay within 3 days"], ["Feed delay", "Plan depot transfer early"]]);
    assert.equal(t2.id, t.id);
    assert.ok(insideSlide(t2));
    // a result that repeats the header does not duplicate it
    assert.deepEqual(tableOf(applyDraft(ps, { rows: [["Problems", "Solution"], ["A", "B"]] })).rows, [["Problems", "Solution"], ["A", "B"]]);
    // nothing to apply: unchanged
    assert.equal(applyDraft(ps, {}), ps);
}

// ---- applyImageToCard
{
    const mv = deck.slides.find((s) => s.title === "Market Visit")!;
    const card = mv.elements.find((e) => e.kind === "shape" && e.shape === "roundRect")!;
    const photo = { uri: "file:///photos/abc.jpg", naturalW: 1024, naturalH: 1024 };
    const out = applyImageToCard(deck, mv.id, card.id, photo);
    const s2 = out.slides.find((s) => s.id === mv.id)!;
    assert.ok(!s2.elements.some((e) => e.id === card.id), "card replaced");
    assert.equal(s2.elements.length, mv.elements.length);
    const img = s2.elements.find((e): e is ImageElement => e.kind === "image" && e.uri === photo.uri)!;
    assert.deepEqual({ x: img.x, y: img.y, w: img.w, h: img.h, z: img.z }, { x: card.x, y: card.y, w: card.w, h: card.h, z: card.z });
    assert.deepEqual(img.crop, coverCrop(1024, 1024, card), "cover crop");
    assert.ok(img.crop.t > 0 && img.crop.l === 0, "square photo in a wide card is cut top and bottom");
    // unknown card: deck unchanged
    assert.equal(applyImageToCard(deck, mv.id, "nope", photo), deck);
}

// ---- review fixes
{
    // area volume (standard cards): the insights strip goes under the cards, inside the slide, over no card
    const av = bySource(deck, "areaVolume")[0];
    const ao = applyInsights(av, ["Bhaluka leads with the most DOC", "Other areas are small"], theme);
    const ap = insightsEls(ao)[0];
    assert.ok(ap && insideSlide(ap), "strip inside the slide");
    const overlaps = (a: SlideElement, b: SlideElement) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const c of ao.elements.filter((e) => e.slot?.endsWith(":card"))) assert.ok(!overlaps(ap, c), `strip over no card (${c.slot})`);
    assert.ok(textHeight(ap.text.split("\n"), ap.w, ap.style.fontSize ?? 12) <= ap.h, "strip text fits");

    // long bullets: cut at 160, box inside the slide and tall enough for the text (panel and strip)
    const long = ["a".repeat(300), "b".repeat(300), "c".repeat(300)];
    for (const slide of [bySource(deck, "docByMonth")[0], bySource(deck, "annualPerformance")[0]]) {
        const lp = insightsEls(applyInsights(slide, long, theme))[0];
        assert.ok(lp.text.split("\n").slice(1).every((l) => l.length <= 2 + 160), "bullets cut to 160");
        assert.ok(lp.text.includes("…"));
        assert.ok(insideSlide(lp), "long panel inside the slide");
        assert.ok(textHeight(lp.text.split("\n"), lp.w, lp.style.fontSize ?? 12) <= lp.h, "estimated text fits the box");
        assert.ok((lp.style.fontSize ?? 12) >= 10);
    }

    // draft rows on a wide table with a Mobile column in the middle
    const wideRows = [["Name", "Mobile", "Area", "Qty", "Price", "Note"], ["A", "01711", "X", "1", "10", "n1"], ["B", "01822", "Y", "2", "20", "n2"]];
    const wideSlide: Slide = { ...deck.slides.find((s) => s.title === "Problems & Solution")!, elements: [{ ...tableOf(deck.slides.find((s) => s.title === "Problems & Solution")!), rows: wideRows }] };
    const sent = draftPayload({ ...deck, slides: [{ ...wideSlide, title: "Problems & Solution" }] }).slides[0].rows!;
    assert.deepEqual(sent[0], ["Name", "Area", "Qty", "Price"], "draft sends 4 columns, no phone");
    const wo = tableOf(applyDraft(wideSlide, { rows: [["A2", "X2", "5", "50"], ["B2", "Y2", "6", "60"], ["C2", "Z2", "7", "70"]] })).rows;
    assert.deepEqual(wo, [wideRows[0], ["A2", "01711", "X2", "5", "50", "n1"], ["B2", "01822", "Y2", "6", "60", "n2"], ["C2", "", "Z2", "7", "70", ""]]);
    assert.deepEqual(tableOf(applyDraft(wideSlide, { rows: [sent[0], ["A3", "X3", "1", "1"]] })).rows[1], ["A3", "01711", "X3", "1", "1", "n1"], "repeated header not duplicated");

    // duplicated insights panels collapse into one
    const withPanel = applyInsights(bySource(deck, "docByMonth")[0], ["One"], theme);
    const dup: Slide = { ...withPanel, elements: [...withPanel.elements, { ...insightsEls(withPanel)[0], id: "dup-panel", y: 10 }] };
    assert.equal(insightsEls(dup).length, 2);
    const fixed = applyInsights(dup, ["Two"], theme);
    assert.equal(insightsEls(fixed).length, 1, "one insights panel left");
    assert.equal(insightsEls(fixed)[0].text, "Key insights\n• Two");
    assert.equal(insightsEls(applyInsights(dup, [], theme)).length, 0, "no bullets removes all panels");
}

// ---- table from a photo
{
    // normalisation: trimmed single-line cells, empty rows dropped, one column count (widest row, at most 12)
    assert.deepEqual(normalizePhotoRows([[" Name ", "Mobile"], ["A\n B", "017", "extra"], ["", " "], [null as unknown as string]]),
        [["Name", "Mobile", ""], ["A B", "017", "extra"]]);
    assert.equal(normalizePhotoRows([Array.from({ length: 20 }, (_, k) => `c${k}`)])[0].length, 12, "at most 12 columns");
    assert.deepEqual(normalizePhotoRows([["a", "b", "c"]], 2), [["a", "b"]], "cut to the given width");
    assert.deepEqual(normalizePhotoRows([]), []);

    const base = tableSlides({ title: "Farmers", rows: [["Name", "Mobile", "Area"], ["old", "", ""]], headerRow: true }, theme)[0];
    const t0 = tableOf(base);

    // hinted: the answer's first row is the header and is dropped; the table's own header is kept; columns padded / cut
    const read = [["Name", "Mobile", "Area"], ["Rahim", "01711", "Trishal", "x"], ["Karim", "01822"]];
    const full = photoRowsForTable(t0, read, true);
    assert.deepEqual(full, [["Name", "Mobile", "Area"], ["Rahim", "01711", "Trishal"], ["Karim", "01822", ""]], "header kept, column count normalised");
    // not hinted: a repeated header is dropped, otherwise every row is body
    assert.equal(photoRowsForTable(t0, [["name", "MOBILE", "area"], ["A", "1", "x"]], false).length, 2);
    assert.equal(photoRowsForTable(t0, [["A", "1", "x"], ["B", "2", "y"]], false).length, 3);
    // a table without a header row takes every row read
    assert.deepEqual(photoRowsForTable({ rows: [["a", "b"]], headerRow: false }, [["H1", "H2"], ["1", "2"]], false), [["H1", "H2"], ["1", "2"]]);

    // few rows: all on this slide, nothing continued, table height follows the rows and stays on the slide
    const few = applyPhotoRows(base, t0.id, full, theme);
    assert.equal(few.extra.length, 0);
    const tf = tableOf(few.slide);
    assert.deepEqual(tf.rows, full);
    assert.ok(tf.h >= 26 * 3 && insideSlide(tf), "height fits the rows");
    assert.equal(few.slide.elements.length, base.elements.length, "other elements untouched");

    // many rows: header on every page, the rest spills onto "(continued)" slides of at most 14 body rows
    const many = [["Name", "Mobile", "Area"], ...Array.from({ length: 40 }, (_, k) => [`F${k + 1}`, `01${k}`, "X"])];
    const big = applyPhotoRows(base, t0.id, many, theme);
    const first = tableOf(big.slide);
    assert.deepEqual(first.rows[0], many[0], "header kept on this slide");
    assert.ok(first.rows.length - 1 <= 14 && insideSlide(first), "this slide holds what fits");
    assert.ok(big.extra.length >= 2);
    for (const s of big.extra) {
        assert.equal(s.title, "Farmers (continued)");
        const t = tableOf(s);
        assert.deepEqual(t.rows[0], many[0], "continued slides repeat the header");
        assert.ok(t.rows.length - 1 <= 14 && t.headerRow && insideSlide(t));
    }
    const bodies = [first, ...big.extra.map(tableOf)].flatMap((t) => t.rows.slice(1));
    assert.deepEqual(bodies, many.slice(1), "every row placed once, in order");

    // continued slides go right after the slide (one deck change)
    const d0 = build(3);
    const at = 2;
    const d1 = insertSlidesAfter(d0, d0.slides[at].id, big.extra);
    assert.equal(d1.slides.length, d0.slides.length + big.extra.length);
    assert.equal(d1.slides[at + 1].id, big.extra[0].id);
    assert.equal(d1.slides[at + 1 + big.extra.length].id, d0.slides[at + 1].id);

    // new slides from a photo: title "Table", first row as header, 14 body rows per slide
    const ns = photoTableSlides(many, theme);
    assert.equal(ns.length, 3);
    assert.equal(ns[0].title, "Table");
    assert.equal(ns[1].title, "Table (continued)");
    assert.ok(ns.every((s) => tableOf(s).headerRow && tableOf(s).rows[0][0] === "Name" && tableOf(s).rows.length <= 15));
    assert.deepEqual(photoTableSlides([["", ""]], theme), [], "no table read: no slides");
}

console.log("presentation AI checks passed");
