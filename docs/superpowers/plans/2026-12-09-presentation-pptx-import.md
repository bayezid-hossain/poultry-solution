# Presentation Builder: Import PowerPoint (.pptx) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Officers import last month's `.pptx` (PowerPoint, Google Slides or this app), review it on the phone (month, thumbnails, "Update from my data" on recognised report slides, "partly imported" notes) and get an editable deck.

**Architecture:** A pure TypeScript converter (`lib/presentation/pptx-import.ts`, JSZip + fast-xml-parser, no Node or Expo APIs) turns the file's base64 into a `Deck` plus a per-slide report. Pictures go through an injected `saveMedia` function (device: write into the shared photos folder, downscale to 2000 px; tests: write to a scratch folder). The converter yields between slides and reports progress. Applying the review (`applyImportChoices`) marks the chosen recognised slides with their generator `source` and runs the existing `carryOver`, so regeneration and month relabelling follow exactly the "From last month" rules. The deck list gets an **Import PowerPoint** button, a progress label and a full-screen review modal.

**Tech Stack:** Expo SDK 54 / RN 0.81 (Hermes), `expo-document-picker` (native, new dev build), `fast-xml-parser` 5 (pure JS), JSZip 3 (installed), `expo-file-system/legacy`, `expo-image-manipulator`, existing presentation model (`lib/presentation/*`). Tests: `tsx` + `node:assert` scripts; PowerPoint COM render check (`scripts/check-pptx.ps1`).

**Spec:** `docs/superpowers/specs/2026-12-09-presentation-pptx-import-design.md`

## Branch

`feat/presentation-import` from `feat/presentation-ai` (stacked; PR base `feat/presentation-ai`).

## File structure

| File | Responsibility |
|---|---|
| `lib/presentation/xml.ts` | `parseXml(text)` → small ordered tree `{ n, a, c, t }` over fast-xml-parser (`preserveOrder`), helpers `child`, `children`, `find`, `attr`, `textOf` |
| `lib/presentation/pptx-import.ts` | `importPptx(base64, { saveMedia, onProgress, officerName })` → `{ deck, report, fileMonth, stats }`; geometry, inheritance (layout → master → theme), colours (`srgbClr`, `schemeClr` + `lumMod/lumOff`, `sysClr`), text runs, shapes, lines, pictures (crop, flip, rotation), tables, charts (bar / line / combo from the chart cache), groups, backgrounds (solid → `slide.background`, picture → locked full-slide image), skipped-content report, title recognition (`recogniseSource`), `detectMonth`, `ImportError` (`notPptx`, `tooLarge`), `imageSize` (PNG/JPEG/GIF header) |
| `lib/presentation/import-apply.ts` | `applyImportChoices(result, { month, update: Set<number>, auto })` → `Deck` via `carryOver`; `EMPTY_AUTO` for decks with no slide updating; `nextMonth` |
| `lib/presentation/import-files.ts` | Device side: `pickPptx()` (document picker, size check, read base64), `saveImportedMedia` (photos folder, downscale to 2000 px, PNG stays PNG), `discardImportedMedia(uris)` |
| `lib/presentation/model.ts` | `Slide.background?: string` and `slideBackground(slide, theme)` |
| `lib/presentation/templates.ts` | export `TEMPLATE_TITLES` (source → generator titles, built by calling the generators with empty data) for recognition |
| `components/presentation/SlideCanvas.tsx`, `ElementToolbar.tsx`, `lib/presentation/pptx.ts` | use `slideBackground` |
| `lib/presentation/export.ts` | PNG photos stay PNG when baked (transparent logos imported from decks) |
| `components/presentation/ImportReview.tsx` | Full-screen review: month field, thumbnails (SlideCanvas `thumbnail`), toggles, "partly imported" notes, Cancel / Create deck |
| `app/(drawer)/presentations/index.tsx` | Import PowerPoint button, progress label, review modal, create → save → open slide list |
| `scripts/verify-presentation-import.ts` | Tests: own-exporter fixture round trip, reference deck (skip when missing), apply choices, errors; writes `tmp/import-roundtrip.pptx` for the PowerPoint check |
| `scripts/check-pptx.ps1` | `-ExpectFile` and `-Basic` switches so the import round trip can be rendered without the sample deck's assertions |

---

### Task 1: Dependencies and plan

- [ ] **Step 1:** `git switch feat/presentation-ai && git switch -c feat/presentation-import`
- [ ] **Step 2:** `npx expo install expo-document-picker` and `npm install --save-exact fast-xml-parser` → `package.json` gains `"expo-document-picker": "~14.0.8"` and `"fast-xml-parser": "5.12.1"`.
- [ ] **Step 3:** Commit this plan: `docs: pptx import plan`.

### Task 2: Tests first (`scripts/verify-presentation-import.ts`)

- [ ] **Step 1: Write the failing test.** Fixture = our own exporter's file for a template deck (same fake data as `verify-presentation-pptx.ts`), plus the reference deck when present.

```ts
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { applyImportChoices } from "../lib/presentation/import-apply";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { detectMonth, importPptx, imageSize, recogniseSource, type SaveMedia } from "../lib/presentation/pptx-import";
import { buildDeck } from "../lib/presentation/templates";

const saved: string[] = [];
const saveMedia: SaveMedia = async (m) => { saved.push(m.path); return { uri: `file:///media/${saved.length}.${m.ext}`, naturalW: m.width, naturalH: m.height }; };

(async () => {
    // 1. recognition and month detection (pure)
    assert.equal(recogniseSource("This Year Month Wise Doc Placement"), "docByMonth");
    assert.equal(recogniseSource("Doc and Feed Stock and Running Doc Input In this month (continued)"), "runningStock");
    assert.equal(recogniseSource("My Area Yearly Price Summery"), "priceSummary");
    assert.equal(recogniseSource("Monthly Feed Sale/Ton Under Bhaluka Brach"), "feedByMonth");
    assert.equal(recogniseSource("Working Area"), undefined);
    assert.equal(detectMonth(["Monthly Presentation", "November - 2026"]), "2026-11");
    assert.equal(detectMonth(["no month here"]), null);

    // 2. own exporter round trip
    const deck = buildDeck({ /* fake data from verify-presentation-pptx.ts */ });
    const logo = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
    assert.deepEqual(imageSize(Buffer.from(logo, "base64")), { width: 231, height: 255 });
    const b64 = await buildPptxBase64(deck, {}, { logoDataUrl: `data:image/png;base64,${logo}` });
    const progress: number[] = [];
    const r = await importPptx(b64, { saveMedia, onProgress: (d) => progress.push(d), officerName: "X" });
    assert.equal(r.deck.slides.length, deck.slides.length);
    assert.equal(progress.at(-1), deck.slides.length);
    assert.equal(r.fileMonth, "2026-11");
    r.deck.slides.forEach((s, i) => assert.equal(s.title, deck.slides[i].title));   // titles survive
    // a table's cells, a combo chart's categories and values, recognised sources
    // pictures: the logo is saved once (deduplicated) however many slides use it
    // 3. applyImportChoices: toggled slides regenerate via carryOver, others are copied and relabelled
    // 4. errors: not a zip → notPptx; zip without ppt/presentation.xml → notPptx
    // 5. reference deck (skip with a message when missing): 36 slides, titles, a table, pictures with crop
    console.log("presentation import checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 2:** `npx tsx scripts/verify-presentation-import.ts` → fails (`Cannot find module '../lib/presentation/pptx-import'`).

### Task 3: XML helper and converter

**Files:** `lib/presentation/xml.ts`, `lib/presentation/pptx-import.ts`, `lib/presentation/templates.ts` (`TEMPLATE_TITLES`)

- [ ] **Step 1:** `xml.ts`: fast-xml-parser `XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: "", parseTagValue: false, parseAttributeValue: false, trimValues: false })`; convert to `{ n, a, c, t }` (order kept: runs, breaks and shapes stay interleaved).
- [ ] **Step 2:** Package: `presentation.xml` (`sldSz`, `sldIdLst` → rels → slide paths), per-slide rels → layout → master → theme (cached). Uniform scale `s = min(1280/cx, 720/cy)` with centring (16:9 decks map exactly to 1280×720; 4:3 decks are not stretched).
- [ ] **Step 3:** Colours: `srgbClr`, `sysClr@lastClr`, `schemeClr` via master `clrMap` and theme `clrScheme`, `prstClr` basics, `lumMod`/`lumOff`/`shade`/`tint`, `alpha` → `#RRGGBBAA` where the model allows it (fills).
- [ ] **Step 4:** Shapes: `p:sp` (text → text element with runs, size, alignment, bullets, auto numbers, `normAutofit` font scale, vertical anchor by estimated text height, insets; mixed sizes split into stacked text elements; filled rect/roundRect text → one text element with `fill`/`radius`; other geometry → shape + text), `p:cxnSp` / `line` (angle from extents and flips), `p:pic` (dedup by media path; `srcRect` → crop; `flipH/V`; `rot`), `p:graphicFrame` (table: cell text, merged cells blank, header from `firstRow` or a bold first row, body font size; chart: `barChart`/`lineChart`/`areaChart`/`pieChart` → `bar`/`line`/`barTarget`, categories and values from `strCache`/`numCache`, series colours, `showVal`), `p:grpSp` (child transform), `mc:AlternateContent` (fallback). Placeholders without `xfrm` take layout → master geometry; text size/colour/alignment/anchor fall back layout → master → `txStyles` → theme. Non-placeholder layout/master shapes are drawn behind (locked) unless `showMasterSp="0"`.
- [ ] **Step 4b:** Backgrounds: solid → `slide.background`; picture → locked full-slide image at the back; gradient → first stop colour (reported).
- [ ] **Step 5:** Report per slide: `skipped` (SmartArt, OLE/media, custom geometry, pattern fills, unsupported picture formats EMF/WMF/SVG/TIFF, pictures over 20 MB, gradient approximations) with counts; `recognisedSource` from the slide title. Hidden slides (`show="0"`) stay hidden. Stats: texts, shapes, tables, pictures, charts.
- [ ] **Step 6:** Limits: file over 50 MB → `ImportError("tooLarge")`; not a zip / no `ppt/presentation.xml` → `ImportError("notPptx")`. `await` a `setTimeout(0)` between slides and call `onProgress(done, total)`.
- [ ] **Step 7:** `import-apply.ts`: `applyImportChoices` sets `source` on the chosen slides (`update`), clears it elsewhere, sets the imported deck's month to the file month (so "November - 2026" → "December - 2026" is relabelled by `carryOver`) and calls `carryOver(prev, { month, auto, targets: {} })`; `EMPTY_AUTO` when nothing updates.
- [ ] **Step 8:** `npx tsx scripts/verify-presentation-import.ts` → `presentation import checks passed` and the reference deck numbers printed. Run all `scripts/verify-presentation-*.ts`. Commit `feat(presentations): pptx import converter`.

### Task 4: Slide background, PNG export

- [ ] **Step 1:** `Slide.background?: string`; `slideBackground(slide, theme)` used by `SlideCanvas`, `ElementToolbar` (contrast check) and `pptx.ts`.
- [ ] **Step 2:** `export.ts` `bakeImage`: `.png` photos are saved as PNG (keeps transparency of imported logos).
- [ ] **Step 3:** Round trip: the verify script writes `tmp/import-roundtrip.pptx` (reference deck → import → `buildPptxBase64` with the saved pictures as data URLs). Run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1 -Path tmp/import-roundtrip.pptx -ExpectFile tmp/import-expect.json -Basic` → `PPTX CHECK PASSED`; compare 4-5 slide PNGs with the reference renders and fix positions, sizes, colours, pictures, table text.
- [ ] **Step 4:** Commit `feat(presentations): imported slide backgrounds and round trip check`.

### Task 5: Device file handling and UI

**Files:** `lib/presentation/import-files.ts`, `components/presentation/ImportReview.tsx`, `app/(drawer)/presentations/index.tsx`

- [ ] **Step 1:** `pickPptx()`: `DocumentPicker.getDocumentAsync({ type: PPTX_MIME, copyToCacheDirectory: true })`; cancel → null; size > 50 MB → "This file is too large to import"; read as base64.
- [ ] **Step 2:** `saveImportedMedia`: ≤ 2000 px and PNG/JPEG → write the bytes straight into `photos/<newId>.<ext>`; larger or GIF/BMP → `ImageManipulator` resize to 2000 px (PNG stays PNG, others JPEG 0.85). `discardImportedMedia` deletes them when the review is cancelled.
- [ ] **Step 3:** Deck list: **Import PowerPoint** outline button under Start fresh / From last month (same `Button` + `Icon` style); while reading the label shows "Reading slides 12/36". Errors → toast ("This file is not a PowerPoint presentation", "This file is too large to import").
- [ ] **Step 4:** `ImportReview`: full-screen modal (portrait), header with file name and counts, Month field (default = month after the file month, else this month; same validation as the deck list), list of slides (thumbnail via `SlideCanvas thumbnail`, title, **Update from my data** switch on recognised slides, "Partly imported: …" note), Cancel (deletes saved pictures) / Create deck (fetch report data only if any switch is on; `applyImportChoices`; save; open `/presentations/<id>`).
- [ ] **Step 5:** `npx tsc --noEmit -p . 2>&1 | grep -E "presentation|_layout" | grep -v feed-reminder-up` → empty; `npx eslint` on touched files → clean. Commit `feat(presentations): import PowerPoint from the deck list`.

### Task 6: Native build, changelog, PR

- [ ] **Step 1:** Background: `CI=1 npx expo prebuild --platform android && ./android/gradlew.bat -p android assembleDebug` (log to the scratchpad). Install with `adb -s 192.168.0.201:5555 install -r android/app/build/outputs/apk/debug/app-debug.apk`, `adb reverse tcp:8081 tcp:8081`, launch the dev client URL.
- [ ] **Step 2:** `node add-changelog.js "..." --type Added`; tidy duplicate headers in the Unreleased section. Commit `docs: changelog for pptx import`.
- [ ] **Step 3:** Push, open a PR with base `feat/presentation-ai`. Do not merge or release.

## Self-review

- Spec coverage: flow (Task 5), conversion table rows (Task 3 Steps 4-4b), geometry/inheritance/colours/theme (Task 3 Steps 2-4), recognition and "Update from my data" via `carryOver` (Task 3 Step 7), limits and errors (Task 3 Step 6, Task 5 Step 1), downscaling (Task 5 Step 2), chunked parsing with progress (Task 3 Step 6), dependencies (Task 1, Task 6), testing incl. round trip (Tasks 2, 4).
- Deviations from the spec, on purpose: picture backgrounds (common in real decks, including the reference) become a locked full-slide image; 4:3 decks use a uniform scale with centring instead of stretching; mixed font sizes in one text box are split into stacked text boxes because the model has one size per text element.
- Types: `importPptx`, `SaveMedia`, `ImportResult`/`ImportReport`, `applyImportChoices`, `recogniseSource`, `detectMonth`, `imageSize` are defined in Task 3 and used with the same signatures in Tasks 2, 4 and 5.
