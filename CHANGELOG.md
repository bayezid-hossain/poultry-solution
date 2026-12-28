# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [v1.0.69] - 2026-12-28

### Changed
- Money info: new entries have three tabs: Broiler sale, Deposit and Security money
- Broiler sale: pick one recent sale; no bank details and no message
- Deposit (new): same fields as Security money, the message says "Purpose : Broiler Sale.", and the farmer's security money is not changed
- Money tab: totals are in the filter chips (৳7.39L collect · −৳2.44L advance); advance amounts show with a minus sign
- "Can ask" is now "Eligible: N DOC", worked out with each officer's DOC rate (default ৳50, tap "DOC rate" on the Money tab to change it)
- Tapping an active Date range chip clears it

## [v1.0.68] - 2026-12-27

### Added
- Money info (Pro): a Money tab and sidebar entry with every farmer's balance (to collect / in advance), search, filters and date range
- Money info: new entries with bank, branch, from-bank, transfer type and charges, linked to the farmer's sales; a ready-to-send deposit message; edit, revert and history for each entry
- Money info: opening balance (Farmer owes (+) / Farmer in advance (−)) and a per-farmer statement Excel in the company 客户对账单 layout
- Money info: dashboard alert for money to collect; Money info button on the farmer page
- Farmer code: set it in Edit Profile or when registering (optional, after Mobile number); unique in the organization
- New farm visits: record visits to prospective farms (location, farmer, capacity, feed, DOC, company) with a ready-to-send message
- Weekly report: a Sat–Thu report filled from your visits, editable before saving, with Excel in the company sample layout (only after saving)
- Download Reports: Money info (all farmers: Index + each farmer's statement), Weekly Reports (a whole month: summary + each week; managers get an officers × weeks grid), New Farm Visits and Farmer Visits (grouped by farmer, latest 5000)
- Download All Reports includes the new reports
- Manager mode: officer filter on Farmer Visits and the officer's name on every visit row
- Running cycles: Edit bird type

### Fixed
- Download Reports: each card keeps its own date range
- Long lists inside sheets (officer list, price policies, bird types and more) scroll
- Sale order message marks each farm's average weight (+-); create-order Copy uses the same message
- Monthly DOC placements row stays inside its card
- Deleting a sale warns in bold that all sales of the cycle are deleted
- Presentation editor: no full-screen keyboard in landscape

## [v1.0.67] - 2026-12-15

### Added
- Presentations: new decks follow the standard monthly deck slide by slide (order, titles, layouts, charts, cards and pictures); with no data a slide keeps its standard layout with blank values to fill in
- Presentations: Area Wise Volume shows the target, DOC input and achievement cards and one card per area; it uses the same numbers as Monthly Target and Achievement and Month Wise Doc Placement
- Presentations: Faced with problems shows 12 month cards; Area-Based Farmer No & Capacity has a second axis for the farmer numbers
- Presentations: Sync this month's data or Sync whole year data on a report slide, in the editor and for the whole deck. This month only keeps earlier months as the slides show them; a table you rearranged is asked about first
- Presentations: imported charts are linked to their tables (editing the table updates the chart). Charts drawn with shapes become real linked charts when the table agrees; when it does not, import shows the differing values and offers to fill the table from the chart
- Beautify: list slides become icon grids, icon cards or numbered lists; paragraph slides get Key point, Two columns or Highlight card; report slides get a styled table (best and worst marked), number cards and the best month marked on the chart. Flip between the options before applying
- Presentation editor: colours grouped as Recent, Theme and Standard (red, blue, purple...), a Select all button, and the selection stays after changing a colour
- Presentations: a Regular Customers slide (buyers on 3 or more sale days this month) right after the Broiler Customer List; decks from earlier months get it next month
- Presentation editor: Delete slide in the More menu (asks first, one undo step; the last slide can't be deleted)

### Fixed
- Presentations: Empty Farmer List shows only farms that have been empty for at most 60 days
- Presentations: Total Farm List and Equipment lists only farms with a running cycle
- Presentations: Monthly Feed Sale (Ton) keeps tons exact (bags x 50 / 1000, two decimals instead of one) and its table has a year Total column
- Presentations: My Area Yearly Price Summary is a bar chart (our price next to the average price)
- Presentations: the running stock slide no longer has the Last Stock Updated column
- Presentations: month names in titles and text follow the new month in "From last month" and imports, also written as "November, 2026", "Nov 2026", without a year ("Doc Placement October") or misspelt; month-by-month lists and table cells are left alone
- Presentations: background pictures from Beautify and AI infographics are visible now (the colour wash over them was almost opaque); the wash stays strong only behind the text and fades out beside it, in the app and in PowerPoint
- Presentation editor: the text box turns dark while typing white or light text (and white for dark text), and the chosen colour shows a tick
- Presentations: importing a PowerPoint no longer syncs report slides from your data unless you turn it on
- Presentations: bar + target charts show their values inside the bars, clear of the target line
- Presentation editor: the formatting row sits under the text box, so Android's Cut / Copy / Share bar no longer covers the colours
- Presentations: Beautify visibly changes text slides (a Card layout when the AI picks none, numbered lists become bullets, long texts up to 600 characters can be rewritten, imported text slides get the text layouts) and says "already looks good" instead of showing an unchanged preview

## [v1.0.66] - 2026-12-14

### Added
- Monthly Presentations (officers, Pro): build your monthly review deck on the phone. Report slides (DOC placement, targets, area volume, running stock, empty farmers, production record, Jan-Dec performance, feed, FCR, prices, seasonal management) are filled from your data; the rest come with the standard text ready to edit
- Presentations: nine more slides fill from your data (feed delivered, empty farms, capacity, farm list, farm visits, problems by month, additions, cancellations, customers), and DOC targets carry forward from earlier months
- Presentation editor: edit text with bold, italic, underline and colour per word; tables and chart data with row and column tools, merged cells and Make chart from a table; photos from gallery or camera with move, resize, stretch, rotate, crop and flip; slide sidebar with drag to reorder; pinch to zoom; undo and redo
- Present slides full screen and export a PowerPoint (.pptx) file to share
- Presentations: Update from my data on any report slide, Import PowerPoint (.pptx) from the deck list (report slides can be rebuilt from your data for the new month)
- Presentations: animations (appear, fade, fly in, zoom) and slide transitions (fade, push) in the presenter and the exported PowerPoint, four themes with a theme picker, and more layouts for title, section, text, chart and photo slides
- AI in presentations: key insights from your numbers, drafts of Targets, Work Plan and Problems, rewrite or translate text (English or Bangla), Beautify a slide, generate pictures, AI infographics, voice to slide, and tables from a photo or picture; always a preview you accept

### Fixed
- AI features (farmer and order extraction, risk assessment, supply prediction) work again after the AI provider retired the old models

## [v1.0.65] - 2026-12-08

### Added
- Accounts with two-factor authentication can now finish signing in on the app: after the password, enter the code sent by email, a code from an authenticator app, or a backup code, and optionally trust the device for 30 days

### Fixed
- Signing in no longer jumps back to an empty sign-in screen while the app re-checks your session
- Security: updated dependencies to patched versions, including the sign-in library

## [v1.0.64] - 2026-11-23

### Fixed
- Price fields in My Prices and Price Policies now accept decimal values like 41.5 — previously the decimal point disappeared as you typed

## [v1.0.63] - 2026-11-23

### Added
- Feed transfers now copy a ready-to-paste message (date, from and to farm, quantity per feed type and total) as soon as the transfer succeeds, and transfer rows in the stock ledger and farmer ledger have a Copy button to get the same message again later
- Each officer can now set their own DOC, feed and selling prices from My Prices, and sales, profit and the production and performance reports use them from the date they take effect. Officers who have not set prices are reminded when the app opens, and until then the organization prices apply. The sale and adjust forms show your current prices as placeholders, and managers can view and edit any officer's prices from Price Policies

## [v1.0.62] - 2026-10-26

### Added
- Cycle details now show how many farm visits a cycle has and when it was last visited, with a Farm Visits section between Sales History and Other Cycles listing every visit report. From there you can add a new visit, edit, copy or delete a report

## [v1.0.61] - 2026-10-26

### Added
- Farmer Visit Reports (Pro): a new Farmer Visits screen in the drawer lists every visit report, with search by farmer name, date range and sorting by date or farmer, plus copy and delete on each report
- Farmer Visit action in the cycle actions menu opens a bottom-sheet form with age, mortality, weight, feed by type (B1, B2 or any you add), litter, disease, medicine and suggestions. Standard weight and FCR are filled in from the standard table, average FCR is calculated for you, and View report shows the message to review, copy, save or edit before saving. Saving copies the report to your clipboard and updates the cycle's total mortality

## [v1.0.59] - 2026-09-18

### Added
- Farmer picker in the feed order modal now loads every farmer as you scroll instead of stopping at the first 20
- Cycle create screen now has a farmer search box — previously the list was capped at 100 farmers with no way to search it
- Sales history now scrolls back through the entire record instead of stopping at the most recent 100 sales

### Changed
- Sales search now runs on the server across farmer name, buyer and location, so it finds matches anywhere in the history rather than only within the loaded sales

### Fixed
- Cycles created by confirming a DOC order now read day 0 on the day the chicks arrive, and day 1 the following day. The actual placement date is recorded on the cycle, so deaths on arrival day can still be logged
- Rejected birds are no longer carried over from the previous sale when recording a new one — the field starts at 0, so the remaining bird count no longer gets stuck with birds that were already removed
- Sale preview now counts rejected birds from every earlier sale, so a final sale correctly shows zero birds remaining and offers to close the cycle
- Cycle-level rejected bird totals, survival rate and FCR/EPI now sum rejected birds across all sales instead of reading only the latest sale

## [v1.0.56] - 2026-07-08

### Added
- Delete All button (trash icon in screen header) for DOC and Sale order tabs — officers can bulk-delete all their own orders with a single confirmation; uses the themed bottom sheet confirm modal

## [v1.0.55] - 2026-06-23

### Added
- Sale Orders can now be edited after creation (officer who created it), matching Feed/DOC order edit support

## [v1.0.54] - 2026-06-09

### Added
- Price Policies management screen for managers/owners (Management mode only) — accessible from the drawer under Members
- Timeline view showing all price policies with the current active policy highlighted in green
- Swipe left on any policy row to edit or delete it
- Add/edit via scrollable bottom sheet with date picker and numeric inputs for all three prices (feed/bag, DOC/bird, base sell)
- Delete a policy shows a confirmation alert; deleting the current policy warns explicitly

### Fixed
- Preview sale feed cost now reads from `price_policies` table (same as saved sales) instead of stale `organization.feedPricePerBag` — preview and confirmed sale profit breakdown now match

## [v1.0.53] - 2026-06-04

### Changed
- Feed bag price updated from ৳3220 to ৳3325 per bag (company policy update)
- Profit margin base rate updated from ৳141 to ৳145 per kg (company policy update)
- Price defaults now read from organization settings in database — allows per-organization pricing
- Profit details modal now shows the actual prices used in each cycle's calculation

### Fixed
- Adjusting a previous sale now correctly uses the original prices from when the sale was first recorded
- Sell and adjust-sale form placeholders updated to reflect new default prices (৳3325 feed / ৳145 recovery)
- Recovery price fallback was hardcoded to 141 — now uses the configured base sell price

## [v1.0.51] - 2026-05-03

### Fix
- Fixed average weight when rejected birds

## [v1.0.45] - 2026-03-30

### Add
- Rejected birds added in sale and adjust sale function

### Fix
- Report DOC Placement

## [v1.0.44] - 2026-03-24

### Fix
- Transfer now depends on main stock instead of remaining stock

### Fix
- Spacing in stock ledger page now shows log type perfectly

## [v1.0.43] - 2026-03-16

### Fix
- Stock change type fixed

### Added
- Party name display

## [v1.0.42] - 2026-03-11

### Add
- Balance in every log of ledger

### Fix
- Search in sales page fixed

## [v1.0.41] - 2026-03-11

### Fix
- Adjust and Sell modal decimal problem fixed!

### Fix
- Order message fix

### Fix
- Farmer name in date of sales page

### Fix
- Management Cycle permission
## [v1.0.40] - 2026-03-11

## [v1.0.39] - 2026-03-11


## [v1.0.38] - 2026-03-10

### Added
- Main stock adjustment fixed

## [v1.0.37] - 2026-03-10

### Added
- Track previous or next sale by button

## [v1.0.32] - 2026-03-08

### Fix
- Sales group by date

### Added
- DOC input date added

## [v1.0.29] - 2026-03-05

### Added
- **Pull-to-Refresh:** Manager mode Overview, Officers, and Members pages now support pull-to-refresh for live data updates.
- **Member Role in Pending Approvals:** The pending approvals list in the Members page now displays the requested role (Officer/Manager) for each pending member.
- **Confirm Modals for Member Actions:** Replaced system alert dialogs for Deactivate/Activate and Remove member actions with themed bottom sheet confirm modals, including a loading indicator while processing.
- **Social Auth Flag:** Created a module-level auth flag (`lib/social-auth-flag.ts`) that persists across React remounts to prevent sign-in page flashes when returning from Google authentication.

### Changed
- **Splash Screen:** Removed the app logo from the native Android splash screen. Now shows a plain background color only — the BirdyLoader is the sole animated loader throughout the app.
- **ConfirmModal Component:** Enhanced with `isLoading` prop support to show an ActivityIndicator on the confirm button while waiting for API responses.

### Fixed
- **Auth State Leakage:** Added `queryClient.clear()` to all sign-out paths (settings, pending-approval, error boundary) and sign-in/sign-up success flows to prevent stale cached data from previous sessions leaking into new logins.
- **Stale Pending Approval Screen:** Fixed an issue where logging out and signing in as a different user would briefly show the previous user's "Waiting for Approval" screen due to cached membership data.
- **Join Org / Pending Approval Delays:** Replaced manual `router.replace()` navigation with `trpc.useUtils().invalidate()` to let the AuthGuard handle routing, eliminating race conditions and delays.
- **Social Sign-In Flash:** Fixed the "Connecting securely..." overlay disappearing and briefly revealing the sign-in form when returning from Google OAuth, by using a module-level flag set before opening Chrome Custom Tab.
- **Sign-Out Loop:** Fixed infinite loading loop after sign-out caused by persistent deep link URLs re-triggering the auth callback detection. Implemented URL consumption via `consumedUrlRef`.
- **Sign-Out Loading Flash:** Eliminated the "Synchronizing" loader appearing during sign-out by detecting sign-out state (`hadSessionRef`) and bypassing all loading states for immediate redirect to sign-in.
- **Access Level Updates:** Disabled role and access level update buttons for non-OWNER users in the Members screen, matching backend restrictions.

## [v1.0.27] - 2026-03-04

### Added
- **Interactive Tour Guide:** Added a comprehensive step-by-step Interactive Tutorial in the sidebar to help new Officers and Managers learn the system.
- **Deep-Dive Explanations:** The tutorial explicitly explains hidden features, including FCR/EPI math, Smart Watchdog rules, auto-reopening logic, and cascade updates.
- **Safety Limits Documented:** Added clear documentation on system bounds (e.g., maximum limits for stock entries, DOC counts, and backdating rules) to prevent user errors.

### Fix
- Added Branch Name and Officer Name auto-fill explanation in Orders and Reports workflows.
- Adjusted tutorial accessibility and persistence to ensure users only see relevant tips based on their current Role (Manager vs Officer) and active Mode.
## [v1.0.26] - 2026-03-03

### Fix
- Pro guard for backdate cycle modal

## [v1.0.25] - 2026-03-03

### Fix
- Added loader for Confirm Adjustment button in the Adjust Sale Modal.

### Fix
- Farmer list loader added

### Fix
- Sale details loader now closes after all calculation.

### Fix
- Branch input background color changed to transparent.

### Fix
- Farmer header details updated

### Added
- Cycle Backdate! You can now change the cycle start and end date accordingly without affecting any conflict with other records!

## [v1.0.24] - 2026-03-02

### Added
- Branch info is automatically fileld in orders

### Added
- Orders can be deleted after confirmation now

## [v1.0.23] - 2026-03-02

### Fix
- Pop up update modal once

### Fix
- Farmer delete update farmer list

### Added
- Other cycles can be seen now

## [v1.0.20] - 2026-03-02

### Added
- Storage Selection once

## [v1.0.18] - 2026-03-02

### Changed
- Officer name font size increased in report

### Added
- Officer information is available in reports now

### Added
- Now users can edit their name, mobile number and branch!

## [v1.0.17] - 2026-03-02

### Added
- Dark Mode added

## [v1.0.16] - 2026-03-02

### Added
- Beautiful loader in download all reports button

### Changed
- Color combination of download all reports changed

### Added
- Officer name in report header

## [v1.0.15] - 2026-03-02

### Added
- Previously sold value in message of sale event

### Changed
- Show only age in sale report

### Added
- Shows reverting changes in download all report button when stopped

### Changed
- All report download progress bar

### Fix
- officer selector keyboard popup

### Changed
- Cannot save file while all reports are being generated

### Added
- Download all Reports cancellation

### Added
- Download all Reports

### Changed
- File naming and directory now follows Year/Month/Date/FileName-Version format

### Changed
- Officer selector design updated

### Added
- Officer selector searchability

### Fixed
- Ranged Reports date [month] fixed

## [v1.0.14] - 2026-03-02

### Added
- Version checker show only once per session

### Added
- New update modal with version comparison.
- Manual update check in Settings.
- Session-based update dismissal.
- Custom premium alert modals for status messages.

### Fixed
- Date format consistency in PDF and Excel reports (`formatLocalDate`).
- Group header labels in DOC Placements and Sales Ledger reports.
