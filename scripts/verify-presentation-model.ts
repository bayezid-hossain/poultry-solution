import assert from "node:assert/strict";
import {
    addSlide, applyCrop, panCrop, duplicateSlide, moveSlide, newDeck, removeSlide, resizeRect, rotateTo,
    SLIDE_H, SLIDE_W, updateElement, type Rect, type Slide,
} from "../lib/presentation/model";
import { chartTableSlide, photosSlide, sectionSlide, tableSlides, textSlide, titleSlide } from "../lib/presentation/layouts";
import { getTheme } from "../lib/presentation/themes";

// ---- model
const blank = (id: string): Slide => ({ id, type: "custom", layoutId: "blank", transition: "fade", elements: [] });
let deck = newDeck({ month: "2026-11", officerName: "Test Officer", themeId: "newhope" });
assert.equal(deck.slides.length, 0);
assert.equal(deck.title, "Monthly Presentation November - 2026");
deck = addSlide(deck, blank("a"));
deck = addSlide(deck, blank("b"));
deck = addSlide(deck, blank("c"), 1);
assert.deepEqual(deck.slides.map((s) => s.id), ["a", "c", "b"]);
deck = moveSlide(deck, 0, 2);
assert.deepEqual(deck.slides.map((s) => s.id), ["c", "b", "a"]);
deck = duplicateSlide(deck, "b");
assert.equal(deck.slides.length, 4);
assert.equal(deck.slides[2].type, "custom");
assert.notEqual(deck.slides[2].id, "b", "duplicate gets a new id");
deck = removeSlide(deck, "c");
assert.deepEqual(deck.slides.map((s) => s.id).slice(0, 1), ["b"]);

// updateElement is immutable and only touches the target
const withEl: Slide = { ...blank("x"), elements: [{ id: "t1", kind: "text", text: "Hi", x: 10, y: 10, w: 100, h: 40, rotation: 0, z: 1, style: {} }] };
let d2 = addSlide(newDeck({ month: "2026-11", officerName: "O", themeId: "newhope" }), withEl);
const before = d2;
d2 = updateElement(d2, "x", "t1", { x: 50 });
assert.equal(d2.slides[0].elements[0].x, 50);
assert.equal(before.slides[0].elements[0].x, 10, "original untouched");

// resize: corner keeps aspect, edge stretches one axis, never below 20 units, stays on the slide
const r: Rect = { x: 100, y: 100, w: 200, h: 100 };
assert.deepEqual(resizeRect(r, "br", 100, 0, true), { x: 100, y: 100, w: 300, h: 150 });
assert.deepEqual(resizeRect(r, "r", 100, 50, false), { x: 100, y: 100, w: 300, h: 100 });
assert.deepEqual(resizeRect(r, "b", 0, 60, false), { x: 100, y: 100, w: 200, h: 160 });
assert.deepEqual(resizeRect(r, "tl", 50, 0, true), { x: 150, y: 125, w: 150, h: 75 });
assert.equal(resizeRect(r, "r", -500, 0, false).w, 20);
assert.ok(resizeRect(r, "r", 5000, 0, false).x + resizeRect(r, "r", 5000, 0, false).w <= SLIDE_W);

// rotation: normalised to 0..359, snaps to 15 when asked
assert.equal(rotateTo(370, false), 10);
assert.equal(rotateTo(-30, false), 330);
assert.equal(rotateTo(52, true), 45);

// crop: clamped so at least 10% of the image stays visible
assert.deepEqual(applyCrop({ l: 0, t: 0, r: 0, b: 0 }, { l: 0.2, r: 0.1 }), { l: 0.2, t: 0, r: 0.1, b: 0 });
const c = applyCrop({ l: 0, t: 0, r: 0, b: 0 }, { l: 0.7, r: 0.5 });
assert.ok(1 - c.l - c.r >= 0.1 - 1e-9);
assert.equal(SLIDE_H, 720);

// ---- theme and layouts
const theme = getTheme("newhope");
assert.equal(theme.id, "newhope");
const ts = titleSlide({ title: "Monthly Presentation", subtitle: "November - 2026", presenter: "Test", department: "CBF Department" }, theme);
assert.equal(ts.type, "title");
assert.ok(ts.elements.some((e) => e.kind === "text" && e.text === "Monthly Presentation"));
assert.ok(ts.elements.some((e) => e.kind === "image"), "logo on title slide");

// tables split into continuation slides, header repeated
const rows = [["Farmer", "DOC"], ...Array.from({ length: 30 }, (_, i) => [`F${i}`, String(1000 + i)])];
const tbl = tableSlides({ title: "Running DOC", rows, headerRow: true, rowsPerSlide: 14, source: "runningStock" }, theme);
assert.equal(tbl.length, 3);
assert.equal(tbl[1].title, "Running DOC (continued)");
const t2 = tbl[1].elements.find((e) => e.kind === "table")!;
assert.equal(t2.kind === "table" && t2.rows[0][0], "Farmer", "header repeated on continuation");
assert.ok(tbl.every((s) => s.source === "runningStock"));

const ct = chartTableSlide({ title: "DOC Placement", chartType: "barTarget", categories: ["Jan", "Feb"], series: [{ name: "Actual", values: [1, 2] }, { name: "Target", values: [3, 4] }], source: "docByMonth" }, theme);
assert.ok(ct.elements.some((e) => e.kind === "chart"));
const ctTable = ct.elements.find((e) => e.kind === "table");
assert.ok(ctTable && ctTable.kind === "table" && ctTable.rows.length === 3, "chart data repeated as a table");

assert.equal(textSlide({ title: "Targets", body: "1. A\n2. B" }, theme).elements.filter((e) => e.kind === "text").length, 2);
assert.equal(photosSlide({ title: "Market Visit", count: 4 }, theme).elements.filter((e) => e.kind === "shape").length, 4);
assert.equal(sectionSlide({ title: "Analysis of Production Record" }, theme).type, "section");

// ---- review fixes
assert.deepEqual(resizeRect({ x: 0, y: 100, w: 200, h: 100 }, "l", -50, 0, false), { x: 0, y: 100, w: 200, h: 100 });
assert.deepEqual(resizeRect({ x: 100, y: 100, w: 200, h: 100 }, "l", -300, 0, false), { x: 0, y: 100, w: 300, h: 100 });
assert.deepEqual(resizeRect({ x: 1200, y: 0, w: 80, h: 100 }, "r", 100, 0, false), { x: 1200, y: 0, w: 80, h: 100 });
assert.deepEqual(resizeRect({ x: 1000, y: 500, w: 200, h: 100 }, "br", 200, 0, true), { x: 1000, y: 500, w: 280, h: 140 });
assert.deepEqual(resizeRect({ x: 50, y: 50, w: 200, h: 100 }, "tl", -200, 0, true), { x: 0, y: 25, w: 250, h: 125 });
assert.deepEqual(resizeRect({ x: 0, y: 0, w: 200, h: 100 }, "br", -190, 0, true), { x: 0, y: 0, w: 40, h: 20 });
const rr = resizeRect({ x: 600, y: 300, w: 200, h: 100 }, "tl", 0, -1000, true);
assert.ok(Math.abs(rr.w / rr.h - 2) < 1e-9 && Math.abs(rr.x + rr.w - 800) < 1e-9 && Math.abs(rr.y + rr.h - 400) < 1e-9);
assert.ok(Number.isFinite(resizeRect({ x: 0, y: 0, w: 0, h: 0 }, "br", 10, 10, true).w));

const ca = applyCrop({ l: 0, t: 0, r: 0.5, b: 0 }, { l: 0.7 });
assert.ok(Math.abs(ca.l - 0.4) < 1e-9 && ca.r === 0.5);
const pc1 = panCrop({ l: 0.1, t: 0, r: 0.3, b: 0 }, -0.2, 0);
assert.ok(Math.abs(pc1.l) < 1e-9 && Math.abs(pc1.r - 0.4) < 1e-9);
const pc2 = panCrop({ l: 0.1, t: 0, r: 0.3, b: 0 }, 0.5, 0);
assert.ok(Math.abs(pc2.l - 0.4) < 1e-9 && Math.abs(pc2.r) < 1e-9);

assert.equal(rotateTo(359.6, false), 0);
assert.equal(rotateTo(NaN, false), 0);

const dupDeck = addSlide(newDeck({ month: "2026-11", officerName: "O", themeId: "newhope" }), withEl);
const dup = duplicateSlide(dupDeck, "x");
assert.notEqual(dup.slides[1].elements[0].style, dup.slides[0].elements[0].style, "duplicate deep-copies elements");

const ctH = chartTableSlide({ title: "T", chartType: "bar", categories: ["a"], series: Array.from({ length: 6 }, (_, i) => ({ name: `s${i}`, values: [1] })) }, theme).elements.find((e) => e.kind === "table")!;
assert.ok(ctH.h <= 150);
assert.equal(sectionSlide({ title: "S" }, theme).elements.find((e) => e.kind === "shape")!.kind, "shape");

console.log("presentation model: all assertions passed");
