// Run from repo root: tsx lib/money/check.ts
import assert from "node:assert/strict";
import { takaShort } from "./format";
import { entryMessage } from "./message";

const base = { date: new Date(2026, 11, 28), farmerCode: "3014102", accountName: "MOTIN FARM", amount: 200000, bankCharge: null, bankCode: "DBBL", fromBankCode: null, bankNote: null, branchName: null };
assert.ok(entryMessage({ ...base, purpose: "deposit" }).endsWith("Purpose : Broiler Sale."));
assert.ok(entryMessage({ ...base, purpose: "security_money" }).endsWith("Purpose : Security money."));

assert.equal(takaShort(739378), "৳7.39L");
assert.equal(takaShort(-244058), "৳2.44L");
assert.equal(takaShort(100000), "৳1L");
assert.equal(takaShort(87856), "৳87.9K");
assert.equal(takaShort(1000), "৳1K");
assert.equal(takaShort(950), "৳950");
assert.equal(takaShort(0), "৳0");
console.log("money helpers checks passed");
