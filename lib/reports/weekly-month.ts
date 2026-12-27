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
