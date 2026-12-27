import XLSX from "xlsx-js-style";
import { statementDescription } from "./banks";

export type SheetRow = {
    date: Date; type: "Invoice" | "Receipt"; orderNo: string | null; description: string | null;
    bankCode: string | null; fromBankCode: string | null; kg: number | null; amount: number; balance: number;
};
export type StatementSheetInput = {
    farmer: { code: string | null; name: string; location: string | null };
    preparedBy: string; printedOn: Date; from: Date; to: Date;
    opening: number; rows: SheetRow[]; totalKg: number; closing: number;
};

/** Company sample uses M/D/YYYY without padding, e.g. 11/7/2026. Dates are Asia/Dhaka calendar days. */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
export function mdy(d: Date) {
    const t = new Date(d.getTime() + DHAKA_OFFSET_MS);
    return `${t.getUTCMonth() + 1}/${t.getUTCDate()}/${t.getUTCFullYear()}`;
}

const FONT = "Arial";
const f = (extra: object = {}) => ({ name: FONT, sz: 10, ...extra });
const thin = { style: "thin", color: { rgb: "000000" } };
const grid = { top: thin, bottom: thin, left: thin, right: thin };
const center = { horizontal: "center", vertical: "center" };
const right = { horizontal: "right", vertical: "center" };
const left = { horizontal: "left", vertical: "center" };

const MONEY = "#,##0.00";
// Whole kg -> "2030"; fractional -> up to 2 decimals. Never a trailing dot.
const kgFmt = (v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? "0.0#" : "0");

/** Invoice/receipt description, as officers write it on the company statement. */
export function rowDescription(r: Pick<SheetRow, "type" | "bankCode" | "fromBankCode">) {
    const bank = r.bankCode ? statementDescription(r.bankCode, r.fromBankCode) : "";
    if (r.type === "Receipt") return bank;
    return bank ? `Broiler sale (${bank})` : "Broiler sale";
}

const RECORD: [string, string][] = [
    ["Company reconciliation", "Customer reconciliation record :"],
    ["Check for the", "After the statement of account by check.By the      year    month"],
    ["Check for personnel", "Check for personnel signature:"],
    ["New Hope Farms", "Customer Signature/Stamp/Fingerprin: (Company Stamp):"],
    ["Salesman signature:", "Id number:"],
    ["Contact Number:", "Contact Number:"],
    ["Date of reconciliation:", ""],
];

/**
 * Builds the 客户对账单 sheet in the company's exact layout:
 * title, 3 header lines, Chinese column heads, 期初 opening row, one row per invoice/receipt,
 * closing balance on its own row, then the Record block.
 */
export function buildStatementSheet(i: StatementSheetInput) {
    const customer = [i.farmer.code, i.farmer.name].filter(Boolean).join(" ") + (i.farmer.location ? `(${i.farmer.location})` : "");
    const aoa: (string | number | null)[][] = [
        ["客户对账单"],
        ["客户名称:", customer],
        ["对账日期从:", mdy(i.from), mdy(i.to)],
        ["编制人:", i.preparedBy, mdy(i.printedOn)],
        ["日期", "类型", "订单号", "项目说明", "数量(kg)", "金额(元)", "余额(元)"],
        [null, "期初", null, null, null, null, i.opening],
        ...i.rows.map((r) => [mdy(r.date), r.type, r.orderNo, rowDescription(r), r.kg, r.amount, r.balance]),
        [null, null, null, null, null, null, i.closing],
    ];
    const HEAD = 4;                         // 0-based column-head row
    const firstData = HEAD + 1;             // 期初 row
    const closingRow = aoa.length - 1;
    const recStart = aoa.length;            // first Record row
    RECORD.forEach(([l, r], k) => aoa.push([k === 0 ? "Record:" : null, l, null, r]));
    const recEnd = aoa.length - 1;

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const at = (r: number, c: number) => XLSX.utils.encode_cell({ r, c });
    const style = (r: number, c: number, s: object) => {
        const a = at(r, c);
        if (ws[a]) ws[a].s = s;
        else ws[a] = { t: "s", v: "", s };
    };

    // Title + header lines
    style(0, 0, { font: f({ sz: 16, bold: true }), alignment: center });
    for (let r = 1; r <= 3; r++) {
        style(r, 0, { font: f({ bold: true }), alignment: right });
        for (let c = 1; c <= 3; c++) style(r, c, { font: f({ bold: true }), alignment: left });
    }

    // Column heads
    for (let c = 0; c < 7; c++) style(HEAD, c, { font: f({ bold: true }), alignment: center, border: grid });

    // Table body (期初 .. closing)
    for (let r = firstData; r <= closingRow; r++) {
        for (let c = 0; c < 7; c++) {
            const v = ws[at(r, c)]?.v;
            const s: any = { font: f(), border: grid, alignment: center };
            if (c === 0) s.alignment = right;
            if (c === 4) { s.alignment = right; s.numFmt = kgFmt(v); }
            if (c >= 5) { s.alignment = right; s.numFmt = MONEY; }
            style(r, c, s);
        }
    }

    // Record block
    for (let r = recStart; r <= recEnd; r++) {
        style(r, 0, { font: f({ sz: 14, bold: true }), alignment: { horizontal: "left", vertical: "top" }, border: grid });
        const k = r - recStart;
        for (let c = 1; c <= 2; c++) style(r, c, { font: f({ sz: 12, bold: true }), alignment: left, border: grid });
        for (let c = 3; c <= 6; c++) style(r, c, { font: f({ sz: 12, bold: true }), alignment: k === 1 ? center : left, border: grid });
    }

    ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        { s: { r: 1, c: 1 }, e: { r: 1, c: 6 } },
        { s: { r: recStart, c: 0 }, e: { r: recEnd, c: 0 } },
        ...RECORD.flatMap((_, k) => [
            { s: { r: recStart + k, c: 1 }, e: { r: recStart + k, c: 2 } },
            { s: { r: recStart + k, c: 3 }, e: { r: recStart + k, c: 6 } },
        ]),
    ];
    ws["!cols"] = [{ wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 30 }, { wch: 11 }, { wch: 14 }, { wch: 14 }];
    ws["!rows"] = [{ hpt: 24 }];
    return ws;
}
