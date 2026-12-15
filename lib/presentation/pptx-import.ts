// .pptx -> Deck. Pure TypeScript (JSZip + fast-xml-parser): no Node or Expo APIs, so it runs on Hermes and in
// tsx tests. Pictures are handed to an injected `saveMedia` (the app writes them into the photos folder).
// Works slide by slide and yields between slides so weak phones stay responsive.
import JSZip from "jszip";
import { newId, SLIDE_H, SLIDE_W, type ChartElement, type ChartSeries, type ChartType, type Crop, type Deck, type ElementStyle, type ImageElement, type ShapeElement, type Slide, type SlideElement, type TableElement, type TableMerge, type TextElement, type TextRun } from "./model";
import { compactRuns } from "./rich-text";
import { cleanMerges } from "./table-merge";
import { templateTitles } from "./templates";
import { child, children, find, findAll, num, parseXml, path, type XNode } from "./xml";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;   // the whole file is held in memory as base64 while importing
export const MAX_MEDIA_BYTES = 20 * 1024 * 1024;

export type MediaInput = { path: string; ext: string; base64: string; width: number; height: number };
export type SavedMedia = { uri: string; naturalW: number; naturalH: number };
export type SaveMedia = (m: MediaInput) => Promise<SavedMedia>;
export type ImportReport = { slideIndex: number; title: string; skipped: string[]; recognisedSource?: string };
export type ImportStats = { slides: number; texts: number; shapes: number; tables: number; pictures: number; charts: number; skipped: number };
export type ImportResult = { deck: Deck; report: ImportReport[]; fileMonth: string | null; stats: ImportStats; mediaUris: string[] };
export type ImportOptions = { saveMedia: SaveMedia; onProgress?: (done: number, total: number) => void; officerName?: string; themeId?: string };

const IMPORT_ERROR = "PPTX_IMPORT";
export type ImportErrorCode = "notPptx" | "tooLarge";
// Checked by code rather than instanceof (unreliable for Error subclasses after transpiling).
export class ImportError extends Error {
    readonly kind = IMPORT_ERROR;
    constructor(readonly code: ImportErrorCode) {
        super(code === "tooLarge" ? "This file is too large to import" : "This file is not a PowerPoint presentation");
        this.name = "ImportError";
    }
}
export const importErrorCode = (e: unknown): ImportErrorCode | null =>
    (e as { kind?: unknown } | null)?.kind === IMPORT_ERROR ? (e as ImportError).code : null;

// ---------------------------------------------------------------- small pure helpers

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX = (() => { const t = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i; return t; })();
// Decodes the first `maxChars` base64 characters (enough to read an image header).
export function decodeBase64(b64: string, maxChars = b64.length): Uint8Array {
    const n = Math.min(b64.length, maxChars - (maxChars % 4));
    const out = new Uint8Array(Math.floor((n * 3) / 4));
    let o = 0, buf = 0, bits = 0;
    for (let i = 0; i < n; i++) {
        const c = b64.charCodeAt(i);
        const v = c < 128 ? B64_INDEX[c] : -1;
        if (v < 0) continue;
        buf = (buf << 6) | v; bits += 6;
        if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 0xff; }
    }
    return out.subarray(0, o);
}
const base64Bytes = (b64: string) => Math.floor((b64.replace(/[^A-Za-z0-9+/]/g, "").length * 3) / 4);

// Pixel size from a PNG / JPEG / GIF / BMP header; 0 x 0 when unknown.
export function imageSize(b: Uint8Array): { width: number; height: number } {
    const u16 = (i: number) => (b[i] << 8) | b[i + 1];
    if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
        return { width: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, height: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
    }
    if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8) };
    if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d) {
        const le = (i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24));
        return { width: Math.abs(le(18)), height: Math.abs(le(22)) };
    }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
        let i = 2;
        while (i + 9 < b.length) {
            if (b[i] !== 0xff) { i++; continue; }
            const m = b[i + 1];
            if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
            if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: u16(i + 7), height: u16(i + 5) };
            i += 2 + u16(i + 2);
        }
    }
    return { width: 0, height: 0 };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b[\s,.\-–]*((?:19|20)\d{2})\b/gi;
// "November - 2026" -> "2026-11". The first month-and-year in the texts that is not the end of a range
// ("Jan To Dec - 2026"). Null when there is none.
export function detectMonth(texts: string[]): string | null {
    for (const t of texts) {
        for (const m of t.matchAll(MONTH_RE)) {
            const before = t.slice(0, m.index ?? 0);
            if (/\bto\s*$/i.test(before) || /[–-]\s*$/.test(before)) continue;
            const mi = MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase().slice(0, 3)));
            if (mi >= 0) return `${m[2]}-${String(mi + 1).padStart(2, "0")}`;
        }
    }
    return null;
}

// Title -> generator key of a template report slide. Case, spacing, punctuation, "(continued)", month words,
// years and the common "Summery" spelling are ignored; a title that starts with a template title also matches
// ("Monthly Feed Sale/Ton Under Bhaluka Branch").
const MONTH_WORDS = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/g;
const normTitle = (t: string) => t.toLowerCase().replace(/\(?continued\)?/g, "").replace(MONTH_WORDS, "").replace(/summery/g, "summary").replace(/[^a-z]/g, "");
let titleIndex: { key: string; norm: string }[] | null = null;
export function recogniseSource(title: string | undefined): string | undefined {
    if (!title) return undefined;
    if (!titleIndex) {
        titleIndex = [];
        for (const [key, titles] of Object.entries(templateTitles())) for (const t of titles) titleIndex.push({ key, norm: normTitle(t) });
        titleIndex.sort((a, b) => b.norm.length - a.norm.length);   // longest (most specific) first
    }
    const n = normTitle(title);
    if (n.length < 6) return undefined;
    return titleIndex.find((x) => n === x.norm || (x.norm.length >= 10 && n.startsWith(x.norm)))?.key;
}

// ---------------------------------------------------------------- package parts

type Rel = { target: string; type: string; external: boolean };
type Part = { path: string; xml: XNode; rels: Record<string, Rel> };

const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
function resolvePath(base: string, target: string): string {
    if (target.startsWith("/")) return target.slice(1);
    const parts = (dirOf(base) + target).split("/");
    const out: string[] = [];
    for (const s of parts) { if (s === "..") out.pop(); else if (s !== ".") out.push(s); }
    return out.join("/");
}
const relsPath = (p: string) => `${dirOf(p)}_rels/${p.slice(p.lastIndexOf("/") + 1)}.rels`;

class Pkg {
    private parts = new Map<string, Promise<Part | null>>();
    constructor(readonly zip: JSZip) {}
    has(p: string) { return !!this.zip.file(p); }
    async text(p: string): Promise<string | null> { const f = this.zip.file(p); return f ? f.async("string") : null; }
    part(p: string): Promise<Part | null> {
        let got = this.parts.get(p);
        if (!got) {
            got = (async () => {
                const t = await this.text(p);
                if (t == null) return null;
                const xml = parseXml(t);
                if (!xml) return null;
                const rels: Record<string, Rel> = {};
                const rt = await this.text(relsPath(p));
                const rx = rt ? parseXml(rt) : null;
                for (const r of children(rx, "Relationship")) {
                    const external = r.a.TargetMode === "External";
                    rels[r.a.Id] = { target: external ? r.a.Target : resolvePath(p, r.a.Target), type: r.a.Type ?? "", external };
                }
                return { path: p, xml, rels };
            })();
            this.parts.set(p, got);
        }
        return got;
    }
}
const relOfType = (part: Part, suffix: string) => Object.values(part.rels).find((r) => r.type.endsWith(suffix));

// ---------------------------------------------------------------- colours

type ColorCtx = { scheme: Record<string, string>; clrMap: Record<string, string>; ph?: string };
const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0").toUpperCase();
const PRESET: Record<string, string> = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080", grey: "808080", orange: "FFA500", darkGreen: "006400", darkBlue: "00008B", darkRed: "8B0000", lightGray: "D3D3D3" };

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        h /= 6;
    }
    return [h, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t: number) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

// The colour element inside `holder` (solidFill, rPr fill, fillRef, gs ...) -> "#RRGGBB" (or "#RRGGBBAA" with alpha).
function colorIn(holder: XNode | undefined, ctx: ColorCtx, withAlpha = false): string | undefined {
    if (!holder) return undefined;
    const c = holder.c.find((x) => /^a:(srgbClr|schemeClr|sysClr|prstClr|scrgbClr)$/.test(x.n));
    if (!c) return undefined;
    let base: string | undefined;
    if (c.n === "a:srgbClr") base = c.a.val;
    else if (c.n === "a:sysClr") base = c.a.lastClr ?? (c.a.val === "window" ? "FFFFFF" : "000000");
    else if (c.n === "a:prstClr") base = PRESET[c.a.val];
    else if (c.n === "a:scrgbClr") base = [c.a.r, c.a.g, c.a.b].map((v) => hex2((num(v) / 100000) * 255)).join("");
    else if (c.n === "a:schemeClr") {
        const v = c.a.val;
        if (v === "phClr") base = ctx.ph?.replace("#", "").slice(0, 6);
        else base = ctx.scheme[ctx.clrMap[v] ?? v];
    }
    if (!base || !/^[0-9a-fA-F]{6}$/.test(base)) return undefined;
    let r = parseInt(base.slice(0, 2), 16), g = parseInt(base.slice(2, 4), 16), b = parseInt(base.slice(4, 6), 16);
    let alpha = 1;
    let lumMod = 1, lumOff = 0, hasLum = false;
    for (const m of c.c) {
        const val = num(m.a.val) / 100000;
        if (m.n === "a:lumMod") { lumMod = val; hasLum = true; }
        else if (m.n === "a:lumOff") { lumOff = val; hasLum = true; }
        else if (m.n === "a:shade") { r *= val; g *= val; b *= val; }
        else if (m.n === "a:tint") { r += (255 - r) * (1 - val); g += (255 - g) * (1 - val); b += (255 - b) * (1 - val); }
        else if (m.n === "a:alpha") alpha = val;
    }
    if (hasLum) {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, s, Math.min(1, Math.max(0, l * lumMod + lumOff)));
    }
    const out = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
    return withAlpha && alpha < 0.999 ? out + hex2(alpha * 255) : out;
}

type Fill = { kind: "none" } | { kind: "solid"; color: string; approx?: string } | { kind: "blip"; blip: XNode; srcRect?: XNode } | { kind: "unset" };
// Fill of a spPr / bgPr: solid, none, picture, or an approximation (gradient -> average colour, pattern -> fg).
function fillIn(holder: XNode | undefined, ctx: ColorCtx): Fill {
    if (!holder) return { kind: "unset" };
    for (const f of holder.c) {
        if (f.n === "a:noFill") return { kind: "none" };
        if (f.n === "a:solidFill") { const color = colorIn(f, ctx, true); return color ? { kind: "solid", color } : { kind: "none" }; }
        if (f.n === "a:gradFill") {
            const stops = findAll(f, "a:gs").map((gs) => colorIn(gs, ctx)).filter((x): x is string => !!x);
            if (!stops.length) return { kind: "none" };
            const avg = [0, 2, 4].map((o) => stops.reduce((s, c) => s + parseInt(c.slice(1 + o, 3 + o), 16), 0) / stops.length);
            return { kind: "solid", color: `#${avg.map(hex2).join("")}`, approx: "gradient fills (shown as one colour)" };
        }
        if (f.n === "a:pattFill") { const color = colorIn(child(f, "a:fgClr"), ctx, true); return color ? { kind: "solid", color, approx: "pattern fills (shown as one colour)" } : { kind: "none" }; }
        if (f.n === "a:blipFill") { const blip = child(f, "a:blip"); return blip ? { kind: "blip", blip, srcRect: child(f, "a:srcRect") } : { kind: "none" }; }
        if (f.n === "a:grpFill") return { kind: "none" };
    }
    return { kind: "unset" };
}

// ---------------------------------------------------------------- masters, layouts, placeholders

type Placeholder = { type: string; idx?: string; node: XNode };
type Master = { part: Part; clr: ColorCtx; phs: Placeholder[]; txStyles?: XNode };
type Layout = { part: Part; master: Master; phs: Placeholder[] };

const phOf = (n: XNode): { type: string; idx?: string } | null => {
    const nv = n.c.find((c) => c.n.startsWith("p:nv"));
    const ph = path(nv, "p:nvPr", "p:ph");
    return ph ? { type: ph.a.type ?? "obj", idx: ph.a.idx } : null;
};
const spTree = (part: Part) => path(part.xml, "p:cSld", "p:spTree");
function placeholders(part: Part): Placeholder[] {
    const out: Placeholder[] = [];
    for (const n of spTree(part)?.c ?? []) { const ph = phOf(n); if (ph) out.push({ ...ph, node: n }); }
    return out;
}
const TITLE_TYPES = new Set(["title", "ctrTitle"]);
// Master placeholders are matched by kind: titles to the title, everything with text to the body.
const masterKind = (t: string) => (TITLE_TYPES.has(t) ? "title" : t === "dt" || t === "ftr" || t === "sldNum" ? t : "body");
function matchLayoutPh(phs: Placeholder[], ph: { type: string; idx?: string }): Placeholder | undefined {
    if (ph.idx != null) { const byIdx = phs.find((p) => p.idx === ph.idx); if (byIdx) return byIdx; }
    return phs.find((p) => p.type === ph.type) ?? (TITLE_TYPES.has(ph.type) ? phs.find((p) => TITLE_TYPES.has(p.type)) : undefined);
}
const matchMasterPh = (phs: Placeholder[], ph: { type: string }) => phs.find((p) => masterKind(p.type) === masterKind(ph.type));

// ---------------------------------------------------------------- geometry

type Geo = { s: number; ox: number; oy: number; fontK: number };
type Xf = { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean };   // EMU
type Transform = (x: Xf) => Xf;
const IDENTITY: Transform = (x) => x;

function xfrmOf(node: XNode | undefined): Xf | undefined {
    if (!node) return undefined;
    const off = child(node, "a:off"), ext = child(node, "a:ext");
    if (!off || !ext) return undefined;
    return { x: num(off.a.x), y: num(off.a.y), w: num(ext.a.cx), h: num(ext.a.cy), rot: num(node.a.rot) / 60000, flipH: node.a.flipH === "1", flipV: node.a.flipV === "1" };
}
const normDeg = (d: number) => { const r = Math.round(((d % 360) + 360) % 360); return r === 360 ? 0 : r; };

// ---------------------------------------------------------------- text

type Run = { t: string; b: boolean; i: boolean; u: boolean; c?: string; sz: number };
type Para = { runs: Run[]; algn: string; bullet: "none" | "char" | "num"; numType: string; lvl: number; sz: number; spcBef: number; spcAft: number; lnPct: number };
type TextCtx = { chain: XNode[]; clr: ColorCtx; fontColor?: string; fontScale: number; lnReduce: number };

const lvlName = (lvl: number) => `a:lvl${lvl + 1}pPr`;
function inherited(ctx: TextCtx, lvl: number, pPr: XNode | undefined, get: (lvlPr: XNode) => string | undefined): string | undefined {
    if (pPr) { const v = get(pPr); if (v !== undefined) return v; }
    for (const st of ctx.chain) { const l = child(st, lvlName(lvl)); if (l) { const v = get(l); if (v !== undefined) return v; } }
    return undefined;
}
function runColor(ctx: TextCtx, lvl: number, pPr: XNode | undefined, rPr: XNode | undefined): string | undefined {
    const own = colorIn(child(rPr, "a:solidFill"), ctx.clr);
    if (own) return own;
    if (child(rPr, "a:gradFill")) return colorIn(find(child(rPr, "a:gradFill"), "a:gs"), ctx.clr);
    for (const holder of [pPr, ...ctx.chain.map((st) => child(st, lvlName(lvl)))]) {
        const c = colorIn(path(holder, "a:defRPr", "a:solidFill"), ctx.clr);
        if (c) return c;
    }
    return ctx.fontColor ?? colorIn({ n: "x", a: {}, c: [{ n: "a:schemeClr", a: { val: "tx1" }, c: [], t: "" }], t: "" }, ctx.clr);
}
function paragraphs(txBody: XNode, ctx: TextCtx): Para[] {
    const out: Para[] = [];
    for (const p of children(txBody, "a:p")) {
        const pPr = child(p, "a:pPr");
        const lvl = num(pPr?.a.lvl);
        const defR = (k: string) => inherited(ctx, lvl, undefined, (l) => child(l, "a:defRPr")?.a[k]);
        const runs: Run[] = [];
        const mk = (rPr: XNode | undefined, t: string): Run => {
            const b = rPr?.a.b ?? defR("b"), i = rPr?.a.i ?? defR("i"), u = rPr?.a.u ?? defR("u");
            const sz = num(rPr?.a.sz ?? defR("sz"), 1800) / 100;
            return { t, b: b === "1" || b === "true", i: i === "1" || i === "true", u: !!u && u !== "none", c: runColor(ctx, lvl, pPr, rPr), sz };
        };
        for (const r of p.c) {
            if (r.n === "a:r" || r.n === "a:fld") runs.push(mk(child(r, "a:rPr"), child(r, "a:t")?.t ?? ""));
            else if (r.n === "a:br") runs.push({ ...mk(child(r, "a:rPr"), "\n") });
        }
        const end = child(p, "a:endParaRPr");
        const algn = inherited(ctx, lvl, pPr, (l) => l.a.algn) ?? "l";
        const bu = inherited(ctx, lvl, pPr, (l) => {
            const b = l.c.find((c) => c.n === "a:buNone" || c.n === "a:buChar" || c.n === "a:buAutoNum");
            return b ? (b.n === "a:buNone" ? "none" : b.n === "a:buChar" ? "char" : `num:${b.a.type ?? "arabicPeriod"}`) : undefined;
        }) ?? "none";
        const spc = (name: string) => {
            const v = inherited(ctx, lvl, pPr, (l) => { const s = child(l, name); return s ? child(s, "a:spcPts")?.a.val ?? (child(s, "a:spcPct") ? `pct${child(s, "a:spcPct")!.a.val}` : undefined) : undefined; });
            return v == null ? 0 : v.startsWith("pct") ? (num(v.slice(3)) / 100000) * 12 : num(v) / 100;
        };
        const ln = inherited(ctx, lvl, pPr, (l) => path(l, "a:lnSpc", "a:spcPct")?.a.val);
        const textRuns = runs.filter((r) => r.t && r.t !== "\n");
        const sz = textRuns.length ? Math.max(...textRuns.map((r) => r.sz)) : num(end?.a.sz ?? defR("sz"), 1800) / 100;
        out.push({
            runs, algn, bullet: bu === "none" ? "none" : bu === "char" ? "char" : "num", numType: bu.startsWith("num:") ? bu.slice(4) : "",
            lvl, sz: sz * ctx.fontScale, spcBef: spc("a:spcBef"), spcAft: spc("a:spcAft"), lnPct: (ln ? num(ln) / 100000 : 1) - ctx.lnReduce,
        });
        for (const r of runs) r.sz *= ctx.fontScale;
    }
    return out;
}
const ROMAN = [["m", 1000], ["cm", 900], ["d", 500], ["cd", 400], ["c", 100], ["xc", 90], ["l", 50], ["xl", 40], ["x", 10], ["ix", 9], ["v", 5], ["iv", 4], ["i", 1]] as const;
function numLabel(type: string, n: number): string {
    let core: string;
    if (type.startsWith("alphaLc")) core = String.fromCharCode(96 + (((n - 1) % 26) + 1));
    else if (type.startsWith("alphaUc")) core = String.fromCharCode(64 + (((n - 1) % 26) + 1));
    else if (type.startsWith("roman")) { let r = "", v = n; for (const [s, k] of ROMAN) while (v >= k) { r += s; v -= k; } core = type.startsWith("romanUc") ? r.toUpperCase() : r; }
    else core = String(n);
    return type.endsWith("ParenBoth") ? `(${core}) ` : type.endsWith("ParenR") ? `${core}) ` : type.endsWith("Plain") ? `${core} ` : `${core}. `;
}

// ---------------------------------------------------------------- converter

type SlideState = {
    els: SlideElement[];
    skipped: Map<string, number>;
    z: number;
    stats: ImportStats;
};
const note = (st: SlideState, what: string, n = 1) => st.skipped.set(what, (st.skipped.get(what) ?? 0) + n);
const RASTER = new Set(["png", "jpg", "jpeg", "gif", "bmp"]);
const PT_UNITS = SLIDE_H / 540;
const APP_PAD = 6;   // SlideCanvas text padding (units)

class Converter {
    private media = new Map<string, Promise<SavedMedia | null>>();
    private byContent = new Map<string, Promise<SavedMedia>>();   // same picture stored under several names
    readonly mediaUris: string[] = [];
    private masters = new Map<string, Promise<Master | null>>();
    private layouts = new Map<string, Promise<Layout | null>>();
    constructor(private pkg: Pkg, private geo: Geo, private opts: ImportOptions, private defaultText?: XNode) {}

    // ---- package structure
    private master(p: string): Promise<Master | null> {
        let m = this.masters.get(p);
        if (!m) {
            m = (async () => {
                const part = await this.pkg.part(p);
                if (!part) return null;
                const themeRel = relOfType(part, "/theme");
                const theme = themeRel ? await this.pkg.part(themeRel.target) : null;
                const scheme: Record<string, string> = {};
                for (const c of find(theme?.xml, "a:clrScheme")?.c ?? []) {
                    const v = colorIn(c, { scheme: {}, clrMap: {} });
                    if (v) scheme[c.n.slice(2)] = v.slice(1);
                }
                const clrMap = { ...(child(part.xml, "p:clrMap")?.a ?? {}) };
                return { part, clr: { scheme, clrMap }, phs: placeholders(part), txStyles: child(part.xml, "p:txStyles") };
            })();
            this.masters.set(p, m);
        }
        return m;
    }
    layout(p: string): Promise<Layout | null> {
        let l = this.layouts.get(p);
        if (!l) {
            l = (async () => {
                const part = await this.pkg.part(p);
                if (!part) return null;
                const mRel = relOfType(part, "/slideMaster");
                const master = mRel ? await this.master(mRel.target) : null;
                return master ? { part, master, phs: placeholders(part) } : null;
            })();
            this.layouts.set(p, l);
        }
        return l;
    }

    // ---- units
    private rect(x: Xf) {
        const { s, ox, oy } = this.geo;
        return { x: ox + x.x * s, y: oy + x.y * s, w: x.w * s, h: x.h * s };
    }

    // ---- media
    private picture(part: Part, blip: XNode, st: SlideState): Promise<SavedMedia | null> {
        const id = blip.a["r:embed"];
        const linked = blip.a["r:link"];
        if (!id) { note(st, linked ? "linked pictures (not inside the file)" : "pictures"); return Promise.resolve(null); }
        const rel = part.rels[id];
        if (!rel || rel.external) { note(st, "linked pictures (not inside the file)"); return Promise.resolve(null); }
        const ext = rel.target.slice(rel.target.lastIndexOf(".") + 1).toLowerCase();
        if (!RASTER.has(ext)) { note(st, `pictures in ${ext.toUpperCase()} format`); return Promise.resolve(null); }
        let got = this.media.get(rel.target);
        if (!got) {
            got = (async () => {
                const f = this.pkg.zip.file(rel.target);
                if (!f) return null;
                const base64 = await f.async("base64");
                if (base64Bytes(base64) > MAX_MEDIA_BYTES) return null;
                let size = imageSize(decodeBase64(base64, 87380));
                if (!size.width) size = imageSize(decodeBase64(base64));
                const key = `${base64.length}:${base64.slice(0, 256)}:${base64.slice(-256)}`;
                let saved = this.byContent.get(key);
                if (!saved) {
                    saved = this.opts.saveMedia({ path: rel.target, ext: ext === "jpeg" ? "jpg" : ext, base64, width: size.width, height: size.height })
                        .then((m) => { this.mediaUris.push(m.uri); return m; });
                    this.byContent.set(key, saved);
                }
                return await saved;
            })().catch((e) => { console.warn("Imported picture could not be saved", rel.target, e); return null; });
            this.media.set(rel.target, got);
        }
        return got.then((m) => { if (!m) note(st, "pictures that could not be read (over 20 MB or damaged)"); return m; });
    }

    private async imageEl(part: Part, blip: XNode, srcRect: XNode | undefined, xf: Xf, st: SlideState, locked = false): Promise<ImageElement | null> {
        const m = await this.picture(part, blip, st);
        if (!m) return null;
        const c = (v: string | undefined) => Math.min(0.9, Math.max(0, num(v) / 100000));
        let crop: Crop = { l: c(srcRect?.a.l), t: c(srcRect?.a.t), r: c(srcRect?.a.r), b: c(srcRect?.a.b) };
        if (crop.l + crop.r > 0.9 || crop.t + crop.b > 0.9) crop = { l: 0, t: 0, r: 0, b: 0 };
        st.stats.pictures++;
        return { id: newId(), kind: "image", uri: m.uri, naturalW: m.naturalW, naturalH: m.naturalH, crop, flipH: xf.flipH, flipV: xf.flipV, ...this.rect(xf), rotation: normDeg(xf.rot), z: st.z++, style: {}, ...(locked ? { locked: true } : {}) };
    }

    // ---- background: solid colour for the slide, picture as a locked full-slide image at the back
    async background(slide: Part, layout: Layout, st: SlideState, skip: boolean): Promise<string> {
        for (const [part, clr] of [[slide, layout.master.clr], [layout.part, layout.master.clr], [layout.master.part, layout.master.clr]] as const) {
            const bg = path(part.xml, "p:cSld", "p:bg");
            if (!bg) continue;
            const bgPr = child(bg, "p:bgPr");
            if (bgPr) {
                const f = fillIn(bgPr, clr);
                if (f.kind === "solid") { if (f.approx && !skip) note(st, "gradient background (shown as one colour)"); return f.color.slice(0, 7); }
                if (f.kind === "blip" && !skip) {
                    const full: Xf = { x: -this.geo.ox / this.geo.s, y: -this.geo.oy / this.geo.s, w: SLIDE_W / this.geo.s, h: SLIDE_H / this.geo.s, rot: 0, flipH: false, flipV: false };
                    const el = await this.imageEl(part, f.blip, f.srcRect, full, st, true);
                    if (el) { st.stats.pictures--; st.els.push(el); }
                    return "#FFFFFF";
                }
                return "#FFFFFF";
            }
            const ref = child(bg, "p:bgRef");
            if (ref) return colorIn(ref, clr) ?? "#FFFFFF";
        }
        return "#FFFFFF";
    }

    // ---- shape tree
    async tree(nodes: XNode[], part: Part, layout: Layout | null, clr: ColorCtx, tf: Transform, st: SlideState, locked: boolean, isMasterLevel: boolean) {
        for (const n of nodes) {
            let node = n;
            if (n.n === "mc:AlternateContent") {
                const alt = child(n, "mc:Fallback") ?? child(n, "mc:Choice");
                if (!alt) continue;
                await this.tree(alt.c, part, layout, clr, tf, st, locked, isMasterLevel);
                continue;
            }
            const ph = phOf(node);
            if (isMasterLevel && ph) continue;                       // layout/master placeholders are prompts, not content
            if (node.n === "p:sp") await this.shape(node, part, layout, clr, tf, st, locked);
            else if (node.n === "p:cxnSp") this.connector(node, clr, tf, st, locked);
            else if (node.n === "p:pic") await this.pic(node, part, layout, tf, st, locked);
            else if (node.n === "p:graphicFrame") await this.frame(node, part, layout, clr, tf, st, locked);
            else if (node.n === "p:grpSp") {
                const gx = path(node, "p:grpSpPr", "a:xfrm");
                const off = child(gx, "a:off"), ext = child(gx, "a:ext"), chOff = child(gx, "a:chOff"), chExt = child(gx, "a:chExt");
                const sx = chExt && num(chExt.a.cx) ? num(ext?.a.cx) / num(chExt.a.cx) : 1;
                const sy = chExt && num(chExt.a.cy) ? num(ext?.a.cy) / num(chExt.a.cy) : 1;
                const rot = num(gx?.a.rot) / 60000;
                const inner: Transform = (x) => tf({ ...x, x: num(off?.a.x) + (x.x - num(chOff?.a.x)) * sx, y: num(off?.a.y) + (x.y - num(chOff?.a.y)) * sy, w: x.w * sx, h: x.h * sy, rot: x.rot + rot });
                await this.tree(node.c, part, layout, clr, inner, st, locked, isMasterLevel);
            } else if (node.n === "p:contentPart") note(st, "ink drawings");
        }
    }

    // Geometry of a slide shape: its own xfrm, else the layout placeholder's, else the master's.
    private xfOf(node: XNode, spPrName: string, layout: Layout | null, xfrmPath: string[] = ["a:xfrm"]): Xf | undefined {
        const own = xfrmOf(path(child(node, spPrName), ...xfrmPath));
        if (own) return own;
        const ph = phOf(node);
        if (!ph || !layout) return undefined;
        const lp = matchLayoutPh(layout.phs, ph);
        const lx = lp && xfrmOf(path(lp.node, "p:spPr", "a:xfrm"));
        if (lx) return lx;
        const mp = matchMasterPh(layout.master.phs, lp ?? ph);
        return mp ? xfrmOf(path(mp.node, "p:spPr", "a:xfrm")) : undefined;
    }

    private textCtx(node: XNode, layout: Layout | null, clr: ColorCtx, bodyPr: XNode | undefined): { ctx: TextCtx; anchor: string; ins: number[]; wrapNone: boolean } {
        const ph = phOf(node);
        const chain: XNode[] = [];
        const own = path(node, "p:txBody", "a:lstStyle");
        if (own) chain.push(own);
        const bodies: (XNode | undefined)[] = [bodyPr];
        if (ph && layout) {
            const lp = matchLayoutPh(layout.phs, ph);
            const mp = matchMasterPh(layout.master.phs, lp ?? ph);
            for (const p of [lp, mp]) {
                const ls = path(p?.node, "p:txBody", "a:lstStyle");
                if (ls) chain.push(ls);
                bodies.push(path(p?.node, "p:txBody", "a:bodyPr"));
            }
            const tx = layout.master.txStyles;
            const st = child(tx, TITLE_TYPES.has(ph.type) ? "p:titleStyle" : masterKind(ph.type) === "body" ? "p:bodyStyle" : "p:otherStyle");
            if (st) chain.push(st);
        } else {
            const other = child(layout?.master.txStyles, "p:otherStyle");
            if (other) chain.push(other);
            if (this.defaultText) chain.push(this.defaultText);
        }
        const fromBodies = (k: string) => { for (const b of bodies) if (b?.a[k] != null) return b.a[k]; return undefined; };
        const autofit = child(bodyPr, "a:normAutofit");
        const fontScale = autofit?.a.fontScale ? num(autofit.a.fontScale) / 100000 : 1;
        const lnReduce = autofit?.a.lnSpcReduction ? num(autofit.a.lnSpcReduction) / 100000 : 0;
        const fontColor = colorIn(path(node, "p:style", "a:fontRef"), clr);
        const ins = [num(fromBodies("lIns"), 91440), num(fromBodies("tIns"), 45720), num(fromBodies("rIns"), 91440), num(fromBodies("bIns"), 45720)];
        return { ctx: { chain, clr, fontColor, fontScale, lnReduce: Math.max(0, lnReduce) }, anchor: fromBodies("anchor") ?? "t", ins, wrapNone: fromBodies("wrap") === "none" };
    }

    private async shape(node: XNode, part: Part, layout: Layout | null, clr: ColorCtx, tf: Transform, st: SlideState, locked: boolean) {
        const spPr = child(node, "p:spPr");
        const raw = this.xfOf(node, "p:spPr", layout);
        if (!raw) return;
        const xf = tf(raw);
        const ph = phOf(node);
        const geom = child(spPr, "a:prstGeom")?.a.prst ?? (child(spPr, "a:custGeom") ? "custom" : "rect");
        let fill = fillIn(spPr, clr);
        if (fill.kind === "unset") {
            const ref = path(node, "p:style", "a:fillRef");
            const c = ref && num(ref.a.idx) > 0 ? colorIn(ref, clr, true) : undefined;
            fill = c ? { kind: "solid", color: c } : { kind: "none" };
        }
        if (fill.kind === "solid" && fill.approx) note(st, fill.approx);
        const ln = child(spPr, "a:ln");
        let line: string | undefined;
        if (ln && !child(ln, "a:noFill")) line = colorIn(child(ln, "a:solidFill"), clr);
        if (!ln) { const ref = path(node, "p:style", "a:lnRef"); if (ref && num(ref.a.idx) > 0) line = colorIn(ref, clr); }

        const txBody = child(node, "p:txBody");
        const hasText = !!txBody && findAll(txBody, "a:t").some((t) => t.t.trim() !== "");
        const isLine = geom === "line" || geom === "straightConnector1";
        const kind: ShapeElement["shape"] | null =
            geom === "rect" || geom === "flowChartProcess" ? "rect"
            : geom === "roundRect" || geom === "flowChartAlternateProcess" || geom === "round2SameRect" || geom === "round1Rect" ? "roundRect"
            : geom === "ellipse" || geom === "flowChartConnector" ? "ellipse"
            : isLine ? "line" : null;
        const r = this.rect(xf);
        const adj = num(find(child(spPr, "a:prstGeom"), "a:gd")?.a.fmla?.replace("val ", ""), 16667);   // PowerPoint's default corner
        const radius = kind === "roundRect" ? (adj / 100000) * Math.min(r.w, r.h) : undefined;

        if (isLine) { this.lineEl(xf, line ?? (fill.kind === "solid" ? fill.color : undefined), st, locked); return; }
        if (fill.kind === "blip") {
            const el = await this.imageEl(part, fill.blip, fill.srcRect, xf, st, locked);
            if (el) st.els.push(el);
        }
        const visibleFill = fill.kind === "solid" ? fill.color : undefined;
        if (!hasText) {
            if (fill.kind === "blip") return;
            if (!visibleFill && !line) return;                                        // empty placeholder or invisible box
            if (!kind) { note(st, geom === "custom" ? "custom shapes" : `shapes of other kinds (${geom})`); return; }
            st.els.push({ id: newId(), kind: "shape", shape: kind, ...r, rotation: normDeg(xf.rot), z: st.z++, style: { fill: visibleFill, borderColor: line, radius }, ...(locked ? { locked: true } : {}) });
            st.stats.shapes++;
            return;
        }
        // Text on a filled or outlined shape: the shape, then the text on top of it (placed by the shape's insets and
        // anchor). Cards stay shapes, so the photo tools can fill them.
        if ((visibleFill || line) && fill.kind !== "blip") {
            if (kind) {
                st.els.push({ id: newId(), kind: "shape", shape: kind, ...r, rotation: normDeg(xf.rot), z: st.z++, style: { fill: visibleFill, borderColor: line, radius }, ...(locked ? { locked: true } : {}) });
                st.stats.shapes++;
            } else note(st, geom === "custom" ? "custom shapes" : `shapes of other kinds (${geom})`);
        }
        const bodyPr = child(txBody, "a:bodyPr");
        const t = this.textCtx(node, layout, clr, bodyPr);
        const paras = paragraphs(txBody!, t.ctx);
        const font = ph && TITLE_TYPES.has(ph.type) ? "title" as const : "body" as const;
        for (const el of this.textEls(paras, xf, t, font)) {
            st.els.push({ ...el, z: st.z++, ...(locked ? { locked: true } : {}) });
            st.stats.texts++;
        }
    }

    // Paragraphs -> text element(s). Mixed font sizes become stacked elements (the model has one size per element).
    private textEls(paras: Para[], xf: Xf, t: { anchor: string; ins: number[]; wrapNone: boolean }, font: "title" | "body"): TextElement[] {
        const k = this.geo.fontK;
        // Numbered and bulleted paragraphs -> text prefixes (or the element's bullets when every line has one).
        const counters: number[] = [];
        const lines: { text: string; runs: Run[]; p: Para }[] = paras.map((p) => {
            const text = p.runs.map((r) => r.t).join("");
            if (p.bullet === "num" && text.trim()) {
                counters[p.lvl] = (counters[p.lvl] ?? 0) + 1;
                counters.length = p.lvl + 1;
                const lab = numLabel(p.numType, counters[p.lvl]);
                return { text: lab + text, runs: [{ ...(p.runs.find((r) => r.t.trim()) ?? p.runs[0]), t: lab }, ...p.runs], p };
            }
            if (p.bullet !== "num" && text.trim()) counters.length = 0;
            return { text, runs: p.runs, p };
        });
        const nonEmpty = lines.filter((l) => l.text.trim());
        const allBullets = nonEmpty.length > 0 && nonEmpty.length === lines.length && nonEmpty.every((l) => l.p.bullet === "char");
        if (!allBullets) for (const l of lines) if (l.p.bullet === "char" && l.text.trim()) { const lab = "• "; l.text = lab + l.text; l.runs = [{ ...(l.runs.find((r) => r.t.trim()) ?? l.runs[0]), t: lab }, ...l.runs]; }
        // Trailing empty paragraphs add nothing visible.
        while (lines.length > 1 && !lines[lines.length - 1].text.trim()) lines.pop();

        // Groups of consecutive paragraphs with about the same size.
        const groups: (typeof lines)[] = [];
        for (const l of lines) {
            const g = groups[groups.length - 1];
            const gSize = g?.find((x) => x.text.trim())?.p.sz;
            if (g && (!l.text.trim() || gSize == null || Math.abs(gSize - l.p.sz) <= 2)) g.push(l);
            else groups.push([l]);
        }
        const r = this.rect(xf);
        const [lI, tI, rI, bI] = t.ins.map((v) => v * this.geo.s);
        const content = { x: r.x + lI, y: r.y + tI, w: Math.max(10, r.w - lI - rI), h: Math.max(10, r.h - tI - bI) };
        const lineH = (p: Para) => p.sz * k * PT_UNITS * 1.2 * Math.max(0.5, p.lnPct);
        const textW = (s: string, p: Para) => s.length * p.sz * k * PT_UNITS * 0.5;
        const pts = (v: number) => v * k * PT_UNITS;
        // Lines of one group (estimated wrapping) with the paragraph spacing inside it.
        const heightOf = (g: typeof lines, w: number) => g.reduce((sum, l, i) => {
            const n = t.wrapNone ? l.text.split("\n").length : l.text.split("\n").reduce((a, seg) => a + Math.max(1, Math.ceil(textW(seg, l.p) / Math.max(10, w))), 0);
            return sum + n * lineH(l.p) + (i ? pts(l.p.spcBef) : 0) + (i < g.length - 1 ? pts(l.p.spcAft) : 0);
        }, 0);
        // Space between group i and the next one: the last paragraph's space after + the next one's space before.
        const gap = (i: number) => (i < groups.length - 1 ? pts(groups[i][groups[i].length - 1].p.spcAft) + pts(groups[i + 1][0].p.spcBef) : 0);
        const heights = groups.map((g) => heightOf(g, content.w));
        const total = heights.reduce((a, b, i) => a + b + gap(i), 0);
        // PowerPoint grows an overflowing box away from its anchor; the app draws text from the top of its box.
        let y = t.anchor === "b" ? content.y + content.h - total : t.anchor === "ctr" ? content.y + (content.h - total) / 2 : content.y;
        const out: TextElement[] = [];
        groups.forEach((g, gi) => {
            const first = g.find((l) => l.text.trim()) ?? g[0];
            const runs = g.flatMap((l, i) => (i ? [{ ...l.runs[0], t: "\n" } as Run, ...l.runs] : l.runs)).filter((x) => x.t);
            const text = runs.map((x) => x.t).join("");
            const lead = first.runs.find((x) => x.t.trim()) ?? first.runs[0];
            const style: ElementStyle = {
                fontSize: Math.round(first.p.sz * k * 10) / 10,
                bold: lead?.b || undefined, italic: lead?.i || undefined, color: lead?.c,
                align: first.p.algn === "ctr" ? "center" : first.p.algn === "r" ? "right" : "left",
                font,
                ...(allBullets ? { bullets: true } : {}),
            };
            const runList: TextRun[] = runs.map((x) => ({ t: x.t, ...(x.b !== !!style.bold ? { b: x.b } : {}), ...(x.i !== !!style.italic ? { i: x.i } : {}), ...(x.u ? { u: true } : {}), ...(x.c && x.c !== style.color ? { c: x.c } : {}) }));
            const h = heights[gi];
            // A single top-anchored group keeps the whole frame (or more when the text overflows it). Otherwise the
            // estimated block starts where the anchor puts it, with 15% spare room below in case the font runs wider.
            let ey = y, eh = h * 1.15;
            if (groups.length === 1 && t.anchor !== "b" && t.anchor !== "ctr") eh = Math.max(content.h, h * 1.15);
            // The app draws text APP_PAD inside its box: grow the box so the text sits where PowerPoint puts it.
            let ex = content.x - APP_PAD, ew = content.w + 2 * APP_PAD;
            if (t.wrapNone) {
                const need = Math.max(...g.flatMap((l) => l.text.split("\n").map((s) => textW(s, l.p)))) * 1.1 + 2 * APP_PAD;
                if (need > ew) { const grow = need - ew; ex -= style.align === "right" ? grow : style.align === "center" ? grow / 2 : 0; ew = need; }
            }
            const el: TextElement = { id: newId(), kind: "text", text, runs: compactRuns(runList), x: ex, y: ey - APP_PAD, w: ew, h: eh + 2 * APP_PAD, rotation: normDeg(xf.rot), z: 0, style };
            if (!el.runs) delete el.runs;
            out.push(el);
            y += h + gap(gi);
        });
        return out;
    }

    private lineEl(xf: Xf, color: string | undefined, st: SlideState, locked: boolean) {
        if (!color) return;
        const r = this.rect(xf);
        const len = Math.max(MIN_LINE, Math.hypot(r.w, r.h));
        let ang = (Math.atan2(r.h, r.w) * 180) / Math.PI;
        if (xf.flipH !== xf.flipV) ang = -ang;
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        st.els.push({ id: newId(), kind: "shape", shape: "line", x: cx - len / 2, y: cy - 4, w: len, h: 8, rotation: normDeg(ang + xf.rot), z: st.z++, style: { borderColor: color }, ...(locked ? { locked: true } : {}) });
        st.stats.shapes++;
    }

    private connector(node: XNode, clr: ColorCtx, tf: Transform, st: SlideState, locked: boolean) {
        const spPr = child(node, "p:spPr");
        const raw = xfrmOf(child(spPr, "a:xfrm"));
        if (!raw) return;
        const ln = child(spPr, "a:ln");
        let color = ln && !child(ln, "a:noFill") ? colorIn(child(ln, "a:solidFill"), clr) : undefined;
        if (!ln) { const ref = path(node, "p:style", "a:lnRef"); if (ref && num(ref.a.idx) > 0) color = colorIn(ref, clr); }
        const geom = child(spPr, "a:prstGeom")?.a.prst ?? "line";
        if (geom !== "line" && geom !== "straightConnector1") note(st, "bent or curved connectors (drawn straight)");
        this.lineEl(tf(raw), color, st, locked);
    }

    private async pic(node: XNode, part: Part, layout: Layout | null, tf: Transform, st: SlideState, locked: boolean) {
        const raw = this.xfOf(node, "p:spPr", layout);
        if (!raw) return;
        const nvPr = path(node, "p:nvPicPr", "p:nvPr");
        if (nvPr && nvPr.c.some((c) => c.n === "a:videoFile" || c.n === "a:audioFile" || c.n === "a:quickTimeFile")) note(st, "videos and sounds (only their preview picture)");
        const blipFill = child(node, "p:blipFill");
        const blip = child(blipFill, "a:blip");
        if (!blip) return;
        const el = await this.imageEl(part, blip, child(blipFill, "a:srcRect"), tf(raw), st, locked);
        if (el) st.els.push(el);
    }

    private async frame(node: XNode, part: Part, layout: Layout | null, clr: ColorCtx, tf: Transform, st: SlideState, locked: boolean) {
        const raw = this.xfOf(node, "p:xfrm", layout, []);
        const data = path(node, "a:graphic", "a:graphicData");
        const uri = data?.a.uri ?? "";
        if (!raw || !data) return;
        const xf = tf(raw);
        if (uri.endsWith("/table")) {
            const el = this.table(child(data, "a:tbl")!, xf);
            if (el) { st.els.push({ ...el, z: st.z++, ...(locked ? { locked: true } : {}) }); st.stats.tables++; }
            return;
        }
        if (uri.endsWith("/chart")) {
            const id = child(data, "c:chart")?.a["r:id"];
            const rel = id ? part.rels[id] : undefined;
            const chart = rel ? await this.pkg.part(rel.target) : null;
            const el = chart ? this.chart(chart, xf, st, clr) : null;
            if (el) { st.els.push({ ...el, z: st.z++, ...(locked ? { locked: true } : {}) }); st.stats.charts++; }
            return;
        }
        if (uri.endsWith("/diagram")) { note(st, "SmartArt"); return; }
        if (uri.endsWith("/ole")) { note(st, "embedded objects"); return; }
        if (uri.includes("chartex")) { note(st, "charts of newer kinds"); return; }
        note(st, "other objects");
    }

    private cellText(tc: XNode): { text: string; bold: boolean; sz?: number; color?: string } {
        const body = child(tc, "a:txBody");
        const ps = children(body, "a:p");
        const text = ps.map((p) => p.c.map((r) => (r.n === "a:r" || r.n === "a:fld" ? child(r, "a:t")?.t ?? "" : r.n === "a:br" ? "\n" : "")).join("")).join("\n").replace(/\s+$/, "");
        const rs = ps.flatMap((p) => children(p, "a:r")).filter((r) => (child(r, "a:t")?.t ?? "").trim());
        const rPr = child(rs[0], "a:rPr");
        return { text, bold: rs.length > 0 && rs.every((r) => child(r, "a:rPr")?.a.b === "1"), sz: rPr?.a.sz ? num(rPr.a.sz) / 100 : undefined, color: rPr ? colorIn(child(rPr, "a:solidFill"), { scheme: {}, clrMap: {} }) : undefined };
    }

    private table(tbl: XNode, xf: Xf): TableElement | null {
        const cols = children(child(tbl, "a:tblGrid"), "a:gridCol").length;
        const trs = children(tbl, "a:tr");
        if (!trs.length) return null;
        const width = Math.max(cols, ...trs.map((tr) => children(tr, "a:tc").length));
        const cells = trs.map((tr) => children(tr, "a:tc").map((tc) => ({ tc, info: tc.a.hMerge === "1" || tc.a.vMerge === "1" ? { text: "", bold: false } : this.cellText(tc) })));
        const rows = cells.map((r) => Array.from({ length: width }, (_, i) => r[i]?.info.text ?? ""));
        // Merged cells: the top-left a:tc has gridSpan / rowSpan, the cells it covers hMerge / vMerge (text dropped).
        const merges: TableMerge[] = [];
        cells.forEach((r, i) => r.forEach(({ tc }, j) => {
            if (tc.a.hMerge === "1" || tc.a.vMerge === "1") return;
            const colSpan = Math.max(1, Math.floor(num(tc.a.gridSpan ?? "1")) || 1), rowSpan = Math.max(1, Math.floor(num(tc.a.rowSpan ?? "1")) || 1);
            if (colSpan > 1 || rowSpan > 1) merges.push({ r: i, c: j, rowSpan, colSpan });
        }));
        const clean = cleanMerges(merges, rows.length, width);
        const tblPr = child(tbl, "a:tblPr");
        const firstFilled = cells[0].filter((c) => c.info.text.trim());
        const headerRow = tblPr?.a.firstRow === "1" || (cells.length > 1 && firstFilled.length > 0 && firstFilled.every((c) => c.info.bold));
        const body = cells.slice(headerRow ? 1 : 0).flat().find((c) => c.info.sz != null) ?? cells.flat().find((c) => c.info.sz != null);
        const sz = (body?.info.sz ?? 18) * this.geo.fontK;
        const r = this.rect(xf);
        const rowsH = trs.reduce((a, tr) => a + num(tr.a.h), 0) * this.geo.s;
        return {
            id: newId(), kind: "table", rows, headerRow, x: r.x, y: r.y, w: r.w, h: Math.max(rowsH, 20), rotation: 0, z: 0,
            style: { fontSize: Math.round(sz * 10) / 10, ...(body?.info.color ? { color: body.info.color } : {}) }, ...(clean.length ? { merges: clean } : {}),
        };
    }

    private chart(part: Part, xf: Xf, st: SlideState, clr: ColorCtx): ChartElement | null {
        const plot = find(part.xml, "c:plotArea");
        if (!plot) return null;
        const groups = plot.c.filter((c) => /^c:\w+Chart$/.test(c.n));
        const kinds = new Set(groups.map((g) => g.n));
        const bars = groups.filter((g) => g.n === "c:barChart" || g.n === "c:bar3DChart");
        const lines = groups.filter((g) => g.n === "c:lineChart" || g.n === "c:line3DChart" || g.n === "c:areaChart" || g.n === "c:area3DChart");
        const pies = groups.filter((g) => g.n === "c:pieChart" || g.n === "c:pie3DChart" || g.n === "c:doughnutChart");
        const other = [...kinds].filter((k) => !/^c:(bar|bar3D|line|line3D|area|area3D|pie|pie3D|doughnut)Chart$/.test(k));
        if (other.length && !bars.length && !lines.length && !pies.length) { note(st, `charts of other kinds (${other.map((k) => k.slice(2, -5)).join(", ")})`); return null; }
        if (other.length) note(st, "parts of combined charts");
        if (lines.some((g) => g.n.startsWith("c:area"))) note(st, "area charts (shown as line charts)");
        if (pies.length) note(st, "pie charts (shown as bar charts)");
        if (bars.some((g) => child(g, "c:barDir")?.a.val === "bar")) note(st, "horizontal bar charts (shown as columns)");
        const chartType: ChartType = bars.length && lines.length ? "barTarget" : bars.length || pies.length ? "bar" : "line";
        const ordered = [...bars, ...pies, ...lines];
        const pts = (n: XNode | undefined): Map<number, string> => {
            const m = new Map<number, string>();
            const cache = n && (find(n, "c:strCache") ?? find(n, "c:numCache") ?? find(n, "c:strLit") ?? find(n, "c:numLit") ?? find(n, "c:lvl"));
            for (const p of children(cache, "c:pt")) m.set(num(p.a.idx), child(p, "c:v")?.t ?? "");
            return m;
        };
        const count = (n: XNode | undefined) => num(find(n, "c:ptCount")?.a.val);
        let categories: string[] = [];
        const series: ChartSeries[] = [];
        const colors: (string | null)[] = [];
        let showValues = false;
        for (const g of ordered) {
            if (children(child(g, "c:dLbls"), "c:showVal").some((x) => x.a.val === "1") || child(child(g, "c:dLbls"), "c:showVal")?.a.val === "1") showValues = true;
            for (const s of children(g, "c:ser")) {
                const cat = child(s, "c:cat"), val = child(s, "c:val");
                const cp = pts(cat), vp = pts(val);
                const n = Math.max(count(cat), count(val), cp.size, vp.size, ...[...cp.keys(), ...vp.keys()].map((k) => k + 1));
                if (!categories.length || n > categories.length) categories = Array.from({ length: n }, (_, i) => cp.get(i) ?? categories[i] ?? "");
                const name = find(child(s, "c:tx"), "c:v")?.t ?? child(child(s, "c:tx"), "c:v")?.t ?? `Series ${series.length + 1}`;
                const values = Array.from({ length: n }, (_, i) => { const v = vp.get(i); const x = v == null || v === "" ? NaN : Number(v); return Number.isFinite(x) ? x : null; });
                // an empty series with a blank name only spaces two bar groups apart (a second axis): not data
                if (!name.trim() && values.every((v) => v == null)) continue;
                series.push({ name, values });
                const spPr = child(s, "c:spPr");
                colors.push(colorIn(child(spPr, "a:solidFill"), clr) ?? colorIn(path(spPr, "a:ln", "a:solidFill"), clr) ?? null);
                const dl = child(s, "c:dLbls");
                if (child(dl, "c:showVal")?.a.val === "1") showValues = true;
            }
        }
        if (!series.length) return null;
        for (const s of series) while (s.values.length < categories.length) s.values.push(null);
        const sz = find(find(part.xml, "c:txPr"), "a:defRPr")?.a.sz;
        const r = this.rect(xf);
        return {
            id: newId(), kind: "chart", chartType, categories, series, showValues, x: r.x, y: r.y, w: r.w, h: r.h, rotation: 0, z: 0,
            style: { fontSize: sz ? Math.round((num(sz) / 100) * this.geo.fontK * 10) / 10 : 10 },
            ...(colors.some((c) => c) ? { seriesColors: colors } : {}),
            // two bar groups: the second one on its own value axis
            ...(bars.length >= 2 && !lines.length && series.length >= 2 ? { secondAxis: true } : {}),
        };
    }
}
const MIN_LINE = 4;

// Title of an imported slide: the title placeholder's text, else the biggest heading-size text in the header band
// (a big number on a card lower down is not the title), else the biggest text in the top half (topmost on ties).
function slideTitle(els: SlideElement[], titleTexts: string[]): string {
    const clean = (t: string) => t.replace(/\s+/g, " ").trim();
    const ph = titleTexts.map(clean).filter(Boolean).join(" ");
    if (ph) return ph;
    return biggestText(els, (e) => e.y < 100 && (e.style.fontSize ?? 18) >= 20) ?? biggestText(els, (e) => e.y <= SLIDE_H / 2) ?? "";
}
function biggestText(els: SlideElement[], where: (e: TextElement) => boolean): string | undefined {
    const clean = (t: string) => t.replace(/\s+/g, " ").trim();
    let best: TextElement | undefined;
    for (const e of els) {
        if (e.kind !== "text" || !e.text.trim() || e.locked || !where(e)) continue;
        const sz = e.style.fontSize ?? 18;
        if (!best || sz > (best.style.fontSize ?? 18) + 0.5 || (Math.abs(sz - (best.style.fontSize ?? 18)) <= 0.5 && e.y < best.y)) best = e;
    }
    return best ? clean(best.text) : undefined;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Reads a .pptx (base64 or bytes) into a deck with the app's default theme. Every slide becomes a "custom" slide;
 * `report[i]` lists what slide i could not bring over and the template report it matches (by title).
 * Throws ImportError("tooLarge") over 25 MB and ImportError("notPptx") for anything that is not a presentation.
 */
export async function importPptx(input: string | Uint8Array, opts: ImportOptions): Promise<ImportResult> {
    const bytes = typeof input === "string" ? base64Bytes(input) : input.byteLength;
    if (bytes > MAX_FILE_BYTES) throw new ImportError("tooLarge");
    let zip: JSZip;
    try {
        zip = await JSZip.loadAsync(input, typeof input === "string" ? { base64: true } : {});
    } catch {
        throw new ImportError("notPptx");
    }
    const pkg = new Pkg(zip);
    const pres = await pkg.part("ppt/presentation.xml").catch(() => null);
    if (!pres) throw new ImportError("notPptx");
    const sz = child(pres.xml, "p:sldSz");
    const cx = num(sz?.a.cx, 12192000), cy = num(sz?.a.cy, 6858000);
    const s = Math.min(SLIDE_W / cx, SLIDE_H / cy);
    const geo: Geo = { s, ox: (SLIDE_W - cx * s) / 2, oy: (SLIDE_H - cy * s) / 2, fontK: s * 9525 };
    const slidePaths = children(child(pres.xml, "p:sldIdLst"), "p:sldId").map((x) => pres.rels[x.a["r:id"]]?.target).filter((p): p is string => !!p && pkg.has(p));
    if (!slidePaths.length) throw new ImportError("notPptx");

    const conv = new Converter(pkg, geo, opts, child(pres.xml, "p:defaultTextStyle"));
    const stats: ImportStats = { slides: 0, texts: 0, shapes: 0, tables: 0, pictures: 0, charts: 0, skipped: 0 };
    const slides: Slide[] = [];
    const report: ImportReport[] = [];
    const texts: string[][] = [];
    for (let i = 0; i < slidePaths.length; i++) {
        const part = await pkg.part(slidePaths[i]);
        const st: SlideState = { els: [], skipped: new Map(), z: 0, stats };
        const lRel = part ? relOfType(part, "/slideLayout") : undefined;
        const layout = lRel ? await conv.layout(lRel.target) : null;
        let title = "";
        if (part && layout) {
            const clr = layout.master.clr;
            const background = await conv.background(part, layout, st, false);
            // Layout and master decorations (logos, bands) unless the slide or layout hides them.
            if (part.xml.a.showMasterSp !== "0") {
                if (layout.part.xml.a.showMasterSp !== "0") await conv.tree(spTree(layout.master.part)?.c ?? [], layout.master.part, layout, clr, IDENTITY, st, true, true);
                await conv.tree(spTree(layout.part)?.c ?? [], layout.part, layout, clr, IDENTITY, st, true, true);
            }
            await conv.tree(spTree(part)?.c ?? [], part, layout, clr, IDENTITY, st, false, false);
            const titleTexts = (spTree(part)?.c ?? []).filter((n) => { const ph = phOf(n); return ph && TITLE_TYPES.has(ph.type); })
                .map((n) => children(child(n, "p:txBody"), "a:p").map((p) => findAll(p, "a:t").map((t) => t.t).join("")).join("\n"));
            title = slideTitle(st.els, titleTexts);
            slides.push({
                id: newId(), type: "custom", layoutId: "imported", title, transition: findAll(part.xml, "p:transition").length ? "fade" : "none",
                elements: st.els, background, ...(part.xml.a.show === "0" ? { hidden: true } : {}),
            });
        } else {
            slides.push({ id: newId(), type: "custom", layoutId: "imported", title: "", transition: "none", elements: [], background: "#FFFFFF" });
            note(st, "the whole slide (it could not be read)");
        }
        texts.push(st.els.filter((e): e is TextElement => e.kind === "text").map((e) => e.text));
        const skipped = [...st.skipped.entries()].map(([what, n]) => (n > 1 ? `${what} (${n})` : what));
        stats.skipped += [...st.skipped.values()].reduce((a, b) => a + b, 0);
        report.push({ slideIndex: i, title, skipped, ...(recogniseSource(title) ? { recognisedSource: recogniseSource(title) } : {}) });
        stats.slides++;
        opts.onProgress?.(i + 1, slidePaths.length);
        await tick();
    }
    const fileMonth = detectMonth(texts[0] ?? []) ?? detectMonth(texts.flat());
    const now = new Date().toISOString();
    const month = fileMonth ?? now.slice(0, 7);
    const docTitle = find((await pkg.part("docProps/core.xml").catch(() => null))?.xml, "dc:title")?.t?.trim();
    const deck: Deck = { id: newId(), title: docTitle || slides[0]?.title || "Imported presentation", month, officerName: opts.officerName ?? "", themeId: opts.themeId ?? "newhope", slides, createdAt: now, updatedAt: now };
    return { deck, report, fileMonth, stats, mediaUris: conv.mediaUris };
}
