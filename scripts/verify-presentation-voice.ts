// Voice to slide, AI infographics and "Convert to table": the pure parts.
// Run: npx tsx scripts/verify-presentation-voice.ts   (writes tmp/infographics-<theme>.pptx for check-pptx.ps1 -Basic)
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import JSZip from "jszip";
import { insertSlidesAfter } from "../lib/presentation/ai-apply";
import { ICON_PATHS } from "../lib/presentation/infographic-icons";
import { iconPoints, infographicSlide, infographicTopics, INFOGRAPHIC_LAYOUTS, isIconName, textBoxHeight, type Infographic } from "../lib/presentation/infographic-layouts";
import { currentLayout, layoutVariants } from "../lib/presentation/layout-variants";
import { tableSlides, textSlide } from "../lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type Deck, type ImageElement, type Slide, type SlideElement, type TableElement, type TextElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { roundIconLines, shapeName } from "../lib/presentation/pptx-anim";
import { getTheme, listThemes, restyleDeck, roleColor, washRole } from "../lib/presentation/themes";
import { applyVoiceRows, bulletLines, imageToTable, isPairsTable, voiceHeaders, voiceRowsForTable, voiceText, voiceTextBox } from "../lib/presentation/voice-apply";
import { BANGLA_INFOGRAPHIC, LONG_INFOGRAPHIC, SAMPLE_INFOGRAPHICS } from "./infographic-samples";

const theme = getTheme("newhope");
const deckOf = (slides: Slide[], themeId = "newhope"): Deck => ({ id: "d", title: "t", month: "2026-12", officerName: "o", themeId, slides, createdAt: "", updatedAt: "" });
const inside = (e: SlideElement) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W + 0.5 && e.y + e.h <= SLIDE_H + 0.5 && e.w > 0 && e.h > 0;
const contains = (outer: SlideElement, inner: SlideElement) => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.w <= outer.x + outer.w + 0.5 && inner.y + inner.h <= outer.y + outer.h + 0.5;

// ---------------------------------------------------------------- icons
{
    const backend = ["thermometer", "fan", "droplets", "wheat", "shield-check", "stethoscope", "bug", "sun", "cloud-rain", "snowflake", "warehouse", "truck", "clipboard-list",
        "calendar", "trending-up", "trending-down", "users", "egg", "bird", "heart-pulse", "syringe", "spray-can", "lightbulb", "alert-triangle", "check-circle"];
    for (const n of backend) assert.ok(isIconName(n), `icon ${n} is drawn`);
    assert.ok(!isIconName("toString") && !isIconName("nope"));
    for (const [name, paths] of Object.entries(ICON_PATHS)) {
        assert.ok(paths.length > 0, name);
        for (const d of paths) assert.match(d, /^M[\d.\s-]+(?:[LC][\d.\s-]+|Z)*$/, `${name}: only absolute M/L/C/Z`);
        const pts = iconPoints(name, 0.5, 0.5);
        assert.ok(pts.length >= 2, name);
        for (const p of pts) if ("x" in p) assert.ok(p.x >= -0.01 && p.x <= 0.51 && p.y >= -0.01 && p.y <= 0.51, `${name}: point inside the box`);
    }
    // unknown names fall back to the lightbulb
    assert.deepEqual(iconPoints("nope", 1, 1), iconPoints("lightbulb", 1, 1));
    console.log("icons ok:", Object.keys(ICON_PATHS).length);
}

// ---------------------------------------------------------------- infographic layouts
const all: Infographic[] = [...SAMPLE_INFOGRAPHICS, LONG_INFOGRAPHIC, BANGLA_INFOGRAPHIC];
assert.deepEqual([...new Set(SAMPLE_INFOGRAPHICS.map((g) => g.layout))].sort(), [...INFOGRAPHIC_LAYOUTS].sort());
for (const t of listThemes()) {
    for (const g of all) {
        const s = infographicSlide(g, t);
        const label = `${t.id}/${g.layout}/${g.title.slice(0, 20)}`;
        assert.equal(s.type, "custom");
        assert.equal(s.layoutId, `infographic:${g.layout}`);
        assert.equal(s.title, g.title);
        assert.equal(new Set(s.elements.map((e) => e.id)).size, s.elements.length, `${label}: unique ids`);
        for (const e of s.elements) assert.ok(inside(e), `${label}: ${e.kind} ${e.x},${e.y} ${e.w}x${e.h} inside the slide`);
        // every text fits its box at its size (same estimate the layout used)
        for (const e of s.elements.filter((x): x is TextElement => x.kind === "text")) {
            const need = textBoxHeight([{ text: e.text, pt: e.style.fontSize ?? 18, bold: e.style.bold }], e.w);
            assert.ok(need <= e.h + 40, `${label}: text "${e.text.slice(0, 30)}" needs ${need} in ${e.h}`);
            assert.ok((e.style.fontSize ?? 18) >= 10, `${label}: readable font`);
        }
        // colours come from the theme with their roles
        for (const e of s.elements) {
            if (e.kind === "image") continue;
            for (const p of ["color", "fill", "borderColor"] as const) {
                if (!e.style[p]) continue;
                const role: string | undefined = e.style.roles?.[p];
                assert.ok(role, `${label}: ${e.kind} ${p} has a role`);
                assert.equal(e.style[p], roleColor(t, role!), `${label}: ${p} is the theme's ${role}`);
            }
        }
        const icons = s.elements.filter((e) => e.kind === "shape" && e.shape === "icon");
        const items = g.layout === "comparison" ? g.items.length : g.items.length;
        assert.ok(icons.length >= Math.min(items, g.layout === "cycle" ? 5 : g.layout === "tableCards" ? 4 : 6), `${label}: an icon per item`);
        // text over a badge or card: inside it
        const cards = s.elements.filter((e) => e.kind === "shape" && e.shape === "roundRect");
        for (const ic of icons) assert.ok(ic.kind === "shape" && isIconName(ic.icon), `${label}: icon name`);
        if (g.layout === "cycle" || g.layout === "tableCards") {
            const bodies = s.elements.filter((e): e is TextElement => e.kind === "text" && !!e.runs);
            assert.equal(bodies.length, g.items.length, `${label}: heading + body text per card`);
            for (const b of bodies) assert.ok(cards.some((c) => contains(c, b)), `${label}: card text inside its card`);
        }
        if (g.layout === "tableCards") {
            const table = s.elements.find((e): e is TableElement => e.kind === "table")!;
            assert.ok(table.headerRow && table.rows.length >= 2);
            assert.ok(table.rows.every((r) => r.length === table.rows[0].length));
        }
        if (g.footer) assert.ok(s.elements.some((e) => e.kind === "text" && e.text === g.footer && e.slot === "footer"));
        // the logo stays on top; layouts list nothing for it, and nothing throws
        assert.ok(layoutVariants(s).length >= 0);
        currentLayout(s);
    }
}
{
    // steps: one badge, "STEP n" and card per item; timeline: the time in a pill per item
    const st = infographicSlide(SAMPLE_INFOGRAPHICS[1], theme);
    assert.equal(st.elements.filter((e) => e.kind === "text" && /^STEP \d$/.test(e.text)).length, 5);
    assert.equal(st.elements.filter((e) => e.kind === "shape" && e.shape === "icon" && e.icon === "chevron-right").length, 4);
    const tl = infographicSlide(SAMPLE_INFOGRAPHICS[2], theme);
    for (const it of (SAMPLE_INFOGRAPHICS[2] as Extract<Infographic, { layout: "timeline" }>).items) assert.ok(tl.elements.some((e) => e.kind === "text" && e.text === it.heading && e.style.fill));
    // bn: Bangla text kept as is, title fitted
    const bn = infographicSlide(BANGLA_INFOGRAPHIC, theme);
    assert.ok(bn.elements.some((e) => e.kind === "text" && e.text.includes("শীতের যত্ন")));
    // long text: smaller fonts, still inside
    const long = infographicSlide(LONG_INFOGRAPHIC, theme);
    const titleEl = long.elements.find((e) => e.kind === "text" && e.slot === "title") as TextElement;
    assert.ok((titleEl.style.fontSize ?? 30) < 30, "a long title is set smaller");
    // background photo: behind everything, covered by a wash of the theme background
    const bg = infographicSlide(SAMPLE_INFOGRAPHICS[0], theme, { background: { uri: "file:///bg.jpg", naturalW: 1024, naturalH: 1024 } });
    const sorted = [...bg.elements].sort((a, b) => a.z - b.z);
    assert.equal(sorted[0].kind, "image");
    assert.deepEqual([sorted[0].x, sorted[0].y, sorted[0].w, sorted[0].h], [0, 0, SLIDE_W, SLIDE_H]);
    assert.ok((sorted[0] as ImageElement).crop.t > 0, "square photo cropped to 16:9");
    // the lightest wash that keeps the text readable over a mid-tone photo (was a fixed D0, which hid the photo)
    assert.equal(sorted[1].style.roles?.fill, washRole(theme, "background", [theme.bodyColor, theme.titleColor]));
    assert.ok(parseInt(sorted[1].style.fill!.slice(7, 9), 16) < 0xd0);
    // theme switch: every role follows
    const dark = restyleDeck(deckOf([infographicSlide(SAMPLE_INFOGRAPHICS[0], theme)]), "dark");
    const dt = getTheme("dark");
    for (const e of dark.slides[0].elements) for (const p of ["color", "fill", "borderColor"] as const) {
        const role = e.style.roles?.[p];
        if (role) assert.equal(e.style[p], roleColor(dt, role), `restyled ${e.kind} ${p}`);
    }
    for (const e of dark.slides[0].elements) if (e.kind === "text" && e.runs) for (const r of e.runs) if (r.cr) assert.equal(r.c, roleColor(dt, r.cr));
    assert.deepEqual(infographicTopics("Winter"), ["Winter management", "Brooding management", "Biosecurity checklist", "Vaccination schedule"]);
    console.log("infographic layouts ok:", all.length, "x", listThemes().length, "themes");
}

// ---------------------------------------------------------------- voice: text
{
    const el = { text: "Old line", style: { bullets: false } };
    assert.deepEqual(bulletLines("• one\n- two\n3) three\n\n  • four  "), ["one", "two", "three", "four"]);
    assert.equal(voiceText(el, "• a\n• b", "replace"), "• a\n• b");
    assert.equal(voiceText(el, "• a\n• b", "append"), "Old line\n• a\n• b");
    assert.equal(voiceText({ text: "Old\n\n", style: {} }, "• a", "append"), "Old\n• a");
    assert.equal(voiceText({ text: "  ", style: {} }, "• a", "append"), "• a", "empty box: append = replace");
    assert.equal(voiceText({ text: "x", style: { bullets: true } }, "• a\n• b", "replace"), "a\nb", "a bullets box draws its own markers");

    // a new text box under the content, or in the body area when the slide is full
    const s = textSlide({ title: "Work Plan", body: "1. a\n2. b" }, theme);
    const body = s.elements.find((e) => e.slot === "body")!;
    body.h = 200;
    const box = voiceTextBox(s, "• one\n• two\n• three", theme);
    assert.equal(box.text, "• one\n• two\n• three");
    assert.ok(box.y >= body.y + body.h, "under the body");
    assert.ok(inside(box) && box.z > Math.max(...s.elements.map((e) => e.z)) - 1);
    assert.equal(box.style.roles?.color, "bodyColor");
    body.h = 560;
    const full = voiceTextBox(s, Array.from({ length: 12 }, (_, i) => `• point ${i + 1} with some words to wrap`).join("\n"), theme);
    assert.equal(full.y, 140);
    assert.ok(inside(full) && (full.style.fontSize ?? 18) >= 12);
    console.log("voice text ok");
}

// ---------------------------------------------------------------- voice: tables
{
    const [slide] = tableSlides({ title: "Farm list", rows: [["Farm", "Area", "DOC"], ["A", "Trishal", "1000"]], headerRow: true }, theme);
    const table = slide.elements.find((e): e is TableElement => e.kind === "table")!;
    assert.deepEqual(voiceHeaders(table), ["Farm", "Area", "DOC"]);
    assert.equal(voiceHeaders({ ...table, headerRow: false }), undefined);
    assert.equal(voiceHeaders({ ...table, rows: [["Farm", "", "DOC"]] }), undefined, "an empty header cell: no hint");
    assert.ok(!isPairsTable(slide, table));
    // rows: the backend sends the header first (hinted): dropped, the table's header kept, widths padded / cut
    const rows = voiceRowsForTable(table, [["Farm", "Area", "DOC"], ["Rahim", "Bhaluka", "1200"], ["Karim", "Trishal"], ["", "", ""], ["X", "Y", "Z", "extra"]], "rows", true);
    assert.deepEqual(rows, [["Farm", "Area", "DOC"], ["Rahim", "Bhaluka", "1200"], ["Karim", "Trishal", ""], ["X", "Y", "Z"]]);
    // into the slide, continuation slides when long, one change
    const many = voiceRowsForTable(table, [["Farm", "Area", "DOC"], ...Array.from({ length: 30 }, (_, i) => [`F${i}`, "A", String(i)])], "rows", true);
    const deck = deckOf([slide, textSlide({ title: "Next", body: "" }, theme)]);
    const { slide: next, extra } = applyVoiceRows(slide, table.id, many, theme);
    const t2 = next.elements.find((e): e is TableElement => e.id === table.id)!;
    assert.deepEqual(t2.rows[0], ["Farm", "Area", "DOC"]);
    assert.ok(extra.length >= 1 && extra[0].title === "Farm list (continued)");
    const total = t2.rows.length - 1 + extra.reduce((n, s) => n + (s.elements.find((e): e is TableElement => e.kind === "table")!.rows.length - 1), 0);
    assert.equal(total, 30, "every spoken row is kept");
    const after = insertSlidesAfter({ ...deck, slides: deck.slides.map((s) => (s.id === slide.id ? next : s)) }, slide.id, extra);
    assert.equal(after.slides[1].title, "Farm list (continued)");
    assert.equal(after.slides[after.slides.length - 1].title, "Next");

    // pairs: the Problems & Solution table
    const [ps] = tableSlides({ title: "Problems & Solution", rows: [["Problems", "Solution"], ["Old", "Old fix"]], headerRow: true }, theme);
    const pt = ps.elements.find((e): e is TableElement => e.kind === "table")!;
    assert.ok(isPairsTable(ps, pt));
    assert.ok(isPairsTable({ ...ps, title: "Issues" }, pt), "found by its header too");
    assert.deepEqual(voiceRowsForTable(pt, [["Feed came late", "Order two days early"], ["Wet litter", ""]], "pairs", false),
        [["Problems", "Solution"], ["Feed came late", "Order two days early"], ["Wet litter", ""]]);
    // a wider table with the columns the other way round
    const wide = { rows: [["No", "Solution", "Problem"]], headerRow: true };
    assert.deepEqual(voiceRowsForTable(wide, [["p", "s"]], "pairs", false), [["No", "Solution", "Problem"], ["", "s", "p"]]);
    // Bangla header
    assert.ok(isPairsTable({ ...ps, title: "x" }, { ...pt, rows: [["সমস্যা", "সমাধান"]] }));
    console.log("voice tables ok");
}

// ---------------------------------------------------------------- convert to table
{
    const s = textSlide({ title: "Register", body: "" }, theme);
    const img: ImageElement = { id: "pic", kind: "image", uri: "file:///p.jpg", naturalW: 1600, naturalH: 1200, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 100, y: 150, w: 700, h: 400, rotation: 0, z: 7, style: {}, animation: { effect: "fade", order: 1 } };
    s.elements.push(img);
    const rows = [["Farm", "DOC"], ["A", "100"], ["B", "200"], ["C", ""]];
    const r = imageToTable(s, "pic", rows, theme);
    assert.equal(r.extra.length, 0);
    assert.ok(!r.slide.elements.some((e) => e.id === "pic"), "the picture is gone");
    const t = r.slide.elements.find((e): e is TableElement => e.id === r.tableId)!;
    assert.deepEqual([t.x, t.y, t.w], [100, 150, 700], "same place and width");
    assert.ok(t.h <= 400 && t.h >= 26 * 4, "fits the picture's box for a short table");
    assert.equal(t.z, 7);
    assert.deepEqual(t.animation, { effect: "fade", order: 1 }, "keeps the picture's animation");
    assert.ok(t.headerRow);
    assert.deepEqual(t.rows, rows);
    assert.equal(r.slide.elements.length, s.elements.length, "one element swapped for one");
    // long: grows down to the slide bottom, the rest on "(continued)" slides
    const long = [["Farm", "DOC"], ...Array.from({ length: 40 }, (_, i) => [`F${i}`, String(i)])];
    const r2 = imageToTable(s, "pic", long, theme);
    const t2 = r2.slide.elements.find((e): e is TableElement => e.id === r2.tableId)!;
    assert.ok(t2.y + t2.h <= SLIDE_H - 10 + 0.5, "inside the slide");
    assert.ok(r2.extra.length >= 2);
    const kept = t2.rows.length - 1 + r2.extra.reduce((n, x) => n + (x.elements.find((e): e is TableElement => e.kind === "table")!.rows.length - 1), 0);
    assert.equal(kept, 40);
    for (const x of r2.extra) assert.deepEqual(x.elements.find((e): e is TableElement => e.kind === "table")!.rows[0], ["Farm", "DOC"], "header repeated");
    // nothing read, or the picture is gone: unchanged
    assert.equal(imageToTable(s, "pic", [], theme).slide, s);
    assert.equal(imageToTable(s, "missing", rows, theme).slide, s);
    // a one-row read: no header row
    const one = imageToTable(s, "pic", [["only", "row"]], theme);
    assert.equal(one.slide.elements.find((e): e is TableElement => e.id === one.tableId)!.headerRow, false);
    console.log("convert to table ok");
}

// ---------------------------------------------------------------- PowerPoint
{
    // round caps on icon lines only
    const xml = '<p:sp><p:nvSpPr><p:cNvPr id="3" name="el-ic"/></p:nvSpPr><p:spPr><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></p:spPr></p:sp>'
        + '<p:sp><p:nvSpPr><p:cNvPr id="4" name="el-box"/></p:nvSpPr><p:spPr><a:ln w="12700"><a:solidFill/></a:ln></p:spPr></p:sp>';
    const els = [{ id: "ic", kind: "shape", shape: "icon", icon: "fan" }, { id: "box", kind: "shape", shape: "rect" }] as unknown as SlideElement[];
    const out = roundIconLines(xml, els);
    assert.ok(out.includes('<a:ln w="19050" cap="rnd">') && out.includes("<a:round/></a:ln>"));
    assert.ok(out.includes('<a:ln w="12700"><a:solidFill/></a:ln>'), "other shapes untouched");
    assert.equal(shapeName("ic"), "el-ic");
}

(async () => {
    const logo = `data:image/png;base64,${readFileSync("assets/presentation/new-hope-logo.png").toString("base64")}`;
    mkdirSync("tmp", { recursive: true });
    for (const themeId of ["newhope", "dark"]) {
        const t = getTheme(themeId);
        const slides = all.map((g) => infographicSlide(g, t));
        const b64 = await buildPptxBase64(deckOf(slides, themeId), {}, { logoDataUrl: logo });
        const zip = await JSZip.loadAsync(b64, { base64: true });
        const x1 = await zip.file("ppt/slides/slide1.xml")!.async("string");
        assert.ok(x1.includes("<a:custGeom>") && x1.includes("<a:cubicBezTo>"), "icons are custom geometry");
        assert.ok(x1.includes('cap="rnd"') && x1.includes("<a:round/>"), "icons have round caps");
        writeFileSync(`tmp/infographics-${themeId}.pptx`, Buffer.from(b64, "base64"));
        writeFileSync(`tmp/infographics-${themeId}-expect.json`, JSON.stringify({ slides: slides.length }));
    }
    console.log("wrote tmp/infographics-newhope.pptx, tmp/infographics-dark.pptx");
    console.log("ALL VOICE / INFOGRAPHIC / CONVERT CHECKS PASSED");
})().catch((e) => { console.error(e); process.exit(1); });
