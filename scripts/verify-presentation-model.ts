import assert from "node:assert/strict";
import {
    addSlide, applyCrop, duplicateSlide, moveSlide, newDeck, removeSlide, resizeRect, rotateTo,
    SLIDE_H, SLIDE_W, updateElement, type Rect, type Slide,
} from "../lib/presentation/model";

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

console.log("presentation model: all assertions passed");
