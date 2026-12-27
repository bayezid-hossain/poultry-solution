import XLSX from "xlsx-js-style";

export type WeeklyDay = { date: string; newFarm: number; oldFarm: number };
export type WeeklySheetInput = {
    weekStart: string; weekEnd: string; days: WeeklyDay[];
    feedCondition: string; marketCondition: string; docPlan: string; remarks: string;
};

export const WEEKLY_DEFAULTS = {
    feedCondition: "The current feed condition is average. Please ensure that the quality remains stable and consistent.",
    marketCondition: "Coccidiosis, Indigestion, E.Coli & CRD due to fluctuating weather pattern",
    docPlan: "20000",
    remarks: "Farmers payment needs fast",
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return { y, m, d }; };
const addDays = (s: string, n: number) => { const { y, m, d } = parse(s); return ymd(new Date(y, m - 1, d + n)); };

/** Saturday starting the Sat–Thu week containing d (local date). Friday -> the week just completed. */
export function weekStartFor(d: Date): string {
    const day = d.getDay(); // 0 Sun .. 5 Fri, 6 Sat
    const back = day === 6 ? 0 : day === 5 ? 6 : day + 1;
    return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back));
}

/** Six YYYY-MM-DD dates, Saturday..Thursday. */
export function weekDays(weekStart: string): string[] {
    return Array.from({ length: 6 }, (_, i) => addDays(weekStart, i));
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function ordinal(n: number) {
    const t = n % 100;
    if (t >= 11 && t <= 13) return `${n}th`;
    return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}
const shortDate = (s: string) => { const { y, m, d } = parse(s); return `${ordinal(d)} ${MON[m - 1]}'${pad(y % 100)}`; };

/** "Duration: 19th Dec'26- 24th Dec'26" */
export function durationTitle(start: string, end: string) {
    return `Duration: ${shortDate(start)}- ${shortDate(end)}`;
}

export function weeklyTotals(days: WeeklyDay[]) {
    const newTotal = days.reduce((a, x) => a + (Number(x.newFarm) || 0), 0);
    const oldTotal = days.reduce((a, x) => a + (Number(x.oldFarm) || 0), 0);
    return { newTotal, oldTotal, grandTotal: newTotal + oldTotal };
}

/** "2026-12-19" -> "12/19/2026" */
const mdy = (s: string) => { const { y, m, d } = parse(s); return `${pad(m)}/${pad(d)}/${y}`; };

export function weeklyFileName(officerName: string, weekStart: string) {
    const { y, m, d } = parse(weekStart);
    return `Weekly report ${officerName} ${pad(d)}-${pad(m)}-${y}.xlsx`;
}

const thin = { style: "thin", color: { rgb: "000000" } };
const grid = { top: thin, bottom: thin, left: thin, right: thin };
// Measured from docs/superpowers/assets/weekly-report-sample.jpg: one style everywhere —
// Arial 11, regular (nothing bold, title included), black, centered, thin borders.
const font = () => ({ name: "Arial", sz: 11, bold: false, color: { rgb: "000000" } });
const cell = { font: font(), border: grid, alignment: { horizontal: "center", vertical: "center" } };
const wrapCell = { ...cell, alignment: { horizontal: "center", vertical: "center", wrapText: true } };

/** Weekly report sheet in the company's sample layout (7 columns, 9 rows). */
export function buildWeeklySheet(i: WeeklySheetInput) {
    const days = i.days.slice(0, 6);
    const t = weeklyTotals(days);
    const doc = i.docPlan.trim();
    const docVal: string | number = /^\d+(\.\d+)?$/.test(doc) ? Number(doc) : doc;
    const FIRST = 2, LAST = FIRST + days.length - 1, TOTAL = LAST + 1;

    const aoa: (string | number | null)[][] = [
        [durationTitle(i.weekStart, i.weekEnd)],
        ["Date", "New Farm", "Old Farm", "Feed Condition", "Market Condition", "DOC Plan", "Remarks"],
        ...days.map((d, k) => [mdy(d.date), Number(d.newFarm) || 0, Number(d.oldFarm) || 0,
            ...(k === 0 ? [i.feedCondition.trim(), i.marketCondition.trim(), docVal, i.remarks.trim()] : [])]),
        ["Total", t.newTotal, t.oldTotal, "Grand Total", t.grandTotal],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const at = (r: number, c: number) => XLSX.utils.encode_cell({ r, c });
    const style = (r: number, c: number, s: object) => {
        const a = at(r, c);
        if (ws[a]) ws[a].s = s; else ws[a] = { t: "s", v: "", s };
    };

    for (let r = 0; r <= TOTAL; r++) {
        for (let c = 0; c < 7; c++) {
            if (r >= FIRST && r <= LAST && c >= 3) style(r, c, wrapCell);
            else style(r, c, cell);
        }
    }

    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: TOTAL, c: 6 } });
    ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        ...[3, 4, 5, 6].map((c) => ({ s: { r: FIRST, c }, e: { r: LAST, c } })),
        { s: { r: TOTAL, c: 4 }, e: { r: TOTAL, c: 6 } },
    ];
    // Pixel sizes measured from the sample (screenshot zoom ≈1.67 removed).
    ws["!cols"] = [100, 119, 104, 198, 168, 81, 168].map((wpx) => ({ wpx }));
    ws["!rows"] = [{ hpx: 23 }, { hpx: 22 }, ...days.map(() => ({ hpx: 21 })), { hpx: 26 }];
    return ws;
}
