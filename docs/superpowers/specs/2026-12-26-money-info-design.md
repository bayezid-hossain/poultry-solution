# Money info — design

Date: 2026-12-26 · Status: draft for review · Part B of the 2026-12-26 officer feedback list
Repos: app `poultry-solution`, backend `feed-reminder-up` · Mockups: `.superpowers/brainstorm/*/content/` (money-info-v5, deposit-form, multi-sale, one-form, dashboard-excel)

## 1. Goal

Officers track money per farmer: chicken sales the farmer owes for (+) and security money the farmer pays in (−). They see who owes, who is in advance and how much DOC an advance can buy, send the standard deposit message, and download a per-farmer statement Excel in the company's 客户对账单 layout.

## 2. Navigation

- **Home** tab is removed from the tab bar; the Home screen moves to the drawer as **Dashboard**.
- New **Money** tab is added as the **last** tab.
- Managers: Money tab uses the existing officer filter (`useGlobalFilter` / `OfficerSelector`). Managers with edit rights can add, edit and revert entries; view-only managers only view.

## 3. Balance rules

`balance = opening balance + Σ broiler-sale entries − Σ security-money entries` (non-reverted entries only).

- **Positive** = to collect (red). **Negative** = in advance (green). Zero = settled.
- **Can ask (DOC)** = `|balance| ÷ docPricePerBird`, only when balance < 0, rounded down. Price = current `price_policies` row for the officer (officer override, else org default; latest `effectiveFrom ≤ now`).
- **Running DOC** = sum of DOC on the farmer's running cycles. Shown next to Can ask.

## 4. Screens

### 4.1 Money tab (list)

- Tiles: **To collect** (sum of positive balances, count) and **In advance** (sum of negative balances, count).
- Search (name or code). Chips: All / To collect / Advance / date range (entries dated in range).
- Farmer card, two rows:
  - Top: initials avatar, name, code `#…` with ✎ (or amber **New farmer** when no code), location, balance on the right.
  - Bottom, after a divider: chips **Can ask N** (only in advance) and **🐣 Running X DOC**; **+ New entry** button on the right.
- Tap card → farmer detail.

### 4.2 Farmer detail

- Hero: code · location, balance, "In advance: can still ask for N DOC at ৳P", stats Running DOC / Security money / Opening.
- Buttons: **+ New entry**, **⬇ Statement**.
- Statement list, newest first: each entry row shows date, purpose, amount, bank description, and the balance after it. Reverted rows greyed out with a REVERTED tag. Opening balance row at the bottom.
- Tap an entry → entry details.

### 4.3 First open per farmer: opening balance

The first time an officer opens a farmer in Money info, they set an **opening balance** (default ৳0, positive or negative) and its **date** (default today). This date is the farmer's **cutoff date**. Editable later from farmer detail; changes are logged.

### 4.4 New entry form (one form)

Top: **Purpose** switch — **Broiler sale (+)** / **Security money (−)**.

| Field | Broiler sale | Security money |
|---|---|---|
| Sales (multi-select sheet) | required, ≥1 | — |
| Amount | sum of picked sales, read-only | required, typed |
| Date | required, default today | same |
| Bank name | required, picker | same |
| From bank | optional picker; empty = same bank | same |
| Bank note NPSB/BFTN/EFTN/RTGS | shown only when From bank set; required then | same |
| Bank charge | optional number | same |
| Branch name | optional, searchable per bank; free text allowed | same |
| Order no | optional free text (official number, never generated) | — |
| Note (personal) | optional; private | same |

**Sales sheet**: bottom sheet with search (date or kg), checkbox list of the farmer's sales dated on/after the cutoff date and not linked to any non-reverted entry, newest first. Each row: sale date, kg, cycle, amount. Footer: selected count, running total, Done. **Show older sales** link reveals pre-cutoff sales with a warning ("should already be inside the opening balance") and a confirm on save. In the form, picked sales show as removable chips plus "N sales · X kg · ৳Y".

**Sale amount and kg** always come from the sale's **selected report** (`sale_events.selectedReportId` → `sale_reports.totalAmount/totalWeight`); if no report is selected, fall back to `sale_events.totalAmount/totalWeight`. Read live: if the selected report changes later, the entry, balance and Excel show the new values. No history row for that.

**Security money side effect**: saving a Security money entry adds its amount to `farmer.securityMoney` and writes a `farmer_security_money_logs` row (reason "Money info entry"). Editing the amount adjusts by the difference; reverting subtracts it. Editing security money from the farmer profile does **not** touch Money info.

**Farmer code**: editable from the Money list (✎), farmer detail, and the existing farmer page; one shared field.

### 4.5 Message

Generated for both purposes; shown after save with **Copy** and **Share**, and copyable again from entry details. Every line is always present, empty when blank:

```
Date : 26/12/2026
Farmer's Code : 8417407
Account Name : Akhlas uddin
Amount : 100,000 tk
Bank Charge :
Bank Name : DBBL
Branch Name:
Purpose : Broiler sale.
```

- Date `dd/MM/yyyy`; amount with thousands commas (`100,000`); code empty when farmer has none.
- Bank Name: bank short code (e.g. `DBBL`). With From bank: `DBBL (NPSB from BRAC Bank)`.
- Purpose: `Broiler sale.` or `Security money.`

### 4.6 Entry details, edit, revert, history

- Details: purpose, amount, date, bank line, sales (for broiler sale), order no, note, Copy message.
- **Edit** reopens the form filled in. Sales sheet shows this entry's sales ticked plus all free sales; unticking frees a sale immediately. Sales linked to other entries never show.
- **Revert** asks for a reason; entry stays visible greyed out, leaves the balance and Excel, frees its sales, undoes its security money change. Reverted entries cannot be edited.
- **History**: one row per create/edit/revert with date-time, who, and change kind ("Created", "Sales changed", "Date changed", "Bank changed", "Amount changed", "Reverted: reason"). No old values stored.

### 4.7 Banks and branches

- Static list of Bangladesh scheduled banks (~61) in the app, each `{code, name, short}` — e.g. `{DBBL, Dutch-Bangla Bank, Dutch}`, `{BRAC, BRAC Bank, Brac}`. Checked against Bangladesh Bank's list at build time.
- Picker: search box, **Popular** on top (DBBL, BRAC, Islami, Sonali, City, Pubali, Krishi), then all A–Z.
- **Branches**: no third-party list. The table fills up from officers' input: a typed branch is saved and suggested next time for that bank, shared across all organizations (branch names aren't private). No match → typed text is saved.
- Statement description for an entry: `<short of bank>` or `<short of bank>-<short of from bank>` (e.g. `Dutch`, `Dutch-Brac`).

### 4.8 Dashboard alert

Red **Money to collect** card at the top of the Dashboard, only when at least one farmer has a positive balance: total, top 3 farmers by amount, "+ N more", **Open Money →** (Money tab filtered to To collect). Follows the officer filter for managers.

### 4.9 Excel statement (per farmer)

From farmer detail → **⬇ Statement** → pick date range → `.xlsx` shared via the system share sheet.

- Title `客户对账单 Customer Statement`.
- Header: Customer `<code> <name>, <location>`; Period `from – to`; Prepared by `<officer name>`; Date `<today>`.
- Columns: Date · Type · Order no · Description · Quantity (kg) · Amount · Balance.
- Rows, by date ascending:
  - First row `期初 Opening`: opening balance plus all non-reverted entries dated before the period start.
  - **Invoice** — one row per sale in each broiler-sale entry: entry date, entry order no, description = sale type (e.g. "Broiler sale"), kg and amount of that sale.
  - **Receipt** — one row per security-money entry: description = bank statement description, amount negative.
  - Running balance per row.
- Total row (kg sum, net amount, closing balance).
- Footer **Record** block: Company reconciliation · Customer reconciliation record · Check for the personnel · Customer Signature/Stamp/Fingerprint · New Hope Farms · Salesman signature · Id number · Contact Number · Date of reconciliation.
- Reverted entries excluded.

## 5. Data model (backend, new migration)

- `farmer.code text null` — farmer code; unique per org when not null.
- `money_accounts` — one row per farmer once opened: `farmerId (unique)`, `openingBalance decimal`, `cutoffDate timestamptz`, `createdBy`, timestamps.
- `money_entries`: `id`, `organizationId`, `officerId` (farmer's officer), `farmerId`, `purpose` (`broiler_sale` | `security_money`), `entryDate`, `amount decimal` (security money only; broiler sale computed), `bankCode`, `fromBankCode null`, `bankNote null` (NPSB/BFTN/EFTN/RTGS), `bankCharge decimal null`, `branchName null`, `orderNo null`, `note null`, `status` (`active` | `reverted`), `revertReason null`, `revertedAmount decimal null`, `createdBy`, timestamps.
- `money_entry_sales`: `entryId`, `saleEventId`. Partial unique index on `saleEventId` for active entries (enforced by a `active boolean` column kept in sync with the entry status, since partial indexes can't join).
- `money_entry_logs`: `entryId`, `kind`, `reason null`, `changedBy`, `changedAt`.
- `bank_branches`: `bankCode`, `name`, `routingNo null`, `organizationId null` (null = seeded, set = typed by that org). Index on `(bankCode, name)`.

All amount maths server-side. Officer routes scope to `ctx.user.id`'s farmers; management routes take `officerId` and check org membership and edit rights.

## 6. Backend API (tRPC)

`officer.money.*` and `management.money.*` (same shape, management adds `officerId`):

- `list({search, filter, from, to})` → farmers with balance, canAsk, runningDoc, code.
- `summary()` → to-collect total/count/top 3, advance total/count (Dashboard + tiles).
- `farmer({farmerId})` → account, entries with computed amounts and balance-after, security money, docPrice.
- `openAccount({farmerId, openingBalance, cutoffDate})` / `updateAccount(...)`.
- `availableSales({farmerId, includeOlder, entryId?})`.
- `createEntry`, `updateEntry`, `revertEntry({entryId, reason})`.
- `setFarmerCode({farmerId, code})`.
- `branches({bankCode, q})`.
- `statement({farmerId, from, to})` → rows for the Excel (built client-side).

## 7. Errors and edge cases

- Sale already linked (race) → unique index rejects; form shows "This sale was just added elsewhere" and reloads the sheet.
- Duplicate farmer code in org → inline error.
- No DOC price policy → Can ask hidden.
- Farmer deleted/archived → hidden from list; entries kept.
- **Deleting a sale that is in an active Money info entry is blocked** — both deleting the sale itself and anything that would cascade-delete it (e.g. deleting its cycle history). Note: deleting one sale deletes all sales of that cycle (`officer.sales.delete`), so the check covers every sale of the cycle. **Manual cycle Reopen** (`officer.cycles.reopenCycle`) deletes all the cycle's sales, so it is blocked the same way: "N sales of this cycle are in Money info (entries of <dates>). Edit or revert those entries first." Auto-reopen after a sale adjustment keeps sale events (re-linked to the new cycle), so it is not blocked. Error: "This sale is in Money info (entry of <date>). Edit or revert that entry first." Sales linked only to reverted entries can be deleted; their link rows are removed first. Reverted entries store a frozen `revertedAmount` at revert time so their greyed-out row still shows an amount.
- Revert/edit on a security-money entry keeps `farmer.securityMoney` in step inside the same transaction.

## 8. Testing

- tsx + `node:assert` scripts (existing pattern):
  - balance, can-ask, statement row builder (opening roll-up, per-sale invoice rows, reverted excluded);
  - message builder (all lines, From bank format, number format);
  - bank description builder (`Dutch`, `Dutch-Brac`).
- Backend: entry create/edit/revert keeps sale links unique and security money in step (script against a dev DB branch).
- App: tsc + eslint; manual check on the Pixel.

## 9. Rollout

- Backend migration on a Neon dev branch first; **production DB backup before migrating prod**; ask before release.
- Separate PRs per repo on `feat/money-info`.

## 10. Out of scope

- Part C (farm-visit message, weekly report).
- Multi-farmer Excel.
- Automatic sale import (sales are only added by the officer).
