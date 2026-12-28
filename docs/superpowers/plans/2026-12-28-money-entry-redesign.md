# Money Entry Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the money entry sheet three tabs (Broiler sale with one sale and no bank or message, Deposit, Security money), move the Money tab totals into the filter chips, and compute DOC eligibility from a per-officer DOC rate stored in the database (default ৳50).

**Architecture:**
- **Backend (`feed-reminder-up`, Next 15 + tRPC + Drizzle + Neon):**
  - gains a `deposit` purpose;
  - `money_entries.bank_code` becomes nullable;
  - a new `member.can_ask_price` column, used to compute `canAsk`.
- **App (`poultry-solution`, Expo + tRPC React Query):**
  - rewrites `EntryFormSheet` around tabs;
  - replaces `MoneyTiles` with chips;
  - adds a DOC rate sheet.

Spec: `docs/superpowers/specs/2026-12-28-money-entry-redesign-design.md`.

**Tech Stack:** TypeScript, zod, drizzle-orm, @neondatabase/serverless, React Native + NativeWind, tsx for check scripts.

**Repos and branches:**
- App: `c:/Users/amiba/Projects/poultry-solution`, branch `feat/money-redesign` (already created from `main`; the spec commits are on it).
- Backend: `c:/Users/amiba/Projects/feed-reminder-up`. Create the branch `feat/money-redesign` from `main` in Task 1.

**Common commands:**
- Run a check script: `C:/Users/amiba/Projects/feed-reminder-up/node_modules/.bin/tsx <file>`.
- Typecheck: `npx tsc --noEmit -p .`.
  - Backend: 24 errors already exist, so compare the count against `main`.
  - App: ignore errors under `../feed-reminder-up` paths and in `components/farmers/feed-type-input.tsx`.

**Safety rules:**
- Never run DDL on the production database: its URL contains `ep-dark-shape`, and the script refuses it without `ALLOW_PROD=1`. Never set that flag in this plan.
- Never merge to `main`.
- Demo backend deploys (Vercel preview promoted to demo-newhope) are allowed.

---

## File map

**Backend (feed-reminder-up)**

| File | Change |
|---|---|
| `scripts/ddl-money-redesign.js` | Create. Idempotent DDL: purpose CHECK with `deposit`, `bank_code` nullable, `member.can_ask_price`. |
| `db/schema.ts` | Modify. Purpose type, `bankCode` nullable, `member.canAskPrice`. |
| `modules/money/lib/ledger.ts` | Modify. `Purpose` adds `deposit`; `LedgerEntry.bankCode` is `string \| null`. |
| `modules/money/server/schemas.ts` | Modify. Three-way `entryInput`. |
| `modules/money/server/money-service.ts` | Modify. Create/update/revert per purpose, DOC rate from `member`, `setCanAskPrice`, list returns `canAskPrice`. |
| `trpc/routers/officer/money.ts` | Modify. Add `setCanAskPrice`. |
| `scripts/verify-money-ledger.ts` | Modify. Deposit asserts. |
| `scripts/verify-money-entry-input.ts` | Create. Schema asserts. |

**App (poultry-solution)**

| File | Change |
|---|---|
| `lib/money/message.ts` | Modify. Purpose `deposit` → "Broiler Sale". |
| `lib/money/format.ts` | Modify. Add `takaShort`. |
| `lib/money/check.ts` | Create. Check script for message and `takaShort`. |
| `components/money/sale-pick-list.tsx` | Create. Inline single-choice sale list. |
| `components/money/entry-form-sheet.tsx` | Rewrite. Three tabs. |
| `components/money/sales-picker-sheet.tsx` | Delete (no longer used). |
| `components/money/money-tiles.tsx` | Delete; move the `MoneyFilter` type to `money-filter-chips.tsx`. |
| `components/money/money-filter-chips.tsx` | Create. Chips with totals plus the DOC rate chip. |
| `components/money/doc-rate-sheet.tsx` | Create. Edit the DOC rate. |
| `app/(drawer)/(tabs)/money.tsx` | Modify. Use the chips and the rate sheet. |
| `components/money/money-farmer-card.tsx` | Modify. "Eligible: N DOC". |
| `app/money/[farmerId].tsx` | Modify. Deposit row title, null bank, eligibility caption, `onSaved(null)`. |
| `components/money/entry-details-sheet.tsx` | Modify. Deposit label; no message or bank for broiler sale. |

---

## Task 1: Backend DDL + schema types

**Files:**
- Create: `feed-reminder-up/scripts/ddl-money-redesign.js`
- Modify: `feed-reminder-up/db/schema.ts` (the `member` table at about line 161; `moneyEntries` at about line 285)

- [ ] **Step 1: Create the backend branch**

```bash
cd C:/Users/amiba/Projects/feed-reminder-up && git checkout main && git pull && git checkout -b feat/money-redesign
```

- [ ] **Step 2: Write the DDL script**

```js
// Idempotent DDL for the Money entry redesign: deposit purpose, optional bank, per-officer DOC rate.
// Dev: node scripts/ddl-money-redesign.js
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
    await q(`ALTER TABLE money_entries DROP CONSTRAINT IF EXISTS money_entries_purpose_check`);
    await q(`ALTER TABLE money_entries ADD CONSTRAINT money_entries_purpose_check CHECK (purpose IN ('broiler_sale','security_money','deposit'))`);
    await q(`ALTER TABLE money_entries ALTER COLUMN bank_code DROP NOT NULL`);
    await q(`ALTER TABLE member ADD COLUMN IF NOT EXISTS can_ask_price numeric NOT NULL DEFAULT 50`);
    const chk = (await q(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'money_entries_purpose_check'`)).rows;
    const col = (await q(`SELECT is_nullable FROM information_schema.columns WHERE table_name = 'money_entries' AND column_name = 'bank_code'`)).rows;
    const mem = (await q(`SELECT column_default FROM information_schema.columns WHERE table_name = 'member' AND column_name = 'can_ask_price'`)).rows;
    console.log(JSON.stringify({ purposeCheck: chk[0]?.def, bankCodeNullable: col[0]?.is_nullable, canAskPriceDefault: mem[0]?.column_default }));
    await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 3: Check the constraint name on dev before running**

Run:
```bash
cd C:/Users/amiba/Projects/feed-reminder-up && node -e "require('dotenv').config();const{Pool}=require('@neondatabase/serverless');const p=new Pool({connectionString:process.env.DATABASE_URL});p.query(\"SELECT conname FROM pg_constraint WHERE conrelid='money_entries'::regclass AND contype='c'\").then(r=>{console.log(r.rows);p.end()})"
```
Expected: a list that includes `money_entries_purpose_check`. If the purpose check has a different name, use that name in the `DROP CONSTRAINT` line. First confirm `.env`'s active `DATABASE_URL` is the dev DB (host `ep-nameless-heart`). Never print the URL.

- [ ] **Step 4: Run on dev**

Run: `node scripts/ddl-money-redesign.js`
Expected: `{"purposeCheck":"CHECK ((purpose = ANY (ARRAY['broiler_sale'::text, 'security_money'::text, 'deposit'::text])))","bankCodeNullable":"YES","canAskPriceDefault":"50"}`. Run it a second time and expect the same output (idempotent).

- [ ] **Step 5: Update `db/schema.ts`**

In `member`, after `accessLevel`:
```ts
  // DOC rate used for "Eligible: N DOC" in Money info (advance ÷ rate).
  canAskPrice: decimal("can_ask_price").notNull().default("50"),
```
In `moneyEntries`:
```ts
  purpose: text("purpose").$type<"broiler_sale" | "security_money" | "deposit">().notNull(),
  ...
  bankCode: text("bank_code"),               // null for broiler_sale entries made after the redesign
```
If `decimal` is not imported at the top of `db/schema.ts`, add it to the `drizzle-orm/pg-core` import. It is already used by `moneyEntries.amount`, so it should be there.

- [ ] **Step 6: Commit**

```bash
git add scripts/ddl-money-redesign.js db/schema.ts && git commit -m "feat(money): DDL and schema for deposit purpose, optional bank, DOC rate"
```

---

## Task 2: Ledger types + verify script

**Files:**
- Modify: `feed-reminder-up/modules/money/lib/ledger.ts:2,15`
- Modify: `feed-reminder-up/scripts/verify-money-ledger.ts`

- [ ] **Step 1: Add failing asserts**

Append to `scripts/verify-money-ledger.ts`, before its final success log. If there is none, append at the end and add `console.log("money ledger checks passed")`.

```ts
// Deposit: a receipt like security money (−), plain Receipt in the statement.
const dep: LedgerEntry = { ...base, id: "dep", purpose: "deposit", entryDate: d("2027-01-05"), status: "active", amount: 20000, sales: [] };
assert.equal(entryAmount(dep), 20000);
assert.equal(signedAmount(dep), -20000);
const depSt = buildStatement({ openingBalance: 0, entries: [dep], from: d("2027-01-01"), to: d("2027-01-31") });
assert.equal(depSt.rows.length, 1);
assert.equal(depSt.rows[0].type, "Receipt");
assert.equal(depSt.rows[0].description, null);
assert.equal(depSt.rows[0].amount, -20000);
// Broiler sale without a bank (post-redesign entries).
const noBank: LedgerEntry = { ...base, id: "nb", purpose: "broiler_sale", bankCode: null, entryDate: d("2027-01-06"), status: "active", amount: null, sales: [sale("s9", "2027-01-06", 100, 16000)] };
assert.equal(signedAmount(noBank), 16000);
// DOC eligibility at the default rate of 50.
assert.equal(canAskDoc(-100000, 50), 2000);
assert.equal(canAskDoc(-49, 50), 0);
assert.equal(canAskDoc(100, 50), null);
```

- [ ] **Step 2: Run the check and confirm it fails**

Run: `C:/Users/amiba/Projects/feed-reminder-up/node_modules/.bin/tsx scripts/verify-money-ledger.ts`
Expected: the asserts pass at runtime (the logic already treats non-sale entries as receipts). Then run `npx tsc --noEmit -p . 2>&1 | grep verify-money-ledger` and expect type errors: `"deposit"` is not assignable to `Purpose`, and `null` is not assignable to `string`.

- [ ] **Step 3: Widen the types in `ledger.ts`**

```ts
export type Purpose = "broiler_sale" | "security_money" | "deposit";
```
and in `LedgerEntry`:
```ts
    amount: number | null;          // security_money and deposit
    sales: LedgerSale[];            // broiler_sale only
    orderNo: string | null;
    bankCode: string | null;        // null on broiler_sale entries made after the redesign
```
Update the comments: `signedAmount` becomes `/** Effect on the balance: broiler +, security and deposit −, reverted 0. */`, and `buildStatement` becomes `one Receipt per security or deposit entry`.

- [ ] **Step 4: Run the check and typecheck**

Run: `tsx scripts/verify-money-ledger.ts`. Expected: the success line.
Run: `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"`. Expected: the 24 existing errors plus any new errors in `money-service.ts` caused by the nullable `bankCode` (for example, `rememberBranch`). Task 4 fixes those.

- [ ] **Step 5: Commit**

```bash
git add modules/money/lib/ledger.ts scripts/verify-money-ledger.ts && git commit -m "feat(money): deposit purpose and optional bank in the ledger types"
```

---

## Task 3: Entry input schema

**Files:**
- Modify: `feed-reminder-up/modules/money/server/schemas.ts:11-25`
- Create: `feed-reminder-up/scripts/verify-money-entry-input.ts`

- [ ] **Step 1: Write the failing check**

```ts
import assert from "node:assert/strict";
import { entryInput } from "../modules/money/server/schemas";

const date = "2027-01-05T06:00:00.000Z";
// Broiler sale: no bank fields needed.
const sale = entryInput.safeParse({ purpose: "broiler_sale", entryDate: date, saleEventIds: ["s1"], orderNo: "", note: "" });
assert.ok(sale.success, JSON.stringify(sale.error?.issues));
assert.equal((sale.data as any).bankCode, undefined);
// Deposit: needs a bank and a positive amount.
assert.equal(entryInput.safeParse({ purpose: "deposit", entryDate: date, amount: 5000 }).success, false);
const dep = entryInput.safeParse({ purpose: "deposit", entryDate: date, amount: 5000, bankCode: "DBBL" });
assert.ok(dep.success, JSON.stringify(dep.error?.issues));
assert.equal(entryInput.safeParse({ purpose: "deposit", entryDate: date, amount: 0, bankCode: "DBBL" }).success, false);
// From bank still needs a bank note for deposit and security money.
assert.equal(entryInput.safeParse({ purpose: "deposit", entryDate: date, amount: 1, bankCode: "DBBL", fromBankCode: "BRAC" }).success, false);
assert.equal(entryInput.safeParse({ purpose: "security_money", entryDate: date, amount: 1, bankCode: "DBBL", fromBankCode: "BRAC", bankNote: "NPSB" }).success, true);
console.log("money entry input checks passed");
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `tsx scripts/verify-money-entry-input.ts`
Expected: the assert fails on the broiler sale (bankCode required) or on the deposit (unknown purpose).

- [ ] **Step 3: Rewrite `entryInput`**

Replace the `entryCommon` and `entryInput` block with:
```ts
const entryBase = {
    entryDate: z.coerce.date(),
    note: z.string().trim().max(1000).optional().nullable().transform((v) => (v ? v : null)),
};

const bankParts = {
    bankCode: z.string().trim().min(1).max(20),
    fromBankCode: z.string().trim().max(20).optional().nullable().transform((v) => (v ? v : null)),
    bankNote: bankNote.optional().nullable().transform((v) => v ?? null),
    bankCharge: z.number().nonnegative().optional().nullable().transform((v) => (v == null ? null : round2(v))),
    branchName: optText,
};

const typedAmount = z.number().transform(round2).pipe(z.number().positive());

export const entryInput = z.discriminatedUnion("purpose", [
    z.object({ purpose: z.literal("broiler_sale"), saleEventIds: z.array(z.string()).min(1).max(200), orderNo: optText, ...entryBase }),
    z.object({ purpose: z.literal("security_money"), amount: typedAmount, ...bankParts, ...entryBase }),
    z.object({ purpose: z.literal("deposit"), amount: typedAmount, ...bankParts, ...entryBase }),
]).refine((v) => v.purpose === "broiler_sale" || !v.fromBankCode || !!v.bankNote, { message: "Pick NPSB, BFTN, EFTN or RTGS for a From bank", path: ["bankNote"] });
```

- [ ] **Step 4: Run the check**

Run: `tsx scripts/verify-money-entry-input.ts`. Expected: `money entry input checks passed`.

- [ ] **Step 5: Commit**

```bash
git add modules/money/server/schemas.ts scripts/verify-money-entry-input.ts && git commit -m "feat(money): entry input with bankless broiler sale and deposit"
```

---

## Task 4: Service + router

**Files:**
- Modify: `feed-reminder-up/modules/money/server/money-service.ts`
- Modify: `feed-reminder-up/trpc/routers/officer/money.ts`

- [ ] **Step 1: DOC rate from `member`**

Replace `docPriceFor` (about line 118) and `docPriceCache` (about line 152) with:
```ts
/** The officer's DOC rate for "Eligible: N DOC" (member.can_ask_price, default 50). */
export async function docRateFor(db: any, orgId: string, officerId: string): Promise<number> {
    const [m] = await db.select({ p: member.canAskPrice }).from(member)
        .where(and(eq(member.organizationId, orgId), eq(member.userId, officerId))).limit(1);
    const v = m ? Number(m.p) : 50;
    return v > 0 ? v : 50;
}

const docRateCache = (db: any, orgId: string) => {
    const cache = new Map<string, Promise<number>>();
    return (officerId: string) => {
        if (!cache.has(officerId)) cache.set(officerId, docRateFor(db, orgId, officerId));
        return cache.get(officerId)!;
    };
};
```
- Rename every `docPriceCache(` call to `docRateCache(` (in `list` and `summaryRows`).
- In `farmerDetail`, replace `docPriceFor(db, scope.orgId, f.officerId)` with `docRateFor(db, scope.orgId, f.officerId)`. Keep the output key `docPrice` so the app type stays the same.
- In the `@/db/schema` import, add `member` and remove `pricePolicies`. Remove the `pickPolicy` import, plus `isNull` / `or` from drizzle-orm if nothing else uses them; check with grep.

- [ ] **Step 2: Return the shown rate from `list`**

At the end of `list`, change the return to:
```ts
    const canAskPrice = scope.officerId ? await docRateFor(db, scope.orgId, scope.officerId) : null;
    return { items, toCollect, advance, canAskPrice };
```
Officer scope gets the caller's rate. A manager with one officer filtered gets that officer's rate (`narrowScopeToOfficer` sets `officerId`). Org-wide gets `null`.

- [ ] **Step 3: `setCanAskPrice` service**

Add after `setFarmerCode`:
```ts
/** Sets the caller's own DOC rate in this org. */
export async function setCanAskPrice(db: any, orgId: string, userId: string, price: number) {
    if (!(price > 0) || price > 100000) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a rate above 0" });
    const rows = await db.update(member).set({ canAskPrice: String(round2(price)), updatedAt: new Date() })
        .where(and(eq(member.organizationId, orgId), eq(member.userId, userId))).returning({ id: member.id });
    if (rows.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Membership not found" });
    return { price: round2(price) };
}
```

- [ ] **Step 4: Bank fields per purpose in create/update**

Replace `bankFields` with:
```ts
/** Bank columns for deposit and security money; a broiler sale stores none (null). */
const bankFields = (i: EntryInput) => i.purpose === "broiler_sale"
    ? { bankCode: null, fromBankCode: null, bankNote: null, bankCharge: null, branchName: null, note: i.note }
    : {
        bankCode: i.bankCode, fromBankCode: i.fromBankCode, bankNote: i.bankNote,
        bankCharge: i.bankCharge == null ? null : String(i.bankCharge), branchName: i.branchName, note: i.note,
    };
```

In `createEntry`, replace the `else` branch and the `rememberBranch` line:
```ts
        } else {
            const [row] = await tx.insert(moneyEntries).values({ ...base, amount: String(input.amount), orderNo: null }).returning({ id: moneyEntries.id });
            id = row.id;
            if (input.purpose === "security_money") {
                await adjustSecurity(tx, farmerId, { add: String(input.amount) }, userId, "Money info entry");
            }
            await rememberBranch(tx, scope.orgId, input.bankCode, input.branchName);
        }
```
Delete the old `await rememberBranch(tx, scope.orgId, input.bankCode, input.branchName);` line that follows the if/else.

In `updateEntry`:
- Build `set` without bank fields for broiler sales, so old bank data is kept:
```ts
        const set: Record<string, unknown> = input.purpose === "broiler_sale"
            ? { entryDate: input.entryDate, note: input.note, updatedAt: new Date() }
            : { entryDate: input.entryDate, ...bankFields(input), updatedAt: new Date() };
```
- In the `else` (amount) branch, call `adjustSecurity` only for `security_money`:
```ts
            if (input.amount !== oldAmount) {
                set.amount = String(input.amount);
                if (input.purpose === "security_money") {
                    await adjustSecurity(tx, e.farmerId, { add: String(input.amount), sub: e.amount }, userId, "Money info entry edited");
                }
                kinds.push("Amount changed");
            }
```
- Wrap the "Bank changed" check and `rememberBranch` so they run only when `input.purpose !== "broiler_sale"`:
```ts
        if (input.purpose !== "broiler_sale") {
            if (e.bankCode !== input.bankCode || (e.fromBankCode ?? null) !== input.fromBankCode || (e.bankNote ?? null) !== input.bankNote
                || !sameNum(e.bankCharge, input.bankCharge) || (e.branchName ?? null) !== input.branchName) kinds.push("Bank changed");
        }
        if ((e.note ?? null) !== input.note) kinds.push("Note changed");

        await tx.update(moneyEntries).set(set).where(eq(moneyEntries.id, entryId));
        if (input.purpose !== "broiler_sale") await rememberBranch(tx, scope.orgId, input.bankCode, input.branchName);
```
`revertEntry` already limits `adjustSecurity` to `security_money`. Leave it.

- [ ] **Step 5: Router**

In `trpc/routers/officer/money.ts`, add to the router object:
```ts
    setCanAskPrice: orgProProcedure.input(z.object({ price: z.number().positive().max(100000) }))
        .mutation(({ ctx, input }) => svc.setCanAskPrice(ctx.db, input.orgId, ctx.user.id, input.price)),
```
Managers get no setter. Their list shows the filtered officer's rate read-only.

- [ ] **Step 6: Verify**

Run: `npx tsc --noEmit -p . 2>&1 | grep -c "error TS"`. Expected: 24 (same as `main`).
Run: `npx tsc --noEmit -p . 2>&1 | grep money`. Expected: no lines.
Run all three money verify scripts with tsx (`verify-money-ledger.ts`, `verify-money-entry-input.ts`, `verify-money-summary-report.ts`). Expected: each prints its success line. If `verify-money-summary-report.ts` used `docPriceFor` or price policies for `canAsk`, update its expectations to the rate of 50 and note that in the commit.

- [ ] **Step 7: Commit, push, deploy the demo**

```bash
git add -A modules/money trpc/routers/officer/money.ts scripts && git commit -m "feat(money): deposit entries, bankless broiler sales, per-officer DOC rate"
git push -u origin feat/money-redesign
```
Wait for the Vercel preview on team `bayezids-projects-3c192d74` (project `new-hope`) to be Ready (`npx -y vercel@latest ls new-hope --scope bayezids-projects-3c192d74`). Then promote it: `npx -y vercel@latest promote dpl_<id> --yes --scope bayezids-projects-3c192d74`.
Check: `curl -s -o /dev/null -w "%{http_code}" https://demo-newhope.vercel.app/api/trpc/officer.money.setCanAskPrice` returns 401 (route exists) or 405, not 404.

---

## Task 5: App pure helpers

**Files:**
- Modify: `poultry-solution/lib/money/message.ts`
- Modify: `poultry-solution/lib/money/format.ts`
- Create: `poultry-solution/lib/money/check.ts`

- [ ] **Step 1: Write the failing check**

```ts
import assert from "node:assert/strict";
import { takaShort } from "./format";
import { entryMessage } from "./message";

const base = { date: new Date(2026, 11, 28), farmerCode: "3014102", accountName: "MOTIN FARM", amount: 200000, bankCharge: null, bankCode: "DBBL", fromBankCode: null, bankNote: null, branchName: null };
assert.ok(entryMessage({ ...base, purpose: "deposit" }).endsWith("Purpose : Broiler Sale."));
assert.ok(entryMessage({ ...base, purpose: "security_money" }).endsWith("Purpose : Security money."));

assert.equal(takaShort(739378), "৳7.39L");
assert.equal(takaShort(-244058), "৳2.44L");
assert.equal(takaShort(100000), "৳1L");
assert.equal(takaShort(87856), "৳87.9K");
assert.equal(takaShort(1000), "৳1K");
assert.equal(takaShort(950), "৳950");
assert.equal(takaShort(0), "৳0");
console.log("money helpers checks passed");
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `cd C:/Users/amiba/Projects/poultry-solution && C:/Users/amiba/Projects/feed-reminder-up/node_modules/.bin/tsx lib/money/check.ts`
Expected: an error that `takaShort` is not exported. If `entryMessage` imports `./banks`, which uses path aliases, and tsx fails to resolve them, check how `lib/reports/check-weekly-month.ts` is run and do the same.

- [ ] **Step 3: Implement**

`format.ts`, append:
```ts
/** Short form for chips: ৳7.39L (lakh), ৳87.9K, ৳950. Sign dropped. */
export const takaShort = (n: number) => {
    const a = Math.abs(n);
    const trim = (x: number, d: number) => String(Number(x.toFixed(d)));
    if (a >= 100000) return `৳${trim(Math.floor((a / 100000) * 100) / 100, 2)}L`;
    if (a >= 1000) return `৳${trim(a / 1000, 1)}K`;
    return `৳${Math.round(a)}`;
};
```
`message.ts`: change the purpose type to `"broiler_sale" | "security_money" | "deposit"` and the last line to:
```ts
        `Purpose : ${i.purpose === "security_money" ? "Security money" : i.purpose === "deposit" ? "Broiler Sale" : "Broiler sale"}.`,
```

- [ ] **Step 4: Run the check**

Expected: `money helpers checks passed`. (`87856/1000 = 87.856` → `87.9`. Lakh rounds down: `7.39378` → `7.39`.)

- [ ] **Step 5: Commit**

```bash
git add lib/money && git commit -m "feat(money): deposit message purpose and short taka format"
```

---

## Task 6: Inline single-choice sale list

**Files:**
- Create: `poultry-solution/components/money/sale-pick-list.tsx`

- [ ] **Step 1: Write the component**

```tsx
import { useMoneyApi } from "@/lib/use-money-api";
import { taka, takaBD } from "@/lib/money/format";
import { format } from "date-fns";
import { ChevronDown, ChevronUp, TriangleAlert } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { AvailableSale } from "./types";

interface SalePickListProps {
    farmerId: string;
    /** The entry being edited, so its own sales are offered too. */
    entryId?: string;
    /** Picked ids. New entries hold at most one; an old entry may start with several. */
    selected: string[];
    onChange: (picked: AvailableSale[]) => void;
}

/** Recent sales not in any active entry; tap one to pick it (replaces any earlier pick). */
export function SalePickList({ farmerId, entryId, selected, onChange }: SalePickListProps) {
    const { orgId, api } = useMoneyApi();
    const [includeOlder, setIncludeOlder] = useState(false);
    const query = api.availableSales.useQuery(
        { orgId, farmerId, includeOlder, entryId },
        { enabled: !!orgId && !!farmerId },
    );
    const sales = useMemo(() => (query.data ?? []) as AvailableSale[], [query.data]);

    // Keep the parent's picked rows in step with fresh data (amounts can change after a sale edit).
    useEffect(() => {
        if (!query.data || selected.length === 0) return;
        const picked = sales.filter((s) => selected.includes(s.saleEventId));
        if (picked.length > 0) onChange(picked);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query.data]);

    if (query.isLoading) {
        return <View className="py-8 items-center"><ActivityIndicator /></View>;
    }

    return (
        <View>
            {sales.length === 0 && (
                <Text className="text-center text-sm text-muted-foreground py-6">No sales left to add</Text>
            )}
            {sales.map((s) => {
                const on = selected.includes(s.saleEventId);
                return (
                    <Pressable
                        key={s.saleEventId}
                        onPress={() => onChange([s])}
                        className={`flex-row items-center gap-3 px-3 py-3 mb-2 rounded-2xl border ${on ? "border-destructive/50 bg-destructive/5" : "border-border bg-card"}`}
                    >
                        <View className={`w-5 h-5 rounded-full border-2 items-center justify-center ${on ? "border-destructive" : "border-muted-foreground"}`}>
                            {on && <View className="w-2.5 h-2.5 rounded-full bg-destructive" />}
                        </View>
                        <View className="flex-1 min-w-0">
                            <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
                                {format(new Date(s.saleDate), "dd MMM yyyy")} · {taka(s.kg)} kg
                            </Text>
                            <Text className="text-xs text-muted-foreground mt-0.5" numberOfLines={1}>
                                {s.saleType}
                                {s.doc != null ? ` · ${s.doc.toLocaleString("en-US")} DOC cycle` : s.cycleName ? ` · ${s.cycleName}` : ""}
                            </Text>
                            {s.olderThanCutoff && (
                                <View className="self-start mt-1 px-1.5 py-0.5 rounded-md bg-amber-500/15">
                                    <Text className="text-[10px] font-bold text-amber-600">Before opening date</Text>
                                </View>
                            )}
                        </View>
                        <Text className={`text-sm font-bold ${on ? "text-destructive" : "text-foreground"}`}>{takaBD(s.amount)}</Text>
                    </Pressable>
                );
            })}
            <View className="items-center pt-1 pb-2">
                <Pressable onPress={() => setIncludeOlder((v) => !v)} hitSlop={8} className="flex-row items-center gap-1 py-2">
                    <Text className="text-xs font-semibold text-muted-foreground">{includeOlder ? "Hide older sales" : "Show older sales"}</Text>
                    {includeOlder ? <ChevronUp size={14} color="#94a3b8" /> : <ChevronDown size={14} color="#94a3b8" />}
                </Pressable>
                {includeOlder && (
                    <View className="flex-row items-start gap-2 mt-1 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                        <TriangleAlert size={14} color="#d97706" style={{ marginTop: 1 }} />
                        <Text className="flex-1 text-xs text-amber-700 dark:text-amber-400">
                            Sales before the opening balance date should already be inside the opening balance.
                        </Text>
                    </View>
                )}
            </View>
        </View>
    );
}
```

- [ ] **Step 2: Typecheck and commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep sale-pick-list`. Expected: no lines.
```bash
git add components/money/sale-pick-list.tsx && git commit -m "feat(money): inline single-choice sale list"
```

---

## Task 7: Entry form with three tabs

**Files:**
- Modify: `poultry-solution/components/money/entry-form-sheet.tsx` (the whole component)
- Delete: `poultry-solution/components/money/sales-picker-sheet.tsx`

- [ ] **Step 1: Change the props**

`onSaved: (message: string | null) => void;`. `null` means a broiler sale: there is no message to show.

- [ ] **Step 2: Rewrite the state and derived values**

Keep `parseAmount`, `Label`, `fieldBox` and `BANK_NOTES`. Changes inside the component:
- Delete the `salesOpen` state and the `<SalesPickerSheet>` element, along with its import. Import `SalePickList` from `./sale-pick-list`.
- Add tabs:
```tsx
const TABS: { key: Purpose; label: string }[] = [
    { key: "broiler_sale", label: "Broiler sale" },
    { key: "deposit", label: "Deposit" },
    { key: "security_money", label: "Security" },
];
```
- In the open `useEffect`, set the amount for both typed purposes: `setAmountText(e && e.purpose !== "broiler_sale" && e.amount != null ? String(e.amount) : "");`. Remove `setSalesOpen(false)`.
- Derived values:
```tsx
    const isSale = purpose === "broiler_sale";
    const salesTotal = sales.reduce((sum, s) => sum + s.amount, 0);
    const typedAmount = parseAmount(amountText);
    const amount = isSale ? salesTotal : typedAmount ?? 0;
    const bankCharge = parseAmount(bankChargeText);
    // A broiler sale is dated by its sale; the newest one when an old entry holds several.
    const saleDate = sales.length ? new Date(Math.max(...sales.map((s) => new Date(s.saleDate).getTime()))) : null;

    const problem = useMemo(() => {
        if (isSale) return sales.length === 0 ? "Pick a sale" : null;
        if (!(typedAmount != null && typedAmount > 0)) return "Enter the amount";
        if (!bankCode) return "Pick the bank";
        if (fromBankCode && !bankNote) return "Pick NPSB, BFTN, EFTN or RTGS";
        if (bankChargeText.trim() && (bankCharge == null || bankCharge < 0)) return "Bank charge must be a number";
        return null;
    }, [isSale, sales.length, typedAmount, bankCode, fromBankCode, bankNote, bankChargeText, bankCharge]);

    const message = isSale ? null : entryMessage({
        date, farmerCode: farmer.code, accountName: farmer.name, amount,
        bankCharge: bankCharge && bankCharge > 0 ? bankCharge : null,
        bankCode: bankCode ?? "", fromBankCode, bankNote: fromBankCode ? bankNote : null,
        branchName: branchName.trim() || null, purpose,
    });
```
- In `onError`, remove `setSalesOpen(true)`. Keep the `availableSales.invalidate()` call; the inline list then reloads by itself.
- `submit`:
```tsx
        const banked = {
            bankCode: bankCode!, fromBankCode, bankNote: fromBankCode ? bankNote : null,
            bankCharge: bankCharge && bankCharge > 0 ? bankCharge : null,
            branchName: branchName.trim() || null,
        };
        const entry = isSale
            ? { purpose: "broiler_sale" as const, entryDate: saleDate!, saleEventIds: sales.map((s) => s.saleEventId), orderNo: orderNo.trim() || null, note: note.trim() || null }
            : { purpose: purpose as "deposit" | "security_money", entryDate: date, amount: typedAmount!, ...banked, note: note.trim() || null };
```
  - `onSuccess` calls `onSaved(message)`; for a sale `message` is `null`.
  - Delete `removeSale`.

- [ ] **Step 3: Rewrite the JSX body**

Keep the header and the farmer card as they are.
- Replace the "Purpose" block with a segmented tab bar:
```tsx
                    <View className={`flex-row p-1 mb-4 rounded-xl bg-muted ${editEntry ? "opacity-60" : ""}`}>
                        {TABS.map((t) => {
                            const on = purpose === t.key;
                            return (
                                <Pressable key={t.key} disabled={!!editEntry} onPress={() => setPurpose(t.key)}
                                    className={`flex-1 items-center py-2.5 rounded-lg ${on ? "bg-card" : ""}`}>
                                    <Text className={`text-sm ${on ? "font-extrabold text-foreground" : "font-semibold text-muted-foreground"}`}>{t.label}</Text>
                                </Pressable>
                            );
                        })}
                    </View>
                    {!!editEntry && <Text className="text-xs text-muted-foreground -mt-2 mb-4 ml-0.5">Type can&apos;t be changed.</Text>}
```
- When `isSale`, render only:
```tsx
                        <>
                            <Label>Pick a sale</Label>
                            <SalePickList farmerId={farmer.id} entryId={editEntry?.id} selected={sales.map((s) => s.saleEventId)} onChange={setSales} />
                            <Label>Order no</Label>
                            {/* existing Order no TextInput, full width, mb-4 */}
                            <Label>Note (personal)</Label>
                            {/* existing Note TextInput */}
                        </>
```
- Otherwise (deposit or security), render today's blocks in order: Amount, Date + Bank name, From bank + Branch, Bank note (when from bank), Bank charge (full width, no Order no), Note, and Message (`message!`).
- Footer button: colour `bg-destructive` for a sale, otherwise `bg-primary`. Label `isSale ? \`Add sale · +${takaBD(amount)}\` : \`Save · −${takaBD(amount)}\``.
- Keep `BankPickerSheet`, the `DateTimePicker` (only rendered on the non-sale path) and the older-sale `ConfirmModal` as they are.

- [ ] **Step 4: Delete the old picker**

```bash
git rm components/money/sales-picker-sheet.tsx
```
Run `grep -rn "sales-picker-sheet\|SalesPickerSheet" app components lib`. Expected: no matches.

- [ ] **Step 5: Typecheck and commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -E "components/money|app/money"`. Expected: errors only in `app/money/[farmerId].tsx` (the `onSaved` type); Task 8 fixes them.
```bash
git add -A components/money && git commit -m "feat(money): entry sheet with Broiler sale, Deposit and Security tabs"
```

---

## Task 8: Farmer page + entry details

**Files:**
- Modify: `poultry-solution/app/money/[farmerId].tsx:28-35,138-156`
- Modify: `poultry-solution/components/money/entry-details-sheet.tsx:60-80` and its JSX

- [ ] **Step 1: Statement row title**

In `StatementRow`:
```tsx
    const bank = e.bankCode ? ` · ${statementDescription(e.bankCode, e.fromBankCode)}` : "";
    const title = sale
        ? `Broiler sale · ${e.sales.length} ${e.sales.length === 1 ? "sale" : "sales"} · ${kgText(kg)} kg${bank}`
        : `${e.purpose === "deposit" ? "Deposit" : "Security money"}${bank}`;
```

- [ ] **Step 2: Eligibility caption**

```tsx
    const caption =
        balance < 0
            ? canAsk != null && docPrice != null
                ? `Eligible for ${canAsk.toLocaleString("en-IN")} DOC at ৳${docPrice.toLocaleString("en-IN")} each`
                : "In advance"
            : balance > 0 ? "To collect" : "Settled";
```

- [ ] **Step 3: `onSaved` with null**

```tsx
    const onSaved = async (message: string | null) => {
        setFormOpen(false);
        setEditing(null);
        const r = await refetch();
        if (message) setMsg({ message, balanceText: signedTaka(r.data?.balance ?? balance) });
        else toast.success("Sale added");
    };
```
Import `toast` from `sonner-native` if it isn't already imported.

- [ ] **Step 4: Entry details sheet**

- Build the message only when not a sale:
```tsx
    const message = isSale || !e.bankCode ? null : entryMessage({
        date: entryDate, farmerCode: farmer.code, accountName: farmer.name, amount,
        bankCharge: e.bankCharge, bankCode: e.bankCode, fromBankCode: e.fromBankCode, bankNote: e.bankNote,
        branchName: e.branchName, purpose: e.purpose,
    });
    const bankLine = e.bankCode ? messageBankLine(e.bankCode, e.fromBankCode, e.bankNote) : null;
```
- In the JSX, hide the message box and the Copy/Share buttons when `message` is null, and hide bank rows when `bankLine` is null.
- Wherever a purpose label is shown, use `isSale ? "Broiler sale" : e.purpose === "deposit" ? "Deposit" : "Security money"`.
- `copy` / `share` handlers must return early when `!message`.

- [ ] **Step 5: Typecheck and commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -E "components/money|app/money"`. Expected: no lines.
```bash
git add app/money components/money/entry-details-sheet.tsx && git commit -m "feat(money): deposit rows, bankless sales and eligibility wording on the farmer page"
```

---

## Task 9: Money tab chips + DOC rate

**Files:**
- Create: `poultry-solution/components/money/money-filter-chips.tsx`
- Create: `poultry-solution/components/money/doc-rate-sheet.tsx`
- Delete: `poultry-solution/components/money/money-tiles.tsx`
- Modify: `poultry-solution/app/(drawer)/(tabs)/money.tsx`
- Modify: `poultry-solution/components/money/money-farmer-card.tsx:77-81`

- [ ] **Step 1: Filter chips**

```tsx
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { takaShort } from "@/lib/money/format";
import { CalendarDays } from "lucide-react-native";
import { Pressable, View } from "react-native";

export type MoneyFilter = "all" | "collect" | "advance";
interface Tile { total: number; count: number }

interface MoneyFilterChipsProps {
    filter: MoneyFilter;
    onFilter: (f: MoneyFilter) => void;
    allCount: number;
    toCollect: Tile;
    advance: Tile;
    rangeLabel: string;
    rangeOn: boolean;
    onRange: () => void;
    /** Shown rate; null hides the chip (manager, all officers). */
    docRate: number | null;
    /** Officers can edit; managers see it read-only. */
    onDocRate?: () => void;
}

const base = "flex-row items-center gap-1 rounded-full border px-3 py-1.5 active:opacity-80";

export function MoneyFilterChips(p: MoneyFilterChipsProps) {
    const tone = (key: MoneyFilter, onCls: string, offCls: string) => (p.filter === key ? onCls : offCls);
    return (
        <View className="flex-row flex-wrap gap-1.5">
            <Pressable onPress={() => p.onFilter("all")} className={`${base} ${tone("all", "bg-primary/15 border-primary/35", "bg-muted/50 border-border/50")}`}>
                <Text className={`text-[11px] font-semibold ${p.filter === "all" ? "text-primary" : "text-muted-foreground"}`}>All {p.allCount}</Text>
            </Pressable>
            <Pressable onPress={() => p.onFilter(p.filter === "collect" ? "all" : "collect")}
                className={`${base} ${tone("collect", "bg-destructive/10 border-destructive/50", "bg-card border-destructive/25")}`}>
                <Text className="text-[11px] font-extrabold text-destructive">{takaShort(p.toCollect.total)}</Text>
                <Text className="text-[11px] font-semibold text-muted-foreground">collect · {p.toCollect.count}</Text>
            </Pressable>
            <Pressable onPress={() => p.onFilter(p.filter === "advance" ? "all" : "advance")}
                className={`${base} ${tone("advance", "bg-primary/10 border-primary/50", "bg-card border-primary/25")}`}>
                <Text className="text-[11px] font-extrabold text-primary">{takaShort(p.advance.total)}</Text>
                <Text className="text-[11px] font-semibold text-muted-foreground">advance · {p.advance.count}</Text>
            </Pressable>
            <Pressable onPress={p.onRange} className={`${base} ${p.rangeOn ? "bg-primary/15 border-primary/35" : "bg-muted/50 border-border/50"}`}>
                <Icon as={CalendarDays} size={12} className={p.rangeOn ? "text-primary" : "text-muted-foreground"} />
                <Text className={`text-[11px] font-semibold ${p.rangeOn ? "text-primary" : "text-muted-foreground"}`}>{p.rangeLabel}</Text>
            </Pressable>
            {p.docRate != null && (
                <Pressable disabled={!p.onDocRate} onPress={p.onDocRate} className={`${base} bg-muted/50 border-border/50`}>
                    <Text className="text-[11px] font-semibold text-muted-foreground">DOC rate ৳{p.docRate.toLocaleString("en-IN")}</Text>
                </Pressable>
            )}
        </View>
    );
}
```
`allCount` is `number | null`. The list endpoint has no separate total, so `money.tsx` passes `items.length` only when the filter is `all` with no search or date range, and `null` otherwise. With `null` the chip reads just `All`. Change the prop type and the label to `{p.allCount != null ? `All ${p.allCount}` : "All"}` accordingly.

- [ ] **Step 2: DOC rate sheet**

```tsx
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { useMoneyApi } from "@/lib/use-money-api";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { toast } from "sonner-native";

export function DocRateSheet({ open, rate, onClose }: { open: boolean; rate: number; onClose: () => void }) {
    const { orgId, api, utils } = useMoneyApi();
    const [text, setText] = useState(String(rate));
    useEffect(() => { if (open) setText(String(rate)); }, [open, rate]);
    const value = Number(text.replace(/[,\s]/g, ""));
    const valid = Number.isFinite(value) && value > 0;
    const save = (api as any).setCanAskPrice.useMutation({
        onSuccess: async () => {
            await Promise.all([utils.list.invalidate(), utils.farmer.invalidate()]);
            onClose();
        },
        onError: (e: { message: string }) => toast.error(e.message),
    });
    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()}>
            <View className="px-5 pt-5 pb-8">
                <Text className="text-lg font-bold text-foreground">DOC rate</Text>
                <Text className="text-xs text-muted-foreground mt-1 mb-4">Used for "Eligible: N DOC" = advance ÷ rate.</Text>
                <TextInput value={text} onChangeText={setText} keyboardType="decimal-pad" autoFocus
                    className="h-14 px-3 rounded-xl border border-border bg-card text-2xl font-extrabold text-foreground" />
                <Pressable onPress={() => setText("50")} className="self-start mt-2 py-1">
                    <Text className="text-xs font-semibold text-primary">Reset to 50</Text>
                </Pressable>
                <Pressable disabled={!valid || save.isPending} onPress={() => save.mutate({ orgId, price: value })}
                    className={`h-12 mt-4 rounded-xl items-center justify-center bg-primary ${valid ? "" : "opacity-50"}`}>
                    {save.isPending ? <ActivityIndicator color="#fff" /> : <Text className="text-base font-extrabold text-white">Save</Text>}
                </Pressable>
            </View>
        </BottomSheetModal>
    );
}
```
Check that `useMoneyApi().api` for officers is `trpc.officer.money`. If it switches to `management.money` for managers, the sheet is only opened for officers (Step 3), so `(api as any).setCanAskPrice` exists on that path.

- [ ] **Step 3: Wire up `money.tsx`**

- Remove the `MoneyTiles` import and element, the local `Chip` component and the `FILTERS` constant. Import `MoneyFilter` from `money-filter-chips`.
- Add state `const [rateOpen, setRateOpen] = useState(false);`.
- Replace the chips row with:
```tsx
                        <MoneyFilterChips
                            filter={filter}
                            onFilter={setFilter}
                            allCount={filter === "all" && !debouncedSearch.trim() && !hasRange && query.data ? items.length : null}
                            toCollect={query.data?.toCollect ?? { total: 0, count: 0 }}
                            advance={query.data?.advance ?? { total: 0, count: 0 }}
                            rangeLabel={rangeLabel}
                            rangeOn={hasRange || rangeOpen}
                            onRange={() => setRangeOpen((o) => !o)}
                            docRate={query.data?.canAskPrice ?? null}
                            onDocRate={isManagement ? undefined : () => setRateOpen(true)}
                        />
```
- Render `<DocRateSheet open={rateOpen} rate={query.data?.canAskPrice ?? 50} onClose={() => setRateOpen(false)} />` next to `FarmerCodeSheet`.
- `git rm components/money/money-tiles.tsx`. Then grep for other `money-tiles` imports (for example the dashboard) and repoint them to `money-filter-chips` for the type.

- [ ] **Step 4: Card wording**

In `money-farmer-card.tsx`, replace `Can ask {num(item.canAsk)}` with `Eligible: {num(item.canAsk)} DOC`.

- [ ] **Step 5: Typecheck and commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -vE "feed-reminder-up|feed-type-input" | grep -c "error TS"`. Expected: 0.
```bash
git add -A app components lib && git commit -m "feat(money): totals in filter chips, DOC rate chip and sheet, eligibility wording"
```

---

## Task 10: End-to-end check on the emulator (demo backend)

- [ ] **Step 1: Start the emulator and Metro**

Boot the emulator (`emulator -avd Medium_Phone_API_36.1`). Start Metro in preview mode (`EXPO_PUBLIC_API_MODE=preview npx expo start --dev-client`). Then run `adb reverse tcp:8081 tcp:8081` and launch the app with the dev-client deep link. Log in as the demo officer (logins are in memory `money-info-part-c-status.md`).

- [ ] **Step 2: Walk through**

1. **Money tab:** the chips show `৳7.39L collect · 3` and `৳2.44L advance · 3`. Tapping each one filters the list, and tapping it again clears the filter.
2. **DOC rate:** the chip shows `DOC rate ৳50`. Set it to 40. The cards change to `Eligible: …` with the larger number. Restart the app: the rate is still 40. Set it back to 50.
3. **Broiler sale:** open MOTIN FARM → New entry → Broiler sale. Pick one sale, then tap a second one; only the second stays picked. Save. Expected: a "Sale added" toast, no message sheet, the balance goes up, and the statement row has no bank text.
4. **Deposit:** amount 10,000 with bank DBBL. The message ends `Purpose : Broiler Sale.` Save. The balance goes down by 10,000. The farmer's Security deposit (on the farmer profile) is unchanged.
5. **Security money:** 5,000. The security deposit goes up by 5,000, as before.
6. **Edit:** edit the deposit to 12,000; check the balance and the history log ("Amount changed"). Revert it; the security deposit is still unchanged.
7. **Statement Excel** (Download from the farmer page): the deposit is a Receipt row with no "Broiler sale" text.
8. **Manager login:** with "All officers", no DOC rate chip. With one officer filtered, a read-only `DOC rate ৳50` chip appears.

- [ ] **Step 3: Push the app branch**

```bash
git push -u origin feat/money-redesign
```
Report to the user: what was verified, the demo state, and the release steps that remain. Those steps (prod backup, prod DDL, merging both PRs, version bump) need the user's go-ahead.
