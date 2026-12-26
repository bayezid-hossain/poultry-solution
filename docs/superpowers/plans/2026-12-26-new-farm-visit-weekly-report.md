# New farm visit + Weekly report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Officers record prospect ("new farm") visits with a copyable message, and build/save/export a Saturday–Thursday weekly report whose day counts come from visits.

**Architecture:** Backend (feed-reminder-up, Next 15 + tRPC + Drizzle) gets two tables, one service module `modules/field-reports/server/*`, and officer + management routers mirroring `money`. App (poultry-solution, Expo) gets pure builders in `lib/field-reports/*`, a New farm visit sheet wired into Farmer Visits, and a Weekly report drawer screen that exports Excel with `xlsx-js-style`.

**Tech Stack:** Drizzle 0.45 / Neon, tRPC v11, Expo SDK 54, NativeWind, React Query, xlsx-js-style, expo-sharing.

Spec: `docs/superpowers/specs/2026-12-26-new-farm-visit-weekly-report-design.md`.
Decision for Old Farm count: visits on farms whose `farmer.officerId` = officer (same scope as the Farmer Visits list).

---

## Wave 1 (parallel — separate repos/files)

### Task 1 (backend): tables, DDL, service, routers
**Files:**
- Modify: `db/schema.ts` (add `newFarmVisits`, `weeklyReports`)
- Create: `scripts/ddl-field-reports.js` (idempotent, prod guard like `scripts/ddl-money-info.js`)
- Create: `modules/field-reports/server/schemas.ts`, `modules/field-reports/server/field-reports-service.ts`
- Create: `trpc/routers/officer/field-reports.ts`, `trpc/routers/management/field-reports.ts`
- Modify: `trpc/routers/officer/officer.ts`, `trpc/routers/management/management.ts` (register `newFarmVisits`, `weeklyReports`)
- Create: `scripts/verify-field-reports.ts` (smoke in a transaction that rolls back)

- [ ] Schema per spec §1/§2 backend sections.
- [ ] DDL script, run on dev DB (never prod).
- [ ] Service: `nfvList/nfvCreate/nfvUpdate/nfvDelete/nfvSuggestions`, `wrList/wrGet/wrPrefill/wrSave/wrDelete`. Scope `{orgId, officerId|null}`; officer can only touch own rows.
- [ ] `wrPrefill({weekStart})`: 6 days Sat..Thu; newFarm = count new_farm_visits by visit_date; oldFarm = count farmer_visit_reports join farmer where farmer.officerId = officer; text = last saved report of officer or the sample defaults.
- [ ] Routers (officer: orgProcedure, scope pinned to ctx.user.id; management: read-only list/get with officerId, uses `managementProcedure`).
- [ ] Smoke script passes; `npx tsc --noEmit` shows no new errors in touched files.
- [ ] Commit + push `feat/money-info`.

### Task 2 (app): pure builders
**Files:**
- Create: `lib/field-reports/new-farm-visit.ts` — `newFarmVisitMessage(v)`
- Create: `lib/field-reports/weekly.ts` — `weekStartFor(date)`, `weekDays(weekStart)`, `durationTitle(start,end)`, `weeklyTotals(days)`, `buildWeeklySheet(input)`, `WEEKLY_DEFAULTS`
- Create: `lib/field-reports/check.ts` — node assertions run with tsx

- [ ] Message exact per spec (date `d MMMM yy`, note paragraph omitted when empty, `Cap: <n> pcs`, `Company : <x>`).
- [ ] Duration `Duration: 19th Dec'26- 24th Dec'26` (ordinal suffixes st/nd/rd/th incl. 11–13th).
- [ ] Sheet exact per spec Excel section; verify with sheet_to_csv in check.ts.
- [ ] Commit.

## Wave 2 (parallel — after Wave 1)

### Task 3 (app): New farm visit UI
- Create `components/field-reports/new-farm-visit-sheet.tsx` (form + live preview, suggestion chips), `components/field-reports/new-farm-visit-card.tsx`.
- Reuse message sheet pattern from `components/money/entry-message-sheet.tsx`.
- Modify `app/(drawer)/farmer-visits.tsx`: header button "+ New farm visit" (officer mode only), merge NEW FARM cards into list by date, search filter.

### Task 4 (app): Weekly report UI
- Create `app/(drawer)/weekly-report.tsx` (list + New report), `components/field-reports/weekly-report-editor.tsx` (editable table, Save on top, week picker, totals live, Export Excel).
- Modify `app/(drawer)/_layout.tsx` and `components/custom-drawer-content.tsx`: drawer item "Weekly report".
- Export via `saveWorkbook` in `lib/export.ts`.

## Wave 3
- Final review subagent over both repos' diffs; fix; push backend; deploy demo; test on Pixel.
