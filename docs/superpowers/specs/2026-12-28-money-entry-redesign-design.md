# Money info: entry redesign, chip totals, Can ask price

Date: 2026-12-28. Builds on `2026-12-26-money-info-design.md`.

## Goals

1. Replace the two purpose buttons in the entry sheet with three tabs: **Broiler sale**, **Deposit**, **Security money**.
2. Replace the big "To collect / In advance" tiles with totals inside the filter chips.
3. Make **Can ask** use an editable price per DOC (default ৳50) instead of the price policy.

## 1. Entry sheet tabs

The tabs sit where the purpose buttons are. When editing an entry, its tab is locked.

### Broiler sale (`broiler_sale`, +)
- Shows the farmer's available sales (same source as today's sales picker: `availableSales`) inline, as a **single-choice** list: tap one to select it, and tapping another switches the selection.
- Optional fields: **Order no** and **Note (personal)**.
- No bank fields, no bank charge, no message.
- The entry date is the picked sale's date.
- Save button: `Add sale · +৳<amount>`. On success, close and toast. There is no message sheet.
- The "sale before opening date" confirmation stays.
- Editing an old entry that holds several sales: it shows all of them, and the officer can remove sales or switch to one sale. Any bank data stored on the old entry is kept unchanged on the server and not shown.

### Deposit (`deposit`, −) — new
- Same fields and checks as Security money: amount, date, bank (required), from bank + bank note, branch, bank charge, note.
- The message is the same as Security money's, except the last line is `Purpose : Broiler Sale.`
- Saving it does **not** change `farmer.securityMoney`.
- Ledger effect is −, the same as Security money. In the statement and Excel it is a plain **Receipt** row, exactly like a security money receipt (no "Broiler sale" text; that wording is only in the message).

### Security money (`security_money`, −)
- Unchanged, including the `farmer.securityMoney` update and the message.

## 2. Backend (feed-reminder-up)

- **`Purpose` type:** `"broiler_sale" | "security_money" | "deposit"`. It lives in `modules/money/lib/ledger.ts` and in the type on the `db/schema.ts` column. The column is text, but it has a CHECK constraint, which the DDL below widens.
- **`signedAmount` / `entryAmount`:** `deposit` behaves like `security_money`, using the typed amount with a − sign.
- **`buildStatement`:** a `deposit` entry is a Receipt with the same fields as a security receipt (description stays empty). No code change is needed beyond the type, because every non-sale entry already becomes a Receipt.
- **`entryInput`** (`modules/money/server/schemas.ts`):
  - `broiler_sale`: drops the bank fields and keeps `saleEventIds` (min 1), `orderNo`, `entryDate` and `note`. The array stays so old multi-sale entries can still be edited. The app sends one id for new entries.
  - `deposit`: new, the same shape as `security_money`.
  - The bank-note refine applies only to `deposit` and `security_money`.
- **Service:**
  - Create/update writes `bankCode = null` (and the other bank columns null) for a new broiler sale.
  - On update of an old broiler sale, bank columns are left untouched.
  - The `farmer.securityMoney` adjustment code path stays limited to `security_money`.
  - Revert and history: a deposit is treated like security money, minus the security-deposit update.
- **DDL:**
  - `ALTER TABLE money_entries ALTER COLUMN bank_code DROP NOT NULL;`, plus `bankCode` without `.notNull()` in `db/schema.ts`. The column is required today; a broiler sale entry no longer has a bank, so it must be allowed to be empty.
  - The `purpose` column has a CHECK constraint (`money_entries_purpose_check`) allowing only the two current purposes: drop it and re-add it with `'deposit'` included.
  - `ALTER TABLE member ADD COLUMN can_ask_price numeric NOT NULL DEFAULT 50;` (see section 4).
  - Both statements go in one script in `scripts/` with the usual `ep-dark-shape` / `ALLOW_PROD` guard. In prod it runs only at release time, after a backup.
- **Can ask:** the server keeps computing `canAsk`, but with the officer's `member.can_ask_price` instead of the price policy (`docPriceCache` / `docPriceFor` are replaced by a lookup of that column). The farmer output returns the price used, as today's `docPrice`.

## 3. Money tab: chip totals (option C)

- Remove `MoneyTiles`.
- The filter chips become:
  - `All <n>`
  - `৳7.39L collect · 3` (red amount, red-tinted border)
  - `৳2.44L advance · 3` (green amount, green-tinted border)
  - `Date range`
- Amounts use lakh short form: ≥ 1,00,000 → `৳x.xxL`, ≥ 1,000 → `৳x.xK`, otherwise the full figure. Add this as a pure `takaShort` helper in `lib/money/format.ts`.
- The chips still filter the list, and the totals still cover the whole scope (from `summary` / list tiles, as today).
- The manager view uses the same chips.

## 4. Can ask price

- Stored in the database: new column `member.can_ask_price` (numeric, default 50). It belongs to the officer who owns the farmer.
- Officers: a chip `DOC rate ৳50` on the Money tab, next to Date range. Tapping it opens a small sheet with a numeric input (must be > 0), Save, and "Reset to 50".
- New procedure `officer.money.setCanAskPrice({ orgId, price })` updates the caller's own member row. Afterwards the list and farmer queries are invalidated.
- Managers see each farmer's Can ask computed with that farmer's officer's price. The chip is read-only for managers and is shown only when one officer is filtered.
- `money.list` returns the caller's (or the filtered officer's) price so the chip can show it.
- **Wording:** farmer cards show `Eligible: 1,153 DOC` (was "Can ask 1,153"). The farmer page shows "Eligible for 1,153 DOC at ৳50 each." Price = the officer's DOC rate. Internal names (`canAsk`, `can_ask_price`) stay as they are.

## 5. Not changing

Security money flow, opening balance, statements' date range, Excel layout (other than the new receipt type), reports cards, and Pro gating.

## 6. Testing

- **Backend check script** (tsx, in the style of the existing `lib` checks), asserting:
  - deposit is signed −;
  - deposit appears as a Receipt in `buildStatement`;
  - `entryInput` accepts a broiler sale without bank fields and rejects a deposit without a bank.
- **App check script:**
  - `entryMessage` with purpose `deposit` ends in `Purpose : Broiler Sale.`;
  - `takaShort` cases;
  - (Can ask is server-side: the backend check script asserts `canAskDoc(-100000, 50) === 2000`.)
- **Typecheck** both repos. Ignore the known pre-existing errors.
- **Emulator run-through on the demo backend.** Run the DDL on the dev DB first. Then:
  - add a broiler sale (one sale), a deposit and a security entry;
  - check the balance, the statement, and that the farmer's security deposit changes only for the security entry;
  - change the Can ask price and see the cards update, and see it persist after an app restart.
