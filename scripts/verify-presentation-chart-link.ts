import assert from "node:assert/strict";
import { applyChartData, chartTableRows, linkedTable, setSeriesColor, toggleTableLink } from "../lib/presentation/chart-link";
import { chartTableSlide } from "../lib/presentation/layouts";
import type { ChartElement, Slide, TableElement } from "../lib/presentation/model";
import { getTheme } from "../lib/presentation/themes";

const theme = getTheme("newhope");
const slide = chartTableSlide({ title: "DOC", chartType: "barTarget", categories: ["Jan", "Feb"], series: [{ name: "Actual", values: [1, 2] }, { name: "Target", values: [3, null] }] }, theme);
const chart = slide.elements.find((e) => e.kind === "chart") as ChartElement;
const table = slide.elements.find((e) => e.kind === "table") as TableElement;

// new chart+table slides come linked
assert.equal(table.linkedChartId, chart.id, "chartTableSlide links its table to its chart");
assert.equal(linkedTable(slide, chart.id)?.id, table.id);
assert.deepEqual(chartTableRows(chart), [["", "Jan", "Feb"], ["Actual", "1", "2"], ["Target", "3", ""]]);

// saving chart data rewrites the linked table
const data = { categories: ["Jan", "Feb", "Mar"], series: [{ name: "Actual", values: [5, 6, 7] }] };
const s2 = applyChartData(slide, chart.id, data);
const c2 = s2.elements.find((e) => e.id === chart.id) as ChartElement;
const t2 = s2.elements.find((e) => e.id === table.id) as TableElement;
assert.deepEqual(c2.categories, ["Jan", "Feb", "Mar"]);
assert.deepEqual(t2.rows, [["", "Jan", "Feb", "Mar"], ["Actual", "5", "6", "7"]], "linked table follows the chart");
assert.ok(t2.headerRow, "linked table keeps a header row");

// an unlinked table is left alone
const unlinked = toggleTableLink(slide, chart.id, theme);
assert.equal(linkedTable(unlinked, chart.id), undefined, "toggle unlinks");
const s3 = applyChartData(unlinked, chart.id, data);
const t3 = s3.elements.find((e) => e.id === table.id) as TableElement;
assert.deepEqual(t3.rows, table.rows, "unlinked table unchanged");

// toggling again links the existing table and syncs it
const relinked = toggleTableLink(unlinked, chart.id, theme);
assert.equal(linkedTable(relinked, chart.id)?.id, table.id, "re-links the existing table");
assert.deepEqual((relinked.elements.find((e) => e.id === table.id) as TableElement).rows, chartTableRows(chart));

// with no table on the slide, linking creates one below the chart
const chartOnly: Slide = { ...slide, elements: slide.elements.filter((e) => e.kind !== "table") };
const created = toggleTableLink(chartOnly, chart.id, theme);
const nt = linkedTable(created, chart.id)!;
assert.ok(nt, "a linked table is created");
assert.ok(nt.y >= chart.y + chart.h, "below the chart");
assert.ok(nt.y + nt.h <= 720, "inside the slide");
assert.deepEqual(nt.rows, chartTableRows(chart));

// series colours
const coloured = setSeriesColor(chart, 1, "#FF0000");
assert.deepEqual(coloured.seriesColors, [null, "#FF0000"]);
assert.equal(chart.seriesColors, undefined, "original untouched");

console.log("presentation chart link: all assertions passed");
