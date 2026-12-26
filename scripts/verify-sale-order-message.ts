import assert from "node:assert/strict";
import { saleOrderMessage } from "../lib/sale-order-message";

const text = saleOrderMessage({
    dateStr: "26/12/2026",
    branchName: "Bhaluka",
    items: [
        { farmer: { name: "Akhlas uddin", location: "Churkhai", mobile: "01712345678" }, totalWeight: 2500, totalDoc: 1300, avgWeight: 1.92, age: 32 },
        { farmer: { name: "Shimul", location: null, mobile: null }, totalWeight: 1000, totalDoc: 500, avgWeight: null, age: 0 },
    ],
});
assert.match(text, /Avg: 1\.92kg \(\+-\)/);
assert.match(text, /Total: 2500 kg\.\n/, "per-farm total weight has no (+-)");
assert.match(text, /Total Weight: 3500 kg/);
assert.doesNotMatch(text, /Total Weight: 3500 kg \(\+-\)/);
assert.equal((text.match(/\(\+-\)/g) ?? []).length, 1, "only farms with an average get (+-)");
assert.match(text, /Mobile:  \+880 1712345678/);
console.log("verify-sale-order-message: ok");
