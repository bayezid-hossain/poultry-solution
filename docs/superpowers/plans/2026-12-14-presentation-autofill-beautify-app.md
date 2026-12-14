# Presentation Builder: More Auto-fill + Beautify (App) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Test first: each task starts by adding failing asserts to `scripts/verify-presentation-extras.ts`.

**Goal:** New decks fill nine more slides from the officer's data (feed sale from deliveries, empty farms, farmer no & capacity, farm list, farm visits, problems by month, additions, cancellations, customers), and an officer can "Beautify" one slide or several (rule-based tidy + AI design actions, before/after preview, one undo step).

**Architecture:** One extra call `officer.reports.presentationExtras({ year, month })` is made next to the existing report calls; any error gives `extras: undefined` and the generators fall back to today's output. The nine slides get `source` keys so Refresh data / Update from my data / next month regenerate them; officer-typed columns that the data cannot fill (equipment counts, customer mobile) are kept by farm / party name when a slide is regenerated. Beautify is a pure module (`lib/presentation/beautify.ts`): `tidySlide` → `applyBeautifyActions` → `tidySlide`; the AI only returns a list of small actions (`ai.presentation.beautify`), which are validated and applied on the phone. Numbers and names never change; locked elements and the logo never move.

**Tech Stack:** Expo SDK 54 / RN 0.81, existing presentation model (`lib/presentation/*`), tRPC vanilla client via `trpc.useUtils()`. Tests: `tsx` + `node:assert`; PowerPoint COM render (`scripts/check-pptx.ps1`).

**Spec:** `docs/superpowers/specs/2026-12-14-presentation-autofill-beautify-design.md` (app part).

**Backend:** built in parallel in `feed-reminder-up` (branch `feat/presentation-extras`). The app's `AppRouter` type may not have the two procedures yet, so both calls are typed narrowly in `lib/presentation/extras-client.ts` (no `any` leaks past that module).

## Branch

`feat/presentation-extras` from `feat/presentation-voice` (stacked on PR #21; PR base `feat/presentation-voice`).

## File structure

| File | Responsibility |
|---|---|
| `lib/presentation/extras.ts` | `PresentationExtras` type (spec shapes), `normalizeExtras(unknown)` (drops malformed rows, caps lengths) |
| `lib/presentation/extras-client.ts` | `fetchPresentationExtras(utils, year, month)` → `PresentationExtras \| undefined` (NOT_FOUND / any error → undefined); `runBeautify(utils, input, lang)` → `{ actions: unknown[] }` |
| `lib/presentation/fetch-data.ts` | one more parallel call; `auto.extras` |
| `lib/presentation/generators.ts` | `feedByMonth(a, theme, extras?)`, `emptyFarmers(f, theme, extras?)`, new `farmerCapacity`, `farmList`, `farmVisit`, `problemsByMonth`, `additions`, `cancellations`, `customers` |
| `lib/presentation/templates.ts` | `AutoData.extras?`; the nine slides move from `manual` into `autoSlides`; `keepTypedCells` keeps equipment / mobile cells on regeneration (`refreshSource`, `carryOver`) |
| `lib/presentation/beautify.ts` | `beautifyInput(slide)`, `tidySlide(slide, theme)`, `sanitizeActions(slide, raw)`, `applyBeautifyAction(slide, action, theme)`, `beautifySlide(slide, actions, theme)`, `withBackground(slide, photo, theme)`, `numbersIn(text)` |
| `components/presentation/AiSheet.tsx` | action kind `"beautify"`: slide checklist (deck level) and the "Add a background picture" switch (title / section slides) |
| `components/presentation/AiReviewSheet.tsx` | `ReviewItem.before`: two thumbnails (Before / After) |
| `components/presentation/AiFlow.tsx` | loading label for beautify |
| `components/presentation/ai-jobs.ts` | slide ✨ "Beautify this slide", sorter ✨ "Beautify slides…"; every apply is one commit |
| `scripts/verify-presentation-extras.ts` | Tests: generators with extras + fallback, typed cells kept, tidy rules, each action, numbers unchanged |
| `scripts/verify-presentation-pptx.ts` | sample deck built with extras + one beautified slide |

---

### Task 1: Plan

- [ ] `git switch feat/presentation-voice && git switch -c feat/presentation-extras`
- [ ] Commit this plan: `docs: auto-fill and beautify app plan`.

### Task 2: Extras type + client (test first)

- [ ] **Test:** `normalizeExtras({ feedSalesByMonth: [{ month: 13, bags: 1, tons: 1 }, { month: 1, bags: 40, tons: 2 }] })` keeps only month 1; `normalizeExtras(null)` → `undefined`; strings become numbers where the shape says number.
- [ ] Write `lib/presentation/extras.ts` (pure).
- [ ] Write `lib/presentation/extras-client.ts`: `(utils.client as unknown as ExtrasClient).officer.reports.presentationExtras.query({ year, month })` behind a narrow local type; `.catch(() => undefined)`, then `normalizeExtras`.
- [ ] `fetch-data.ts`: add to the `Promise.all`; `auto.extras`.
- [ ] Run `npx tsx scripts/verify-presentation-extras.ts` → passes.

### Task 3: Generators (test first)

For each, assert with an extras fixture AND without extras (today's output, now with `source`):

- [ ] `feedByMonth`: tons from `feedSalesByMonth` (`[2.0, null, …]`); without extras from `annual.feedConsumption`.
- [ ] `emptyFarmers`: header `SL, Farm Name, Capacity, Location, Last Cycle Ended, Feed Left (Ton), Days Empty`; rows sorted by days empty (longest first); without extras the same columns from `farmers` (capacity / end / feed / days blank, feed left from `mainStock` when known).
- [ ] `farmerCapacity` (source `farmerCapacity`): "Total Quantity" per area = summed capacity (areas grouped like `farmerAreas`), "Total" column = sum; without extras nulls.
- [ ] `farmList` (source `farmList`): Quantity = capacity; Fan / Sprinkler / Generator blank.
- [ ] `farmVisit` (source `farmVisit`): series = `avgPerDay` by month (rounded to 1 decimal), subtitle line kept.
- [ ] `problemsByMonth` (source `problemsByMonth`): `January: Gumboro, IB` …, empty months `March: `.
- [ ] `additions` (source `additions`): one row per farmer (`Month, Name, Capacity, Total`), month cell and monthly total merged down over that month's farmers, grand total row; empty months one blank row; without extras today's names from `createdAt`.
- [ ] `cancellations` (source `cancellations`): same shape as additions (`Month, Name, Capacity`).
- [ ] `customers` (source `customers`): `Farmer Name = party, Quantity/Pcs/Day = perDay, Location, Mobile "", Remark "regular" when saleDays ≥ 3`; without extras 3 empty rows.
- [ ] Tables longer than a slide go to "(continued)" slides; every element inside 1280 x 720.
- [ ] `templates.ts`: move the nine into `autoSlides`; `assemble` uses them; `templateTitles` unchanged in shape.
- [ ] `keepTypedCells`: regenerating `farmList` keeps Fan / Sprinkler / Generator by farm name; `customers` keeps Mobile by party name. Used by `refreshSource` and `carryOver`.
- [ ] Run all `npx tsx scripts/verify-presentation-*.ts`; fix older asserts that named these slides as manual.

### Task 4: Beautify, pure (test first)

- [ ] **Tidy** asserts on a messy slide (elements off-grid, one outside the slide, an empty text box, uneven gaps, a table with uneven `h`): every movable element on the 16-unit grid, inside the slide, no overlap that was not there before, empty text gone, equal gaps between a column of siblings, title at the theme's header position, locked element and logo exactly where they were, text size fits (`fitFontSize`).
- [ ] **Actions** asserts: `layout` (only a listed variant; otherwise dropped), `emphasize` (bold + accent runs on exactly those words; text unchanged), `shorten` (applied only when every number and capitalised name of the old text is still there), `bullets` (same grounding; `• ` lines), `chartType` (bar/line only, chart data unchanged), `icon` (icon shape left of the block, block narrowed, known icon names only), `card` (rounded accent card behind the block, z below it). Unknown types / ids / locked targets dropped by `sanitizeActions`.
- [ ] **Numbers unchanged**: the multiset of numbers in all text + table cells + chart values is the same before and after `beautifySlide` (except `shorten`/`bullets` keeps all of them).
- [ ] `withBackground(slide, photo, theme)`: cover-cropped image at z below everything + `titleBackground@C0` wash.
- [ ] `beautifyInput(slide)`: compact payload (ids, kinds, rounded rects, text ≤ 300, table rows/cols, chart type, variants).

### Task 5: UI

- [ ] `AiSheet`: kind `"beautify"` opens a step with an optional slide checklist (`choices`) and the background switch (`allowBackground`), confirm "Beautify".
- [ ] `AiReviewSheet`: `before` slide shows Before / After thumbnails side by side.
- [ ] `ai-jobs.ts`: `slideJob` action "Beautify this slide"; `deckJob` action "Beautify slides…" (checklist of visible slides, one text use each, run one by one; a failed slide is skipped with a toast). Apply: one commit for all ticked slides.
- [ ] Background: `runImage(prompt from slide title, "photo", "slide")`; discarded on Discard.

### Task 6: Verify

- [ ] `npx tsx scripts/verify-presentation-*.ts` all pass.
- [ ] `npx tsx scripts/verify-presentation-pptx.ts` then `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1` pass; Read the PNGs of the new auto slides and the beautified slide; fix anything ugly.
- [ ] `npx tsc --noEmit -p . 2>&1 | grep -E "presentation|_layout|app/" | grep -v feed-reminder-up` empty; `npx eslint` on changed files clean.
- [ ] Metro bundle returns 200; no new errors at the end of the Metro log.
- [ ] Changelog line, push, PR with base `feat/presentation-voice`.
