# Money info Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-farmer money ledger (broiler sales +, security money −) with a Money tab, one New entry form, the deposit message, edit/revert/history, a Dashboard alert and a per-farmer 客户对账单 Excel.

**Architecture:** Backend (`feed-reminder-up`, Next 15 tRPC + Drizzle/Neon) owns the data and all balance maths in a pure `modules/money/lib/ledger.ts`, wrapped by a scoped service used by thin `officer.money` / `management.money` routers. App (`poultry-solution`, Expo Router + NativeWind) owns presentation-only pure helpers (banks, message, xlsx sheet) and the screens. Sale amounts are read live from each sale's selected report.

**Tech Stack:** TypeScript, tRPC v11, Drizzle 0.45 (`@neondatabase/serverless`), zod, Expo SDK 54, expo-router, NativeWind, `xlsx-js-style`, `expo-clipboard`, `expo-sharing`, tsx + `node:assert` verify scripts.

**Spec:** `docs/superpowers/specs/2026-12-26-money-info-design.md` — read it first.

**Branches:** both repos on `feat/money-info` (already created from `main`). Backend repo path: `C:/Users/amiba/Projects/feed-reminder-up`. App repo path: `C:/Users/amiba/Projects/poultry-solution`.

**Hard rules for every task**
- Never run DDL against production. `scripts/ddl-money-info.js` refuses the prod host (`ep-dark-shape`) unless `ALLOW_PROD=1`; do not set it.
- Never print secrets or `.env` values.
- Do not merge, push to `main`, deploy or release.
- Commit after each task with a conventional message ending in `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

## File map

**Backend (`feed-reminder-up`)**
- Modify `db/schema.ts` — `farmer.code`; tables `moneyAccounts`, `moneyEntries`, `moneyEntrySales`, `moneyEntryLogs`, `bankBranches`; relations.
- Create `scripts/ddl-money-info.js` — idempotent DDL (dev only).
- Create `modules/money/lib/ledger.ts` — pure maths: sale value, entry amount, balance, balance-after, can-ask, statement rows.
- Create `modules/money/lib/guard.ts` — pure message builder for blocked deletes.
- Create `modules/money/server/schemas.ts` — zod inputs.
- Create `modules/money/server/money-service.ts` — DB loaders + mutations, scoped by `{orgId, officerId?}`.
- Create `modules/money/server/sale-guard.ts` — `assertSalesNotInMoneyInfo(tx, saleEventIds)`.
- Create `trpc/routers/officer/money.ts`, `trpc/routers/management/money.ts`; register in `officer.ts` / `management.ts`.
- Modify `trpc/routers/officer/sales.ts` (delete), `trpc/routers/officer/cycles.ts` (reopenCycle), `trpc/routers/admin/cycles.ts` (history delete) — call the guard.
- Create `scripts/verify-money-ledger.ts`, `scripts/verify-money-guard.ts`.

**App (`poultry-solution`)**
- Create `lib/money/banks.ts`, `lib/money/message.ts`, `lib/money/statement-sheet.ts`, `lib/money/format.ts`.
- Create `lib/use-money-api.ts`.
- Create `scripts/verify-money-banks.ts`, `scripts/verify-money-message.ts`, `scripts/verify-money-statement.ts`.
- Modify `app/(drawer)/(tabs)/_layout.tsx` — hide Home tab, add Money tab last.
- Create `app/(drawer)/(tabs)/money.tsx` — list.
- Create `app/money/[farmerId].tsx` — farmer detail.
- Create `components/money/*` — `money-farmer-card.tsx`, `money-tiles.tsx`, `opening-balance-sheet.tsx`, `bank-picker-sheet.tsx`, `branch-input.tsx`, `sales-picker-sheet.tsx`, `entry-form-sheet.tsx`, `entry-message-sheet.tsx`, `entry-details-sheet.tsx`, `farmer-code-sheet.tsx`, `statement-range-sheet.tsx`, `money-alert-card.tsx`.
- Modify `app/(drawer)/(tabs)/index.tsx` — Dashboard alert card.
- Modify `app/farmer/[id].tsx` — show/edit farmer code.

---

# Part 1 — Backend

### Task 1: Schema + DDL

**Files:** Modify `db/schema.ts`; Create `scripts/ddl-money-info.js`.

- [ ] **Step 1: Add `code` to `farmer`** (after `mobile`):

```ts
  code: text("code"),         // Optional - official farmer code; unique per org when set
```

and inside the farmer table's index array add:

```ts
  uniqueIndex("uq_farmer_code_per_org").on(t.organizationId, t.code).where(sql`code IS NOT NULL`),
```

- [ ] **Step 2: Add tables** after `farmerSecurityMoneyLogs`:

```ts
// =========================================================
// MONEY INFO (per-farmer ledger: broiler sales +, security money −)
// =========================================================
export const moneyAccounts = pgTable("money_accounts", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  farmerId: text("farmer_id").notNull().unique().references(() => farmer.id, { onDelete: "cascade" }),
  openingBalance: decimal("opening_balance").notNull().default("0"),
  cutoffDate: timestamp("cutoff_date", { withTimezone: true }).notNull(),
  createdBy: text("created_by").notNull().references(() => user.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const moneyEntries = pgTable("money_entries", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  officerId: text("officer_id").notNull().references(() => user.id),
  farmerId: text("farmer_id").notNull().references(() => farmer.id, { onDelete: "cascade" }),
  purpose: text("purpose").$type<"broiler_sale" | "security_money">().notNull(),
  entryDate: timestamp("entry_date", { withTimezone: true }).notNull(),
  amount: decimal("amount"),                 // security_money only; broiler_sale is computed from its sales
  bankCode: text("bank_code").notNull(),
  fromBankCode: text("from_bank_code"),
  bankNote: text("bank_note").$type<"NPSB" | "BFTN" | "EFTN" | "RTGS">(),
  bankCharge: decimal("bank_charge"),
  branchName: text("branch_name"),
  orderNo: text("order_no"),
  note: text("note"),
  status: text("status").$type<"active" | "reverted">().notNull().default("active"),
  revertReason: text("revert_reason"),
  revertedAmount: decimal("reverted_amount"),
  createdBy: text("created_by").notNull().references(() => user.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("idx_money_entries_farmer").on(t.farmerId),
  index("idx_money_entries_org_officer").on(t.organizationId, t.officerId),
]);

export const moneyEntrySales = pgTable("money_entry_sales", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  entryId: text("entry_id").notNull().references(() => moneyEntries.id, { onDelete: "cascade" }),
  saleEventId: text("sale_event_id").notNull().references(() => saleEvents.id, { onDelete: "cascade" }),
  active: boolean("active").notNull().default(true), // mirrors entry status; partial unique below
}, (t) => [
  index("idx_money_entry_sales_entry").on(t.entryId),
  uniqueIndex("uq_money_entry_sales_active_sale").on(t.saleEventId).where(sql`active = true`),
]);

export const moneyEntryLogs = pgTable("money_entry_logs", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  entryId: text("entry_id").notNull().references(() => moneyEntries.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // "Created" | "Sales changed" | "Date changed" | "Bank changed" | "Amount changed" | "Order no changed" | "Note changed" | "Reverted"
  reason: text("reason"),
  changedBy: text("changed_by").notNull().references(() => user.id),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("idx_money_entry_logs_entry").on(t.entryId)]);

export const moneyAccountLogs = pgTable("money_account_logs", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  farmerId: text("farmer_id").notNull().references(() => farmer.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // "Opened" | "Opening balance changed" | "Cutoff date changed"
  changedBy: text("changed_by").notNull().references(() => user.id),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("idx_money_account_logs_farmer").on(t.farmerId)]);

export const bankBranches = pgTable("bank_branches", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  bankCode: text("bank_code").notNull(),
  name: text("name").notNull(),
  routingNo: text("routing_no"),
  organizationId: text("organization_id").references(() => organization.id, { onDelete: "cascade" }), // null = seeded
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("idx_bank_branches_bank_name").on(t.bankCode, t.name)]);
```

Ensure `boolean` is imported from `drizzle-orm/pg-core` at the top of the file (add it to the existing import list if missing). Add relations near the other relations:

```ts
export const moneyEntriesRelations = relations(moneyEntries, ({ many, one }) => ({
  sales: many(moneyEntrySales),
  logs: many(moneyEntryLogs),
  farmer: one(farmer, { fields: [moneyEntries.farmerId], references: [farmer.id] }),
}));
export const moneyEntrySalesRelations = relations(moneyEntrySales, ({ one }) => ({
  entry: one(moneyEntries, { fields: [moneyEntrySales.entryId], references: [moneyEntries.id] }),
  saleEvent: one(saleEvents, { fields: [moneyEntrySales.saleEventId], references: [saleEvents.id] }),
}));
export const moneyEntryLogsRelations = relations(moneyEntryLogs, ({ one }) => ({
  entry: one(moneyEntries, { fields: [moneyEntryLogs.entryId], references: [moneyEntries.id] }),
}));
```

- [ ] **Step 3: Write `scripts/ddl-money-info.js`** (same guard pattern as `scripts/ddl-ai-usage.js`):

```js
// Idempotent DDL for Money info (farmer.code, money_* tables, bank_branches).
// Dev: node scripts/ddl-money-info.js
// Prod: only after a backup (node scripts/db-backup.js) and with ALLOW_PROD=1.
require("dotenv").config();
const { Pool } = require("@neondatabase/serverless");

(async () => {
    const url = process.env.DATABASE_URL || "";
    if (!url) throw new Error("DATABASE_URL is not set");
    if (url.includes("ep-dark-shape") && process.env.ALLOW_PROD !== "1") {
        throw new Error("Refusing to run on the production database (set ALLOW_PROD=1 after a backup)");
    }
    const pool = new Pool({ connectionString: url });
    const q = (s) => pool.query(s);
    await q(`ALTER TABLE farmer ADD COLUMN IF NOT EXISTS code text`);
    await q(`CREATE UNIQUE INDEX IF NOT EXISTS uq_farmer_code_per_org ON farmer (organization_id, code) WHERE code IS NOT NULL`);
    await q(`CREATE TABLE IF NOT EXISTS money_accounts (
        id text PRIMARY KEY,
        farmer_id text NOT NULL UNIQUE REFERENCES farmer(id) ON DELETE CASCADE,
        opening_balance numeric NOT NULL DEFAULT 0,
        cutoff_date timestamptz NOT NULL,
        created_by text NOT NULL REFERENCES "user"(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q(`CREATE TABLE IF NOT EXISTS money_entries (
        id text PRIMARY KEY,
        organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
        officer_id text NOT NULL REFERENCES "user"(id),
        farmer_id text NOT NULL REFERENCES farmer(id) ON DELETE CASCADE,
        purpose text NOT NULL CHECK (purpose IN ('broiler_sale','security_money')),
        entry_date timestamptz NOT NULL,
        amount numeric,
        bank_code text NOT NULL,
        from_bank_code text,
        bank_note text CHECK (bank_note IS NULL OR bank_note IN ('NPSB','BFTN','EFTN','RTGS')),
        bank_charge numeric,
        branch_name text,
        order_no text,
        note text,
        status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','reverted')),
        revert_reason text,
        reverted_amount numeric,
        created_by text NOT NULL REFERENCES "user"(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q(`CREATE INDEX IF NOT EXISTS idx_money_entries_farmer ON money_entries (farmer_id)`);
    await q(`CREATE INDEX IF NOT EXISTS idx_money_entries_org_officer ON money_entries (organization_id, officer_id)`);
    await q(`CREATE TABLE IF NOT EXISTS money_entry_sales (
        id text PRIMARY KEY,
        entry_id text NOT NULL REFERENCES money_entries(id) ON DELETE CASCADE,
        sale_event_id text NOT NULL REFERENCES sale_events(id) ON DELETE CASCADE,
        active boolean NOT NULL DEFAULT true
    )`);
    await q(`CREATE INDEX IF NOT EXISTS idx_money_entry_sales_entry ON money_entry_sales (entry_id)`);
    await q(`CREATE UNIQUE INDEX IF NOT EXISTS uq_money_entry_sales_active_sale ON money_entry_sales (sale_event_id) WHERE active = true`);
    await q(`CREATE TABLE IF NOT EXISTS money_entry_logs (
        id text PRIMARY KEY,
        entry_id text NOT NULL REFERENCES money_entries(id) ON DELETE CASCADE,
        kind text NOT NULL,
        reason text,
        changed_by text NOT NULL REFERENCES "user"(id),
        changed_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q(`CREATE INDEX IF NOT EXISTS idx_money_entry_logs_entry ON money_entry_logs (entry_id)`);
    await q(`CREATE TABLE IF NOT EXISTS money_account_logs (
        id text PRIMARY KEY,
        farmer_id text NOT NULL REFERENCES farmer(id) ON DELETE CASCADE,
        kind text NOT NULL,
        changed_by text NOT NULL REFERENCES "user"(id),
        changed_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q(`CREATE INDEX IF NOT EXISTS idx_money_account_logs_farmer ON money_account_logs (farmer_id)`);
    await q(`CREATE TABLE IF NOT EXISTS bank_branches (
        id text PRIMARY KEY,
        bank_code text NOT NULL,
        name text NOT NULL,
        routing_no text,
        organization_id text REFERENCES organization(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q(`CREATE INDEX IF NOT EXISTS idx_bank_branches_bank_name ON bank_branches (bank_code, name)`);
    const has = async (t) => (await pool.query(`SELECT count(*)::int n FROM information_schema.tables WHERE table_name=$1`, [t])).rows[0].n === 1;
    console.log("host:", new URL(url).hostname.split(".")[0]);
    for (const t of ["money_accounts", "money_entries", "money_entry_sales", "money_entry_logs", "money_account_logs", "bank_branches"]) {
        console.log(t, "present:", await has(t));
    }
    await pool.end();
})().catch((e) => { console.error(e.message || e); process.exit(1); });
```

- [ ] **Step 4: Run on dev**

Run: `node scripts/ddl-money-info.js`
Expected: `host: <dev host>` and every table `present: true`. If it prints "Refusing to run on the production database", STOP and report — do not set `ALLOW_PROD`.

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"`
Expected: `24` (the existing baseline). Any new error in `db/schema.ts` must be fixed.

- [ ] **Step 6: Commit** — `feat(money): schema and dev DDL for money info`

---

### Task 2: Pure ledger maths

**Files:** Create `modules/money/lib/ledger.ts`, `scripts/verify-money-ledger.ts`.

- [ ] **Step 1: Write the failing test** `scripts/verify-money-ledger.ts`:

```ts
import assert from "node:assert/strict";
import {
    saleValue, entryAmount, signedAmount, computeLedger, canAskDoc, buildStatement,
    type LedgerEntry,
} from "../modules/money/lib/ledger";

// saleValue: selected report wins, else the event's own figures.
assert.deepEqual(saleValue({ totalWeight: "1000", totalAmount: "80000" }, { totalWeight: "1250", totalAmount: "100000" }), { kg: 1250, amount: 100000 });
assert.deepEqual(saleValue({ totalWeight: "640", totalAmount: "51200" }, null), { kg: 640, amount: 51200 });

const d = (s: string) => new Date(`${s}T06:00:00.000Z`);
const sale = (id: string, date: string, kg: number, amount: number) => ({ saleEventId: id, saleDate: d(date), kg, amount, saleType: "Broiler sale" });
const base = { orderNo: null, bankCode: "DBBL", fromBankCode: null, bankNote: null, bankCharge: null, branchName: null, note: null, revertReason: null, revertedAmount: null, createdAt: d("2027-01-01") };

const e1: LedgerEntry = { ...base, id: "e1", purpose: "security_money", entryDate: d("2026-12-05"), status: "active", amount: 24500, sales: [] };
const e2: LedgerEntry = { ...base, id: "e2", purpose: "broiler_sale", entryDate: d("2027-01-03"), status: "active", amount: null, orderNo: "SO-1", sales: [sale("s1", "2027-01-01", 1250, 100000), sale("s2", "2026-12-28", 640, 51200)] };
const e3: LedgerEntry = { ...base, id: "e3", purpose: "security_money", entryDate: d("2027-01-03"), status: "active", amount: 100000, fromBankCode: "BRAC", bankNote: "NPSB", sales: [] };
const e4: LedgerEntry = { ...base, id: "e4", purpose: "security_money", entryDate: d("2027-01-04"), status: "reverted", amount: 5000, revertedAmount: 5000, sales: [] };

// entryAmount / signedAmount
assert.equal(entryAmount(e2), 151200);
assert.equal(entryAmount(e3), 100000);
assert.equal(entryAmount(e4), 5000);            // reverted shows its frozen amount
assert.equal(signedAmount(e2), 151200);
assert.equal(signedAmount(e3), -100000);
assert.equal(signedAmount(e4), 0);              // reverted never counts

// computeLedger: opening + broiler − security; balanceAfter in date order; newest first in rows.
const L = computeLedger(24500, [e3, e1, e4, e2]);
assert.equal(L.balance, 24500 - 24500 + 151200 - 100000);  // 51200
assert.deepEqual(L.rows.map((r) => r.entry.id), ["e4", "e3", "e2", "e1"]); // newest first; same-day ties by createdAt then id
assert.equal(L.rows.find((r) => r.entry.id === "e1")!.balanceAfter, 0);
assert.equal(L.rows.find((r) => r.entry.id === "e2")!.balanceAfter, 151200);
assert.equal(L.rows.find((r) => r.entry.id === "e3")!.balanceAfter, 51200);
assert.equal(L.rows.find((r) => r.entry.id === "e4")!.balanceAfter, 51200); // reverted: unchanged

// canAskDoc: only when in advance and a price exists; floor.
assert.equal(canAskDoc(-4495 * 50 - 10, 50), 4495);
assert.equal(canAskDoc(100, 50), null);
assert.equal(canAskDoc(0, 50), null);
assert.equal(canAskDoc(-1000, 0), null);
assert.equal(canAskDoc(-1000, null), null);

// buildStatement: opening roll-up, per-sale invoices, receipts, reverted excluded, running balance.
const S = buildStatement({ openingBalance: 24500, entries: [e1, e2, e3, e4], from: d("2027-01-01"), to: d("2027-01-31") });
assert.equal(S.opening, 0);                    // 24500 − 24500 (e1 before period)
assert.deepEqual(S.rows.map((r) => [r.type, r.amount, r.balance]), [
    ["Invoice", 100000, 100000],
    ["Invoice", 51200, 151200],
    ["Receipt", -100000, 51200],
]);
assert.equal(S.rows[0].kg, 1250);
assert.equal(S.rows[0].orderNo, "SO-1");
assert.equal(S.rows[0].description, "Broiler sale");
assert.equal(S.rows[2].bankCode, "DBBL");
assert.equal(S.rows[2].fromBankCode, "BRAC");
assert.equal(S.totalKg, 1890);
assert.equal(S.closing, 51200);
// `to` is inclusive for the whole day
const S2 = buildStatement({ openingBalance: 0, entries: [e2], from: d("2027-01-01"), to: new Date("2027-01-03T00:00:00.000Z") });
assert.equal(S2.rows.length, 2);

console.log("verify-money-ledger: ok");
```

- [ ] **Step 2: Run to see it fail**

Run: `npx tsx scripts/verify-money-ledger.ts`
Expected: FAIL — cannot find module `../modules/money/lib/ledger`.

- [ ] **Step 3: Implement** `modules/money/lib/ledger.ts`:

```ts
// Pure Money info maths. No DB, no dates beyond comparison. All amounts are numbers (taka).
export type Purpose = "broiler_sale" | "security_money";

export type LedgerSale = { saleEventId: string; saleDate: Date; kg: number; amount: number; saleType: string };

export type LedgerEntry = {
    id: string;
    purpose: Purpose;
    entryDate: Date;
    status: "active" | "reverted";
    amount: number | null;          // security_money only
    sales: LedgerSale[];            // broiler_sale only
    orderNo: string | null;
    bankCode: string;
    fromBankCode: string | null;
    bankNote: string | null;
    bankCharge: number | null;
    branchName: string | null;
    note: string | null;
    revertReason: string | null;
    revertedAmount: number | null;
    createdAt: Date;
};

type Num = string | number | null | undefined;
const n = (v: Num) => (v === null || v === undefined || v === "" ? 0 : Number(v));

/** kg and amount of a sale: its selected report if any, else the sale event's own totals. */
export function saleValue(event: { totalWeight: Num; totalAmount: Num }, selectedReport: { totalWeight: Num; totalAmount: Num } | null) {
    const src = selectedReport ?? event;
    return { kg: n(src.totalWeight), amount: n(src.totalAmount) };
}

/** Display amount (always positive). Reverted entries show their frozen amount. */
export function entryAmount(e: LedgerEntry): number {
    if (e.status === "reverted") return e.revertedAmount ?? 0;
    if (e.purpose === "broiler_sale") return e.sales.reduce((s, x) => s + x.amount, 0);
    return e.amount ?? 0;
}

/** Effect on the balance: broiler +, security −, reverted 0. */
export function signedAmount(e: LedgerEntry): number {
    if (e.status === "reverted") return 0;
    const a = entryAmount(e);
    return e.purpose === "broiler_sale" ? a : -a;
}

const chrono = (a: LedgerEntry, b: LedgerEntry) =>
    a.entryDate.getTime() - b.entryDate.getTime() || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

/** Balance plus each entry's balance-after, rows newest first. */
export function computeLedger(openingBalance: number, entries: LedgerEntry[]) {
    let bal = openingBalance;
    const asc = [...entries].sort(chrono).map((entry) => {
        bal += signedAmount(entry);
        return { entry, amount: entryAmount(entry), balanceAfter: bal };
    });
    return { balance: bal, rows: asc.reverse() };
}

/** DOC the farmer can still ask for: |balance| ÷ DOC price, only when in advance. */
export function canAskDoc(balance: number, docPrice: number | null | undefined): number | null {
    if (balance >= 0 || !docPrice || docPrice <= 0) return null;
    return Math.floor(-balance / docPrice);
}

export type StatementRow = {
    date: Date;
    type: "Invoice" | "Receipt";
    orderNo: string | null;
    description: string | null;     // Invoice: sale type. Receipt: null (app builds it from bank codes)
    bankCode: string | null;
    fromBankCode: string | null;
    kg: number | null;
    amount: number;                 // Invoice +, Receipt −
    balance: number;
};

const endOfDay = (d: Date) => { const x = new Date(d); x.setUTCHours(23, 59, 59, 999); return x; };

/** Statement for [from, to]: opening roll-up, one Invoice per sale, one Receipt per security entry. Reverted excluded. */
export function buildStatement(input: { openingBalance: number; entries: LedgerEntry[]; from: Date; to: Date }) {
    const to = endOfDay(input.to);
    const active = input.entries.filter((e) => e.status === "active").sort(chrono);
    let opening = input.openingBalance;
    for (const e of active) if (e.entryDate < input.from) opening += signedAmount(e);
    let bal = opening;
    let totalKg = 0;
    const rows: StatementRow[] = [];
    for (const e of active) {
        if (e.entryDate < input.from || e.entryDate > to) continue;
        if (e.purpose === "broiler_sale") {
            for (const s of e.sales) {
                bal += s.amount;
                totalKg += s.kg;
                rows.push({ date: e.entryDate, type: "Invoice", orderNo: e.orderNo, description: s.saleType, bankCode: null, fromBankCode: null, kg: s.kg, amount: s.amount, balance: bal });
            }
        } else {
            const a = e.amount ?? 0;
            bal -= a;
            rows.push({ date: e.entryDate, type: "Receipt", orderNo: null, description: null, bankCode: e.bankCode, fromBankCode: e.fromBankCode, kg: null, amount: -a, balance: bal });
        }
    }
    return { opening, rows, totalKg, closing: bal };
}
```

Note: Invoice sale order inside one entry = the entry's `sales` array order. The service (Task 4) sorts each entry's sales by `saleDate` descending, so the test's `[s1 (1 Jan), s2 (28 Dec)]` matches.

- [ ] **Step 4: Run test**

Run: `npx tsx scripts/verify-money-ledger.ts`
Expected: `verify-money-ledger: ok`

- [ ] **Step 5: Commit** — `feat(money): pure ledger maths with verify script`

---

### Task 3: Sale delete / reopen guard

**Files:** Create `modules/money/lib/guard.ts`, `modules/money/server/sale-guard.ts`, `scripts/verify-money-guard.ts`; Modify `trpc/routers/officer/sales.ts`, `trpc/routers/officer/cycles.ts`, `trpc/routers/admin/cycles.ts`.

- [ ] **Step 1: Failing test** `scripts/verify-money-guard.ts`:

```ts
import assert from "node:assert/strict";
import { blockedSalesMessage } from "../modules/money/lib/guard";

const d = (s: string) => new Date(`${s}T06:00:00.000Z`);
assert.equal(blockedSalesMessage([]), null);
assert.equal(
    blockedSalesMessage([{ entryId: "e1", entryDate: d("2027-01-03") }]),
    "This sale is in Money info (entry of 03 Jan 2027). Edit or revert that entry first.",
);
assert.equal(
    blockedSalesMessage([{ entryId: "e1", entryDate: d("2027-01-03") }, { entryId: "e1", entryDate: d("2027-01-03") }, { entryId: "e2", entryDate: d("2027-01-10") }]),
    "3 sales of this cycle are in Money info (entries of 03 Jan 2027, 10 Jan 2027). Edit or revert those entries first.",
);
console.log("verify-money-guard: ok");
```

- [ ] **Step 2: Run** `npx tsx scripts/verify-money-guard.ts` → FAIL (module missing).

- [ ] **Step 3: Implement** `modules/money/lib/guard.ts`:

```ts
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Asia/Dhaka is UTC+6 with no DST; format in that zone so the date matches what officers picked.
const fmt = (d: Date) => {
    const x = new Date(d.getTime() + 6 * 3600 * 1000);
    return `${String(x.getUTCDate()).padStart(2, "0")} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
};

/** One row per linked sale. Returns null when nothing blocks. */
export function blockedSalesMessage(links: { entryId: string; entryDate: Date }[]): string | null {
    if (links.length === 0) return null;
    const byEntry = new Map<string, Date>();
    for (const l of links) byEntry.set(l.entryId, l.entryDate);
    const dates = [...byEntry.values()].sort((a, b) => a.getTime() - b.getTime()).map(fmt);
    if (links.length === 1) return `This sale is in Money info (entry of ${dates[0]}). Edit or revert that entry first.`;
    const which = dates.length === 1 ? `entry of ${dates[0]}` : `entries of ${dates.join(", ")}`;
    const those = dates.length === 1 ? "that entry" : "those entries";
    return `${links.length} sales of this cycle are in Money info (${which}). Edit or revert ${those} first.`;
}
```

- [ ] **Step 4: Run** `npx tsx scripts/verify-money-guard.ts` → `verify-money-guard: ok`.

- [ ] **Step 5: DB guard** `modules/money/server/sale-guard.ts`:

```ts
import { moneyEntries, moneyEntrySales } from "@/db/schema";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { blockedSalesMessage } from "../lib/guard";

/** Throws PRECONDITION_FAILED if any of these sales is in an active Money info entry. */
export async function assertSalesNotInMoneyInfo(tx: any, saleEventIds: string[]) {
    if (saleEventIds.length === 0) return;
    const links = await tx
        .select({ entryId: moneyEntries.id, entryDate: moneyEntries.entryDate })
        .from(moneyEntrySales)
        .innerJoin(moneyEntries, eq(moneyEntries.id, moneyEntrySales.entryId))
        .where(and(inArray(moneyEntrySales.saleEventId, saleEventIds), eq(moneyEntrySales.active, true)));
    const msg = blockedSalesMessage(links);
    if (msg) throw new TRPCError({ code: "PRECONDITION_FAILED", message: msg });
}
```

- [ ] **Step 6: Wire it in.**
  - `trpc/routers/officer/sales.ts` `delete` (around line 2395): right after `const allEventIds = allEventsInCycle.map(e => e.id);` add
    ```ts
    const { assertSalesNotInMoneyInfo } = await import("@/modules/money/server/sale-guard");
    await assertSalesNotInMoneyInfo(tx, allEventIds);
    ```
  - `trpc/routers/officer/cycles.ts` `reopenCycle`: before step "2. Move back to Cycles" (before the `tx.insert(cycles)`), add
    ```ts
    const saleIds = (await tx.select({ id: saleEvents.id }).from(saleEvents).where(eq(saleEvents.historyId, input.historyId))).map((r: { id: string }) => r.id);
    const { assertSalesNotInMoneyInfo } = await import("@/modules/money/server/sale-guard");
    await assertSalesNotInMoneyInfo(tx, saleIds);
    ```
  - `trpc/routers/admin/cycles.ts` (history delete near line 325): before `ctx.db.delete(cycleHistory)` add the same lookup using `ctx.db` and `input.id`.
  - Search for any other path: `grep -rn "delete(saleEvents\|delete(cycleHistory" trpc modules --include=*.ts`. `modules/cycles/server/services/reopen-cycle-service.ts` re-links sale events before deleting history — leave it.

- [ ] **Step 7: Typecheck** — `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"` → `24`.

- [ ] **Step 8: Commit** — `feat(money): block deleting or reopening sales that are in money info`

---

### Task 4: Money service (scoped data + mutations)

**Files:** Create `modules/money/server/schemas.ts`, `modules/money/server/money-service.ts`.

- [ ] **Step 1: Schemas** `modules/money/server/schemas.ts`:

```ts
import { z } from "zod";

export const bankNote = z.enum(["NPSB", "BFTN", "EFTN", "RTGS"]);
const optText = z.string().trim().max(200).optional().nullable().transform((v) => (v ? v : null));

const entryCommon = {
    entryDate: z.coerce.date(),
    bankCode: z.string().min(1),
    fromBankCode: z.string().min(1).optional().nullable().transform((v) => v ?? null),
    bankNote: bankNote.optional().nullable().transform((v) => v ?? null),
    bankCharge: z.number().nonnegative().optional().nullable().transform((v) => v ?? null),
    branchName: optText,
    note: z.string().trim().max(1000).optional().nullable().transform((v) => (v ? v : null)),
};

export const entryInput = z.discriminatedUnion("purpose", [
    z.object({ purpose: z.literal("broiler_sale"), saleEventIds: z.array(z.string()).min(1), orderNo: optText, ...entryCommon }),
    z.object({ purpose: z.literal("security_money"), amount: z.number().positive(), ...entryCommon }),
]).refine((v) => !v.fromBankCode || !!v.bankNote, { message: "Pick NPSB, BFTN, EFTN or RTGS for a From bank", path: ["bankNote"] });

export const listInput = z.object({
    officerId: z.string().optional().nullable(),
    search: z.string().optional(),
    filter: z.enum(["all", "collect", "advance"]).default("all"),
    from: z.coerce.date().optional().nullable(),
    to: z.coerce.date().optional().nullable(),
});
```

- [ ] **Step 2: Service** `modules/money/server/money-service.ts`. Implement these exported functions (all take `db` = `ctx.db`, `scope: { orgId: string; officerId?: string }`, `userId`):

```ts
import {
    bankBranches, cycleHistory, cycles, farmer, farmerSecurityMoneyLogs, moneyAccountLogs, moneyAccounts,
    moneyEntries, moneyEntryLogs, moneyEntrySales, pricePolicies, saleEvents, saleReports,
} from "@/db/schema";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { pickPolicy } from "@/modules/pricing/lib/pick-policy";
import { buildStatement, canAskDoc, computeLedger, saleValue, type LedgerEntry, type LedgerSale } from "../lib/ledger";

export type Scope = { orgId: string; officerId?: string };

/** Farmer must be active, in the org, and (officer scope) owned by the officer. */
export async function getScopedFarmer(db: any, scope: Scope, farmerId: string) {
    const f = await db.query.farmer.findFirst({ where: and(eq(farmer.id, farmerId), eq(farmer.organizationId, scope.orgId)) });
    if (!f || f.status === "deleted" || (scope.officerId && f.officerId !== scope.officerId)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Farmer not found" });
    }
    return f;
}

/** Sale type label for a sale: "<bird type> sale", default "Broiler sale". */
const saleTypeLabel = (birdType: string | null | undefined) => `${birdType?.trim() || "Broiler"} sale`;

/** Loads entries (with live sale values) for many farmers. */
export async function loadEntries(db: any, farmerIds: string[]): Promise<Map<string, LedgerEntry[]>> {
    const out = new Map<string, LedgerEntry[]>();
    if (farmerIds.length === 0) return out;
    const rows = await db.select().from(moneyEntries).where(inArray(moneyEntries.farmerId, farmerIds));
    const entryIds = rows.map((r: any) => r.id);
    const links = entryIds.length === 0 ? [] : await db
        .select({
            entryId: moneyEntrySales.entryId,
            saleEventId: saleEvents.id,
            saleDate: saleEvents.saleDate,
            evWeight: saleEvents.totalWeight,
            evAmount: saleEvents.totalAmount,
            repWeight: saleReports.totalWeight,
            repAmount: saleReports.totalAmount,
            cycleBird: cycles.birdType,
            historyBird: cycleHistory.birdType,
        })
        .from(moneyEntrySales)
        .innerJoin(saleEvents, eq(saleEvents.id, moneyEntrySales.saleEventId))
        .leftJoin(saleReports, eq(saleReports.id, saleEvents.selectedReportId))
        .leftJoin(cycles, eq(cycles.id, saleEvents.cycleId))
        .leftJoin(cycleHistory, eq(cycleHistory.id, saleEvents.historyId))
        .where(inArray(moneyEntrySales.entryId, entryIds));
    const salesByEntry = new Map<string, LedgerSale[]>();
    for (const l of links) {
        const v = saleValue({ totalWeight: l.evWeight, totalAmount: l.evAmount }, l.repAmount == null ? null : { totalWeight: l.repWeight, totalAmount: l.repAmount });
        const list = salesByEntry.get(l.entryId) ?? [];
        list.push({ saleEventId: l.saleEventId, saleDate: l.saleDate, kg: v.kg, amount: v.amount, saleType: saleTypeLabel(l.cycleBird ?? l.historyBird) });
        salesByEntry.set(l.entryId, list);
    }
    for (const r of rows) {
        const sales = (salesByEntry.get(r.id) ?? []).sort((a, b) => b.saleDate.getTime() - a.saleDate.getTime());
        const e: LedgerEntry = {
            id: r.id, purpose: r.purpose, entryDate: r.entryDate, status: r.status,
            amount: r.amount == null ? null : Number(r.amount), sales,
            orderNo: r.orderNo, bankCode: r.bankCode, fromBankCode: r.fromBankCode, bankNote: r.bankNote,
            bankCharge: r.bankCharge == null ? null : Number(r.bankCharge), branchName: r.branchName, note: r.note,
            revertReason: r.revertReason, revertedAmount: r.revertedAmount == null ? null : Number(r.revertedAmount),
            createdAt: r.createdAt,
        };
        const list = out.get(r.farmerId) ?? [];
        list.push(e);
        out.set(r.farmerId, list);
    }
    return out;
}

/** Current DOC price for an officer (officer override, else org default), or null. */
export async function docPriceFor(db: any, orgId: string, officerId: string): Promise<number | null> {
    const rows = await db.select().from(pricePolicies).where(and(
        eq(pricePolicies.organizationId, orgId),
        or(isNull(pricePolicies.officerId), eq(pricePolicies.officerId, officerId)),
    ));
    const p = pickPolicy(rows, officerId, new Date());
    return p ? Number(p.docPricePerBird) : null;
}

/** Running DOC per farmer (sum of doc on active cycles). */
async function runningDoc(db: any, farmerIds: string[]) {
    const m = new Map<string, number>();
    if (farmerIds.length === 0) return m;
    const rows = await db.select({ farmerId: cycles.farmerId, doc: sql<number>`COALESCE(SUM(${cycles.doc}),0)::int` })
        .from(cycles).where(and(inArray(cycles.farmerId, farmerIds), eq(cycles.status, "active"))).groupBy(cycles.farmerId);
    for (const r of rows) m.set(r.farmerId, Number(r.doc));
    return m;
}
```

Then implement, using the helpers above:

- `list(db, scope, input)` → `{ items: Array<{ farmerId, name, code, location, officerId, opened: boolean, balance, canAsk, runningDoc }>, toCollect: { total, count }, advance: { total, count } }`
  - farmers: `farmer.organizationId = scope.orgId`, `status = 'active'`, `officerId = scope.officerId` when set; `search` matches `name` or `code` with `ilike('%q%')`.
  - accounts: `moneyAccounts` for those farmers; balance = `computeLedger(openingBalance, entries).balance` (unopened farmer → balance 0, `opened:false`).
  - `canAsk` uses `docPriceFor(db, orgId, farmer.officerId)` (cache per officerId within the call).
  - `from/to`: keep only farmers with at least one entry whose `entryDate` is within the range (inclusive day end).
  - `filter`: `collect` → balance > 0, `advance` → balance < 0. Tiles are computed **before** `filter`/`search` (whole scope). Sort: balance descending (most owed first), then name.
- `summary(db, scope)` → `{ total, count, top: Array<{farmerId,name,code,balance}> (3, balance desc) }` over farmers with balance > 0. Reuse `list` with `filter:'collect'`.
- `farmerDetail(db, scope, farmerId)` → `{ farmer: {id,name,code,location,securityMoney,officerId}, account: {openingBalance, cutoffDate} | null, balance, canAsk, docPrice, runningDoc, rows: computeLedger(...).rows, logs: Record<entryId, Array<{kind, reason, changedAt, changedByName}>> }` (join `user.name` for `changedByName`).
- `openAccount(db, scope, userId, {farmerId, openingBalance, cutoffDate})` — insert `moneyAccounts` (error CONFLICT if it exists) + `moneyAccountLogs` kind `"Opened"`.
- `updateAccount(db, scope, userId, {farmerId, openingBalance?, cutoffDate?})` — update; log `"Opening balance changed"` / `"Cutoff date changed"` for each field that changed.
- `availableSales(db, scope, {farmerId, includeOlder, entryId?})` → `Array<{saleEventId, saleDate, kg, amount, saleType, cycleName, doc, olderThanCutoff, inThisEntry}>`
  - sales of the farmer: `saleEvents` joined to `cycles` (by `cycleId`) or `cycleHistory` (by `historyId`) where that row's `farmerId = farmerId`.
  - exclude sales with an `active` link to an entry other than `entryId`; mark `inThisEntry` for links to `entryId`.
  - `olderThanCutoff = saleDate < account.cutoffDate`; when `!includeOlder` drop older ones unless `inThisEntry`.
  - order: `saleDate` desc. Values via `saleValue` with the selected report.
- `createEntry(db, scope, userId, farmerId, input)` in one `db.transaction`:
  - requires an opened account (else PRECONDITION_FAILED "Set the opening balance first").
  - broiler: verify every `saleEventId` belongs to the farmer (same join as `availableSales`), insert entry (`amount` null), insert `moneyEntrySales` rows `active:true`. A unique-violation (`23505`) → `TRPCError CONFLICT "This sale was just added elsewhere"`.
  - security: insert entry with `amount`; then `adjustSecurity(tx, farmer, +amount, userId, "Money info entry")`.
  - log `"Created"`. Return `{ id }`.
- `adjustSecurity(tx, farmerRow, delta, userId, reason)` (internal): read current `farmer.securityMoney`, write `new = old + delta`, insert `farmerSecurityMoneyLogs { farmerId, previousAmount, newAmount, changedBy, reason }`. Skip when `delta === 0`.
- `updateEntry(db, scope, userId, entryId, input)`:
  - entry must exist, belong to a scoped farmer, `status = 'active'` (else PRECONDITION_FAILED "Reverted entries can't be edited"), and `input.purpose === entry.purpose` (else BAD_REQUEST "Purpose can't be changed").
  - broiler: replace links — delete this entry's `moneyEntrySales`, insert the new set (same ownership check and 23505 handling); log `"Sales changed"` if the set differs.
  - security: if amount changed, `adjustSecurity(tx, farmer, newAmount − oldAmount, ...)`; log `"Amount changed"`.
  - log `"Date changed"` (entryDate differs), `"Bank changed"` (any of bankCode/fromBankCode/bankNote/bankCharge/branchName differs), `"Order no changed"`, `"Note changed"`. One log row per kind.
- `revertEntry(db, scope, userId, entryId, reason)` (reason required, 1–300 chars): compute current amount via `loadEntries`, set `status='reverted'`, `revertReason`, `revertedAmount`; `update moneyEntrySales set active=false where entryId`; security → `adjustSecurity(tx, farmer, −amount, ...)`; log `"Reverted"` with `reason`.
- `setFarmerCode(db, scope, {farmerId, code})` — `code` trimmed, empty → null; unique violation → CONFLICT "Another farmer in this organization already has code <code>".
- `branches(db, scope, {bankCode, q})` → up to 30 `{name}` where `bankCode` matches and (`organizationId is null` or `= scope.orgId`), `name ilike %q%`, distinct by lower(name), ordered by name.
- `rememberBranch(tx, orgId, bankCode, name)` (internal, called by create/update when `branchName` is set): insert into `bankBranches` with `organizationId = orgId` if no row exists with same `bankCode` and `lower(name)` for that org or seeded.
- `statement(db, scope, {farmerId, from, to})` → `{ farmer: {name, code, location}, preparedBy: officer user name, ...buildStatement(...) }` (requires an opened account).

- [ ] **Step 3: Typecheck** — `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"` → `24`.

- [ ] **Step 4: Commit** — `feat(money): scoped money service`

---

### Task 5: Routers

**Files:** Create `trpc/routers/officer/money.ts`, `trpc/routers/management/money.ts`; Modify `trpc/routers/officer/officer.ts`, `trpc/routers/management/management.ts`.

- [ ] **Step 1: Officer router** — every procedure uses `orgProcedure` (gives `ctx.membership`, input includes `orgId`) and `scope = { orgId: input.orgId, officerId: ctx.user.id }`:

```ts
import { z } from "zod";
import { createTRPCRouter, orgProcedure } from "../../init";
import * as svc from "@/modules/money/server/money-service";
import { entryInput, listInput } from "@/modules/money/server/schemas";

const scopeOf = (ctx: any, input: { orgId: string }) => ({ orgId: input.orgId, officerId: ctx.user.id as string });

export const officerMoneyRouter = createTRPCRouter({
    list: orgProcedure.input(listInput).query(({ ctx, input }) => svc.list(ctx.db, scopeOf(ctx, input), input)),
    summary: orgProcedure.query(({ ctx, input }) => svc.summary(ctx.db, scopeOf(ctx, input))),
    farmer: orgProcedure.input(z.object({ farmerId: z.string() })).query(({ ctx, input }) => svc.farmerDetail(ctx.db, scopeOf(ctx, input), input.farmerId)),
    openAccount: orgProcedure.input(z.object({ farmerId: z.string(), openingBalance: z.number(), cutoffDate: z.coerce.date() }))
        .mutation(({ ctx, input }) => svc.openAccount(ctx.db, scopeOf(ctx, input), ctx.user.id, input)),
    updateAccount: orgProcedure.input(z.object({ farmerId: z.string(), openingBalance: z.number().optional(), cutoffDate: z.coerce.date().optional() }))
        .mutation(({ ctx, input }) => svc.updateAccount(ctx.db, scopeOf(ctx, input), ctx.user.id, input)),
    availableSales: orgProcedure.input(z.object({ farmerId: z.string(), includeOlder: z.boolean().default(false), entryId: z.string().optional() }))
        .query(({ ctx, input }) => svc.availableSales(ctx.db, scopeOf(ctx, input), input)),
    createEntry: orgProcedure.input(z.object({ farmerId: z.string(), entry: entryInput }))
        .mutation(({ ctx, input }) => svc.createEntry(ctx.db, scopeOf(ctx, input), ctx.user.id, input.farmerId, input.entry)),
    updateEntry: orgProcedure.input(z.object({ entryId: z.string(), entry: entryInput }))
        .mutation(({ ctx, input }) => svc.updateEntry(ctx.db, scopeOf(ctx, input), ctx.user.id, input.entryId, input.entry)),
    revertEntry: orgProcedure.input(z.object({ entryId: z.string(), reason: z.string().trim().min(1).max(300) }))
        .mutation(({ ctx, input }) => svc.revertEntry(ctx.db, scopeOf(ctx, input), ctx.user.id, input.entryId, input.reason)),
    setFarmerCode: orgProcedure.input(z.object({ farmerId: z.string(), code: z.string().max(40).nullable() }))
        .mutation(({ ctx, input }) => svc.setFarmerCode(ctx.db, scopeOf(ctx, input), input)),
    branches: orgProcedure.input(z.object({ bankCode: z.string(), q: z.string().default("") }))
        .query(({ ctx, input }) => svc.branches(ctx.db, scopeOf(ctx, input), input)),
    statement: orgProcedure.input(z.object({ farmerId: z.string(), from: z.coerce.date(), to: z.coerce.date() }))
        .query(({ ctx, input }) => svc.statement(ctx.db, scopeOf(ctx, input), input)),
});
```

Note: `listInput` contains `officerId`; the officer router ignores it (scope is pinned).

- [ ] **Step 2: Management router** — same procedures on `managementProcedure`. Scope: `narrowScopeToOfficer({ orgId: input.orgId }, input.officerId)` from `@/modules/farmer-visits/lib/scope` for `list`/`summary` (add `officerId: z.string().optional().nullable()` to `summary`'s input); farmer-based calls use `{ orgId }` (org-wide). Every **mutation** first does:

```ts
if (ctx.user.globalRole !== "ADMIN" && ctx.membership?.accessLevel !== "EDIT") {
    throw new TRPCError({ code: "FORBIDDEN", message: "View-only managers can't change Money info." });
}
```

- [ ] **Step 3: Register** — `money: officerMoneyRouter` in `officerRouter`, `money: managementMoneyRouter` in `managementRouter`.

- [ ] **Step 4: Typecheck** → `24`. Also run `npx tsx scripts/verify-money-ledger.ts && npx tsx scripts/verify-money-guard.ts`.

- [ ] **Step 5: Smoke test on dev DB** — write `scripts/smoke-money.ts` (not committed if it contains ids; put it in the scratchpad instead) that, inside a transaction it rolls back at the end, picks one active farmer with ≥2 sale events on the dev DB, calls `openAccount`, `createEntry` (broiler with 2 sales, security 1000), asserts `farmerDetail.balance`, asserts a second `createEntry` with a used sale throws CONFLICT, `revertEntry` frees it, and `farmer.securityMoney` moves by +1000 then −1000. Run it with `npx tsx`. Expected: all asserts pass. Rolling back: throw a sentinel error at the end of the transaction callback and catch it.

- [ ] **Step 6: Commit** — `feat(money): officer and management money routers`

---

### Task 6: Bank branch seed (best effort)

**Files:** Create `scripts/seed-bank-branches.ts`, `data/bank-branches.csv` (if a source is found).

- [ ] **Step 1:** Look for Bangladesh Bank's published BEFTN/BACH routing-number list (bank name, branch name, routing number). Use only an official or clearly reputable source. If none is reachable, skip to Step 4 and note it in the commit message.
- [ ] **Step 2:** Convert to `data/bank-branches.csv` with header `bank_code,branch_name,routing_no`, mapping bank names to the app's bank codes (Task 7 list; copy that `code` set).
- [ ] **Step 3:** `scripts/seed-bank-branches.ts`: idempotent insert (`organizationId` null) skipping existing `(bank_code, lower(name))`; same prod guard as the DDL script. Run on dev; print count.
- [ ] **Step 4: Commit** — `feat(money): bank branch seed` (or `chore(money): branch seed skipped, no official source` with an empty script stub that explains).

---

# Part 2 — App

### Task 7: Banks

**Files:** Create `lib/money/banks.ts`, `scripts/verify-money-banks.ts`.

- [ ] **Step 1: Failing test** `scripts/verify-money-banks.ts`:

```ts
import assert from "node:assert/strict";
import { BANKS, POPULAR_BANK_CODES, bankByCode, searchBanks, statementDescription, messageBankLine } from "../lib/money/banks";

assert.ok(BANKS.length >= 55, "about 61 scheduled banks");
assert.equal(new Set(BANKS.map((b) => b.code)).size, BANKS.length, "codes unique");
assert.deepEqual(POPULAR_BANK_CODES, ["DBBL", "BRAC", "IBBL", "SONALI", "CITY", "PUBALI", "BKB"]);
for (const c of POPULAR_BANK_CODES) assert.ok(bankByCode(c), c);
assert.equal(bankByCode("DBBL")!.short, "Dutch");
assert.equal(bankByCode("BRAC")!.short, "Brac");

// search: popular first, then A–Z, matches name, code or short
const s = searchBanks("");
assert.deepEqual(s.popular.map((b) => b.code), POPULAR_BANK_CODES);
assert.ok(s.all.length === BANKS.length - POPULAR_BANK_CODES.length);
assert.ok(s.all.every((b, i, a) => i === 0 || a[i - 1].name.localeCompare(b.name) <= 0));
assert.ok(searchBanks("dutch").popular.some((b) => b.code === "DBBL"));
assert.ok(searchBanks("islami").popular.concat(searchBanks("islami").all).length >= 2);

// statement description and message line
assert.equal(statementDescription("DBBL", null), "Dutch");
assert.equal(statementDescription("DBBL", "BRAC"), "Dutch-Brac");
assert.equal(messageBankLine("DBBL", null, null), "DBBL");
assert.equal(messageBankLine("DBBL", "BRAC", "NPSB"), "DBBL (NPSB from BRAC Bank)");
assert.equal(messageBankLine("UNKNOWN", null, null), "UNKNOWN");
console.log("verify-money-banks: ok");
```

- [ ] **Step 2: Run** `npx tsx scripts/verify-money-banks.ts` → FAIL.

- [ ] **Step 3: Implement** `lib/money/banks.ts`. Shape:

```ts
export type Bank = { code: string; name: string; short: string };

export const BANKS: Bank[] = [
    // State-owned
    { code: "SONALI", name: "Sonali Bank", short: "Sonali" },
    { code: "JANATA", name: "Janata Bank", short: "Janata" },
    { code: "AGRANI", name: "Agrani Bank", short: "Agrani" },
    { code: "RUPALI", name: "Rupali Bank", short: "Rupali" },
    { code: "BASIC", name: "BASIC Bank", short: "Basic" },
    { code: "BDBL", name: "Bangladesh Development Bank", short: "BDBL" },
    // Specialised
    { code: "BKB", name: "Bangladesh Krishi Bank", short: "Krishi" },
    { code: "RAKUB", name: "Rajshahi Krishi Unnayan Bank", short: "Rakub" },
    { code: "PKB", name: "Probashi Kallyan Bank", short: "Probashi" },
    // Private
    { code: "DBBL", name: "Dutch-Bangla Bank", short: "Dutch" },
    { code: "BRAC", name: "BRAC Bank", short: "Brac" },
    { code: "IBBL", name: "Islami Bank Bangladesh", short: "Islami" },
    { code: "CITY", name: "The City Bank", short: "City" },
    { code: "PUBALI", name: "Pubali Bank", short: "Pubali" },
    // ...complete the list: AB Bank, Al-Arafah Islami, Bangladesh Commercial (BCBL), Bank Asia, Bengal Commercial,
    // Citizens, Community Bank, Dhaka Bank, Eastern Bank (EBL), EXIM, First Security Islami, Global Islami, ICB Islamic,
    // IFIC, Jamuna, Meghna, Mercantile, Midland, Modhumoti, Mutual Trust (MTB), National Bank, NCC, NRB, NRB Commercial (NRBC),
    // ONE, Padma, Premier, Prime, SBAC (South Bangla Agriculture & Commerce), Shahjalal Islami, Shimanto, Social Islami,
    // Southeast, Standard, Trust, Union, United Commercial (UCB), Uttara, Sammilito Islami (merged 2025, keep the five
    // old names too so old statements still resolve);
    // Foreign: Standard Chartered, HSBC, Citibank N.A., Commercial Bank of Ceylon, State Bank of India, Habib Bank,
    // National Bank of Pakistan, Woori, Bank Alfalah.
    // Verify names against Wikipedia "List of banks in Bangladesh" / Bangladesh Bank before finishing.
];

export const POPULAR_BANK_CODES = ["DBBL", "BRAC", "IBBL", "SONALI", "CITY", "PUBALI", "BKB"];

const byCode = new Map(BANKS.map((b) => [b.code, b]));
export const bankByCode = (code: string | null | undefined) => (code ? byCode.get(code) : undefined);

export function searchBanks(q: string) {
    const t = q.trim().toLowerCase();
    const match = (b: Bank) => !t || b.name.toLowerCase().includes(t) || b.code.toLowerCase().includes(t) || b.short.toLowerCase().includes(t);
    const popular = POPULAR_BANK_CODES.map((c) => byCode.get(c)!).filter(match);
    const all = BANKS.filter((b) => !POPULAR_BANK_CODES.includes(b.code) && match(b)).sort((a, b) => a.name.localeCompare(b.name));
    return { popular, all };
}

/** Excel Receipt description: "Dutch" or "Dutch-Brac". */
export function statementDescription(bankCode: string, fromBankCode: string | null) {
    const s = (c: string) => bankByCode(c)?.short ?? c;
    return fromBankCode ? `${s(bankCode)}-${s(fromBankCode)}` : s(bankCode);
}

/** Message "Bank Name" value: "DBBL" or "DBBL (NPSB from BRAC Bank)". */
export function messageBankLine(bankCode: string, fromBankCode: string | null, bankNote: string | null) {
    if (!fromBankCode) return bankCode;
    const from = bankByCode(fromBankCode)?.name ?? fromBankCode;
    return `${bankCode} (${bankNote ? `${bankNote} from ` : "from "}${from})`;
}
```

Fill in every bank in the comment (unique uppercase codes, short = the word officers say, e.g. Eastern Bank → `EBL`/"EBL", Mutual Trust → `MTB`/"MTB"). Keep the sort by name for `all`.

- [ ] **Step 4: Run** → `verify-money-banks: ok`.
- [ ] **Step 5: Commit** — `feat(money): bank list, search and labels`

---

### Task 8: Message + format helpers

**Files:** Create `lib/money/format.ts`, `lib/money/message.ts`, `scripts/verify-money-message.ts`.

- [ ] **Step 1: Failing test**:

```ts
import assert from "node:assert/strict";
import { taka, ddmmyyyy } from "../lib/money/format";
import { entryMessage } from "../lib/money/message";

assert.equal(taka(100000), "100,000");
assert.equal(taka(1234567.5), "1,234,567.5");
assert.equal(ddmmyyyy(new Date(2026, 11, 26)), "26/12/2026");

const msg = entryMessage({
    date: new Date(2026, 11, 26), farmerCode: "8417407", accountName: "Akhlas uddin", amount: 100000,
    bankCharge: null, bankCode: "DBBL", fromBankCode: null, bankNote: null, branchName: null, purpose: "broiler_sale",
});
assert.equal(msg, [
    "Date : 26/12/2026",
    "Farmer's Code : 8417407",
    "Account Name : Akhlas uddin",
    "Amount : 100,000 tk",
    "Bank Charge : ",
    "Bank Name : DBBL",
    "Branch Name: ",
    "Purpose : Broiler sale.",
].join("\n"));

const msg2 = entryMessage({
    date: new Date(2027, 0, 3), farmerCode: null, accountName: "Rahim", amount: 5000,
    bankCharge: 25, bankCode: "DBBL", fromBankCode: "BRAC", bankNote: "NPSB", branchName: "Mymensingh", purpose: "security_money",
});
assert.ok(msg2.includes("Farmer's Code : \n"));
assert.ok(msg2.includes("Bank Charge : 25\n"));
assert.ok(msg2.includes("Bank Name : DBBL (NPSB from BRAC Bank)\n"));
assert.ok(msg2.includes("Branch Name: Mymensingh\n"));
assert.ok(msg2.endsWith("Purpose : Security money."));
console.log("verify-money-message: ok");
```

- [ ] **Step 2: Run** `npx tsx scripts/verify-money-message.ts` → FAIL.

- [ ] **Step 3: Implement**

`lib/money/format.ts`:
```ts
/** Western grouping, as in the officers' message: 100,000. */
export const taka = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Bangladeshi grouping for on-screen amounts: ৳1,00,000. */
export const takaBD = (n: number) => `৳${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
export const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
```

`lib/money/message.ts`:
```ts
import { messageBankLine } from "./banks";
import { ddmmyyyy, taka } from "./format";

export type EntryMessageInput = {
    date: Date; farmerCode: string | null; accountName: string; amount: number;
    bankCharge: number | null; bankCode: string; fromBankCode: string | null; bankNote: string | null;
    branchName: string | null; purpose: "broiler_sale" | "security_money";
};

/** The officers' deposit message. Every line is always present. */
export function entryMessage(i: EntryMessageInput): string {
    return [
        `Date : ${ddmmyyyy(i.date)}`,
        `Farmer's Code : ${i.farmerCode ?? ""}`,
        `Account Name : ${i.accountName}`,
        `Amount : ${taka(i.amount)} tk`,
        `Bank Charge : ${i.bankCharge ? taka(i.bankCharge) : ""}`,
        `Bank Name : ${messageBankLine(i.bankCode, i.fromBankCode, i.bankNote)}`,
        `Branch Name: ${i.branchName ?? ""}`,
        `Purpose : ${i.purpose === "broiler_sale" ? "Broiler sale" : "Security money"}.`,
    ].join("\n");
}
```

- [ ] **Step 4: Run** → `verify-money-message: ok`.
- [ ] **Step 5: Commit** — `feat(money): deposit message builder`

---

### Task 9: Statement sheet builder

**Files:** Create `lib/money/statement-sheet.ts`, `scripts/verify-money-statement.ts`.

The builder is pure (takes data, returns an `xlsx-js-style` worksheet) so it can be tested in Node.

- [ ] **Step 1: Failing test**:

```ts
import assert from "node:assert/strict";
import XLSX from "xlsx-js-style";
import { buildStatementSheet } from "../lib/money/statement-sheet";

const ws = buildStatementSheet({
    farmer: { code: "8417407", name: "Akhlas uddin", location: "Churkhai" },
    preparedBy: "Nafi-Ul-Habib", printedOn: new Date(2027, 1, 3),
    from: new Date(2026, 11, 1), to: new Date(2027, 0, 31),
    opening: 0,
    rows: [
        { date: new Date(2027, 0, 3), type: "Invoice", orderNo: "SO-1", description: "Broiler sale", bankCode: null, fromBankCode: null, kg: 1250, amount: 100000, balance: 100000 },
        { date: new Date(2027, 0, 3), type: "Receipt", orderNo: null, description: null, bankCode: "DBBL", fromBankCode: "BRAC", kg: null, amount: -100000, balance: 0 },
    ],
    totalKg: 1250, closing: 0,
});
const cell = (a: string) => (ws[a] ? ws[a].v : undefined);
assert.equal(cell("A1"), "客户对账单 Customer Statement");
assert.equal(cell("A2"), "Customer: 8417407 Akhlas uddin, Churkhai");
assert.equal(cell("E2"), "Period: 01/12/2026 – 31/01/2027");
assert.equal(cell("A3"), "Prepared by: Nafi-Ul-Habib");
assert.equal(cell("E3"), "Date: 03/02/2027");
assert.deepEqual(["A5", "B5", "C5", "D5", "E5", "F5", "G5"].map(cell), ["Date", "Type", "Order no", "Description", "Quantity (kg)", "Amount", "Balance"]);
assert.deepEqual(["A6", "B6", "D6", "F6", "G6"].map(cell), ["01/12/2026", "期初 Opening", "Opening balance", 0, 0]);
assert.deepEqual(["A7", "B7", "C7", "D7", "E7", "F7", "G7"].map(cell), ["03/01/2027", "Invoice", "SO-1", "Broiler sale", 1250, 100000, 100000]);
assert.deepEqual(["B8", "D8", "E8", "F8"].map(cell), ["Receipt", "Dutch-Brac", undefined, -100000]);
assert.equal(cell("D9"), "Total");
assert.equal(cell("E9"), 1250);
assert.equal(cell("G9"), 0);
assert.equal(cell("A11"), "Record");
assert.equal(cell("A12"), "Company reconciliation");
assert.equal(cell("E12"), "Customer reconciliation record");
assert.equal(cell("A15"), "Contact Number");
assert.equal(cell("E15"), "Date of reconciliation");
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Statement");
assert.ok(XLSX.write(wb, { type: "array", bookType: "xlsx" }).byteLength > 1000);
console.log("verify-money-statement: ok");
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement** `lib/money/statement-sheet.ts`:

```ts
import XLSX from "xlsx-js-style";
import { statementDescription } from "./banks";
import { ddmmyyyy } from "./format";

export type SheetRow = {
    date: Date; type: "Invoice" | "Receipt"; orderNo: string | null; description: string | null;
    bankCode: string | null; fromBankCode: string | null; kg: number | null; amount: number; balance: number;
};
export type StatementSheetInput = {
    farmer: { code: string | null; name: string; location: string | null };
    preparedBy: string; printedOn: Date; from: Date; to: Date;
    opening: number; rows: SheetRow[]; totalKg: number; closing: number;
};

const border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
const head = { font: { bold: true }, fill: { fgColor: { rgb: "D9E7D3" } }, border, alignment: { horizontal: "center" } };
const body = { border };
const num = { border, numFmt: "#,##0" };

export function buildStatementSheet(i: StatementSheetInput) {
    const customer = [i.farmer.code, i.farmer.name].filter(Boolean).join(" ") + (i.farmer.location ? `, ${i.farmer.location}` : "");
    const aoa: (string | number | null)[][] = [
        ["客户对账单 Customer Statement"],
        [`Customer: ${customer}`, null, null, null, `Period: ${ddmmyyyy(i.from)} – ${ddmmyyyy(i.to)}`],
        [`Prepared by: ${i.preparedBy}`, null, null, null, `Date: ${ddmmyyyy(i.printedOn)}`],
        [],
        ["Date", "Type", "Order no", "Description", "Quantity (kg)", "Amount", "Balance"],
        [ddmmyyyy(i.from), "期初 Opening", null, "Opening balance", null, i.opening, i.opening],
        ...i.rows.map((r) => [
            ddmmyyyy(r.date), r.type, r.orderNo, r.type === "Receipt" ? statementDescription(r.bankCode ?? "", r.fromBankCode) : r.description,
            r.kg, r.amount, r.balance,
        ]),
        [null, null, null, "Total", i.totalKg, i.closing - i.opening, i.closing],
    ];
    const tableEnd = aoa.length;           // 1-based last table row
    aoa.push([]);
    aoa.push(["Record"]);
    const record: [string, string][] = [
        ["Company reconciliation", "Customer reconciliation record"],
        ["Check for the personnel", "Customer Signature/Stamp/Fingerprint"],
        ["New Hope Farms · Salesman signature", "Id number"],
        ["Contact Number", "Date of reconciliation"],
    ];
    for (const [l, r] of record) aoa.push([l, null, null, null, r]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // styles
    const style = (addr: string, s: object) => { if (ws[addr]) ws[addr].s = s; else ws[addr] = { t: "s", v: "", s }; };
    ws["A1"].s = { font: { bold: true, sz: 14 }, alignment: { horizontal: "center" } };
    for (let c = 0; c < 7; c++) style(XLSX.utils.encode_cell({ r: 4, c }), head);
    for (let r = 5; r < tableEnd; r++) for (let c = 0; c < 7; c++) style(XLSX.utils.encode_cell({ r, c }), c >= 4 ? num : body);
    for (let c = 0; c < 7; c++) { const a = XLSX.utils.encode_cell({ r: tableEnd - 1, c }); ws[a].s = { ...(c >= 4 ? num : body), font: { bold: true }, fill: head.fill }; }
    const recStart = tableEnd + 1;          // 0-based index of "Record" row
    style(XLSX.utils.encode_cell({ r: recStart, c: 0 }), head);
    for (let r = recStart + 1; r <= recStart + record.length; r++) for (let c = 0; c < 8; c++) style(XLSX.utils.encode_cell({ r, c }), body);

    ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } }, { s: { r: 1, c: 4 }, e: { r: 1, c: 6 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: 3 } }, { s: { r: 2, c: 4 }, e: { r: 2, c: 6 } },
        { s: { r: tableEnd - 1, c: 0 }, e: { r: tableEnd - 1, c: 2 } },
        { s: { r: recStart, c: 0 }, e: { r: recStart, c: 7 } },
        ...record.flatMap((_, k) => [
            { s: { r: recStart + 1 + k, c: 0 }, e: { r: recStart + 1 + k, c: 2 } },
            { s: { r: recStart + 1 + k, c: 4 }, e: { r: recStart + 1 + k, c: 6 } },
        ]),
    ];
    ws["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
    return ws;
}
```

Note on the Total row merge: it merges A–C of the Total row, so `D9 = "Total"` stays a separate cell (the test checks `D9`).

- [ ] **Step 4: Run** → `verify-money-statement: ok`. Fix the builder (not the test) if cell addresses differ.
- [ ] **Step 5: Commit** — `feat(money): statement sheet builder`

---

### Task 10: API hook + tabs

**Files:** Create `lib/use-money-api.ts`; Modify `app/(drawer)/(tabs)/_layout.tsx`; Create `app/(drawer)/(tabs)/money.tsx` (placeholder screen this task).

- [ ] **Step 1: Hook** (same pattern as `lib/use-farmer-visit-api.ts`):

```ts
import { trpc } from "@/lib/trpc";

// Both routers expose the same procedures; management sees the whole org (filterable by officer), officers their own farmers.
export function useMoneyApi() {
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const isManagement = membership?.activeMode === "MANAGEMENT";
    return {
        orgId: membership?.orgId ?? "",
        isManagement,
        canEdit: !isManagement || membership?.accessLevel === "EDIT",
        api: isManagement ? trpc.management.money : trpc.officer.money,
        utils: trpc.useUtils(),
    };
}
```

Check that `getMyMembership` returns `accessLevel`; if not, add it to that procedure's return in the backend (`trpc/routers/auth.ts`) and note it in the commit.

- [ ] **Step 2: Tabs** in `app/(drawer)/(tabs)/_layout.tsx`:
  - `index` (Home): set `href: null` for everyone (route stays — the drawer "Dashboard" item already points to `/(drawer)/(tabs)` and the app still opens there).
  - Add after the last `Tabs.Screen`:
    ```tsx
    <Tabs.Screen
        name="money"
        options={{
            title: "Money",
            tabBarIcon: ({ color }) => <Wallet size={24} color={color} />,
        }}
    />
    ```
    Import `Wallet` from `lucide-react-native` (match the icon style used by the other tabs in this file).
  - Management mode currently shows `overview` instead of Home — leave `overview` as is.
- [ ] **Step 3: Placeholder** `money.tsx` rendering `<ScreenHeader title="Money" />` + "Loading…" so the tab works.
- [ ] **Step 4:** `npx tsc --noEmit -p . 2>&1 | grep "error TS" | grep -v "feed-reminder-up\|feed-type-input"` → no output.
- [ ] **Step 5: Commit** — `feat(money): money tab replaces home in the tab bar`

---

### Task 11: Money list screen

**Files:** Modify `app/(drawer)/(tabs)/money.tsx`; Create `components/money/money-tiles.tsx`, `components/money/money-farmer-card.tsx`, `components/money/farmer-code-sheet.tsx`.

Match mockup `money-info-v5.html` (left phone) using the app's NativeWind tokens (`bg-card`, `border-border`, `text-muted-foreground`, `text-primary` for green, `text-destructive` for red). Look at `components/farmers/farmer-card.tsx` and `app/(drawer)/(tabs)/farmers.tsx` for list/search conventions and reuse them.

- [ ] **Step 1: `money-tiles.tsx`** — props `{ toCollect: {total,count}, advance: {total,count}, onPress(filter) }`. Two tiles: red "TO COLLECT" `takaBD(total)` + "N farmers"; green "IN ADVANCE". Tapping sets the filter chip.
- [ ] **Step 2: `money-farmer-card.tsx`** — props `{ item, canEdit, onOpen, onEditCode, onNewEntry }`.
  - Top row: initials avatar; name (`numberOfLines={1}`, `flex-1 min-w-0`); meta line: `#code ✎` (pencil only when `canEdit`) or amber "New farmer", then `· location`; right: balance `takaBD` red if > 0, green if < 0, muted "Settled" if 0, and a caption "to collect" / "in advance".
  - Divider, bottom row: chip "Can ask {canAsk}" (green, only when `canAsk != null`), chip "🐣 Running {runningDoc} DOC", then `+ New entry` button (`ml-auto shrink-0`, only when `canEdit`).
  - Not opened (`opened:false`): balance area shows muted "Not set up".
- [ ] **Step 3: `farmer-code-sheet.tsx`** — bottom sheet (use the app's existing sheet/modal component — see `components/farmers/edit-farmer-modal.tsx`) with one text input, Save → `api.setFarmerCode.useMutation`, on success invalidate `api.list`, `api.farmer`, and `trpc.officer.farmers.getDetails` (and `management.farmers` equivalent). Show server error text inline (e.g. duplicate code).
- [ ] **Step 4: `money.tsx`** —
  - State: `search`, `filter: "all"|"collect"|"advance"`, `range: {from,to}|null`.
  - Manager mode: `OfficerSelector` from `components/dashboard/officer-selector.tsx` + `useGlobalFilter` (same as `app/(drawer)/farmer-visits.tsx` after the quick-fixes branch; if that branch isn't merged, copy its usage), pass `officerId`.
  - Query `api.list.useQuery({ orgId, officerId, search, filter, from, to }, { enabled: !!orgId })`.
  - Layout: header "Money"; tiles; search input; chips All / To collect / Advance / date range (date range opens a from–to picker; use the date picker already used elsewhere in the app, e.g. in `components/orders`); `FlatList` of cards; empty state "No farmers yet".
  - Card press → `router.push(\`/money/${farmerId}\`)`; New entry → same route with `?new=1`.
  - Pull to refresh.
- [ ] **Step 5:** tsc as in Task 10 Step 4; `npx eslint app/(drawer)/(tabs)/money.tsx components/money` → no errors.
- [ ] **Step 6: Commit** — `feat(money): money list with tiles, filters and farmer cards`

---

### Task 12: Farmer detail + opening balance

**Files:** Create `app/money/[farmerId].tsx`, `components/money/opening-balance-sheet.tsx`.

Match mockup `money-info-v5.html` (right phone).

- [ ] **Step 1: `opening-balance-sheet.tsx`** — props `{ farmerId, initial?: {openingBalance, cutoffDate}, onDone }`. Fields: amount (number, may be negative — a sign toggle "Farmer owes / Farmer in advance" + positive input is clearer than typing "−"), date (default today). Explain under the date: "Sales before this date are inside the opening balance." Save → `openAccount` (no `initial`) or `updateAccount`.
- [ ] **Step 2: `[farmerId].tsx`** —
  - Query `api.farmer.useQuery({ orgId, farmerId })`.
  - If `account === null`: show the opening balance sheet immediately (`canEdit`), or a "Not set up yet" message (view-only).
  - Hero: `#code · location` (code tappable → farmer-code sheet when `canEdit`), big balance (`takaBD`, red/green), caption: in advance → "In advance: can still ask for {canAsk} DOC at ৳{docPrice}"; owes → "To collect"; zero → "Settled". Stats: Running DOC · Security money (`farmer.securityMoney`) · Opening (`account.openingBalance`, tap → edit sheet when `canEdit`).
  - Buttons: `+ New entry` (opens entry form, Task 14), `⬇ Statement` (Task 16).
  - Statement list from `rows` (already newest first): badge ↑ red for broiler sale, ↓ green for security money; title "Broiler sale · N sales · X kg" or "Security money · {statementDescription}"; date; amount with sign; "Bal {balanceAfter}". Reverted → `opacity-50`, amount struck through, amber "REVERTED" pill. Last row: "Opening balance" with `account.openingBalance` and `cutoffDate`.
  - Row press → entry details (Task 15).
  - If route has `?new=1` and account exists, open the entry form on mount.
- [ ] **Step 3:** tsc + eslint as before.
- [ ] **Step 4: Commit** — `feat(money): farmer money detail and opening balance`

---

### Task 13: Bank picker + branch input

**Files:** Create `components/money/bank-picker-sheet.tsx`, `components/money/branch-input.tsx`.

Match mockup `deposit-form.html` (middle phone).

- [ ] **Step 1: `bank-picker-sheet.tsx`** — props `{ open, title, selected, onPick(code), onClose, allowNone?: boolean }`. Search input on top (autofocus), sections "Popular" and "All banks A–Z" from `searchBanks(q)`; each row: 2-letter badge, `name`, right-aligned `short`; selected row green with ✓. `allowNone` adds a first row "Same bank" (picks `null`). Use `SectionList`.
- [ ] **Step 2: `branch-input.tsx`** — props `{ bankCode, value, onChange }`. Text input; debounced (250 ms) `api.branches.useQuery({orgId, bankCode, q: value}, {enabled: !!bankCode && value.length >= 1})`; suggestions list under the input (max 6); tapping fills the value. Whatever is typed is the value (no forced pick). Disabled with hint "Pick a bank first" when no `bankCode`.
- [ ] **Step 3:** tsc + eslint.
- [ ] **Step 4: Commit** — `feat(money): bank picker and branch search`

---

### Task 14: New entry form, sales sheet, message sheet

**Files:** Create `components/money/sales-picker-sheet.tsx`, `components/money/entry-form-sheet.tsx`, `components/money/entry-message-sheet.tsx`.

Match mockups `multi-sale.html` and `one-form.html`.

- [ ] **Step 1: `sales-picker-sheet.tsx`** — props `{ open, farmerId, entryId?, selected: string[], onDone(ids, sales), onClose }`.
  - Query `api.availableSales.useQuery({orgId, farmerId, includeOlder, entryId})`.
  - Header "Select sales" + "N not added"; search (matches formatted date `dd MMM yyyy` or kg text); checkbox rows: `dd MMM yyyy · {kg} kg`, sub `{saleType} · {doc} DOC cycle`, amount right (red when ticked). Rows with `olderThanCutoff` show an amber "Before opening date" tag.
  - Footer: "N selected", running total `takaBD`, Done.
  - "Show older sales ▾" link at list end toggles `includeOlder`.
- [ ] **Step 2: `entry-form-sheet.tsx`** — props `{ open, farmer: {id,name,code}, editing?: Entry, onSaved(entry, message), onClose }`.
  - State mirrors `entryInput`. Purpose segmented control at top: "Broiler sale (+)" (red when on) / "Security money (−)" (green). Disabled when `editing` (purpose can't change).
  - Broiler: Sales box (tap → sales sheet). Shows "N sales · X kg · ৳Y" and removable chips `dd MMM · ৳amount ✕`. Amount = sum (read-only).
  - Security: Amount input (numeric, required, > 0).
  - Common: Date (default today; date picker), Bank name (bank picker, required), From bank (bank picker with `allowNone`; when set, show NPSB/BFTN/EFTN/RTGS chips, required), Branch (`branch-input`), Bank charge (numeric, optional), Order no (broiler only, optional), Note (personal, optional, placeholder "Only you see this").
  - Live message preview (monospace box) from `entryMessage(...)`.
  - Save button label `Save · +৳Y` / `Save · −৳Y`, disabled until valid. Calls `createEntry` or `updateEntry`. On success: invalidate `api.list`, `api.summary`, `api.farmer`, `api.availableSales`; call `onSaved`.
  - Errors: show the server message in a toast; on `CONFLICT` also refetch `availableSales` and reopen the sales sheet.
  - If one sale with `olderThanCutoff` is ticked, confirm before saving: "This sale is before the opening balance date. It should already be inside the opening balance. Add it anyway?"
- [ ] **Step 3: `entry-message-sheet.tsx`** — props `{ open, message, balanceText, onClose }`. Green banner "✓ Balance now {balanceText}", the message in a monospace box, buttons **Copy** (`expo-clipboard` `setStringAsync`, toast "Copied") and **Share** (`Share.share({ message })` from react-native).
- [ ] **Step 4:** Wire into `[farmerId].tsx`: `+ New entry` opens the form; `onSaved` opens the message sheet with the refetched balance.
- [ ] **Step 5:** tsc + eslint.
- [ ] **Step 6: Commit** — `feat(money): new entry form with sales picker and message`

---

### Task 15: Entry details — edit, revert, history

**Files:** Create `components/money/entry-details-sheet.tsx`; Modify `app/money/[farmerId].tsx`.

Match mockup `deposit-form.html` (right phone, first version) — hero, Edit/Revert, History.

- [ ] **Step 1:** props `{ open, row (from farmerDetail.rows), logs, farmer, canEdit, onEdit, onClose }`.
  - Hero: purpose · bank note, signed amount, `dd MMM yyyy · bank line · farmer name #code`.
  - Broiler: list of sales (date, kg, amount). Order no if set. Note if set (label "Note (personal)").
  - Buttons (only `canEdit` and `status === 'active'`): **Edit** (closes and opens the entry form with `editing`), **Revert** (prompt for a reason, required → `revertEntry`; invalidate the same queries as create). Copy-message icon in the header (rebuilds via `entryMessage`).
  - History: `logs[row.entry.id]` newest first: "**{kind}** by {changedByName}" + `dd MMM, h:mm a`; Reverted shows its reason.
  - Reverted entry: amber banner "Reverted: {reason}", no Edit/Revert.
- [ ] **Step 2:** tsc + eslint.
- [ ] **Step 3: Commit** — `feat(money): entry details with edit, revert and history`

---

### Task 16: Statement download

**Files:** Create `components/money/statement-range-sheet.tsx`; Modify `app/money/[farmerId].tsx`.

- [ ] **Step 1:** Sheet with From / To dates (default: from = account `cutoffDate`, to = today) and **Download**.
- [ ] **Step 2:** On Download: `utils.<api>.statement.fetch({orgId, farmerId, from, to})` → `buildStatementSheet({ farmer, preparedBy, printedOn: new Date(), from, to, opening, rows, totalKg, closing })` → workbook (`XLSX.utils.book_new`, sheet name "Statement") → write with the same file pattern as `generateExcel` in `lib/export.ts` (add a small exported helper there, `saveWorkbook(workbook, title): Promise<string>`, reusing the existing body of `generateExcel`, and make `generateExcel` call it) → `shareFile(uri, title, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")`. Title: `Statement ${code ?? name} ${ddmmyyyy(from)}-${ddmmyyyy(to)}`.
- [ ] **Step 3:** tsc + eslint; re-run `npx tsx scripts/verify-money-statement.ts`.
- [ ] **Step 4: Commit** — `feat(money): per-farmer statement excel`

---

### Task 17: Dashboard alert

**Files:** Create `components/money/money-alert-card.tsx`; Modify `app/(drawer)/(tabs)/index.tsx` (officer Dashboard) and `app/(drawer)/(tabs)/overview.tsx` (management Dashboard).

Match mockup `dashboard-excel.html` (left phone).

- [ ] **Step 1:** Card: query `api.summary.useQuery({orgId, officerId?})`; render nothing when `count === 0` or loading. Red gradient card: "⚠ MONEY TO COLLECT", `takaBD(total)`, top 3 rows (name · `#code` or "New farmer", amount red), "+ {count−3} more" when more, **Open Money →** → `router.push("/(drawer)/(tabs)/money?filter=collect")` (money.tsx reads `filter` from `useLocalSearchParams` as the initial chip).
- [ ] **Step 2:** Put the card at the top of the scroll content in `index.tsx`; in `overview.tsx` pass the selected officer from `useGlobalFilter`.
- [ ] **Step 3:** tsc + eslint.
- [ ] **Step 4: Commit** — `feat(money): dashboard money-to-collect alert`

---

### Task 18: Farmer code on the farmer page

**Files:** Modify `app/farmer/[id].tsx`.

- [ ] **Step 1:** Under the farmer name, show `#code` with a pencil, or amber "New farmer" + "Add code". Tap → `FarmerCodeSheet` (Task 11). Hidden for view-only managers.
- [ ] **Step 2:** Make sure the farmer details query returns `code` (drizzle `findFirst` on `farmer` returns all columns; if the procedure selects columns explicitly, add `code` in the backend and note it in the commit).
- [ ] **Step 3:** tsc + eslint.
- [ ] **Step 4: Commit** — `feat(money): farmer code on the farmer page`

---

### Task 20: Bold "delete ALL sales" warning + Adjust instead

**Files:** Modify `components/cycles/sale-event-card.tsx` (ConfirmModal ~line 700), `components/cycles/cycle-row-accordion.tsx` (ConfirmModal ~line 55).

Deleting any sale deletes every sale of that cycle (backend `officer.sales.delete`). Both dialogs must say so loudly, for running and closed cycles.

- [ ] **Step 1:** Title: `⚠ Delete ALL sales of this cycle?`
- [ ] **Step 2:** Description, first line bold + red (`text-destructive font-bold`): `Every sale of this cycle will be deleted (N sales), not just this one. This cannot be undone.` Use the cycle's sale count if the component has it (or can get it cheaply from data already loaded); otherwise drop the `(N sales)` part. Second line, normal: running cycle → `Birds out and mortality go back to before the sales.`; closed cycle → `The cycle's stats and status stay the same.`
- [ ] **Step 3:** Confirm button: `Delete all N sales` (or `Delete all sales` without a count). Keep `destructive`.
- [ ] **Step 3b: "Adjust instead" button** (secondary, amber, between Keep and Delete):
  - `sale-event-card.tsx`: closes the delete dialog and opens the existing `AdjustSaleModal` for this sale (`setIsConfirmDeleteOpen(false); setIsAdjustModalOpen(true)`).
  - `cycle-row-accordion.tsx` (no single sale there): closes the dialog and navigates to the cycle's page where each sale has its Adjust button (`router.push(`/cycle/${id}`)` — use the same route the accordion already links to).
  - Hint line under the description: `Wrong numbers? Adjust the sale instead of deleting.`
  - If `ConfirmModal` has no slot for a third button, add an optional `secondaryText?: string; onSecondary?: () => void` pair to it.
- [ ] **Step 4:** If `ConfirmModal` only takes a string `description`, add an optional `descriptionNode?: React.ReactNode` prop to it (render it instead of the string when given) rather than changing every caller.
- [ ] **Step 5:** tsc + eslint as in Task 10 Step 4.
- [ ] **Step 6: Commit** — `fix(sales): bold warning that deleting a sale deletes all sales of the cycle`

---

### Task 19: Final verification

- [ ] **Step 1: Backend**
  - `npx tsx scripts/verify-money-ledger.ts && npx tsx scripts/verify-money-guard.ts && npx tsx scripts/verify-farmer-visit-scope.ts && npx tsx scripts/verify-price-policy-resolution.ts`
  - `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"` → `24`
- [ ] **Step 2: App**
  - `for f in scripts/verify-money-*.ts; do npx tsx "$f" || exit 1; done`
  - `npx tsc --noEmit -p . 2>&1 | grep "error TS" | grep -v "feed-reminder-up\|feed-type-input"` → empty
  - `npx eslint app components lib --quiet` → no errors
- [ ] **Step 3:** Report what was not checked: real-device run on the Pixel, production DDL (needs a backup and the user's go-ahead), branch seed source.

---

## Self-review notes

- Spec §2 → Task 10, 11; §3 → Task 2, 4; §4.1 → 11; §4.2 → 12; §4.3 → 12, 4; §4.4 → 14, 4; §4.5 → 8, 14; §4.6 → 15, 4; §4.7 → 7, 13, 6; §4.8 → 17; §4.9 → 9, 16, 2; §5 → 1; §6 → 4, 5; §7 → 3, 4, 14; §8 → tests in 2, 3, 7, 8, 9, 5 (smoke); §9 → hard rules + Task 19.
- Additions beyond the spec, both small: `money_account_logs` (spec says opening-balance changes are logged) and "purpose can't change on edit".
