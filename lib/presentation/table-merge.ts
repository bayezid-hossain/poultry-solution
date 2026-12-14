// Merged table cells. A merge is a rectangle of cells shown as one: its top-left cell (the anchor, r / c) holds
// the text, the other cells it covers are "" and are not drawn. Indexes are 0-based into the table's rows (the
// header row is row 0). Pure functions; every result is cleaned (cleanMerges) and covered cells are blank.
//
// Row and column operations (insert / delete / move) keep merges consistent:
// - inserting a row strictly inside a vertical span makes the span one row taller (the new row is covered);
//   inserting above the span's first row or below its last row does not touch it.
// - deleting a row shortens every span through it; deleting a span's first row moves its text to the next row.
// - moving a row inside its own span keeps it there (the span stays where it was, the text stays on top).
//   Moving it out of its span: the span shrinks and the row takes the span's text (a farmer's cycle row keeps
//   the farmer's name). A row never lands inside another span: it jumps over it (above when moving up, below
//   when moving down); `at` is where it ended up.
// Columns work the same way (on the transposed table).
import { deleteRow as gridDeleteRow, insertRow as gridInsertRow, normalize as gridNormalize } from "./grid";
import type { TableMerge } from "./model";

export type Merge = TableMerge;
export type MergedTable = { rows: string[][]; merges: Merge[] };

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const width = (rows: string[][]) => Math.max(0, ...rows.map((r) => r.length));

// Valid merges for an nRows x nCols table: whole numbers, anchor inside the table, spans cut to the table,
// bigger than one cell, no overlaps (an earlier merge wins). Anything else (older decks: undefined) -> [].
export function cleanMerges(merges: unknown, nRows: number, nCols: number): Merge[] {
    if (!Array.isArray(merges) || nRows <= 0 || nCols <= 0) return [];
    const taken = new Uint8Array(nRows * nCols);
    const out: Merge[] = [];
    for (const m of merges as Partial<Merge>[]) {
        if (!m || !isCount(m.r) || !isCount(m.c) || !isCount(m.rowSpan) || !isCount(m.colSpan)) continue;
        if (m.r < 0 || m.c < 0 || m.r >= nRows || m.c >= nCols || m.rowSpan < 1 || m.colSpan < 1) continue;
        const rowSpan = Math.min(m.rowSpan, nRows - m.r), colSpan = Math.min(m.colSpan, nCols - m.c);
        if (rowSpan * colSpan < 2) continue;
        let free = true;
        for (let i = m.r; i < m.r + rowSpan && free; i++) for (let j = m.c; j < m.c + colSpan; j++) if (taken[i * nCols + j]) { free = false; break; }
        if (!free) continue;
        for (let i = m.r; i < m.r + rowSpan; i++) for (let j = m.c; j < m.c + colSpan; j++) taken[i * nCols + j] = 1;
        out.push({ r: m.r, c: m.c, rowSpan, colSpan });
    }
    return out.sort((a, b) => a.r - b.r || a.c - b.c);
}

// Rows padded to one width, merges cleaned, covered cells blank.
export function normalizeTable(rows: string[][], merges?: unknown): MergedTable {
    const g = gridNormalize(rows.length ? rows : [[""]]);
    const ms = cleanMerges(merges, g.length, width(g));
    return { rows: blankCovered(g, ms), merges: ms };
}

// The table's merges, cleaned against its rows (what the canvas and the export use).
export const mergesOf = (t: { rows: string[][]; merges?: unknown }): Merge[] => cleanMerges(t.merges, t.rows.length, width(t.rows));

// undefined instead of [] (decks keep no empty `merges`).
export const mergesOrUndefined = (m: Merge[]) => (m.length ? m : undefined);

function blankCovered(rows: string[][], merges: Merge[]): string[][] {
    if (!merges.length) return rows;
    const out = rows.map((r) => [...r]);
    for (const m of merges) {
        for (let i = m.r; i < m.r + m.rowSpan; i++) for (let j = m.c; j < m.c + m.colSpan; j++) if (i !== m.r || j !== m.c) out[i][j] = "";
    }
    return out;
}

export const mergeAt = (merges: Merge[], r: number, c: number): Merge | undefined =>
    merges.find((m) => r >= m.r && r < m.r + m.rowSpan && c >= m.c && c < m.c + m.colSpan);

// The cells to draw, row by row: one per merge (its anchor, with its spans) and one per plain cell.
export type VisibleCell = { r: number; c: number; rowSpan: number; colSpan: number };
export function visibleCells(nRows: number, nCols: number, merges: Merge[]): VisibleCell[] {
    const anchor = new Map<number, Merge>();
    const covered = new Uint8Array(nRows * nCols);
    for (const m of merges) {
        anchor.set(m.r * nCols + m.c, m);
        for (let i = m.r; i < m.r + m.rowSpan; i++) for (let j = m.c; j < m.c + m.colSpan; j++) covered[i * nCols + j] = 1;
    }
    const out: VisibleCell[] = [];
    for (let i = 0; i < nRows; i++) for (let j = 0; j < nCols; j++) {
        const m = anchor.get(i * nCols + j);
        if (m) out.push({ r: i, c: j, rowSpan: m.rowSpan, colSpan: m.colSpan });
        else if (!covered[i * nCols + j]) out.push({ r: i, c: j, rowSpan: 1, colSpan: 1 });
    }
    return out;
}

// Rows with every covered cell holding its merge's text (for AI facts: "MAIMUNA POULTRY" on each cycle row).
export function filledRows(rows: string[][], merges?: unknown): string[][] {
    const ms = cleanMerges(merges, rows.length, width(rows));
    if (!ms.length) return rows;
    const out = rows.map((r) => [...r]);
    for (const m of ms) {
        const t = rows[m.r]?.[m.c] ?? "";
        for (let i = m.r; i < m.r + m.rowSpan; i++) for (let j = m.c; j < m.c + m.colSpan; j++) if (out[i] && j < out[i].length) out[i][j] = t;
    }
    return out;
}

const finish = (rows: string[][], merges: Merge[]): MergedTable => {
    const ms = cleanMerges(merges, rows.length, width(rows));
    return { rows: blankCovered(rows, ms), merges: ms };
};

// ---- rows

export function insertRowT(t: MergedTable, at: number): MergedTable {
    const n = normalizeTable(t.rows, t.merges);
    const i = Math.max(0, Math.min(at, n.rows.length));
    const merges = n.merges.map((m) => (i <= m.r ? { ...m, r: m.r + 1 } : i < m.r + m.rowSpan ? { ...m, rowSpan: m.rowSpan + 1 } : m));
    return finish(gridInsertRow(n.rows, i), merges);
}

// Delete without cleaning (spans may drop to one cell); `n` is already normalized.
function removeRow(n: MergedTable, at: number): MergedTable {
    const rows = n.rows.map((r) => [...r]);
    for (const m of n.merges) if (m.r === at && m.rowSpan > 1) rows[at + 1][m.c] = rows[at][m.c];
    const merges: Merge[] = [];
    for (const m of n.merges) {
        if (m.r > at) merges.push({ ...m, r: m.r - 1 });
        else if (at < m.r + m.rowSpan) { if (m.rowSpan > 1) merges.push({ ...m, rowSpan: m.rowSpan - 1 }); }
        else merges.push(m);
    }
    return { rows: gridDeleteRow(rows, at), merges };
}

export function deleteRowT(t: MergedTable, at: number): MergedTable {
    const n = normalizeTable(t.rows, t.merges);
    if (n.rows.length <= 1 || at < 0 || at >= n.rows.length) return n;
    const d = removeRow(n, at);
    return finish(d.rows, d.merges);
}

export function moveRowT(t: MergedTable, from: number, to: number): MergedTable & { at: number } {
    const n = normalizeTable(t.rows, t.merges);
    const count = n.rows.length;
    if (from < 0 || from >= count || to < 0 || to >= count || from === to) return { ...n, at: from };
    // The moved row's own values: a vertical span's text is copied in (kept if the row leaves the span).
    const moved = [...n.rows[from]];
    const own = n.merges.filter((m) => from >= m.r && from < m.r + m.rowSpan);
    const ownText = new Map(own.map((m) => [m.c, n.rows[m.r][m.c]]));
    for (const m of own) {
        moved[m.c] = n.rows[m.r][m.c];
        for (let j = m.c + 1; j < m.c + m.colSpan; j++) moved[j] = "";
    }
    // Remove the row: spans through it shrink (a span's text moves down when its first row goes).
    const src = n.rows.map((r) => [...r]);
    const tagged: { m: Merge; own: boolean }[] = [];
    for (const m of n.merges) {
        if (m.r > from) tagged.push({ m: { ...m, r: m.r - 1 }, own: false });
        else if (from < m.r + m.rowSpan) {
            if (m.rowSpan > 1) {
                if (m.r === from) src[from + 1][m.c] = src[from][m.c];
                tagged.push({ m: { ...m, rowSpan: m.rowSpan - 1 }, own: true });
            }
        } else tagged.push({ m, own: false });
    }
    const rest = gridDeleteRow(src, from);
    // Never land inside another span: jump over it.
    let at = to;
    for (let guard = 0; guard < count + 2; guard++) {
        const hit = tagged.find(({ m, own: o }) => !o && m.rowSpan > 1 && m.r < at && at < m.r + m.rowSpan);
        if (!hit) break;
        at = to > from ? hit.m.r + hit.m.rowSpan : hit.m.r;
    }
    at = Math.max(0, Math.min(at, rest.length));
    const rows = [...rest.slice(0, at), moved, ...rest.slice(at)].map((r) => [...r]);
    const merges: Merge[] = [];
    const rejoined = new Set<number>();
    for (const { m, own: o } of tagged) {
        if (o && m.r <= at && at <= m.r + m.rowSpan) {
            // still inside its own span: the span keeps its place, one row taller, its text on top
            merges.push({ ...m, rowSpan: m.rowSpan + 1 });
            rows[m.r][m.c] = ownText.get(m.c) ?? rows[m.r][m.c];
            rejoined.add(m.c);
        } else merges.push(m.r >= at ? { ...m, r: m.r + 1 } : m);
    }
    // Merges the row left (or that were only in this row) keep their width on the moved row.
    for (const m of own) if (!rejoined.has(m.c) && m.colSpan > 1) merges.push({ r: at, c: m.c, rowSpan: 1, colSpan: m.colSpan });
    return { ...finish(rows, merges), at };
}

// ---- columns (rows of the transposed table)

export function transposeT(t: MergedTable): MergedTable {
    const g = gridNormalize(t.rows.length ? t.rows : [[""]]);
    const w = width(g);
    const rows = Array.from({ length: w }, (_, j) => g.map((r) => r[j]));
    return { rows, merges: t.merges.map((m) => ({ r: m.c, c: m.r, rowSpan: m.colSpan, colSpan: m.rowSpan })) };
}
const viaT = (t: MergedTable, fn: (x: MergedTable) => MergedTable) => {
    const out = transposeT(fn(transposeT(normalizeTable(t.rows, t.merges))));
    return finish(out.rows, out.merges);
};
export const insertColT = (t: MergedTable, at: number) => viaT(t, (x) => insertRowT(x, at));
export const deleteColT = (t: MergedTable, at: number) => viaT(t, (x) => deleteRowT(x, at));
export function moveColT(t: MergedTable, from: number, to: number): MergedTable & { at: number } {
    let at = from;
    const out = viaT(t, (x) => { const r = moveRowT(x, from, to); at = r.at; return r; });
    return { ...out, at };
}

// ---- merge / unmerge

// Merges the rectangle between two cells (grown to take in any merge it cuts through). The non-empty texts are
// joined (space) into the top-left cell.
export function mergeCells(t: MergedTable, r1: number, c1: number, r2: number, c2: number): MergedTable {
    const n = normalizeTable(t.rows, t.merges);
    const nRows = n.rows.length, nCols = width(n.rows);
    let top = Math.max(0, Math.min(r1, r2)), bottom = Math.min(nRows - 1, Math.max(r1, r2));
    let left = Math.max(0, Math.min(c1, c2)), right = Math.min(nCols - 1, Math.max(c1, c2));
    for (let changed = true; changed;) {
        changed = false;
        for (const m of n.merges) {
            const hit = m.r <= bottom && m.r + m.rowSpan - 1 >= top && m.c <= right && m.c + m.colSpan - 1 >= left;
            if (!hit) continue;
            const nt = Math.min(top, m.r), nb = Math.max(bottom, m.r + m.rowSpan - 1), nl = Math.min(left, m.c), nr = Math.max(right, m.c + m.colSpan - 1);
            if (nt !== top || nb !== bottom || nl !== left || nr !== right) { top = nt; bottom = nb; left = nl; right = nr; changed = true; }
        }
    }
    if (top === bottom && left === right) return n;
    const texts: string[] = [];
    const rows = n.rows.map((r) => [...r]);
    for (let i = top; i <= bottom; i++) for (let j = left; j <= right; j++) {
        const v = rows[i][j].trim();
        if (v && !texts.includes(v)) texts.push(v);
        rows[i][j] = "";
    }
    rows[top][left] = texts.join(" ");
    const merges = n.merges.filter((m) => !(m.r >= top && m.r <= bottom && m.c >= left && m.c <= right));
    merges.push({ r: top, c: left, rowSpan: bottom - top + 1, colSpan: right - left + 1 });
    return finish(rows, merges);
}

// Removes the merge holding cell (r, c); its text stays in the top-left cell.
export function unmergeCell(t: MergedTable, r: number, c: number): MergedTable {
    const n = normalizeTable(t.rows, t.merges);
    const m = mergeAt(n.merges, r, c);
    return m ? { rows: n.rows, merges: n.merges.filter((x) => x !== m) } : n;
}

// ---- pieces of a table (continuation slides)

// Rows [start, end) with the merges cut to them. A span that starts above `start` has its text repeated on the
// piece's first row.
export function sliceTable(t: MergedTable, start: number, end: number): MergedTable {
    const rows = t.rows.slice(start, end).map((r) => [...r]);
    const merges: Merge[] = [];
    for (const m of t.merges) {
        const a = Math.max(m.r, start), b = Math.min(m.r + m.rowSpan, end);
        if (a >= b) continue;
        if (m.r < start) rows[a - start][m.c] = t.rows[m.r]?.[m.c] ?? "";
        merges.push({ r: a - start, c: m.c, rowSpan: b - a, colSpan: m.colSpan });
    }
    return finish(rows, merges);
}

export function concatTables(a: MergedTable, b: MergedTable): MergedTable {
    const off = a.rows.length;
    return finish([...a.rows, ...b.rows], [...a.merges, ...b.merges.map((m) => ({ ...m, r: m.r + off }))]);
}

// One page of a table: the first `head` rows (the header, repeated on every page) and body rows [from, to)
// (body indexes count from the first row under the header).
export const tablePage = (t: MergedTable, head: number, from: number, to: number): MergedTable =>
    concatTables(sliceTable(t, 0, head), sliceTable(t, head + from, head + to));

// Moves merges by `dr` rows (dropping those that end above row 0 or partly; used when the first rows are cut).
export const shiftMerges = (merges: Merge[], dr: number): Merge[] => merges.map((m) => ({ ...m, r: m.r + dr })).filter((m) => m.r >= 0);
