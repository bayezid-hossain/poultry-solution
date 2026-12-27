# Officer Quick Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the four quick fixes from the December officer feedback (part A): an officer filter on Farm visits, "(+-)" on each farm's average weight, bird type editing on a cycle, and the DOC placement row overflow.

**Architecture:**
- The app (Expo, `c:\Users\amiba\Projects\poultry-solution`, branch `fix/officer-quick-fixes`) gets the UI changes.
- The backend (Next 15 tRPC, `c:\Users\amiba\Projects\feed-reminder-up`, new branch `fix/officer-quick-fixes` off `origin/main`) gets two small route changes. Neither needs a database change.
- Message building moves into a pure function so it can be tested.

**Tech Stack:** Expo SDK 54 / RN 0.81, expo-router, NativeWind, tRPC v11, Drizzle; tsx + node:assert script tests.

**Spec:** `docs/superpowers/specs/2026-12-26-officer-quick-fixes-design.md`

**Rules for every task:**
- Do not merge, deploy or release, and do not touch any database.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- App checks:
  - `npx tsc --noEmit -p .` (ignore errors under `../feed-reminder-up` and in `components/farmers/feed-type-input.tsx`);
  - `npx eslint <changed files>`.
- Backend checks: `npx tsc --noEmit` (compare with the error count before your change; the backend already has 24 old errors).

---

### Task 1: Sale order message: "(+-)" after each farm's average weight

**Files:**
- Create: `lib/sale-order-message.ts`
- Modify: `components/orders/sale-order-card.tsx:28-70` (the message builder moves out)
- Test: `scripts/verify-sale-order-message.ts`

- [ ] **Step 1: Write the failing test** in `scripts/verify-sale-order-message.ts`:

```ts
import assert from "node:assert/strict";
import { saleOrderMessage } from "../lib/sale-order-message";

const text = saleOrderMessage({
    dateStr: "26/12/2026",
    branchName: "Bhaluka",
    items: [
        { farmer: { name: "Akhlas uddin", location: "Churkhai", mobile: "01712345678" }, totalWeight: 2500, totalDoc: 1300, avgWeight: 1.92, age: 32 },
        { farmer: { name: "Shimul", location: null, mobile: null }, totalWeight: 1000, totalDoc: 500, avgWeight: null, age: 0 },
    ],
});
assert.match(text, /Avg: 1\.92kg \(\+-\)/);
assert.match(text, /Total: 2500 kg\.\n/, "per-farm total weight has no (+-)");
assert.match(text, /Total Weight: 3500 kg/);
assert.doesNotMatch(text, /Total Weight: 3500 kg \(\+-\)/);
assert.equal((text.match(/\(\+-\)/g) ?? []).length, 1, "only farms with an average get (+-)");
assert.match(text, /Mobile:  \+880 1712345678/);
console.log("verify-sale-order-message: ok");
```

- [ ] **Step 2: Run it to see it fail.** Run `npx tsx scripts/verify-sale-order-message.ts`. Expected: it fails with "Cannot find module '../lib/sale-order-message'".

- [ ] **Step 3: Implement** `lib/sale-order-message.ts`. Copy the exact text-building logic now inside `sale-order-card.tsx` (header lines "Date:", "Broiler Sale Plan for … Branch", the per-farm loop, the grand totals and "Thanks"), with one change: the Avg line becomes ``text += `Avg: ${item.avgWeight}kg (+-) \n`;``. The signature is `export function saleOrderMessage(o: { dateStr: string; branchName?: string | null; items: SaleOrderMessageItem[] }): string`. Export the `SaleOrderMessageItem` type, and read the fields the card reads now.

- [ ] **Step 4: Use it in the card.** Replace the inline builder in `sale-order-card.tsx` with a call to `saleOrderMessage({ dateStr: orderDateStr, branchName: order.branchName, items: order.items ?? [] })`. Keep the rest of the copy/share behaviour.

- [ ] **Step 5: Run the test.** It passes. Run tsc and eslint on both files: both are clean.

- [ ] **Step 6: Commit.** Commit with the message `fix(orders): sale order message marks each farm's average weight (+-)`.

### Task 2: Officer filter on Farm visits (manager mode)

**Files:**
- Backend modify: `feed-reminder-up/modules/farmer-visits/server/schemas.ts:37-47` (optional `officerId` in `listInputSchema`)
- Backend modify: `feed-reminder-up/trpc/routers/management/farmer-visits.ts:21-23` (pass `officerId` into the scope)
- App modify: `app/(drawer)/farmer-visits.tsx` (picker in manager mode, `officerId` sent to `api.list`)

- [ ] **Step 1: Change the backend schema.** In `listInputSchema`, add `officerId: z.string().optional(),`. The officer router has to ignore it, because officers' scope is already their own id.

- [ ] **Step 2: Change the management router.** Its `list` becomes `.query(({ ctx, input }) => listReports(ctx.db, { orgId: input.orgId, officerId: input.officerId || undefined }, input))`. `listReports` already filters on `scope.officerId` (`farmer-visit-service.ts:191`), and it is still confined to the org, so the filter can only narrow results. Check that the officer router builds its own scope from `ctx.user.id` and never from `input.officerId`. If it spreads the input into its scope anywhere, fix that so an officer can't see another officer's visits.

- [ ] **Step 3: Backend checks.** Run `npx tsc --noEmit` in feed-reminder-up: no new errors. If the backend has a farmer-visit test script (`scripts/verify-*visit*`), add a case where the management scope with `officerId` returns only that officer's farmers. If there is none, say so in the report.

- [ ] **Step 4: Add the app picker.** In `app/(drawer)/farmer-visits.tsx`:
  - when `isManagement` (from `useFarmerVisitApi()`), render `<OfficerSelector orgId={orgId} />` (`components/dashboard/officer-selector.tsx`), placed and styled like it is in `app/(drawer)/(tabs)/farmers.tsx`;
  - read `selectedOfficerId` from `useGlobalFilter()`;
  - pass `officerId: isManagement ? (selectedOfficerId || undefined) : undefined` in the `api.list` input, so the query key changes and the list refetches.

- [ ] **Step 5: App checks.** tsc and eslint are clean.

- [ ] **Step 6: Commit both repos.**
  - Backend: `feat(visits): management can filter farm visits by officer`.
  - App: `feat(visits): officer picker on Farm visits in manager mode`.

### Task 3: Edit bird type on a running cycle

**Files:**
- Backend modify: `feed-reminder-up/trpc/routers/officer/cycles.ts` (new `updateBirdType` mutation, modelled on `correctAge` at lines 1357+: same access checks, transaction and cycle log)
- Backend modify: `feed-reminder-up/trpc/routers/management/cycles.ts` (the same, only if that router already exposes officer-style corrections such as `correctAge`; otherwise skip)
- App create: `components/cycles/edit-bird-type-modal.tsx` (modelled on `components/cycles/correct-age-modal.tsx`)
- App modify: wherever `CorrectAgeModal` is opened from (find it with `grep -rn "CorrectAgeModal" app components`), to add an "Edit bird type" action beside it

- [ ] **Step 1: Add the backend mutation.**
  - Use `officerProcedure` (bird type is not a Pro feature), with input `z.object({ cycleId: z.string(), birdType: z.string().min(1).max(50) })`.
  - Fetch the cycle (NOT_FOUND if it's missing) and the farmer, then apply exactly the ownership and role checks `correctAge` uses. The farmer must be active.
  - Check that the value exists in the org's `birdTypes` table (`db/schema.ts:690`); if it doesn't, throw BAD_REQUEST "Unknown bird type".
  - If the value hasn't changed, return `{ changed: false }`.
  - Otherwise update `cycles.birdType` and insert a cycle log note in the same style as the create note (`cycles.ts:248`), e.g. `Bird type changed: BROILER → SONALI`. Return `{ changed: true }`.

- [ ] **Step 2: Backend checks.** Run tsc: no new errors.

- [ ] **Step 3: Add the app modal.**
  - The picker lists the org's bird types. Use the same query the cycle-start form uses (`grep -rn "birdType" components/cycles app/cycle`), with the current value preselected.
  - Save calls `trpc.officer.cycles.updateBirdType`, invalidates the cycle detail and list queries, and shows a toast.
  - The modal has the app's usual look; copy `correct-age-modal.tsx`.

- [ ] **Step 4: Add the action** next to the existing correct-age action, on running cycles only (not history).

- [ ] **Step 5: Checks.** tsc and eslint are clean.

- [ ] **Step 6: Commit both repos.**
  - Backend: `feat(cycles): edit a running cycle's bird type`.
  - App: `feat(cycles): Edit bird type action on running cycles`.

### Task 4: Monthly DOC placement row overflow

**Files:**
- Modify: `app/(drawer)/doc-placements.tsx`, and any row component it renders (find the row with the long month content)

- [ ] **Step 1: Reproduce.** Read the screen and find the row whose content is wider than the screen in portrait: a fixed-width month/value row, or a `flexDirection: "row"` without `flexWrap`/`flexShrink`. Note the cause in the commit message.

- [ ] **Step 2: Fix.**
  - Text that can shrink gets `flexShrink: 1` with `numberOfLines={1}` and an ellipsis.
  - Rows of many values get `flexWrap: "wrap"`, or a horizontal `ScrollView` inside the card when the values must stay on one line, as for a month strip.
  - Nothing may be clipped at the card edge.

- [ ] **Step 3: Checks.** tsc and eslint are clean.

- [ ] **Step 4: Commit.** Use the message `fix(doc-placements): monthly row stays inside its card`.

### Task 5: Integration check and PRs

- [ ] **Step 1: Run all checks.** Run every app check (`npx tsx scripts/verify-sale-order-message.ts`, all `scripts/verify-presentation-*.ts`, tsc, eslint) and backend tsc.

- [ ] **Step 2: Push and open the PRs.** Push both branches, then open PRs against `main` (app: poultry-solution, backend: new-hope). Each description lists what changed, the testing, and "No database change". Each ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

- [ ] **Step 3: Do not merge.** Report the PR links to the user.
