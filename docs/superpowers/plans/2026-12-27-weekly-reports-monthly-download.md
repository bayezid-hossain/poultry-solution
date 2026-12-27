# Weekly Reports Monthly Download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Weekly Reports card in Download Reports downloads one month of weekly reports (4–5 Sat–Thu weeks) in one Excel file.

**Architecture:** The backend `weeklyReports.list` gains a `weekFrom`/`weekTo` range filter. A new pure module `lib/reports/weekly-month.ts` (no Expo imports, so tsx can run it) builds the workbooks:
- officer: a Month sheet plus one sample-layout sheet per saved week;
- manager All officers: an officers × weeks grid plus one sheet per officer with that officer's weeks stacked.

`reports.tsx` swaps the week picker for a month picker.

**Tech Stack:** Expo RN, tRPC v11, xlsx-js-style; backend Next 15 + Drizzle + zod.

Spec: `docs/superpowers/specs/2026-12-27-weekly-reports-monthly-download-design.md`

**Repos and commands**
- App: `C:/Users/amiba/Projects/poultry-solution`, branch `feat/money-info`. Do not push the app.
- Backend: `C:/Users/amiba/Projects/feed-reminder-up`, branch `feat/money-info`. Push it, then deploy to demo.
- tsx: `C:/Users/amiba/Projects/feed-reminder-up/node_modules/.bin/tsx`, run from the app repo root.
- Typecheck in either repo: `npx tsc --noEmit -p .`
  - App: ignore errors in `../feed-reminder-up` paths and `components/farmers/feed-type-input.tsx`.
  - Backend: ignore about 24 pre-existing UI zod errors; only new errors matter.

---

### Task 1: Backend range filter

**Files:**
- Modify: `feed-reminder-up/modules/field-reports/server/schemas.ts` (wrListInput)
- Modify: `feed-reminder-up/modules/field-reports/server/field-reports-service.ts` (wrList, ~line 163)

- [ ] **Step 1: Schema**

```ts
export const wrListInput = z.object({
    officerId: z.string().optional().nullable(),
    weekStart: ymd().optional().nullable(),
    weekFrom: ymd().optional().nullable(),
    weekTo: ymd().optional().nullable(),
});
```

- [ ] **Step 2: Service.** Add `gte, lte` to the drizzle import if they are missing (they are already used by wrPrefill).

```ts
/** Reports in scope, newest week first. weekStart = one week; weekFrom/weekTo = inclusive range of weekStart. */
export async function wrList(db: Db, scope: Scope, input: { weekStart?: string | null; weekFrom?: string | null; weekTo?: string | null } = {}) {
    const rows = await db.select(wrSelect).from(weeklyReports)
        .leftJoin(user, eq(user.id, weeklyReports.officerId))
        .where(and(
            wrScopeCond(scope),
            input.weekStart ? eq(weeklyReports.weekStart, input.weekStart) : undefined,
            input.weekFrom ? gte(weeklyReports.weekStart, input.weekFrom) : undefined,
            input.weekTo ? lte(weeklyReports.weekStart, input.weekTo) : undefined,
        ))
        .orderBy(desc(weeklyReports.weekStart), desc(weeklyReports.updatedAt));
    return rows.map(withTotals);
}
```

- [ ] **Step 3: Verify.** Run `npx tsc --noEmit -p .` and expect no new errors. Then run this smoke script against the dev DB, after confirming that `DATABASE_URL` does not contain `ep-dark-shape`:
  - Create `scripts/verify-weekly-range.ts`, which calls `wrList(db, { orgId: <demo org id> }, { weekFrom: "2026-12-01", weekTo: "2026-12-31" })`.
  - Look up the demo org id by slug `green-valley-poultry-demo`.
  - Assert that the result includes the seeded 2026-12-19 report, and that a range of `2026-11-01`..`2026-11-30` returns 0 rows.
  - Use the existing `scripts/verify-field-reports.ts` for the db import and the env loading.

- [ ] **Step 4: Commit and push**

```bash
git add modules/field-reports/server/schemas.ts modules/field-reports/server/field-reports-service.ts scripts/verify-weekly-range.ts
git commit -m "feat(weekly-reports): weekFrom/weekTo range filter on list"
git push
```

- [ ] **Step 5: Deploy to demo**
  - Wait for the Vercel preview build of the pushed commit: check the GitHub commit statuses whose target_url contains `bayezids-projects-3c192d74`.
  - Then run `npx -y vercel@latest promote <preview-url> --yes`.
  - Wait about 2 minutes for the production build.

---

### Task 2: Pure month builders + check script

**Files:**
- Create: `lib/reports/weekly-month.ts`
- Modify: `lib/reports/weekly-bundle.ts`: move `weeklyInputOf`, `totalsOf` and `uniqueSheetName` into weekly-month.ts and re-export them from weekly-bundle. Existing importers (`farmer-visits.ts`, `money-statements.ts`) keep working. Delete `buildWeeklySubmittedSheet`, `buildSingleWeeklyWorkbook`, `buildAllWeeklyWorkbook` and `SubmittedRow`, which Task 3 stops using.
- Create: `lib/reports/check-weekly-month.ts`

- [ ] **Step 1: Write the check script first** (`lib/reports/check-weekly-month.ts`)

```ts
// Run from repo root: tsx lib/reports/check-weekly-month.ts
import assert from "node:assert/strict";
import XLSX from "xlsx-js-style";
import type { WeeklyReport } from "../../components/field-reports/weekly-types";
import { weekDays } from "../field-reports/weekly";
import { buildAllOfficersMonthWorkbook, buildOfficerMonthWorkbook, monthWeekStarts, stackWeeklySheets, weeklyInputOf } from "./weekly-month";

// Dec 2026: Saturdays 5,12,19,26 -> 4 weeks. Aug 2026: 1,8,15,22,29 -> 5 weeks.
assert.deepEqual(monthWeekStarts(2026, 11), ["2026-12-05", "2026-12-12", "2026-12-19", "2026-12-26"]);
assert.equal(monthWeekStarts(2026, 7).length, 5);
assert.equal(monthWeekStarts(2026, 7)[0], "2026-08-01");

const rep = (officerId: string, officerName: string, weekStart: string, n: number): WeeklyReport => ({
    id: `${officerId}-${weekStart}`, officerId, officerName, weekStart, weekEnd: weekDays(weekStart)[5],
    days: weekDays(weekStart).map((date) => ({ date, newFarm: n, oldFarm: 1 })),
    feedCondition: "f", marketCondition: "m", docPlan: "100", remarks: "r",
    createdAt: "", updatedAt: "", totals: { newFarm: n * 6, oldFarm: 6, grand: n * 6 + 6 },
});

// Officer: weeks 1 and 3 saved
const a1 = rep("a", "Rahim", "2026-12-05", 1), a3 = rep("a", "Rahim", "2026-12-19", 2);
const wb = buildOfficerMonthWorkbook("Rahim", 2026, 11, [a3, a1]);
assert.deepEqual(wb.SheetNames, ["Month", "05-12 to 10-12", "19-12 to 24-12"]);
const m = XLSX.utils.sheet_to_json<any[]>(wb.Sheets.Month, { header: 1, defval: "" });
assert.equal(m[0][0], "December 2026 - Rahim");
assert.deepEqual(m[1], ["Week", "New", "Old", "Grand"]);
assert.deepEqual(m[2], ["05/12 - 10/12", 6, 6, 12]);
assert.deepEqual(m[3], ["12/12 - 17/12", "Not submitted", "", ""]);
assert.deepEqual(m[4], ["19/12 - 24/12", 12, 6, 18]);
assert.deepEqual(m[6], ["Total", 18, 12, 30]);

// Stacking: each sample block is 9 rows (title, header, 6 days, total) + 1 blank row between
const st = stackWeeklySheets([weeklyInputOf(a1), weeklyInputOf(a3)]);
assert.equal(st["!ref"], "A1:G19");
assert.match(String(st.A1.v), /^Duration: 5th Dec'26/);
assert.match(String(st.A11.v), /^Duration: 19th Dec'26/);
assert.equal(st.A19.v, "Total");
assert.ok(st["!merges"]!.some((r) => r.s.r === 10 && r.e.r === 10 && r.e.c === 6)); // second title merge shifted
assert.equal(st["!rows"]!.length, 19);

// Manager grid
const b2 = rep("b", "Karim", "2026-12-12", 3);
const all = buildAllOfficersMonthWorkbook(2026, 11, [
    { officerName: "Rahim", reports: [a1, a3] },
    { officerName: "Karim", reports: [b2] },
    { officerName: "Nasrin", reports: [] },
]);
assert.deepEqual(all.SheetNames, ["Month", "Rahim", "Karim"]);
const g = XLSX.utils.sheet_to_json<any[]>(all.Sheets.Month, { header: 1, defval: "" });
assert.equal(g[0][0], "December 2026 - All officers");
assert.deepEqual(g[1], ["Officer", "W1 (05/12-10/12)", "W2 (12/12-17/12)", "W3 (19/12-24/12)", "W4 (26/12-31/12)", "Total"]);
assert.deepEqual(g[2], ["Rahim", 12, "—", 18, "—", 30]);
assert.deepEqual(g[3], ["Karim", "—", 24, "—", "—", 24]);
assert.deepEqual(g[4], ["Nasrin", "—", "—", "—", "—", 0]);
assert.deepEqual(g[5], ["Submitted", 1, 1, 1, 0, ""]);
console.log("weekly-month checks passed");
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `C:/Users/amiba/Projects/feed-reminder-up/node_modules/.bin/tsx lib/reports/check-weekly-month.ts`
Expected: FAIL, because `./weekly-month` cannot be resolved.

- [ ] **Step 3: Implement `lib/reports/weekly-month.ts`**

```ts
import XLSX from "xlsx-js-style";
import { ymdOf, type WeeklyReport } from "../../components/field-reports/weekly-types";
import { buildWeeklySheet, weekDays, weeklyTotals, WEEKLY_DEFAULTS, type WeeklySheetInput } from "../field-reports/weekly";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dm = (s: string, sep: string) => { const [, m, d] = s.split("-"); return `${d}${sep}${m}`; };

export const monthTitle = (year: number, month0: number) => `${MONTHS[month0]} ${year}`;

/** Saturdays (week starts) in the month, YYYY-MM-DD. month0 is 0-based. */
export function monthWeekStarts(year: number, month0: number): string[] {
    const out: string[] = [];
    const d = new Date(year, month0, 1);
    while (d.getDay() !== 6) d.setDate(d.getDate() + 1);
    for (; d.getMonth() === month0; d.setDate(d.getDate() + 7)) out.push(ymd(d));
    return out;
}

/** "DD/MM - DD/MM" (Sat - Thu) */
export const weekLabel = (weekStart: string) => `${dm(weekStart, "/")} - ${dm(weekDays(weekStart)[5], "/")}`;
/** Sheet name "DD-MM to DD-MM" */
export const weekSheetName = (weekStart: string) => `${dm(weekStart, "-")} to ${dm(weekDays(weekStart)[5], "-")}`;

/** Saved report -> sample-layout sheet input (same fallbacks the weekly editor shows). */
export function weeklyInputOf(r: WeeklyReport): WeeklySheetInput {
    const weekStart = ymdOf(r.weekStart);
    return {
        weekStart,
        weekEnd: r.weekEnd ? ymdOf(r.weekEnd) : weekDays(weekStart)[5],
        days: (r.days ?? []).map((d) => ({ date: ymdOf(d.date), newFarm: Number(d.newFarm) || 0, oldFarm: Number(d.oldFarm) || 0 })),
        feedCondition: r.feedCondition || WEEKLY_DEFAULTS.feedCondition,
        marketCondition: r.marketCondition || WEEKLY_DEFAULTS.marketCondition,
        docPlan: r.docPlan || WEEKLY_DEFAULTS.docPlan,
        remarks: r.remarks || WEEKLY_DEFAULTS.remarks,
    };
}

export const totalsOf = (r: WeeklyReport) => {
    if (r.totals) return { newTotal: r.totals.newFarm, oldTotal: r.totals.oldFarm, grandTotal: r.totals.grand };
    return weeklyTotals(r.days ?? []);
};

/** Excel sheet name: ≤31 chars, none of []:*?/\, unique (case-insensitive) within `used`. */
export function uniqueSheetName(name: string, used: Set<string>): string {
    const base = (name.replace(/[\[\]:*?\/\\]/g, "").trim() || "Officer").slice(0, 31);
    let candidate = base;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
        const suffix = ` (${n})`;
        candidate = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(candidate.toLowerCase());
    return candidate;
}

const thin = { style: "thin", color: { rgb: "000000" } };
const cellStyle = {
    font: { name: "Arial", sz: 11, bold: false, color: { rgb: "000000" } },
    border: { top: thin, bottom: thin, left: thin, right: thin },
    alignment: { horizontal: "center", vertical: "center" },
};

/** Grid sheet: every cell Arial 11 centered with borders, title merged over all columns. */
function gridSheet(aoa: (string | number)[][], cols: number[]) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const width = cols.length;
    for (let r = 0; r < aoa.length; r++) for (let c = 0; c < width; c++) {
        const a = XLSX.utils.encode_cell({ r, c });
        if (ws[a]) ws[a].s = cellStyle; else ws[a] = { t: "s", v: "", s: cellStyle };
    }
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: width - 1 } });
    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: width - 1 } }];
    ws["!cols"] = cols.map((wch) => ({ wch }));
    ws["!rows"] = aoa.map(() => ({ hpx: 22 }));
    return ws;
}

/** Latest saved report per week start. */
const byWeek = (reports: WeeklyReport[]) => {
    const map = new Map<string, WeeklyReport>();
    for (const r of reports) { const k = ymdOf(r.weekStart); if (!map.has(k)) map.set(k, r); }
    return map;
};

/** Several sample-layout blocks on one sheet, top to bottom, one blank row between. */
export function stackWeeklySheets(inputs: WeeklySheetInput[]): XLSX.WorkSheet {
    const out: XLSX.WorkSheet = {};
    const merges: XLSX.Range[] = [];
    const rows: XLSX.RowInfo[] = [];
    let offset = 0;
    let cols: XLSX.ColInfo[] | undefined;
    inputs.forEach((input, idx) => {
        const ws = buildWeeklySheet(input);
        cols ??= ws["!cols"];
        const height = XLSX.utils.decode_range(ws["!ref"]!).e.r + 1;
        for (const key of Object.keys(ws)) {
            if (key.startsWith("!")) continue;
            const { r, c } = XLSX.utils.decode_cell(key);
            out[XLSX.utils.encode_cell({ r: r + offset, c })] = ws[key];
        }
        for (const m of ws["!merges"] ?? []) merges.push({ s: { r: m.s.r + offset, c: m.s.c }, e: { r: m.e.r + offset, c: m.e.c } });
        rows.push(...(ws["!rows"] ?? []));
        offset += height;
        if (idx < inputs.length - 1) { rows.push({ hpx: 21 }); offset += 1; }
    });
    out["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(offset - 1, 0), c: 6 } });
    out["!merges"] = merges;
    out["!rows"] = rows;
    if (cols) out["!cols"] = cols;
    return out;
}

/** Officer month: Month sheet + one sample sheet per saved week (date order). */
export function buildOfficerMonthWorkbook(officerName: string, year: number, month0: number, reports: WeeklyReport[]) {
    const weeks = monthWeekStarts(year, month0);
    const saved = byWeek(reports);
    let n = 0, o = 0, g = 0;
    const aoa: (string | number)[][] = [[`${monthTitle(year, month0)} - ${officerName}`], ["Week", "New", "Old", "Grand"]];
    for (const w of weeks) {
        const r = saved.get(w);
        if (!r) { aoa.push([weekLabel(w), "Not submitted", "", ""]); continue; }
        const t = totalsOf(r);
        n += t.newTotal; o += t.oldTotal; g += t.grandTotal;
        aoa.push([weekLabel(w), t.newTotal, t.oldTotal, t.grandTotal]);
    }
    aoa.push(["Total", n, o, g]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, gridSheet(aoa, [18, 15, 10, 10]), "Month");
    for (const w of weeks) {
        const r = saved.get(w);
        if (r) XLSX.utils.book_append_sheet(wb, buildWeeklySheet(weeklyInputOf(r)), weekSheetName(w));
    }
    return wb;
}

export type OfficerMonthRow = { officerName: string; reports: WeeklyReport[] };

/** Manager All officers: officers × weeks grid of Grand totals, then one stacked sheet per officer who saved. */
export function buildAllOfficersMonthWorkbook(year: number, month0: number, rows: OfficerMonthRow[]) {
    const weeks = monthWeekStarts(year, month0);
    const shortLabel = (w: string) => `${dm(w, "/")}-${dm(weekDays(w)[5], "/")}`;
    const aoa: (string | number)[][] = [
        [`${monthTitle(year, month0)} - All officers`],
        ["Officer", ...weeks.map((w, k) => `W${k + 1} (${shortLabel(w)})`), "Total"],
    ];
    const submitted = weeks.map(() => 0);
    for (const { officerName, reports } of rows) {
        const saved = byWeek(reports);
        let total = 0;
        const cells = weeks.map((w, k) => {
            const r = saved.get(w);
            if (!r) return "—";
            submitted[k]++;
            const grand = totalsOf(r).grandTotal;
            total += grand;
            return grand;
        });
        aoa.push([officerName, ...cells, total]);
    }
    aoa.push(["Submitted", ...submitted, ""]);
    const nameWidth = Math.min(40, Math.max(18, ...rows.map((r) => r.officerName.length + 2)));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, gridSheet(aoa, [nameWidth, ...weeks.map(() => 18), 10]), "Month");
    const used = new Set<string>(["month"]);
    for (const { officerName, reports } of rows) {
        const saved = byWeek(reports);
        const inputs = weeks.filter((w) => saved.has(w)).map((w) => weeklyInputOf(saved.get(w)!));
        if (inputs.length) XLSX.utils.book_append_sheet(wb, stackWeeklySheets(inputs), uniqueSheetName(officerName, used));
    }
    return wb;
}
```

- [ ] **Step 4: Update `weekly-bundle.ts`**
  - Remove the local `weeklyInputOf`, `totalsOf`, `uniqueSheetName`, the style constants, `SubmittedRow`, `buildWeeklySubmittedSheet`, `buildSingleWeeklyWorkbook` and `buildAllWeeklyWorkbook`, plus imports that become unused.
  - Add `export { uniqueSheetName, weeklyInputOf } from "./weekly-month";`.
  - Keep `weeklySafeName` and `saveWeeklyWorkbook`.

- [ ] **Step 5: Run the check script**

Run: `C:/Users/amiba/Projects/feed-reminder-up/node_modules/.bin/tsx lib/reports/check-weekly-month.ts`
Expected: `weekly-month checks passed`. Also run `tsx lib/field-reports/check.ts`; it must still pass.

- [ ] **Step 6: Commit**

```bash
git add lib/reports/weekly-month.ts lib/reports/weekly-bundle.ts lib/reports/check-weekly-month.ts
git commit -m "feat(reports): monthly weekly-report workbook builders"
```

(This commit leaves `reports.tsx` broken until Task 3. Run tsc after Task 3.)

---

### Task 3: Month picker + fetch in reports.tsx

**Files:** Modify `app/(drawer)/reports.tsx`

- [ ] **Step 1: Imports**
  - In `@/lib/field-reports/weekly`, drop `durationTitle, weekDays, weeklyFileName, weekStartFor` if nothing else uses them; grep first.
  - Change the weekly-bundle import to `import { saveWeeklyWorkbook, uniqueSheetName, weeklySafeName } from "@/lib/reports/weekly-bundle";` (keep `uniqueSheetName` only if it is still used).
  - Add `import { buildAllOfficersMonthWorkbook, buildOfficerMonthWorkbook, monthTitle, monthWeekStarts, type OfficerMonthRow } from "@/lib/reports/weekly-month";`.
  - Remove `DateTimePicker` if nothing else uses it.

- [ ] **Step 2: State.** Replace `weeklyWeek`, `weekPickerOpen` and `weeklyMissing` with:

```ts
// Weekly reports card: a whole month (weeks whose Saturday falls in it).
const [weeklyMonth, setWeeklyMonth] = useState(() => ({ month: new Date().getMonth(), year: new Date().getFullYear() }));
const [weeklyMonthPickerOpen, setWeeklyMonthPickerOpen] = useState(false);
const [weeklyYearPickerOpen, setWeeklyYearPickerOpen] = useState(false);
```

- [ ] **Step 3: Replace `fetchWeeklyReports` / `handleWeeklyReports`**

```ts
type WeeklyResult = { uri: string, title: string } | { missing: string };
const fetchWeeklyReports = async (): Promise<WeeklyResult> => {
    const orgId = membership?.orgId ?? "";
    const { month, year } = weeklyMonth;
    const weeks = monthWeekStarts(year, month);
    const range = { weekFrom: weeks[0], weekTo: weeks[weeks.length - 1] };
    const label = monthTitle(year, month);
    if (isManagement && !selectedOfficerId) {
        const [list, officers] = await Promise.all([
            utils.management.weeklyReports.list.fetch({ orgId, ...range }) as unknown as Promise<WeeklyReport[]>,
            utils.management.performanceReports.getOfficersInOrg.fetch({ orgId }) as unknown as Promise<OrgOfficer[]>,
        ]);
        const byOfficer = new Map<string, WeeklyReport[]>();
        for (const r of list) byOfficer.set(r.officerId, [...(byOfficer.get(r.officerId) ?? []), r]);
        const rows: OfficerMonthRow[] = officers.map((o) => ({ officerName: o.name, reports: byOfficer.get(o.id) ?? [] }));
        for (const [id, reports] of byOfficer) {
            if (!officers.some((o) => o.id === id)) rows.push({ officerName: reports[0].officerName || "Unknown officer", reports });
        }
        const title = weeklySafeName(`Weekly reports All officers ${label}`);
        return { uri: await saveWeeklyWorkbook(buildAllOfficersMonthWorkbook(year, month, rows), title), title };
    }
    const list = isManagement
        ? await utils.management.weeklyReports.list.fetch({ orgId, officerId: selectedOfficerId, ...range }) as unknown as WeeklyReport[]
        : await utils.officer.weeklyReports.list.fetch({ orgId, ...range }) as unknown as WeeklyReport[];
    if (list.length === 0) return { missing: `No weekly reports saved for ${label}` };
    const name = isManagement
        ? (selectedOfficerName || list[0].officerName || "Officer")
        : (sessionData?.user?.name || list[0].officerName || "Officer");
    const title = weeklySafeName(`Weekly reports ${name} ${label}`);
    return { uri: await saveWeeklyWorkbook(buildOfficerMonthWorkbook(name, year, month, list), title), title };
};

const handleWeeklyReports = async () => {
    setIsExporting(true);
    try {
        const r = await fetchWeeklyReports();
        if ('missing' in r) { toast.error(r.missing); return; }
        setPreviewData({ uri: r.uri, type: 'excel', title: r.title });
        setPreviewVisible(true);
    } catch (e) {
        console.error(e);
        toast.error("Failed to generate report.");
    } finally {
        setIsExporting(false);
    }
};
```

- [ ] **Step 4: Replace `renderWeekPicker` with `renderWeeklyMonthPicker`**

```tsx
const renderWeeklyMonthPicker = () => (
    <View className="mb-4 p-4 bg-muted/30 rounded-2xl border border-border/50">
        <Text className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-3">Month (all Sat – Thu weeks)</Text>
        <View className="flex-row gap-2">
            <Pressable onPress={() => setWeeklyMonthPickerOpen(true)} className="flex-1 bg-background border border-border/50 rounded-xl px-3 py-2 h-10 justify-center">
                <Text className="text-xs font-bold text-foreground text-center" numberOfLines={1}>{MONTHS[weeklyMonth.month]}</Text>
            </Pressable>
            <Pressable onPress={() => setWeeklyYearPickerOpen(true)} className="flex-1 bg-background border border-border/50 rounded-xl px-3 py-2 h-10 justify-center">
                <Text className="text-xs font-bold text-foreground text-center">{weeklyMonth.year}</Text>
            </Pressable>
        </View>
    </View>
);
```

Change the card's child from `renderWeekPicker()` to `renderWeeklyMonthPicker()`. Update its description:
- Management: `"A month of saved weekly reports in the company layout. All officers adds a week-by-week grid."`
- Officer: `"Your saved weekly reports for the month: a summary plus each week in the company layout."`

- [ ] **Step 5: Picker modals.** Add these next to the four existing `renderPickerModal` calls:

```tsx
{renderPickerModal(weeklyMonthPickerOpen, () => setWeeklyMonthPickerOpen(false), "Select Month", MONTHS, (v) => { setWeeklyMonth((w) => ({ ...w, month: v })); setWeeklyMonthPickerOpen(false); }, weeklyMonth.month)}
{renderPickerModal(weeklyYearPickerOpen, () => setWeeklyYearPickerOpen(false), "Select Year", YEARS, (v) => { setWeeklyMonth((w) => ({ ...w, year: v })); setWeeklyYearPickerOpen(false); }, weeklyMonth.year)}
```

- [ ] **Step 6: Check whether `handleDownloadAll` (bulk export) references the weekly card.** Run `grep -n "Weekly" app/(drawer)/reports.tsx`. If it does, make it use `fetchWeeklyReports()` and skip `missing` results.

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "feed-reminder-up\|feed-type-input"`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add "app/(drawer)/reports.tsx"
git commit -m "feat(reports): weekly reports download a whole month"
```

---

### Task 4: Verify on device

- [ ] Metro is already running (preview mode → demo backend). Relaunch the Pixel with `am force-stop com.poultrysolution`, then start the dev-client deep link to `localhost:8081` after `adb reverse tcp:8081 tcp:8081`.
- [ ] As an officer, open Download Reports and pick December 2026 on the Weekly Reports card. Tap Excel, then check that the preview shows the Month sheet and week sheets.
- [ ] Pick November 2026 with no saved weeks. Expect the toast `No weekly reports saved for November 2026`.
- [ ] If a manager login is available, check All officers: the grid plus officer sheets.
