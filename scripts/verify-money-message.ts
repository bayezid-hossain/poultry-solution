import assert from "node:assert/strict";
import { taka, ddmmyyyy } from "../lib/money/format";
import { entryMessage } from "../lib/money/message";

assert.equal(taka(100000), "100,000");
assert.equal(taka(1234567.5), "1,234,567.5");
assert.equal(ddmmyyyy(new Date(2026, 11, 26)), "26/12/2026");

const msg = entryMessage({
    date: new Date(2026, 11, 26), farmerCode: "8417407", accountName: "Akhlas uddin", amount: 100000,
    bankCharge: null, bankCode: "DBBL", fromBankCode: null, bankNote: null, branchName: null, purpose: "broiler_sale",
});
assert.equal(msg, [
    "Date : 26/12/2026",
    "Farmer's Code : 8417407",
    "Account Name : Akhlas uddin",
    "Amount : 100,000 tk",
    "Bank Charge : ",
    "Bank Name : DBBL",
    "Branch Name: ",
    "Purpose : Broiler sale.",
].join("\n"));

const msg2 = entryMessage({
    date: new Date(2027, 0, 3), farmerCode: null, accountName: "Rahim", amount: 5000,
    bankCharge: 25, bankCode: "DBBL", fromBankCode: "BRAC", bankNote: "NPSB", branchName: "Mymensingh", purpose: "security_money",
});
assert.ok(msg2.includes("Farmer's Code : \n"));
assert.ok(msg2.includes("Bank Charge : 25\n"));
assert.ok(msg2.includes("Bank Name : DBBL (NPSB from BRAC Bank)\n"));
assert.ok(msg2.includes("Branch Name: Mymensingh\n"));
assert.ok(msg2.endsWith("Purpose : Security money."));
console.log("verify-money-message: ok");
