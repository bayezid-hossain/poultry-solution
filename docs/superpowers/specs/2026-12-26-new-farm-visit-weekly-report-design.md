# New farm visit + Weekly report — design

Date: 2026-12-26 · Part C of the officer feedback list · Branch: `feat/money-info` (app + backend)

## 1. New farm visit

A visit to a farm that is **not in the app** (a prospect). It never creates a farmer.

### Entry point
Farmer Visits screen (`app/(drawer)/farmer-visits.tsx`) → **+ New farm visit** button in the header area.
Officers only create their own. Managers see them in Farmer Visits with the officer filter (same as normal visits), read-only.

### Form (bottom sheet, full screen)
| Field | Input | Default |
|---|---|---|
| Date | date picker, max today | today |
| Location | text, suggestions from officer's past values | — |
| Farmer name | text | — |
| Cap | number (pcs) | — |
| Feed | text, suggestions from past values | — |
| Doc | text, suggestions from past values | — |
| Company | text, suggestions from past values (user: free text, remembered) | — |
| Note | multiline | — |

Required: date, farmer name, location. Others optional; an empty optional field still prints its line with an empty value.
Live message preview above **Save**. Save → message sheet with **Copy** / **Share** (reuse Money's `entry-message-sheet` pattern).

### Message (exact)
```
Date: 26 December 26

New farm visit
Location: Churkhai
Farmer name: Shimul
Cap: 1300 pcs
Feed: Astha
Doc: Kazi
Company : Dealer

Interested. he need time to think..
```
Date format `d MMMM yy`. Note paragraph omitted (with its blank line) when empty.

### List
New farm visits show in the Farmer Visits list mixed by date with normal visits, as a card tagged **NEW FARM** (name, location, cap, date). Card actions: Copy, Edit, Delete (owner only).
Search matches farmer name and location.

### Backend
Table `new_farm_visits`: id, organization_id, officer_id (user), visit_date (date), location, farmer_name, cap (int null), feed, doc, company, note, created_at, updated_at. Index (organization_id, officer_id, visit_date).
Routers `officer.newFarmVisits`: list({from,to,search}), create, update, delete, suggestions() → distinct recent location/feed/doc/company for this officer (top 20 each).
`management.newFarmVisits.list({officerId,...})` read-only.
Idempotent DDL script with the prod guard (refuses `ep-dark-shape` unless ALLOW_PROD=1).

## 2. Weekly report

### Week
Saturday → Thursday (6 days). Title `Duration: 19th Dec'26- 24th Dec'26`.

### Screen
Drawer item **Weekly report** → list of saved reports (newest first) + **New report** (defaults to the current/last completed Sat–Thu week; week picker to change).
Editor shows the report as it will look, **Save** button on top. EVERYTHING is editable before saving:
- duration dates (changing the week reloads counts),
- per-day New Farm / Old Farm counts,
- Feed Condition, Market Condition, DOC Plan, Remarks.
Totals (New total, Old total, Grand Total = new + old) recompute live from the edited counts.

### Auto-fill
- New Farm per day = count of that officer's `new_farm_visits` on that date.
- Old Farm per day = count of that officer's `farmer_visit_reports` on that date (created_by = officer).
- Text fields never blank. First report ever uses:
  - Feed: "The current feed condition is average. Please ensure that the quality remains stable and consistent."
  - Market: "Coccidiosis, Indigestion, E.Coli & CRD due to fluctuating weather pattern"
  - DOC Plan: 20000
  - Remarks: "Farmers payment needs fast"
- Later reports prefill text fields from that officer's last saved report.

### Saved report
Table `weekly_reports`: id, organization_id, officer_id, week_start (date), week_end (date), days jsonb `[{date,newFarm,oldFarm}]`, feed_condition, market_condition, doc_plan (text), remarks, created_at, updated_at. Unique (officer_id, week_start): saving the same week again updates it.
Saved values are what the officer saved (edited counts kept), not recomputed.
Routers `officer.weeklyReports`: list, get, prefill({weekStart}) → counts + text defaults, save (upsert), delete. Management: list/get with officerId, read-only.

### Excel (exact sample layout)
One sheet, columns: Date | New Farm | Old Farm | Feed Condition | Market Condition | DOC Plan | Remarks.
Row 1: `Duration: …` merged across all 7, centered. Row 2 headers. Then 6 day rows (dates `MM/DD/YYYY`), Feed/Market/DOC/Remarks each merged vertically over the 6 day rows, centered, wrapped.
Total row: `Total` | new total | old total | `Grand Total` | (Market..DOC..Remarks merged) grand total centered.
Thin borders on every cell. Shared via system share sheet. File name `Weekly report <officer> <dd-MM-yyyy>.xlsx`.

## 3. Out of scope
Converting a new farm visit into a farmer; push reminders for weekly reports; manager editing.

## 4. Testing
- Pure builders: `newFarmVisitMessage`, `weekDays(weekStart)`, `weeklyTotals`, `buildWeeklySheet` — node checks like Money's.
- Backend smoke (rolls back): create/list/update/delete new farm visit; prefill counts; save upsert.
- On Pixel against demo.
