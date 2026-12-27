// Run from repo root: tsx lib/field-reports/check.ts
import assert from "node:assert/strict";
import XLSX from "xlsx-js-style";
import { newFarmVisitMessage, type NewFarmVisitInput } from "./new-farm-visit";
import { buildWeeklySheet, durationTitle, weekDays, weekStartFor, weeklyFileName, weeklyTotals, WEEKLY_DEFAULTS, type WeeklyDay } from "./weekly";

const sample: NewFarmVisitInput = {
    visitDate: "2026-12-26", location: " Churkhai ", farmerName: "Shimul", cap: 1300, feed: "Astha",
    doc: "Kazi", company: "Dealer ", note: "Interested. he need time to think..",
};
assert.equal(newFarmVisitMessage(sample), [
    "Date: 26 December 26", "", "New farm visit", "Location: Churkhai", "Farmer name: Shimul", "Cap: 1300 pcs",
    "Feed: Astha", "Doc: Kazi", "Company : Dealer", "", "Interested. he need time to think..",
].join("\n"));
assert.ok(newFarmVisitMessage({ ...sample, note: "  " }).endsWith("Company : Dealer"));
assert.ok(newFarmVisitMessage({ ...sample, cap: null }).includes("\nCap: \n"));
assert.ok(newFarmVisitMessage({ ...sample, visitDate: "2027-01-05" }).startsWith("Date: 5 January 27\n"));

// 2026-12-19 is a Saturday
assert.equal(weekStartFor(new Date(2026, 11, 19)), "2026-12-19");
assert.equal(weekStartFor(new Date(2026, 11, 24)), "2026-12-19"); // Thursday
assert.equal(weekStartFor(new Date(2026, 11, 25)), "2026-12-19"); // Friday -> week just completed
assert.equal(weekStartFor(new Date(2026, 11, 26)), "2026-12-26"); // Saturday
assert.equal(weekStartFor(new Date(2027, 0, 1)), "2026-12-26");   // Friday across year
assert.deepEqual(weekDays("2026-12-26"), ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);

assert.equal(durationTitle("2026-12-19", "2026-12-24"), "Duration: 19th Dec'26- 24th Dec'26");
assert.equal(durationTitle("2027-01-01", "2027-01-02"), "Duration: 1st Jan'27- 2nd Jan'27");
assert.equal(durationTitle("2027-03-03", "2027-03-11"), "Duration: 3rd Mar'27- 11th Mar'27");
assert.equal(durationTitle("2027-03-12", "2027-03-13"), "Duration: 12th Mar'27- 13th Mar'27");
assert.equal(durationTitle("2027-03-21", "2027-03-22"), "Duration: 21st Mar'27- 22nd Mar'27");
assert.equal(durationTitle("2027-03-23", "2027-03-31"), "Duration: 23rd Mar'27- 31st Mar'27");

const counts = [[2, 3], [2, 2], [1, 1], [1, 5], [3, 2], [1, 2]];
const days: WeeklyDay[] = weekDays("2026-12-19").map((date, k) => ({ date, newFarm: counts[k][0], oldFarm: counts[k][1] }));
assert.deepEqual(weeklyTotals(days), { newTotal: 10, oldTotal: 15, grandTotal: 25 });
assert.equal(weeklyFileName("Rahim", "2026-12-19"), "Weekly report Rahim 19-12-2026.xlsx");

const ws = buildWeeklySheet({ weekStart: "2026-12-19", weekEnd: "2026-12-24", days, ...WEEKLY_DEFAULTS });
const csv = XLSX.utils.sheet_to_csv(ws);
console.log(csv);
const F = WEEKLY_DEFAULTS.feedCondition, M = `"${WEEKLY_DEFAULTS.marketCondition}"`;
assert.equal(csv, [
    "Duration: 19th Dec'26- 24th Dec'26,,,,,,",
    "Date,New Farm,Old Farm,Feed Condition,Market Condition,DOC Plan,Remarks",
    `12/19/2026,2,3,${F},${M},20000,Farmers payment needs fast`,
    "12/20/2026,2,2,,,,", "12/21/2026,1,1,,,,", "12/22/2026,1,5,,,,", "12/23/2026,3,2,,,,", "12/24/2026,1,2,,,,",
    "Total,10,15,Grand Total,25,,",
].join("\n"));
assert.equal(ws["!merges"]!.length, 6);
assert.equal(ws["F3"].t, "n");
for (let r = 0; r <= 8; r++) for (let c = 0; c < 7; c++) {
    const s = ws[XLSX.utils.encode_cell({ r, c })]?.s;
    assert.ok(s?.border?.top && s.border.left && s.border.right && s.border.bottom, `border ${r},${c}`);
}
const ws2 = buildWeeklySheet({ weekStart: "2026-12-19", weekEnd: "2026-12-24", days, ...WEEKLY_DEFAULTS, docPlan: "20k" });
assert.equal(ws2["F3"].t, "s");
// Round-trip through a workbook buffer
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Weekly report");
assert.ok(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }).length > 0);

console.log("field-reports check: ok");
