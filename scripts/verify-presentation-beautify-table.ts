// Beautify of report tables: the "styled" table look (table-look.ts) and KPI cards (beautify-table.ts), on slides
// built by the real generators.
// Run: npx tsx scripts/verify-presentation-beautify-table.ts
// Look at the export: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1 -Path tmp/beautify-table.pptx -ExpectFile tmp/beautify-table-expect.json -Basic
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { kpiNumber, kpiStrip, KPI_SLOT, pickKpis, styleTables, tableBeautifyOptions } from "../lib/presentation/beautify-table";
import { applyChartData, cellNumber } from "../lib/presentation/chart-link";
import * as G from "../lib/presentation/generators";
import { LOGO_URI, tableSlides } from "../lib/presentation/layouts";
import { duplicateSlide, newDeck, SLIDE_H, SLIDE_W, type ChartElement, type Rect, type Slide, type TableElement } from "../lib/presentation/model";
import { buildPptxBase64 } from "../lib/presentation/pptx";
import { deleteRowT, insertRowT, mergesOrUndefined } from "../lib/presentation/table-merge";
import { headerRole, isNotMetric, isTotalLabel, tableLook, tableShape, valueSense } from "../lib/presentation/table-look";
import { getTheme, listThemes, restyleDeck, roleColor } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const inside = (e: Rect) => e.x >= 0 && e.y >= 0 && e.x + e.w <= SLIDE_W && e.y + e.h <= SLIDE_H;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const tableOf = (s: Slide) => s.elements.find((e): e is TableElement => e.kind === "table")!;
const chartOf = (s: Slide) => s.elements.find((e): e is ChartElement => e.kind === "chart");
const logoOf = (s: Slide) => s.elements.find((e) => e.kind === "image" && e.uri === LOGO_URI);
const titleOf = (s: Slide) => s.elements.find((e) => e.slot === "title");

// ---------------------------------------------------------------- fixtures (real generator output)
const month = (m: number, o: Partial<{ chicksIn: number; chicksSold: number; fcr: number; survivalRate: number; epi: number; feedConsumption: number; averagePrice: number }>) => ({
    monthNumber: m, chicksIn: 0, chicksSold: 0, averageAge: 32, totalBirdWeight: 52000, feedConsumption: 0, survivalRate: 95, epi: 300, fcr: 1.5, averagePrice: 150, ...o,
});
const annual = { monthlyData: [
    month(0, { chicksIn: 21500, chicksSold: 20400, fcr: 1.56, survivalRate: 94.2, epi: 310, feedConsumption: 1240, averagePrice: 148.5 }),
    month(1, { chicksIn: 18000, chicksSold: 17350, fcr: 1.48, survivalRate: 96.1, epi: 335, feedConsumption: 1010, averagePrice: 152 }),
    month(2, { chicksIn: 24300, chicksSold: 22800, fcr: 1.62, survivalRate: 92.8, epi: 288, feedConsumption: 1390, averagePrice: 139 }),
    month(3, { chicksIn: 19800, chicksSold: 19100, fcr: 1.51, survivalRate: 95.4, epi: 322, feedConsumption: 1120, averagePrice: 160 }),
    month(4, { chicksIn: 22600, chicksSold: 21700, fcr: 1.53, survivalRate: 95, epi: 318, feedConsumption: 1275, averagePrice: 155.25 }),
] };
const feedExtras = { feedSalesByMonth: [{ month: 1, bags: 1240, tons: 62 }, { month: 2, bags: 1010, tons: 50.5 }, { month: 3, bags: 1390, tons: 69.5 }, { month: 4, bags: 1120, tons: 56 }, { month: 5, bags: 1275, tons: 63.75 }] };
const feed = G.feedByMonth(annual, theme, feedExtras);
const fcr = G.fcrByMonth(annual, theme);
const doc = G.docPlacementByMonth(annual, { "2026-01": 20000, "2026-02": 20000, "2026-03": 22000, "2026-04": 22000, "2026-05": 22000 }, theme, 2026);
const perf = G.annualPerformance(annual, theme)[0];
const running = G.runningStock({ items: [
    { farmerId: "a", farmerName: "Maimuna Poultry", doc: 2000, age: 12, farmerMainStock: 40 },
    { farmerId: "a", farmerName: "Maimuna Poultry", doc: 1500, age: 25, farmerMainStock: 40 },
    { farmerId: "b", farmerName: "Rahim Farm", doc: 1200, age: 18, farmerMainStock: 22.5 },
    { farmerId: "c", farmerName: "Karim Agro", doc: 3000, age: 30, farmerMainStock: 61 },
    { farmerId: "d", farmerName: "Sumi Farm", doc: 800, age: 7, farmerMainStock: 9 },
] }, theme)[0];
const additions = G.additions({ items: [] }, "2026-05", theme, { additions: [
    { month: 1, farmers: [{ name: "Rahim Farm", capacity: 1200 }, { name: "Sumi Farm", capacity: 800 }] },
    { month: 3, farmers: [{ name: "Karim Agro", capacity: 3000 }] },
    { month: 4, farmers: [{ name: "Nodi Poultry", capacity: 1500 }] },
] })[0];
const target = G.targetVsAchievement({ placed: 18000, target: 20000 }, theme);
const production = G.productionRecord([
    { farmerName: "Rahim Farm", doc: 1200, survivalRate: 95.5, averageWeight: 1.82, fcr: 1.49, epi: 330, age: 31 },
    { farmerName: "Karim Agro", doc: 3000, survivalRate: 92.1, averageWeight: 1.7, fcr: 1.63, epi: 284, age: 33 },
    { farmerName: "Sumi Farm", doc: 800, survivalRate: 97.25, averageWeight: 1.9, fcr: 1.45, epi: 352, age: 30 },
    { farmerName: "Nodi Poultry", doc: 1500, survivalRate: 94, averageWeight: 1.75, fcr: 1.55, epi: 309, age: 32 },
], theme)[0];
const bangla = tableSlides({ title: "খাদ্য বিক্রি", rows: [["এলাকা", "বস্তা", "টন"], ["ভালুকা", "120", "6"], ["ত্রিশাল", "80", "4"], ["গফরগাঁও", "95", "4.75"], ["মোট", "295", "14.75"]], headerRow: true }, theme)[0];

// ---------------------------------------------------------------- value sense, total labels
assert.equal(valueSense("FCR"), "lower");
assert.equal(valueSense("Mortality %"), "lower");
assert.equal(valueSense("Feed cost"), "lower");
assert.equal(valueSense("Survival %"), "higher");
assert.equal(valueSense("Surv. %"), "higher");
assert.equal(valueSense("EPI"), "higher");
assert.equal(valueSense("Avg Wt (kg)"), "higher");
assert.equal(valueSense("Chicks In"), "neutral");
assert.equal(valueSense("Ton"), "neutral");
for (const t of ["Total", "Grand total", "TOTAL", "মোট", "সর্বমোট"]) assert.ok(isTotalLabel(t), t);
for (const t of ["Totally", "Farm total stock", ""]) assert.ok(!isTotalLabel(t), t);

// ---------------------------------------------------------------- styled look: header, bands, rules
function checkLook(s: Slide, label: string) {
    const t = tableOf(styleTables(s));
    assert.equal(t.look, "styled", label);
    for (const th of listThemes()) {
        const look = tableLook(t, th);
        const head = look.get("0,0")!;
        assert.equal(head.fill, roleColor(th, headerRole(th)), `${label}/${th.id}: header fill is the accent role`);
        assert.equal(head.color, th.onAccent, `${label}/${th.id}: header text onAccent`);
        assert.ok(head.bold, label);
        // bands: plain body rows alternate tableRow / tableStripe
        const shape = tableShape(t);
        const ext = new Set(shape.extremes.map((x) => `${x.r},${x.c}`));
        for (const [key, lk] of look) {
            const [r, c] = key.split(",").map(Number);
            if (r === 0 || ext.has(key) || r === shape.totalRow || c === shape.totalCol) continue;
            assert.equal(lk.fill, r % 2 === 0 ? th.tableStripe : th.tableRow, `${label}/${th.id}: band at ${key}`);
        }
    }
}
for (const [s, l] of [[feed, "feed"], [fcr, "fcr"], [perf, "perf"], [running, "running"], [additions, "additions"], [production, "production"], [bangla, "bangla"]] as const) checkLook(s, l);

// ---------------------------------------------------------------- highlights
const extremesOf = (t: TableElement) => Object.fromEntries(tableShape(t).extremes.map((x) => [`${t.rows[x.r][x.c]}@${x.r},${x.c}`, x.kind]));
// FCR: lower is better, compared along the series row; best 1.48 (Feb), worst 1.62 (Mar)
{
    const t = tableOf(fcr);
    const sh = tableShape(t);
    assert.ok(sh.series);
    assert.deepEqual(sh.extremes.map((x) => [t.rows[x.r][x.c], x.kind]).sort(), [["1.48", "best"], ["1.62", "worst"]]);
    const look = tableLook(t, theme);
    const best = sh.extremes.find((x) => x.kind === "best")!;
    assert.equal(look.get(`${best.r},${best.c}`)!.extreme, "best");
    assert.ok(look.get(`${best.r},${best.c}`)!.bold);
}
// Feed sale: neutral (highest / lowest), the Total column is not compared and is bold on a tint
{
    const t = tableOf(feed);
    const sh = tableShape(t);
    assert.equal(sh.totalCol, t.rows[0].length - 1);
    assert.deepEqual(Object.values(extremesOf(t)).sort(), ["high", "low"]);
    assert.ok(!sh.extremes.some((x) => x.c === sh.totalCol), "total column is not an extreme");
    const look = tableLook(t, theme);
    assert.ok(look.get(`1,${sh.totalCol}`)!.bold, "total column bold");
    assert.notEqual(look.get(`1,${sh.totalCol}`)!.fill, theme.tableRow);
}
// DOC placement: the Target row is never highlighted
{
    const t = tableOf(doc);
    assert.ok(tableShape(t).extremes.every((x) => !/target/i.test(t.rows[x.r][0])));
    assert.ok(tableShape(t).extremes.length >= 2);
}
// Annual performance: per column; FCR / survival / EPI by their meaning, Chicks In neutral, Month column not compared
{
    const t = tableOf(perf);
    const sh = tableShape(t);
    assert.ok(!sh.series && sh.labelCol);
    const col = (h: string) => t.rows[0].indexOf(h);
    const at = (c: number, v: string) => sh.extremes.find((x) => x.c === c && t.rows[x.r][c] === v)?.kind;
    assert.equal(at(col("FCR"), "1.48"), "best");
    assert.equal(at(col("FCR"), "1.62"), "worst");
    assert.equal(at(col("Survival %"), "96.10"), "best");
    assert.equal(at(col("Survival %"), "92.80"), "worst");
    assert.equal(at(col("EPI"), "335"), "best");
    assert.equal(at(col("Chicks In"), "24300"), "high");
    assert.equal(at(col("Chicks In"), "18000"), "low");
    assert.ok(!sh.extremes.some((x) => x.c === 0));
    const look = tableLook(t, theme);
    assert.equal(look.get("1,0")!.align, "left", "label column left-aligned");
    assert.ok(look.get("1,0")!.bold);
}
// Production record: "95.50%" strings read as numbers; FCR lowest is best
{
    const t = tableOf(production);
    const sh = tableShape(t);
    const col = (h: string) => t.rows[0].indexOf(h);
    assert.equal(sh.extremes.find((x) => x.c === col("Surv. %") && x.kind === "best") && t.rows[sh.extremes.find((x) => x.c === col("Surv. %") && x.kind === "best")!.r][col("Surv. %")], "97.25%");
    assert.equal(t.rows[sh.extremes.find((x) => x.c === col("FCR") && x.kind === "best")!.r][col("FCR")], "1.45");
    // light theme: soft fill + dark text; dark theme: deep fill + light text (both readable)
    const best = sh.extremes.find((x) => x.c === col("FCR") && x.kind === "best")!;
    const light = tableLook(t, theme).get(`${best.r},${best.c}`)!, dark = tableLook(t, getTheme("dark")).get(`${best.r},${best.c}`)!;
    assert.notEqual(light.fill, dark.fill);
}
// Running stock: merged farmer / main stock cells; a merge counts once and covered cells are never highlighted
{
    const t = tableOf(running);
    assert.ok((t.merges ?? []).length >= 2, "fixture has merges");
    const sh = tableShape(t);
    for (const x of sh.extremes) assert.notEqual(t.rows[x.r][x.c], "", "no covered cell highlighted");
    const look = tableLook(t, theme);
    // covered cells are not drawn
    for (const m of t.merges!) for (let i = m.r + 1; i < m.r + m.rowSpan; i++) assert.ok(!look.has(`${i},${m.c}`));
    assert.equal(look.size, t.rows.length * t.rows[0].length - t.merges!.reduce((n, m) => n + m.rowSpan * m.colSpan - 1, 0));
    // a farmer list: DOC, Age and stock bags have no known direction and are not over time: nothing marked
    assert.deepEqual(sh.extremes, [], "running stock: no highest / lowest marks (Age, DOC, bags)");
}
// Which numbers are performance metrics (never age, days, dates, years, house numbers, ids)
for (const h of ["Age", "Age (days)", "Avg Age", "Days Empty", "Day", "Date", "Year", "House No.", "Shed", "Capacity", "SL", "SL No.", "ID", "Phone", "Mobile No", "বয়স", "তারিখ"]) assert.ok(isNotMetric(h), `${h}: not a metric`);
for (const h of ["FCR", "DOC", "Visit Days", "Chicks In", "Main Stock (bags)", "Average", "Survival %", "Feed (Ton)", "Mortality", "Price"]) assert.ok(!isNotMetric(h), `${h}: a metric`);
{
    // annual performance (month rows): Age (days) never marked, Chicks In (over time) is
    const t = tableOf(perf);
    const age = t.rows[0].indexOf("Age (days)");
    assert.ok(age > 0 && !tableShape(t).extremes.some((x) => x.c === age), "month-by-month: Age not marked");
    // production record (farmer list): FCR / survival / EPI / weight marked, DOC and Age not
    const p = tableOf(production);
    const marked = new Set(tableShape(p).extremes.map((x) => p.rows[0][x.c]));
    assert.deepEqual([...marked].sort(), ["Avg Wt (kg)", "EPI", "FCR", "Surv. %"]);
    // a list by area with no direction (bags, tons): no marks; a series table over months: marked
    assert.deepEqual(tableShape(tableOf(bangla)).extremes, []);
    assert.ok(tableShape({ rows: [["", "Jan", "Feb", "Mar"], ["Bags", "10", "30", "20"]], headerRow: true }).extremes.length === 2, "unlinked series over months: marked");
    assert.deepEqual(tableShape({ rows: [["", "Rahim", "Karim", "Sumi"], ["Bags", "10", "30", "20"]], headerRow: true }).extremes, [], "unlinked series over farmers, no direction: none");
    assert.equal(tableShape({ rows: [["", "Rahim", "Karim", "Sumi"], ["FCR", "1.5", "1.6", "1.4"]], headerRow: true }).extremes.length, 2, "known direction: marked");
    assert.deepEqual(tableShape({ rows: [["", "Jan", "Feb", "Mar"], ["Age", "10", "30", "20"]], headerRow: true }).extremes, [], "a series named Age: none");
}
// Additions: Total row (last) bold with a rule on top, tinted; merged month cells fine
{
    const t = tableOf(additions);
    const sh = tableShape(t);
    assert.equal(sh.totalRow, t.rows.length - 1);
    const look = tableLook(t, theme);
    for (let c = 0; c < t.rows[0].length; c++) {
        const lk = look.get(`${sh.totalRow},${c}`)!;
        assert.ok(lk.bold, "total row bold");
        assert.ok(lk.ruleTop, "rule above the total row");
    }
    assert.ok(!sh.extremes.some((x) => x.r === sh.totalRow), "total row not compared");
}
// Bangla total row "মোট"
assert.equal(tableShape(tableOf(bangla)).totalRow, 4);

// ---------------------------------------------------------------- structural edits and data changes keep the look right
{
    const t = tableOf(styleTables(running));
    const ins = insertRowT({ rows: t.rows, merges: t.merges ?? [] }, 2);
    const t2: TableElement = { ...t, rows: ins.rows, merges: mergesOrUndefined(ins.merges) };
    const del = deleteRowT({ rows: t2.rows, merges: t2.merges ?? [] }, 1);
    const t3: TableElement = { ...t2, rows: del.rows, merges: mergesOrUndefined(del.merges) };
    for (const x of [t2, t3]) {
        const look = tableLook(x, theme);
        assert.ok(look.size > 0 && x.look === "styled");
        for (const e of tableShape(x).extremes) assert.ok(x.rows[e.r][e.c].trim() !== "");
    }
    // the linked chart rewrites its table: look kept, highlight follows the new data
    const s = styleTables(fcr);
    const chart = chartOf(s)!;
    const values = [...chart.series[0].values];
    values[3] = 1.4;
    const s2 = applyChartData(s, chart.id, { categories: chart.categories, series: [{ name: "FCR", values }] });
    const lt = tableOf(s2);
    assert.equal(lt.look, "styled");
    assert.equal(lt.linkedChartId, chart.id, "still linked");
    const best = tableShape(lt).extremes.find((x) => x.kind === "best")!;
    assert.equal(lt.rows[best.r][best.c], "1.4");
}

// ---------------------------------------------------------------- KPI numbers (copied from the table)
const kpiText = (s: Slide) => s.elements.filter((e) => e.slot === `${KPI_SLOT}:value`).map((e) => (e.kind === "text" ? e.text : ""));
{
    const k = pickKpis(tableOf(feed));
    assert.equal(k[0].label, "Total Ton");
    assert.equal(k[0].value, tableOf(feed).rows[1].at(-1));
    assert.equal(k[1].label, "Ton · May (latest)");
    assert.equal(k[1].value, "63.75");
    assert.ok(k.length <= 4 && k.length >= 3);
    const f = pickKpis(tableOf(fcr));
    assert.equal(f[0].value, "1.53");
    assert.equal(f[1].label, "FCR · Feb (best)", "lower is better: lowest first, called best");
    assert.equal(f[2].label, "FCR · Mar (worst)");
    const d = pickKpis(tableOf(doc));
    assert.deepEqual(d.slice(0, 2).map((x) => x.label), ["Actual · May (latest)", "Target · May"]);
    const a = pickKpis(tableOf(additions));
    assert.deepEqual(a, [], "additions: only one number in the Total row (6500), too few for cards");
    // farmer lists without a Total row have no "latest" row: no cards
    assert.deepEqual(pickKpis(tableOf(running)), []);
    assert.deepEqual(pickKpis(tableOf(production)), []);
    // month-by-month records: the latest month, columns with a known meaning first
    assert.deepEqual(pickKpis(tableOf(perf)).map((x) => [x.label, x.value]), [["Chicks Sold · May", "21,700"], ["Bird Weight · May", "52,000"], ["Survival % · May", "95.00"], ["EPI · May", "318"]]);
    const b = pickKpis(tableOf(bangla));
    assert.deepEqual(b.map((x) => [x.label, x.value]), [["বস্তা", "295"], ["টন", "14.75"]]);
    // serial number columns are skipped
    const empty = G.emptyFarmers({ items: [] }, theme, { farmCapacity: [], emptyFarmers: [
        { farmerId: "1", name: "A", location: "X", capacity: 1000, lastCycleEnd: "2026-05-01", feedLeftTons: 1.5, daysEmpty: 20 },
        { farmerId: "2", name: "B", location: "Y", capacity: 2000, lastCycleEnd: "2026-05-10", feedLeftTons: 0.5, daysEmpty: 11 },
    ] })[0];
    assert.ok(pickKpis(tableOf(empty)).every((x) => !/^SL/.test(x.label)));
    // every value is the number of the cell it came from (thousands separators, same decimals), never recomputed
    const bn = (t: string) => cellNumber(t.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
    for (const s of [feed, fcr, doc, perf, running, production, bangla]) for (const x of pickKpis(tableOf(s))) {
        const src = tableOf(s).rows[x.r][x.c].trim();
        assert.equal(bn(x.value), bn(src), `${x.label}: ${x.value} is ${src}`);
        assert.equal(x.value.replace(/,/g, ""), src.replace(/,/g, ""), `${x.label}: only separators added`);
    }
    // kpiNumber: separators in the whole part, decimals / units / Bangla digits kept, plain text untouched
    for (const [src, out] of [["46300", "46,300"], ["37300", "37,300"], ["1.53", "1.53"], ["151.2", "151.2"], ["76.42", "76.42"], ["1240", "1,240"], ["1234567.5", "1,234,567.5"],
        ["95.50%", "95.50%"], ["৳12500", "৳12,500"], ["১২৫০০", "১২,৫০০"], ["১৪.৭৫", "১৪.৭৫"], ["46,300", "46,300"], ["12/05/2026", "12/05/2026"], ["-15000", "-15,000"], ["162", "162"]] as const) {
        assert.equal(kpiNumber(src), out, `kpiNumber(${src})`);
        assert.equal(bn(kpiNumber(src)), bn(src));
    }
    assert.equal(kpiNumber("2026", true), "2026", "a year keeps its digits");
    // a series named Year / an Age column never becomes a card
    assert.ok(pickKpis({ rows: [["Month", "Age", "Chicks In"], ["Jan", "30", "2000"], ["Feb", "31", "2500"]], headerRow: true }).every((k) => !/^Age/.test(k.label)));
}

// ---------------------------------------------------------------- KPI strip: layout
function checkKpiSlide(src: Slide, out: Slide, label: string) {
    assert.equal(out.id, src.id, label);
    assert.equal(new Set(out.elements.map((e) => e.id)).size, out.elements.length, `${label}: unique ids`);
    for (const e of out.elements) assert.ok(inside(e), `${label}: ${e.kind}/${e.slot} ${e.x},${e.y} ${e.w}x${e.h} inside`);
    assert.deepEqual(logoOf(out), logoOf(src), `${label}: logo untouched`);
    assert.deepEqual(titleOf(out), titleOf(src), `${label}: title untouched`);
    // no overlaps between the cards and anything else, nor between the moved content
    const cards = out.elements.filter((e) => e.slot === `${KPI_SLOT}:card`);
    const others = out.elements.filter((e) => !e.slot?.startsWith(KPI_SLOT));
    for (const c of cards) for (const o of others) assert.ok(!overlaps(c, o), `${label}: card clear of ${o.kind}/${o.slot}`);
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) assert.ok(!overlaps(cards[i], cards[j]));
    const content = others.filter((e) => e.slot !== "logo" && e.slot !== "title");
    for (let i = 0; i < content.length; i++) for (let j = i + 1; j < content.length; j++) assert.ok(!overlaps(content[i], content[j]), `${label}: ${content[i].kind} vs ${content[j].kind}`);
    // under the header and logo
    for (const c of cards) { assert.ok(c.y >= 124 + 4, `${label}: below the logo`); assert.ok(c.y >= titleOf(out)!.y + titleOf(out)!.h); }
    // the text inside each card stays inside it
    for (const t of out.elements.filter((e) => e.slot === `${KPI_SLOT}:value` || e.slot === `${KPI_SLOT}:label`)) assert.ok(cards.some((c) => t.x >= c.x && t.y >= c.y && t.x + t.w <= c.x + c.w && t.y + t.h <= c.y + c.h), `${label}: text in card`);
    // numbers are the source numbers (kpiNumber); table text unchanged
    const kp = pickKpis(tableOf(src));
    assert.deepEqual(kpiText(out), kp.map((k) => k.value), `${label}: card numbers`);
    for (const k of kp) assert.equal(cellNumber(k.value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))), cellNumber(tableOf(src).rows[k.r][k.c].replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))));
    // one label size and one number size across the strip, labels at least 12 pt
    const sizes = (slot: string) => new Set(out.elements.filter((e) => e.slot === `${KPI_SLOT}:${slot}`).map((e) => e.style.fontSize));
    assert.equal(sizes("label").size, 1, `${label}: one label size`);
    assert.equal(sizes("value").size, 1, `${label}: one number size`);
    assert.ok([...sizes("label")][0]! >= 12, `${label}: labels >= 12 pt`);
    assert.deepEqual(tableOf(out).rows, tableOf(src).rows, `${label}: table text unchanged`);
    assert.equal(tableOf(out).linkedChartId, tableOf(src).linkedChartId);
    assert.ok(cards.length >= 2 && cards.length <= 4);
    // the chart is still a usable size
    const ch = chartOf(out);
    if (ch) assert.ok(ch.h >= 160, `${label}: chart ${ch.h} tall`);
}
for (const [s, l] of [[feed, "feed"], [fcr, "fcr"], [doc, "doc"], [perf, "perf"], [bangla, "bangla"]] as const) {
    const out = kpiStrip(styleTables(s), theme);
    assert.ok(out, `${l}: KPI strip applies`);
    checkKpiSlide(s, out, l);
}
// chart + table: the table keeps its place and size, only the chart moves / shrinks
{
    const out = kpiStrip(feed, theme)!;
    const [a, b] = [tableOf(feed), tableOf(out)];
    assert.deepEqual([b.x, b.y, b.w, b.h], [a.x, a.y, a.w, a.h]);
    assert.ok(chartOf(out)!.y > chartOf(feed)!.y && chartOf(out)!.h < chartOf(feed)!.h);
}
// a subtitle under the title (feed sale with its year line) pushes the strip below it
{
    const fy = G.feedByMonth(annual, theme, feedExtras, 2026);
    const out = kpiStrip(fy, theme)!;
    const sub = fy.elements.find((e) => e.kind === "text" && e.text.startsWith("January To"))!;
    assert.ok(sub, "year subtitle");
    for (const c of out.elements.filter((e) => e.slot === `${KPI_SLOT}:card`)) assert.ok(c.y >= sub.y + sub.h);
    checkKpiSlide(fy, out, "feed with subtitle");
    // farm visit is chart only (standard deck): no table to read cards from
    const fv = G.farmVisit("2026-05", theme, { visitsByMonth: [1, 2, 3, 4, 5].map((m) => ({ month: m, visits: 40 + m, visitDays: 20, avgPerDay: 2 + m / 10 })) });
    assert.equal(kpiStrip(fv, theme), null, "farm visit: no strip");
}
// not duplicated: the target slide's KPI, and a slide that already has the cards
assert.equal(kpiStrip(target, theme), null, "Target Achieved KPI: no strip");
assert.equal(kpiStrip(kpiStrip(feed, theme)!, theme), null, "no second strip");
// empty report: nothing to show
const emptyFeed = G.feedByMonth({ monthlyData: [] }, theme);
assert.equal(kpiStrip(emptyFeed, theme), null);

// ---------------------------------------------------------------- options
{
    const o = tableBeautifyOptions(feed, theme);
    assert.deepEqual(o.map((x) => x.name), ["Styled table", "KPI cards + styled table"]);
    for (const x of o) {
        assert.notDeepEqual(x.slide, feed, `${x.name} differs`);
        assert.equal(tableOf(x.slide).look, "styled");
        assert.deepEqual(tableOf(x.slide).rows, tableOf(feed).rows, "text unchanged");
    }
    assert.deepEqual(tableBeautifyOptions(target, theme).map((x) => x.name), ["Styled table"]);
    assert.deepEqual(tableBeautifyOptions(emptyFeed, theme).map((x) => x.name), ["Styled table"]);
    const noTable = G.problemsByMonth("2026-05", theme);
    assert.deepEqual(tableBeautifyOptions(noTable, theme), []);
    // already styled + KPIs: nothing left to offer
    assert.deepEqual(tableBeautifyOptions(o[1].slide, theme), []);
    // the input is not mutated
    assert.equal(tableOf(feed).look, undefined);
}

// ---------------------------------------------------------------- theme switch restyles (roles)
{
    const deck0 = newDeck({ month: "2026-05", officerName: "T", themeId: "newhope" });
    const slide = tableBeautifyOptions(fcr, theme)[1].slide;
    const deck = restyleDeck({ ...deck0, slides: [slide] }, "dark");
    const dark = getTheme("dark");
    const s = deck.slides[0];
    const card = s.elements.find((e) => e.slot === `${KPI_SLOT}:card`)!;
    assert.equal(card.style.fill, dark.cardFill, "card fill follows the theme");
    assert.equal(card.style.borderColor, dark.cardBorder);
    assert.equal(s.elements.find((e) => e.slot === `${KPI_SLOT}:value`)!.style.color, dark.titleColor);
    assert.equal(s.elements.find((e) => e.slot === `${KPI_SLOT}:label`)!.style.color, dark.mutedColor);
    assert.equal(s.elements.find((e) => e.slot === `${KPI_SLOT}:bar`)!.style.fill, dark.accent);
    // the table look is resolved from the theme when drawn
    assert.equal(tableLook(tableOf(s), dark).get("0,1")!.fill, roleColor(dark, headerRole(dark)));
    // duplicate keeps the look
    const dup = duplicateSlide(deck, s.id);
    assert.equal(tableOf(dup.slides[1]).look, "styled");
}

// ---------------------------------------------------------------- PowerPoint export
(async () => {
    const slides: Slide[] = [];
    const add = (s: Slide | null | undefined) => { if (s) slides.push({ ...s, id: `x${slides.length}` }); };
    for (const s of [feed, fcr, doc, perf, running, additions, production]) for (const o of tableBeautifyOptions(s, theme)) add(o.slide);
    // the same KPI slide in each theme
    for (const th of listThemes().filter((t) => t.id !== "newhope")) {
        const d = restyleDeck({ ...newDeck({ month: "2026-05", officerName: "T", themeId: "newhope" }), slides: [tableBeautifyOptions(perf, theme)[1].slide] }, th.id);
        add({ ...d.slides[0], background: undefined });
    }
    const logoPng = readFileSync("assets/presentation/new-hope-logo.png").toString("base64");
    mkdirSync("tmp", { recursive: true });
    // one file per theme (a deck has one theme): newhope slides, then each other theme's slide
    const byTheme: Record<string, Slide[]> = { newhope: slides.slice(0, slides.length - 3) };
    listThemes().filter((t) => t.id !== "newhope").forEach((t, i) => { byTheme[t.id] = [slides[slides.length - 3 + i]]; });
    const deck = { ...newDeck({ month: "2026-05", officerName: "Test", themeId: "newhope" }), slides: byTheme.newhope };
    const b64 = await buildPptxBase64(deck, {}, { logoDataUrl: `data:image/png;base64,${logoPng}` });
    assert.ok(b64.length > 10000);
    writeFileSync("tmp/beautify-table.pptx", Buffer.from(b64, "base64"));
    writeFileSync("tmp/beautify-table-expect.json", JSON.stringify({ slides: deck.slides.length }));
    for (const [id, list] of Object.entries(byTheme)) {
        if (id === "newhope") continue;
        const d = { ...newDeck({ month: "2026-05", officerName: "Test", themeId: id }), slides: list };
        const b = await buildPptxBase64(d, {}, { logoDataUrl: `data:image/png;base64,${logoPng}` });
        writeFileSync(`tmp/beautify-table-${id}.pptx`, Buffer.from(b, "base64"));
        writeFileSync(`tmp/beautify-table-${id}-expect.json`, JSON.stringify({ slides: list.length }));
    }
    // old decks without a look export as before (no per-cell borders)
    const plain = await buildPptxBase64({ ...deck, slides: [feed] }, {}, {});
    assert.ok(plain.length > 1000);
    console.log(`pptx: ${deck.slides.length} slides (+ ${Object.keys(byTheme).length - 1} theme files)`);
    console.log("presentation beautify table: all assertions passed");
})().catch((e) => { console.error(e); process.exit(1); });

