# Monthly Presentation Builder - Design

**Date:** 2026-12-08
**Status:** Approved in conversation, to be reviewed before planning
**Scope:** `poultry-solution` (mobile app) only. Reads existing `feed-reminder-up` APIs; no backend or database changes.

## Problem

Every month each officer builds a PowerPoint deck by hand (reference: `Nafi-Ul-Habib_Nov_2026.pptx`, 36 slides). Much of it re-types or screenshots numbers the app already has (two slides are literally screenshots of this app's reports), and the rest is manual tables, text and photos. We want officers to build, edit, present and export that deck inside the app, with as much generated automatically as possible.

## Decisions

| Question | Decision |
|---|---|
| Platform | Mobile app only (Expo). Editing, presenting and exporting all happen on the phone |
| Output | Export a real `.pptx` (editable in PowerPoint, with transitions and entrance animations) and present full-screen inside the app |
| Storage | Phone only. Decks are JSON files in the app's document directory, photos are copied there. Sharing happens through the exported `.pptx` |
| Variations | Whole-deck themes (restyle every slide at once) plus 2-3 layout choices per slide type |
| Data the system lacks (capacity, CV code, equipment, DOC targets, competitor data) | Typed into the deck by the officer; a new month can start from last month's deck so these carry over |
| Charts | Native editable PowerPoint charts in the export; SVG charts in the app |
| Animations | Entrance effects per element (appear, fade, fly in, zoom) and slide transitions (fade, push) |
| Rendering approach | Native views canvas (approach A below) |

## Reference deck analysis

36 slides, 16:9 (1280x720 logical), green "New Hope" look: logo top-right on every slide, fade transition plus entrance animations on all content slides, charts drawn from shapes with the same numbers repeated in a table underneath, 23 photos, 4 section-divider slides with a side photo, 2 full-slide infographic images, 1 cropped background photo.

### What the current APIs can produce

Officer router names refer to `trpc.officer.*` in `feed-reminder-up`.

**Fully automatic (about 14 slides)**

| Slide(s) | Content | Source |
|---|---|---|
| 1 Title | Month, officer name, branch | `auth.getSession` / user profile (`name`, `branchName`) |
| 2 Contents | Section list | Generated from the deck's section titles |
| 9 Month-wise DOC placement (actual) | Placed DOC per month | `reports.getRangeDocPlacements` / `getMonthlyDocPlacements` |
| 10-11 DOC and feed stock, running cycles | Farmer, DOC and age per running cycle, main stock, last stock update | `cycles.listActive`, `farmers.listWithStock` |
| 12 Empty farmer list | Active farmers with no running cycle, location | `farmers.listWithStock` + `cycles.listActive` |
| 19 This month production record | Per farmer DOC, survival %, avg weight, FCR, EPI, age | `performanceReports.getMonthlyProductionRecord` |
| 20 Jan-Dec broiler performance | Chicks in, sold, age, weight, feed, survival, EPI, FCR, price per month | `performanceReports.getAnnualPerformance` |
| 22 Monthly feed tonnage | Feed per month | `getAnnualPerformance` (feed) |
| 26 Yearly FCR | FCR per month | `getAnnualPerformance` |
| 27 Price summary | Average sale price per month and "our price" | `getAnnualPerformance` (price) + `pricePolicies.list` (officer prices) |

**Partly automatic (about 10 slides)**

| Slide(s) | Automatic part | Manual part |
|---|---|---|
| 6 Target vs achievement | DOC placed, achievement % | Monthly DOC target |
| 7 Area-wise volume | DOC placed grouped by farmer location | Location names are free text, officer can merge/rename |
| 8 Area farmer count and capacity | Farmer count per location | Capacity (not stored; officer types it, first-cycle DOC offered as a hint) |
| 17 Daily average farm visits by month | Count from farmer visit reports | Months before visit reports existed |
| 23 Problems by month | `disease` field of farmer visit reports | Same history limit, wording |
| 24 Farms added by month | Farmers created per month (names) | Capacity |
| 25 Farms cancelled by month | Archived/deleted farmers per month (names) | Reason, capacity |
| 15 Broiler customer list | Buyer (`party`), location and quantity from sale events | Mobile, regular/irregular |
| 16 Companies' policy | New Hope row from officer prices | Other companies' rows |
| 35 Market visit | Farm name, location (pick a farmer) | Photos, capacity, note |

**Manual only (about 12 slides)**: working-area map (4), competitor capacity (5), farm equipment (13-14), competitor production (21), section dividers (3, 18, 28, 32), infographic images (29-30), problems and solutions (31), targets and work plan (33-34), thank you (36).

## Architecture (approach A: native views canvas)

One renderer, used for editing, thumbnails and presenting: a slide is a fixed 1280x720 coordinate space scaled to the available width. Elements are absolutely positioned React Native views:

- text: `Text` (editing swaps in a `TextInput`)
- image: `expo-image` inside a clipping container, so crop is the container window over the image
- table: grid of views
- chart: `react-native-svg` (bar, bar+target line, line, combo, as used in the reference)
- shape: `react-native-svg` rect/rounded rect/ellipse/line

Rotation is a transform on the element wrapper. Gestures use `react-native-gesture-handler` + `react-native-reanimated` (already installed).

Alternatives considered: Skia canvas (best fidelity, but text editing and a new native module make it the most work) and a WebView/DOM editor with Konva or fabric.js (ready-made handles, but a non-native feel and two runtimes).

### Units

| Unit | Responsibility |
|---|---|
| `lib/presentation/model.ts` | Types and pure helpers (create, clone, move, reorder, apply theme/layout) |
| `lib/presentation/storage.ts` | Load/save decks and photos in `FileSystem.documentDirectory/presentations/` |
| `lib/presentation/generators/*.ts` | One generator per automatic slide: API data to slide elements |
| `lib/presentation/themes.ts`, `layouts.ts` | Theme tokens and per-type layout definitions |
| `lib/presentation/pptx/*.ts` | Deck JSON to `.pptx` (pptxgenjs) plus animation/transition XML injection |
| `components/presentation/SlideCanvas.tsx` | Renders a slide (read-only or editable) |
| `components/presentation/ElementHandles.tsx` | Selection box, resize/stretch handles, rotate handle, crop mode |
| `app/(drawer)/presentations/*` | Deck list, slide sorter, slide editor, presenter |

## Data model

```ts
type Deck = {
  id: string;
  title: string;            // "Monthly Presentation November - 2026"
  month: string;            // "2026-11"
  officerName: string;
  themeId: string;
  slides: Slide[];
  createdAt: string;
  updatedAt: string;
  carriedFromDeckId?: string;
};

type Slide = {
  id: string;
  type: "title" | "contents" | "section" | "text" | "table" | "chart" | "chartTable" | "photos" | "image" | "custom";
  layoutId: string;
  source?: string;          // generator key, e.g. "docPlacementByMonth"; absent for manual slides
  transition: "none" | "fade" | "push";
  elements: SlideElement[];
  hidden?: boolean;
};

type SlideElement = {
  id: string;
  kind: "text" | "image" | "table" | "chart" | "shape";
  x: number; y: number; w: number; h: number;   // in 1280x720 units
  rotation: number;                              // degrees
  z: number;
  crop?: { l: number; t: number; r: number; b: number };  // fractions of the image, 0-1
  style: Record<string, string | number | boolean>;      // font, size, colour, fill, border, align...
  content: TextContent | ImageContent | TableContent | ChartContent | ShapeContent;
  animation?: { effect: "appear" | "fade" | "flyIn" | "zoom"; order: number; direction?: "left" | "right" | "up" | "down" };
  locked?: boolean;         // e.g. theme logo
};
```

Images store a file URI inside the app's presentations folder and their natural size, so crop and stretch are lossless (the original is kept).

## Automatic generation

- **New deck**: officer picks the month, then "Start fresh" (default slide set mirroring the reference structure) or "Start from last month" (clone of the previous deck: manual slides and tables kept, automatic slides regenerated for the new month).
- Each generator calls existing APIs with the officer's session and returns elements for its slide type and layout. Tables longer than one slide split across continuation slides.
- **Refresh data** on an automatic slide (or the whole deck) re-runs its generator. Manual edits to generated text are kept unless the officer chooses "Reset to data".
- Manual-data tables (equipment, competitors, targets) are ordinary editable tables with sensible starting columns.

## Editor

- **Deck list**: decks on the phone, newest first. Open, rename, duplicate, delete, start new month.
- **Slide sorter**: thumbnail grid. Add (from slide types/layouts), duplicate, delete, hide, drag to reorder.
- **Slide editor** (landscape canvas with a bottom toolbar):
  - Tap to select; selection shows a box with 8 handles. Corner handles resize keeping aspect ratio, edge handles stretch one axis, a top handle rotates (snaps every 15 degrees, free with a second finger), drag moves (snap guides to slide edges and centre).
  - Image tools: replace (camera or gallery via `expo-image-picker`), crop mode (drag the crop window over the full image, with aspect presets), rotate 90 degrees, flip, reset.
  - Text tools: edit, font size, bold/italic, colour, alignment, bullet list.
  - Table tools: edit cell, add/remove row and column, header row toggle.
  - Chart tools: edit data as a small table, switch chart type, show/hide values and target line.
  - Arrange: bring forward/back, duplicate, delete, lock.
  - Undo/redo for the session.
- **Theme picker** (whole deck) and **layout picker** (current slide). Switching keeps content and re-places elements per layout; manually moved elements keep their position unless "Reset layout" is chosen.
- **Animation panel**: per element entrance effect and order; per slide transition.

## Themes and layouts

- Themes (phase 2): New Hope Green (matches the reference), Dark, Light Minimal, Corporate Blue. A theme sets background, title/body fonts and colours, accent colours, table and chart palettes, and the header (logo top-right on content slides).
- Layouts per slide type (2-3 each), for example chart + table below (reference), chart left + key numbers right, table full width; photos 2x2 cards (reference), 1 large + caption, 3 in a row.

## Presenter

Full-screen landscape. Tap or swipe to advance. Entrance animations play in order (Reanimated), then the slide transition to the next. Works with Android screen mirroring/casting to a projector. Exit returns to the editor on the current slide.

## Export

- Build the `.pptx` from the deck JSON with `pptxgenjs`: text boxes, native tables, native charts (bar, line, combo), images with crop (`sizing`/`rounding` per pptxgenjs) and rotation, theme backgrounds and logo, slide size 16:9.
- `pptxgenjs` does not write animations or transitions, so after generation the zip is post-processed (JSZip) to insert `<p:transition>` and `<p:timing>` entrance effects for each slide, matching the presenter.
- Output is written to the cache directory and shared via `expo-sharing`.
- Risk: `pptxgenjs` relies on browser/Node APIs. A spike runs it under Hermes first; if it cannot, the same exporter module runs inside an Expo DOM component (`'use dom'`) where it is supported.

## Error handling

- Generator failures (network, no Pro access) leave the slide with its last data and an inline "Could not refresh" note; the rest of the deck still builds.
- Saves are atomic (write temp file, then rename) and debounced during editing; a corrupt file is skipped with a warning in the deck list rather than crashing.
- Large photos are downscaled on import (`expo-image-manipulator`, longest side 2000 px) to keep decks and exports small.

## Testing

- Unit scripts (`tsx` + `node:assert`, the repo convention) for model helpers, generators (fixed API fixtures to elements) and the pptx writer.
- Export check on this PC: generate a deck from fixtures, then open it in PowerPoint through COM automation and assert slide count, charts, tables, images, transitions and animation entries; export slide PNGs for a visual check.
- On-device checks on the Pixel 7 over adb: create a deck, edit (crop, rotate, stretch), present, export and open the `.pptx`.

## Phases

1. Model, storage, automatic generators, deck list, slide sorter, core editing (text, tables, charts data, images with move/resize/stretch/rotate/crop), presenter (no animations), `.pptx` export (no animations), New Hope Green theme.
2. Animations (presenter and `.pptx` XML), transitions, the other three themes, layout variants.
3. Polish: deeper undo/redo, more layouts, chart editing ergonomics.

Each phase gets its own implementation plan.

## Out of scope

Server storage or syncing, management viewing decks in the app, new backend fields (capacity, CV code, equipment, targets), collaborative editing, PDF export, importing existing `.pptx` files, iPad/desktop layouts.
