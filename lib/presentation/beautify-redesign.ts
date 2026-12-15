// Beautify for list slides: a slide that is a list of 3-8 short items (one text with a line per item, or several
// text boxes / cards like an imported "goals" slide) is rebuilt as an infographic (infographic-layouts.ts): numbered
// icon cards, a numbered list, steps or a timeline. The officer's words stay: manual numbering ("1.", "2)") is
// dropped (the layout numbers the items), spacing is cleaned, and only the AI may fix obvious typos ("Full fill" ->
// "Fulfil"), checked here (same numbers and names, mostly the same words). Headings (2-4 words) and icons come from
// the AI (`redesign` in the answer of ai.presentation.beautify, feed-reminder-up lib/ai/beautify.ts) or, when the
// server is older or the AI fails, from the item's own first words and a keyword table. The slide keeps its title
// (cleaned), its logo and every locked element.
// Pure: used by the app and the tests.
import { grounded, isFixed, numbersIn } from "./beautify";
import { infographicBody, isIconName, type Infographic, type InfographicItem } from "./infographic-layouts";
import type { IconName } from "./infographic-icons";
import { fitFontSize } from "./layout-variants";
import { newId, SLIDE_H, SLIDE_W, type Rect, type Slide, type SlideElement, type TextElement } from "./model";
import { setPlainText } from "./rich-text";
import { themed, type Theme } from "./themes";

export const MIN_ITEMS = 3, MAX_ITEMS = 8;
const ITEM_CHARS = 240;          // a longer line is a paragraph, not a list item
const L = 64, R = SLIDE_W - 64;

export type RedesignLayout = "grid" | "cards" | "list" | "steps" | "timeline";
export const REDESIGN_NAMES: Record<RedesignLayout, string> = { grid: "Icon grid", cards: "Icon cards", list: "Numbered list", steps: "Steps", timeline: "Timeline" };
export type RedesignItem = { icon: IconName; heading: string; text: string };

// The slide as a list: its items (numbering stripped, spacing cleaned), the title element, an intro line
// ("Goals for 2027:"), the elements that stay (logo, locked, decoration, small pictures), and the space for the
// redesign between `top` and `bottom`.
export type ListInfo = { items: string[]; title?: TextElement; intro?: string; keep: SlideElement[]; top: number; bottom: number };

// ---------------------------------------------------------------- text cleaning

// "1.Search", "2) Motivate", "• 3. Ensure", "৪. ..." -> the text after the marker ("1.5 kg" is not numbering).
export const stripItemMarker = (s: string) => s.replace(/^\s*(?:[•\-*–▪●○■►✓✔]\s*)?(?:\(?(?:\d{1,2}|[০-৯]{1,2})[.)।](?![\d০-৯]))?\s*/, "");
// Spaces only: runs of spaces joined, none before . , ; : ! ? । (" ." -> "."), trimmed. Words are not changed.
export const cleanSpacing = (s: string) => s.replace(/\s+/g, " ").replace(/\s+([.,;:!?।])/g, "$1").trim();
export const cleanItem = (s: string) => cleanSpacing(stripItemMarker(s.replace(/\s*\n\s*/g, " ")));
// A title's spacing and repeated dots ("Continue……" -> "Continue…").
export const cleanTitle = (s: string) => cleanSpacing(s).replace(/(?:…|\.{2,})+/g, "…");

// ---------------------------------------------------------------- finding the list

const area = (r: Rect) => r.w * r.h;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const fullSlide = (e: SlideElement) => e.w >= SLIDE_W * 0.9 && e.h >= SLIDE_H * 0.9;
const isBack = (e: SlideElement) => e.slot === "background" || e.slot === "wash" || fullSlide(e);
const reading = <T extends Rect>(a: T[]) => [...a].sort((p, q) => (Math.abs(p.y - q.y) > 20 ? p.y - q.y : p.x - q.x));
const numbered = (s: string) => /^\s*(?:[•\-*–▪●○■►✓✔]\s*)?\(?(?:\d{1,2}|[০-৯]{1,2})[.)।](?![\d০-৯])/.test(s);

function titleOf(slide: Slide, texts: TextElement[]): TextElement | undefined {
    const t = (slide.title ?? "").trim();
    return reading(texts.filter((e) => e.y < 160 && (e.slot === "title" || (t && e.text.trim() === t) || (e.y < 120 && (e.style.fontSize ?? 18) >= 22))))[0];
}

// The slide's list, or null when it is not one (a paragraph, a table, a chart, a photo, fewer than 3 or more than 8
// items, title / section slides, infographics).
export function listOf(slide: Slide): ListInfo | null {
    if (!["text", "custom"].includes(slide.type) || slide.layoutId.startsWith("infographic")) return null;
    const keep: SlideElement[] = [];
    const texts: TextElement[] = [];
    for (const e of slide.elements) {
        if (isFixed(e) || isBack(e)) { keep.push(e); continue; }
        if (e.kind === "table" || e.kind === "chart") return null;
        if (e.kind === "image") {
            if (area(e) > SLIDE_W * SLIDE_H * 0.05) return null;   // a photo: not a list slide
            keep.push(e);                                           // a small picture (an imported logo) stays
            continue;
        }
        if (e.kind === "text") {
            if (e.aiRole) return null;
            if (e.text.trim()) texts.push(e);
        }
        // other shapes (cards, dots, lines, icons) and decoration are redrawn by the layout
    }
    const title = titleOf(slide, texts);
    const rest = reading(texts.filter((e) => e !== title));
    let items: string[] = [];
    let intro: string | undefined;
    if (rest.length === 1) {
        const lines = rest[0].text.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length > MIN_ITEMS && /:\s*$/.test(lines[0]) && !numbered(lines[0])) intro = cleanSpacing(lines.shift()!);
        // wrapped sentences of one paragraph (most lines start in lower case) are not a list
        if (lines.filter((l) => /^[a-z]/.test(stripItemMarker(l))).length > lines.length / 2) return null;
        items = lines.map(cleanItem);
    } else if (rest.length >= MIN_ITEMS) {
        // several boxes: alike in width (cards of a list) or numbered
        const ws = rest.map((e) => e.w);
        const alike = Math.max(...ws) / Math.max(1, Math.min(...ws)) <= 1.6;
        if (!alike && rest.filter((e) => numbered(e.text)).length < rest.length / 2) return null;
        if (rest.some((e) => e.text.split("\n").filter((l) => l.trim()).length > 3)) return null;
        items = rest.map((e) => cleanItem(e.text));
    }
    items = items.filter(Boolean);
    if (items.length < MIN_ITEMS || items.length > MAX_ITEMS || items.some((t) => t.length > ITEM_CHARS)) return null;

    // the space: under the title, above the slide's bottom margin, clear of what stays (a logo in the header, a band
    // at the bottom); something that stays in the middle of the slide leaves no room
    let top = title ? Math.max(132, Math.round(title.y + title.h + 16)) : 64;
    let bottom = SLIDE_H - 40;
    if (intro) top += 44;
    for (const k of keep) {
        if (isBack(k)) continue;
        const space = { x: L, y: top, w: R - L, h: bottom - top };
        if (!overlaps(k, space)) continue;
        if (k.y + k.h <= top + 90) top = Math.round(k.y + k.h + 12);
        else if (k.y >= bottom - 120) bottom = Math.round(k.y - 12);
        else return null;
    }
    if (bottom - top < 380) return null;
    return { items, title, intro, keep, top, bottom };
}

// ---------------------------------------------------------------- local headings and icons

const STOP = new Set(["and", "to", "the", "of", "for", "with", "in", "on", "at", "a", "an", "my", "our", "by", "from", "all", "every", "under", "over", "into", "is", "are", "be", "or", "new", "more", "each", "their", "your", "his", "her", "its", "this", "that", "us"]);
const trimEnd = (s: string) => s.replace(/[\s.,;:!?।…]+$/, "");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The item's first words (2-4, without a trailing "and" / "to"); a short item (4 words or fewer) is its own heading.
export function localHeading(text: string): string {
    const words = trimEnd(text).split(/\s+/).filter(Boolean);
    if (words.length <= 4) return capital(trimEnd(text));
    let h = words.slice(0, 3);
    while (h.length > 1 && STOP.has(h[h.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ""))) h = h.slice(0, -1);
    if (h.length === 1 && words.length > 1 && !STOP.has(words[1].toLowerCase())) h = words.slice(0, 2);
    return capital(trimEnd(h.join(" ")));
}

// First match wins; checked against the lower-case item. Bangla keywords too.
const KEYWORDS: [RegExp, IconName][] = [
    [/vaccin|টিকা|ভ্যাকসিন/, "syringe"],
    [/medicine|disease|treat|health|doctor|vet\b|ওষুধ|রোগ|চিকিৎসা/, "stethoscope"],
    [/biosecur|safe|protect|জীবনিরাপত্তা|নিরাপদ/, "shield-check"],
    [/clean|disinfect|spray|জীবাণুমুক্ত|পরিষ্কার/, "spray-can"],
    [/temperat|\bheat|\bhot\b|তাপ|গরম/, "thermometer"],
    [/\bcold|winter|শীত/, "snowflake"],
    [/\brain|monsoon|বৃষ্টি|বর্ষা/, "cloud-rain"],
    [/\bwater|পানি/, "droplets"],
    [/ventilat|\bair\b|\bfan\b|বাতাস/, "fan"],
    [/feed|wheat|grain|খাদ্য|ফিড|খাবার/, "wheat"],
    [/\bdoc\b|chick|bird|broiler|layer|বাচ্চা|মুরগি|ব্রয়লার/, "bird"],
    [/\begg|ডিম/, "egg"],
    [/mortalit|risk|problem|loss|death|ঝুঁকি|সমস্যা|মৃত্যু/, "alert-triangle"],
    [/decreas|reduc|lower|কমা/, "trending-down"],
    [/\bsale|\bsell|business|\bgrow|expand|increas|profit|market|বিক্রি|বিক্রয়|ব্যবসা|বাড়া/, "trending-up"],
    [/farmer|customer|people|\bteam|dealer|motivat|relation|খামারি|গ্রাহক|ডিলার/, "users"],
    [/\bshed|\bfarm|house|\bstore|খামার|শেড|গুদাম/, "warehouse"],
    [/visit|deliver|transport|collect|supply|truck|পরিদর্শন|সরবরাহ|ভিজিট/, "truck"],
    [/month|week|daily|day\b|schedule|time|date|calendar|মাস|সপ্তাহ|দিন|সময়/, "calendar"],
    [/report|record|\bplan|\blist|document|\bdata|রিপোর্ট|পরিকল্পনা|তালিকা|হিসাব/, "clipboard-list"],
    [/target|fulfil|full fill|achiev|complet|ensure|goal|লক্ষ্য|অর্জন|পূরণ/, "check-circle"],
    [/train|idea|learn|develop|search|new\b|improv|প্রশিক্ষণ|উন্নয়ন|নতুন/, "lightbulb"],
];
const SPARE: IconName[] = ["check-circle", "lightbulb", "users", "trending-up", "clipboard-list", "calendar", "shield-check", "truck"];

// An icon per item by keyword; an icon already used goes to a later match or a spare one, so the items differ.
export function localIcons(items: string[]): IconName[] {
    const used = new Set<IconName>();
    return items.map((t) => {
        const lower = t.toLowerCase();
        const hits = KEYWORDS.filter(([re]) => re.test(lower)).map(([, n]) => n);
        const pick = hits.find((n) => !used.has(n)) ?? SPARE.find((n) => !used.has(n)) ?? hits[0] ?? "lightbulb";
        used.add(pick);
        return pick;
    });
}

export function localItems(items: string[]): RedesignItem[] {
    const icons = localIcons(items);
    return items.map((text, i) => ({ icon: icons[i], heading: localHeading(text), text }));
}

// ---------------------------------------------------------------- the AI's redesign, checked

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const stems = (s: string) => (s.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? []).map((w) => w.slice(0, 4));
// Most of the item's words are still there (at least half, by their first 4 letters): a copy-edit, not a rewrite.
function lightEdit(src: string, out: string): boolean {
    if (out.length > src.length * 1.25 + 10 || out.length < src.length * 0.6) return false;
    const a = stems(src), b = new Set(stems(out));
    return !a.length || a.filter((w) => b.has(w)).length >= a.length * 0.5;
}
// A heading of 1-6 words taken from the item: no number the item does not have, and at least half of its words in it.
function headingFrom(src: string, h: string): boolean {
    const words = h.split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 6 || /[[\]()]/.test(h)) return false;
    const nums = new Set(numbersIn(src));
    if (numbersIn(h).some((n) => !nums.has(n))) return false;
    const a = new Set(stems(src)), b = stems(h);
    return !b.length || b.filter((w) => a.has(w)).length >= b.length * 0.5;
}

const LAYOUTS: RedesignLayout[] = ["grid", "cards", "list", "steps", "timeline"];

// The AI's `redesign` ({ layout, items: [{ icon, heading, text }] }, one item per list item, same order) over the
// local items: each field is taken only when it passes its check (known icon; heading from the item's words; text
// grounded and a light edit of the item), otherwise the local one stays. `fixed`: items whose wording the AI corrected.
export function sanitizeRedesign(info: ListInfo, raw: unknown): { items: RedesignItem[]; layout?: RedesignLayout; ai: boolean; fixed: number } {
    const local = localItems(info.items);
    const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const list = Array.isArray(x.items) ? x.items : [];
    if (!list.length) return { items: local, ai: false, fixed: 0 };
    let fixed = 0;
    const used = new Set<string>();
    const items = local.map((it, i) => {
        const a = (list[i] && typeof list[i] === "object" ? list[i] : {}) as Record<string, unknown>;
        const icon = str(a.icon, 40);
        const heading = trimEnd(cleanSpacing(stripItemMarker(str(a.heading, 40))));
        const text = cleanItem(str(a.text, 400));
        const out: RedesignItem = { ...it };
        // the AI's icon unless an earlier item has it; then the local one, or a spare one, so the items differ
        out.icon = isIconName(icon) && !used.has(icon) ? icon : !used.has(it.icon) ? it.icon : SPARE.find((n) => !used.has(n)) ?? it.icon;
        used.add(out.icon);
        if (heading && headingFrom(it.text, heading)) out.heading = capital(heading);
        if (text && text !== it.text && grounded(it.text, text) && lightEdit(it.text, text)) { out.text = text; fixed++; }
        return out;
    });
    const layout = LAYOUTS.find((l) => l === x.layout);
    return { items, layout, ai: true, fixed };
}

// ---------------------------------------------------------------- the redesigned slide

// The options shown for `n` items (the first is the default; the AI's pick goes first when it is one of them).
// `short`: some item is only a heading (4 words or fewer): a timeline would show it in its pill over an empty card,
// so the numbered list is offered instead.
export function redesignOptions(n: number, prefer?: RedesignLayout, short = false): RedesignLayout[] {
    const list: RedesignLayout[] = n <= 5 ? ["grid", "steps", short ? "list" : "timeline"] : n === 6 ? ["grid", short ? "cards" : "timeline", "list"] : ["grid", "cards", "list"];
    return prefer && list.includes(prefer) ? [prefer, ...list.filter((l) => l !== prefer)] : list;
}

// An item whose heading is its whole text (a short item): shown as the heading alone.
const headingOnly = (it: RedesignItem) => trimEnd(it.text).toLowerCase() === trimEnd(it.heading).toLowerCase();

function infographicOf(layout: RedesignLayout, title: string, items: InfographicItem[]): Infographic {
    const n = items.length;
    if (layout === "steps") return { layout: "steps", title, items };
    if (layout === "timeline") return { layout: "timeline", title, items };
    if (layout === "list") return { layout: "grid", title, items, columns: 1 };
    if (layout === "cards") return { layout: "grid", title, items, columns: n <= 4 ? n : n <= 6 ? 3 : 4 };
    return { layout: "grid", title, items };
}

// The list slide rebuilt in `layout`: what stays (logo, locked, decoration behind, small pictures), the title with
// its text cleaned, the intro line, then the layout's cards. Same slide id; type "custom", layoutId
// "infographic:<layout>" (an infographic: the text layouts no longer apply to it).
export function redesignSlide(slide: Slide, info: ListInfo, items: RedesignItem[], layout: RedesignLayout, theme: Theme): Slide {
    const its: InfographicItem[] = items.map((it) => ({ heading: it.heading, body: headingOnly(it) ? "" : it.text, icon: it.icon }));
    const titleText = info.title ? cleanTitle(info.title.text) : cleanTitle(slide.title ?? "");
    const g = infographicOf(layout, titleText, its);
    const zTop = Math.max(0, ...info.keep.map((e) => e.z), info.title?.z ?? 0);
    const els: SlideElement[] = [...info.keep];
    if (info.title) {
        const t = info.title;
        const size = t.style.fontSize ?? 30;
        els.push({ ...t, ...setPlainText(t, titleText), style: { ...t.style, fontSize: fitFontSize(titleText, t.w, t.h, size, Math.min(16, size)) } });
    }
    let top = info.top;
    if (info.intro) {
        top -= 44;
        els.push({ id: newId(), kind: "text", text: info.intro, x: L, y: top, w: R - L, h: 34, rotation: 0, z: zTop + 1, style: { fontSize: fitFontSize(info.intro, R - L, 34, 16, 11), bold: true, ...themed(theme, { color: "mutedColor" }) }, slot: "subtitle" });
        top += 44;
    }
    const body = [...infographicBody(g, theme, top, info.bottom)].sort((a, b) => a.z - b.z);
    body.forEach((e, i) => els.push({ ...e, z: zTop + 2 + i }));
    return { ...slide, type: "custom", layoutId: `infographic:${g.layout}`, title: titleText || slide.title, elements: els };
}

export type RedesignOption = { key: RedesignLayout; label: string; slide: Slide };

// Beautify of a list slide: the AI's redesign (or the local one) in each layout offered, the AI's pick first.
// `note`: what changed, for the review card.
export function beautifyList(slide: Slide, info: ListInfo, rawRedesign: unknown, theme: Theme): { options: RedesignOption[]; ai: boolean; fixed: number; note: string } {
    const r = sanitizeRedesign(info, rawRedesign);
    const options = redesignOptions(r.items.length, r.layout, r.items.some(headingOnly)).map((key) => ({ key, label: REDESIGN_NAMES[key], slide: redesignSlide(slide, info, r.items, key, theme) }));
    const parts = [`Redesigned as ${r.items.length} numbered cards with icons`, r.ai ? "AI headings and icons" : "headings from your words"];
    if (r.fixed) parts.push(`wording fixed in ${r.fixed} item${r.fixed > 1 ? "s" : ""}`);
    parts.push("pick a style above");
    return { options, ai: r.ai, fixed: r.fixed, note: parts.join(" · ") };
}
