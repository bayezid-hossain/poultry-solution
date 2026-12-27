# Reports: new features — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Money summary, Weekly reports and New farm visits downloadable from Download Reports, for officers and managers.
**Architecture:** Backend adds `money.summaryReport` (officer + management) and a `weekStart` filter on weeklyReports.list. App adds three cards in `app/(drawer)/reports.tsx` with builders in `lib/reports/*`.
**Spec:** `docs/superpowers/specs/2026-12-27-reports-new-features-design.md`

## Task 1 (backend, parallel)
- [ ] `modules/money/server/money-service.ts`: `summaryReport(db, scope, {from?, to?})` per spec §1 using ledger helpers; management variant groups by officer when no officerId.
- [ ] Routers: `officer.money.summaryReport`, `management.money.summaryReport` (read-only).
- [ ] `modules/field-reports/server/*`: optional `weekStart` on list inputs (officer + management).
- [ ] Smoke script `scripts/verify-money-summary-report.ts` (rolled back); tsc; commit; push.

## Task 2 (app, parallel; codes against spec shapes)
- [ ] `lib/reports/money-summary.ts`, `lib/reports/new-farm-visits.ts`: row builders → existing export helpers (see how `lib/export*` build PDF/Excel sheets for Active Stock etc.).
- [ ] Weekly: reuse `buildWeeklySheet`; add `buildWeeklySubmittedSheet`.
- [ ] Three cards in reports.tsx following existing fetcher pattern (officer / manager one officer / manager all → multi-sheet).
- [ ] Week picker on Weekly card; not-saved message with button to `/weekly-report`.
- [ ] tsc; commit (no push).

## Task 3
- [ ] Review, deploy demo, test on Pixel.
