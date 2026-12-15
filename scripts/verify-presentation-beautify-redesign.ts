// Beautify of list slides: rebuilt as numbered icon cards / list / steps / timeline (beautify-redesign.ts).
// Run: npx tsx scripts/verify-presentation-beautify-redesign.ts
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { beautifyInput, grounded } from "../lib/presentation/beautify";
import { beautifyList, cleanItem, cleanTitle, listOf, localHeading, localIcons, localItems, redesignOptions, sanitizeRedesign, stripItemMarker, type RedesignOption } from "../lib/presentation/beautify-redesign";
import { isIconName, textBoxHeight } from "../lib/presentation/infographic-layouts";
import { LOGO_URI, textSlide } from "../lib/presentation/layouts";
import { isTextLike, layoutVariants } from "../lib/presentation/layout-variants";
import { newDeck, SLIDE_H, SLIDE_W, type ImageElement, type Rect, type ShapeElement, type Slide, type SlideElement, type TextElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { getTheme, listThemes, roleColor } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const inside = (e: Rect) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W && e.y + e.h <= SLIDE_H;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const contains = (o: Rect, i: Rect) => i.x >= o.x - 1 && i.y >= o.y - 1 && i.x + i.w <= o.x + o.w + 1 && i.y + i.h <= o.y + o.h + 1;
let nid = 0;
const base = { rotation: 0, style: {} };

// ---------------------------------------------------------------- slide 36 of an imported deck
const GOALS = [
    "1.Search and develop new  farmers to expand the business.",
    "2.Motivate farmers to do business with us.",
    "3.Ensure proper biosecurity in every farms .",
    "4. Visit every farm regularly and collect data.",
    "5.Increase feed sale by 20% from last year.",
    "6.Reduce mortality under 5% .",
    "7. Full fill my Every Month Target .",
];
function slide36(logoUri = "file:///logo.png"): Slide {
    const els: SlideElement[] = [
        { ...base, id: "title", kind: "text", text: "Continue……", x: 80, y: 30, w: 900, h: 70, z: 1, style: { fontSize: 28, bold: true, color: "#1B5E20" } },
        { ...base, id: "logo", kind: "image", uri: logoUri, naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 1150, y: 18, w: 96, h: 106, z: 0, locked: true },
    ];
    GOALS.forEach((g, i) => {
        const y = 130 + i * 80;
        els.push({ ...base, id: `card${i}`, kind: "shape", shape: "roundRect", x: 180, y, w: 900, h: 66, z: 2 + i * 3, style: { fill: "#FFFFFF", borderColor: "#DDDDDD", radius: 10 } });
        els.push({ ...base, id: `dot${i}`, kind: "shape", shape: "ellipse", x: 198, y: y + 25, w: 16, h: 16, z: 3 + i * 3, style: { fill: "#2E7D32" } });
        els.push({ ...base, id: `goal${i}`, kind: "text", text: g, x: 228, y: y + 8, w: 830, h: 50, z: 4 + i * 3, style: { fontSize: 18, color: "#222222" } });
    });
    return { id: `s${nid++}`, type: "custom", layoutId: "imported", title: "Continue……", transition: "none", background: "#FFFFFF", elements: els };
}

// The AI's answer for slide 36 (as the server would pass it on): headings, icons, light fixes; item 5 changes a number
// (refused: the local text stays) and item 6 has a heading that is not from its words (the local heading stays).
const AI = {
    layout: "grid",
    items: [
        { icon: "users", heading: "Develop new farmers", text: "Search and develop new farmers to expand the business." },
        { icon: "users", heading: "Motivate farmers", text: "Motivate farmers to do business with us." },
        { icon: "shield-check", heading: "Farm biosecurity", text: "Ensure proper biosecurity on every farm." },
        { icon: "truck", heading: "Regular farm visits", text: "Visit every farm regularly and collect data." },
        { icon: "trending-up", heading: "Grow feed sale", text: "Increase feed sale by 25% from last year." },
        { icon: "alert-triangle", heading: "Excellent profit growth", text: "Reduce mortality under 5%." },
        { icon: "no-such-icon", heading: "Monthly target", text: "Fulfil my every month target." },
    ],
};

function checkOption(o: RedesignOption, src: Slide, n: number, label: string) {
    const s = o.slide;
    assert.equal(s.id, src.id, `${label}: same slide`);
    assert.equal(s.type, "custom");
    assert.ok(s.layoutId.startsWith("infographic:"), label);
    assert.equal(new Set(s.elements.map((e) => e.id)).size, s.elements.length, `${label}: unique ids`);
    for (const e of s.elements) assert.ok(inside(e), `${label}: ${e.kind} ${e.x},${e.y} ${e.w}x${e.h} inside the slide`);
    // logo and locked elements kept as they were
    for (const k of src.elements.filter((e) => e.locked || (e.kind === "image" && e.uri === LOGO_URI))) assert.deepEqual(s.elements.find((e) => e.id === k.id), k, `${label}: ${k.id} kept`);
    // the old cards, dots and texts are gone; no manual numbering left
    assert.ok(!s.elements.some((e) => /^(card|dot|goal)\d/.test(e.id)), `${label}: old list removed`);
    const texts = s.elements.filter((e): e is TextElement => e.kind === "text");
    for (const t of texts) assert.doesNotMatch(t.text, /(^|\n)\s*\d\s*[.)]\s*\S/, `${label}: no "1." prefix in "${t.text.slice(0, 30)}"`);
    // an icon per item, all known
    const icons = s.elements.filter((e): e is ShapeElement => e.kind === "shape" && e.shape === "icon" && e.icon !== "chevron-right");
    assert.ok(icons.length >= n, `${label}: ${icons.length} icons for ${n} items`);
    for (const ic of icons) assert.ok(isIconName(ic.icon), label);
    // nothing overlaps what stays (the logo and the title)
    const keep = s.elements.filter((e) => e.locked || e.id === "title" || (e.kind === "image"));
    const body = s.elements.filter((e) => !keep.includes(e));
    for (const k of keep) for (const b of body) assert.ok(!overlaps(k, b), `${label}: ${b.kind} ${b.x},${b.y} clear of ${k.id}`);
    // text fits its box; readable
    for (const t of texts) {
        const need = textBoxHeight([{ text: t.text, pt: t.style.fontSize ?? 18, bold: t.style.bold }], t.w);
        assert.ok(need <= t.h + 40, `${label}: "${t.text.slice(0, 30)}" needs ${need} in ${t.h}`);
        assert.ok((t.style.fontSize ?? 18) >= 10, `${label}: readable`);
    }
    // the layout's colours come from the theme with their roles
    for (const e of body) for (const p of ["color", "fill", "borderColor"] as const) if (e.style[p]) assert.ok(e.style.roles?.[p], `${label}: ${e.kind} ${p} has a role`);
}

// item cards (roundRect) of a grid: one per item, none overlapping
function cardsOf(s: Slide): ShapeElement[] {
    return s.elements.filter((e): e is ShapeElement => e.kind === "shape" && e.shape === "roundRect");
}

{
    const src = slide36();
    assert.equal(isTextLike(src), false, "not a plain text slide (cards): the old Beautify could only add an icon");
    const info = listOf(src)!;
    assert.ok(info, "slide 36 is a list");
    assert.equal(info.items.length, 7);
    assert.equal(info.title?.id, "title");
    assert.deepEqual(info.items.slice(0, 3), ["Search and develop new farmers to expand the business.", "Motivate farmers to do business with us.", "Ensure proper biosecurity in every farms."]);
    assert.equal(info.items[6], "Full fill my Every Month Target.");
    assert.ok(info.items.every((t) => !/^\d/.test(t)), "numbering stripped");
    assert.ok(info.top >= 18 + 106, "under the logo");
    // the AI sees the items
    assert.deepEqual(beautifyInput(src, info.items).list, info.items);
    assert.equal(beautifyInput(src).list, undefined);

    // ---- local (old server / AI failed)
    const local = beautifyList(src, info, undefined, theme);
    assert.equal(local.ai, false);
    assert.deepEqual(local.options.map((o) => o.key), ["grid", "cards", "list"]);
    for (const o of local.options) {
        checkOption(o, src, 7, `local/${o.key}`);
        const cards = cardsOf(o.slide);
        assert.equal(cards.length, 7, `${o.key}: 7 cards`);
        for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) assert.ok(!overlaps(cards[i], cards[j]), `${o.key}: cards ${i} and ${j} apart`);
        // each card holds its number, its icon and its text
        const texts = o.slide.elements.filter((e): e is TextElement => e.kind === "text");
        for (let i = 0; i < 7; i++) {
            const num = texts.find((t) => t.text === String(i + 1).padStart(2, "0"))!;
            assert.ok(num && contains(cards[i], num), `${o.key}: number ${i + 1} on card ${i}`);
            const body = texts.find((t) => t.text.includes(info.items[i].replace(/[.।]$/, "")))!;
            assert.ok(body && contains(cards[i], body), `${o.key}: item ${i + 1} text on its card`);
        }
        // the title cleaned, typos NOT fixed without the AI
        assert.ok(texts.some((t) => t.id === "title" && t.text === "Continue…"));
        assert.ok(texts.some((t) => t.text.includes("Full fill my Every Month Target.")), "local keeps the wording");
        assert.ok(!texts.some((t) => t.text.includes("Fulfil")));
    }
    const grid = local.options[0].slide;
    const gc = cardsOf(grid);
    // 2 columns x 4 rows, the 7th card centred
    assert.equal(new Set(gc.map((c) => c.x)).size, 3);
    assert.equal(new Set(gc.map((c) => c.y)).size, 4);
    assert.ok(Math.abs(gc[6].x + gc[6].w / 2 - SLIDE_W / 2) <= 1, "last card centred");
    console.log("grid cards:", gc.map((c) => `${c.x},${c.y} ${c.w}x${c.h}`).join(" | "));
    console.log("cards:", cardsOf(local.options[1].slide).map((c) => `${c.x},${c.y} ${c.w}x${c.h}`).join(" | "));
    console.log("list:", cardsOf(local.options[2].slide).map((c) => `${c.x},${c.y} ${c.w}x${c.h}`).join(" | "));
    // local headings and icons
    assert.deepEqual(localItems(info.items).map((i) => i.heading), ["Search and develop", "Motivate farmers", "Ensure proper biosecurity", "Visit every farm", "Increase feed sale", "Reduce mortality under 5%", "Full fill"]);
    const icons = localItems(info.items).map((i) => i.icon);
    assert.equal(new Set(icons).size, 7, `different icons: ${icons.join(", ")}`);
    assert.ok(local.note.includes("7 numbered cards"));

    // ---- AI path
    const ai = beautifyList(src, info, AI, theme);
    assert.equal(ai.ai, true);
    const r = sanitizeRedesign(info, AI);
    assert.equal(r.layout, "grid");
    assert.equal(r.items[0].text, "Search and develop new farmers to expand the business.");
    assert.equal(r.items[0].heading, "Develop new farmers");
    assert.equal(r.items[0].icon, "users");
    assert.notEqual(r.items[1].icon, "users", "a repeated icon is not taken twice");
    assert.equal(new Set(r.items.map((i) => i.icon)).size, 7, "seven different icons");
    assert.equal(r.items[2].text, "Ensure proper biosecurity on every farm.", "typo fixed by the AI");
    assert.equal(r.items[4].text, "Increase feed sale by 20% from last year.", "a changed number is refused");
    assert.equal(r.items[5].heading, "Reduce mortality under 5%", "a heading not from the item's words is refused");
    assert.equal(r.items[6].text, "Fulfil my every month target.");
    assert.equal(r.items[6].heading, "Monthly target");
    assert.ok(isIconName(r.items[6].icon));
    assert.equal(r.fixed, 2);
    for (let i = 0; i < 7; i++) assert.ok(grounded(info.items[i], r.items[i].text), `item ${i + 1} grounded`);
    for (const o of ai.options) {
        checkOption(o, src, 7, `ai/${o.key}`);
        assert.ok(o.slide.elements.some((e) => e.kind === "text" && e.text.includes("Fulfil my every month target.")));
    }
    assert.ok(ai.note.includes("wording fixed in 2 items"));
    // the AI's pick goes first
    assert.deepEqual(beautifyList(src, info, { ...AI, layout: "list" }, theme).options.map((o) => o.key), ["list", "grid", "cards"]);
    // garbage from the AI: local items
    assert.deepEqual(sanitizeRedesign(info, "nonsense").items, localItems(info.items));
    assert.deepEqual(sanitizeRedesign(info, { items: [null, 3, { text: "Search 999" }] }).items.map((i) => i.text), info.items);

    // themes: every role resolves in every theme
    for (const t of listThemes()) {
        for (const o of beautifyList(src, info, AI, t).options) {
            checkOption(o, src, 7, `${t.id}/${o.key}`);
            for (const e of o.slide.elements) for (const p of ["color", "fill", "borderColor"] as const) {
                const role = e.style.roles?.[p];
                if (role) assert.equal(e.style[p], roleColor(t, role), `${t.id}/${o.key}: ${p} ${role}`);
            }
        }
    }

    // the app's own logo (LOGO_URI) is kept too
    const own = slide36(LOGO_URI);
    const oi = listOf(own)!;
    checkOption(beautifyList(own, oi, undefined, theme).options[0], own, 7, "own logo");
}

// ---------------------------------------------------------------- one text with a numbered list: steps / timeline
{
    const body = "Goals for December:\n1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3) Ensure 100% farmer brooding training\n• Visit 60 farms";
    const s = textSlide({ title: "Targets  December - 2026", body }, theme);
    const info = listOf(s)!;
    assert.deepEqual(info.items, ["Keep mortality under 5%", "Achieve FCR under 1.55", "Ensure 100% farmer brooding training", "Visit 60 farms"]);
    assert.equal(info.intro, "Goals for December:");
    // short items (heading only): no timeline (its cards would be empty)
    assert.deepEqual(beautifyList(s, info, undefined, theme).options.map((o) => o.key), ["grid", "steps", "list"]);
    // with the AI's headings every item has a text under its heading: steps and timeline
    const aiTargets = { items: [{ icon: "alert-triangle", heading: "Mortality", text: "Keep mortality under 5%" }, { icon: "trending-down", heading: "FCR", text: "Achieve FCR under 1.55" }, { icon: "users", heading: "Brooding training", text: "Ensure 100% farmer brooding training" }, { icon: "truck", heading: "Farm visits", text: "Visit 60 farms" }] };
    const red = beautifyList(s, info, aiTargets, theme);
    assert.deepEqual(red.options.map((o) => o.key), ["grid", "steps", "timeline"]);
    for (const o of red.options) {
        checkOption(o, s, 4, `targets/${o.key}`);
        assert.ok(o.slide.elements.some((e) => e.kind === "text" && e.text === "Goals for December:"), "intro kept");
        const title = o.slide.elements.find((e) => e.kind === "text" && e.slot === "title") as TextElement;
        assert.equal(title.text, "Targets December - 2026");
        // every item's words are on the slide
        for (const it of info.items) assert.ok(o.slide.elements.some((e) => e.kind === "text" && e.text.includes(it)), `${o.key}: ${it}`);
    }
    assert.equal(red.options[1].slide.layoutId, "infographic:steps");
    assert.equal(red.options[2].slide.layoutId, "infographic:timeline");
    assert.deepEqual(layoutVariants(red.options[0].slide), [], "an infographic: no text layouts");
    // 2x2 grid
    const gc = cardsOf(red.options[0].slide);
    assert.equal(gc.length, 4);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(!overlaps(gc[i], gc[j]));
    // already redesigned: not a list any more (Beautify does not redo it)
    assert.equal(listOf(red.options[0].slide), null);
}

// ---------------------------------------------------------------- not lists
{
    // a paragraph
    assert.equal(listOf(textSlide({ title: "Summary", body: "This month we placed 4200 DOC at MAIMUNA POULTRY. FCR stayed at 1.52 and mortality under 4%." }, theme)), null);
    // a paragraph wrapped over lines
    assert.equal(listOf(textSlide({ title: "Summary", body: "This month we placed 4200 DOC\nat MAIMUNA POULTRY and the FCR\nstayed at 1.52 and mortality\nunder 4% in all farms." }, theme)), null);
    // two items, or nine
    assert.equal(listOf(textSlide({ title: "T", body: "1. a thing\n2. another" }, theme)), null);
    assert.equal(listOf(textSlide({ title: "T", body: Array.from({ length: 9 }, (_, i) => `${i + 1}. Item number ${i + 1}`).join("\n") }, theme)), null);
    // a photo on the slide
    const ph = slide36();
    ph.elements.push({ ...base, id: "photo", kind: "image", uri: "file:///p.jpg", naturalW: 10, naturalH: 10, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 100, y: 200, w: 500, h: 400, z: 40 } as ImageElement);
    assert.equal(listOf(ph), null);
    // a locked element in the middle of the slide leaves no room
    const lk = slide36();
    lk.elements.push({ ...base, id: "lock", kind: "shape", shape: "rect", x: 500, y: 300, w: 200, h: 100, z: 40, locked: true });
    assert.equal(listOf(lk), null);
    // a locked band at the bottom: the cards stop above it
    const band = slide36();
    band.elements.push({ ...base, id: "band", kind: "shape", shape: "rect", x: 0, y: 660, w: SLIDE_W, h: 60, z: 40, locked: true, style: { fill: "#2E7D32" } });
    const bi = listOf(band)!;
    assert.equal(bi.bottom, 648);
    for (const o of beautifyList(band, bi, undefined, theme).options) checkOption(o, band, 7, `band/${o.key}`);
}

// ---------------------------------------------------------------- helpers
assert.equal(stripItemMarker("1.Search"), "Search");
assert.equal(stripItemMarker("10) Ten"), "Ten");
assert.equal(stripItemMarker("১. প্রথম"), "প্রথম");
assert.equal(stripItemMarker("1.5 kg feed per bird"), "1.5 kg feed per bird");
assert.equal(cleanItem("7. Full fill my Every Month Target ."), "Full fill my Every Month Target.");
assert.equal(cleanTitle("Continue……"), "Continue…");
assert.equal(cleanTitle("Plan..."), "Plan…");
assert.equal(localHeading("Visit 60 farms"), "Visit 60 farms");
assert.notEqual(localIcons(["Train 10 farmers", "a", "b"])[0], "cloud-rain", "\"Train\" is not rain");
assert.deepEqual(redesignOptions(6), ["grid", "timeline", "list"]);
assert.deepEqual(redesignOptions(3, "timeline"), ["timeline", "grid", "steps"]);

// ---------------------------------------------------------------- Bangla
{
    const bn = ["১. নতুন খামারি খুঁজে ব্যবসা বাড়ানো।", "২. খামারিদের আমাদের সাথে ব্যবসায় উৎসাহিত করা।", "৩. প্রতিটি খামারে জীবনিরাপত্তা নিশ্চিত করা।", "৪. প্রতি মাসের লক্ষ্য পূরণ করা।", "৫. নিয়মিত খামার পরিদর্শন ও তথ্য সংগ্রহ।", "৬. মৃত্যুহার ৫% এর নিচে রাখা।"];
    const s = textSlide({ title: "লক্ষ্য", body: bn.join("\n") }, theme);
    const info = listOf(s)!;
    assert.equal(info.items.length, 6);
    assert.ok(info.items.every((t) => !/^[০-৯]/.test(t)));
    for (const o of beautifyList(s, info, undefined, theme).options) checkOption(o, s, 6, `bn/${o.key}`);
}

// ---------------------------------------------------------------- PowerPoint export
(async () => {
    const deck = { ...newDeck({ month: "2026-12", officerName: "Test", themeId: "newhope" }) };
    const src = slide36();
    const info = listOf(src)!;
    const opts = beautifyList(src, info, AI, theme).options;
    const targets = textSlide({ title: "Targets", body: "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. Visit 60 farms\n4. Train 10 farmers" }, theme);
    const t2 = beautifyList(targets, listOf(targets)!, { items: [{ icon: "alert-triangle", heading: "Mortality", text: "Keep mortality under 5%" }, { icon: "trending-down", heading: "FCR", text: "Achieve FCR under 1.55" }, { icon: "truck", heading: "Farm visits", text: "Visit 60 farms" }, { icon: "users", heading: "Training", text: "Train 10 farmers" }] }, theme).options;
    deck.slides = [...opts, ...t2].map((o) => o.slide).map((s, i) => ({ ...s, id: `x${i}` }));
    const logoPng = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
    const b64 = await buildPptxBase64(deck, { logo: `data:image/png;base64,${logoPng}` }, { logoDataUrl: `data:image/png;base64,${logoPng}` });
    assert.ok(b64.length > 10000);
    // to look at: powershell -File scripts/check-pptx.ps1 -Path tmp/beautify-redesign.pptx -ExpectFile tmp/beautify-redesign-expect.json -Basic
    mkdirSync("tmp", { recursive: true });
    writeFileSync("tmp/beautify-redesign.pptx", Buffer.from(b64, "base64"));
    writeFileSync("tmp/beautify-redesign-expect.json", JSON.stringify({ slides: deck.slides.length }));
    console.log(`pptx: ${deck.slides.length} redesigned slides, ${Math.round(b64.length / 1024)} KB base64`);
    console.log("presentation beautify redesign: all assertions passed");
})().catch((e) => { console.error(e); process.exit(1); });
