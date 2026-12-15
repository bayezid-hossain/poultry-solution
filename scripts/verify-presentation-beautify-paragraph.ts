// Beautify of paragraph slides: Key point / Two columns / Highlight card (beautify-paragraph.ts).
// Run: npx tsx scripts/verify-presentation-beautify-paragraph.ts
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isParagraphSlide, keySentenceOf, leadIn, paragraphBeautifyOptions, paragraphOf, splitColumns, splitSentences, textHeight } from "../lib/presentation/beautify-paragraph";
import { cleanSpacing, listOf } from "../lib/presentation/beautify-redesign";
import { LOGO_URI, textSlide } from "../lib/presentation/layouts";
import { newDeck, SLIDE_H, SLIDE_W, type Rect, type Slide, type SlideElement, type TextElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { getTheme, restyleDeck } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const inside = (e: Rect) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W && e.y + e.h <= SLIDE_H;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const contains = (o: Rect, i: Rect) => i.x >= o.x - 1 && i.y >= o.y - 1 && i.x + i.w <= o.x + o.w + 1 && i.y + i.h <= o.y + o.h + 1;
const norm = (s: string) => cleanSpacing(s);
const base = { rotation: 0, style: {} };
let nid = 0;

// An imported slide: a title, the officer's own logo (locked), one paragraph text box, a thin line under the title.
function imported(title: string, body: string, logoUri = "file:///logo.png"): Slide {
    const els: SlideElement[] = [
        { ...base, id: "title", kind: "text", text: title, x: 80, y: 30, w: 900, h: 70, z: 1, style: { fontSize: 28, bold: true, color: "#1B5E20" } },
        { ...base, id: "logo", kind: "image", uri: logoUri, naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 1150, y: 18, w: 96, h: 106, z: 0, locked: true },
        { ...base, id: "line", kind: "shape", shape: "rect", x: 80, y: 104, w: 900, h: 3, z: 2, style: { fill: "#7DC142" } },
        { ...base, id: "body", kind: "text", text: body, x: 80, y: 140, w: 1100, h: 520, z: 3, style: { fontSize: 18, color: "#222222" } },
    ];
    return { id: `s${nid++}`, type: "custom", layoutId: "imported", title, transition: "none", background: "#FFFFFF", elements: els };
}

const EN_LONG = "This month the team focused on  farm visits and biosecurity across all our broiler farms . We visited 58 farms and trained 12 new farmers on brooding and vaccination.\n" +
    "Feed sale increased by 18% compared with last month, reaching 420 tons, while mortality dropped to 4.2% thanks to better ventilation and clean water. Two dealers in Bogura started ordering again after the price review. " +
    "Next month we plan to reach the target of 460 tons and keep mortality under 4% by visiting every farm at least twice.";
const EN_SHORT = "Biosecurity is the cheapest vaccine. Keep every shed clean and dry.";
const BN_LONG = "এই মাসে আমরা খামার পরিদর্শন এবং জীবনিরাপত্তার উপর বিশেষ গুরুত্ব দিয়েছি। মোট ৫৮টি খামার পরিদর্শন করা হয়েছে এবং ১২ জন নতুন খামারিকে প্রশিক্ষণ দেওয়া হয়েছে।\n" +
    "গত মাসের তুলনায় ফিড বিক্রি ১৮% বৃদ্ধি পেয়েছে এবং মৃত্যুহার কমে ৪.২% হয়েছে। আগামী মাসে আমাদের লক্ষ্য ৪৬০ টন ফিড বিক্রি করা এবং প্রতিটি খামার অন্তত দুইবার পরিদর্শন করা।";
const BN_SHORT = "নিয়মিত টিকা দিন এবং শেড সবসময় পরিষ্কার রাখুন।";

function textsOf(s: Slide) { return s.elements.filter((e): e is TextElement => e.kind === "text"); }

function checkOption(o: { name: string; slide: Slide }, src: Slide, original: string, label: string, key?: string) {
    const s = o.slide;
    assert.equal(s.id, src.id, `${label}: same slide`);
    assert.equal(s.type, "custom");
    assert.ok(s.layoutId.startsWith("paragraph:"), label);
    assert.equal(new Set(s.elements.map((e) => e.id)).size, s.elements.length, `${label}: unique ids`);
    for (const e of s.elements) assert.ok(inside(e), `${label}: ${e.kind} ${e.x},${e.y} ${e.w}x${e.h} inside the slide`);
    // logo and locked kept as they were
    for (const k of src.elements.filter((e) => e.locked || (e.kind === "image" && e.uri === LOGO_URI))) assert.deepEqual(s.elements.find((e) => e.id === k.id), k, `${label}: ${k.id} kept`);
    assert.ok(!s.elements.some((e) => e.id === "body" || e.id === "line"), `${label}: old body and line removed`);
    const title = textsOf(s).find((t) => t.id === "title" || t.slot === "title")!;
    assert.ok(title, `${label}: title kept`);
    // the body: everything under the header, clear of the title and logo
    const keep = s.elements.filter((e) => e.locked || e === title || e.kind === "image");
    const made = s.elements.filter((e) => !keep.includes(e));
    for (const k of keep) for (const b of made) assert.ok(!overlaps(k, b), `${label}: ${b.kind} ${b.slot} ${b.x},${b.y} clear of ${k.id}`);
    for (const b of made) assert.ok(b.y >= title.y + title.h, `${label}: ${b.slot} below the header`);
    for (const e of made) for (const p of ["color", "fill", "borderColor"] as const) if (e.style[p]) assert.ok(e.style.roles?.[p], `${label}: ${e.kind} ${p} has a role`);
    // words: the body texts joined are the original (spacing cleaned); the key sentence is verbatim and taken out
    const bodies = textsOf(s).filter((t) => t.slot === "body");
    const keyEl = textsOf(s).find((t) => t.slot === "key");
    const joined = norm(bodies.map((t) => t.text).join(" "));
    if (keyEl) {
        const k = keyEl.text;
        assert.ok(norm(original).includes(k), `${label}: key sentence verbatim "${k}"`);
        if (key) assert.equal(k, key, `${label}: the expected key sentence`);
        assert.equal(joined, norm(norm(original).replace(k, "")), `${label}: rest = text without the key sentence`);
    } else assert.equal(joined, norm(original), `${label}: all words, in order`);
    // texts fit their boxes and none overlap each other; texts sit on their cards
    const texts = textsOf(s).filter((t) => t !== title && t.slot !== "deco:quote");
    for (const t of texts) {
        const need = textHeight([{ text: t.text, pt: t.style.fontSize ?? 18, bold: t.style.bold }], t.w);
        assert.ok(need <= t.h + 2, `${label}: "${t.text.slice(0, 30)}" needs ${need} in ${t.h}`);
        assert.ok((t.style.fontSize ?? 18) >= 11, `${label}: readable`);
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) assert.ok(!overlaps(texts[i], texts[j]), `${label}: texts ${i}/${j} apart`);
    const cards = s.elements.filter((e) => e.kind === "shape" && e.shape === "roundRect");
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) assert.ok(!overlaps(cards[i], cards[j]), `${label}: cards apart`);
    if (o.name === "Two columns") {
        assert.equal(cards.length, 2);
        for (const b of bodies) assert.ok(cards.some((c) => contains(c, b)), `${label}: column text on its card`);
        // the lead-in is the column's own first words, bold
        for (const b of bodies) {
            assert.ok(b.runs && b.runs[0].b && b.text.startsWith(b.runs[0].t), `${label}: bold lead-in`);
            assert.equal(b.runs.map((r) => r.t).join(""), b.text);
        }
    }
    if (o.name === "Highlight card") {
        assert.ok(s.elements.some((e) => e.kind === "shape" && e.shape === "icon"), `${label}: an icon`);
        assert.ok(contains(cards[0], bodies[0]), `${label}: text on the card`);
    }
    if (o.name === "Key point") assert.ok(keyEl && (keyEl.style.fontSize ?? 0) > (bodies[0]?.style.fontSize ?? 0), `${label}: the quote is larger than the body`);
}

const names = (os: { name: string }[]) => os.map((o) => o.name);
const all: { name: string; slide: Slide }[] = [];

// ---------------------------------------------------------------- sentences and helpers
assert.deepEqual(splitSentences("Weight 1.5 kg. Done! মোট ৫৮টি। শেষ"), ["Weight 1.5 kg.", "Done!", "মোট ৫৮টি।", "শেষ"]);
assert.deepEqual(splitColumns(["a b c d e f g h", "i j k l", "m n o p"]), [["a b c d e f g h"], ["i j k l", "m n o p"]]);
assert.equal(splitColumns(["One sentence only"]), undefined);
assert.equal("Feed sale increased by 18%, reaching 420 tons".slice(0, leadIn("Feed sale increased by 18%, reaching 420 tons")), "Feed sale increased by 18%,");
assert.equal(keySentenceOf(["Only one sentence here."]), undefined);

// ---------------------------------------------------------------- English, long
{
    const src = imported("Overview  of  the month", EN_LONG);
    assert.ok(isParagraphSlide(src));
    assert.equal(listOf(src), null);
    const info = paragraphOf(src)!;
    assert.equal(info.paragraphs.length, 2);
    assert.ok(info.paragraphs[0].includes("farm visits and biosecurity across all our broiler farms."), "spacing cleaned");
    const opts = paragraphBeautifyOptions(src, theme);
    assert.deepEqual(names(opts), ["Key point", "Two columns", "Highlight card"]);
    const local = "Feed sale increased by 18% compared with last month, reaching 420 tons, while mortality dropped to 4.2% thanks to better ventilation and clean water.";
    for (const o of opts) checkOption(o, src, EN_LONG, `en-long/${o.name}`, local);
    assert.equal(textsOf(opts[0].slide).find((t) => t.id === "title")!.text, "Overview of the month");
    // the AI's key sentence: taken when verbatim (spacing and the last stop aside), refused when reworded
    const aiKey = "We visited 58 farms and trained 12 new farmers on brooding and vaccination";
    const withAi = paragraphBeautifyOptions(src, theme, { keySentence: `  ${aiKey}  ` });
    checkOption(withAi[0], src, EN_LONG, "en-long/ai", `${aiKey}.`);
    const reworded = paragraphBeautifyOptions(src, theme, { keySentence: "We visited 60 farms and trained 12 new farmers." });
    checkOption(reworded[0], src, EN_LONG, "en-long/ai-refused", local);
    const partial = paragraphBeautifyOptions(src, theme, { keySentence: "Feed sale increased by 18%" });
    checkOption(partial[0], src, EN_LONG, "en-long/ai-partial", local);
    // the app's own logo is kept too
    const own = imported("Overview", EN_LONG, LOGO_URI);
    for (const o of paragraphBeautifyOptions(own, theme)) checkOption(o, own, EN_LONG, `en-own-logo/${o.name}`);
    all.push(...opts, withAi[0]);
}

// ---------------------------------------------------------------- English, short
{
    const src = imported("Remarks", EN_SHORT);
    const opts = paragraphBeautifyOptions(src, theme);
    assert.deepEqual(names(opts), ["Highlight card"]);
    for (const o of opts) checkOption(o, src, EN_SHORT, `en-short/${o.name}`);
    const body = textsOf(opts[0].slide).find((t) => t.slot === "body")!;
    assert.ok((body.style.fontSize ?? 0) >= 24, "short text set large");
    assert.ok(opts[0].slide.elements.some((e) => e.kind === "shape" && e.icon === "shield-check"), "icon by keyword");
    all.push(...opts);
}

// ---------------------------------------------------------------- Bangla
{
    const src = imported("সারসংক্ষেপ", BN_LONG);
    assert.ok(isParagraphSlide(src));
    const opts = paragraphBeautifyOptions(src, theme);
    assert.deepEqual(names(opts), ["Key point", "Two columns", "Highlight card"]);
    for (const o of opts) checkOption(o, src, BN_LONG, `bn-long/${o.name}`, "গত মাসের তুলনায় ফিড বিক্রি ১৮% বৃদ্ধি পেয়েছে এবং মৃত্যুহার কমে ৪.২% হয়েছে।");
    const ai = paragraphBeautifyOptions(src, theme, { keySentence: "আগামী মাসে আমাদের লক্ষ্য ৪৬০ টন ফিড বিক্রি করা এবং প্রতিটি খামার অন্তত দুইবার পরিদর্শন করা।" });
    checkOption(ai[0], src, BN_LONG, "bn-long/ai", "আগামী মাসে আমাদের লক্ষ্য ৪৬০ টন ফিড বিক্রি করা এবং প্রতিটি খামার অন্তত দুইবার পরিদর্শন করা।");
    all.push(...opts);

    const short = imported("মন্তব্য", BN_SHORT);
    const so = paragraphBeautifyOptions(short, theme);
    assert.deepEqual(names(so), ["Highlight card"]);
    checkOption(so[0], short, BN_SHORT, "bn-short");
    assert.ok(so[0].slide.elements.some((e) => e.kind === "shape" && e.icon === "syringe"));
    all.push(...so);
}

// ---------------------------------------------------------------- a template text slide
{
    const src = textSlide({ title: "Remarks", body: EN_LONG }, theme);
    const opts = paragraphBeautifyOptions(src, theme);
    assert.equal(opts.length, 3);
    for (const o of opts) checkOption(o, src, EN_LONG, `template/${o.name}`);
    // theme switch restyles the redesign (colours with roles follow the theme)
    const dark = getTheme("dark");
    const deck = restyleDeck({ ...newDeck({ month: "2026-12", officerName: "T", themeId: "newhope" }), slides: opts.map((o) => o.slide) }, "dark");
    for (const s of deck.slides) {
        const bar = s.elements.find((e) => e.slot === "deco:bar");
        if (bar) assert.equal(bar.style.fill, dark.accent, "bar follows the theme");
        const b = textsOf(s).find((t) => t.slot === "body")!;
        assert.equal(b.style.color, dark.bodyColor, "body text follows the theme");
    }
    const k = textsOf(deck.slides[0]).find((t) => t.slot === "key")!;
    assert.equal(k.style.color, dark.accent2);
}

// ---------------------------------------------------------------- not paragraph slides
{
    const list = textSlide({ title: "Targets", body: "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. Visit 60 farms\n4. Train 10 farmers" }, theme);
    assert.ok(listOf(list));
    assert.deepEqual(paragraphBeautifyOptions(list, theme), []);
    assert.equal(isParagraphSlide(list), false);
    const labels = textSlide({ title: "Contacts", body: "Rahim\nKarim\nBogura" }, theme);
    assert.deepEqual(paragraphBeautifyOptions(labels, theme), [], "a few words are not prose");
    const withTable: Slide = { ...imported("Overview", EN_LONG), elements: [...imported("Overview", EN_LONG).elements, { ...base, id: "t", kind: "table", rows: [["a"]], headerRow: false, x: 80, y: 500, w: 300, h: 100, z: 9 }] };
    assert.deepEqual(paragraphBeautifyOptions(withTable, theme), []);
    // an earlier redesign is not redesigned again
    const again = paragraphBeautifyOptions(imported("Overview", EN_LONG), theme)[0].slide;
    assert.deepEqual(paragraphBeautifyOptions(again, theme), []);
    assert.deepEqual(paragraphBeautifyOptions({ ...imported("x", EN_LONG), type: "title" }, theme), []);
}

// ---------------------------------------------------------------- PowerPoint export
(async () => {
    const deck = { ...newDeck({ month: "2026-12", officerName: "Test", themeId: "newhope" }) };
    deck.slides = all.map((o, i) => ({ ...o.slide, id: `x${i}` }));
    const logoPng = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
    const b64 = await buildPptxBase64(deck, { logo: `data:image/png;base64,${logoPng}` }, { logoDataUrl: `data:image/png;base64,${logoPng}` });
    assert.ok(b64.length > 10000);
    // to look at: powershell -File scripts/check-pptx.ps1 -Path tmp/beautify-paragraph.pptx -ExpectFile tmp/beautify-paragraph-expect.json -Basic
    mkdirSync("tmp", { recursive: true });
    writeFileSync("tmp/beautify-paragraph.pptx", Buffer.from(b64, "base64"));
    writeFileSync("tmp/beautify-paragraph-expect.json", JSON.stringify({ slides: deck.slides.length }));
    console.log(`pptx: ${deck.slides.length} slides`);
    console.log("presentation beautify paragraph: all assertions passed");
})().catch((e) => { console.error(e); process.exit(1); });
