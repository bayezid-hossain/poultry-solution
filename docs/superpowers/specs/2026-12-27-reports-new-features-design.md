# Reports: Money summary, Weekly reports, New farm visits — design

Date: 2026-12-27 · Branch `feat/money-info` (app + backend) · Approved by user ("ok").

Add three cards to **Download Reports** (`app/(drawer)/reports.tsx`), after the existing cards, same `renderReportCard` style. In-place downloads (farmer statement, weekly editor Excel, visit Copy/Share) stay as they are.

Manager rule (same as existing reports): officer selected in the screen's officer picker → that officer only; **All officers** → one file, one sheet per officer (`generateMultiSheetExcel` / `generateMultiSheetPDF`), plus an overview sheet where noted.

## 1. Money summary (PDF + Excel; uses the screen's date range)
Columns: Code · Farmer · Opening · Broiler sales (+) · Security money (−) · Balance · Status · Can ask (DOC).
- Opening = account opening balance + all active entries before `from` (Dhaka day start). Sales/Security = active entries with entryDate in [from, to] (Dhaka days). Balance = Opening + Sales − Security (= balance at end of `to`). Reverted entries excluded. Farmers without a money account: opening 0, only if they have entries in range or a non-zero balance; otherwise omitted.
- Status: Owes (>0), Advance (<0), Settled (0). Can ask: `canAskDoc` for negative balance, else blank.
- Totals row: sales, security, balance sum; plus "To collect" (sum of positive) and "Advance" (sum of negative).
- No date range chosen → from = earliest, to = today.
- Officer: own farmers. Manager one officer: that officer. Manager All: sheet **Overview** first (Officer · Farmers owing · To collect · Advance · Net), then one sheet per officer that has rows.
- Backend: `officer.money.summaryReport({from?, to?})`, `management.money.summaryReport({from?, to?, officerId?})` → `{ rows: [...], totals }`; management with no officerId returns `{ officers: [{officerId, officerName, rows, totals}] }`. Built on `modules/money/lib/ledger.ts`.

## 2. Weekly reports (Excel only; exact sample layout via `buildWeeklySheet`)
Week picker on the card (Sat–Thu, default `weekStartFor(today)`), not the date range.
- Officer: their saved report for that week → one sheet. Not saved → toast "Save this week's report first" and a button that opens `/weekly-report`.
- Manager one officer: that officer's saved report (same not-saved message naming the officer).
- Manager All: sheet **Submitted** first (Officer · Status Submitted/Not submitted · New · Old · Grand) listing every officer in the org, then one sample-layout sheet per officer who saved (sheet name = officer name, truncated to 31 chars, de-duplicated).
- Backend: add optional `weekStart` filter to `officer.weeklyReports.list` and `management.weeklyReports.list`.

## 3. New farm visits (PDF + Excel; uses the date range)
Columns: Date (dd/MM/yyyy) · Farmer · Location · Cap · Feed · Doc · Company · Note; footer "Total: N".
- Officer: own. Manager one officer: that officer. Manager All: one sheet per officer with visits (sheet name = officer name, count in subtitle).
- Backend: none (`newFarmVisits.list` already takes from/to/officerId).

## Testing
- Backend smoke (rolled back): summaryReport math for opening/in-range/after-range entries, reverted excluded, management all-officers grouping; weeklyReports.list weekStart filter.
- App: tsc; on Pixel against demo.
