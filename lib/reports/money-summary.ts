import { generateExcel, generatePDF, type ExcelExportOptions, type PDFExportOptions } from "@/lib/export";
import { taka } from "@/lib/money/format";
import type { MoneySummary, MoneySummaryOfficer, MoneySummaryRow } from "./types";

/** Money with thousands separators (100,000); blank for null. */
const money = (n: number | null | undefined) => (n == null ? "" : taka(Number(n) || 0));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const MONEY_HEADERS = ["Code", "Farmer", "Opening", "Broiler sales (+)", "Security money (−)", "Balance", "Status", "Can ask (DOC)"];
export const OVERVIEW_HEADERS = ["Officer", "Farmers owing", "To collect", "Advance", "Net"];

const rowCells = (r: MoneySummaryRow): string[] => [
    r.code || "-",
    r.name,
    money(r.opening),
    money(r.sales),
    money(r.security),
    money(r.balance),
    r.status,
    r.canAsk == null ? "" : money(r.canAsk),
];

const totalCells = (s: MoneySummary): string[] => {
    const opening = s.rows.reduce((a, r) => a + (Number(r.opening) || 0), 0);
    return ["", "TOTAL", money(opening), money(s.totals.sales), money(s.totals.security), money(s.totals.balance), "", ""];
};

const toObj = (headers: string[], cells: string[]) => Object.fromEntries(headers.map((h, i) => [h, cells[i]]));

const summaryMetrics = (s: MoneySummary) => [
    { Metric: "Farmers", Value: String(s.rows.length) },
    { Metric: "Broiler sales", Value: money(s.totals.sales) },
    { Metric: "Security money", Value: money(s.totals.security) },
    { Metric: "To collect", Value: money(s.totals.toCollect) },
    { Metric: "Advance", Value: money(s.totals.advance) },
];

/** Money summary as an Excel sheet (same builder as the other reports). Footer row: TOTAL. */
export async function exportMoneySummaryExcel(s: MoneySummary, title: string, returnOptions = false, subtitle?: string): Promise<any> {
    const rawDataTable = s.rows.map((r) => toObj(MONEY_HEADERS, rowCells(r)));
    if (s.rows.length > 0) rawDataTable.push(toObj(MONEY_HEADERS, totalCells(s)));
    const options: ExcelExportOptions = { title, subtitle, summaryData: summaryMetrics(s), rawHeaders: MONEY_HEADERS, rawDataTable };
    if (returnOptions) return options;
    return await generateExcel(options);
}

const kpis = (items: { label: string; value: string }[]) => `
    <div class="kpi-container">
        ${items.map((k) => `
            <div class="kpi-card">
                <div class="kpi-value">${esc(k.value)}</div>
                <div class="kpi-label">${esc(k.label)}</div>
            </div>`).join("")}
    </div>`;

const table = (headers: string[], rows: string[][], total?: string[], leftCols: number[] = []) => `
    <table>
        <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>
            ${rows.map((cells) => `<tr>${cells.map((c, i) => `<td style="${leftCols.includes(i) ? "text-align: left; font-weight: bold;" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")}
            ${total ? `<tr style="background-color: #ecfdf5;">${total.map((c) => `<td style="font-weight: 900; color: #111827;">${esc(c)}</td>`).join("")}</tr>` : ""}
        </tbody>
    </table>`;

/** Money summary as a PDF page. */
export async function exportMoneySummaryPDF(s: MoneySummary, title: string, returnOptions = false, subtitle?: string): Promise<any> {
    const htmlContent = `
        ${kpis(summaryMetrics(s).map((m) => ({ label: m.Metric, value: m.Value })))}
        ${table(MONEY_HEADERS, s.rows.map(rowCells), s.rows.length > 0 ? totalCells(s) : undefined, [1])}
    `;
    const options: PDFExportOptions = { title, subtitle, htmlContent };
    if (returnOptions) return options;
    return await generatePDF(options, title, false);
}

const overviewCells = (o: MoneySummaryOfficer) => [
    o.officerName,
    String(o.totals.farmersOwing),
    money(o.totals.toCollect),
    money(o.totals.advance),
    money(o.totals.balance),
];

const overviewTotal = (officers: MoneySummaryOfficer[]) => {
    const sum = (f: (o: MoneySummaryOfficer) => number) => officers.reduce((a, o) => a + (Number(f(o)) || 0), 0);
    return ["TOTAL", String(sum((o) => o.totals.farmersOwing)), money(sum((o) => o.totals.toCollect)), money(sum((o) => o.totals.advance)), money(sum((o) => o.totals.balance))];
};

const overviewMetrics = (officers: MoneySummaryOfficer[]) => {
    const t = overviewTotal(officers);
    return [
        { Metric: "Officers", Value: String(officers.length) },
        { Metric: "Farmers owing", Value: t[1] },
        { Metric: "To collect", Value: t[2] },
        { Metric: "Advance", Value: t[3] },
    ];
};

/** Manager "All officers" overview: one row per officer. */
export async function exportMoneyOverviewExcel(officers: MoneySummaryOfficer[], title: string, returnOptions = false, subtitle?: string): Promise<any> {
    const rawDataTable = officers.map((o) => toObj(OVERVIEW_HEADERS, overviewCells(o)));
    if (officers.length > 0) rawDataTable.push(toObj(OVERVIEW_HEADERS, overviewTotal(officers)));
    const options: ExcelExportOptions = { title, subtitle, summaryData: overviewMetrics(officers), rawHeaders: OVERVIEW_HEADERS, rawDataTable };
    if (returnOptions) return options;
    return await generateExcel(options);
}

export async function exportMoneyOverviewPDF(officers: MoneySummaryOfficer[], title: string, returnOptions = false, subtitle?: string): Promise<any> {
    const htmlContent = `
        ${kpis(overviewMetrics(officers).map((m) => ({ label: m.Metric, value: m.Value })))}
        ${table(OVERVIEW_HEADERS, officers.map(overviewCells), officers.length > 0 ? overviewTotal(officers) : undefined, [0])}
    `;
    const options: PDFExportOptions = { title, subtitle, htmlContent };
    if (returnOptions) return options;
    return await generatePDF(options, title, false);
}
