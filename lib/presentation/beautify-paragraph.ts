// Beautify for paragraph slides: a title and one or more paragraphs of prose (an imported "Overview" or "Remarks"
// slide, English or Bangla) that is not a list (listOf in beautify-redesign.ts), a table or a chart. Three redesigns:
// "Key point" (one whole sentence, verbatim, as a large quote beside the rest of the text), "Two columns" (the text
// split into two balanced cards, each led by its own first words in bold) and "Highlight card" (the text in a tinted
// card with an accent bar and an icon). The officer's words never change: only spacing is cleaned (double spaces,
// " ."). The key sentence is picked locally (numbers, targets, a good length) or given by the AI and then accepted
// only when it is one of the text's own sentences. The slide keeps its title (cleaned), its logo, its locked and
// background elements. Every colour comes from the theme with its role, everything stays inside the slide under
// the header, and text sizes are chosen so the text fits (Bangla measured wider).
// Pure: used by the app and the tests.
import { isFixed } from "./beautify";
import { cleanSpacing, cleanTitle, listOf } from "./beautify-redesign";
import type { IconName } from "./infographic-icons";
import { iconElement, textBoxHeight } from "./infographic-layouts";
import { newId, SLIDE_H, SLIDE_W, type Rect, type ShapeElement, type Slide, type SlideElement, type TextElement, type TextRun } from "./model";
import { setPlainText } from "./rich-text";
import { themed, themedRun, type ColorRole, type Theme } from "./themes";

const L = 64, R = SLIDE_W - 64, W = R - L;
const MAX_CHARS = 1600;          // more text than this is a document, not a slide to redesign
const MIN_CHARS = 20;

export type ParagraphInfo = {
    paragraphs: string[];        // spacing cleaned, in reading order
    sentences: string[];         // every paragraph's sentences, in order
    title?: TextElement;
    keep: SlideElement[];
    top: number;
    bottom: number;
};

// ---------------------------------------------------------------- reading the slide

const area = (r: Rect) => r.w * r.h;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const fullSlide = (e: SlideElement) => e.w >= SLIDE_W * 0.9 && e.h >= SLIDE_H * 0.9;
const isBack = (e: SlideElement) => e.slot === "background" || e.slot === "wash" || fullSlide(e);
const reading = <T extends Rect>(a: T[]) => [...a].sort((p, q) => (Math.abs(p.y - q.y) > 20 ? p.y - q.y : p.x - q.x));
const words = (s: string) => s.split(/\s+/).filter(Boolean);

function titleOf(slide: Slide, texts: TextElement[]): TextElement | undefined {
    const t = (slide.title ?? "").trim();
    return reading(texts.filter((e) => e.y < 160 && (e.slot === "title" || (t && e.text.trim() === t) || (e.y < 120 && (e.style.fontSize ?? 18) >= 22))))[0];
}

// A text's paragraphs: its lines, a line that starts in lower case joined to the one before (a wrapped sentence).
function paragraphsOf(text: string): string[] {
    const out: string[] = [];
    for (const raw of text.split("\n")) {
        const line = raw.trim();
        if (!line) continue;
        if (out.length && /^[a-z(]/.test(line)) out[out.length - 1] += ` ${line}`;
        else out.push(line);
    }
    return out.map(cleanSpacing).filter(Boolean);
}

// Sentences end with . ! ? or the Bangla dari (।) followed by a space ("1.5 kg" is not an end).
export const splitSentences = (paragraph: string): string[] =>
    paragraph.split(/(?<=[.!?।])\s+(?=\S)/).map((s) => s.trim()).filter(Boolean);

// The slide as paragraphs, or null when it is not a paragraph slide (a list, a table, a chart, a photo, a title or
// section slide, an infographic or an earlier redesign, no prose, too much text, no room under the header).
export function paragraphOf(slide: Slide): ParagraphInfo | null {
    if (!["text", "custom"].includes(slide.type) || slide.layoutId.startsWith("infographic") || slide.layoutId.startsWith("paragraph:")) return null;
    if (slide.layoutId === "keyPoints" || slide.layoutId === "brooding") return null;
    if (listOf(slide)) return null;
    const keep: SlideElement[] = [];
    const texts: TextElement[] = [];
    for (const e of slide.elements) {
        if (isFixed(e) || isBack(e)) { keep.push(e); continue; }
        if (e.kind === "table" || e.kind === "chart") return null;
        if (e.kind === "image") {
            if (area(e) > SLIDE_W * SLIDE_H * 0.05) return null;    // a photo
            keep.push(e);                                            // a small picture (an imported logo) stays
            continue;
        }
        if (e.kind === "text") {
            if (e.aiRole) return null;
            if (e.text.trim()) texts.push(e);
        }
        // other shapes and decoration are redrawn by the layout
    }
    const title = titleOf(slide, texts);
    const rest = reading(texts.filter((e) => e !== title));
    if (!rest.length || rest.length > 4) return null;
    const paragraphs = rest.flatMap((e) => paragraphsOf(e.text));
    const total = paragraphs.join(" ").length;
    if (!paragraphs.length || paragraphs.length > 8 || total < MIN_CHARS || total > MAX_CHARS) return null;
    // prose: most of the text is in paragraphs of 6 words or more (a heading or a few labels are not)
    const prose = paragraphs.filter((p) => words(p).length >= 6).reduce((n, p) => n + p.length, 0);
    if (prose < total * 0.7) return null;

    let top = title ? Math.max(132, Math.round(title.y + title.h + 16)) : 64;
    let bottom = SLIDE_H - 40;
    for (const k of keep) {
        if (isBack(k)) continue;
        if (!overlaps(k, { x: L, y: top, w: W, h: bottom - top })) continue;
        if (k.y + k.h <= top + 90) top = Math.round(k.y + k.h + 12);
        else if (k.y >= bottom - 120) bottom = Math.round(k.y - 12);
        else return null;
    }
    if (bottom - top < 360) return null;
    return { paragraphs, sentences: paragraphs.flatMap(splitSentences), title, keep, top, bottom };
}

export const isParagraphSlide = (slide: Slide) => paragraphOf(slide) !== null;

// ---------------------------------------------------------------- the key sentence

const KEY_WORDS = /target|increas|decreas|reduc|improv|achiev|grow|profit|loss|mortality|fcr|sale|must|important|key|goal|plan|লক্ষ্য|বৃদ্ধি|বাড়|কম|অর্জন|মুনাফা|লাভ|বিক্রি|মৃত্যু|গুরুত্বপূর্ণ|পরিকল্পনা/;
const bare = (s: string) => cleanSpacing(s).replace(/[.!?।]+$/, "").toLowerCase();

// A score for a sentence as the slide's key point: a number, a percentage, a target word, a quotable length.
function score(s: string, i: number): number {
    const n = s.length;
    if (n < 25 || n > 200) return -1;
    let v = n >= 40 && n <= 160 ? 3 : 1;
    if (/%|শতাংশ/.test(s)) v += 3;
    if (/[\d০-৯]/.test(s)) v += 2;
    v += (s.toLowerCase().match(new RegExp(KEY_WORDS.source, "g")) ?? []).length;
    if (i === 0) v += 1;
    return v;
}

// The sentence to show as the key point: the AI's when it is one of the text's sentences (spacing and the final
// stop aside), otherwise the best local one; undefined when no sentence suits (too long, too short) or the text is
// a single sentence (nothing would be left beside it).
export function keySentenceOf(sentences: string[], aiKey?: string): { sentence: string; index: number; ai: boolean } | undefined {
    if (sentences.length < 2) return undefined;
    if (typeof aiKey === "string" && aiKey.trim()) {
        const want = bare(aiKey);
        const index = sentences.findIndex((s) => bare(s) === want);
        if (index >= 0 && sentences[index].length <= 240) return { sentence: sentences[index], index, ai: true };
    }
    let best = -1, bestScore = 0;
    sentences.forEach((s, i) => {
        const v = score(s, i);
        if (v > bestScore) { best = i; bestScore = v; }
    });
    return best >= 0 ? { sentence: sentences[best], index: best, ai: false } : undefined;
}

// The text without the key sentence, paragraph by paragraph (a paragraph left empty is dropped).
function withoutSentence(paragraphs: string[], index: number): string[] {
    let k = 0;
    const out: string[] = [];
    for (const p of paragraphs) {
        const ss = splitSentences(p);
        const left = ss.filter((_, j) => k + j !== index);
        k += ss.length;
        if (left.length) out.push(left.join(" "));
    }
    return out;
}

// ---------------------------------------------------------------- icon

const ICON_WORDS: [RegExp, IconName][] = [
    [/biosecur|protect|জীবনিরাপত্তা/, "shield-check"],
    [/vaccin|টিকা|ভ্যাকসিন/, "syringe"],
    [/medicine|disease|treat|health|doctor|vet\b|ওষুধ|রোগ|চিকিৎসা/, "stethoscope"],
    [/clean|disinfect|জীবাণুমুক্ত|পরিষ্কার/, "spray-can"],
    [/mortalit|risk|problem|loss|death|warning|ঝুঁকি|সমস্যা|মৃত্যু/, "alert-triangle"],
    [/temperat|\bheat|\bhot\b|তাপ|গরম/, "thermometer"],
    [/\bcold|winter|শীত/, "snowflake"],
    [/\brain|monsoon|বৃষ্টি|বর্ষা/, "cloud-rain"],
    [/\bwater|পানি/, "droplets"],
    [/feed|grain|খাদ্য|ফিড|খাবার/, "wheat"],
    [/\bsale|\bsell|business|growth|increas|profit|market|বিক্রি|বিক্রয়|ব্যবসা|বৃদ্ধি/, "trending-up"],
    [/farmer|customer|dealer|\bteam|খামারি|গ্রাহক|ডিলার/, "users"],
    [/target|goal|achiev|লক্ষ্য|অর্জন/, "check-circle"],
    [/report|record|\bplan|\bdata|রিপোর্ট|পরিকল্পনা|হিসাব/, "clipboard-list"],
    [/\bdoc\b|chick|bird|broiler|বাচ্চা|মুরগি|ব্রয়লার/, "bird"],
];
export const paragraphIcon = (text: string): IconName => ICON_WORDS.find(([re]) => re.test(text.toLowerCase()))?.[1] ?? "lightbulb";

// ---------------------------------------------------------------- building blocks

type Part = { text: string; pt: number; bold?: boolean };
type Space = { top: number; bottom: number };
// Height of `parts` in a box `w` wide: between the safe estimate (used to size infographic cards) and the snug one
// (closer to what PowerPoint draws); the safe one leaves cards half empty under a long paragraph.
export const textHeight = (parts: Part[], w: number) => Math.ceil((textBoxHeight(parts, w) + 2 * textBoxHeight(parts, w, true)) / 3);
// The largest size in `sizes` at which `make(size)` fits `h` in a box `w` wide; the smallest otherwise.
function fit(sizes: number[], w: number, h: number, make: (pt: number) => Part[]): number {
    for (const s of sizes) if (textHeight(make(s), w) <= h) return s;
    return sizes[sizes.length - 1];
}
const range = (hi: number, lo: number) => Array.from({ length: hi - lo + 1 }, (_, i) => hi - i);
// Paragraphs of a body text are set apart by an empty line.
const joinParas = (ps: string[]) => ps.join("\n\n");
const part = (ps: string[], pt: number, bold?: boolean): Part[] => [{ text: joinParas(ps), pt, bold }];

const round = (r: Rect) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
const shape = (kind: ShapeElement["shape"], r: Rect, style: ShapeElement["style"], slot: string): ShapeElement =>
    ({ id: newId(), kind: "shape", shape: kind, ...round(r), rotation: 0, z: 0, style, slot });
const text = (t: string, r: Rect, style: TextElement["style"], slot: string, runs?: TextRun[]): TextElement =>
    ({ id: newId(), kind: "text", text: t, ...(runs ? { runs } : {}), ...round(r), rotation: 0, z: 0, style, slot });

// A text box for `parts`, as tall as the text needs, in the middle of the space `r` (or at its top).
// The box keeps the estimated height; it is placed so the text as drawn (top-aligned, snug) sits in the middle.
function placed(parts: Part[], r: Rect, middle = true): Rect {
    const h = Math.min(r.h, textHeight(parts, r.w));
    const drawn = Math.min(h, textBoxHeight(parts, r.w, true));
    return { x: r.x, y: middle ? Math.max(r.y, Math.min(r.y + r.h - h, r.y + (r.h - drawn) / 2)) : r.y, w: r.w, h };
}
// Where a block `h` tall starts in the space: a little above the middle (the eye reads the upper part first).
const startY = (sp: Space, h: number) => sp.top + Math.max(0, (sp.bottom - sp.top - h) * 0.4);

// Body text; `lead` > 0 makes its first `lead` characters a bold lead-in in the accent colour.
function body(ps: string[], pt: number, r: Rect, theme: Theme, lead = 0, middle = true): TextElement {
    const t = joinParas(ps);
    const runs = lead > 0 && lead < t.length ? [themedRun(theme, t.slice(0, lead), "accent2", { b: true }), themedRun(theme, t.slice(lead), "bodyColor")] : undefined;
    return text(t, placed(part(ps, pt), r, middle), { fontSize: pt, ...themed(theme, { color: "bodyColor" }) }, "body", runs);
}

// The first words of a text as its lead-in: up to a comma or colon within the first 5 words, otherwise 3-4 words.
// Its length (0: too short for one).
export function leadIn(t: string): number {
    const m = t.match(/^(\S+(?:\s+\S+){0,4}?)[,:;]/);
    if (m && words(m[1]).length >= 2) return m[1].length + 1;
    const ws = words(t);
    if (ws.length < 6) return 0;
    const n = ws.length >= 12 ? 4 : 3;
    let at = 0;
    for (let i = 0; i < n; i++) at = t.indexOf(ws[i], at) + ws[i].length;
    return at;
}

// ---------------------------------------------------------------- layouts

const QUOTE_PT = 80, QUOTE_H = 72;

// The big quote mark and the key sentence under it, the pair centred in the space `r`.
function quote(sentence: string, pt: number, r: Rect, theme: Theme): SlideElement[] {
    const qh = textHeight([{ text: sentence, pt, bold: true }], r.w);
    const drawn = textBoxHeight([{ text: sentence, pt, bold: true }], r.w, true);
    const y = r.y + Math.max(0, Math.min(r.h - QUOTE_H - qh, (r.h - QUOTE_H - drawn) / 2));
    return [
        text("“", { x: r.x - 6, y: y - 14, w: 90, h: QUOTE_H + 14 }, { fontSize: QUOTE_PT, bold: true, font: "title", ...themed(theme, { color: "accent" }) }, "deco:quote"),
        text(sentence, { x: r.x, y: y + QUOTE_H, w: r.w, h: Math.min(qh, r.y + r.h - y - QUOTE_H) }, { fontSize: pt, bold: true, ...themed(theme, { color: "accent2" }) }, "key"),
    ];
}

// A large quote (accent bar, big quote mark, the key sentence in the accent colour) beside the rest of the text;
// when what is left is short, the quote spans the slide and the rest sits under it.
function keyPoint(info: ParagraphInfo, key: { sentence: string; index: number }, theme: Theme, sp: Space): SlideElement[] {
    const rest = withoutSentence(info.paragraphs, key.index);
    const restLen = joinParas(rest).length;
    const room = sp.bottom - sp.top;
    const els: SlideElement[] = [];
    const qSizes = range(30, 16), pad = 32;
    if (restLen < 160) {
        // stacked: the quote panel on top, the rest below it
        const qw = W - 2 * pad - 20;
        const qpt = fit(qSizes, qw, room * 0.6 - QUOTE_H - 2 * pad, (s) => [{ text: key.sentence, pt: s, bold: true }]);
        const ph = QUOTE_H + textHeight([{ text: key.sentence, pt: qpt, bold: true }], qw) + 2 * pad;
        const bw = W - 40;
        const bpt = fit(range(Math.min(22, qpt - 4), 12), bw, room - ph - 28, (s) => part(rest, s));
        const bh = textHeight(part(rest, bpt), bw);
        const y0 = startY(sp, ph + 28 + bh);
        els.push(shape("roundRect", { x: L, y: y0, w: W, h: ph }, { radius: 18, ...themed(theme, { fill: "tableStripe" }) }, "deco:panel"));
        els.push(shape("rect", { x: L, y: y0, w: 10, h: ph }, themed(theme, { fill: "accent" }), "deco:bar"));
        els.push(...quote(key.sentence, qpt, { x: L + 20 + pad, y: y0 + pad, w: qw, h: ph - 2 * pad }, theme));
        els.push(body(rest, bpt, { x: L + 20, y: y0 + ph + 28, w: bw, h: Math.min(bh, sp.bottom - y0 - ph - 28) }, theme, 0, false));
        return els;
    }
    // side by side: the quote panel on the left, ~40% of the width
    const pw = 480, gap = 48, qw = pw - 20 - 2 * pad;
    const qpt = fit(qSizes, qw, room - QUOTE_H - 2 * pad, (s) => [{ text: key.sentence, pt: s, bold: true }]);
    const bx = L + pw + gap, bw = R - bx;
    const bpt = fit(range(Math.min(22, qpt - 4), 11), bw, room, (s) => part(rest, s));
    const qNeed = QUOTE_H + textHeight([{ text: key.sentence, pt: qpt, bold: true }], qw) + 2 * pad;
    const bNeed = textHeight(part(rest, bpt), bw);
    const ph = Math.min(room, Math.max(qNeed, bNeed, 300));
    const y0 = startY(sp, ph);
    els.push(shape("roundRect", { x: L, y: y0, w: pw, h: ph }, { radius: 18, ...themed(theme, { fill: "tableStripe" }) }, "deco:panel"));
    els.push(shape("rect", { x: L, y: y0, w: 10, h: ph }, themed(theme, { fill: "accent" }), "deco:bar"));
    els.push(...quote(key.sentence, qpt, { x: L + 20 + pad, y: y0 + pad, w: qw, h: ph - 2 * pad }, theme));
    els.push(body(rest, bpt, { x: bx, y: y0, w: bw, h: ph }, theme));
    return els;
}

// The text split in two between sentences, at the point that balances the columns best; a column keeps the
// paragraph breaks it has. Undefined when it cannot be split (one sentence).
export function splitColumns(paragraphs: string[]): [string[], string[]] | undefined {
    const units = paragraphs.flatMap((p, pi) => splitSentences(p).map((s) => ({ s, pi })));
    if (units.length < 2) return undefined;
    const total = units.reduce((n, u) => n + u.s.length + 1, 0);
    let best = 1, bestDiff = Infinity, acc = 0;
    for (let i = 1; i < units.length; i++) {
        acc += units[i - 1].s.length + 1;
        // a break between paragraphs is a better place to split: it counts as 40 characters closer
        const d = Math.abs(total - 2 * acc) - (units[i].pi !== units[i - 1].pi ? 40 : 0);
        if (d < bestDiff) { best = i; bestDiff = d; }
    }
    const join = (us: typeof units) => {
        const out: string[] = [];
        us.forEach((u, i) => { if (i && u.pi === us[i - 1].pi) out[out.length - 1] += ` ${u.s}`; else out.push(u.s); });
        return out;
    };
    return [join(units.slice(0, best)), join(units.slice(best))];
}

// Two cards side by side, each with an accent strip on top and its text led by its own first words in bold.
function twoColumns(cols: [string[], string[]], theme: Theme, sp: Space): SlideElement[] {
    const gap = 32, cw = (W - gap) / 2, pad = 32, strip = 8;
    const tw = cw - 2 * pad;
    const room = sp.bottom - sp.top;
    const pt = Math.min(...cols.map((c) => fit(range(22, 11), tw, room - strip - 2 * pad, (s) => part(c, s))));
    const need = Math.max(...cols.map((c) => textHeight(part(c, pt), tw)));
    const ch = Math.min(room, Math.max(240, need + strip + 2 * pad));
    const y0 = startY(sp, ch);
    const els: SlideElement[] = [];
    cols.forEach((c, i) => {
        const x = L + i * (cw + gap);
        els.push(shape("roundRect", { x, y: y0, w: cw, h: ch }, { radius: 16, ...themed(theme, { fill: "cardFill", borderColor: "cardBorder" }) }, "deco:card"));
        els.push(shape("rect", { x: x + 1, y: y0 + 1, w: cw - 2, h: strip }, themed(theme, { fill: i ? "accent" : "accent2" }), "deco:strip"));
        els.push(body(c, pt, { x: x + pad, y: y0 + strip + pad, w: tw, h: ch - strip - 2 * pad }, theme, leadIn(c[0]), false));
    });
    return els;
}

// The text in a tinted card: an accent bar on its left edge, an icon in a circle, the text beside it.
function highlightCard(info: ParagraphInfo, theme: Theme, sp: Space): SlideElement[] {
    const room = sp.bottom - sp.top;
    const d = 96, pad = 40, cx = L + 12 + pad, tx = cx + d + 40, tw = R - pad - tx;
    const short = joinParas(info.paragraphs).length < 200;
    const pt = fit(short ? range(30, 14) : range(24, 11), tw, room - 2 * pad, (s) => part(info.paragraphs, s));
    const need = textHeight(part(info.paragraphs, pt), tw);
    const ch = Math.min(room, Math.max(d + 2 * pad, need + 2 * pad, short ? 220 : 0));
    const y0 = startY(sp, ch);
    const cy = y0 + (ch - d) / 2, s = d * 0.54;
    const fill: ColorRole = "accent2";
    return [
        shape("roundRect", { x: L, y: y0, w: W, h: ch }, { radius: 18, ...themed(theme, { fill: "tableStripe", borderColor: "cardBorder" }) }, "deco:card"),
        shape("rect", { x: L, y: y0, w: 12, h: ch }, themed(theme, { fill: "accent" }), "deco:bar"),
        shape("ellipse", { x: cx, y: cy, w: d, h: d }, themed(theme, { fill }), "deco:badge"),
        { ...iconElement(paragraphIcon(info.paragraphs.join(" ")), round({ x: cx + (d - s) / 2, y: cy + (d - s) / 2, w: s, h: s }), theme, "onAccent"), slot: "deco:icon" },
        body(info.paragraphs, pt, { x: tx, y: y0 + pad, w: tw, h: ch - 2 * pad }, theme),
    ];
}

// ---------------------------------------------------------------- the redesigned slide

export type ParagraphLayout = "keyPoint" | "twoColumns" | "highlight";
export const PARAGRAPH_NAMES: Record<ParagraphLayout, string> = { keyPoint: "Key point", twoColumns: "Two columns", highlight: "Highlight card" };

function rebuild(slide: Slide, info: ParagraphInfo, layout: ParagraphLayout, made: SlideElement[]): Slide {
    const titleText = info.title ? cleanTitle(info.title.text) : cleanTitle(slide.title ?? "");
    const zTop = Math.max(0, ...info.keep.map((e) => e.z), info.title?.z ?? 0);
    const els: SlideElement[] = [...info.keep];
    if (info.title) {
        const t = info.title;
        const size = t.style.fontSize ?? 30;
        const pt = fit(range(Math.round(size), Math.min(16, Math.round(size))), t.w, t.h + 8, (s) => [{ text: titleText, pt: s, bold: t.style.bold }]);
        els.push({ ...t, ...setPlainText(t, titleText), style: { ...t.style, fontSize: pt } });
    }
    made.forEach((e, i) => els.push({ ...e, z: zTop + 1 + i }));
    return { ...slide, type: "custom", layoutId: `paragraph:${layout}`, title: titleText || slide.title, elements: els };
}

// The redesigns that apply to the slide (empty when it is not a paragraph slide): "Key point" when the text has two
// or more sentences and one suits as a quote (the AI's `keySentence` first, when it is verbatim one of them), "Two
// columns" when the text is long enough to split, "Highlight card" always. Same slide id; type "custom", layoutId
// "paragraph:<layout>".
export function paragraphBeautifyOptions(slide: Slide, theme: Theme, ai?: { keySentence?: string }): { name: string; slide: Slide }[] {
    const info = paragraphOf(slide);
    if (!info) return [];
    const sp: Space = { top: info.top, bottom: info.bottom };
    const total = joinParas(info.paragraphs).length;
    const out: { name: string; slide: Slide }[] = [];
    const key = total >= 100 ? keySentenceOf(info.sentences, ai?.keySentence) : undefined;
    if (key) out.push({ name: PARAGRAPH_NAMES.keyPoint, slide: rebuild(slide, info, "keyPoint", keyPoint(info, key, theme, sp)) });
    const cols = total >= 240 ? splitColumns(info.paragraphs) : undefined;
    if (cols && Math.min(joinParas(cols[0]).length, joinParas(cols[1]).length) >= 60) out.push({ name: PARAGRAPH_NAMES.twoColumns, slide: rebuild(slide, info, "twoColumns", twoColumns(cols, theme, sp)) });
    out.push({ name: PARAGRAPH_NAMES.highlight, slide: rebuild(slide, info, "highlight", highlightCard(info, theme, sp)) });
    return out;
}
