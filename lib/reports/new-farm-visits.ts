import type { NewFarmVisit } from "@/components/field-reports/types";
import { generateExcel, generatePDF, type ExcelExportOptions, type PDFExportOptions } from "@/lib/export";

export const VISIT_HEADERS = ["Date", "Farmer", "Location", "Cap", "Feed", "Doc", "Company", "Note"];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** "2026-12-19" (or an ISO string) -> "19/12/2026". */
export const visitDate = (v: string) => {
    const [y, m, d] = String(v).slice(0, 10).split("-");
    return y && m && d ? `${d}/${m}/${y}` : String(v);
};

/** Oldest first, then by farmer name. */
export const sortVisits = (visits: NewFarmVisit[]) =>
    [...visits].sort((a, b) => String(a.visitDate).localeCompare(String(b.visitDate)) || (a.farmerName ?? "").localeCompare(b.farmerName ?? ""));

const cells = (v: NewFarmVisit): string[] => [
    visitDate(v.visitDate),
    v.farmerName || "-",
    v.location || "-",
    v.cap == null ? "-" : String(v.cap),
    v.feed || "-",
    v.doc || "-",
    v.company || "-",
    v.note || "",
];

const toObj = (c: string[]) => Object.fromEntries(VISIT_HEADERS.map((h, i) => [h, c[i]]));

/** New farm visits as an Excel sheet; last row "Total: N". */
export async function exportNewFarmVisitsExcel(visits: NewFarmVisit[], title: string, returnOptions = false, subtitle?: string): Promise<any> {
    const sorted = sortVisits(visits);
    const rawDataTable = sorted.map((v) => toObj(cells(v)));
    rawDataTable.push(toObj([`Total: ${sorted.length}`, "", "", "", "", "", "", ""]));
    const options: ExcelExportOptions = {
        title,
        subtitle,
        summaryData: [
            { Metric: "Total visits", Value: String(sorted.length) },
            { Metric: "Total capacity", Value: sorted.reduce((a, v) => a + (Number(v.cap) || 0), 0).toLocaleString("en-US") },
        ],
        rawHeaders: VISIT_HEADERS,
        rawDataTable,
    };
    if (returnOptions) return options;
    return await generateExcel(options);
}

/** New farm visits as a PDF page; footer "Total: N". */
export async function exportNewFarmVisitsPDF(visits: NewFarmVisit[], title: string, returnOptions = false, subtitle?: string): Promise<any> {
    const sorted = sortVisits(visits);
    const htmlContent = `
        <table>
            <thead><tr>${VISIT_HEADERS.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
            <tbody>
                ${sorted.map((v) => {
                    const c = cells(v);
                    return `<tr>${c.map((x, i) => `<td style="${i === 1 ? "text-align: left; font-weight: bold;" : i === 7 ? "text-align: left;" : ""}">${esc(x)}</td>`).join("")}</tr>`;
                }).join("")}
            </tbody>
        </table>
        <p style="margin-top: 14px; font-size: 13px; font-weight: 900; color: #111827;">Total: ${sorted.length}</p>
    `;
    const options: PDFExportOptions = { title, subtitle, htmlContent };
    if (returnOptions) return options;
    return await generatePDF(options, title, false);
}
