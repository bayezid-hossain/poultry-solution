import { ymdOf, type WeeklyReport } from "@/components/field-reports/weekly-types";
import { ensureInternalDirectory, getDatePath, getVersionedFileName } from "@/lib/export";
import { buildWeeklySheet, durationTitle, weekDays, weeklyTotals, WEEKLY_DEFAULTS, type WeeklySheetInput } from "@/lib/field-reports/weekly";
import { File, Paths } from "expo-file-system";
import XLSX from "xlsx-js-style";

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

const totalsOf = (r: WeeklyReport) => {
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
const grid = { top: thin, bottom: thin, left: thin, right: thin };
const base = { font: { name: "Arial", sz: 11, color: { rgb: "000000" } }, border: grid, alignment: { horizontal: "center", vertical: "center" } };
const head = { ...base, font: { ...base.font, bold: true } };
const left = { ...base, alignment: { horizontal: "left", vertical: "center" } };

export type SubmittedRow = { officerName: string; report: WeeklyReport | null };

/** Manager overview: every officer, Submitted / Not submitted, with New · Old · Grand (blank when not submitted). */
export function buildWeeklySubmittedSheet(weekStart: string, rows: SubmittedRow[]) {
    const weekEnd = weekDays(weekStart)[5];
    const submitted = rows.filter((r) => r.report).length;
    const aoa: (string | number)[][] = [
        [durationTitle(weekStart, weekEnd)],
        [`Submitted: ${submitted} of ${rows.length}`],
        ["Officer", "Status", "New", "Old", "Grand"],
        ...rows.map(({ officerName, report }) => {
            if (!report) return [officerName, "Not submitted", "", "", ""];
            const t = totalsOf(report);
            return [officerName, "Submitted", t.newTotal, t.oldTotal, t.grandTotal];
        }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const lastRow = aoa.length - 1;
    for (let r = 0; r <= lastRow; r++) {
        for (let c = 0; c < 5; c++) {
            const a = XLSX.utils.encode_cell({ r, c });
            const s = r <= 2 ? head : c === 0 ? left : base;
            if (ws[a]) ws[a].s = s; else ws[a] = { t: "s", v: "", s };
        }
    }
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow, c: 4 } });
    ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
    ];
    const nameWidth = Math.max(18, ...rows.map((r) => r.officerName.length + 2));
    ws["!cols"] = [{ wch: Math.min(nameWidth, 40) }, { wch: 16 }, { wch: 9 }, { wch: 9 }, { wch: 9 }];
    ws["!rows"] = aoa.map(() => ({ hpx: 22 }));
    return ws;
}

/** One officer's saved report, exactly as the weekly editor exports it. */
export function buildSingleWeeklyWorkbook(report: WeeklyReport) {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, buildWeeklySheet(weeklyInputOf(report)), "Weekly report");
    return wb;
}

/** Manager "All officers": Submitted overview first, then one sample-layout sheet per officer who saved. */
export function buildAllWeeklyWorkbook(weekStart: string, rows: SubmittedRow[]) {
    const wb = XLSX.utils.book_new();
    const used = new Set<string>(["submitted"]);
    XLSX.utils.book_append_sheet(wb, buildWeeklySubmittedSheet(weekStart, rows), "Submitted");
    for (const { officerName, report } of rows) {
        if (!report) continue;
        XLSX.utils.book_append_sheet(wb, buildWeeklySheet(weeklyInputOf(report)), uniqueSheetName(officerName, used));
    }
    return wb;
}

/** Keeps the name readable (spaces, hyphens); only strips characters file systems reject. */
export const weeklySafeName = (name: string) => name.replace(/\.xlsx$/i, "").replace(/[\\/:*?"<>|]/g, "").trim() || "Weekly report";

/** Writes the workbook to the dated documents folder (same flow as the weekly editor) and returns its URI. */
export async function saveWeeklyWorkbook(wb: XLSX.WorkBook, baseName: string): Promise<string> {
    const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    const dir = await ensureInternalDirectory(Paths.document, getDatePath());
    const file = new File(dir, await getVersionedFileName(dir, weeklySafeName(baseName), "xlsx"));
    await file.write(bytes);
    return file.uri;
}
