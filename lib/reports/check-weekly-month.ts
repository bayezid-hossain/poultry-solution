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
