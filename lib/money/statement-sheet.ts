import XLSX from "xlsx-js-style";
import { statementDescription } from "./banks";
import { ddmmyyyy } from "./format";

export type SheetRow = {
    date: Date; type: "Invoice" | "Receipt"; orderNo: string | null; description: string | null;
    bankCode: string | null; fromBankCode: string | null; kg: number | null; amount: number; balance: number;
};
export type StatementSheetInput = {
    farmer: { code: string | null; name: string; location: string | null };
    preparedBy: string; printedOn: Date; from: Date; to: Date;
    opening: number; rows: SheetRow[]; totalKg: number; closing: number;
};

const border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
const head = { font: { bold: true }, fill: { fgColor: { rgb: "D9E7D3" } }, border, alignment: { horizontal: "center" } };
const body = { border };
const num = { border, numFmt: "#,##0" };
// Whole kg -> "1,234" (a "#,##0.##" format would print "1,234."); fractional -> up to 2 decimals.
const kgFmt = (v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? "#,##0.0#" : "#,##0");

export function buildStatementSheet(i: StatementSheetInput) {
    const customer = [i.farmer.code, i.farmer.name].filter(Boolean).join(" ") + (i.farmer.location ? `, ${i.farmer.location}` : "");
    const aoa: (string | number | null)[][] = [
        ["客户对账单 Customer Statement"],
        [`Customer: ${customer}`, null, null, null, `Period: ${ddmmyyyy(i.from)} – ${ddmmyyyy(i.to)}`],
        [`Prepared by: ${i.preparedBy}`, null, null, null, `Date: ${ddmmyyyy(i.printedOn)}`],
        [],
        ["Date", "Type", "Order no", "Description", "Quantity (kg)", "Amount", "Balance"],
        [ddmmyyyy(i.from), "期初 Opening", null, "Opening balance", null, i.opening, i.opening],
        ...i.rows.map((r) => [
            ddmmyyyy(r.date), r.type, r.orderNo, r.type === "Receipt"
                ? statementDescription(r.bankCode ?? "", r.fromBankCode)
                : r.bankCode ? `Broiler sale (${statementDescription(r.bankCode, r.fromBankCode)})` : "Broiler sale",
            r.kg, r.amount, r.balance,
        ]),
        [null, null, null, "Total", i.totalKg, i.closing - i.opening, i.closing],
    ];
    const tableEnd = aoa.length;           // 1-based last table row
    aoa.push([]);
    aoa.push(["Record"]);
    const record: [string, string][] = [
        ["Company reconciliation", "Customer reconciliation record"],
        ["Check for the personnel", "Customer Signature/Stamp/Fingerprint"],
        ["New Hope Farms · Salesman signature", "Id number"],
        ["Contact Number", "Date of reconciliation"],
    ];
    for (const [l, r] of record) aoa.push([l, null, null, null, r]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // styles
    const style = (addr: string, s: object) => { if (ws[addr]) ws[addr].s = s; else ws[addr] = { t: "s", v: "", s }; };
    ws["A1"].s = { font: { bold: true, sz: 14 }, alignment: { horizontal: "center" } };
    for (let c = 0; c < 7; c++) style(XLSX.utils.encode_cell({ r: 4, c }), head);
    const cellStyle = (r: number, c: number) => {
        if (c === 4) return { border, numFmt: kgFmt(ws[XLSX.utils.encode_cell({ r, c })]?.v) };
        return c >= 5 ? num : body;
    };
    for (let r = 5; r < tableEnd; r++) for (let c = 0; c < 7; c++) style(XLSX.utils.encode_cell({ r, c }), cellStyle(r, c));
    for (let c = 0; c < 7; c++) { const a = XLSX.utils.encode_cell({ r: tableEnd - 1, c }); ws[a].s = { ...cellStyle(tableEnd - 1, c), font: { bold: true }, fill: head.fill }; }
    const recStart = tableEnd + 1;          // 0-based index of "Record" row
    style(XLSX.utils.encode_cell({ r: recStart, c: 0 }), head);
    for (let r = recStart + 1; r <= recStart + record.length; r++) for (let c = 0; c < 7; c++) style(XLSX.utils.encode_cell({ r, c }), body);

    ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } }, { s: { r: 1, c: 4 }, e: { r: 1, c: 6 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: 3 } }, { s: { r: 2, c: 4 }, e: { r: 2, c: 6 } },
        { s: { r: tableEnd - 1, c: 0 }, e: { r: tableEnd - 1, c: 2 } },
        { s: { r: recStart, c: 0 }, e: { r: recStart, c: 6 } },
        ...record.flatMap((_, k) => [
            { s: { r: recStart + 1 + k, c: 0 }, e: { r: recStart + 1 + k, c: 2 } },
            { s: { r: recStart + 1 + k, c: 4 }, e: { r: recStart + 1 + k, c: 6 } },
        ]),
    ];
    ws["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
    return ws;
}
