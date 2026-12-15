// Beautify a slide: a rule-based tidy (no AI) plus small design actions an AI picks (`ai.presentation.beautify`,
// feed-reminder-up). The AI never edits the slide itself: it returns actions, which are checked here again and
// applied on the phone. Order: tidy -> actions -> tidy. Numbers and names never change (shortened text must keep
// them), locked elements and the logo never move, everything stays an ordinary editable element.
// Pure: used by the app, the tests and the PowerPoint fixture.
import { coverCrop } from "./images";
import { iconElement, isIconName } from "./infographic-layouts";
import { HEADER_TITLE, LOGO_URI } from "./layouts";
import { applyLayout, currentLayout, fitFontSize, isTextLike, layoutVariants } from "./layout-variants";
import { newId, SLIDE_H, SLIDE_W, slideBackground, type ChartElement, type ChartType, type ImageElement, type Rect, type ShapeElement, type Slide, type SlideElement, type SlideType, type TextElement } from "./model";
import { runsOf, setPlainText, styleRange } from "./rich-text";
import { STD_ASSETS } from "./std-assets";
import { contrastRatio, roleColor, themed, washAlpha, type ColorRole, type Theme } from "./themes";

export const GRID = 16;
const SNAP_TO_FIXED = 8;          // an edge this close to a locked element's edge lines up with it instead of the grid
const MAX_ACTIONS = 6;
// Characters of each text the AI sees. A server that says it read more (`textCap` in its answer) lets longer texts be
// rewritten; older servers read 300.
export const TEXT_CAP = 600;
export const OLD_SERVER_TEXT_CAP = 300;

// ---------------------------------------------------------------- payload for the AI

// Matches the backend's input schema (feed-reminder-up lib/ai/beautify.ts beautifySlideSchema).
export type BeautifyElement = {
    id: string; kind: SlideElement["kind"]; x: number; y: number; w: number; h: number;
    role?: string; text?: string; rows?: number; cols?: number; chartType?: ChartType; series?: number; categories?: number; shape?: string; locked?: boolean;
};
// list: the slide's list items (beautify-redesign.ts listOf) when it is a list slide; the server then also answers a
// `redesign` (headings, icons, light copy-edits). sentences: a paragraph slide's sentences (beautify-paragraph.ts); the
// server then also answers `keySentence` (one of them, verbatim). Older servers ignore both.
export type BeautifyInput = { type: SlideType; layout?: string; variants: string[]; width: number; height: number; elements: BeautifyElement[]; list?: string[]; sentences?: string[] };
export const MAX_SENTENCES = 12, SENTENCE_CHARS = 240;

export const isLogo = (e: SlideElement) => e.kind === "image" && (e.uri === LOGO_URI || e.uri === STD_ASSETS.groupLogo);
const isDeco = (e: SlideElement) => !!e.slot?.startsWith("deco:") || e.slot === "background" || e.slot === "wash";
// Never moved, resized or restyled.
export const isFixed = (e: SlideElement) => !!e.locked || isLogo(e);

// The slide as the AI sees it: element kinds, rounded rects, text (300 characters each), table sizes, chart types and
// the layout variants it may pick. Decoration, icons and the logo are left out. `list`: the list items of a list slide;
// `sentences`: the sentences of a paragraph slide (only those that could be a key point: 25-240 characters, max 12).
export function beautifyInput(slide: Slide, list?: string[], sentences?: string[]): BeautifyInput {
    const keyable = (sentences ?? []).filter((t) => t.length >= 25 && t.length <= SENTENCE_CHARS).slice(0, MAX_SENTENCES);
    const elements: BeautifyElement[] = [];
    for (const e of slide.elements) {
        if (isLogo(e) || isDeco(e) || (e.kind === "shape" && (e.shape === "icon" || e.shape === "line"))) continue;
        const b: BeautifyElement = { id: e.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.w), h: Math.round(e.h) };
        if (e.slot) b.role = e.slot.slice(0, 30);
        if (e.locked) b.locked = true;
        if (e.kind === "text") b.text = e.text.slice(0, TEXT_CAP);   // an older server keeps the first 300
        if (e.kind === "table") { b.rows = e.rows.length; b.cols = Math.max(0, ...e.rows.map((r) => r.length)); }
        if (e.kind === "chart") { b.chartType = e.chartType; b.series = e.series.length; b.categories = e.categories.length; }
        if (e.kind === "shape") b.shape = e.shape;
        elements.push(b);
        if (elements.length >= 40) break;
    }
    return {
        type: slide.type,
        layout: (currentLayout(slide)?.id ?? slide.layoutId).slice(0, 40),
        variants: layoutVariants(slide).map((v) => v.id).slice(0, 12),
        width: SLIDE_W, height: SLIDE_H,
        elements,
        ...(list?.length ? { list: list.map((t) => t.slice(0, 300)) } : {}),
        ...(keyable.length >= 2 ? { sentences: keyable } : {}),
    };
}

// ---------------------------------------------------------------- geometry

const right = (r: Rect) => r.x + r.w;
const bottom = (r: Rect) => r.y + r.h;
const overlaps = (a: Rect, b: Rect) => a.x < right(b) - 0.5 && b.x < right(a) - 0.5 && a.y < bottom(b) - 0.5 && b.y < bottom(a) - 0.5;
const contains = (outer: Rect, inner: Rect) => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && right(inner) <= right(outer) + 1 && bottom(inner) <= bottom(outer) + 1;
const snap = (v: number) => Math.round(v / GRID) * GRID;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Elements tidy may move: not fixed, not decoration, not rotated, not covering the whole slide.
const movable = (e: SlideElement) => !isFixed(e) && !isDeco(e) && !e.rotation && !(e.w >= SLIDE_W * 0.9 && e.h >= SLIDE_H * 0.9);

// The header title of a content slide: the text equal to the slide title (or slot "title") near the top.
function headerTitle(slide: Slide): TextElement | undefined {
    if (slide.type === "title" || slide.type === "section") return undefined;
    return slide.elements.find((e): e is TextElement => e.kind === "text" && (e.slot === "title" || e.text === slide.title) && e.y < 120 && e.h <= 110 && e.w >= 600);
}

// Each movable element and the elements inside it (a card and its text, a badge and its icon). Children move with
// their parent; only parents ("top") are snapped, spaced and checked for overlaps.
function families(els: SlideElement[]): { top: SlideElement[]; kids: Map<string, SlideElement[]> } {
    const mov = els.filter(movable);
    const parent = new Map<string, string>();
    for (const e of mov) {
        // the smallest other element containing it
        const host = mov.filter((o) => o.id !== e.id && contains(o, e) && o.w * o.h > e.w * e.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
        if (host) parent.set(e.id, host.id);
    }
    const rootOf = (id: string): string => {
        let cur = id;
        for (let i = 0; i < 10 && parent.has(cur); i++) cur = parent.get(cur)!;
        return cur;
    };
    const kids = new Map<string, SlideElement[]>();
    const top: SlideElement[] = [];
    for (const e of mov) {
        const root = rootOf(e.id);
        if (root === e.id) top.push(e);
        else kids.set(root, [...(kids.get(root) ?? []), e]);
    }
    return { top, kids };
}

// ---------------------------------------------------------------- tidy

type Box = Rect & { id: string };

// The rule-based tidy:
// - empty text boxes (no fill) are removed;
// - the header title of a content slide sits where the theme's templates put it;
// - content slides (not designed "custom" slides): edges line up on the 16-unit grid, or with a locked element's edge
//   (the logo) when that is closer; a move that would make two elements overlap that did not overlap is undone;
//   three or more siblings in a column (or a row) get equal gaps;
// - everything is inside the slide; text sizes fit their boxes; a table's height is a whole number of equal rows.
// Locked elements and the logo are never touched.
export function tidySlide(slide: Slide): Slide {
    let els = slide.elements.filter((e) => !(e.kind === "text" && !e.text.trim() && !e.style.fill && !isFixed(e) && !e.aiRole));
    const before = new Map(els.map((e) => [e.id, { x: e.x, y: e.y, w: e.w, h: e.h }]));
    const pos = new Map<string, Rect>(els.map((e) => [e.id, { x: e.x, y: e.y, w: e.w, h: e.h }]));
    const { top, kids } = families(els);
    const title = headerTitle(slide);
    const fixed = els.filter((e) => isFixed(e) && !isDeco(e));   // locked wash bands are not alignment guides

    // move a family by (dx, dy); its parent may also be resized (w, h)
    const place = (e: SlideElement, r: Rect) => {
        const old = pos.get(e.id)!;
        const dx = r.x - old.x, dy = r.y - old.y;
        pos.set(e.id, r);
        for (const k of kids.get(e.id) ?? []) {
            const kr = pos.get(k.id)!;
            pos.set(k.id, { ...kr, x: kr.x + dx, y: kr.y + dy });
        }
    };

    // header title position
    if (title && movable(title)) {
        const t = pos.get(title.id)!;
        const logo = fixed.find((f) => f.y < HEADER_TITLE.y + HEADER_TITLE.h && right(f) > HEADER_TITLE.x + HEADER_TITLE.w - 40);
        const w = logo ? Math.min(t.w, logo.x - 16 - HEADER_TITLE.x) : t.w;
        place(title, { x: HEADER_TITLE.x, y: HEADER_TITLE.y, w: Math.max(200, w), h: t.h });
    }

    const designed = slide.type === "custom";
    if (!designed) {
        const edgeX = fixed.flatMap((f) => [f.x, right(f)]), edgeY = fixed.flatMap((f) => [f.y, bottom(f)]);
        const to = (v: number, edges: number[]) => {
            const near = edges.filter((x) => Math.abs(x - v) <= SNAP_TO_FIXED).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
            return near ?? snap(v);
        };
        for (const e of top) {
            if (e.id === title?.id) continue;
            const r = pos.get(e.id)!;
            const x = to(r.x, edgeX), y = to(r.y, edgeY);
            // images keep their size (and so their crop); others line their right edge up too
            const w = e.kind === "image" ? r.w : Math.max(GRID * 2, to(r.x + r.w, edgeX) - x);
            const h = e.kind === "image" || e.kind === "table" ? r.h : Math.max(GRID * 2, to(r.y + r.h, edgeY) - y);
            place(e, { x, y, w, h });
        }
        equalGaps(top.filter((e) => e.id !== title?.id), pos, place);
    }

    // inside the slide (whole families)
    for (const e of top) {
        const r = pos.get(e.id)!;
        const w = Math.min(r.w, SLIDE_W), h = Math.min(r.h, SLIDE_H);
        place(e, { x: clamp(r.x, 0, SLIDE_W - w), y: clamp(r.y, 0, SLIDE_H - h), w, h });
    }

    // undo moves that create a new overlap (largest first, so the main content keeps its tidy place)
    const boxes = (): Box[] => top.map((e) => ({ id: e.id, ...pos.get(e.id)! }));
    const was = (a: string, b: string) => overlaps(before.get(a)!, before.get(b)!);
    for (let pass = 0; pass < 3; pass++) {
        let undone = false;
        const list = boxes();
        const others = [...list, ...fixed.map((f) => ({ id: f.id, x: f.x, y: f.y, w: f.w, h: f.h }))];
        for (const b of [...list].sort((p, q) => p.w * p.h - q.w * q.h)) {
            const clash = others.some((o) => o.id !== b.id && overlaps(b, pos.get(o.id) ?? o) && !was(b.id, o.id));
            if (!clash) continue;
            const e = top.find((x) => x.id === b.id)!;
            const old = before.get(b.id)!;
            if (pos.get(b.id)!.x === old.x && pos.get(b.id)!.y === old.y && pos.get(b.id)!.w === old.w && pos.get(b.id)!.h === old.h) continue;
            place(e, { ...old });
            undone = true;
        }
        if (!undone) break;
    }

    els = els.map((e) => {
        const r = pos.get(e.id);
        if (!r || !movable(e)) return e;
        const next = { ...e, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) } as SlideElement;
        if (next.kind === "text" && next.text.trim()) {
            const size = next.style.fontSize ?? 18;
            const fit = fitFontSize(next.text, next.w, next.h, size, Math.min(10, size));
            if (fit !== size) return { ...next, style: { ...next.style, fontSize: fit } };
        }
        if (next.kind === "table" && next.rows.length) {
            const n = next.rows.length;
            const rowH = Math.max(1, Math.round(next.h / n));
            const h = Math.min(rowH * n, SLIDE_H - next.y);
            return { ...next, h };
        }
        return next;
    });
    return { ...slide, elements: els };
}

// Three or more siblings in one column (same left edge and width, one under the other) are spaced evenly between the
// first and the last; the same across for a row (same top and height).
function equalGaps(top: SlideElement[], pos: Map<string, Rect>, place: (e: SlideElement, r: Rect) => void) {
    const byId = new Map(top.map((e) => [e.id, e]));
    const groups = (key: (r: Rect) => string) => {
        const m = new Map<string, (Rect & { id: string })[]>();
        for (const e of top) {
            const r = pos.get(e.id)!;
            const k = key(r);
            m.set(k, [...(m.get(k) ?? []), { id: e.id, ...r }]);
        }
        return [...m.values()].filter((g) => g.length >= 3);
    };
    for (const g of groups((r) => `${Math.round(r.x / 4)}:${Math.round(r.w / 4)}`)) {
        g.sort((a, b) => a.y - b.y);
        if (g.some((r, i) => i > 0 && r.y < bottom(g[i - 1]))) continue;   // overlapping: not a column
        const span = bottom(g[g.length - 1]) - g[0].y;
        const gap = (span - g.reduce((n, r) => n + r.h, 0)) / (g.length - 1);
        if (gap < 0) continue;
        let y = g[0].y;
        for (const r of g) { place(byId.get(r.id)!, { x: r.x, y: Math.round(y), w: r.w, h: r.h }); y += r.h + gap; }
    }
    for (const g of groups((r) => `${Math.round(r.y / 4)}:${Math.round(r.h / 4)}`)) {
        g.sort((a, b) => a.x - b.x);
        if (g.some((r, i) => i > 0 && r.x < right(g[i - 1]))) continue;
        const span = right(g[g.length - 1]) - g[0].x;
        const gap = (span - g.reduce((n, r) => n + r.w, 0)) / (g.length - 1);
        if (gap < 0) continue;
        let x = g[0].x;
        for (const r of g) { place(byId.get(r.id)!, { x: Math.round(x), y: r.y, w: r.w, h: r.h }); x += r.w + gap; }
    }
}

// ---------------------------------------------------------------- actions

export type BeautifyAction =
    | { type: "layout"; variant: string }
    | { type: "emphasize"; elementId: string; words: string[] }
    | { type: "shorten"; elementId: string; text: string }
    | { type: "bullets"; elementId: string; items: string[] }
    | { type: "chartType"; elementId: string; chartType: ChartType }
    | { type: "icon"; elementId: string; icon: string }
    | { type: "card"; elementId: string };

// Numbers in a text ("1,200", "4.5", "96%" -> "1200", "4.5", "96"), Bangla digits read as Latin.
export function numbersIn(text: string): string[] {
    const latin = text.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
    return [...latin.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, "").replace(/\.0+$/, ""));
}
// Names: words written in capitals (farm names "MAIMUNA POULTRY") and capitalised words inside a sentence.
function namesIn(text: string): string[] {
    const out = new Set<string>();
    for (const m of text.matchAll(/\b[A-Z][A-Z]{2,}\b/g)) out.add(m[0]);
    for (const m of text.matchAll(/[^.!?:\n•]\s+([A-Z][a-z]{2,})/g)) out.add(m[1]);
    return [...out];
}
// List numbering at the start of a line ("1. ", "2) ") is layout, not a fact: bullets may drop it.
export const stripListNumbers = (text: string) => text.replace(/^(\s*)\d{1,2}[.)](?=\s)/gm, "$1");
// "January:" / "Problem:" at the start of a line: a label that a rewrite must keep.
const labelsIn = (text: string) => [...text.matchAll(/^\s*(?:[•\-*]\s*)?(?:\d{1,2}[.)]\s*)?([^\n:]{2,30}):/gm)].map((m) => m[1].trim().toLowerCase());
// A bracketed placeholder the AI made up ("(issue)", "[farm name]"): no digit, and a word the old text does not have
// (as the server checks; "(target 40000)" from "target of 40000" is fine).
function madeUpBrackets(oldText: string, newText: string): boolean {
    const lower = oldText.toLowerCase();
    return [...newText.matchAll(/[([]([^)\]]{1,30})[)\]]/g)].some((m) => !/\d/.test(m[1]) && !oldText.includes(m[0]) && m[1].split(/\s+/).some((w) => w && !lower.includes(w.toLowerCase())));
}
// New wording keeps every number, name and line label of the old one, adds no number and no bracketed placeholder of
// its own (as the server checks). List numbering is not counted.
export function grounded(oldText: string, newText: string): boolean {
    if (madeUpBrackets(oldText, newText)) return false;
    const lower = newText.toLowerCase();
    if (!labelsIn(oldText).every((l) => lower.includes(l))) return false;
    oldText = stripListNumbers(oldText);
    newText = stripListNumbers(newText);
    const was = new Set(numbersIn(oldText)), now = new Set(numbersIn(newText));
    for (const n of was) if (!now.has(n)) return false;
    for (const n of now) if (!was.has(n)) return false;
    return namesIn(oldText).every((n) => lower.includes(n.toLowerCase()));
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const CHART_TYPES: ChartType[] = ["bar", "line"];

// The AI's actions, checked against the slide: known types only, existing unlocked elements of the right kind,
// a listed layout variant, words that are in the text, grounded rewrites, known icons. At most one action of a
// type per element, one layout, six in all (the server's caps). Everything else is dropped.
export function sanitizeActions(slide: Slide, raw: unknown, textCap = OLD_SERVER_TEXT_CAP): BeautifyAction[] {
    const list = Array.isArray(raw) ? raw : [];
    const variants = new Set(layoutVariants(slide).map((v) => v.id));
    const title = headerTitle(slide);
    const byId = new Map(slide.elements.map((e) => [e.id, e]));
    const out: BeautifyAction[] = [];
    const seen = new Set<string>();
    const textOf = (id: unknown): TextElement | undefined => {
        const e = typeof id === "string" ? byId.get(id) : undefined;
        return e && e.kind === "text" && !isFixed(e) && !e.aiRole ? e : undefined;
    };
    for (const a of list) {
        if (out.length >= MAX_ACTIONS) break;
        const x = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
        const type = x.type;
        const key = `${String(type)}:${String(x.elementId ?? "")}`;
        if (seen.has(key)) continue;
        let ok: BeautifyAction | null = null;
        if (type === "layout") {
            const v = str(x.variant, 40);
            if (variants.has(v) && v !== currentLayout(slide)?.id) ok = { type, variant: v };
        } else if (type === "emphasize") {
            const el = textOf(x.elementId);
            const words = (Array.isArray(x.words) ? x.words : []).map((w) => str(w, 40)).filter((w) => w.length >= 2).slice(0, 3);
            const found = el ? words.filter((w) => el.text.toLowerCase().includes(w.toLowerCase())) : [];
            if (el && found.length) ok = { type, elementId: el.id, words: found };
        } else if (type === "shorten") {
            const el = textOf(x.elementId);
            const text = str(x.text, 3000);
            // the AI saw only the first `textCap` characters: a longer text is not rewritten (its end would be lost)
            if (el && text && el.text.length <= textCap && text.length < el.text.trim().length && grounded(el.text, text)) ok = { type, elementId: el.id, text };
        } else if (type === "bullets") {
            const el = textOf(x.elementId);
            const items = (Array.isArray(x.items) ? x.items : []).map((i) => str(i, 200).replace(/^\s*(?:[•\-*–]|\d{1,2}[.)])\s*/, "")).filter(Boolean).slice(0, 8);
            if (el && el.id !== title?.id && el.text.length <= textCap && items.length >= 2 && grounded(el.text, items.join("\n"))) ok = { type, elementId: el.id, items };
        } else if (type === "chartType") {
            const e = typeof x.elementId === "string" ? byId.get(x.elementId) : undefined;
            const ct = x.chartType as ChartType;
            if (e && e.kind === "chart" && !isFixed(e) && e.chartType !== "barTarget" && CHART_TYPES.includes(ct) && ct !== e.chartType) ok = { type, elementId: e.id, chartType: ct };
        } else if (type === "icon") {
            const el = textOf(x.elementId);
            const icon = str(x.icon, 40);
            if (el && el.id !== title?.id && isIconName(icon) && el.w >= 240 && !el.style.fill) ok = { type, elementId: el.id, icon };
        } else if (type === "card") {
            const el = textOf(x.elementId);
            const inCard = el && slide.elements.some((o) => o.kind === "shape" && o.shape !== "icon" && o.id !== el.id && contains(o, el));
            if (el && el.id !== title?.id && !el.style.fill && !inCard && el.w >= 160 && el.h >= 48) ok = { type, elementId: el.id };
        }
        if (!ok) continue;
        if (ok.type === "layout") { if (out.some((o) => o.type === "layout")) continue; }
        // one rewrite per element: shorten and bullets both replace the text
        if ((ok.type === "shorten" || ok.type === "bullets") && out.some((o) => (o.type === "shorten" || o.type === "bullets") && o.elementId === (ok as { elementId: string }).elementId)) continue;
        seen.add(key);
        out.push(ok);
    }
    return out;
}

// The text colour for emphasis: the theme accent that reads best on the slide's background.
function emphasisRole(slide: Slide, theme: Theme): ColorRole {
    const bg = slideBackground(slide, theme);
    const dark = slide.type === "title" || slide.type === "section";
    const options: ColorRole[] = dark ? ["accent", "onTitleMuted"] : ["accent2", "accent"];
    return options.sort((a, b) => contrastRatio(roleColor(theme, b)!, bg) - contrastRatio(roleColor(theme, a)!, bg))[0];
}

const fitText = (e: TextElement): TextElement => {
    const size = e.style.fontSize ?? 18;
    const fit = fitFontSize(e.text, e.w, e.h, size, Math.min(10, size));
    return fit === size ? e : { ...e, style: { ...e.style, fontSize: fit } };
};

const ORDER: BeautifyAction["type"][] = ["layout", "shorten", "bullets", "emphasize", "chartType", "card", "icon"];

// One action on the slide (assumed checked by sanitizeActions). An element that is gone leaves the slide unchanged.
export function applyBeautifyAction(slide: Slide, a: BeautifyAction, theme: Theme): Slide {
    if (a.type === "layout") return applyLayout(slide, a.variant, theme);
    const el = slide.elements.find((e) => e.id === a.elementId);
    if (!el || isFixed(el)) return slide;
    const swap = (next: SlideElement[]) => ({ ...slide, elements: slide.elements.flatMap((e) => (e.id === el.id ? next : [e])) });
    if (a.type === "chartType") return el.kind === "chart" ? swap([{ ...el, chartType: a.chartType } as ChartElement]) : slide;
    if (el.kind !== "text") return slide;
    if (a.type === "shorten") return swap([fitText({ ...el, ...setPlainText(el, a.text) })]);
    if (a.type === "bullets") return swap([fitText({ ...el, ...setPlainText(el, a.items.map((i) => `• ${i}`).join("\n")), style: { ...el.style, bullets: false } })]);
    if (a.type === "emphasize") {
        const role = emphasisRole(slide, theme);
        const c = roleColor(theme, role)!;
        let runs = runsOf(el);
        const lower = el.text.toLowerCase();
        for (const w of a.words) {
            const lw = w.toLowerCase();
            for (let i = lower.indexOf(lw); i >= 0; i = lower.indexOf(lw, i + lw.length)) runs = styleRange(runs, i, i + lw.length, { b: true, c });
        }
        runs = runs.map((r) => (r.c === c && r.b && !r.cr ? { ...r, cr: role } : r));
        return swap([{ ...el, runs }]);
    }
    if (a.type === "card") {
        const pad = 14;
        const card: ShapeElement = { id: newId(), kind: "shape", shape: "roundRect", x: el.x, y: el.y, w: el.w, h: el.h, rotation: 0, z: el.z - 0.5, style: { radius: 16, ...themed(theme, { fill: "tableStripe", borderColor: "cardBorder" }) }, slot: "card" };
        return swap([card, fitText({ ...el, x: el.x + pad, y: el.y + pad / 2, w: el.w - 2 * pad, h: el.h - pad })]);
    }
    if (a.type === "icon") {
        const size = Math.round(clamp(Math.min(el.h - 8, (el.style.fontSize ?? 18) * 2.4), 28, 56));
        const icon = { ...iconElement(a.icon, { x: el.x, y: el.y + 6, w: size, h: size }, theme, "accent2"), z: el.z };
        const shift = size + 14;
        return swap([icon, fitText({ ...el, x: el.x + shift, w: el.w - shift })]);
    }
    return slide;
}

// Moves smaller than this (grid snapping) are not something the officer sees.
const VISIBLE_MOVE = 12;
// Does `after` look different from `before`: an element added or removed, moved or resized by VISIBLE_MOVE units or
// more, or its text, formatting, style or chart type changed.
export function visiblyChanged(before: Slide, after: Slide): boolean {
    if (before.layoutId !== after.layoutId || before.elements.length !== after.elements.length) return true;
    const old = new Map(before.elements.map((e) => [e.id, e]));
    return after.elements.some((e) => {
        const o = old.get(e.id);
        if (!o) return true;
        if (Math.max(Math.abs(e.x - o.x), Math.abs(e.y - o.y), Math.abs(e.w - o.w), Math.abs(e.h - o.h)) >= VISIBLE_MOVE) return true;
        const { x: _x, y: _y, w: _w, h: _h, style: s1, ...a } = e as SlideElement & Record<string, unknown>;
        const { x: _x2, y: _y2, w: _w2, h: _h2, style: s2, ...b } = o as SlideElement & Record<string, unknown>;
        const { fontSize: f1, ...st1 } = s1, { fontSize: f2, ...st2 } = s2;
        return JSON.stringify(a) !== JSON.stringify(b) || JSON.stringify(st1) !== JSON.stringify(st2) || Math.abs((f1 ?? 0) - (f2 ?? 0)) >= 2;
    });
}

// tidy -> checked actions (in a fixed order) -> tidy. A text slide still in the plain Classic layout that the AI gave
// no layout gets the Card layout, so Beautify always shows on it. `textCap`: how much of each text the server read
// (its answer's textCap; older servers 300). `changed`: whether the result looks different at all (the review then
// says "already looks good" instead of showing two identical slides).
export function beautifySlide(slide: Slide, rawActions: unknown, theme: Theme, textCap = OLD_SERVER_TEXT_CAP): { slide: Slide; actions: BeautifyAction[]; changed: boolean } {
    const tidy = tidySlide(slide);
    const actions = sanitizeActions(tidy, rawActions, textCap);
    const variants = layoutVariants(tidy);
    if (isTextLike(tidy) && !actions.some((a) => a.type === "layout") && currentLayout(tidy)?.id === "text" && variants.some((v) => v.id === "textCard")) {
        actions.push({ type: "layout", variant: "textCard" });
    }
    actions.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
    const done = tidySlide(actions.reduce((s, a) => applyBeautifyAction(s, a, theme), tidy));
    return { slide: done, actions, changed: visiblyChanged(slide, done) };
}

// What changed, in a few words for the review card ("Tidied; layout: Chart left; 2 words emphasised").
export function describeActions(actions: BeautifyAction[], layoutName: (id: string) => string): string {
    const parts = ["Tidied alignment and spacing"];
    for (const a of actions) {
        if (a.type === "layout") parts.push(`layout: ${layoutName(a.variant)}`);
        else if (a.type === "emphasize") parts.push(`highlighted ${a.words.length} word${a.words.length > 1 ? "s" : ""}`);
        else if (a.type === "shorten") parts.push("shorter text");
        else if (a.type === "bullets") parts.push("bullet points");
        else if (a.type === "chartType") parts.push(`${a.chartType} chart`);
        else if (a.type === "icon") parts.push("icon");
        else if (a.type === "card") parts.push("card");
    }
    return parts.join(" · ");
}

// ---------------------------------------------------------------- background picture

// Title and section slides can get a picture behind everything. Its wash (the title background colour) is strong
// only where the slide's text is and fades out beside it, so the picture shows clearly next to the text: a single
// full-slide wash strong enough for the text (as before, 78%) left the picture all but invisible. The text area's
// wash is the lightest that keeps the text readable over a mid-tone photo (themes.ts washAlpha); outside it the
// wash steps down to WASH_LIGHT. The bands are locked decoration (slot "wash"). A picture added earlier is replaced.
export const canHaveBackground = (s: Pick<Slide, "type">) => s.type === "title" || s.type === "section";
const WASH_LIGHT = 0x26;
const FADE_BANDS = 24, FADE_W = 16;   // small steps read as a smooth fade
const PT_UNITS = SLIDE_H / 540;
// Left and right edge of the text actually written in a box (one line per paragraph, ~0.55 em per character).
function textExtent(e: TextElement): { l: number; r: number } {
    const size = (e.style.fontSize ?? 18) * PT_UNITS;
    const longest = Math.max(0, ...e.text.split("\n").map((l) => l.trim().length));
    const cw = Math.min(e.w, longest * size * 0.55 + 12);
    const l = e.style.align === "center" ? e.x + (e.w - cw) / 2 : e.style.align === "right" ? e.x + e.w - cw : e.x;
    return { l, r: l + cw };
}
// The wash bands over a background picture: the text area at `alpha` (hex byte), fading to WASH_LIGHT at both sides.
export function washBands(slide: Slide, theme: Theme, alpha: number, z: number): ShapeElement[] {
    const texts = slide.elements.filter((e): e is TextElement => e.kind === "text" && !!e.text.trim());
    const ext = texts.map(textExtent);
    // whole units; a margin too narrow for a fade (under 120 units) joins the text area
    const fadeMin = 120;
    let L = ext.length ? Math.round(clamp(Math.min(...ext.map((x) => x.l)) - 40, 0, SLIDE_W)) : 0;
    let Rr = ext.length ? Math.round(clamp(Math.max(...ext.map((x) => x.r)) + 40, L, SLIDE_W)) : SLIDE_W;
    if (L < fadeMin) L = 0;
    if (SLIDE_W - Rr < fadeMin) Rr = SLIDE_W;
    const hex = (a: number) => Math.round(a).toString(16).toUpperCase().padStart(2, "0");
    const band = (x0: number, x1: number, a: number): ShapeElement => ({
        id: newId(), kind: "shape", shape: "rect", x: x0, y: 0, w: x1 - x0, h: SLIDE_H, rotation: 0, z, locked: true,
        style: themed(theme, { fill: `titleBackground@${hex(a)}` as ColorRole }), slot: "wash",
    });
    const out: ShapeElement[] = [band(L, Rr, alpha)];
    // fade out to the right, then to the left: bands of whole units that meet exactly, then the light wash
    for (const side of [1, -1] as const) {
        const room = side > 0 ? SLIDE_W - Rr : L;
        if (room <= 0) continue;
        const n = Math.min(FADE_BANDS, Math.floor(room / FADE_W));
        let edge = side > 0 ? Rr : L;
        for (let k = 1; k <= n; k++) {
            const a = alpha - ((alpha - WASH_LIGHT) * k) / n;
            const next = edge + side * FADE_W;
            out.push(side > 0 ? band(edge, next, a) : band(next, edge, a));
            edge = next;
        }
        if (side > 0 && edge < SLIDE_W) out.push(band(edge, SLIDE_W, WASH_LIGHT));
        if (side < 0 && edge > 0) out.push(band(0, edge, WASH_LIGHT));
    }
    return out.filter((b) => b.w > 0);
}
export function withBackground(slide: Slide, photo: { uri: string; naturalW: number; naturalH: number }, theme: Theme): Slide {
    const rest = slide.elements.filter((e) => e.slot !== "background" && e.slot !== "wash");
    const z = Math.min(0, ...rest.map((e) => e.z));
    const box = { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H };
    const img: ImageElement = { id: newId(), kind: "image", uri: photo.uri, naturalW: photo.naturalW, naturalH: photo.naturalH, crop: coverCrop(photo.naturalW, photo.naturalH, box), flipH: false, flipV: false, ...box, rotation: 0, z: z - 2, style: {}, slot: "background" };
    const textColors = [...new Set(rest.flatMap((e) => (e.kind === "text" && e.text.trim() ? [e.style.color ?? theme.onTitle, ...(e.runs ?? []).flatMap((r) => (r.c ? [r.c] : []))] : [])))];
    const alpha = washAlpha(theme.titleBackground, textColors.length ? textColors : [theme.onTitle]);
    return { ...slide, elements: [img, ...washBands({ ...slide, elements: rest }, theme, alpha, z - 1), ...rest] };
}

// A short picture prompt for a title / section slide.
export const backgroundPrompt = (slide: Slide) =>
    `${(slide.title ?? "Poultry farming").slice(0, 120)}: a calm broiler poultry farm scene in Bangladesh, soft light, no text, no letters, no signs`;
