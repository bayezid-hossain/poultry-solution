import { generatePDF, type PDFExportOptions } from "@/lib/export";
import { sumFeed } from "@/lib/farmer-visit";
import XLSX from "xlsx-js-style";
import { visitDate } from "./new-farm-visits";
import type { FarmerVisitExportItem } from "./types";
import { uniqueSheetName } from "./weekly-bundle";

export const FARMER_VISIT_HEADERS = [
    "Date", "Cycle", "Age", "DOC", "Mortality (today/total)", "Avg wt (g) / Std", "FCR / Std",
    "Feed intake (bags)", "Stock (bags)", "Litter", "Disease", "Medicine",
];
const N = FARMER_VISIT_HEADERS.length;

export type FarmerGroup = { farmerName: string; location: string | null; visits: FarmerVisitExportItem[] };
/** One officer's visits, grouped by farmer (farmer name order, oldest visit first). */
export type OfficerVisits = { officerId: string; officerName: string; farmers: FarmerGroup[] };

const num = (v: string | number | null | undefined) => (v == null || v === "" ? null : Number(v));
const fixed = (v: number | null, d: number) => (v == null || !Number.isFinite(v) ? "-" : String(Math.round(v * 10 ** d) / 10 ** d));

export function groupByFarmer(visits: FarmerVisitExportItem[]): FarmerGroup[] {
    const map = new Map<string, FarmerGroup>();
    for (const v of visits) {
        const key = `${(v.farmerName ?? "").trim().toLowerCase()}|${(v.farmerLocation ?? "").trim().toLowerCase()}`;
        const g = map.get(key) ?? { farmerName: v.farmerName || "-", location: v.farmerLocation, visits: [] };
        g.visits.push(v);
        map.set(key, g);
    }
    const groups = [...map.values()];
    for (const g of groups) g.visits.sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate)));
    return groups.sort((a, b) => a.farmerName.localeCompare(b.farmerName) || (a.location ?? "").localeCompare(b.location ?? ""));
}

export const groupHeader = (g: FarmerGroup) =>
    `${g.farmerName.toUpperCase()}${g.location ? ` — ${g.location}` : ""} (${g.visits.length} ${g.visits.length === 1 ? "visit" : "visits"})`;

export function visitCells(v: FarmerVisitExportItem): string[] {
    const lines = v.feedLines ?? [];
    const std = (x: number | null) => (x == null ? "-" : String(x));
    return [
        visitDate(v.visitDate),
        v.cycleName || "-",
        String(v.age ?? "-"),
        String(v.docCount ?? "-"),
        `${v.todayMortality ?? 0} / ${v.totalMortality ?? 0}`,
        `${v.avgWeightG ?? "-"} / ${std(num(v.stdWeightG))}`,
        `${fixed(num(v.avgFcr), 3)} / ${fixed(num(v.stdFcr), 3)}`,
        String(sumFeed(lines, "intake")),
        String(sumFeed(lines, "stock")),
        v.litter || "-",
        v.disease || "-",
        v.medicine || "-",
    ];
}

const totalsOf = (farmers: FarmerGroup[]) => ({ farmers: farmers.length, visits: farmers.reduce((a, g) => a + g.visits.length, 0) });

// ---------- Excel ----------
const thin = { style: "thin", color: { rgb: "000000" } };
const grid = { top: thin, bottom: thin, left: thin, right: thin };
const font = (extra: object = {}) => ({ name: "Arial", sz: 10, color: { rgb: "000000" }, ...extra });
// No wrapText: phone viewers keep the default row height, so a wrapped second line gets hidden.
// Columns are sized to their longest value instead (autoWidths).
const center = { horizontal: "center", vertical: "center" };
const leftAl = { horizontal: "left", vertical: "center" };
const LEFT_COLS = new Set([1, 9, 10, 11]);

/** One officer's sheet: title, officer + period lines, header, then per farmer a bold group row and its visits; totals at the end. */
export function buildFarmerVisitsSheet(o: OfficerVisits, period: string) {
    const blank = () => new Array(N).fill("");
    const row = (first: string | number) => { const r: (string | number)[] = blank(); r[0] = first; return r; };
    const aoa: (string | number)[][] = [row("Farmer Visits"), row(o.officerName), row(period), [...FARMER_VISIT_HEADERS]];
    const groupRows: number[] = [];
    for (const g of o.farmers) {
        groupRows.push(aoa.length);
        aoa.push(row(groupHeader(g)));
        for (const v of g.visits) aoa.push(visitCells(v));
    }
    const t = totalsOf(o.farmers);
    const totalsStart = aoa.length;
    aoa.push(row(`Farmers: ${t.farmers}`));
    aoa.push(row(`Visits: ${t.visits}`));
    const last = aoa.length - 1;

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const style = (r: number, c: number, s: object) => {
        const a = XLSX.utils.encode_cell({ r, c });
        if (ws[a]) ws[a].s = s; else ws[a] = { t: "s", v: "", s };
    };
    style(0, 0, { font: font({ sz: 14, bold: true }), alignment: center });
    style(1, 0, { font: font({ sz: 11, bold: true }), alignment: center });
    style(2, 0, { font: font(), alignment: center });
    const groupSet = new Set(groupRows);
    for (let r = 3; r <= last; r++) {
        for (let c = 0; c < N; c++) {
            if (r === 3) style(r, c, { font: font({ bold: true }), alignment: center, border: grid, fill: { fgColor: { rgb: "E5E7EB" } } });
            else if (groupSet.has(r)) style(r, c, { font: font({ bold: true }), alignment: leftAl, border: grid, fill: { fgColor: { rgb: "F3F4F6" } } });
            else if (r >= totalsStart) style(r, c, { font: font({ bold: true }), alignment: leftAl, border: grid });
            else style(r, c, { font: font(), alignment: LEFT_COLS.has(c) ? leftAl : center, border: grid });
        }
    }
    const full = (r: number) => ({ s: { r, c: 0 }, e: { r, c: N - 1 } });
    ws["!merges"] = [full(0), full(1), full(2), ...groupRows.map(full), full(totalsStart), full(totalsStart + 1)];
    // Fit each column to its longest header/visit value (merged title, group and totals rows don't count).
    const skip = new Set([0, 1, 2, ...groupRows, totalsStart, totalsStart + 1]);
    const widths = new Array(N).fill(6);
    aoa.forEach((r, i) => {
        if (skip.has(i)) return;
        r.forEach((v, c) => { widths[c] = Math.max(widths[c], String(v ?? "").length + 2); });
    });
    ws["!cols"] = widths.map((w) => ({ wch: Math.min(w, 60) }));
    ws["!rows"] = [{ hpt: 22 }, {}, {}, { hpt: 30 }];
    return ws;
}

/** One sheet per officer with visits. */
export function buildFarmerVisitsWorkbook(officers: OfficerVisits[], period: string) {
    const wb = XLSX.utils.book_new();
    const used = new Set<string>();
    const list = officers.length > 0 ? officers : [{ officerId: "", officerName: "Farmer visits", farmers: [] }];
    for (const o of list) XLSX.utils.book_append_sheet(wb, buildFarmerVisitsSheet(o, period), uniqueSheetName(o.officerName, used));
    return wb;
}

// ---------- PDF ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const officerHtml = (o: OfficerVisits) => {
    const t = totalsOf(o.farmers);
    const body = o.farmers.map((g) => `
        <tr style="background-color: #ecfdf5;"><td colspan="${N}" style="text-align: left; font-weight: 900; color: #111827;">${esc(groupHeader(g))}</td></tr>
        ${g.visits.map((v) => `<tr>${visitCells(v).map((x, i) => `<td style="${LEFT_COLS.has(i) ? "text-align: left;" : ""}">${esc(x)}</td>`).join("")}</tr>`).join("")}
    `).join("");
    return `
        <style>
            @page { size: A4 landscape; margin: 24px; }
            table.fv th { padding: 6px 4px; font-size: 9px; }
            table.fv td { padding: 5px 4px; font-size: 10px; }
        </style>
        <table class="fv">
            <thead><tr>${FARMER_VISIT_HEADERS.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
            <tbody>${body || `<tr><td colspan="${N}">No visits in this period.</td></tr>`}</tbody>
        </table>
        <p style="margin-top: 14px; font-size: 13px; font-weight: 900; color: #111827;">Farmers: ${t.farmers} &nbsp;·&nbsp; Visits: ${t.visits}</p>
    `;
};

/** One PDF section (page) per officer; `subtitleOf` gives each section's subtitle lines. */
export async function exportFarmerVisitsPDF(officers: OfficerVisits[], title: string, subtitleOf: (o: OfficerVisits) => string): Promise<string> {
    const list = officers.length > 0 ? officers : [{ officerId: "", officerName: "", farmers: [] }];
    const pages: PDFExportOptions[] = list.map((o) => ({ title, subtitle: subtitleOf(o), htmlContent: officerHtml(o) }));
    return generatePDF(pages, title, false);
}
