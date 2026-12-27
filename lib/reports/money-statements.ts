import { ddmmyyyy } from "@/lib/money/format";
import { buildStatementSheet } from "@/lib/money/statement-sheet";
import XLSX from "xlsx-js-style";
import type { FarmerStatement } from "./types";
import { uniqueSheetName } from "./weekly-bundle";

const thin = { style: "thin", color: { rgb: "000000" } };
const grid = { top: thin, bottom: thin, left: thin, right: thin };
const font = (extra: object = {}) => ({ name: "Arial", sz: 10, color: { rgb: "000000" }, ...extra });
const center = { horizontal: "center", vertical: "center" };
const leftAl = { horizontal: "left", vertical: "center" };
const rightAl = { horizontal: "right", vertical: "center" };
const MONEY = "#,##0.00";

const sheetNameOf = (s: FarmerStatement) => (s.farmer.code ? `${s.farmer.code} ${s.farmer.name}` : s.farmer.name);

/**
 * Index sheet: period line, then Code · Farmer · Location · Closing balance · Status
 * (Officer first when `withOfficer`), thin borders, totals (To collect, Advance).
 */
export function buildMoneyIndexSheet(list: FarmerStatement[], from: Date, to: Date, withOfficer: boolean) {
    const heads = [...(withOfficer ? ["Officer"] : []), "Code", "Farmer", "Location", "Closing balance", "Status"];
    const n = heads.length;
    const moneyCol = n - 2;
    const toCollect = list.reduce((a, s) => a + (s.status === "Owes" ? Number(s.closing) || 0 : 0), 0);
    const advance = list.reduce((a, s) => a + (s.status === "Advance" ? Math.abs(Number(s.closing) || 0) : 0), 0);
    const pad = (cells: (string | number)[]) => [...cells, ...new Array(Math.max(0, n - cells.length)).fill("")];

    const aoa: (string | number)[][] = [
        pad(["Money info — all farmers"]),
        pad([`Period: ${ddmmyyyy(from)} - ${ddmmyyyy(to)}`]),
        heads,
        ...list.map((s) => [
            ...(withOfficer ? [s.officerName || ""] : []),
            s.farmer.code || "",
            s.farmer.name,
            s.farmer.location || "",
            Number(s.closing) || 0,
            s.status,
        ]),
    ];
    const totalsStart = aoa.length;
    // Label merged across the columns before Closing balance; value under Closing balance.
    const total = (t: string, v: number) => pad([t, ...new Array(moneyCol - 1).fill(""), v]);
    aoa.push(total("Farmers", list.length));
    aoa.push(total("To collect", toCollect));
    aoa.push(total("Advance", advance));
    const last = aoa.length - 1;

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const style = (r: number, c: number, s: object) => {
        const a = XLSX.utils.encode_cell({ r, c });
        if (ws[a]) ws[a].s = s; else ws[a] = { t: "s", v: "", s };
    };
    style(0, 0, { font: font({ sz: 14, bold: true }), alignment: center });
    style(1, 0, { font: font({ bold: true }), alignment: center });
    for (let c = 0; c < n; c++) style(2, c, { font: font({ bold: true }), alignment: center, border: grid, fill: { fgColor: { rgb: "E5E7EB" } } });
    for (let r = 3; r < totalsStart; r++) {
        for (let c = 0; c < n; c++) {
            const s: any = { font: font(), border: grid, alignment: c === n - 1 ? center : leftAl };
            if (c === moneyCol) { s.alignment = rightAl; s.numFmt = MONEY; }
            style(r, c, s);
        }
    }
    for (let r = totalsStart; r <= last; r++) {
        for (let c = 0; c < n; c++) {
            const s: any = { font: font({ bold: true }), border: grid, alignment: c === 0 ? rightAl : leftAl };
            if (c === moneyCol) { s.alignment = rightAl; s.numFmt = r === totalsStart ? "0" : MONEY; }
            style(r, c, s);
        }
    }
    ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: n - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: n - 1 } },
        ...[0, 1, 2].map((k) => ({ s: { r: totalsStart + k, c: 0 }, e: { r: totalsStart + k, c: moneyCol - 1 } })),
    ];
    const longest = (f: (s: FarmerStatement) => string, min: number) => Math.min(40, Math.max(min, ...list.map((s) => f(s).length + 2)));
    ws["!cols"] = [
        ...(withOfficer ? [{ wch: longest((s) => s.officerName || "", 14) }] : []),
        { wch: 10 },
        { wch: longest((s) => s.farmer.name, 18) },
        { wch: longest((s) => s.farmer.location || "", 14) },
        { wch: 16 },
        { wch: 10 },
    ];
    ws["!rows"] = [{ hpt: 22 }];
    return ws;
}

/** Index sheet, then one company-layout statement sheet per farmer (same builder as the farmer page). */
export function buildMoneyStatementsWorkbook(list: FarmerStatement[], from: Date, to: Date, withOfficer: boolean) {
    const wb = XLSX.utils.book_new();
    const used = new Set<string>(["index"]);
    XLSX.utils.book_append_sheet(wb, buildMoneyIndexSheet(list, from, to, withOfficer), "Index");
    const printedOn = new Date();
    for (const s of list) {
        const ws = buildStatementSheet({
            farmer: s.farmer,
            preparedBy: s.officerName || "",
            printedOn,
            from: new Date(s.from ?? from),
            to: new Date(s.to ?? to),
            opening: Number(s.opening) || 0,
            rows: s.rows.map((r) => ({ ...r, date: new Date(r.date) })),
            totalKg: Number(s.totalKg) || 0,
            closing: Number(s.closing) || 0,
        });
        XLSX.utils.book_append_sheet(wb, ws, uniqueSheetName(sheetNameOf(s), used));
    }
    return wb;
}
