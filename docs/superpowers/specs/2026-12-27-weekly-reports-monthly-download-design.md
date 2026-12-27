# Weekly reports: monthly download (Download Reports)

## Goal
The "Weekly Reports" card in Download Reports downloads a whole month of weekly reports in one Excel file instead of a single week.

## Card
- Replace the week picker with a month picker (month + year, defaults to the current month). One Excel button.
- Single-week Excel stays on the Weekly report screen (unchanged).

## Month membership
- A week is Sat–Thu (`weekStart` is a Saturday). A week belongs to the month its Saturday falls in.
- A month therefore has 4 or 5 weeks: every Saturday from day 1 to the last day of the month.
- Example: Sat 28 Nov – Thu 3 Dec is a November week.

## Officer, or manager with one officer selected
File name: `Weekly reports <Officer> <Month YYYY>.xlsx`.

1. **Month** sheet
   - Row 1: `<Month YYYY> - <Officer name>` (merged across columns).
   - Header: `Week | New | Old | Grand`.
   - One row per week of the month, in date order. Week label `DD/MM - DD/MM` (Sat - Thu).
   - Saved week: its saved totals. Unsaved week: `Not submitted` in New, blanks in Old and Grand, counts as 0.
   - Last row: `Total` with sums.
2. **One sheet per saved week**, built by the existing `buildWeeklySheet` (exact sample layout). Sheet name `DD-MM to DD-MM`.

If no week of the month is saved: no file. Toast `No weekly reports saved for <Month YYYY>`.

## Manager, All officers
File name: `Weekly reports All officers <Month YYYY>.xlsx`.

1. **Month** sheet: officers × weeks grid.
   - Row 1: `<Month YYYY> - All officers`.
   - Header: `Officer | W1 (DD/MM-DD/MM) | … | W4/W5 | Total`.
   - One row per officer in the org (getOfficersInOrg order), plus any report author not in that list.
   - Cell: that week's Grand total, or `—` when not submitted. Total = sum of submitted Grand totals.
   - Last row: `Submitted` = number of officers who saved each week.
2. **One sheet per officer who saved at least one week** (name via `uniqueSheetName`). The officer's saved weeks are stacked top to bottom. Each block uses the exact sample layout (same cells, styles, merges, column widths and row heights as `buildWeeklySheet`), with one blank row between blocks.

If nobody saved any week: still produce the file (the grid shows who is missing).

## Backend (feed-reminder-up)
- `wrList` input gets optional `weekFrom` and `weekTo` (YYYY-MM-DD, inclusive, compared to `weekStart`). The officer and management `weeklyReports.list` procedures accept them. `weekStart` keeps working.
- Deploy to demo (dev DB). No schema change.

## App files
- `lib/reports/weekly-month.ts` (new):
  - `monthWeekStarts(year, month)`: Saturdays in the month as YYYY-MM-DD.
  - `buildOfficerMonthWorkbook(name, year, month, reports)`.
  - `buildAllOfficersMonthWorkbook(year, month, rows)`.
  - `stackWeeklySheets(inputs)`: merges several `buildWeeklySheet` sheets into one, shifting cells, merges and row heights.
- `app/(drawer)/reports.tsx`: month picker state for the card. `fetchWeeklyReports` fetches the month range and builds the workbooks above. The old single-week builders in `weekly-bundle.ts` are removed if no longer used.
- `lib/reports/check-weekly-month.ts`: check script (tsx). It covers a 4-week month and a 5-week month, a missing week, stacked block offsets and merges, manager grid values, and sheet names.

## Out of scope
PDF export. Changes to the weekly editor.
