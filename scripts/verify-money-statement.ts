import assert from "node:assert/strict";
import XLSX from "xlsx-js-style";
import { buildStatementSheet } from "../lib/money/statement-sheet";

const ws = buildStatementSheet({
    farmer: { code: "8417407", name: "Akhlas uddin", location: "Churkhai" },
    preparedBy: "Nafi-Ul-Habib", printedOn: new Date(2027, 1, 3),
    from: new Date(2026, 11, 1), to: new Date(2027, 0, 31),
    opening: 0,
    rows: [
        { date: new Date(2027, 0, 3), type: "Invoice", orderNo: "SO-1", description: "Broiler sale", bankCode: null, fromBankCode: null, kg: 1250, amount: 100000, balance: 100000 },
        { date: new Date(2027, 0, 3), type: "Receipt", orderNo: null, description: null, bankCode: "DBBL", fromBankCode: "BRAC", kg: null, amount: -100000, balance: 0 },
    ],
    totalKg: 1250, closing: 0,
});
const cell = (a: string) => (ws[a] ? ws[a].v : "");
assert.equal(cell("A1"), "客户对账单 Customer Statement");
assert.equal(cell("A2"), "Customer: 8417407 Akhlas uddin, Churkhai");
assert.equal(cell("E2"), "Period: 01/12/2026 – 31/01/2027");
assert.equal(cell("A3"), "Prepared by: Nafi-Ul-Habib");
assert.equal(cell("E3"), "Date: 03/02/2027");
assert.deepEqual(["A5", "B5", "C5", "D5", "E5", "F5", "G5"].map(cell), ["Date", "Type", "Order no", "Description", "Quantity (kg)", "Amount", "Balance"]);
assert.deepEqual(["A6", "B6", "D6", "F6", "G6"].map(cell), ["01/12/2026", "期初 Opening", "Opening balance", 0, 0]);
assert.deepEqual(["A7", "B7", "C7", "D7", "E7", "F7", "G7"].map(cell), ["03/01/2027", "Invoice", "SO-1", "Broiler sale", 1250, 100000, 100000]);
assert.deepEqual(["B8", "D8", "E8", "F8"].map(cell), ["Receipt", "Dutch-Brac", "", -100000]);
assert.equal(cell("D9"), "Total");
assert.equal(cell("E9"), 1250);
assert.equal(cell("G9"), 0);
assert.equal(cell("A11"), "Record");
assert.equal(cell("A12"), "Company reconciliation");
assert.equal(cell("E12"), "Customer reconciliation record");
assert.equal(cell("A15"), "Contact Number");
assert.equal(cell("E15"), "Date of reconciliation");
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Statement");
const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
assert.ok(buf.byteLength > 1000);
const back = XLSX.read(buf, { type: "array", cellStyles: true }).Sheets["Statement"];
assert.ok(back["E8"], "blank cell E8 must be written");
console.log("verify-money-statement: ok");
