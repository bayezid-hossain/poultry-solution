// Tests for merged table cells (lib/presentation/table-merge.ts) and the places that carry them: table slides,
// photo tables, report generators.
// Run: npx tsx scripts/verify-presentation-merge.ts
import assert from "node:assert/strict";
import { applyPhotoRows, normalizePhotoTable, photoTableForTable, photoTableSlides } from "../lib/presentation/ai-apply";
import * as G from "../lib/presentation/generators";
import { tableSlides } from "../lib/presentation/layouts";
import type { TableElement } from "../lib/presentation/model";
import {
    cleanMerges, deleteColT, deleteRowT, filledRows, insertColT, insertRowT, mergeAt, mergeCells, mergesOf, moveColT, moveRowT,
    normalizeTable, sliceTable, tablePage, unmergeCell, visibleCells, type MergedTable,
} from "../lib/presentation/table-merge";
import { getTheme } from "../lib/presentation/themes";
import { imageToTable } from "../lib/presentation/voice-apply";
import { buildDeck, carryOver, EMPTY_AUTO, refreshSource, type AutoData } from "../lib/presentation/templates";
import { insightSlides } from "../lib/presentation/ai-facts";

const theme = getTheme("newhope");
const tableOf = (s: { elements: { kind: string }[] }) => s.elements.find((e): e is TableElement => e.kind === "table")!;

// Farmer A has 3 cycles (rows 1-3), B one (row 4), C two (rows 5-6). Column 0 = farmer, 1 = DOC, 2 = stock.
const farm = (): MergedTable => normalizeTable([
    ["Farmer", "DOC", "Stock"],
    ["A", "100", "10"], ["", "200", ""], ["", "300", ""],
    ["B", "400", "40"],
    ["C", "500", "50"], ["", "600", ""],
], [{ r: 1, c: 0, rowSpan: 3, colSpan: 1 }, { r: 1, c: 2, rowSpan: 3, colSpan: 1 }, { r: 5, c: 0, rowSpan: 2, colSpan: 1 }, { r: 5, c: 2, rowSpan: 2, colSpan: 1 }]);
const col = (t: MergedTable, j: number) => t.rows.map((r) => r[j]);

// ---- cleaning
assert.deepEqual(cleanMerges(undefined, 3, 3), [], "older decks: none");
assert.deepEqual(cleanMerges("x", 3, 3), []);
assert.deepEqual(cleanMerges([{ r: 0, c: 0, rowSpan: 1, colSpan: 1 }], 3, 3), [], "a single cell is not a merge");
assert.deepEqual(cleanMerges([{ r: 1, c: 1, rowSpan: 9, colSpan: 9 }], 3, 3), [{ r: 1, c: 1, rowSpan: 2, colSpan: 2 }], "cut to the table");
assert.deepEqual(cleanMerges([{ r: 5, c: 0, rowSpan: 2, colSpan: 1 }, { r: -1, c: 0, rowSpan: 2, colSpan: 1 }, { r: 0.5, c: 0, rowSpan: 2, colSpan: 1 }], 3, 3), [], "outside / not whole");
assert.deepEqual(cleanMerges([{ r: 0, c: 0, rowSpan: 2, colSpan: 2 }, { r: 1, c: 1, rowSpan: 2, colSpan: 1 }, { r: 2, c: 0, rowSpan: 1, colSpan: 2 }], 3, 3),
    [{ r: 0, c: 0, rowSpan: 2, colSpan: 2 }, { r: 2, c: 0, rowSpan: 1, colSpan: 2 }], "overlap: the earlier wins");
const nt = normalizeTable([["a", "b", "c"], ["d", "e"]], [{ r: 0, c: 0, rowSpan: 2, colSpan: 2 }]);
assert.deepEqual(nt.rows, [["a", "", "c"], ["", "", ""]], "padded, covered cells blank");
assert.deepEqual(visibleCells(2, 3, nt.merges), [{ r: 0, c: 0, rowSpan: 2, colSpan: 2 }, { r: 0, c: 2, rowSpan: 1, colSpan: 1 }, { r: 1, c: 2, rowSpan: 1, colSpan: 1 }]);
assert.equal(mergeAt(nt.merges, 1, 1)?.r, 0);
assert.equal(mergeAt(nt.merges, 1, 2), undefined);
assert.deepEqual(col({ rows: filledRows(farm().rows, farm().merges), merges: [] }, 0), ["Farmer", "A", "A", "A", "B", "C", "C"], "filled rows repeat the text");
assert.deepEqual(mergesOf({ rows: [["a"]] }), []);

// ---- insert rows
{
    const t = insertRowT(farm(), 2); // inside A's span
    assert.equal(t.rows.length, 8);
    assert.deepEqual(mergeAt(t.merges, 1, 0), { r: 1, c: 0, rowSpan: 4, colSpan: 1 }, "inserting inside a span extends it");
    assert.deepEqual(t.rows[2], ["", "", ""], "new row is covered");
    assert.deepEqual(mergeAt(t.merges, 6, 0), { r: 6, c: 0, rowSpan: 2, colSpan: 1 }, "later spans move down");
    const above = insertRowT(farm(), 1); // above A
    assert.deepEqual(mergeAt(above.merges, 2, 0), { r: 2, c: 0, rowSpan: 3, colSpan: 1 });
    assert.equal(mergeAt(above.merges, 1, 0), undefined, "inserting above the span leaves it alone");
    const below = insertRowT(farm(), 4); // just under A's last row
    assert.deepEqual(mergeAt(below.merges, 1, 0), { r: 1, c: 0, rowSpan: 3, colSpan: 1 }, "inserting under the span leaves it alone");
}
// ---- delete rows
{
    const top = deleteRowT(farm(), 1); // A's first row (holds the text)
    assert.deepEqual(col(top, 0), ["Farmer", "A", "", "B", "C", ""], "text moves down to the next row");
    assert.deepEqual(col(top, 1), ["DOC", "200", "300", "400", "500", "600"]);
    assert.deepEqual(mergeAt(top.merges, 1, 0), { r: 1, c: 0, rowSpan: 2, colSpan: 1 }, "span shrinks");
    assert.equal(top.rows[1][2], "10", "stock text kept too");
    const mid = deleteRowT(farm(), 2);
    assert.deepEqual(mergeAt(mid.merges, 1, 0), { r: 1, c: 0, rowSpan: 2, colSpan: 1 });
    const c2 = deleteRowT(farm(), 6); // C's second row: C's span becomes one cell
    assert.equal(mergeAt(c2.merges, 5, 0), undefined, "a span down to one cell is no merge");
    assert.equal(c2.rows[5][0], "C");
    const one = normalizeTable([["a"]]);
    assert.deepEqual(deleteRowT(one, 0).rows, [["a"]], "never deletes the last row");
    const wide = normalizeTable([["h", "h2"], ["x", ""]], [{ r: 1, c: 0, rowSpan: 1, colSpan: 2 }]);
    assert.deepEqual(deleteRowT(wide, 1).merges, [], "a row's own horizontal merge goes with it");
}
// ---- move rows
{
    // inside its own span: stays merged, the text stays on top
    const inA = moveRowT(farm(), 1, 2);
    assert.equal(inA.at, 2);
    assert.deepEqual(col(inA, 1), ["DOC", "200", "100", "300", "400", "500", "600"]);
    assert.deepEqual(col(inA, 0), ["Farmer", "A", "", "", "B", "C", ""]);
    assert.deepEqual(mergeAt(inA.merges, 2, 0), { r: 1, c: 0, rowSpan: 3, colSpan: 1 });
    assert.equal(inA.rows[1][2], "10");
    const upInA = moveRowT(farm(), 3, 2);
    assert.deepEqual(col(upInA, 1), ["DOC", "100", "300", "200", "400", "500", "600"]);
    assert.deepEqual(mergeAt(upInA.merges, 3, 0), { r: 1, c: 0, rowSpan: 3, colSpan: 1 });
    // out of its span: the span shrinks, the row takes the farmer's name and stock
    const out = moveRowT(farm(), 3, 4);
    assert.equal(out.at, 4);
    assert.deepEqual(col(out, 1), ["DOC", "100", "200", "400", "300", "500", "600"]);
    assert.deepEqual(col(out, 0), ["Farmer", "A", "", "B", "A", "C", ""]);
    assert.deepEqual(col(out, 2), ["Stock", "10", "", "40", "10", "50", ""]);
    assert.deepEqual(mergeAt(out.merges, 1, 0), { r: 1, c: 0, rowSpan: 2, colSpan: 1 });
    assert.equal(mergeAt(out.merges, 4, 0), undefined);
    // the first row of a span moving up out of it
    const anchorUp = moveRowT(farm(), 1, 0);
    assert.deepEqual(col(anchorUp, 0), ["A", "Farmer", "A", "", "B", "C", ""]);
    assert.deepEqual(mergeAt(anchorUp.merges, 2, 0), { r: 2, c: 0, rowSpan: 2, colSpan: 1 });
    // never into another span: B moving up jumps above A's whole group, moving down jumps below C's
    const bUp = moveRowT(farm(), 4, 3);
    assert.equal(bUp.at, 1, "jumps over the span");
    assert.deepEqual(col(bUp, 0), ["Farmer", "B", "A", "", "", "C", ""]);
    assert.deepEqual(mergeAt(bUp.merges, 2, 0), { r: 2, c: 0, rowSpan: 3, colSpan: 1 }, "A's group unchanged");
    const bDown = moveRowT(farm(), 4, 5);
    assert.equal(bDown.at, 6);
    assert.deepEqual(col(bDown, 0), ["Farmer", "A", "", "", "C", "", "B"]);
    assert.deepEqual(mergeAt(bDown.merges, 4, 0), { r: 4, c: 0, rowSpan: 2, colSpan: 1 });
    // A's last row moving down meets C's group after B: it lands under B, before C
    const a3 = moveRowT(moveRowT(farm(), 4, 5), 3, 4); // B is now at 6; A's last row (3) -> 4 lands inside C [3..4] -> after C
    assert.equal(a3.at, 5);
    assert.deepEqual(col(a3, 0), ["Farmer", "A", "", "C", "", "A", "B"]);
    // horizontal merges travel with the row
    const h = normalizeTable([["h1", "h2", "h3"], ["wide", "", "x"], ["a", "b", "c"]], [{ r: 1, c: 0, rowSpan: 1, colSpan: 2 }]);
    const hm = moveRowT(h, 1, 2);
    assert.deepEqual(hm.rows, [["h1", "h2", "h3"], ["a", "b", "c"], ["wide", "", "x"]]);
    assert.deepEqual(hm.merges, [{ r: 2, c: 0, rowSpan: 1, colSpan: 2 }]);
    // plain tables move as before
    const plain = moveRowT(normalizeTable([["a"], ["b"], ["c"]]), 0, 2);
    assert.deepEqual(plain.rows, [["b"], ["c"], ["a"]]);
    assert.equal(plain.at, 2);
}
// ---- columns (the same rules, transposed)
{
    const t = normalizeTable([["Name", "Phone", "Area"], ["Rahim", "017", "Trishal"], ["Karim", "018", ""]], [{ r: 1, c: 2, rowSpan: 2, colSpan: 1 }, { r: 0, c: 0, rowSpan: 1, colSpan: 2 }]);
    const ins = insertColT(t, 1); // inside the header's horizontal span
    assert.deepEqual(ins.merges.find((m) => m.r === 0), { r: 0, c: 0, rowSpan: 1, colSpan: 3 });
    assert.deepEqual(ins.merges.find((m) => m.r === 1), { r: 1, c: 3, rowSpan: 2, colSpan: 1 });
    const del = deleteColT(t, 0);
    assert.equal(del.rows[0][0], "Name", "header text moves right with the span's first column gone");
    assert.deepEqual(del.merges, [{ r: 1, c: 1, rowSpan: 2, colSpan: 1 }]);
    const mv = moveColT(t, 2, 1); // Area left: jumps over the header span
    assert.equal(mv.at, 0);
    assert.deepEqual(mv.rows.map((r) => r[0]), ["Area", "Trishal", ""]);
    assert.deepEqual(mergeAt(mv.merges, 0, 1), { r: 0, c: 1, rowSpan: 1, colSpan: 2 });
}
// ---- merge / unmerge
{
    const t = normalizeTable([["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]]);
    const m = mergeCells(t, 0, 0, 0, 1);
    assert.deepEqual(m.rows[0], ["a b", "", "c"], "texts joined into the first cell");
    assert.deepEqual(m.merges, [{ r: 0, c: 0, rowSpan: 1, colSpan: 2 }]);
    const grown = mergeCells(m, 1, 1, 0, 2); // cuts through the merge: grows to take it in
    assert.deepEqual(grown.merges, [{ r: 0, c: 0, rowSpan: 2, colSpan: 3 }]);
    assert.equal(grown.rows[0][0], "a b c d e f", "row by row");
    assert.deepEqual(grown.rows[1], ["", "", ""]);
    const same = normalizeTable([["x", "1"], ["x", "2"]]);
    assert.equal(mergeCells(same, 0, 0, 1, 0).rows[0][0], "x", "equal texts are not repeated");
    assert.deepEqual(mergeCells(t, 1, 1, 1, 1), t, "one cell: nothing to merge");
    const un = unmergeCell(grown, 1, 2);
    assert.deepEqual(un.merges, [], "unmerge from any covered cell");
    assert.equal(un.rows[0][0], grown.rows[0][0], "text stays in the first cell");
    assert.deepEqual(unmergeCell(t, 0, 0), t);
}
// ---- pieces and continuation slides
{
    const f = farm();
    const s = sliceTable(f, 2, 6); // starts inside A's span
    assert.deepEqual(col(s, 0), ["A", "", "B", "C"], "a span cut at the top repeats its text");
    assert.deepEqual(col(s, 2), ["10", "", "40", "50"]);
    assert.deepEqual(mergeAt(s.merges, 0, 0), { r: 0, c: 0, rowSpan: 2, colSpan: 1 });
    assert.equal(mergeAt(s.merges, 3, 0), undefined, "C's span cut to one row");
    const p2 = tablePage(f, 1, 2, 6); // header + body rows 2..5 (table rows 3..6)
    assert.deepEqual(col(p2, 0), ["Farmer", "A", "B", "C", ""]);
    assert.deepEqual(mergeAt(p2.merges, 4, 0), { r: 3, c: 0, rowSpan: 2, colSpan: 1 });
    assert.equal(mergeAt(p2.merges, 1, 0), undefined, "A's last row alone on this page");
    // tableSlides: 2 body rows per slide -> A's group split over two slides, the name on both
    const slides = tableSlides({ title: "Stock", rows: f.rows, merges: f.merges, headerRow: true, rowsPerSlide: 2 }, theme);
    assert.equal(slides.length, 3);
    const [t1, t2, t3] = slides.map(tableOf);
    assert.deepEqual(col({ rows: t1.rows, merges: [] }, 0), ["Farmer", "A", ""]);
    assert.deepEqual(t1.merges, [{ r: 1, c: 0, rowSpan: 2, colSpan: 1 }, { r: 1, c: 2, rowSpan: 2, colSpan: 1 }]);
    assert.deepEqual(col({ rows: t2.rows, merges: [] }, 0), ["Farmer", "A", "B"], "continued: the farmer's name repeated on top");
    assert.equal(t2.merges, undefined, "a one-row piece is no merge");
    assert.deepEqual(t3.merges?.length, 2);
    assert.equal(slides[1].title, "Stock (continued)");
    assert.equal(tableOf(tableSlides({ title: "x", rows: [["a"], ["b"]], headerRow: true }, theme)[0]).merges, undefined, "no merges: no key");
}
// ---- photo tables
{
    // a register: farmer name once over two cycle rows, one empty row between (dropped), header row 0
    const read = [["Farmer", "DOC"], ["Rahim", "100"], ["", "200"], ["", ""], ["Karim", "300"]];
    const merges = [{ r: 1, c: 0, rowSpan: 2, colSpan: 1 }];
    const t = normalizePhotoTable(read, merges);
    assert.deepEqual(t.rows, [["Farmer", "DOC"], ["Rahim", "100"], ["", "200"], ["Karim", "300"]]);
    assert.deepEqual(t.merges, merges);
    // a covered-only row inside a span is kept (it would look empty)
    const covered = normalizePhotoTable([["H", "x"], ["A", "1"], ["", ""], ["B", "2"]], [{ r: 1, c: 0, rowSpan: 2, colSpan: 1 }]);
    assert.equal(covered.rows.length, 4);
    assert.deepEqual(covered.merges, [{ r: 1, c: 0, rowSpan: 2, colSpan: 1 }]);
    // merges after a dropped row move up; spans cut to the width
    const shifted = normalizePhotoTable([["H", "x"], ["", ""], ["A", "1"], ["", "2"]], [{ r: 2, c: 0, rowSpan: 2, colSpan: 5 }], 2);
    assert.deepEqual(shifted.merges, [{ r: 1, c: 0, rowSpan: 2, colSpan: 2 }]);
    assert.deepEqual(shifted.rows, [["H", "x"], ["A", ""], ["", ""]], "covered cells blank");
    assert.deepEqual(normalizePhotoTable([["a", "b"]], "garbage").merges, []);
    // fill a table: hinted header dropped, merges follow
    const base = tableSlides({ title: "Farmers", rows: [["Farmer", "DOC"], ["old", ""]], headerRow: true }, theme)[0];
    const filled = photoTableForTable(tableOf(base), read, merges, true);
    assert.deepEqual(filled.rows[0], ["Farmer", "DOC"]);
    assert.deepEqual(filled.merges, merges, "header replaced by the table's own: indexes unchanged");
    const applied = applyPhotoRows(base, tableOf(base).id, filled.rows, theme, filled.merges);
    assert.deepEqual(tableOf(applied.slide).merges, merges);
    assert.equal(applied.extra.length, 0);
    // a long register: the span over the page break is split and the name repeated on the "(continued)" slide
    const long = [["Farmer", "DOC"], ...Array.from({ length: 20 }, (_, i) => [i === 0 ? "Big farm" : "", String(i)])];
    const lm = [{ r: 1, c: 0, rowSpan: 20, colSpan: 1 }];
    const ns = photoTableSlides(long, theme, lm);
    assert.equal(ns.length, 2);
    assert.deepEqual(tableOf(ns[0]).merges, [{ r: 1, c: 0, rowSpan: 14, colSpan: 1 }]);
    assert.equal(tableOf(ns[1]).rows[1][0], "Big farm");
    assert.deepEqual(tableOf(ns[1]).merges, [{ r: 1, c: 0, rowSpan: 6, colSpan: 1 }]);
    // without merges (older servers, voice rows): the table keeps only its header merges
    const plain = applyPhotoRows(base, tableOf(base).id, [["Farmer", "DOC"], ["A", "1"]], theme);
    assert.equal(tableOf(plain.slide).merges, undefined);
    // convert a picture: merges carried into the new table
    const pic = { ...base, elements: [...base.elements.filter((e) => e.kind !== "table"), { id: "img", kind: "image" as const, uri: "file:///p.jpg", naturalW: 10, naturalH: 10, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 64, y: 130, w: 800, h: 300, rotation: 0, z: 2, style: {} }] };
    const conv = imageToTable(pic, "img", read, theme, merges);
    assert.deepEqual(tableOf(conv.slide).merges, merges);
}
// ---- reports
{
    const active = { items: [
        { farmerId: "a", farmerName: "MAIMUNA POULTRY", doc: 1480, age: 30, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
        { farmerId: "a", farmerName: "MAIMUNA POULTRY", doc: 1200, age: 1, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
        { farmerId: "b", farmerName: "BABUL", doc: 900, age: 12, farmerMainStock: 20, mainStockUpdatedAt: "2026-11-28T10:00:00Z" },
        { farmerId: "a", farmerName: "MAIMUNA POULTRY", doc: 1000, age: 15, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
    ] };
    const t = tableOf(G.runningStock(active, theme)[0]);
    assert.deepEqual(t.rows.map((r) => r[0]), ["Farmer", "BABUL", "MAIMUNA POULTRY", "", ""]);
    assert.deepEqual(t.rows[0], ["Farmer", "DOC", "Age", "Main Stock (bags)"], "no Last Stock Updated column");
    assert.deepEqual(t.rows[2], ["MAIMUNA POULTRY", "1200", "1", "186.00"]);
    assert.deepEqual(t.rows[3], ["", "1000", "15", ""]);
    assert.deepEqual(t.merges, [{ r: 2, c: 0, rowSpan: 3, colSpan: 1 }, { r: 2, c: 3, rowSpan: 3, colSpan: 1 }],
        "farmer name and main stock merged over the farmer's cycles");
    const single = tableOf(G.runningStock({ items: [active.items[2]] }, theme)[0]);
    assert.equal(single.merges, undefined, "one cycle each: no merges");
    // the report through "From last month" (carryOver) and "Update from my data" (refreshSource)
    const auto = { ...EMPTY_AUTO, active } as AutoData;
    const deck = buildDeck({ month: "2026-11", officerName: "T", department: "D", themeId: "newhope", targets: {}, auto });
    const rs = (d: typeof deck) => d.slides.filter((x) => x.source === "runningStock").map(tableOf);
    assert.equal(rs(deck)[0].merges?.length, 2);
    const next = carryOver(deck, { month: "2026-12", auto, targets: {} });
    assert.deepEqual(rs(next)[0].merges, rs(deck)[0].merges, "carried over: merges rebuilt");
    const refreshed = refreshSource(deck, "runningStock", { ...auto, active: { items: [active.items[2]] } } as AutoData);
    assert.equal(rs(refreshed)[0].merges, undefined, "updated from data with one cycle each: merges gone");
    // AI facts see the farmer's name on every cycle row
    const facts = insightSlides({ ...deck, slides: deck.slides.filter((x) => x.source === "runningStock").map((x) => ({ ...x, source: "productionRecord" })) });
    assert.deepEqual(facts[0]?.rows?.slice(1).map((r) => r[0]), ["BABUL", "MAIMUNA POULTRY", "MAIMUNA POULTRY", "MAIMUNA POULTRY"]);
}
console.log("presentation merge checks passed");
