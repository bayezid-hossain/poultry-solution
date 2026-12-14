// Moving a deck's month words to another month ("From last month", Refresh, import): "Targets November - 2026",
// "Doc Placement October", "Targets December, 2026", "Nov 2026", "NOVEMBER-2026", common misspellings ("Novemer"),
// and year ranges ("Jan To Dec - 2026"). Used on titles and text boxes only (never on table cells). Pure.

const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Edit distance, small words only.
function distance(a: string, b: string): number {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}

// The month (0-11) a word names and whether it is the short form; null for other words. "May" and "March" also
// being ordinary words is handled by the caller (capitalised words only). Misspellings: the first 3 letters right
// and at most 2 letters off the full name, for names of 6+ letters ("Novemer", "Ocotber", "Febuary").
export function monthOfWord(word: string): { month: number; short: boolean } | null {
    const w = word.toLowerCase();
    if (w.length < 3) return null;
    for (let i = 0; i < 12; i++) {
        const full = FULL[i].toLowerCase(), short = SHORT[i].toLowerCase();
        if (w === full) return { month: i, short: false };
        if (w === short || (i === 8 && w === "sept")) return { month: i, short: true };
    }
    for (let i = 0; i < 12; i++) {
        const full = FULL[i].toLowerCase();
        if (full.length >= 6 && w.length >= 5 && !w.startsWith(full) && w.slice(0, 3) === full.slice(0, 3) && distance(w, full) <= 2) return { month: i, short: false };
    }
    return null;
}

// Same case pattern as `like`: "NOVEMBER" -> "DECEMBER", "November" -> "December".
const caseLike = (like: string, word: string) => (like.length > 1 && like === like.toUpperCase() ? word.toUpperCase() : word);

// Distinct months named in a text (capitalised words only).
function monthsIn(text: string): Set<number> {
    const out = new Set<number>();
    for (const m of text.matchAll(/\b[A-Z][A-Za-z]{2,}\b/g)) {
        const k = monthOfWord(m[0]);
        if (k) out.add(k.month);
    }
    return out;
}

const RANGE_WORD = String.raw`(?:to|till|until|[-–—])`;

export type TextEdit = { start: number; end: number; text: string };

/**
 * The changes that move `text` from month `from` ("YYYY-MM") to `to`, in order, not overlapping. A month word followed
 * by a year is changed only when that year is `from`'s year (the year changes with it); a month word without a year is
 * changed when it is not part of a range ("Jan To Dec"). The end of a year range for `from`'s year ("To Dec - 2026",
 * "January To December, 2026") moves to `to`'s year. A text naming three or more different months (a month-by-month
 * list) is left alone. Only capitalised month words count ("may" is not May). Short names stay short.
 */
export function monthEdits(text: string, from: string, to: string): TextEdit[] {
    if (!text || from === to) return [];
    const [fy, fm] = from.split("-").map(Number), [ty, tm] = to.split("-").map(Number);
    if (!fy || !fm || !ty || !tm) return [];
    if (monthsIn(text).size >= 3) return [];
    const edits: TextEdit[] = [];
    // 1. year ranges: "<Month> To <Month>[ -,] <fromYear>" -> the new year (the months stay)
    if (fy !== ty) {
        for (const m of text.matchAll(new RegExp(String.raw`\b([A-Za-z]{3,})(\s*${RANGE_WORD}\s*)([A-Za-z]{3,})(\s*[,\-–]?\s*)(${fy})\b`, "gi"))) {
            if (!monthOfWord(m[1]) || !monthOfWord(m[3])) continue;
            const at = (m.index ?? 0) + m[0].length - 4;
            edits.push({ start: at, end: at + 4, text: String(ty) });
        }
    }
    // 2. a single month word, with or without a year
    for (const m of text.matchAll(/\b([A-Za-z]{3,})\b(\s*,?\s*[-–]?\s*)((?:19|20)\d{2}\b)?/g)) {
        const word = m[1], gap = m[2], year = m[3];
        const offset = m.index ?? 0;
        if (word[0] !== word[0].toUpperCase()) continue;
        const k = monthOfWord(word);
        if (!k || k.month !== fm - 1) continue;
        if (year && Number(year) !== fy) continue;
        // part of a range: "Nov To Dec", "Oct - Nov" (either side)
        const before = text.slice(0, offset), after = text.slice(offset + word.length);
        const rangeBefore = new RegExp(String.raw`\b([A-Za-z]{3,})\s*${RANGE_WORD}\s*$`, "i").exec(before);
        const rangeAfter = new RegExp(String.raw`^\s*${RANGE_WORD}\s*([A-Za-z]{3,})\b`, "i").exec(after);
        if ((rangeBefore && monthOfWord(rangeBefore[1])) || (rangeAfter && monthOfWord(rangeAfter[1]))) continue;
        const name = caseLike(word, (k.short ? SHORT : FULL)[tm - 1]);
        if (name !== word) edits.push({ start: offset, end: offset + word.length, text: name });
        if (year && fy !== ty) {
            const ys = offset + word.length + gap.length;
            edits.push({ start: ys, end: ys + 4, text: String(ty) });
        }
    }
    return edits.sort((a, b) => a.start - b.start).filter((e, i, all) => i === 0 || e.start >= all[i - 1].end);
}

export const applyEdits = (text: string, edits: TextEdit[]) =>
    [...edits].reverse().reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), text);

// `text` moved from month `from` to `to` (see monthEdits).
export const relabelMonth = (text: string, from: string, to: string) => applyEdits(text, monthEdits(text, from, to));

/**
 * The month of an imported deck that names its month without a year ("Doc Placement October"): the first month word
 * in a slide title (ranges and month-by-month lists skipped), in `chosen`'s year, or the year before when that month
 * would come after `chosen`. Null when no title names a month.
 */
export function guessMonthWithoutYear(titles: string[], chosen: string): string | null {
    const [cy, cm] = chosen.split("-").map(Number);
    for (const t of titles) {
        if (!t || monthsIn(t).size !== 1) continue;
        if (new RegExp(String.raw`[A-Za-z]{3,}\s*${RANGE_WORD}\s*[A-Za-z]{3,}`, "i").test(t) && [...t.matchAll(/\b[A-Za-z]{3,}\b/g)].filter((m) => monthOfWord(m[0])).length > 1) continue;
        for (const m of t.matchAll(/\b[A-Z][A-Za-z]{2,}\b/g)) {
            const k = monthOfWord(m[0]);
            if (!k) continue;
            const y = k.month + 1 > cm ? cy - 1 : cy;
            return `${y}-${String(k.month + 1).padStart(2, "0")}`;
        }
    }
    return null;
}
