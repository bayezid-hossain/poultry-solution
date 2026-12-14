# Presentation Builder: Phase 2 (animations, transitions, themes, layout variants) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Officers give elements entrance animations and slides transitions that play in the in-app presenter (click by click, like PowerPoint) and survive the `.pptx` export; restyle the whole deck with one of four themes; and switch the layout of title, section, text, chart + table and photo slides between variants without losing content.

**Architecture:** Everything that can be pure is pure TypeScript in `lib/presentation/` and tested with `tsx` + `node:assert` (`scripts/verify-presentation-phase2.ts`): animation helpers and the presenter's click-step reducer (`animation.ts`), the PowerPoint `<p:transition>` / `<p:timing>` writer and the JSZip post-processor (`pptx-anim.ts`), theme tokens and the deck restyle (`themes.ts`), and layout variants (`layout-variants.ts`). The UI only calls these: the element toolbar's Animate row, the editor's More sheet (transition, apply to all, layout), the presenter (Reanimated, UI thread) and the theme picker (sorter header, create screen). The export is checked in real PowerPoint through COM (`scripts/check-pptx.ps1` reads `SlideShowTransition.EntryEffect` and `TimeLine.MainSequence`).

**Tech Stack:** Expo SDK 54 / RN 0.81 (Hermes, New Architecture), reanimated 4.1 + react-native-worklets, pptxgenjs 3.12, JSZip 3 (both installed), AsyncStorage (installed). No new native dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-presentation-builder-design.md` (Themes and layouts, Presenter, Export, Phases: phase 2).

## Branch

`feat/presentation-phase2` from `feat/presentation-vision` (stacked on PR #19; PR base `feat/presentation-vision`).

## Decisions

| Question | Decision |
|---|---|
| Themes | The spec's four: **New Hope Green** (existing), **Dark**, **Light Minimal**, **Corporate Blue**. Each sets every colour the renderer and exporter use: the existing tokens plus `onTitle`, `onTitleMuted` (text on title/section backgrounds), `cardFill`, `cardBorder` (photo cards, insight panels, key-point cards), `tableRow` (unstriped rows), `tableBorder`, `gridColor` (chart grid). Hard-coded colours in templates, SlideCanvas, ChartView and pptx.ts move to these tokens. |
| How a theme switch knows which colours came from the theme | **Recorded roles, with a colour-match fallback for old decks.** Elements created from the theme carry `style.roles` (`{ color?: "bodyColor", fill?: "accent@40", borderColor?: "cardBorder" }`, an optional `@AA` alpha suffix) and runs carry `cr` (role of `c`). `restyleDeck(deck, to)` rewrites a coloured property only when it has a role **and** its value still equals the old theme's colour for that role, so a colour the officer picked later stays even if some code path forgot to drop the role. The toolbar's colour swatches drop the role of the property they set. Elements with no `roles` at all (decks made before phase 2, imported decks) fall back to matching their colour against the old theme's token values; after the switch they carry roles, so later switches are exact. Chart series colours follow the theme unless set (`seriesColors`), tables always use the theme. |
| Undo | A theme switch, a layout change and "Apply transition to all slides" are one `commit` each = one undo step. |
| Layout variants | `slide.layoutId` holds the variant. Elements are found by `slot` (recorded by the templates: `title`, `logo`, `subtitle`, `presenterLabel`, `presenter`, `department`, `body`, `chart`, `table`, `kpi`, `photo`, `caption`, `insights`; `deco:*` for decoration shapes owned by a variant) with a heuristic fallback for older slides. Switching moves and resizes slotted elements, removes the old variant's `deco:*` shapes and adds the new one's; elements without a slot (the officer's own) stay where they are. Body text that would overflow its new box gets a smaller font (estimate, never below 10 pt). |
| Variants (2 alternatives each) | title: Classic (left) / Centred / Split (accent band). section: Classic (panel right) / Centred / Band (left band). text: Classic / Accent bar / Title left. chartTable: Classic (chart over table) / Chart left + table right / Table over chart; slides with a `kpi` (target vs achievement): Classic / Chart left + table right / Big number cards. photos: Grid (by count) / Feature (first photo large) / Row (all in one row); captions follow their photo. |
| Animation semantics | `animation: { effect, order, direction? }`. Elements with the same `order` play together on one click (PowerPoint "with previous"); orders are kept compact 1..n. `direction` names the edge the element flies in **from**: left, right, up (top), down (bottom); default for Fly in is `down` (PowerPoint's default "From Bottom"). |
| Presenter steps | Tap (right half) / next advances the next click group, then the slide; tap (left half) / back steps back one group, then shows the previous slide with all its animations done (PowerPoint behaviour). A swipe changes the slide directly. "Skip animations" (AsyncStorage `presentations:skipAnimations`) shows every element at once and changes slides without transitions. Animations are Reanimated `withTiming` on shared values (opacity / translate / scale only), one shared value per animated element. Transitions: fade (incoming fades over the outgoing) and push (incoming pushes the outgoing out to the left, reversed when going back), 350 ms. |
| Export mapping | Each element is exported with `objectName = "el-" + id`; after pptxgenjs writes the file, JSZip renumbers every `p:cNvPr id` per slide (pptxgenjs can give a table the same id as a text box) and maps names to shape ids. Effects: appear = presetID 1, fly in = 2 (presetSubtype from left 8, right 2, top 1, bottom 4; `ppt_x`/`ppt_y` motion), fade = 10 (`animEffect filter="fade"`), zoom = 53 (Faded Zoom, subtype 16; `ppt_w`/`ppt_h` from 0 + fade). Transitions: fade = `<p:fade/>`, push = `<p:push dir="l"/>` (next slide comes in from the right), none = nothing. Hidden slides are not exported; elements that were not exported (missing photo, empty chart) get no effect. |

## File structure

| File | Responsibility |
|---|---|
| `lib/presentation/model.ts` | `Animation`, `AnimationEffect`, `Direction` types; `animation?` and `slot?` on elements; `roles?` in `ElementStyle`; `cr?` on `TextRun`; `Transition` type |
| `lib/presentation/themes.ts` | `Theme` with the new tokens; `DARK`, `LIGHT_MINIMAL`, `CORPORATE_BLUE`; `ColorRole`, `roleColor`, `themed()` (style + roles from a theme), `restyleDeck(deck, toThemeId)`, `contrastRatio` |
| `lib/presentation/layouts.ts`, `generators.ts`, `ai-apply.ts`, `chart-link.ts` | Record `roles` and `slot` on what they create; use the new tokens instead of hard-coded colours |
| `lib/presentation/layout-variants.ts` | `layoutVariants(slide)`, `layoutName(id)`, `applyLayout(slide, variantId, theme)`, `nextLayout(slide, theme)`, `slotOf(slide, el)`, `fitFontSize` |
| `lib/presentation/animation.ts` | `animationSteps(slide)`, `setAnimation(slide, elId, effect | null, direction?)`, `moveAnimation(slide, elId, -1 | 1)`, `compactOrders`, `applyTransitionToAll(deck, t)`, presenter `stepForward` / `stepBack` / `initialStep` reducer, `EFFECT_NAMES`, `DIRECTION_NAMES` |
| `lib/presentation/pptx-anim.ts` | `transitionXml`, `timingXml(effects)`, `injectAnimations(zipBase64, slides)` (JSZip: renumber ids, map names, insert XML in the right place) |
| `lib/presentation/pptx.ts` | `objectName` on every exported shape; calls `injectAnimations`; theme tokens for table borders / grid / rows |
| `components/presentation/SlideCanvas.tsx` | Theme tokens; `animationBadges` prop (editor: order number badge); `reveal` prop (presenter: per-element reveal state) using `AnimatedReveal` |
| `components/presentation/ChartView.tsx` | Grid / label colours from the theme |
| `components/presentation/ElementToolbar.tsx` | "Animate" tool: effect chips (None, Appear, Fade, Fly in, Zoom), direction chips for Fly in, Earlier / Later; colour swatches drop roles |
| `components/presentation/ThemePicker.tsx` | Sheet with mini title-slide previews of every theme; `ThemeRow` for the create screen |
| `app/(drawer)/presentations/[deckId]/edit.tsx` | Badges on, More sheet: Transition (None / Fade / Push), Apply transition to all slides, Layout (cycles, toast with the name); new text/shape elements record roles |
| `app/(drawer)/presentations/[deckId]/present.tsx` | Click steps, element animations, slide transitions, Skip animations toggle |
| `app/(drawer)/presentations/[deckId]/index.tsx` | 🎨 Theme button in the sorter header → ThemePicker → `restyleDeck` in one commit |
| `app/(drawer)/presentations/index.tsx` | Starting theme row on the create card |
| `scripts/verify-presentation-phase2.ts` | Tests for all of the above (pure) + writes `tmp/phase2-anim.pptx` (with expectations), `tmp/theme-<id>.pptx` (4 themes) and `tmp/layouts.pptx` (every variant) for PowerPoint |
| `scripts/check-pptx.ps1` | `-Anim`: asserts per slide the transition (`EntryEffect` non-zero / zero) and `MainSequence` count and effect types from the expect file |

---

### Task 1: Plan

- [ ] **Step 1:** `git switch feat/presentation-vision && git switch -c feat/presentation-phase2`
- [ ] **Step 2:** Commit this plan: `docs: presentation phase 2 plan`.

### Task 2: Themes and roles (test first)

- [ ] **Step 1: Failing tests** in `scripts/verify-presentation-phase2.ts`:
  - `listThemes()` has 4 themes with distinct ids and names; for each: `contrastRatio(bodyColor, background) >= 4.5`, `contrastRatio(onTitle, titleBackground) >= 4.5`, `contrastRatio(tableHeaderColor, tableHeaderFill) >= 4.5`, `contrastRatio(titleColor, background) >= 3`, `contrastRatio(bodyColor, cardFill) >= 4.5`.
  - `buildDeck` with `themeId: "dark"` uses Dark colours (title slide title text = `onTitle`, header title = `titleColor`).
  - `restyleDeck(newHopeDeck, "corporate")`: header title colour → Corporate `titleColor`; a text whose colour the officer set (role dropped) stays; a run with `cr` → new colour, a run without → kept; a legacy element without `roles` whose colour equals New Hope `accent` → Corporate `accent`, an unrelated colour stays; `seriesColors` stays; `fill: accent@40` keeps its alpha; restyling back to New Hope gives back the original colours.
- [ ] **Step 2:** Implement tokens, three themes, `themed`, `restyleDeck`; record roles in `layouts.ts`, `generators.ts`, `ai-apply.ts`, `chart-link.ts`; move hard-coded colours to tokens in SlideCanvas, ChartView, pptx.ts.
- [ ] **Step 3:** All `verify-presentation-*.ts` pass. Commit `feat(presentations): four themes and deck restyle`.

### Task 3: Layout variants (test first)

- [ ] **Step 1: Failing tests:** for each of title, section, text, chartTable (incl. target vs achievement), photos 1-4 and captioned photos: `layoutVariants` has 3 entries (default + 2); `nextLayout` cycles back to the default after 3 steps; every element id that is not `deco:*` survives with the same content (text, rows, series, uri); every element stays inside the slide; slotted elements do not overlap each other (except title/logo decoration); an officer-added element keeps its rect; a long body text gets a smaller font so the estimated height fits; captions stay under their photo.
- [ ] **Step 2:** Implement `layout-variants.ts`; templates record `slot`.
- [ ] **Step 3:** Commit `feat(presentations): layout variants`.

### Task 4: Animation model and presenter steps (test first)

- [ ] **Step 1: Failing tests:** `setAnimation` gives the next order, `null` removes and compacts; same order = one step; `moveAnimation` swaps orders; `animationSteps` sorted, skips missing elements; reducer: forward through steps then next slide (step 0), back steps then previous slide at its last step, ends clamp; `skip` = no steps; `applyTransitionToAll` sets every slide in one new deck.
- [ ] **Step 2:** Implement `animation.ts`, model types.
- [ ] **Step 3:** Commit `feat(presentations): animation model and click steps`.

### Task 5: Export transitions and animations (test first)

- [ ] **Step 1: Failing tests:** build a deck with fade/push/none transitions and appear/fade/flyIn (4 directions)/zoom effects (two with the same order); `buildPptxBase64` → unzip: each slide XML has `p:transition` only where expected, placed after `p:clrMapOvr`; `p:timing` click groups count = distinct orders; every `spTgt spid` exists as a `p:cNvPr id` named `el-<id>` of the right element; ids unique per slide; presetIDs/subtypes as in Decisions; XML parses (fast-xml-parser).
- [ ] **Step 2:** Implement `pptx-anim.ts`, wire into `pptx.ts`; write `tmp/phase2-anim.pptx` + `tmp/phase2-anim-expect.json`.
- [ ] **Step 3:** Extend `check-pptx.ps1` with `-Anim`; run it, and the existing sample check. Commit `feat(presentations): export transitions and entrance animations`.

### Task 6: Editor UI

- [ ] Animate row in `ElementToolbar` (chips, direction, Earlier / Later); order badges in the editor canvas only; More sheet: Transition, Apply to all, Layout (cycle + toast); colour swatches drop roles; new text / shapes record roles. Commit `feat(presentations): animate tool, transitions and layouts in the editor`.

### Task 7: Presenter

- [ ] Steps reducer, `AnimatedReveal` per animated element (UI-thread `withTiming`), fade / push transitions with the outgoing slide kept for 350 ms, Skip animations toggle (persisted). Commit `feat(presentations): animations and transitions in the presenter`.

### Task 8: Theme picker

- [ ] `ThemePicker` sheet (mini title-slide previews) from 🎨 Theme in the sorter header → `restyleDeck` (one undo step); theme row on the create card (defaults to the newest deck's theme; "From last month" restyles when another theme is picked). Commit `feat(presentations): theme picker`.

### Task 9: Visual check, changelog, PR

- [ ] `tmp/theme-*.pptx` and `tmp/layouts.pptx` through `check-pptx.ps1 -Basic`; read the PNGs; fix contrast / overflow.
- [ ] `npx tsc --noEmit -p .` (no presentation errors), eslint, Metro bundle 200.
- [ ] `node add-changelog.js "..."`, push, PR (base `feat/presentation-vision`).

## Self-review

- Spec phase 2 items: animations in presenter (Task 7) and `.pptx` XML (Task 5), transitions (Tasks 4-7), the other three themes (Tasks 2, 8), layout variants (Task 3, 6). Animation panel per element and per slide transition (Task 6). Theme picker and layout picker (Tasks 6, 8).
- Not in this phase: "Reset layout" for manually moved elements (switching re-places slotted elements; the officer's own stay), more layouts and deeper undo (phase 3).
