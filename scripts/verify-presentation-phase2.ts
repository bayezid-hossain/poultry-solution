// Phase 2: themes + restyle, layout variants, animations and presenter steps, transition/animation export.
// Run: npx tsx scripts/verify-presentation-phase2.ts   (writes tmp/phase2-anim.pptx, tmp/theme-*.pptx, tmp/layouts.pptx)
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import JSZip from "jszip";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { FLY_SUBTYPE, injectAnimations, injectSlide, shapeName } from "../lib/presentation/pptx-anim";
import { buildDeck } from "../lib/presentation/templates";
import { contrastRatio, getTheme, listThemes, restyleDeck, roleColor } from "../lib/presentation/themes";
import { applyInsights } from "../lib/presentation/ai-apply";
import { animationSteps, applyTransitionToAll, EFFECT_NAMES, EFFECTS, goToSlide, moveAnimation, setAnimation, setTransition, stepBack, stepForward, stepOf, type Position } from "../lib/presentation/animation";
import { applyLayout, currentLayout, estimateTextHeight, fitFontSize, layoutVariants, nextLayout, slotMap } from "../lib/presentation/layout-variants";
import { captionedPhotosSlide, chartTableSlide, photosSlide, sectionSlide, textSlide } from "../lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type Deck, type Rect, type Slide, type SlideElement, type TextElement } from "../lib/presentation/model";
import { STD_ASSETS } from "../lib/presentation/std-assets";

const row = (monthNumber: number, chicksIn: number) =>
    ({ month: "", monthNumber, chicksIn, chicksSold: chicksIn - 500, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption: 1800, survivalRate: 93.5, epi: 333, fcr: 1.56, averagePrice: 130.6, totalRevenue: 0 });
const names = Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, name: `FARMER ${i + 1}`, location: i % 2 ? "Bhaluka" : "Trishal" }));
const farmers = { items: names.map((n, i) => ({ ...n, activeCyclesCount: i < 4 ? 1 : 0, mainStock: 100 + i * 7 })) };
const active = { items: names.slice(0, 4).map((n, i) => ({ farmerId: n.id, farmerName: n.name, farmerLocation: n.location, doc: 1000 + i * 50, age: 5 + i, farmerMainStock: 100, mainStockUpdatedAt: "2026-11-29" })) };
export const sampleDeck = (themeId = "newhope"): Deck => buildDeck({
    month: "2026-11", officerName: "Test Officer", department: "CBF Department, New Hope, Bhaluka Branch", themeId,
    targets: { "2026-01": 40000, "2026-11": 40000 },
    auto: { annual: { monthlyData: [row(0, 37300), row(1, 38000), row(10, 1200)] }, production: [], placements: { farmers: active.items.map((a) => ({ farmerId: a.farmerId, totalDoc: a.doc })) }, active, farmers, policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: "135" }], placedThisMonth: 1200 },
});

const up = (c?: string) => c?.toUpperCase();
// index of the first content slide (header title + logo), e.g. "Contents"
const ci = (d: Deck) => d.slides.findIndex((s) => s.type !== "title" && s.type !== "section" && s.elements.some((e) => e.slot === "title"));
const texts = (d: Deck) => d.slides.flatMap((s) => s.elements.filter((e): e is TextElement => e.kind === "text"));

// ---------------------------------------------------------------- themes
{
    const themes = listThemes();
    assert.equal(themes.length, 4);
    assert.deepEqual(themes.map((t) => t.name), ["New Hope Green", "Dark", "Light Minimal", "Corporate Blue"]);
    assert.equal(new Set(themes.map((t) => t.id)).size, 4);
    for (const t of themes) {
        const need = (a: string, b: string, min: number, what: string) =>
            assert.ok(contrastRatio(a, b) >= min, `${t.name}: ${what} contrast ${contrastRatio(a, b).toFixed(2)} < ${min}`);
        need(t.bodyColor, t.background, 4.5, "body text");
        need(t.titleColor, t.background, 3, "slide title");
        need(t.onTitle, t.titleBackground, 4.5, "title-slide text");
        need(t.onTitleMuted, t.titleBackground, 3, "title-slide muted text");
        need(t.accent, t.titleBackground, 3, "title-slide subtitle");
        need(t.tableHeaderColor, t.tableHeaderFill, 4.5, "table header");
        need(t.bodyColor, t.tableStripe, 4.5, "table stripe");
        need(t.bodyColor, t.tableRow, 4.5, "table row");
        need(t.bodyColor, t.cardFill, 4.5, "card text");
        need(t.onAccent, t.accent2, 4.5, "text on accent2");
        need(t.accent2, t.tableStripe, 3, "card heading");
        need(t.mutedColor, t.background, 3, "muted text");
    }
    assert.equal(getTheme("nope").id, "newhope");
    assert.equal(roleColor(getTheme("newhope"), "accent@40"), "#7DC14240");
    assert.equal(roleColor(getTheme("newhope"), "bogus"), undefined);
}

// ---------------------------------------------------------------- building a deck in a theme
{
    const dark = getTheme("dark");
    const d = sampleDeck("dark");
    const title = d.slides[0].elements.find((e) => e.slot === "title") as TextElement;
    assert.equal(title.style.color, dark.onTitle);
    assert.equal(title.style.roles?.color, "onTitle");
    const header = d.slides[ci(d)].elements.find((e) => e.slot === "title") as TextElement;
    assert.equal(header.style.color, dark.titleColor);
}

// ---------------------------------------------------------------- restyle
{
    const g = getTheme("newhope"), c = getTheme("corporate");
    const d = sampleDeck("newhope");
    // the officer's own colour on a header title (role dropped by the toolbar)
    const s2 = d.slides[ci(d)];
    const own = s2.elements.find((e) => e.slot === "title") as TextElement;
    own.style = { ...own.style, color: "#AA0000", roles: { ...own.style.roles, color: undefined } };
    // a card heading run with a role and a run the officer coloured
    const kp = d.slides.find((s) => s.layoutId === "keyPoints")!;
    const card = kp.elements.find((e): e is TextElement => e.kind === "text" && !!e.runs?.some((r) => r.cr))!;
    assert.equal(card.runs![0].cr, "accent2");
    card.runs = [...card.runs!, { t: "", c: "#123456" }];
    // a legacy element (no roles): its colour matches New Hope's accent
    const legacy: SlideElement = { id: "legacy", kind: "text", text: "Legacy", x: 10, y: 600, w: 200, h: 40, rotation: 0, z: 9, style: { color: g.accent } };
    const legacyOther: SlideElement = { id: "legacy2", kind: "text", text: "Other", x: 10, y: 650, w: 200, h: 40, rotation: 0, z: 9, style: { color: "#ABCDEF" } };
    s2.elements.push(legacy, legacyOther);
    // a chart series colour the officer chose
    const chartSlide = d.slides.find((s) => s.elements.some((e) => e.kind === "chart"))!;
    const chart = chartSlide.elements.find((e) => e.kind === "chart")!;
    if (chart.kind === "chart") chart.seriesColors = ["#FF00FF"];

    const r = restyleDeck(d, "corporate");
    assert.equal(r.themeId, "corporate");
    assert.notEqual(r, d);
    const r2 = r.slides[ci(d)];
    assert.equal((r2.elements.find((e) => e.id === own.id) as TextElement).style.color, "#AA0000");
    assert.equal(up((r2.elements.find((e) => e.id === "legacy") as TextElement).style.color), up(c.accent));
    assert.equal((r2.elements.find((e) => e.id === "legacy") as TextElement).style.roles?.color, "accent");
    assert.equal((r2.elements.find((e) => e.id === "legacy2") as TextElement).style.color, "#ABCDEF");
    const rCard = r.slides.find((s) => s.layoutId === "keyPoints")!.elements.find((e) => e.id === card.id) as TextElement;
    assert.equal(rCard.runs![0].c, c.accent2);
    assert.equal(rCard.runs!.at(-1)!.c, "#123456");
    assert.equal(rCard.style.fill, c.tableStripe);
    assert.equal(rCard.style.borderColor, c.cardBorder);
    const rChart = r.slides.find((s) => s.id === chartSlide.id)!.elements.find((e) => e.kind === "chart");
    assert.deepEqual(rChart && rChart.kind === "chart" ? rChart.seriesColors : null, ["#FF00FF"]);
    // alpha kept: the ring behind the key-points circle
    const ring = r.slides.find((s) => s.layoutId === "keyPoints")!.elements.find((e) => e.kind === "shape" && e.style.roles?.fill === "accent@40");
    assert.equal(ring?.style.fill, `${c.accent}40`);
    // title slide: every text follows the theme
    for (const e of r.slides[0].elements) if (e.kind === "text") assert.ok([c.onTitle, c.onTitleMuted, c.accent].includes(e.style.color!), `title slide colour ${e.style.color}`);
    // and back: role colours return to New Hope's exactly
    const back = restyleDeck(r, "newhope");
    const before = texts(d).filter((e) => e.id !== "legacy");
    const after = new Map(texts(back).map((e) => [e.id, e]));
    for (const e of before) assert.equal(after.get(e.id)!.style.color, e.style.color, `colour of ${e.text.slice(0, 20)}`);
    // same theme: nothing changes
    assert.equal(restyleDeck(d, "newhope"), d);
    // a phase-1 deck (no roles anywhere, hard-coded title-slide colours) restyles by colour matching
    const old = sampleDeck("newhope");
    for (const s of old.slides) for (const e of s.elements) { delete e.style.roles; if (e.kind === "text") e.runs = e.runs?.map(({ cr: _cr, ...rest }) => rest); }
    const oldTitle = old.slides[0].elements.filter((e): e is TextElement => e.kind === "text");
    oldTitle.find((e) => e.slot === "department")!.style.color = "#DDEBD8";   // phase-1 value
    const m = restyleDeck(old, "minimal"), mt = getTheme("minimal");
    for (const e of m.slides[0].elements) if (e.kind === "text") assert.ok([mt.onTitle, mt.onTitleMuted, mt.accent].includes(e.style.color!), `legacy title colour ${e.style.color}`);
    const mHeader = m.slides[ci(m)].elements.find((e) => e.slot === "title") as TextElement;
    assert.equal(mHeader.style.color, mt.titleColor);
}

console.log("themes: ok");

// ---------------------------------------------------------------- layout variants
{
    const theme = getTheme("newhope");
    const deck = sampleDeck("newhope");
    const bySource = (src: string) => JSON.parse(JSON.stringify(deck.slides.find((s) => s.source === src)!)) as Slide;
    const withInsights = applyInsights(bySource("docByMonth"), ["DOC placement peaked in Feb at 38000 Pcs", "Nov placed only 1200 Pcs against a 40000 target"], theme);
    const longBody = Array.from({ length: 16 }, (_, k) => `${k + 1}. A fairly long line of work plan text that keeps going for a while to wrap`).join("\n");
    const cases: [string, Slide][] = [
        ["title", deck.slides[0]],
        ["section", sectionSlide({ title: "DOC Placements & Overview" }, theme)],
        ["section picture", sectionSlide({ title: "Doc Placement November", picture: STD_ASSETS.sectionDoc }, theme)],
        ["text", textSlide({ title: "Work Plan", body: longBody }, theme)],
        ["chart wide", bySource("docByMonth")],
        ["chart narrow", chartTableSlide({ title: "Chart", chartType: "bar", categories: ["A", "B", "C"], series: [{ name: "S", values: [1, 2, 3] }] }, theme)],
        ["kpi", bySource("targetVsAchievement")],
        ["insights", withInsights],
        ["photos1", photosSlide({ title: "Photos", count: 1 }, theme)],
        ["photos2", photosSlide({ title: "Photos", count: 2 }, theme)],
        ["photos3", photosSlide({ title: "Photos", count: 3 }, theme)],
        ["photos4", photosSlide({ title: "Photos", count: 4 }, theme)],
        ["captioned", captionedPhotosSlide({ title: "Market Visit", subtitle: "Farm visits", caption: "Name:\nCapacity:  Pcs\nLocation:" }, theme)],
    ];
    const content = (e: SlideElement) => JSON.stringify(e.kind === "text" ? e.text : e.kind === "table" ? e.rows : e.kind === "chart" ? e.series : e.kind === "image" ? e.uri : e.kind);
    const inside = (e: Rect) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W + 0.5 && e.y + e.h <= SLIDE_H + 0.5;
    const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    const SEPARATE = ["photo", "caption", "chart", "table", "body", "insights", "subtitle"];
    for (const [name, original] of cases) {
        const own: SlideElement = { id: "own", kind: "text", text: "Officer note", x: 500, y: 650, w: 200, h: 40, rotation: 0, z: 9, style: {} };
        const s0: Slide = { ...original, elements: [...original.elements, own] };
        const list = layoutVariants(s0);
        const count = list.length;
        assert.equal(count, name === "section picture" ? 2 : 3, `${name}: variants`);
        assert.equal(currentLayout(s0)!.id, list[0].id, `${name}: starts on the default`);
        assert.equal(new Set(list.map((l) => l.name)).size, count, `${name}: distinct names`);
        const decos0 = s0.elements.filter((e) => e.slot?.startsWith("deco:")).length;
        let cur = s0;
        for (let k = 1; k <= count; k++) {
            cur = nextLayout(cur, theme);
            const want: (typeof list)[number] = list[k % count];
            assert.equal(cur.layoutId, want.id, `${name}: step ${k}`);
            const ctx = `${name} / ${want.name}`;
            for (const e of s0.elements) {
                if (e.slot?.startsWith("deco:")) continue;
                const n = cur.elements.find((x) => x.id === e.id);
                assert.ok(n, `${ctx}: ${e.kind} ${e.id} kept`);
                assert.equal(content(n!), content(e), `${ctx}: content kept`);
            }
            const ownNow = cur.elements.find((e) => e.id === "own")!;
            assert.deepEqual([ownNow.x, ownNow.y, ownNow.w, ownNow.h], [500, 650, 200, 40], `${ctx}: the officer's element stays`);
            for (const e of cur.elements) if (e.slot !== "ring") assert.ok(inside(e), `${ctx}: ${e.slot ?? e.kind} inside the slide ${JSON.stringify([e.x, e.y, e.w, e.h])}`);
            const slotted = cur.elements.filter((e) => e.slot && SEPARATE.includes(e.slot));
            for (let a = 0; a < slotted.length; a++) for (let b = a + 1; b < slotted.length; b++)
                assert.ok(!overlap(slotted[a], slotted[b]), `${ctx}: ${slotted[a].slot} overlaps ${slotted[b].slot}`);
            for (const e of cur.elements) {
                if (e.kind !== "text" || !e.slot || e.slot === "insights") continue;
                const size = e.style.fontSize ?? 18;
                assert.ok(estimateTextHeight(e.text, e.w, size) <= e.h + 1 || size <= 12, `${ctx}: ${e.slot} text fits (${size}pt)`);
            }
            if (k < count) assert.ok(cur.elements.some((e, idx) => { const o = s0.elements.find((x) => x.id === e.id); return !o || o.x !== e.x || o.y !== e.y || o.w !== e.w || idx < 0; }), `${ctx}: something moved`);
        }
        // back on the default: only the default's own decorations (the target slide's ring), template positions restored
        assert.equal(cur.elements.filter((e) => e.slot?.startsWith("deco:")).length, decos0, `${name}: other variants' decorations removed`);
        if (name !== "insights" && name !== "text") {
            for (const e of s0.elements.filter((x) => !x.slot?.startsWith("deco:"))) {
                const m = cur.elements.find((x) => x.id === e.id)!;
                assert.deepEqual([m.x, m.y, m.w, m.h], [e.x, e.y, e.w, e.h], `${name}: ${e.slot ?? e.kind} back in place`);
            }
        }
    }
    // the long body shrinks in the narrower "Title left" box
    const text = cases.find(([n]) => n === "text")![1];
    const tl = applyLayout(text, "textTitleLeft", theme);
    const body = tl.elements.find((e) => e.slot === "body") as TextElement;
    assert.ok(body.style.fontSize! < 18, `long body shrinks (${body.style.fontSize})`);
    // big number card: filled with the theme; Classic gives back the standard deck's circle
    const kpi = cases.find(([n]) => n === "kpi")![1];
    assert.deepEqual(layoutVariants(kpi).map((l) => l.id), ["targetAchievement", "targetWide", "targetCards"]);
    const big = applyLayout(kpi, "targetCards", theme);
    const card = big.elements.find((e) => e.slot === "kpi")!;
    assert.equal(card.style.fill, theme.accent2);
    assert.equal(card.style.roles?.fill, "accent2");
    const circle = applyLayout(big, "targetAchievement", theme).elements.find((e) => e.slot === "kpi")!;
    assert.deepEqual(circle.style, kpi.elements.find((e) => e.slot === "kpi")!.style, "circle style back");
    assert.equal(circle.style.roles?.fill, "chart3");
    // a plain chart + table slide with a "Target Achieved" text (older decks): the plain kpi variants
    const oldKpi = chartTableSlide({ title: "Monthly Target and Achievement", chartType: "barTarget", categories: ["Target", "Actual"], series: [{ name: "Pcs", values: [40000, 49540] }] }, theme);
    const withText: Slide = { ...oldKpi, elements: [...oldKpi.elements, { id: "k", kind: "text", text: "Target Achieved: 124%", x: 880, y: 140, w: 336, h: 60, rotation: 0, z: 3, style: { fontSize: 24 } }] };
    const oldList = layoutVariants(withText).map((l) => l.id);
    assert.ok(oldList.includes("kpiCards"), `older target slide: ${oldList}`);
    const plain = applyLayout(applyLayout(withText, "kpiCards", theme), "chartTable", theme).elements.find((e) => e.id === "k")!;
    assert.equal(plain.style.fill, undefined);
    assert.equal(plain.style.roles?.fill, undefined);
    assert.equal(plain.style.color, theme.titleColor);
    // a big number card survives a theme switch with the new theme's colours
    const corp = getTheme("corporate");
    const restyled = restyleDeck({ ...deck, slides: [big] }, "corporate").slides[0].elements.find((e) => e.slot === "kpi")!;
    assert.equal(restyled.style.fill, corp.accent2);
    // captions stay under their photo
    const cap = applyLayout(cases.find(([n]) => n === "captioned")![1], "photosRow", theme);
    for (const c of cap.elements.filter((e) => e.slot === "caption")) {
        const above = cap.elements.find((p) => p.slot === "photo" && Math.abs(p.x - c.x) < 1 && c.y >= p.y + p.h && c.y - (p.y + p.h) < 10);
        assert.ok(above, "caption under a photo");
    }
    // slides made before slots were recorded: slots are guessed (the standard deck's new pieces - rings, glow, the target
    // picture - only exist on slides made with slots)
    for (const [name, s] of cases) {
        if (name === "insights" || name === "kpi" || name === "section picture") continue;
        const legacy: Slide = JSON.parse(JSON.stringify(s));
        for (const e of legacy.elements) delete e.slot;
        const m = slotMap(legacy);
        for (const e of s.elements) if (e.slot && !e.slot.startsWith("deco:") && e.slot !== "ring") assert.equal(m.get(e.id), e.slot, `${name}: guessed slot of ${e.slot}`);
        assert.equal(layoutVariants(legacy).length, layoutVariants(s).length, `${name}: same variants without slots`);
    }
    // slides without variants
    assert.deepEqual(layoutVariants(deck.slides.find((s) => s.type === "contents")!), []);
    assert.equal(nextLayout(deck.slides.find((s) => s.type === "contents")!, theme).layoutId, "contents");
    assert.equal(applyLayout(cases[0][1], "nope", theme), cases[0][1]);
    assert.equal(fitFontSize("short", 400, 80, 44), 44);
    assert.ok(fitFontSize("a very long title that cannot fit on one line at this size at all", 400, 80, 44) < 44);
}
console.log("layout variants: ok");

// ---------------------------------------------------------------- animations and click steps
{
    const el = (id: string): SlideElement => ({ id, kind: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10, rotation: 0, z: 1, style: {} });
    let s: Slide = { id: "s", type: "custom", layoutId: "blank", transition: "fade", elements: ["a", "b", "c", "d"].map(el) };
    const orderOf = (id: string) => s.elements.find((e) => e.id === id)!.animation?.order;
    s = setAnimation(s, "a", "fade");
    s = setAnimation(s, "b", "flyIn");
    s = setAnimation(s, "c", "zoom");
    assert.deepEqual(["a", "b", "c", "d"].map(orderOf), [1, 2, 3, undefined]);
    assert.equal(s.elements.find((e) => e.id === "b")!.animation!.direction, "down");
    s = setAnimation(s, "b", "flyIn", "left");
    assert.deepEqual(s.elements.find((e) => e.id === "b")!.animation, { effect: "flyIn", order: 2, direction: "left" });
    s = setAnimation(s, "b", "appear");
    assert.deepEqual(s.elements.find((e) => e.id === "b")!.animation, { effect: "appear", order: 2 });
    s = setAnimation(s, "a", null);
    assert.deepEqual(["a", "b", "c"].map(orderOf), [undefined, 1, 2]);
    assert.equal(setAnimation(s, "a", null), s);
    assert.equal(setAnimation(s, "zz", "fade"), s);
    // same order = one click
    s = { ...s, elements: s.elements.map((e) => (e.id === "d" ? { ...e, animation: { effect: "fade", order: 2 } } : e)) };
    assert.deepEqual(animationSteps(s), [["b"], ["c", "d"]]);
    assert.deepEqual([...stepOf(s)], [["b", 0], ["c", 1], ["d", 1]]);
    // later / earlier
    let m = moveAnimation(s, "b", 1);       // b alone -> swaps with the c+d group
    assert.deepEqual(animationSteps(m), [["c", "d"], ["b"]]);
    m = moveAnimation(m, "b", 1);            // already last
    assert.deepEqual(animationSteps(m), [["c", "d"], ["b"]]);
    m = moveAnimation(s, "d", 1);           // leaves the shared group, plays after it
    assert.deepEqual(animationSteps(m), [["b"], ["c"], ["d"]]);
    m = moveAnimation(s, "d", -1);          // leaves it, plays before it
    assert.deepEqual(animationSteps(m), [["b"], ["d"], ["c"]]);
    assert.equal(moveAnimation(s, "b", -1), s);
    // presenter steps: slide 0 has 2 groups, slide 1 none, slide 2 one
    const steps = [2, 0, 1];
    const seq: Position[] = [{ slide: 0, step: 0 }];
    for (let k = 0; k < 6; k++) seq.push(stepForward(seq[seq.length - 1], steps));
    assert.deepEqual(seq.map((p) => `${p.slide}.${p.step}`), ["0.0", "0.1", "0.2", "1.0", "2.0", "2.1", "2.1"]);
    const back: Position[] = [{ slide: 2, step: 1 }];
    for (let k = 0; k < 6; k++) back.push(stepBack(back[back.length - 1], steps));
    assert.deepEqual(back.map((p) => `${p.slide}.${p.step}`), ["2.1", "2.0", "1.0", "0.2", "0.1", "0.0", "0.0"]);
    // skip animations: every slide has 0 groups
    assert.deepEqual(stepForward({ slide: 0, step: 0 }, [0, 0]), { slide: 1, step: 0 });
    assert.deepEqual(goToSlide({ slide: 1, step: 0 }, 0, steps), { slide: 0, step: 2 });
    assert.deepEqual(goToSlide({ slide: 0, step: 1 }, 2, steps), { slide: 2, step: 0 });
    assert.deepEqual(goToSlide({ slide: 2, step: 0 }, 9, steps), { slide: 2, step: 0 });
    // transitions
    const d = sampleDeck();
    const all = applyTransitionToAll(d, "push");
    assert.ok(all.slides.every((x) => x.transition === "push"));
    assert.ok(d.slides.every((x) => x.transition === "fade"));
    const one = setTransition(d, d.slides[1].id, "none");
    assert.equal(one.slides[1].transition, "none");
    assert.equal(one.slides[0], d.slides[0]);
    assert.deepEqual(EFFECTS.map((e) => EFFECT_NAMES[e]), ["Appear", "Fade", "Fly in", "Zoom"]);
}
console.log("animations: ok");

// ---------------------------------------------------------------- export: transitions + animations
async function exportChecks() {
    const theme = getTheme("newhope");
    const logo = `data:image/png;base64,${readFileSync("assets/presentation/new-hope-logo.png").toString("base64")}`;
    const base = sampleDeck("newhope");
    const kpi = JSON.parse(JSON.stringify(base.slides.find((s) => s.source === "targetVsAchievement")!)) as Slide;
    const by = (s: Slide, slot: string) => s.elements.find((e) => e.slot === slot)!.id;
    let a = setAnimation(kpi, by(kpi, "title"), "fade");
    a = setAnimation(a, by(a, "chart"), "flyIn", "left");
    a = setAnimation(a, by(a, "table"), "flyIn", "left");
    a = { ...a, elements: a.elements.map((e) => (e.slot === "table" ? { ...e, animation: { ...e.animation!, order: 2 } } : e)) };  // with the chart
    a = setAnimation(a, by(a, "kpi"), "zoom");
    a = { ...a, transition: "fade" };
    let b = textSlide({ title: "Work Plan", body: "1. One\n2. Two" }, theme);
    b = setAnimation(b, by(b, "body"), "appear");
    b = setAnimation(b, by(b, "logo"), "flyIn", "up");
    b = { ...b, transition: "push" };
    let c = photosSlide({ title: "Photos", count: 2 }, theme);
    const cards = c.elements.filter((e) => e.slot === "photo");
    c = setAnimation(c, cards[0].id, "flyIn", "right");
    c = setAnimation(c, cards[1].id, "flyIn", "down");
    // a photo whose file is missing is not exported: its animation is left out
    c = { ...c, transition: "none", elements: [...c.elements, { id: "missing", kind: "image", uri: "file:///gone.jpg", naturalW: 10, naturalH: 10, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 900, y: 600, w: 50, h: 50, rotation: 0, z: 9, style: {}, animation: { effect: "fade", order: 3 } }] };
    let hidden = textSlide({ title: "Hidden", body: "x" }, theme);
    hidden = { ...setAnimation(hidden, by(hidden, "body"), "fade"), hidden: true };
    const e = { ...sectionSlide({ title: "The end" }, theme), transition: "fade" as const };
    const deck: Deck = { ...base, slides: [a, b, hidden, c, e] };
    const b64 = await buildPptxBase64(deck, {}, { logoDataUrl: logo });
    const zip = await JSZip.loadAsync(b64, { base64: true });
    assert.ok(!zip.file("ppt/slides/slide5.xml"), "hidden slide left out");
    const parser = new XMLParser({ ignoreAttributes: false });
    const exported = deck.slides.filter((s) => !s.hidden);
    const expect: { transition: string; clicks: number; effects: { type: number; shape: string; trigger: number; direction?: string }[] }[] = [];
    const TYPE = { appear: 1, flyIn: 2, fade: 10, zoom: 53 } as const;      // presetID in the XML
    const COM_TYPE = { appear: 1, flyIn: 2, fade: 10, zoom: 48 } as const;  // MsoAnimEffect PowerPoint reports (48 = Faded Zoom)
    for (let i = 0; i < exported.length; i++) {
        const s = exported[i];
        const xml = await zip.file(`ppt/slides/slide${i + 1}.xml`)!.async("string");
        assert.doesNotThrow(() => parser.parse(xml), `slide ${i + 1} XML parses`);
        const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)].map((m) => ({ id: Number(m[1]), name: m[2] }));
        assert.equal(new Set(ids.map((x) => x.id)).size, ids.length, `slide ${i + 1}: unique shape ids`);
        const tr = /<p:transition[^>]*>(<p:(\w+))?/.exec(xml);
        assert.equal(tr ? tr[2] : "none", s.transition, `slide ${i + 1}: transition`);
        if (tr) assert.ok(xml.indexOf("</p:clrMapOvr>") < xml.indexOf("<p:transition"), "transition after clrMapOvr");
        if (s.transition === "push") assert.ok(xml.includes(`<p:push dir="l"/>`));
        const groups = animationSteps(s).map((g) => g.filter((id) => ids.some((x) => x.name === shapeName(id))));
        const clicks = groups.filter((g) => g.length).length;
        assert.equal((xml.match(/nodeType="clickEffect"/g) ?? []).length, clicks, `slide ${i + 1}: clicks`);
        assert.equal((xml.match(/nodeType="withEffect"/g) ?? []).length, groups.flat().length - clicks, `slide ${i + 1}: with-previous effects`);
        if (clicks) assert.ok(xml.indexOf("<p:transition") < xml.indexOf("<p:timing>") || !tr, "timing after transition");
        for (const m of xml.matchAll(/<p:spTgt spid="(\d+)"\/>/g)) assert.ok(ids.some((x) => x.id === Number(m[1]) && x.name.startsWith("el-")), `slide ${i + 1}: target ${m[1]} is an element shape`);
        const effects: (typeof expect)[number]["effects"] = [];
        groups.forEach((g) => g.forEach((id, k) => {
            const el = s.elements.find((x) => x.id === id)!;
            const spid = ids.find((x) => x.name === shapeName(id))!.id;
            const preset = new RegExp(`presetID="(\\d+)" presetClass="entr" presetSubtype="(\\d+)"[^>]*nodeType="${k === 0 ? "clickEffect" : "withEffect"}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="\\d+" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${spid}"/>`).exec(xml);
            assert.ok(preset, `slide ${i + 1}: effect for ${el.slot}`);
            assert.equal(Number(preset![1]), TYPE[el.animation!.effect]);
            if (el.animation!.effect === "flyIn") assert.equal(Number(preset![2]), FLY_SUBTYPE[el.animation!.direction!]);
            effects.push({ type: COM_TYPE[el.animation!.effect], shape: shapeName(id), trigger: k === 0 ? 1 : 2, ...(el.animation!.direction ? { direction: el.animation!.direction } : {}) });
        }));
        expect.push({ transition: s.transition, clicks, effects });
    }
    assert.deepEqual(expect.map((x) => x.clicks), [3, 2, 2, 0]);
    assert.deepEqual(expect.map((x) => x.effects.length), [4, 2, 2, 0]);
    // nothing to add: the file is returned as it is
    assert.equal(await injectAnimations("abc", [{ transition: "none", elements: [] }]), "abc");
    // re-injecting replaces, never duplicates
    const once = injectSlide(`<p:sld><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/></p:nvGrpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`, { transition: "fade", elements: [] });
    assert.equal(injectSlide(once, { transition: "push", elements: [] }).match(/<p:transition/g)!.length, 1);
    mkdirSync("tmp", { recursive: true });
    writeFileSync("tmp/phase2-anim.pptx", Buffer.from(b64, "base64"));
    writeFileSync("tmp/phase2-anim-expect.json", JSON.stringify({ slides: exported.length, anim: expect }, null, 1));
    console.log("export animations: ok (tmp/phase2-anim.pptx)");

    // visual check files: the sample deck in every theme, and every layout variant
    for (const t of listThemes()) {
        const d = restyleDeck(sampleDeck("newhope"), t.id);
        const tb64 = await buildPptxBase64(d, {}, { logoDataUrl: logo });
        writeFileSync(`tmp/theme-${t.id}.pptx`, Buffer.from(tb64, "base64"));
        writeFileSync(`tmp/theme-${t.id}-expect.json`, JSON.stringify({ slides: d.slides.filter((s) => !s.hidden).length }));
    }
    const lay: Slide[] = [];
    const src: Slide[] = [
        base.slides[0], sectionSlide({ title: "DOC Placements & Overview" }, theme),
        textSlide({ title: "Work Plan", body: Array.from({ length: 7 }, (_, k) => `${k + 1}. Search and develop new farmers to expand the business and keep them`).join("\n") }, theme),
        base.slides.find((s) => s.source === "docByMonth")!, base.slides.find((s) => s.source === "targetVsAchievement")!,
        chartTableSlide({ title: "Area farmer count", chartType: "bar", categories: ["Trishal", "Bhaluka", "Gafargaon"], series: [{ name: "Farmers", values: [12, 8, 5] }] }, theme),
        photosSlide({ title: "Photos", count: 3 }, theme), photosSlide({ title: "Photos", count: 4 }, theme),
        base.slides.find((s) => s.title === "Market Visit")!,
    ];
    for (const s of src) for (const v of layoutVariants(s)) lay.push({ ...applyLayout(s, v.id, theme), id: `${s.id}-${v.id}`, title: `${s.title} [${v.name}]` });
    const lb64 = await buildPptxBase64({ ...base, slides: lay }, {}, { logoDataUrl: logo });
    writeFileSync("tmp/layouts.pptx", Buffer.from(lb64, "base64"));
    writeFileSync("tmp/layouts-expect.json", JSON.stringify({ slides: lay.length }));
    console.log(`wrote tmp/theme-*.pptx and tmp/layouts.pptx (${lay.length} slides)`);
}

exportChecks().then(() => console.log("presentation phase 2: all assertions passed")).catch((e) => { console.error(e); process.exit(1); });
