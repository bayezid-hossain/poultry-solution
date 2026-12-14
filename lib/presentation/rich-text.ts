// Per-word formatting of text elements. A text element keeps its plain `text`; `runs` (optional) split that
// text into pieces with their own bold / italic / underline / colour on top of the element's style.
// Invariant: runs.map((r) => r.t).join("") === el.text. Missing runs = the whole text with no overrides.
// All positions are JS string (UTF-16) indices, the same as TextInput selections. Pure functions.
import type { TextElement, TextRun } from "./model";

export type { TextRun };
export type RunStyle = Omit<TextRun, "t">;
// `cr` (the theme role of `c`, see themes.ts) is not a format of its own: it goes with `c` and is dropped
// whenever `c` changes.
export type RunKey = Exclude<keyof RunStyle, "cr">;
// A value of null (or undefined) removes the override, so the element's own style shows again.
export type RunPatch = { b?: boolean | null; i?: boolean | null; u?: boolean | null; c?: string | null };

const KEYS: RunKey[] = ["b", "i", "u", "c"];

const joinRuns = (runs: TextRun[]) => runs.map((r) => r.t).join("");
const styleOf = (r: TextRun | undefined): RunStyle => {
    const s: RunStyle = {};
    if (!r) return s;
    if (r.b !== undefined) s.b = r.b;
    if (r.i !== undefined) s.i = r.i;
    if (r.u !== undefined) s.u = r.u;
    if (r.c !== undefined) s.c = r.c;
    if (r.c !== undefined && r.cr !== undefined) s.cr = r.cr;
    return s;
};
const sameStyle = (a: TextRun, b: TextRun) => a.b === b.b && a.i === b.i && a.u === b.u && a.c === b.c && a.cr === b.cr;
const plainRun = (r: TextRun) => r.b === undefined && r.i === undefined && r.u === undefined && r.c === undefined;

export function runsOf(el: Pick<TextElement, "text" | "runs">): TextRun[] {
    if (el.runs && el.runs.length && joinRuns(el.runs) === el.text) return el.runs;
    return el.text ? [{ t: el.text }] : [];
}

export function normalizeRuns(runs: TextRun[]): TextRun[] {
    const out: TextRun[] = [];
    for (const r of runs) {
        if (!r.t) continue;
        const clean: TextRun = { t: r.t, ...styleOf(r) };
        const last = out[out.length - 1];
        if (last && sameStyle(last, clean)) out[out.length - 1] = { ...last, t: last.t + clean.t };
        else out.push(clean);
    }
    return out;
}

// The runs covering [from, to), cut at both ends.
function sliceRuns(runs: TextRun[], from: number, to: number): TextRun[] {
    const out: TextRun[] = [];
    let pos = 0;
    for (const r of runs) {
        const end = pos + r.t.length;
        const a = Math.max(from, pos), b = Math.min(to, end);
        if (a < b) out.push({ ...r, t: r.t.slice(a - pos, b - pos) });
        pos = end;
        if (pos >= to) break;
    }
    return out;
}

const clampRange = (len: number, start: number, end: number): [number, number] => {
    const a = Math.max(0, Math.min(len, Math.min(start, end)));
    const b = Math.max(0, Math.min(len, Math.max(start, end)));
    return [a, b];
};

function patchRun(r: TextRun, patch: RunPatch): TextRun {
    const out: TextRun = { ...r };
    for (const k of KEYS) {
        if (!(k in patch)) continue;
        if (k === "c") delete out.cr;
        const v = patch[k];
        if (v == null) delete out[k];
        else (out as Record<RunKey, unknown>)[k] = v;
    }
    return out;
}

export function styleRange(runs: TextRun[], start: number, end: number, patch: RunPatch): TextRun[] {
    const len = joinRuns(runs).length;
    const [a, b] = clampRange(len, start, end);
    if (a === b) return runs;
    return normalizeRuns([...sliceRuns(runs, 0, a), ...sliceRuns(runs, a, b).map((r) => patchRun(r, patch)), ...sliceRuns(runs, b, len)]);
}

// True when every character in [start, end) has the key on (run override, else `base` = the element's style).
export function isRangeAll(runs: TextRun[], start: number, end: number, key: "b" | "i" | "u", base = false): boolean {
    const [a, b] = clampRange(joinRuns(runs).length, start, end);
    if (a === b) return false;
    return sliceRuns(runs, a, b).every((r) => r[key] ?? base);
}

// The colour every character in [start, end) shows (run colour, else `base`), or undefined when they differ.
export function rangeColor(runs: TextRun[], start: number, end: number, base: string): string | undefined {
    const [a, b] = clampRange(joinRuns(runs).length, start, end);
    const colours = new Set(sliceRuns(runs, a, b).map((r) => (r.c ?? base).toUpperCase()));
    return colours.size === 1 ? [...colours][0] : undefined;
}

// Style of the character before `pos` (the one typing continues), or the first character at position 0.
export function styleAt(runs: TextRun[], pos: number): RunStyle {
    let p = 0;
    const at = pos > 0 ? pos - 1 : 0;
    for (const r of runs) {
        if (at < p + r.t.length) return styleOf(r);
        p += r.t.length;
    }
    return styleOf(runs[runs.length - 1]);
}

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;

// The one changed span between two strings: old [start, end) became `text`. Never cuts a surrogate pair.
export function diffText(prev: string, next: string): { start: number; end: number; text: string } {
    const max = Math.min(prev.length, next.length);
    let p = 0;
    while (p < max && prev.charCodeAt(p) === next.charCodeAt(p)) p++;
    if (p > 0 && p < Math.max(prev.length, next.length) && isHigh(prev.charCodeAt(p - 1))) p--;
    let s = 0;
    const room = Math.min(prev.length - p, next.length - p);
    while (s < room && prev.charCodeAt(prev.length - 1 - s) === next.charCodeAt(next.length - 1 - s)) s++;
    if (s > 0 && isLow(next.charCodeAt(next.length - s))) s--;
    return { start: p, end: prev.length - s, text: next.slice(p, next.length - s) };
}

// Typing: the changed span is diffed out. Inserted text takes the style of the first replaced character, or
// for a pure insertion the character before it (the first character at position 0).
export function applyTextEdit(runs: TextRun[], next: string): TextRun[] {
    const prev = joinRuns(runs);
    if (prev === next) return runs;
    const d = diffText(prev, next);
    const style = d.end > d.start ? styleOf(sliceRuns(runs, d.start, d.start + 1)[0]) : styleAt(runs, d.start);
    return normalizeRuns([...sliceRuns(runs, 0, d.start), { t: d.text, ...style }, ...sliceRuns(runs, d.end, prev.length)]);
}

// Runs worth storing: undefined when the text has no overrides at all.
export function compactRuns(runs: TextRun[]): TextRun[] | undefined {
    const n = normalizeRuns(runs);
    return n.some((r) => !plainRun(r)) ? n : undefined;
}

// New plain text for an element, with its runs following the edit.
export function setPlainText(el: Pick<TextElement, "text" | "runs">, text: string): { text: string; runs: TextRun[] | undefined } {
    if (!el.runs) return { text, runs: undefined };
    return { text, runs: compactRuns(applyTextEdit(runsOf(el), text)) };
}

// Replaces every occurrence of `find`; each replacement takes the style of the first character it replaces.
export function replaceInRuns(runs: TextRun[], find: string, replacement: string): TextRun[] {
    if (!find) return runs;
    const text = joinRuns(runs);
    let i = text.indexOf(find);
    if (i < 0) return runs;
    const out: TextRun[] = [];
    let last = 0;
    while (i >= 0) {
        out.push(...sliceRuns(runs, last, i), { t: replacement, ...styleOf(sliceRuns(runs, i, i + 1)[0]) });
        last = i + find.length;
        i = text.indexOf(find, last);
    }
    out.push(...sliceRuns(runs, last, text.length));
    return normalizeRuns(out);
}

// Removes one override from every run (the whole-box toolbar buttons), so the element style shows everywhere.
export const clearRunKey = (runs: TextRun[], key: RunKey): TextRun[] => normalizeRuns(runs.map((r) => patchRun(r, { [key]: null })));

// The word (non-space characters) around a caret strictly inside it, or null.
export function wordRange(text: string, pos: number): [number, number] | null {
    const word = (i: number) => i >= 0 && i < text.length && /\S/.test(text[i]);
    if (!word(pos - 1) || !word(pos)) return null;
    let a = pos, b = pos;
    while (word(a - 1)) a--;
    while (word(b)) b++;
    return [a, b];
}

// Runs split at "\n" into lines (paragraphs). An empty text is one empty line.
export function splitRunLines(runs: TextRun[]): TextRun[][] {
    const lines: TextRun[][] = [[]];
    for (const r of runs) {
        const parts = r.t.split("\n");
        parts.forEach((t, k) => {
            if (k > 0) lines.push([]);
            if (t) lines[lines.length - 1].push({ ...r, t });
        });
    }
    return lines;
}
