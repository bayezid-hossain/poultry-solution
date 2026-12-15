import assert from "node:assert/strict";
import { colourGroups, recentColours, rememberColour, resetRecentColours, STANDARD_COLOURS } from "../lib/presentation/colours";

// theme first when nothing used yet; standard colours always offered (red included)
resetRecentColours();
let g = colourGroups(["#1f2937", "#FFFFFF"]);
assert.deepEqual(g.map((x) => x.name), ["Theme", "Standard"]);
assert.deepEqual(g[0].colours, ["#1F2937", "#FFFFFF"]);
assert.ok(g[1].colours.includes("#DC2626"));
assert.equal(g[1].colours.length, STANDARD_COLOURS.length);

// recent: newest first, no repeats, capped at 6
for (const c of ["#111111", "#222222", "#dc2626", "#111111"]) rememberColour(c);
assert.deepEqual(recentColours(), ["#111111", "#DC2626", "#222222"]);
for (const c of ["#A00000", "#B00000", "#C00000", "#D00000", "#E00000"]) rememberColour(c);
assert.equal(recentColours().length, 6);
assert.equal(recentColours()[0], "#E00000");

// each colour appears once: a recent red is not repeated under Standard, a recent theme colour not under Theme
resetRecentColours();
rememberColour("#DC2626");
rememberColour("#1F2937");
g = colourGroups(["#1F2937", "#FFFFFF"]);
assert.deepEqual(g.map((x) => x.name), ["Recent", "Theme", "Standard"]);
assert.deepEqual(g[0].colours, ["#1F2937", "#DC2626"]);
assert.deepEqual(g[1].colours, ["#FFFFFF"]);
assert.ok(!g[2].colours.includes("#DC2626"));
const all = g.flatMap((x) => x.colours);
assert.equal(new Set(all).size, all.length);

console.log("verify-presentation-colours: ok");
