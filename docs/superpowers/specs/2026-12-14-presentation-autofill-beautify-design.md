# Presentation Builder: More Auto-fill from Data + Beautify (AI)

**Date:** 2026-12-14
**Status:** Approved in brainstorming
**Repos:** backend `feed-reminder-up`, app `poultry-solution`

## Part 1: Auto-fill more slides from the existing database

### New backend procedure
`officer.reports.presentationExtras({ year, month /* 1-12 */ })` (protected officer procedure, scoped to the calling officer's farmers like the existing report procedures; one call per deck build / refresh). Returns:

| Field | Source | Shape |
|---|---|---|
| `feedSalesByMonth` | `stock_logs` with type `RESTOCK` (feed delivered to the officer's farmers), summed per month of `year`, bags → tons (50 kg bags) | `{ month: 1-12, bags, tons }[]` |
| `farmCapacity` | max DOC per farmer over `cycles` + `cycle_history` | `{ farmerId, capacity }[]` |
| `emptyFarmers` | active farmers with no active cycle: last `cycle_history.endDate`, `mainStock` (bags → tons), days empty | `{ farmerId, name, location, capacity, lastCycleEnd, feedLeftTons, daysEmpty }[]` |
| `visitsByMonth` | `farmer_visit_reports` count per month (createdBy = officer), and working days per month (days with at least one visit) | `{ month, visits, visitDays, avgPerDay }[]` |
| `problemsByMonth` | `farmer_visit_reports.disease` (non-empty, de-duplicated, most frequent first, max 4 per month) | `{ month, items: string[] }[]` |
| `additions` | farmers created per month of `year` with capacity | `{ month, farmers: { name, capacity }[] }[]` |
| `cancellations` | farmers archived/deleted per month of `year` (`status` not active with `deletedAt`/`updatedAt` in month) with capacity | same shape |
| `customers` | `sale_events.party` (+ `location`) in the deck month: birds bought, sale days, avg birds/day | `{ party, location, birds, saleDays, perDay }[]` (top 20 by birds) |

Validation with zod; caps; no new tables.

### Template / generator changes (app)
- **Monthly Feed Sale (Ton):** source `feedByMonth` now uses `feedSalesByMonth` (delivered feed). Title unchanged.
- **Empty Farmer List:** columns `SL, Farm Name, Capacity, Location, Last Cycle Ended, Feed Left (Ton), Days Empty`; stays an automatic slide.
- **My Area-Based Farmer No & Capacity:** "Total Quantity" series filled with summed capacity per area.
- **Total Farm List and Equipment:** Quantity filled with capacity (fan, sprinkler, generator manual).
- **Month Wise Daily Avg. Farm Visit:** series filled from `avgPerDay`.
- **Faced with problems Jan–Dec:** each month line prefilled with `problemsByMonth` items (empty months stay "Month: ").
- **Jan–Dec Addition Farm List:** names + capacities + monthly total + grand total.
- **Jan–Dec Cancelation Farm List:** filled from `cancellations`.
- **Broiler Customer List:** rows from `customers` (Farmer Name = party, Quantity/Pcs/Day = perDay, Location, Mobile empty, Remark "regular" when saleDays ≥ 3 else "").
- These slides become automatic (`source` keys: `emptyFarmers`, `farmerCapacity`, `farmList`, `farmVisit`, `problemsByMonth`, `additions`, `cancellations`, `customers`, `feedByMonth`), so Refresh data / Update from my data / next month regenerate them. Manual edits on them are replaced on refresh (same rule as other report slides).
- Older backends without `presentationExtras`: generators fall back to today's behaviour (no crash).

## Part 2: Beautify (approach B)

### What the officer sees
- **Slide level:** ✨ AI → "Beautify this slide". **Deck level:** sorter ✨ → "Beautify slides…" with a checklist of slides (one AI use per slide).
- Preview before/after (two thumbnails), Apply / Discard, one undo step. Option switch "Add a background picture" (title and section slides only; uses an image use).

### How it works
1. **Rule-based tidy (pure, no AI):** align edges to a 16-unit grid, equalise gaps between siblings, keep everything inside the slide, fit text sizes, equal table row heights, consistent title position per theme, remove empty text boxes.
2. **AI design pass:** backend `ai.presentation.beautify({ lang, slide: compact structure (element kinds, rects, text ≤ 300 chars each, table sizes, chart type, available layout variants) })` → `{ actions: Action[] }` where Action is one of:
   - `{ type: "layout", variant }` (from the slide's available variants)
   - `{ type: "emphasize", elementId, words: string[] }` (bold + theme accent colour on those words)
   - `{ type: "shorten", elementId, text }` (numbers and names must be preserved — server checks numbers like insights grounding)
   - `{ type: "bullets", elementId, items: string[] }`
   - `{ type: "chartType", elementId, chartType }`
   - `{ type: "icon", elementId, icon }` (icon list as infographics; placed left of a text block)
   - `{ type: "card", elementId }` (rounded accent card behind a text block)
   Unknown/invalid actions are dropped. One text use per slide.
3. The app applies tidy, then actions (pure `lib/presentation/beautify.ts`), then tidy again.

### Safety
Numbers and names never change (server grounding check on `shorten`/`bullets`); locked elements and the logo are never moved; everything stays editable; the whole result is one undo step.

## Testing
- Backend: tests for each `presentationExtras` field with a fake DB/query layer or a dev-DB integration script (read-only), zod caps; beautify action schema + grounding.
- App: generators with the new data (fixtures), fallback without extras; tidy rules (inside slide, no overlap introduced, grid alignment); each action applier; one-undo apply.
- PowerPoint check with a beautified slide; rendered PNG review.
- On the Pixel: new deck shows the auto-filled slides; Beautify on several slide types.
