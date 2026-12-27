import assert from "node:assert/strict";
import { BANKS, POPULAR_BANK_CODES, bankByCode, searchBanks, statementDescription, messageBankLine } from "../lib/money/banks";

assert.ok(BANKS.length >= 55, "about 61 scheduled banks");
assert.equal(new Set(BANKS.map((b) => b.code)).size, BANKS.length, "codes unique");
assert.deepEqual(POPULAR_BANK_CODES, ["DBBL", "BRAC", "IBBL", "SONALI", "CITY", "PUBALI", "BKB"]);
for (const c of POPULAR_BANK_CODES) assert.ok(bankByCode(c), c);
assert.equal(bankByCode("DBBL")!.short, "Dutch");
assert.equal(bankByCode("BRAC")!.short, "Brac");

// search: popular first, then A–Z, matches name, code or short
const s = searchBanks("");
assert.deepEqual(s.popular.map((b) => b.code), POPULAR_BANK_CODES);
assert.ok(s.all.length === BANKS.length - POPULAR_BANK_CODES.length);
assert.ok(s.all.every((b, i, a) => i === 0 || a[i - 1].name.localeCompare(b.name) <= 0));
assert.ok(searchBanks("dutch").popular.some((b) => b.code === "DBBL"));
assert.ok(searchBanks("islami").popular.concat(searchBanks("islami").all).length >= 2);

// statement description and message line
assert.equal(statementDescription("DBBL", null), "Dutch");
assert.equal(statementDescription("DBBL", "BRAC"), "Dutch-Brac");
assert.equal(messageBankLine("DBBL", null, null), "DBBL");
assert.equal(messageBankLine("DBBL", "BRAC", "NPSB"), "DBBL (NPSB from BRAC Bank)");
assert.equal(messageBankLine("UNKNOWN", null, null), "UNKNOWN");
console.log("verify-money-banks: ok");
