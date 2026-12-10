# Presentation Builder (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Officers can create a monthly presentation on their phone (automatic slides filled from the existing APIs plus manual slides), edit it (text, tables, chart data, images with move, resize, stretch, rotate and crop), add, delete and reorder slides, present it full-screen, and export a `.pptx`.

**Architecture:** A deck is a JSON document (`lib/presentation/model.ts`) stored in the app's documents folder. Pure generators turn API responses into slides. One React Native renderer (`SlideCanvas`) draws a 1280x720 slide scaled to the screen for editing, thumbnails and presenting. The `.pptx` writer converts the same JSON with `pptxgenjs`. Animations, extra themes and layout variants are Phase 2 and are not in this plan.

**Tech Stack:** Expo SDK 54, React Native 0.81, expo-router, NativeWind, react-native-gesture-handler 2.28, react-native-reanimated 4.1, react-native-svg 15, expo-image, expo-file-system/legacy, expo-sharing, new: expo-image-picker, expo-image-manipulator, pptxgenjs, jszip. Tests are `tsx` + `node:assert` scripts (repo convention, see `scripts/verify-farmer-visit.ts`).

**Spec:** `docs/superpowers/specs/2026-12-08-presentation-builder-design.md`

## Refinements made while planning (read before starting)

1. **Element shape.** The spec sketched `SlideElement` with a separate `content` object. This plan flattens it into a discriminated union on `kind` (for example an image element has `uri`, `crop` directly). Same information, simpler code.
2. **Image crop in the export.** `pptxgenjs` crop options are unreliable, so the exporter bakes crop and flip into the exported image with `expo-image-manipulator`. The deck keeps the original photo, so crop stays fully editable in the app.
3. **Automatic slides in Phase 1:** title, contents, DOC placement by month (with targets), target vs achievement, area-wise volume, running DOC and feed stock, empty farmers, this month's production record, Jan-Dec performance, feed by month, FCR by month, price summary. The remaining reference slides start as editable manual templates (tables, text, photos, section dividers).
4. **Data calls** use `trpc.useUtils()` and `utils.officer.<router>.<procedure>.fetch(...)`, the pattern already used in `app/(drawer)/reports.tsx`.
5. **Files** use `expo-file-system/legacy` (same as `lib/export.ts`).

## Coordinate and unit rules (used everywhere)

- Slide space is 1280 x 720 units. On a phone the canvas width `W` maps 1280 units to `W` pixels: `scale = W / 1280`.
- PowerPoint slide is 13.333 x 7.5 inches. `inches = units / 96`. Font sizes are stored in points as they appear on a 720-unit tall slide, so the app draws `fontSize * (720 / 540) * scale` pixels (540 pt is the slide height) and the export uses `fontSize` directly.

## File Structure

| File | Responsibility |
|---|---|
| `lib/presentation/model.ts` | Types, constants, ids, immutable deck/slide/element helpers, resize/rotate/crop maths |
| `lib/presentation/themes.ts` | Theme tokens (Phase 1: New Hope Green) |
| `lib/presentation/layouts.ts` | Standard rectangles and slide builders (title, header, table, chart+table, text, photos, section) |
| `lib/presentation/generators.ts` | Pure functions: API data to slides |
| `lib/presentation/templates.ts` | Default deck (reference structure) and "start from last month" |
| `lib/presentation/fetch-data.ts` | Calls the APIs and runs the generators |
| `lib/presentation/storage.ts` | Deck and photo persistence behind a small file adapter |
| `lib/presentation/pptx.ts` | Deck to `.pptx` (base64) |
| `lib/presentation/export.ts` | App-side export: bake crops, build pptx, write and share |
| `components/presentation/SlideCanvas.tsx` | Renders a slide; optional selection callbacks |
| `components/presentation/ChartView.tsx` | SVG bar / bar+target / line charts |
| `components/presentation/ElementHandles.tsx` | Selection box, resize, stretch, rotate, crop gestures |
| `components/presentation/ElementToolbar.tsx` | Tools for the selected element kind |
| `app/(drawer)/presentations/index.tsx` | Deck list and new deck |
| `app/(drawer)/presentations/[deckId]/index.tsx` | Slide sorter |
| `app/(drawer)/presentations/[deckId]/edit.tsx` | Slide editor |
| `app/(drawer)/presentations/[deckId]/present.tsx` | Presenter |
| `assets/presentation/new-hope-logo.png` | Logo used by the theme |
| `scripts/verify-presentation.ts` | Unit tests for model, layouts, generators, templates |
| `scripts/verify-presentation-storage.ts` | Storage tests with an in-memory adapter |
| `scripts/verify-presentation-pptx.ts` | Builds a sample `.pptx` for the PowerPoint check |
| `scripts/check-pptx.ps1` | Opens the sample in PowerPoint (COM) and asserts its content |

---

### Task 0: Branch, dependencies, logo asset

- [ ] **Step 1:** Create the branch from `main`:

```bash
cd /c/Users/amiba/Projects/poultry-solution && git switch main && git pull --ff-only && git switch -c feat/presentation-builder
```

- [ ] **Step 2:** Install dependencies (Expo picks SDK-compatible versions):

```bash
npx expo install expo-image-picker expo-image-manipulator
npm install pptxgenjs@3.12.0 jszip@3.10.1
```

Expected: `package.json` gains the four packages. `npx expo-doctor` shows no new failures.

- [ ] **Step 3:** Extract the New Hope logo from the reference deck into `assets/presentation/new-hope-logo.png` (it is `ppt/media/` PNG of 231x255 px used on slide 1):

```bash
mkdir -p assets/presentation && python -I - <<'EOF'
import zipfile, re
z = zipfile.ZipFile("Nafi-Ul-Habib_Nov_2026.pptx")
rels = z.read("ppt/slides/_rels/slide1.xml.rels").decode()
target = [t for t in re.findall(r'Target="\.\./media/([^"]+\.png)"', rels)][0]
open("assets/presentation/new-hope-logo.png", "wb").write(z.read("ppt/media/" + target))
print("logo:", target)
EOF
```

If the reference file is not in the repo root, ask the user for it; do not commit the `.pptx` (it is git-ignored).

- [ ] **Step 4:** Commit `package.json`, `package-lock.json`, `assets/presentation/new-hope-logo.png`: `feat(presentations): add dependencies and logo asset`.

---

### Task 1: Spike, does pptxgenjs run in the app?

Goal: prove `pptxgenjs` can build a `.pptx` under Hermes before building on it.

**Files:** Create (temporary) `app/(drawer)/pptx-spike.tsx`.

- [ ] **Step 1:** Write the spike screen:

```tsx
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import PptxGenJS from "pptxgenjs";
import { useState } from "react";
import { View } from "react-native";

export default function PptxSpike() {
    const [status, setStatus] = useState("idle");
    const run = async () => {
        try {
            setStatus("building");
            const pptx = new PptxGenJS();
            pptx.layout = "LAYOUT_WIDE";
            const s = pptx.addSlide();
            s.addText("Spike works", { x: 1, y: 1, w: 8, h: 1, fontSize: 32, color: "1F5F3A" });
            s.addChart(pptx.ChartType.bar, [{ name: "Actual", labels: ["Jan", "Feb"], values: [37300, 38000] }], { x: 1, y: 2.5, w: 8, h: 4 });
            const b64 = (await pptx.write({ outputType: "base64" })) as string;
            const uri = FileSystem.cacheDirectory + "spike.pptx";
            await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
            setStatus(`ok ${b64.length} chars`);
            await Sharing.shareAsync(uri, { mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
        } catch (e: any) {
            setStatus("FAILED: " + (e?.message ?? String(e)));
        }
    };
    return (
        <View className="flex-1 items-center justify-center gap-4 bg-background p-6">
            <Button onPress={run}><Text>Build spike pptx</Text></Button>
            <Text selectable>{status}</Text>
        </View>
    );
}
```

- [ ] **Step 2:** Run on the device (`npx expo run:android` or Metro with the existing dev build), open `/pptx-spike`, tap the button.
  - **Pass:** status `ok ...`, share sheet opens, and the file (pulled with `adb pull` or shared to a PC) opens in PowerPoint with the text and a bar chart. Continue with the plan as written.
  - **Fail** (for example missing `Buffer`, `fs`, `image-size` errors): add a polyfill (`npm i buffer` and `global.Buffer = require("buffer").Buffer` at the top of `lib/presentation/pptx.ts`) and retry once. If it still fails, switch `lib/presentation/pptx.ts` (Task 7) to run inside an Expo DOM component (`'use dom'`), see the `expo:use-dom` skill, keeping the same `buildPptxBase64(deck, images)` signature.
- [ ] **Step 3:** Record the result (pass, or which fallback) in the PR description. Delete `app/(drawer)/pptx-spike.tsx`. Commit nothing from the spike except any polyfill decision.

---

### Task 2: Deck model and helpers (test first)

**Files:** Create `lib/presentation/model.ts`; Create `scripts/verify-presentation.ts`.

- [ ] **Step 1: Write the failing tests** (`scripts/verify-presentation.ts`, the file grows in later tasks; keep each section):

```ts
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
```

- [ ] **Step 2:** `npx tsx scripts/verify-presentation.ts`. Expected: FAIL, cannot find `../lib/presentation/model`.

- [ ] **Step 3: Implement** `lib/presentation/model.ts`:

```ts
export const SLIDE_W = 1280;
export const SLIDE_H = 720;
export const MIN_SIZE = 20;

export type Rect = { x: number; y: number; w: number; h: number };
export type Crop = { l: number; t: number; r: number; b: number };
export type Handle = "tl" | "t" | "tr" | "r" | "br" | "b" | "bl" | "l";

export type ElementStyle = {
    fontSize?: number;          // points on a 7.5in tall slide
    bold?: boolean;
    italic?: boolean;
    color?: string;             // "#RRGGBB"
    fill?: string;              // "#RRGGBB" background / shape fill
    align?: "left" | "center" | "right";
    bullets?: boolean;
    font?: "title" | "body";
    radius?: number;            // units
    borderColor?: string;
};

type Base = Rect & { id: string; rotation: number; z: number; style: ElementStyle; locked?: boolean };

export type TextElement = Base & { kind: "text"; text: string };
export type ImageElement = Base & { kind: "image"; uri: string; naturalW: number; naturalH: number; crop: Crop; flipH: boolean; flipV: boolean };
export type TableElement = Base & { kind: "table"; rows: string[][]; headerRow: boolean };
export type ChartType = "bar" | "barTarget" | "line";
export type ChartSeries = { name: string; values: (number | null)[] };
export type ChartElement = Base & { kind: "chart"; chartType: ChartType; categories: string[]; series: ChartSeries[]; showValues: boolean };
export type ShapeElement = Base & { kind: "shape"; shape: "rect" | "roundRect" | "ellipse" | "line" };
export type SlideElement = TextElement | ImageElement | TableElement | ChartElement | ShapeElement;

export type SlideType = "title" | "contents" | "section" | "text" | "table" | "chart" | "chartTable" | "photos" | "image" | "custom";
export type Slide = {
    id: string;
    type: SlideType;
    layoutId: string;
    source?: string;            // generator key for automatic slides
    title?: string;             // used by the contents slide
    transition: "none" | "fade" | "push";
    elements: SlideElement[];
    hidden?: boolean;
};

export type Deck = {
    id: string;
    title: string;
    month: string;              // "YYYY-MM"
    officerName: string;
    themeId: string;
    slides: Slide[];
    createdAt: string;
    updatedAt: string;
    carriedFromDeckId?: string;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return `${MONTHS[m - 1]} - ${y}`;
};

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newDeck(p: { month: string; officerName: string; themeId: string }): Deck {
    const now = new Date().toISOString();
    return { id: newId(), title: `Monthly Presentation ${monthLabel(p.month)}`, month: p.month, officerName: p.officerName, themeId: p.themeId, slides: [], createdAt: now, updatedAt: now };
}

const touch = (d: Deck): Deck => ({ ...d, updatedAt: new Date().toISOString() });

export function addSlide(deck: Deck, slide: Slide, index = deck.slides.length): Deck {
    const slides = [...deck.slides];
    slides.splice(index, 0, slide);
    return touch({ ...deck, slides });
}

export function removeSlide(deck: Deck, slideId: string): Deck {
    return touch({ ...deck, slides: deck.slides.filter((s) => s.id !== slideId) });
}

export function moveSlide(deck: Deck, from: number, to: number): Deck {
    const slides = [...deck.slides];
    const [s] = slides.splice(from, 1);
    slides.splice(to, 0, s);
    return touch({ ...deck, slides });
}

export function duplicateSlide(deck: Deck, slideId: string): Deck {
    const i = deck.slides.findIndex((s) => s.id === slideId);
    if (i < 0) return deck;
    const src = deck.slides[i];
    const copy: Slide = { ...src, id: newId(), elements: src.elements.map((e) => ({ ...e, id: newId() })) };
    return addSlide(deck, copy, i + 1);
}

export function updateSlide(deck: Deck, slideId: string, patch: Partial<Slide>): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s)) });
}

export function updateElement(deck: Deck, slideId: string, elementId: string, patch: Partial<SlideElement>): Deck {
    return touch({
        ...deck,
        slides: deck.slides.map((s) =>
            s.id !== slideId ? s : { ...s, elements: s.elements.map((e) => (e.id === elementId ? ({ ...e, ...patch } as SlideElement) : e)) },
        ),
    });
}

export function addElement(deck: Deck, slideId: string, el: SlideElement): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, elements: [...s.elements, el] } : s)) });
}

export function removeElement(deck: Deck, slideId: string, elementId: string): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, elements: s.elements.filter((e) => e.id !== elementId) } : s)) });
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Resize from a handle. Corner + keepAspect scales both axes by the dominant drag; edges stretch one axis.
export function resizeRect(r: Rect, handle: Handle, dx: number, dy: number, keepAspect: boolean): Rect {
    let { x, y, w, h } = r;
    const left = handle.includes("l"), right = handle.includes("r"), top = handle.includes("t"), bottom = handle.includes("b");
    if (keepAspect && (left || right) && (top || bottom)) {
        const sx = (right ? dx : -dx) / w;
        const sy = (bottom ? dy : -dy) / h;
        const s = Math.abs(sx) >= Math.abs(sy) ? sx : sy;
        const nw = Math.max(MIN_SIZE, w * (1 + s));
        const nh = Math.max(MIN_SIZE, h * (1 + s));
        if (left) x += w - nw;
        if (top) y += h - nh;
        w = nw; h = nh;
    } else {
        if (right) w = Math.max(MIN_SIZE, w + dx);
        if (bottom) h = Math.max(MIN_SIZE, h + dy);
        if (left) { const nw = Math.max(MIN_SIZE, w - dx); x += w - nw; w = nw; }
        if (top) { const nh = Math.max(MIN_SIZE, h - dy); y += h - nh; h = nh; }
    }
    w = Math.min(w, SLIDE_W); h = Math.min(h, SLIDE_H);
    x = clamp(x, 0, SLIDE_W - w); y = clamp(y, 0, SLIDE_H - h);
    return { x, y, w, h };
}

export function rotateTo(deg: number, snap: boolean): number {
    let d = ((deg % 360) + 360) % 360;
    if (snap) d = (Math.round(d / 15) * 15) % 360;
    return Math.round(d);
}

// Keep at least 10% of the image visible on each axis.
export function applyCrop(c: Crop, patch: Partial<Crop>): Crop {
    const n = { ...c, ...patch };
    const fix = (a: number, b: number): [number, number] => {
        a = clamp(a, 0, 0.9); b = clamp(b, 0, 0.9);
        if (1 - a - b < 0.1) b = Math.max(0, 0.9 - a);
        return [a, b];
    };
    const [l, r] = fix(n.l, n.r);
    const [t, b] = fix(n.t, n.b);
    return { l, t, r, b };
}
```

- [ ] **Step 4:** `npx tsx scripts/verify-presentation.ts` → `presentation model: all assertions passed`.
- [ ] **Step 5:** Commit `lib/presentation/model.ts scripts/verify-presentation.ts`: `feat(presentations): deck model and editing maths`.

---

### Task 3: Theme and layouts (test first)

**Files:** Create `lib/presentation/themes.ts`, `lib/presentation/layouts.ts`; extend `scripts/verify-presentation.ts`.

- [ ] **Step 1: Append failing tests** to `scripts/verify-presentation.ts` (before the final `console.log`, which you move to the end):

```ts
import { chartTableSlide, photosSlide, sectionSlide, tableSlides, textSlide, titleSlide } from "../lib/presentation/layouts";
import { getTheme } from "../lib/presentation/themes";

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
```

- [ ] **Step 2:** Run, expect FAIL (missing modules).

- [ ] **Step 3: Implement** `lib/presentation/themes.ts`:

```ts
export type Theme = {
    id: string;
    name: string;
    background: string;
    titleBackground: string;     // title and section slides
    titleColor: string;
    bodyColor: string;
    mutedColor: string;
    accent: string;
    accent2: string;
    onAccent: string;
    tableHeaderFill: string;
    tableHeaderColor: string;
    tableStripe: string;
    chartColors: string[];
    titleFont: string;
    bodyFont: string;
};

// Matches the reference monthly deck (New Hope green).
export const NEW_HOPE_GREEN: Theme = {
    id: "newhope",
    name: "New Hope Green",
    background: "#F7FAF7",
    titleBackground: "#14432A",
    titleColor: "#1F5F3A",
    bodyColor: "#1F2933",
    mutedColor: "#5B6770",
    accent: "#7DC142",
    accent2: "#1F5F3A",
    onAccent: "#FFFFFF",
    tableHeaderFill: "#1F5F3A",
    tableHeaderColor: "#FFFFFF",
    tableStripe: "#EEF6EA",
    chartColors: ["#7DC142", "#1F5F3A", "#F2A93B", "#3B82F6"],
    titleFont: "Calibri",
    bodyFont: "Calibri",
};

const THEMES: Record<string, Theme> = { [NEW_HOPE_GREEN.id]: NEW_HOPE_GREEN };
export const getTheme = (id: string): Theme => THEMES[id] ?? NEW_HOPE_GREEN;
export const listThemes = (): Theme[] => Object.values(THEMES);
```

- [ ] **Step 4: Implement** `lib/presentation/layouts.ts`:

```ts
import { newId, type ChartSeries, type ChartType, type ImageElement, type Slide, type SlideElement, type TableElement, type TextElement } from "./model";
import type { Theme } from "./themes";

// Logo asset key; the renderer and exporter resolve it (see SlideCanvas and export.ts).
export const LOGO_URI = "asset:new-hope-logo";

const text = (t: string, r: { x: number; y: number; w: number; h: number }, style: TextElement["style"], z = 2): TextElement =>
    ({ id: newId(), kind: "text", text: t, ...r, rotation: 0, z, style });

const logo = (r = { x: 1160, y: 22, w: 92, h: 102 }): ImageElement =>
    ({ id: newId(), kind: "image", uri: LOGO_URI, naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, ...r, rotation: 0, z: 5, style: {}, locked: true });

const header = (title: string, theme: Theme): SlideElement[] => [
    text(title, { x: 64, y: 34, w: 1060, h: 72 }, { fontSize: 30, bold: true, color: theme.titleColor, font: "title" }),
    logo(),
];

const base = (type: Slide["type"], layoutId: string, title: string, elements: SlideElement[], source?: string): Slide =>
    ({ id: newId(), type, layoutId, title, source, transition: "fade", elements });

export function titleSlide(p: { title: string; subtitle: string; presenter: string; department: string }, theme: Theme): Slide {
    return base("title", "title", p.title, [
        logo({ x: 76, y: 62, w: 116, h: 128 }),
        text(p.title, { x: 76, y: 240, w: 900, h: 80 }, { fontSize: 44, bold: true, color: "#FFFFFF", font: "title" }),
        text(p.subtitle, { x: 76, y: 322, w: 900, h: 80 }, { fontSize: 44, bold: true, color: theme.accent, font: "title" }),
        text("Presented by:", { x: 76, y: 458, w: 600, h: 30 }, { fontSize: 12, bold: true, color: "#CFE7C4" }),
        text(p.presenter, { x: 76, y: 500, w: 900, h: 46 }, { fontSize: 22, bold: true, color: "#FFFFFF" }),
        text(p.department, { x: 76, y: 556, w: 900, h: 36 }, { fontSize: 14, color: "#DDEBD8" }),
    ]);
}

export function sectionSlide(p: { title: string }, theme: Theme): Slide {
    return base("section", "section", p.title, [
        logo({ x: 90, y: 64, w: 100, h: 110 }),
        { id: newId(), kind: "shape", shape: "rect", x: 90, y: 222, w: 24, h: 24, rotation: 0, z: 1, style: { fill: theme.accent, radius: 12 } },
        text(p.title, { x: 90, y: 260, w: 640, h: 200 }, { fontSize: 40, bold: true, color: "#FFFFFF", font: "title" }),
        { id: newId(), kind: "shape", shape: "roundRect", x: 790, y: 150, w: 420, h: 420, rotation: 0, z: 1, style: { fill: "#FFFFFF22", radius: 24 } },
    ]);
}

export function contentsSlide(p: { items: string[] }, theme: Theme): Slide {
    const half = Math.ceil(p.items.length / 2);
    const items: SlideElement[] = p.items.map((t, i) => {
        const col = i < half ? 0 : 1, row = i < half ? i : i - half;
        return text(`${i + 1}. ${t}`, { x: 64 + col * 590, y: 140 + row * 74, w: 560, h: 58 }, { fontSize: 16, bold: true, color: theme.bodyColor, fill: theme.tableStripe, radius: 12 });
    });
    return base("contents", "contents", "Contents", [...header("Contents", theme), ...items], "contents");
}

export function tableSlides(p: { title: string; rows: string[][]; headerRow: boolean; rowsPerSlide?: number; source?: string }, theme: Theme): Slide[] {
    const per = p.rowsPerSlide ?? 14;
    const head = p.headerRow ? p.rows.slice(0, 1) : [];
    const body = p.headerRow ? p.rows.slice(1) : p.rows;
    const pages = Math.max(1, Math.ceil(body.length / per));
    return Array.from({ length: pages }, (_, i) => {
        const title = i === 0 ? p.title : `${p.title} (continued)`;
        const rows = [...head, ...body.slice(i * per, (i + 1) * per)];
        const table: TableElement = { id: newId(), kind: "table", rows, headerRow: p.headerRow, x: 64, y: 130, w: 1152, h: Math.min(560, 38 * rows.length), rotation: 0, z: 2, style: { fontSize: 12, color: theme.bodyColor } };
        return base("table", "table", title, [...header(title, theme), table], p.source);
    });
}

export function chartTableSlide(p: { title: string; chartType: ChartType; categories: string[]; series: ChartSeries[]; source?: string }, theme: Theme): Slide {
    const chart: SlideElement = { id: newId(), kind: "chart", chartType: p.chartType, categories: p.categories, series: p.series, showValues: true, x: 64, y: 130, w: 1152, h: 400, rotation: 0, z: 2, style: { fontSize: 10 } };
    const rows = [["", ...p.categories], ...p.series.map((s) => [s.name, ...s.values.map((v) => (v == null ? "" : String(v)))])];
    const table: TableElement = { id: newId(), kind: "table", rows, headerRow: true, x: 64, y: 560, w: 1152, h: 38 * rows.length, rotation: 0, z: 2, style: { fontSize: 10, color: theme.bodyColor } };
    return base("chartTable", "chartTable", p.title, [...header(p.title, theme), chart, table], p.source);
}

export function textSlide(p: { title: string; body: string; source?: string }, theme: Theme): Slide {
    return base("text", "text", p.title, [...header(p.title, theme), text(p.body, { x: 64, y: 140, w: 1152, h: 540 }, { fontSize: 18, color: theme.bodyColor, bullets: false })], p.source);
}

// Photo placeholders: rounded cards the officer fills with photos (image tool replaces the card)
export function photosSlide(p: { title: string; count: 1 | 2 | 3 | 4 }, theme: Theme): Slide {
    const cells = p.count === 4 ? [[64, 140], [652, 140], [64, 420], [652, 420]] : p.count === 3 ? [[64, 160], [460, 160], [856, 160]] : p.count === 2 ? [[64, 160], [652, 160]] : [[64, 140]];
    const w = p.count === 4 || p.count === 2 ? 564 : p.count === 3 ? 360 : 1152;
    const h = p.count === 4 ? 250 : p.count === 1 ? 540 : 400;
    const cards: SlideElement[] = cells.map(([x, y]) => ({ id: newId(), kind: "shape", shape: "roundRect", x, y, w, h, rotation: 0, z: 1, style: { fill: "#FFFFFF", borderColor: "#D7E6D2", radius: 18 } }));
    return base("photos", `photos${p.count}`, p.title, [...header(p.title, theme), ...cards]);
}
```

- [ ] **Step 5:** Run the script → all assertions pass. Commit `lib/presentation/themes.ts lib/presentation/layouts.ts scripts/verify-presentation.ts`: `feat(presentations): theme and slide layouts`.

---

### Task 4: Generators, API data to slides (test first)

Generators are pure. Their inputs are the API response shapes (copied here from `feed-reminder-up`):

- `officer.performanceReports.getAnnualPerformance({ year })` → `{ year, monthlyData: { month, monthNumber, chicksIn, chicksSold, averageAge, totalBirdWeight /*kg*/, feedConsumption /*bags*/, survivalRate, epi, fcr, averagePrice, totalRevenue }[] , ... }`
- `officer.performanceReports.getMonthlyProductionRecord({ year, month /*0-11*/ })` → `{ farmerId, farmerName, doc, rejected, survivalRate, averageWeight, fcr, epi, age, profit }[]`
- `officer.reports.getMonthlyDocPlacements({ month /*1-12*/, year })` → `{ summary: { totalDoc, farmerCount, cycleCount, month, year }, farmers: { farmerId, farmerName, totalDoc, cycles }[] }`
- `officer.cycles.listActive({ orgId, pageSize: 500 })` → `{ items: { farmerId, farmerName, farmerLocation, doc, age, farmerMainStock, mainStockUpdatedAt }[] }`
- `officer.farmers.listWithStock({ orgId, pageSize: 500 })` → `{ items: { id, name, location, activeCyclesCount, mainStock }[] }`
- `officer.pricePolicies.list({ orgId })` → `{ effectiveFrom, baseSellPrice }[]`

**Files:** Create `lib/presentation/generators.ts`; extend `scripts/verify-presentation.ts`.

- [ ] **Step 1: Append failing tests:**

```ts
import * as G from "../lib/presentation/generators";

const annual = { monthlyData: [
    { month: "January", monthNumber: 1, chicksIn: 37300, chicksSold: 39550, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption: 2000, survivalRate: 93.5, epi: 333, fcr: 1.56, averagePrice: 130.6, totalRevenue: 0 },
    { month: "February", monthNumber: 2, chicksIn: 38000, chicksSold: 31800, averageAge: 31.3, totalBirdWeight: 42068, feedConsumption: 1394, survivalRate: 81.6, epi: 253, fcr: 1.66, averagePrice: 138.4, totalRevenue: 0 },
] };
const targets = { "2026-01": 40000, "2026-02": 40000 };

const doc = G.docPlacementByMonth(annual, targets, theme);
const docChart = doc.elements.find((e) => e.kind === "chart")!;
assert.ok(docChart.kind === "chart" && docChart.chartType === "barTarget");
assert.deepEqual(docChart.kind === "chart" && docChart.series.map((s) => s.values.slice(0, 2)), [[37300, 38000], [40000, 40000]]);
assert.equal(docChart.kind === "chart" && docChart.categories.length, 12, "all 12 months");

const tva = G.targetVsAchievement({ placed: 49540, target: 40000 }, theme);
assert.ok(tva.elements.some((e) => e.kind === "text" && e.text.includes("124%")));
assert.ok(G.targetVsAchievement({ placed: 100, target: 0 }, theme).elements.some((e) => e.kind === "text" && e.text.includes("-")), "no target shows a dash, not Infinity");

const feed = G.feedByMonth(annual, theme);
const feedChart = feed.elements.find((e) => e.kind === "chart")!;
assert.deepEqual(feedChart.kind === "chart" && feedChart.series[0].values.slice(0, 2), [100, 69.7], "bags converted to tons (50 kg bags)");

const perf = G.annualPerformance(annual, theme);
const perfTable = perf[0].elements.find((e) => e.kind === "table")!;
assert.equal(perfTable.kind === "table" && perfTable.rows[1][0], "January");
assert.equal(perfTable.kind === "table" && perfTable.rows[1][5], "100.0", "feed tons with one decimal");

const fcr = G.fcrByMonth(annual, theme);
assert.ok(fcr.elements.some((e) => e.kind === "chart" && e.chartType === "line"));

const price = G.priceSummary(annual, [{ effectiveFrom: "2026-01-01T00:00:00Z", baseSellPrice: "151" }], 2026, theme);
const priceChart = price.elements.find((e) => e.kind === "chart")!;
assert.deepEqual(priceChart.kind === "chart" && priceChart.series.map((s) => s.name), ["Our Price", "Avg Price"]);
assert.equal(priceChart.kind === "chart" && priceChart.series[0].values[0], 151);

const prod = G.productionRecord([{ farmerId: "1", farmerName: "ADIB ENTERPRISE", doc: 4200, rejected: 0, survivalRate: 96.35, averageWeight: 1.77, fcr: 1.42, epi: 385.14, age: 31.33, profit: 0 }], theme);
const prodTable = prod[0].elements.find((e) => e.kind === "table")!;
assert.deepEqual(prodTable.kind === "table" && prodTable.rows[1], ["ADIB ENTERPRISE", "4200", "96.35%", "1.77", "1.42", "385.14", "31.33"]);

const active = { items: [
    { farmerId: "a", farmerName: "MAIMUNA POULTRY", farmerLocation: "Bhaluka", doc: 1200, age: 1, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
    { farmerId: "a", farmerName: "MAIMUNA POULTRY", farmerLocation: "Bhaluka", doc: 1480, age: 30, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29T10:00:00Z" },
] };
const running = G.runningStock(active, theme);
const runTable = running[0].elements.find((e) => e.kind === "table")!;
assert.deepEqual(runTable.kind === "table" && runTable.rows[1], ["MAIMUNA POULTRY", "1200", "1", "186.00", "29/11/2026"]);
assert.deepEqual(runTable.kind === "table" && runTable.rows[2], ["", "1480", "30", "", ""], "same farmer's next cycle leaves farmer cells blank");

const farmers = { items: [
    { id: "a", name: "MAIMUNA POULTRY", location: "Bhaluka", activeCyclesCount: 2, mainStock: 186 },
    { id: "b", name: "ARIFUR RAHMAN", location: "Bhaluka", activeCyclesCount: 0, mainStock: 0 },
    { id: "c", name: "ROFYQUL", location: null, activeCyclesCount: 0, mainStock: 3 },
] };
const empty = G.emptyFarmers(farmers, theme);
const emptyTable = empty[0].elements.find((e) => e.kind === "table")!;
assert.equal(emptyTable.kind === "table" && emptyTable.rows.length, 3, "header + 2 empty farmers");
assert.deepEqual(emptyTable.kind === "table" && emptyTable.rows[2], ["2", "ROFYQUL", "", "", "-"]);

const placements = { summary: { totalDoc: 3500 }, farmers: [{ farmerId: "a", farmerName: "MAIMUNA POULTRY", totalDoc: 2000 }, { farmerId: "b", farmerName: "ARIFUR RAHMAN", totalDoc: 1000 }, { farmerId: "c", farmerName: "ROFYQUL", totalDoc: 500 }] };
const area = G.areaVolume(placements, farmers, { placed: 3500, target: 4000 }, theme);
const areaText = area.elements.filter((e) => e.kind === "text").map((e) => (e.kind === "text" ? e.text : "")).join("\n");
assert.match(areaText, /Bhaluka: 3000 Pcs/);
assert.match(areaText, /Unknown area: 500 Pcs/);
assert.match(areaText, /Targets Achievement : 88%/);

const contents = G.contents(["DOC Placements & Overview", "Feed Stock"], theme);
assert.ok(contents.elements.some((e) => e.kind === "text" && e.text === "1. DOC Placements & Overview"));
```

- [ ] **Step 2:** Run, expect FAIL (missing generators).

- [ ] **Step 3: Implement** `lib/presentation/generators.ts`:

```ts
import { chartTableSlide, contentsSlide, tableSlides, textSlide } from "./layouts";
import { newId, type Slide } from "./model";
import type { Theme } from "./themes";

export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KG_PER_BAG = 50;

type MonthRow = { monthNumber: number; chicksIn: number; chicksSold: number; averageAge: number; totalBirdWeight: number; feedConsumption: number; survivalRate: number; epi: number; fcr: number; averagePrice: number };
type Annual = { monthlyData: MonthRow[] };

const byMonth = (a: Annual, pick: (r: MonthRow) => number | null) =>
    MONTHS_SHORT.map((_, i) => {
        const r = a.monthlyData.find((m) => m.monthNumber === i + 1);
        const v = r ? pick(r) : null;
        return v == null || Number.isNaN(v) || v === 0 ? null : v;
    });
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const pct = (placed: number, target: number) => (target > 0 ? `${Math.round((placed / target) * 100)}%` : "-");
const ddmmyyyy = (iso?: string | Date | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

export function contents(items: string[], theme: Theme): Slide {
    return contentsSlide({ items }, theme);
}

export function docPlacementByMonth(a: Annual, targets: Record<string, number>, theme: Theme, year?: number): Slide {
    const y = year ?? new Date().getFullYear();
    const target = MONTHS_SHORT.map((_, i) => targets[`${y}-${String(i + 1).padStart(2, "0")}`] ?? null);
    return chartTableSlide({ title: "This Year Month Wise Doc Placement", chartType: "barTarget", categories: MONTHS_SHORT, series: [{ name: "Actual", values: byMonth(a, (r) => r.chicksIn) }, { name: "Target", values: target }], source: "docByMonth" }, theme);
}

export function targetVsAchievement(p: { placed: number; target: number }, theme: Theme): Slide {
    const s = chartTableSlide({ title: "Monthly Target and Achievement", chartType: "bar", categories: ["DOC Target", "DOC IN"], series: [{ name: "DOC", values: [p.target || null, p.placed] }], source: "targetVsAchievement" }, theme);
    s.elements.push({ id: newId(), kind: "text", text: `Target Achieved: ${pct(p.placed, p.target)}`, x: 880, y: 140, w: 336, h: 60, rotation: 0, z: 3, style: { fontSize: 20, bold: true, color: theme.titleColor, align: "right" } });
    return s;
}

export function feedByMonth(a: Annual, theme: Theme): Slide {
    const tons = byMonth(a, (r) => round((r.feedConsumption * KG_PER_BAG) / 1000, 1));
    return chartTableSlide({ title: "Monthly Feed Sale (Ton)", chartType: "bar", categories: MONTHS_SHORT, series: [{ name: "Ton", values: tons }], source: "feedByMonth" }, theme);
}

export function fcrByMonth(a: Annual, theme: Theme): Slide {
    return chartTableSlide({ title: "Yearly FCR record", chartType: "line", categories: MONTHS_SHORT, series: [{ name: "FCR", values: byMonth(a, (r) => round(r.fcr)) }], source: "fcrByMonth" }, theme);
}

export function priceSummary(a: Annual, policies: { effectiveFrom: string; baseSellPrice: string }[], year: number, theme: Theme): Slide {
    const ours = MONTHS_SHORT.map((_, i) => {
        const endOfMonth = new Date(year, i + 1, 0, 23, 59, 59);
        const p = policies.filter((x) => new Date(x.effectiveFrom) <= endOfMonth).sort((x, y) => +new Date(y.effectiveFrom) - +new Date(x.effectiveFrom))[0];
        return p ? Number(p.baseSellPrice) : null;
    });
    return chartTableSlide({ title: "My Area Yearly Price Summary", chartType: "line", categories: MONTHS_SHORT, series: [{ name: "Our Price", values: ours }, { name: "Avg Price", values: byMonth(a, (r) => round(r.averagePrice)) }], source: "priceSummary" }, theme);
}

export function annualPerformance(a: Annual, theme: Theme): Slide[] {
    const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const rows = [["Month", "Chicks In", "Chicks Sold", "Age (days)", "Bird Weight", "Feed (Ton)", "Survival %", "EPI", "FCR", "Price"]];
    for (const r of [...a.monthlyData].sort((x, y) => x.monthNumber - y.monthNumber)) {
        if (!r.chicksIn && !r.chicksSold) continue;
        rows.push([names[r.monthNumber - 1], String(r.chicksIn), String(r.chicksSold), round(r.averageAge).toFixed(2), String(Math.round(r.totalBirdWeight)), ((r.feedConsumption * KG_PER_BAG) / 1000).toFixed(1), round(r.survivalRate).toFixed(2), String(Math.round(r.epi)), round(r.fcr).toFixed(2), round(r.averagePrice).toFixed(2)]);
    }
    return tableSlides({ title: "Jan To Dec Broiler Performance", rows, headerRow: true, rowsPerSlide: 13, source: "annualPerformance" }, theme);
}

export function productionRecord(rows: { farmerName: string; doc: number; survivalRate: number; averageWeight: number; fcr: number; epi: number; age: number }[], theme: Theme): Slide[] {
    const t = [["Farmer", "DOC", "Surv. %", "Avg Wt (kg)", "FCR", "EPI", "Age"], ...rows.map((r) => [r.farmerName, String(r.doc), `${round(r.survivalRate).toFixed(2)}%`, round(r.averageWeight).toFixed(2), round(r.fcr).toFixed(2), round(r.epi).toFixed(2), round(r.age).toFixed(2)])];
    return tableSlides({ title: "This Month Production Record", rows: t, headerRow: true, rowsPerSlide: 13, source: "productionRecord" }, theme);
}

type Active = { items: { farmerId: string; farmerName: string; farmerLocation?: string | null; doc: number; age: number; farmerMainStock?: number | null; mainStockUpdatedAt?: string | Date | null }[] };
export function runningStock(active: Active, theme: Theme): Slide[] {
    const sorted = [...active.items].sort((a, b) => a.farmerName.localeCompare(b.farmerName) || a.age - b.age);
    const rows = [["Farmer", "DOC", "Age", "Main Stock (bags)", "Last Stock Updated"]];
    let last = "";
    for (const c of sorted) {
        const first = c.farmerId !== last;
        rows.push([first ? c.farmerName : "", String(c.doc), String(c.age), first ? Number(c.farmerMainStock ?? 0).toFixed(2) : "", first ? ddmmyyyy(c.mainStockUpdatedAt) : ""]);
        last = c.farmerId;
    }
    return tableSlides({ title: "Doc and Feed Stock and Running Doc Input", rows, headerRow: true, rowsPerSlide: 14, source: "runningStock" }, theme);
}

type Farmers = { items: { id: string; name: string; location?: string | null; activeCyclesCount: number }[] };
export function emptyFarmers(f: Farmers, theme: Theme): Slide[] {
    const empty = f.items.filter((x) => x.activeCyclesCount === 0).sort((a, b) => a.name.localeCompare(b.name));
    const rows = [["SL No", "Farm Name", "CV Code", "Quantity", "Location"], ...empty.map((x, i) => [String(i + 1), x.name, "", "", x.location || "-"])];
    return tableSlides({ title: "Empty Farmer List", rows, headerRow: true, rowsPerSlide: 14, source: "emptyFarmers" }, theme);
}

export function areaVolume(placements: { farmers: { farmerId: string; totalDoc: number }[] }, f: Farmers, p: { placed: number; target: number }, theme: Theme): Slide {
    const loc = new Map(f.items.map((x) => [x.id, (x.location || "").trim()]));
    const totals = new Map<string, number>();
    for (const x of placements.farmers) {
        const area = loc.get(x.farmerId) || "Unknown area";
        totals.set(area, (totals.get(area) ?? 0) + x.totalDoc);
    }
    const lines = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([a, v]) => `${a}: ${v} Pcs`);
    const body = [`Actual Target: ${p.target || "-"} Pcs`, `Doc Input : ${p.placed} Pcs`, `Targets Achievement : ${pct(p.placed, p.target)}`, "", ...lines].join("\n");
    return textSlide({ title: "Area Wise Volume This Month", body, source: "areaVolume" }, theme);
}
```

- [ ] **Step 4:** Run → all assertions pass. Commit `lib/presentation/generators.ts scripts/verify-presentation.ts`: `feat(presentations): generators for automatic slides`.

---

### Task 5: Default deck and "start from last month" (test first)

**Files:** Create `lib/presentation/templates.ts`; extend `scripts/verify-presentation.ts`.

`AutoData` bundles the API results; `buildDeck` returns the full reference structure. Manual slides keep the reference's starting columns.

- [ ] **Step 1: Append failing tests:**

```ts
import { buildDeck, carryOver, MANUAL_TARGETS_KEY, type AutoData } from "../lib/presentation/templates";

const auto: AutoData = { annual, production: [], placements, active, farmers, policies: [], placedThisMonth: 3500 };
const built = buildDeck({ month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope", auto, targets: { "2026-11": 4000 } });
assert.equal(built.slides[0].type, "title");
assert.equal(built.slides[1].type, "contents");
assert.ok(built.slides.some((s) => s.source === "docByMonth"));
assert.ok(built.slides.some((s) => s.title === "Total Farm List and Equipment"), "manual equipment table present");
assert.ok(built.slides.some((s) => s.title === "Thank You All"));
const contentsSlide0 = built.slides[1];
assert.ok(contentsSlide0.elements.some((e) => e.kind === "text" && /Problems and Solution/.test(e.text)));

// next month keeps manual slides and text, regenerates automatic ones
const edited = { ...built, slides: built.slides.map((s) => (s.title === "Problems & Solution" ? { ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, rows: [["Problems", "Solution"], ["Late bills", "Pay faster"]] } : e)) } : s)) };
const next = carryOver(edited, { month: "2026-12", auto, targets: { "2026-12": 4500 } });
assert.equal(next.month, "2026-12");
assert.equal(next.carriedFromDeckId, built.id);
assert.notEqual(next.id, built.id);
const ps = next.slides.find((s) => s.title === "Problems & Solution")!;
assert.ok(ps.elements.some((e) => e.kind === "table" && e.rows[1][0] === "Late bills"), "manual content carried over");
assert.ok(next.slides[0].elements.some((e) => e.kind === "text" && e.text === "December - 2026"), "title regenerated for the new month");
assert.equal(MANUAL_TARGETS_KEY, "docTargets");
```

- [ ] **Step 2:** Run, expect FAIL.

- [ ] **Step 3: Implement** `lib/presentation/templates.ts`:

```ts
import * as G from "./generators";
import { contentsSlide, photosSlide, sectionSlide, tableSlides, textSlide, titleSlide } from "./layouts";
import { monthLabel, newDeck, newId, type Deck, type Slide } from "./model";
import { getTheme, type Theme } from "./themes";

export const MANUAL_TARGETS_KEY = "docTargets";

export type AutoData = {
    annual: Parameters<typeof G.docPlacementByMonth>[0];
    production: Parameters<typeof G.productionRecord>[0];
    placements: Parameters<typeof G.areaVolume>[0];
    active: Parameters<typeof G.runningStock>[0];
    farmers: Parameters<typeof G.emptyFarmers>[0];
    policies: { effectiveFrom: string; baseSellPrice: string }[];
    placedThisMonth: number;
};

export const SECTIONS = ["DOC Placements & Overview", "Customers & Farm Equipment", "Analysis Of Production Record", "Seasonal Management", "Policy", "Problems and Solution", "Feed Stock", "Month wise Doc placement", "Month wise Production Record", "Month wise Price", "Farmer analysis", "Target & Workplan"];

function autoSlides(month: string, auto: AutoData, targets: Record<string, number>, theme: Theme): Record<string, Slide[]> {
    const year = Number(month.slice(0, 4));
    const target = targets[month] ?? 0;
    return {
        targetVsAchievement: [G.targetVsAchievement({ placed: auto.placedThisMonth, target }, theme)],
        areaVolume: [G.areaVolume(auto.placements, auto.farmers, { placed: auto.placedThisMonth, target }, theme)],
        docByMonth: [G.docPlacementByMonth(auto.annual, targets, theme, year)],
        runningStock: G.runningStock(auto.active, theme),
        emptyFarmers: G.emptyFarmers(auto.farmers, theme),
        productionRecord: G.productionRecord(auto.production, theme),
        annualPerformance: G.annualPerformance(auto.annual, theme),
        feedByMonth: [G.feedByMonth(auto.annual, theme)],
        fcrByMonth: [G.fcrByMonth(auto.annual, theme)],
        priceSummary: [G.priceSummary(auto.annual, auto.policies, year, theme)],
    };
}

const manual = {
    workingArea: (t: Theme) => textSlide({ title: "Working Area", body: "This year my working area was:\n1. \n2. \n3. " }, t),
    competitorCapacity: (t: Theme) => tableSlides({ title: "Area Wise Other Company Capacity", rows: [["", "CP", "ACI", "Paragon", "Kazi", "Other"], ["Volume", "", "", "", "", ""]], headerRow: true }, t),
    farmEquipment: (t: Theme) => tableSlides({ title: "Total Farm List and Equipment", rows: [["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"], ["", "", "", "", "", ""]], headerRow: true }, t),
    customers: (t: Theme) => tableSlides({ title: "Broiler Customer List", rows: [["Farmer Name", "Quantity/Pcs/Day", "Location", "Mobile", "Remark"], ["", "", "", "", ""]], headerRow: true }, t),
    companyPolicy: (t: Theme) => tableSlides({ title: "Broiler Contract Farming Other Companies Policy", rows: [["Company Name", "DOC Price/Pcs", "Feed Price/Bag", "Ready Broiler Price/Kg"], ["New Hope", "", "", ""]], headerRow: true }, t),
    otherProduction: (t: Theme) => tableSlides({ title: "Other Company Production Record In This Month", rows: [["Name", "Company", "Doc", "Age", "A wt", "Fcr", "Profit"], ["", "", "", "", "", "", ""]], headerRow: true }, t),
    problemsByMonth: (t: Theme) => textSlide({ title: "Faced with problems this year", body: "January: \nFebruary: \nMarch: " }, t),
    problemsSolution: (t: Theme) => tableSlides({ title: "Problems & Solution", rows: [["Problems", "Solution"], ["", ""]], headerRow: true }, t),
    targets: (t: Theme, month: string) => textSlide({ title: `Targets ${monthLabel(month)}`, body: "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. " }, t),
    workPlan: (t: Theme) => textSlide({ title: "Work Plan", body: "1. Search and develop new farmers.\n2. " }, t),
    marketVisit: (t: Theme) => photosSlide({ title: "Market Visit", count: 4 }, t),
    thankYou: (t: Theme) => ({ ...sectionSlide({ title: "Thank You All" }, t), type: "section" as const }),
};

function assemble(month: string, officerName: string, department: string, theme: Theme, a: Record<string, Slide[]>): Slide[] {
    const one = (s: Slide) => [s];
    const body: Slide[] = [
        ...one(sectionSlide({ title: `Doc Placement ${monthLabel(month)}` }, theme)),
        ...one(manual.workingArea(theme)),
        ...manual.competitorCapacity(theme),
        ...a.targetVsAchievement, ...a.areaVolume, ...a.docByMonth,
        ...a.runningStock, ...a.emptyFarmers,
        ...manual.farmEquipment(theme), ...manual.customers(theme), ...manual.companyPolicy(theme),
        ...one(sectionSlide({ title: "Analysis of Production Record" }, theme)),
        ...a.productionRecord, ...a.annualPerformance, ...manual.otherProduction(theme),
        ...a.feedByMonth, ...one(manual.problemsByMonth(theme)), ...a.fcrByMonth, ...a.priceSummary,
        ...one(sectionSlide({ title: "Problems and Seasonal Management" }, theme)),
        ...manual.problemsSolution(theme),
        ...one(sectionSlide({ title: "Target and Work Plan" }, theme)),
        ...one(manual.targets(theme, month)), ...one(manual.workPlan(theme)),
        ...one(manual.marketVisit(theme)),
        ...one(manual.thankYou(theme)),
    ];
    const title = titleSlide({ title: "Monthly Presentation", subtitle: monthLabel(month), presenter: officerName, department }, theme);
    return [title, contentsSlide({ items: SECTIONS }, theme), ...body];
}

export function buildDeck(p: { month: string; officerName: string; department: string; themeId: string; auto: AutoData; targets: Record<string, number> }): Deck {
    const theme = getTheme(p.themeId);
    const d = newDeck({ month: p.month, officerName: p.officerName, themeId: p.themeId });
    return { ...d, slides: assemble(p.month, p.officerName, p.department, theme, autoSlides(p.month, p.auto, p.targets, theme)) };
}

// New month from an existing deck: automatic slides are regenerated in place (same order),
// manual slides (no `source`) are copied as they are, the title slide gets the new month.
export function carryOver(prev: Deck, p: { month: string; auto: AutoData; targets: Record<string, number> }): Deck {
    const theme = getTheme(prev.themeId);
    const fresh = autoSlides(p.month, p.auto, p.targets, theme);
    const used = new Set<string>();
    const slides: Slide[] = [];
    for (const s of prev.slides) {
        if (s.type === "title") {
            const presenter = s.elements.find((e) => e.kind === "text" && e.y > 480 && e.y < 540);
            const dept = s.elements.find((e) => e.kind === "text" && e.y >= 540);
            slides.push(titleSlide({ title: "Monthly Presentation", subtitle: monthLabel(p.month), presenter: presenter?.kind === "text" ? presenter.text : prev.officerName, department: dept?.kind === "text" ? dept.text : "" }, theme));
        } else if (s.source && fresh[s.source]) {
            if (!used.has(s.source)) { slides.push(...fresh[s.source]); used.add(s.source); }
        } else {
            slides.push({ ...s, id: newId(), elements: s.elements.map((e) => ({ ...e, id: newId() })) });
        }
    }
    const d = newDeck({ month: p.month, officerName: prev.officerName, themeId: prev.themeId });
    return { ...d, slides, carriedFromDeckId: prev.id };
}
```

- [ ] **Step 4:** Run → all assertions pass. Commit: `feat(presentations): default deck and carry over from last month`.

---

### Task 6: Storage behind a file adapter (test first)

**Files:** Create `lib/presentation/storage.ts`; Create `scripts/verify-presentation-storage.ts`.

- [ ] **Step 1: Write the failing test:**

```ts
import assert from "node:assert/strict";
import { createDeckStore, type FileAdapter } from "../lib/presentation/storage";
import { newDeck } from "../lib/presentation/model";

const files = new Map<string, string>();
const fs: FileAdapter = {
    root: "mem://presentations/",
    async ensureDir() {},
    async read(p) { if (!files.has(p)) throw new Error("ENOENT " + p); return files.get(p)!; },
    async write(p, s) { files.set(p, s); },
    async move(a, b) { files.set(b, files.get(a)!); files.delete(a); },
    async remove(p) { for (const k of [...files.keys()]) if (k === p || k.startsWith(p)) files.delete(k); },
    async list(dir) { return [...files.keys()].filter((k) => k.startsWith(dir) && k.endsWith(".json")).map((k) => k.slice(dir.length)); },
};

const store = createDeckStore(fs);
const a = newDeck({ month: "2026-11", officerName: "A", themeId: "newhope" });
const b = { ...newDeck({ month: "2026-12", officerName: "A", themeId: "newhope" }), updatedAt: "2099-01-01T00:00:00.000Z" };
await store.save(a);
await store.save(b);
assert.ok(![...files.keys()].some((k) => k.endsWith(".tmp")), "temp file renamed");
assert.deepEqual((await store.list()).map((d) => d.id), [b.id, a.id], "newest first");
assert.equal((await store.load(a.id)).month, "2026-11");

files.set(fs.root + "broken.json", "{ not json");
const listed = await store.list();
assert.equal(listed.length, 2, "corrupt file skipped, not thrown");

await store.remove(a.id);
assert.deepEqual((await store.list()).map((d) => d.id), [b.id]);
console.log("presentation storage: all assertions passed");
```

- [ ] **Step 2:** `npx tsx scripts/verify-presentation-storage.ts` → FAIL (missing module).

- [ ] **Step 3: Implement** `lib/presentation/storage.ts` (the Expo adapter is a separate export so the test never imports Expo):

```ts
import type { Deck } from "./model";

export type FileAdapter = {
    root: string;                                   // ends with "/"
    ensureDir(dir: string): Promise<void>;
    read(path: string): Promise<string>;
    write(path: string, contents: string): Promise<void>;
    move(from: string, to: string): Promise<void>;
    remove(path: string): Promise<void>;
    list(dir: string): Promise<string[]>;           // file names in dir
};

export type DeckSummary = Pick<Deck, "id" | "title" | "month" | "updatedAt"> & { slideCount: number };

export function createDeckStore(fs: FileAdapter) {
    const deckPath = (id: string) => `${fs.root}${id}.json`;
    return {
        photosDir: (deckId: string) => `${fs.root}${deckId}-photos/`,
        async save(deck: Deck) {
            await fs.ensureDir(fs.root);
            const tmp = deckPath(deck.id) + ".tmp";
            await fs.write(tmp, JSON.stringify(deck));
            await fs.move(tmp, deckPath(deck.id));      // atomic replace
        },
        async load(id: string): Promise<Deck> {
            return JSON.parse(await fs.read(deckPath(id))) as Deck;
        },
        async list(): Promise<DeckSummary[]> {
            await fs.ensureDir(fs.root);
            const out: DeckSummary[] = [];
            for (const name of await fs.list(fs.root)) {
                if (!name.endsWith(".json")) continue;
                try {
                    const d = JSON.parse(await fs.read(fs.root + name)) as Deck;
                    if (!d?.id || !Array.isArray(d.slides)) continue;
                    out.push({ id: d.id, title: d.title, month: d.month, updatedAt: d.updatedAt, slideCount: d.slides.length });
                } catch {
                    console.warn("Skipping unreadable presentation file", name);
                }
            }
            return out.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
        },
        async remove(id: string) {
            await fs.remove(deckPath(id));
            await fs.remove(`${fs.root}${id}-photos/`);
        },
    };
}
```

Create `lib/presentation/expo-files.ts` (Expo adapter, not unit tested):

```ts
import * as FileSystem from "expo-file-system/legacy";
import type { FileAdapter } from "./storage";

export const expoFiles: FileAdapter = {
    root: `${FileSystem.documentDirectory}presentations/`,
    async ensureDir(dir) {
        const info = await FileSystem.getInfoAsync(dir);
        if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    },
    read: (p) => FileSystem.readAsStringAsync(p),
    write: (p, s) => FileSystem.writeAsStringAsync(p, s),
    async move(from, to) {
        await FileSystem.deleteAsync(to, { idempotent: true });
        await FileSystem.moveAsync({ from, to });
    },
    remove: (p) => FileSystem.deleteAsync(p, { idempotent: true }),
    list: (dir) => FileSystem.readDirectoryAsync(dir),
};
```

- [ ] **Step 4:** Run → `presentation storage: all assertions passed`. Commit: `feat(presentations): deck storage with atomic saves`.

---

### Task 7: `.pptx` writer (test first, verified in PowerPoint)

**Files:** Create `lib/presentation/pptx.ts`, `scripts/verify-presentation-pptx.ts`, `scripts/check-pptx.ps1`.

`buildPptxBase64(deck, images)` takes `images`: a map from element id to `data:` URLs (crop and flip already applied by the app, Task 13). Unit conversion: `in = units / 96`; font sizes pass through.

- [ ] **Step 1: Write the test script** (`scripts/verify-presentation-pptx.ts`) that builds a deck from the Task 4 fixtures and writes `tmp/sample.pptx`:

```ts
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { buildDeck } from "../lib/presentation/templates";

const annual = { monthlyData: [{ month: "January", monthNumber: 1, chicksIn: 37300, chicksSold: 39550, averageAge: 31.2, totalBirdWeight: 64174, feedConsumption: 2000, survivalRate: 93.5, epi: 333, fcr: 1.56, averagePrice: 130.6, totalRevenue: 0 }] };
const farmers = { items: [{ id: "a", name: "MAIMUNA POULTRY", location: "Bhaluka", activeCyclesCount: 1, mainStock: 186 }] };
const deck = buildDeck({
    month: "2026-11", officerName: "Test Officer", department: "CBF Department", themeId: "newhope", targets: { "2026-11": 40000 },
    auto: { annual, production: [], placements: { farmers: [{ farmerId: "a", totalDoc: 1200 }] }, active: { items: [{ farmerId: "a", farmerName: "MAIMUNA POULTRY", farmerLocation: "Bhaluka", doc: 1200, age: 5, farmerMainStock: 186, mainStockUpdatedAt: "2026-11-29" }] }, farmers, policies: [], placedThisMonth: 1200 },
});
// a rotated image element on the market-visit slide
const logoPng = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
const mv = deck.slides.find((s) => s.title === "Market Visit")!;
mv.elements.push({ id: "img1", kind: "image", uri: "file:///x.png", naturalW: 231, naturalH: 255, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 100, y: 160, w: 300, h: 330, rotation: 30, z: 3, style: {} });

const b64 = await buildPptxBase64(deck, { img1: `data:image/png;base64,${logoPng}` }, { logoDataUrl: `data:image/png;base64,${logoPng}` });
assert.ok(b64.length > 10000);
mkdirSync("tmp", { recursive: true });
writeFileSync("tmp/sample.pptx", Buffer.from(b64, "base64"));
writeFileSync("tmp/sample-expect.json", JSON.stringify({ slides: deck.slides.filter((s) => !s.hidden).length }));
console.log("wrote tmp/sample.pptx with", deck.slides.length, "slides");
```

`scripts/check-pptx.ps1` (opens read-only in PowerPoint and asserts):

```powershell
param([string]$Path = "$PSScriptRoot\..\tmp\sample.pptx")
$expect = Get-Content "$PSScriptRoot\..\tmp\sample-expect.json" | ConvertFrom-Json
$full = (Resolve-Path $Path).Path
$app = New-Object -ComObject PowerPoint.Application
try {
    $p = $app.Presentations.Open($full, $true, $false, $false)
    $charts = 0; $tables = 0; $pictures = 0; $rotated = 0
    foreach ($s in $p.Slides) { foreach ($sh in $s.Shapes) {
        if ($sh.HasChart) { $charts++ }
        if ($sh.HasTable) { $tables++ }
        if ($sh.Type -eq 13) { $pictures++; if ([math]::Round($sh.Rotation) -eq 30) { $rotated++ } }
    } }
    "slides=$($p.Slides.Count) charts=$charts tables=$tables pictures=$pictures rotated30=$rotated"
    if ($p.Slides.Count -ne $expect.slides) { throw "slide count $($p.Slides.Count) != $($expect.slides)" }
    if ($charts -lt 5) { throw "expected at least 5 native charts" }
    if ($tables -lt 8) { throw "expected at least 8 native tables" }
    if ($rotated -ne 1) { throw "expected the 30-degree rotated picture" }
    $out = Join-Path (Split-Path $full) "sample-slides"; New-Item -ItemType Directory -Force $out | Out-Null
    foreach ($s in $p.Slides) { $s.Export((Join-Path $out ("slide{0:D2}.png" -f $s.SlideIndex)), "PNG", 1280, 720) }
    $p.Close(); "PPTX CHECK PASSED (slide images in $out)"
} finally { $app.Quit() }
```

- [ ] **Step 2:** `npx tsx scripts/verify-presentation-pptx.ts` → FAIL (missing `lib/presentation/pptx`).

- [ ] **Step 3: Implement** `lib/presentation/pptx.ts`:

```ts
import PptxGenJS from "pptxgenjs";
import { LOGO_URI } from "./layouts";
import type { ChartElement, Deck, Slide, SlideElement, TableElement } from "./model";
import { getTheme, type Theme } from "./themes";

const inch = (u: number) => u / 96;
const hex = (c?: string) => (c ? c.replace("#", "").slice(0, 6) : undefined);

function addElement(pptx: PptxGenJS, slide: PptxGenJS.Slide, el: SlideElement, theme: Theme, images: Record<string, string>, logo?: string) {
    const box = { x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h), rotate: el.rotation || undefined };
    switch (el.kind) {
        case "text":
            slide.addText(el.text, {
                ...box, fontSize: el.style.fontSize ?? 18, bold: el.style.bold, italic: el.style.italic,
                color: hex(el.style.color) ?? hex(theme.bodyColor), align: el.style.align ?? "left", valign: "top",
                fontFace: el.style.font === "title" ? theme.titleFont : theme.bodyFont,
                fill: el.style.fill ? { color: hex(el.style.fill)! } : undefined,
                rectRadius: el.style.radius ? inch(el.style.radius) : undefined,
                shape: el.style.radius ? pptx.ShapeType.roundRect : undefined,
                bullet: el.style.bullets ? true : undefined, margin: 6,
            });
            return;
        case "image": {
            const data = el.uri === LOGO_URI ? logo : images[el.id];
            if (data) slide.addImage({ ...box, data });
            return;
        }
        case "shape":
            slide.addShape(el.shape === "ellipse" ? pptx.ShapeType.ellipse : el.shape === "line" ? pptx.ShapeType.line : el.shape === "roundRect" ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, {
                ...box, fill: el.style.fill ? { color: hex(el.style.fill)!, transparency: el.style.fill.length > 7 ? 80 : 0 } : undefined,
                line: el.style.borderColor ? { color: hex(el.style.borderColor)!, width: 1 } : undefined,
                rectRadius: el.style.radius ? Math.min(0.5, el.style.radius / Math.min(el.w, el.h)) : undefined,
            });
            return;
        case "table":
            slide.addTable(tableRows(el, theme), { x: box.x, y: box.y, w: box.w, fontSize: el.style.fontSize ?? 12, fontFace: theme.bodyFont, color: hex(theme.bodyColor), border: { type: "solid", pt: 0.5, color: "D7E0D9" }, autoPage: false, align: "center", valign: "middle" });
            return;
        case "chart":
            addChart(pptx, slide, el, theme, box);
            return;
    }
}

function tableRows(el: TableElement, theme: Theme): PptxGenJS.TableRow[] {
    return el.rows.map((r, i) => r.map((text) => ({
        text,
        options: i === 0 && el.headerRow
            ? { bold: true, color: hex(theme.tableHeaderColor), fill: { color: hex(theme.tableHeaderFill)! } }
            : { fill: { color: i % 2 === 0 ? hex(theme.tableStripe)! : "FFFFFF" } },
    })));
}

function addChart(pptx: PptxGenJS, slide: PptxGenJS.Slide, el: ChartElement, theme: Theme, box: { x: number; y: number; w: number; h: number }) {
    const data = el.series.map((s) => ({ name: s.name, labels: el.categories, values: s.values.map((v) => (v == null ? 0 : v)) }));
    const common = { ...box, showValue: el.showValues, chartColors: theme.chartColors.map((c) => hex(c)!), showLegend: el.series.length > 1, legendPos: "t" as const, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, dataLabelFontSize: 9 };
    if (el.chartType === "barTarget" && data.length >= 2) {
        slide.addChart([
            { type: pptx.ChartType.bar, data: [data[0]], options: { barGapWidthPct: 60, chartColors: [hex(theme.chartColors[0])!] } },
            { type: pptx.ChartType.line, data: [data[1]], options: { lineDataSymbol: "dash", lineSize: 0, chartColors: [hex(theme.chartColors[1])!] } },
        ] as any, common);
        return;
    }
    slide.addChart(el.chartType === "line" ? pptx.ChartType.line : pptx.ChartType.bar, data, { ...common, barGapWidthPct: 60, lineDataSymbol: "circle" });
}

function addSlide(pptx: PptxGenJS, s: Slide, theme: Theme, images: Record<string, string>, logo?: string) {
    const slide = pptx.addSlide();
    slide.background = { color: hex(s.type === "title" || s.type === "section" ? theme.titleBackground : theme.background)! };
    for (const el of [...s.elements].sort((a, b) => a.z - b.z)) addElement(pptx, slide, el, theme, images, logo);
}

export async function buildPptxBase64(deck: Deck, images: Record<string, string>, opts: { logoDataUrl?: string } = {}): Promise<string> {
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";            // 13.333 x 7.5 in
    pptx.title = deck.title;
    pptx.author = deck.officerName;
    const theme = getTheme(deck.themeId);
    for (const s of deck.slides) if (!s.hidden) addSlide(pptx, s, theme, images, opts.logoDataUrl);
    return (await pptx.write({ outputType: "base64" })) as string;
}
```

- [ ] **Step 4:** Run `npx tsx scripts/verify-presentation-pptx.ts` → `wrote tmp/sample.pptx ...`. Then run the PowerPoint check (Windows PowerShell): `powershell -ExecutionPolicy Bypass -File scripts/check-pptx.ps1` → `PPTX CHECK PASSED`. Open 3-4 of `tmp/sample-slides/*.png` and confirm the title slide, a chart slide and a table slide look like the reference (green header, logo top-right). Add `tmp/` to `.gitignore`.
- [ ] **Step 5:** Commit `lib/presentation/pptx.ts scripts/verify-presentation-pptx.ts scripts/check-pptx.ps1 .gitignore`: `feat(presentations): pptx writer with native charts and tables`.

---

### Task 8: Data fetching

**Files:** Create `lib/presentation/fetch-data.ts`.

- [ ] **Step 1: Implement** (uses the tRPC utils object passed from a screen):

```ts
import type { AutoData } from "./templates";

type Utils = any; // ReturnType<typeof trpc.useUtils>; backend types degrade to any in this repo's tsc

export async function fetchAutoData(utils: Utils, orgId: string, month: string): Promise<AutoData> {
    const year = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7));
    const [annual, production, placements, active, farmers, policies] = await Promise.all([
        utils.officer.performanceReports.getAnnualPerformance.fetch({ year }),
        utils.officer.performanceReports.getMonthlyProductionRecord.fetch({ year, month: m - 1 }),
        utils.officer.reports.getMonthlyDocPlacements.fetch({ month: m, year }),
        utils.officer.cycles.listActive.fetch({ orgId, pageSize: 500 }),
        utils.officer.farmers.listWithStock.fetch({ orgId, pageSize: 500 }),
        utils.officer.pricePolicies.list.fetch({ orgId }).catch(() => []),
    ]);
    return { annual, production, placements, active, farmers, policies, placedThisMonth: placements?.summary?.totalDoc ?? 0 };
}
```

- [ ] **Step 2:** `npx tsc --noEmit 2>&1 | grep -v feed-reminder-up | grep presentation` → no errors. Commit: `feat(presentations): fetch report data for generators`.

---

### Task 9: SlideCanvas and ChartView

**Files:** Create `components/presentation/ChartView.tsx`, `components/presentation/SlideCanvas.tsx`.

- [ ] **Step 1: Implement** `ChartView.tsx` (SVG, draws in the element's own box in px):

```tsx
import type { ChartElement } from "@/lib/presentation/model";
import type { Theme } from "@/lib/presentation/themes";
import Svg, { Line, Polyline, Rect, Text as SvgText } from "react-native-svg";

export function ChartView({ el, theme, width, height, fontScale }: { el: ChartElement; theme: Theme; width: number; height: number; fontScale: number }) {
    const padL = 40 * fontScale, padB = 24 * fontScale, padT = 18 * fontScale, padR = 8 * fontScale;
    const plotW = Math.max(1, width - padL - padR), plotH = Math.max(1, height - padT - padB);
    const all = el.series.flatMap((s) => s.values.filter((v): v is number => v != null));
    const max = Math.max(1, ...all) * 1.1;
    const n = el.categories.length || 1;
    const slot = plotW / n;
    const y = (v: number) => padT + plotH - (v / max) * plotH;
    const fs = 9 * fontScale;
    const bars = el.chartType === "line" ? [] : el.chartType === "barTarget" ? [el.series[0]] : el.series;
    const lines = el.chartType === "line" ? el.series : el.chartType === "barTarget" ? el.series.slice(1) : [];
    const barW = (slot * 0.6) / Math.max(1, bars.length);
    return (
        <Svg width={width} height={height}>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                <Line key={f} x1={padL} x2={width - padR} y1={y(max * f / 1.1)} y2={y(max * f / 1.1)} stroke="#E3E8E4" strokeWidth={1} />
            ))}
            {bars.map((s, si) => s && s.values.map((v, i) => v == null ? null : (
                <Rect key={`b${si}-${i}`} x={padL + i * slot + slot * 0.2 + si * barW} y={y(v)} width={barW} height={padT + plotH - y(v)} fill={theme.chartColors[si % theme.chartColors.length]} />
            )))}
            {lines.map((s, si) => el.chartType === "barTarget"
                ? s.values.map((v, i) => v == null ? null : <Line key={`t${i}`} x1={padL + i * slot + slot * 0.12} x2={padL + (i + 1) * slot - slot * 0.12} y1={y(v)} y2={y(v)} stroke={theme.chartColors[1]} strokeWidth={3 * fontScale} />)
                : <Polyline key={`l${si}`} fill="none" stroke={theme.chartColors[si % theme.chartColors.length]} strokeWidth={2 * fontScale}
                    points={s.values.map((v, i) => (v == null ? null : `${padL + i * slot + slot / 2},${y(v)}`)).filter(Boolean).join(" ")} />)}
            {el.showValues && [...bars, ...lines].map((s, si) => s && s.values.map((v, i) => v == null ? null : (
                <SvgText key={`v${si}-${i}`} x={padL + i * slot + slot / 2} y={y(v) - 3} fontSize={fs} fill="#3B4A42" textAnchor="middle">{String(v)}</SvgText>
            )))}
            {el.categories.map((c, i) => (
                <SvgText key={`c${i}`} x={padL + i * slot + slot / 2} y={height - 6 * fontScale} fontSize={fs} fill="#3B4A42" textAnchor="middle">{c}</SvgText>
            ))}
        </Svg>
    );
}
```

- [ ] **Step 2: Implement** `SlideCanvas.tsx`:

```tsx
import { ChartView } from "@/components/presentation/ChartView";
import { LOGO_URI } from "@/lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type Slide, type SlideElement } from "@/lib/presentation/model";
import type { Theme } from "@/lib/presentation/themes";
import { Image } from "expo-image";
import { Pressable, Text, View } from "react-native";

const LOGO = require("@/assets/presentation/new-hope-logo.png");
const PT_TO_UNITS = SLIDE_H / 540; // 540 pt per slide height

export function SlideCanvas({ slide, theme, width, selectedId, onSelect, renderOverlay }: {
    slide: Slide; theme: Theme; width: number;
    selectedId?: string | null; onSelect?: (id: string | null) => void;
    renderOverlay?: (el: SlideElement, scale: number) => React.ReactNode;
}) {
    const scale = width / SLIDE_W;
    const bg = slide.type === "title" || slide.type === "section" ? theme.titleBackground : theme.background;
    return (
        <Pressable onPress={() => onSelect?.(null)} style={{ width, height: SLIDE_H * scale, backgroundColor: bg, overflow: "hidden" }}>
            {[...slide.elements].sort((a, b) => a.z - b.z).map((el) => (
                <Pressable key={el.id} disabled={!onSelect || el.locked} onPress={() => onSelect?.(el.id)}
                    style={{ position: "absolute", left: el.x * scale, top: el.y * scale, width: el.w * scale, height: el.h * scale, transform: [{ rotate: `${el.rotation}deg` }] }}>
                    <ElementBody el={el} theme={theme} scale={scale} />
                </Pressable>
            ))}
            {selectedId && renderOverlay && (() => { const el = slide.elements.find((e) => e.id === selectedId); return el ? renderOverlay(el, scale) : null; })()}
        </Pressable>
    );
}

function ElementBody({ el, theme, scale }: { el: SlideElement; theme: Theme; scale: number }) {
    const px = (pt?: number) => (pt ?? 18) * PT_TO_UNITS * scale;
    switch (el.kind) {
        case "text":
            return (
                <View style={{ flex: 1, backgroundColor: el.style.fill, borderRadius: (el.style.radius ?? 0) * scale, padding: 6 * scale }}>
                    <Text style={{ fontSize: px(el.style.fontSize), fontWeight: el.style.bold ? "700" : "400", fontStyle: el.style.italic ? "italic" : "normal", color: el.style.color ?? theme.bodyColor, textAlign: el.style.align ?? "left" }}>
                        {el.style.bullets ? el.text.split("\n").map((l) => `• ${l}`).join("\n") : el.text}
                    </Text>
                </View>
            );
        case "image": {
            const visW = 1 - el.crop.l - el.crop.r, visH = 1 - el.crop.t - el.crop.b;
            const fullW = (el.w * scale) / visW, fullH = (el.h * scale) / visH;
            return (
                <View style={{ flex: 1, overflow: "hidden" }}>
                    <Image source={el.uri === LOGO_URI ? LOGO : { uri: el.uri }} contentFit="fill"
                        style={{ position: "absolute", width: fullW, height: fullH, left: -el.crop.l * fullW, top: -el.crop.t * fullH, transform: [{ scaleX: el.flipH ? -1 : 1 }, { scaleY: el.flipV ? -1 : 1 }] }} />
                </View>
            );
        }
        case "shape":
            return <View style={{ flex: 1, backgroundColor: el.style.fill, borderRadius: el.shape === "ellipse" ? 9999 : (el.style.radius ?? 0) * scale, borderWidth: el.style.borderColor ? 1 : 0, borderColor: el.style.borderColor }} />;
        case "table":
            return (
                <View style={{ flex: 1 }}>
                    {el.rows.map((r, i) => (
                        <View key={i} style={{ flexDirection: "row", flex: 1, backgroundColor: i === 0 && el.headerRow ? theme.tableHeaderFill : i % 2 === 0 ? theme.tableStripe : "#FFFFFF" }}>
                            {r.map((c, j) => (
                                <Text key={j} numberOfLines={2} style={{ flex: 1, textAlign: "center", textAlignVertical: "center", fontSize: px(el.style.fontSize ?? 12), fontWeight: i === 0 && el.headerRow ? "700" : "400", color: i === 0 && el.headerRow ? theme.tableHeaderColor : theme.bodyColor, borderWidth: 0.5, borderColor: "#D7E0D9", paddingHorizontal: 2 * scale }}>{c}</Text>
                            ))}
                        </View>
                    ))}
                </View>
            );
        case "chart":
            return <ChartView el={el} theme={theme} width={el.w * scale} height={el.h * scale} fontScale={scale * 1.6} />;
    }
}
```

- [ ] **Step 3:** Typecheck (same filter as Task 8). Commit: `feat(presentations): slide renderer and SVG charts`.

---

### Task 10: Selection handles (move, resize, stretch, rotate, crop)

**Files:** Create `components/presentation/ElementHandles.tsx`.

Gestures report deltas in slide units; the editor applies them with the model helpers so the maths stays tested.

- [ ] **Step 1: Implement:**

```tsx
import { applyCrop, resizeRect, rotateTo, type Handle, type Rect, type SlideElement } from "@/lib/presentation/model";
import { useRef } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";

type Patch = Partial<SlideElement>;
const HANDLES: Handle[] = ["tl", "t", "tr", "r", "br", "b", "bl", "l"];
const pos: Record<Handle, [number, number]> = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], r: [1, 0.5], br: [1, 1], b: [0.5, 1], bl: [0, 1], l: [0, 0.5] };

export function ElementHandles({ el, scale, cropMode, onChange, onCommit }: {
    el: SlideElement; scale: number; cropMode: boolean;
    onChange: (patch: Patch) => void;      // live preview
    onCommit: () => void;                  // gesture ended: push undo snapshot + save
}) {
    const start = useRef<{ rect: Rect; rotation: number; crop?: SlideElement extends never ? never : any }>({ rect: el, rotation: el.rotation });
    const begin = () => { start.current = { rect: { x: el.x, y: el.y, w: el.w, h: el.h }, rotation: el.rotation, crop: el.kind === "image" ? el.crop : undefined }; };
    const u = (v: number) => v / scale;

    const move = Gesture.Pan().onBegin(() => runOnJS(begin)()).onUpdate((e) => {
        if (cropMode && el.kind === "image") {
            const c = start.current.crop;
            const dx = u(e.translationX) / el.w * (1 - c.l - c.r), dy = u(e.translationY) / el.h * (1 - c.t - c.b);
            runOnJS(onChange)({ crop: applyCrop(c, { l: c.l - dx, r: c.r + dx, t: c.t - dy, b: c.b + dy }) } as Patch);
        } else {
            const r = start.current.rect;
            runOnJS(onChange)({ x: Math.round(r.x + u(e.translationX)), y: Math.round(r.y + u(e.translationY)) });
        }
    }).onEnd(() => runOnJS(onCommit)());

    const handle = (h: Handle) => Gesture.Pan().onBegin(() => runOnJS(begin)()).onUpdate((e) => {
        if (cropMode && el.kind === "image") {
            const c = start.current.crop, fx = u(e.translationX) / el.w, fy = u(e.translationY) / el.h;
            const p: any = {};
            if (h.includes("l")) p.l = c.l + fx; if (h.includes("r")) p.r = c.r - fx;
            if (h.includes("t")) p.t = c.t + fy; if (h.includes("b")) p.b = c.b - fy;
            runOnJS(onChange)({ crop: applyCrop(c, p) } as Patch);
        } else {
            const corner = h.length === 2;
            runOnJS(onChange)(resizeRect(start.current.rect, h, u(e.translationX), u(e.translationY), corner));
        }
    }).onEnd(() => runOnJS(onCommit)());

    const rotate = Gesture.Pan().onBegin(() => runOnJS(begin)()).onUpdate((e) => {
        // angle from the element centre to the finger, 0 deg = straight up
        const cx = (el.w * scale) / 2, cy = (el.h * scale) / 2;
        const ang = (Math.atan2(e.y - cy - (-28), e.x - cx) * 180) / Math.PI + 90;
        runOnJS(onChange)({ rotation: rotateTo(start.current.rotation + ang, e.numberOfPointers < 2) });
    }).onEnd(() => runOnJS(onCommit)());

    const W = el.w * scale, H = el.h * scale;
    return (
        <View pointerEvents="box-none" style={{ position: "absolute", left: el.x * scale, top: el.y * scale, width: W, height: H, transform: [{ rotate: `${el.rotation}deg` }] }}>
            <GestureDetector gesture={move}>
                <View style={{ position: "absolute", inset: 0, borderWidth: 2, borderColor: cropMode ? "#F2A93B" : "#3B82F6", borderStyle: cropMode ? "dashed" : "solid" }} />
            </GestureDetector>
            {HANDLES.map((h) => (
                <GestureDetector key={h} gesture={handle(h)}>
                    <View hitSlop={14} style={{ position: "absolute", left: pos[h][0] * W - 9, top: pos[h][1] * H - 9, width: 18, height: 18, borderRadius: h.length === 2 ? 9 : 3, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: cropMode ? "#F2A93B" : "#3B82F6" }} />
                </GestureDetector>
            ))}
            {!cropMode && (
                <GestureDetector gesture={rotate}>
                    <View hitSlop={14} style={{ position: "absolute", left: W / 2 - 11, top: -40, width: 22, height: 22, borderRadius: 11, backgroundColor: "#3B82F6" }} />
                </GestureDetector>
            )}
        </View>
    );
}
```

Notes for the implementer: the rotation gesture works in the element's rotated frame; if the rotation feels off on device, compute the angle from `e.absoluteX/absoluteY` against the element centre measured with `onLayout` instead. Corners keep aspect ratio and edges stretch, as in PowerPoint.

- [ ] **Step 2:** Typecheck. Commit: `feat(presentations): selection handles for move, resize, stretch, rotate and crop`.

---

### Task 11: Deck list and new deck

**Files:** Create `app/(drawer)/presentations/index.tsx`; Modify `app/(drawer)/_layout.tsx` (hidden screen `presentations`), `components/custom-drawer-content.tsx` (officer item "Presentations", icon `Presentation` from lucide, `isPro: true`).

- [ ] **Step 1: Implement** the list screen. It loads `createDeckStore(expoFiles).list()`, shows title, month, slide count and updated date, and offers **New presentation**: a month picker (default current month), "Start fresh" or "Start from last month" (enabled if a deck exists), and a DOC target input for the month (stored in the deck's targets via `MANUAL_TARGETS_KEY`). On create it calls `fetchAutoData(utils, orgId, month)`, then `buildDeck` or `carryOver`, saves, and opens `/presentations/<id>`. Long-press a deck: Rename, Duplicate, Delete (Alert confirm).

```tsx
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { expoFiles } from "@/lib/presentation/expo-files";
import { fetchAutoData } from "@/lib/presentation/fetch-data";
import { createDeckStore, type DeckSummary } from "@/lib/presentation/storage";
import { buildDeck, carryOver } from "@/lib/presentation/templates";
import { trpc } from "@/lib/trpc";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, TextInput, View } from "react-native";
import { toast } from "sonner-native";

const store = createDeckStore(expoFiles);
const thisMonth = () => new Date().toISOString().slice(0, 7);

export default function PresentationsScreen() {
    const router = useRouter();
    const utils = trpc.useUtils();
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const { data: session } = trpc.auth.getSession.useQuery();
    const [decks, setDecks] = useState<DeckSummary[]>([]);
    const [month, setMonth] = useState(thisMonth());
    const [target, setTarget] = useState("");
    const [busy, setBusy] = useState(false);

    useFocusEffect(useCallback(() => { store.list().then(setDecks); }, []));

    const create = async (fromLast: boolean) => {
        if (!membership?.orgId) return;
        setBusy(true);
        try {
            const auto = await fetchAutoData(utils, membership.orgId, month);
            const targets = target ? { [month]: Number(target) } : {};
            const deck = fromLast && decks[0]
                ? carryOver(await store.load(decks[0].id), { month, auto, targets })
                : buildDeck({ month, officerName: session?.user?.name ?? "", department: (session?.user as any)?.branchName ?? "", themeId: "newhope", auto, targets });
            await store.save(deck);
            router.push(`/presentations/${deck.id}` as any);
        } catch (e: any) {
            toast.error(e?.message ?? "Could not build the presentation");
        } finally {
            setBusy(false);
        }
    };

    const manage = (d: DeckSummary) => Alert.alert(d.title, d.month, [
        { text: "Delete", style: "destructive", onPress: async () => { await store.remove(d.id); setDecks(await store.list()); } },
        { text: "Cancel", style: "cancel" },
    ]);

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title="Presentations" />
            <View className="p-4 gap-3 border-b border-border/50">
                <Text className="text-base font-bold text-foreground">New presentation</Text>
                <View className="flex-row gap-3">
                    <TextInput value={month} onChangeText={setMonth} placeholder="YYYY-MM" className="flex-1 h-11 rounded-xl border border-border px-3 text-foreground" />
                    <TextInput value={target} onChangeText={(t) => setTarget(t.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="DOC target" className="flex-1 h-11 rounded-xl border border-border px-3 text-foreground" />
                </View>
                <View className="flex-row gap-3">
                    <Button className="flex-1 h-11 rounded-xl" disabled={busy} onPress={() => create(false)}>{busy ? <ActivityIndicator color="#fff" /> : <Text className="font-bold">Start fresh</Text>}</Button>
                    <Button variant="outline" className="flex-1 h-11 rounded-xl" disabled={busy || decks.length === 0} onPress={() => create(true)}><Text className="font-bold">From last month</Text></Button>
                </View>
            </View>
            <FlatList data={decks} keyExtractor={(d) => d.id} contentContainerStyle={{ padding: 16, gap: 12 }}
                ListEmptyComponent={<Text className="text-center text-muted-foreground mt-10">No presentations yet. Create your first one above.</Text>}
                renderItem={({ item }) => (
                    <Pressable onPress={() => router.push(`/presentations/${item.id}` as any)} onLongPress={() => manage(item)} className="rounded-2xl border border-border/50 bg-card p-4 active:opacity-80">
                        <Text className="text-base font-bold text-foreground">{item.title}</Text>
                        <Text className="text-xs text-muted-foreground">{item.slideCount} slides, updated {new Date(item.updatedAt).toLocaleString()}</Text>
                    </Pressable>
                )} />
        </View>
    );
}
```

- [ ] **Step 2:** Register `<Drawer.Screen name="presentations/index" options={{ drawerItemStyle: { display: "none" }, headerShown: false }} />` in `app/(drawer)/_layout.tsx` (and the nested `presentations/[deckId]/*` routes are reached by push). Add the drawer item to `officerReportItems` and `managementReportItems`: `{ label: "Presentations", icon: Presentation, route: "/(drawer)/presentations", isPro: true }`.
- [ ] **Step 3:** Typecheck; on the device, create a deck for the current month and confirm it opens. Commit: `feat(presentations): deck list and new presentation`.

---

### Task 12: Slide sorter and slide editor

**Files:** Create `app/(drawer)/presentations/[deckId]/index.tsx` (sorter), `app/(drawer)/presentations/[deckId]/edit.tsx` (editor), `components/presentation/ElementToolbar.tsx`; Create `lib/presentation/use-deck.ts` (load/save hook with undo).

- [ ] **Step 1: `use-deck.ts`** keeps the deck in state, debounced save (600 ms), and an undo/redo stack of committed snapshots:

```ts
import { createDeckStore } from "./storage";
import { expoFiles } from "./expo-files";
import type { Deck } from "./model";
import { useCallback, useEffect, useRef, useState } from "react";

const store = createDeckStore(expoFiles);

export function useDeck(deckId: string) {
    const [deck, setDeck] = useState<Deck | null>(null);
    const undo = useRef<Deck[]>([]), redo = useRef<Deck[]>([]);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => { store.load(deckId).then(setDeck); }, [deckId]);
    const persist = (d: Deck) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => store.save(d), 600); };
    // preview: live change during a gesture (no undo entry)
    const preview = useCallback((fn: (d: Deck) => Deck) => setDeck((d) => (d ? fn(d) : d)), []);
    // commit: a finished change (undo entry + save)
    const commit = useCallback((fn: (d: Deck) => Deck = (d) => d) => setDeck((d) => {
        if (!d) return d;
        const next = fn(d);
        undo.current.push(d); if (undo.current.length > 50) undo.current.shift();
        redo.current = [];
        persist(next);
        return next;
    }), []);
    const doUndo = () => setDeck((d) => { const prev = undo.current.pop(); if (!prev || !d) return d; redo.current.push(d); persist(prev); return prev; });
    const doRedo = () => setDeck((d) => { const nx = redo.current.pop(); if (!nx || !d) return d; undo.current.push(d); persist(nx); return nx; });
    return { deck, preview, commit, undo: doUndo, redo: doRedo, canUndo: undo.current.length > 0, canRedo: redo.current.length > 0, store };
}
```

Note: `commit` after a gesture must record the state from before the gesture started. Implement this by saving `deck` into a ref on gesture begin and, in `commit`, pushing that ref (instead of `d`) when it is set; clear it after. Keep this in the hook as `beginGesture()`.

- [ ] **Step 2: Sorter screen** (`[deckId]/index.tsx`): header with deck title and buttons **Present** (`/presentations/<id>/present`) and **Export** (Task 13). A 2-column grid of `SlideCanvas` thumbnails (width = (screen - 48) / 2) with slide number; tap opens `edit?slide=<index>`; a long-press menu: Duplicate (`duplicateSlide`), Hide/Show (`updateSlide` `hidden`), Delete (`removeSlide` with confirm), Move up, Move down (`moveSlide`). **Add slide** opens a sheet with: Text, Table, Chart + table, Photos (1, 2, 3 or 4), Section divider, Blank, each built with the Task 3 layout functions and inserted after the current slide. **Refresh data** re-runs `fetchAutoData` and replaces slides that have a `source` (same rule as `carryOver`, applied to the same deck).
- [ ] **Step 3: Editor screen** (`[deckId]/edit.tsx`): lock to landscape while open (`expo-screen-orientation` is already a transitive Expo module; if not installed, `npx expo install expo-screen-orientation`). Layout: slide canvas centred (width = screen width minus a 72 px side rail), previous/next slide arrows, top bar with Undo, Redo, Done. `SlideCanvas` gets `onSelect` and `renderOverlay={(el, scale) => <ElementHandles el={el} scale={scale} cropMode={cropMode} onChange={(p) => preview((d) => updateElement(d, slide.id, el.id, p))} onCommit={() => commit()} />}`. Bottom: `ElementToolbar` for the selected element, or an "Add" row (Text, Image, Table, Shape) when nothing is selected.
- [ ] **Step 4: `ElementToolbar.tsx`**, buttons by kind (each change goes through `commit((d) => updateElement(...))`):
  - all: Duplicate, Delete, Bring forward / Send back (`z` +1/-1), Lock.
  - text: Edit (modal `TextInput` multiline), A- / A+ (font size step 2), Bold, Italic, Align (cycle), Colour (theme palette swatches), Bullets.
  - image: Replace (`ImagePicker.launchImageLibraryAsync` or camera; downscale with `ImageManipulator.manipulateAsync(uri, [{ resize: { width: 2000 } }], { compress: 0.85 })` when wider than 2000 px; copy into `store.photosDir(deckId)`), Crop (toggles `cropMode` on the handles; Done exits), Rotate 90 (`rotateTo(rotation + 90, false)`), Flip H, Flip V, Reset crop (`crop = {l:0,t:0,r:0,b:0}`), Fit original ratio (`h = w * naturalH/naturalW * (visible ratio)`).
  - table: Edit cells (modal grid of `TextInput`s), Add row, Remove row, Add column, Remove column, Header row toggle.
  - chart: Edit data (modal: categories row + one row per series), Type (bar, bar+target, line), Values on/off.
  - Adding an image on a photos slide replaces the selected placeholder card: new image element takes the card's rect.
- [ ] **Step 5:** Device check on the Pixel (adb): open a deck, edit a title, add a photo, crop it, rotate it, stretch it from an edge handle, resize from a corner, undo twice, redo, reorder slides in the sorter, delete a slide, add a text slide. Confirm the deck survives closing and reopening the app.
- [ ] **Step 6:** Commit: `feat(presentations): slide sorter and editor with image, text, table and chart tools`.

---

### Task 13: Presenter and export

**Files:** Create `app/(drawer)/presentations/[deckId]/present.tsx`, `lib/presentation/export.ts`.

- [ ] **Step 1: Presenter:** landscape lock, black background, `SlideCanvas` at full width for visible slides only, tap right half or swipe left for next, left half or swipe right for previous, slide counter, close button. Keep the screen awake while presenting (`expo-keep-awake`, `npx expo install expo-keep-awake` if missing).
- [ ] **Step 2: `export.ts`:**

```ts
import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import * as Sharing from "expo-sharing";
import { LOGO_URI } from "./layouts";
import type { Deck } from "./model";
import { buildPptxBase64 } from "./pptx";

async function dataUrl(uri: string) {
    return `data:image/jpeg;base64,${await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 })}`;
}

export async function exportDeck(deck: Deck): Promise<void> {
    const images: Record<string, string> = {};
    for (const s of deck.slides) for (const el of s.elements) {
        if (el.kind !== "image" || el.uri === LOGO_URI || s.hidden) continue;
        const actions: ImageManipulator.Action[] = [];
        const { l, t, r, b } = el.crop;
        if (l || t || r || b) actions.push({ crop: { originX: l * el.naturalW, originY: t * el.naturalH, width: (1 - l - r) * el.naturalW, height: (1 - t - b) * el.naturalH } });
        if (el.flipH) actions.push({ flip: ImageManipulator.FlipType.Horizontal });
        if (el.flipV) actions.push({ flip: ImageManipulator.FlipType.Vertical });
        const out = await ImageManipulator.manipulateAsync(el.uri, actions, { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
        images[el.id] = await dataUrl(out.uri);
    }
    const logo = Asset.fromModule(require("@/assets/presentation/new-hope-logo.png"));
    await logo.downloadAsync();
    const logoDataUrl = `data:image/png;base64,${await FileSystem.readAsStringAsync(logo.localUri!, { encoding: FileSystem.EncodingType.Base64 })}`;
    const b64 = await buildPptxBase64(deck, images, { logoDataUrl });
    const safe = deck.title.replace(/[^\w\- ]+/g, "").trim() || "presentation";
    const uri = `${FileSystem.cacheDirectory}${safe}.pptx`;
    await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
    await Sharing.shareAsync(uri, { mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", dialogTitle: deck.title });
}
```

Wire **Export** on the sorter to `exportDeck(deck)` with a spinner and a toast on failure.

- [ ] **Step 3:** Device check: present the deck (tap through, rotate the phone), export, send the file to the PC (or `adb pull` from the share target), run `scripts/check-pptx.ps1 -Path <file>` with an expect file of the deck's visible slide count, and look at the exported slide PNGs.
- [ ] **Step 4:** Commit: `feat(presentations): presenter and pptx export`.

---

### Task 14: Changelog, final checks, PR

- [ ] **Step 1:** `node add-changelog.js "Monthly Presentations: build your monthly presentation in the app. Report slides (DOC placement, stock, production, performance, feed, FCR and price) are filled automatically, and you can edit text, tables, charts and photos (move, resize, stretch, rotate, crop), add or reorder slides, present full screen, and export a PowerPoint file" --type Added`
- [ ] **Step 2:** Run all checks: `npx tsx scripts/verify-presentation.ts`, `npx tsx scripts/verify-presentation-storage.ts`, `npx tsx scripts/verify-presentation-pptx.ts`, `powershell -ExecutionPolicy Bypass -File scripts/check-pptx.ps1`, and `npx tsc --noEmit` (no new errors in `lib/presentation`, `components/presentation`, `app/(drawer)/presentations`).
- [ ] **Step 3:** Push `feat/presentation-builder` and open a PR with the spike outcome, the test results, the device checklist results and screenshots. Do not merge or release.

## Self-review notes

- **Spec coverage (phase 1):** model and storage (Tasks 2, 6), automatic generators and default/carry-over decks (4, 5, 8), editor with sorter, move/resize/stretch/rotate/crop, text/table/chart/image tools, undo/redo (10, 12), presenter without animations (13), `.pptx` export (7, 13), New Hope Green theme (3), error handling: refresh failures surface as toasts and leave slides as they were (11, 12), atomic saves and skipping corrupt files (6), photo downscale on import (12). Animations, transitions in the export, other themes and layout variants are phase 2.
- **Type consistency:** `Slide`, `SlideElement`, `Deck`, `Rect`, `Crop`, `Handle` come from `model.ts`; layout builders return `Slide`/`Slide[]` used unchanged by generators and templates; `buildPptxBase64(deck, images, { logoDataUrl })` is the same in Tasks 7 and 13; `createDeckStore(fs).photosDir/save/load/list/remove` are used consistently in Tasks 11-13.
- **Known risk:** Task 1 (pptxgenjs under Hermes) gates Task 7's runtime path; the unit test in Task 7 runs in Node either way.
