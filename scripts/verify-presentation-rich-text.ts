import assert from "node:assert/strict";
import {
    applyTextEdit, clearRunKey, compactRuns, diffText, isRangeAll, normalizeRuns, rangeColor, replaceInRuns, runsOf, setPlainText,
    splitRunLines, styleAt, styleRange, wordRange, type TextRun,
} from "../lib/presentation/rich-text";

const join = (r: TextRun[]) => r.map((x) => x.t).join("");
// Every result must keep the invariant: runs spell the text, no empty runs, no equal neighbours.
function ok(r: TextRun[], text: string) {
    assert.equal(join(r), text, "runs spell the text");
    for (const x of r) assert.ok(x.t.length > 0, "no empty runs");
    for (let i = 1; i < r.length; i++) {
        const a = r[i - 1], b = r[i];
        assert.ok(a.b !== b.b || a.i !== b.i || a.u !== b.u || a.c !== b.c, "neighbours differ");
    }
    return r;
}

// ---- runsOf: missing runs = one plain run; inconsistent runs are ignored
assert.deepEqual(runsOf({ text: "Hi" }), [{ t: "Hi" }]);
assert.deepEqual(runsOf({ text: "" }), []);
assert.deepEqual(runsOf({ text: "Hi", runs: [{ t: "H", b: true }, { t: "i" }] }), [{ t: "H", b: true }, { t: "i" }]);
assert.deepEqual(runsOf({ text: "Hello", runs: [{ t: "H", b: true }] }), [{ t: "Hello" }], "stale runs fall back to plain text");

// ---- normalize: drops empty runs and undefined keys, merges equal neighbours
assert.deepEqual(normalizeRuns([{ t: "" }, { t: "a", b: true }, { t: "b", b: true, c: undefined }, { t: "", i: true }, { t: "c" }]), [{ t: "ab", b: true }, { t: "c" }]);

// ---- styleRange: split and merge
const plain: TextRun[] = [{ t: "Hello big world" }];
const bigBold = ok(styleRange(plain, 6, 9, { b: true }), "Hello big world");
assert.deepEqual(bigBold, [{ t: "Hello " }, { t: "big", b: true }, { t: " world" }]);
// extending the bold to touch "world" merges
const merged = ok(styleRange(bigBold, 9, 15, { b: true }), "Hello big world");
assert.deepEqual(merged, [{ t: "Hello " }, { t: "big world", b: true }]);
// null removes the override and merges back to one run
assert.deepEqual(ok(styleRange(merged, 0, 15, { b: null }), "Hello big world"), [{ t: "Hello big world" }]);
// colour one word inside a bold run
const red = ok(styleRange(merged, 10, 15, { c: "#FF0000" }), "Hello big world");
assert.deepEqual(red, [{ t: "Hello " }, { t: "big ", b: true }, { t: "world", b: true, c: "#FF0000" }]);
// empty / reversed / out-of-range ranges are safe
assert.deepEqual(styleRange(plain, 4, 4, { b: true }), plain);
assert.deepEqual(ok(styleRange(plain, 9, 6, { i: true }), "Hello big world"), [{ t: "Hello " }, { t: "big", i: true }, { t: " world" }]);
assert.deepEqual(ok(styleRange(plain, -5, 99, { u: true }), "Hello big world"), [{ t: "Hello big world", u: true }]);

// ---- toggle semantics
assert.equal(isRangeAll(bigBold, 6, 9, "b"), true, "whole selection bold");
assert.equal(isRangeAll(bigBold, 4, 9, "b"), false, "partly bold");
assert.equal(isRangeAll(plain, 0, 5, "b", true), true, "element-level bold counts");
assert.equal(isRangeAll([{ t: "ab", b: false }], 0, 2, "b", true), false, "run override beats the element");
const toggle = (r: TextRun[], s: number, e: number) => styleRange(r, s, e, { b: !isRangeAll(r, s, e, "b") });
const partial = ok(toggle(bigBold, 4, 9), "Hello big world");   // "o big" not all bold -> all bold
assert.equal(isRangeAll(partial, 4, 9, "b"), true);
const off = ok(toggle(partial, 4, 9), "Hello big world");       // all bold -> off
assert.equal(isRangeAll(off, 4, 9, "b"), false);
assert.equal(isRangeAll(off, 4, 5, "b"), false);

// ---- colour shown by a range
assert.equal(rangeColor(red, 10, 15, "#111111"), "#FF0000");
assert.equal(rangeColor(red, 0, 5, "#111111"), "#111111", "element colour where runs have none");
assert.equal(rangeColor(red, 8, 15, "#111111"), undefined, "mixed");

// ---- styleAt: the character before the caret (or after, at 0)
assert.deepEqual(styleAt(bigBold, 9), { b: true });
assert.deepEqual(styleAt(bigBold, 6), {});
assert.deepEqual(styleAt([{ t: "ab", i: true }], 0), { i: true });
assert.deepEqual(styleAt([], 0), {});

// ---- diff
assert.deepEqual(diffText("Hello", "Hello!"), { start: 5, end: 5, text: "!" });
assert.deepEqual(diffText("Hello", "Hllo"), { start: 1, end: 2, text: "" });
assert.deepEqual(diffText("aaa", "aaaa"), { start: 3, end: 3, text: "a" });
assert.deepEqual(diffText("same", "same"), { start: 4, end: 4, text: "" });

// ---- edits keep styles
// typing at the end of a bold word continues bold
assert.deepEqual(ok(applyTextEdit(bigBold, "Hello bigger world"), "Hello bigger world"), [{ t: "Hello " }, { t: "bigger", b: true }, { t: " world" }]);
// typing right before a bold word takes the plain style of the space before it
assert.deepEqual(ok(applyTextEdit(bigBold, "Hello Xbig world"), "Hello Xbig world"), [{ t: "Hello X" }, { t: "big", b: true }, { t: " world" }]);
// typing inside the bold word
assert.deepEqual(ok(applyTextEdit(bigBold, "Hello bXig world"), "Hello bXig world"), [{ t: "Hello " }, { t: "bXig", b: true }, { t: " world" }]);
// typing at position 0 takes the style of the first character
assert.deepEqual(ok(applyTextEdit([{ t: "big", b: true }, { t: " end" }], "Xbig end"), "Xbig end"), [{ t: "Xbig", b: true }, { t: " end" }]);
// deleting the whole styled word merges the neighbours
assert.deepEqual(ok(applyTextEdit(bigBold, "Hello  world"), "Hello  world"), [{ t: "Hello  world" }]);
// deleting across a boundary
assert.deepEqual(ok(applyTextEdit(bigBold, "Hellog world"), "Hellog world"), [{ t: "Hello" }, { t: "g", b: true }, { t: " world" }]);
// replacing a selection (or an autocorrected word): the new text takes the style of the first replaced character
assert.deepEqual(ok(applyTextEdit(red, "Hello big earth"), "Hello big earth"), [{ t: "Hello " }, { t: "big ", b: true }, { t: "earth", b: true, c: "#FF0000" }]);
// clearing everything, then typing into nothing
assert.deepEqual(applyTextEdit(bigBold, ""), []);
assert.deepEqual(applyTextEdit([], "new"), [{ t: "new" }]);
// newlines are ordinary characters
assert.deepEqual(ok(applyTextEdit(bigBold, "Hello big\n world"), "Hello big\n world"), [{ t: "Hello " }, { t: "big\n", b: true }, { t: " world" }]);

// ---- emoji / multi-byte (UTF-16 indices, like TextInput selections)
const em: TextRun[] = [{ t: "A😀B" }];
const emB = ok(styleRange(em, 1, 3, { b: true }), "A😀B");
assert.deepEqual(emB, [{ t: "A" }, { t: "😀", b: true }, { t: "B" }]);
// replacing one emoji with another that shares the high surrogate never splits a pair
const d = diffText("A😀B", "A😁B");
assert.deepEqual(d, { start: 1, end: 3, text: "😁" });
assert.deepEqual(ok(applyTextEdit(emB, "A😁B"), "A😁B"), [{ t: "A" }, { t: "😁", b: true }, { t: "B" }], "a replacement takes the style of what it replaces");
assert.deepEqual(ok(applyTextEdit(emB, "A😀😀B"), "A😀😀B"), [{ t: "A" }, { t: "😀😀", b: true }, { t: "B" }]);
assert.deepEqual(ok(applyTextEdit([{ t: "ব", b: true }, { t: "াংলা" }], "বাংলা!"), "বাংলা!"), [{ t: "ব", b: true }, { t: "াংলা!" }]);

// ---- word under the caret (strictly inside)
assert.deepEqual(wordRange("Hello big world", 7), [6, 9]);
assert.equal(wordRange("Hello big world", 6), null, "at the start of a word");
assert.equal(wordRange("Hello big world", 9), null, "at the end of a word");
assert.equal(wordRange("", 0), null);
assert.deepEqual(wordRange("a,b c", 1), [0, 3]);

// ---- clear one key from all runs (whole-box toolbar buttons)
assert.deepEqual(clearRunKey(red, "b"), [{ t: "Hello big " }, { t: "world", c: "#FF0000" }]);
assert.deepEqual(clearRunKey([{ t: "x", b: true }], "b"), [{ t: "x" }]);

// ---- compact: plain runs are not stored
assert.equal(compactRuns([{ t: "abc" }]), undefined);
assert.equal(compactRuns([]), undefined);
assert.deepEqual(compactRuns(bigBold), bigBold);

// ---- setPlainText keeps runs consistent
const el = { text: "Hello big world", runs: bigBold };
const p1 = setPlainText(el, "Hello big world!");
assert.equal(p1.text, "Hello big world!");
ok(p1.runs!, p1.text);
assert.deepEqual(setPlainText({ text: "a" }, "b"), { text: "b", runs: undefined });
assert.deepEqual(setPlainText({ text: "a", runs: [{ t: "a", b: true }] }, ""), { text: "", runs: undefined });

// ---- replace every occurrence: replacement takes the style of the match's first character
const lab: TextRun[] = [{ t: "Targets " }, { t: "November", b: true }, { t: " - 2026", c: "#FF0000" }, { t: " / November - 2026" }];
const rep = ok(replaceInRuns(lab, "November - 2026", "December - 2026"), "Targets December - 2026 / December - 2026");
assert.deepEqual(rep, [{ t: "Targets " }, { t: "December - 2026", b: true }, { t: " / December - 2026" }]);
assert.deepEqual(replaceInRuns(lab, "nothing here", "x"), lab);
assert.deepEqual(replaceInRuns(lab, "", "x"), lab);

// ---- lines for rendering / export
assert.deepEqual(splitRunLines([{ t: "a" }, { t: "b\nc", b: true }, { t: "\n" }]), [[{ t: "a" }, { t: "b", b: true }], [{ t: "c", b: true }], []]);
assert.deepEqual(splitRunLines([]), [[]]);

// ---- random edits never break the invariant
let seed = 7;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
let runs: TextRun[] = [{ t: "The quick brown fox" }];
for (let k = 0; k < 500; k++) {
    const text = join(runs);
    const a = rnd(text.length + 1), b = a + rnd(text.length - a + 1);
    if (k % 3 === 0) runs = styleRange(runs, a, b, [{ b: true }, { i: true }, { u: true }, { c: "#00AA00" }, { b: null, c: null }][rnd(5)]);
    else {
        const ins = ["", "x", "😀", "\n", "ab"][rnd(5)];
        const next = text.slice(0, a) + ins + text.slice(b);
        runs = applyTextEdit(runs, next);
        ok(runs, next);
    }
    ok(runs, join(runs));
}

console.log("presentation rich text: all assertions passed");
