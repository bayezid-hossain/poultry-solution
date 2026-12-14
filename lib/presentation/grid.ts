// Row/column operations for table cells (and the chart data grid). All functions return new arrays.
// Indexes out of range make move a no-op; delete never removes the last remaining row or column.

export type Grid = string[][];

const width = (g: Grid) => Math.max(1, ...g.map((r) => r.length));

export function normalize(g: Grid): Grid {
    const w = width(g);
    return g.map((r) => [...r, ...Array(w - r.length).fill("")]);
}

export function insertRow(g: Grid, at: number): Grid {
    const n = normalize(g);
    const out = [...n];
    out.splice(Math.max(0, Math.min(at, n.length)), 0, Array(width(n)).fill(""));
    return out;
}

export function deleteRow(g: Grid, at: number): Grid {
    const n = normalize(g);
    if (n.length <= 1 || at < 0 || at >= n.length) return n;
    return n.filter((_, i) => i !== at);
}

export function moveRow(g: Grid, from: number, to: number): Grid {
    const n = normalize(g);
    if (from < 0 || from >= n.length || to < 0 || to >= n.length || from === to) return n;
    const out = [...n];
    const [r] = out.splice(from, 1);
    out.splice(to, 0, r);
    return out;
}

export function insertCol(g: Grid, at: number): Grid {
    const n = normalize(g);
    const i = Math.max(0, Math.min(at, width(n)));
    return n.map((r) => [...r.slice(0, i), "", ...r.slice(i)]);
}

export function deleteCol(g: Grid, at: number): Grid {
    const n = normalize(g);
    if (width(n) <= 1 || at < 0 || at >= width(n)) return n;
    return n.map((r) => r.filter((_, j) => j !== at));
}

export function moveCol(g: Grid, from: number, to: number): Grid {
    const n = normalize(g);
    const w = width(n);
    if (from < 0 || from >= w || to < 0 || to >= w || from === to) return n;
    return n.map((r) => {
        const out = [...r];
        const [c] = out.splice(from, 1);
        out.splice(to, 0, c);
        return out;
    });
}
