import type { MonthFarmers, PresentationExtras } from "./extras";
import { cardShape, chartTableSlide, contentsSlide, header, monthCardsSlide, stdPicture, tableSlides } from "./layouts";
import { monthLabel, newId, type ChartElement, type Slide, type SlideElement, type TableElement, type TableMerge, type TextElement } from "./model";
import type { AreaDoc } from "./month-figures";
import { STD_ASSETS } from "./std-assets";
import { themed, type ColorRole, type Theme } from "./themes";

export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KG_PER_BAG = 50;

type MonthRow = { monthNumber: number; chicksIn: number; chicksSold: number; averageAge: number; totalBirdWeight: number; feedConsumption: number; survivalRate: number; epi: number; fcr: number; averagePrice: number };
// monthNumber is 0-based (January = 0), as the reports API sends it.
type Annual = { monthlyData: MonthRow[] };

const byMonth = (a: Annual, pick: (r: MonthRow) => number | null) =>
    MONTHS_SHORT.map((_, i) => {
        const r = a.monthlyData.find((m) => m.monthNumber === i);
        const v = r ? pick(r) : null;
        return v == null || !Number.isFinite(v) || v === 0 ? null : v;
    });
const blankRows = (head: string[], n: number) => Array.from({ length: n }, () => head.map(() => ""));
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
// Table cell for a number: blank instead of "NaN"/"Infinity" when the value is missing or broken.
const fmt = (n: number | null | undefined, digits?: number) => (n == null || !Number.isFinite(n) ? "" : digits == null ? String(n) : round(n, digits).toFixed(digits));
const pct = (placed: number, target: number) => (target > 0 ? `${Math.round((placed / target) * 100)}%` : "-");
// Local time on purpose: the officer reads the date in their own timezone.
const ddmmyyyy = (iso?: string | Date | null) => {
    if (!iso) return "";
    // a calendar date ("YYYY-MM-DD", Dhaka): no timezone conversion
    const day = typeof iso === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
    if (day) return `${day[3]}/${day[2]}/${day[1]}`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

// Values officers type when a farmer has no location; they are not places.
const PLACEHOLDER_LOCATIONS = new Set(["", "-", "--", "none", "nothing", "n/a", "na", "null", "unknown", "nil", "no", "0"]);
export const isPlaceholderLocation = (l?: string | null) => PLACEHOLDER_LOCATIONS.has((l ?? "").trim().toLowerCase());
// Location with spaces tidied, or "" when it is empty or a placeholder.
export const realLocation = (l?: string | null) => (isPlaceholderLocation(l) ? "" : (l ?? "").trim().replace(/\s+/g, " "));

export function contents(items: string[], theme: Theme): Slide {
    return contentsSlide({ items }, theme);
}

// `docIn`: the deck month's DOC IN (month-figures.ts), so this chart shows the same number as the target slides.
// Targets after the deck month are left out (as in the standard deck: no target drawn for months still to come).
export function docPlacementByMonth(a: Annual, targets: Record<string, number>, theme: Theme, year?: number, docIn?: { month: string; value: number }): Slide {
    const y = year ?? new Date().getFullYear();
    const last = docIn && Number(docIn.month.slice(0, 4)) === y ? Number(docIn.month.slice(5, 7)) : 12;
    const target = MONTHS_SHORT.map((_, i) => (i < last ? targets[`${y}-${String(i + 1).padStart(2, "0")}`] ?? null : null));
    const actual = byMonth(a, (r) => r.chicksIn);
    if (docIn && docIn.value > 0 && last <= 12 && Number(docIn.month.slice(0, 4)) === y) actual[last - 1] = docIn.value;
    return chartTableSlide({ title: "This Year Month Wise Doc Placement", chartType: "barTarget", categories: MONTHS_SHORT, series: [{ name: "Actual", values: actual }, { name: "Target", values: target }], source: "docByMonth" }, theme);
}

// Monthly Target and Achievement, as the standard deck: the DOC Target / DOC IN bars on the left with their table
// under them, the achievement in a circle beside the chart, the achievement picture on the right. `placed` and
// `target` come from month-figures.ts (the same numbers as Area Wise Volume). No target: the bar and the % stay empty.
export const TARGET_LAYOUT = "targetAchievement";
export const KPI_LABEL = "Target Achieved";
export function targetVsAchievement(p: { placed: number; target: number }, theme: Theme): Slide {
    const s = chartTableSlide({ title: "Monthly Target and Achievement", chartType: "bar", categories: ["DOC Target", "DOC IN"], series: [{ name: "DOC", values: [p.target || null, p.placed || null] }], source: "targetVsAchievement" }, theme);
    // as on the standard slide: DOC Target dark green, DOC IN light green, big bold values; the table is its own
    // (not linked to the chart): a blank corner, DOC Target, DOC IN and Target Achieved
    const achieved = p.target > 0 ? pct(p.placed, p.target) : "";
    const rows = [["", "DOC Target", "DOC IN", KPI_LABEL], ["", p.target > 0 ? String(p.target) : "", p.placed > 0 ? String(p.placed) : "", achieved]];
    const els = s.elements.map((e): SlideElement => (e.slot === "chart" ? { ...e, x: 64, y: 124, w: 430, h: 456, pointColors: ["chart2", "chart1"], valueLabels: { bold: true, size: 15 }, style: { ...e.style, fontSize: 12 } } as ChartElement
        : e.slot === "table" ? { ...e, rows, linkedChartId: undefined, x: 54, y: 602, w: 630, h: 82, style: { ...e.style, fontSize: 14 } } as TableElement : e));
    els.push(
        { id: newId(), kind: "shape", shape: "ellipse", x: 492, y: 352, w: 186, h: 186, rotation: 0, z: 2, style: themed(theme, { fill: "chart3@40" }), slot: "deco:ring" },
        // the % in the circle (blank without a target), its label under it
        { id: newId(), kind: "text", text: achieved, x: 501, y: 361, w: 168, h: 168, rotation: 0, z: 3, style: { fontSize: 32, bold: true, align: "center", radius: 84, ...themed(theme, { color: "onAccent", fill: "chart3" }) }, slot: "kpi" },
        { id: newId(), kind: "text", text: KPI_LABEL, x: 496, y: 550, w: 180, h: 32, rotation: 0, z: 3, style: { fontSize: 13, bold: true, align: "center", ...themed(theme, { color: "bodyColor" }) }, slot: "kpiLabel" },
        { ...stdPicture(STD_ASSETS.achievement, { x: 735, y: 146, w: 492, h: 491 }, "picture", 2) },
    );
    return { ...s, layoutId: TARGET_LAYOUT, elements: els };
}

// Feed sold = feed delivered to the officer's farmers (stock RESTOCK logs) when the server sends it; older servers:
// feed the farms consumed (annual report), as before.
// Tons = bags x 50 kg / 1000, kept to 2 decimals (one bag is 0.05 ton, so nothing is lost). The linked table has a
// Total column (the year's tons).
export const bagsToTons = (bags: number) => round((bags * KG_PER_BAG) / 1000, 2);
// Title as on the standard deck: "Monthly Feed Sale/Ton Under <branch> Branch" with the officer's own branch, else without.
export function feedByMonth(a: Annual, theme: Theme, extras?: Pick<PresentationExtras, "feedSalesByMonth">, year?: number, branch?: string): Slide {
    const tons = extras
        ? MONTHS_SHORT.map((_, i) => {
            // from the bags when the server sends them (the server's tons are the same number, rounded)
            const t = extras.feedSalesByMonth.filter((r) => r.month === i + 1).reduce((n, r) => n + (r.bags > 0 ? (r.bags * KG_PER_BAG) / 1000 : r.tons), 0);
            return t > 0 ? round(t, 2) : null;
        })
        : byMonth(a, (r) => bagsToTons(r.feedConsumption));
    const title = branch?.trim() ? `Monthly Feed Sale/Ton Under ${branch.trim()} Branch` : "Monthly Feed Sale/Ton";
    const s = chartTableSlide({ title, chartType: "bar", categories: MONTH_NAMES_FULL, series: [{ name: "Ton", values: tons }], source: "feedByMonth", tableTotal: true }, theme);
    return withYearSubtitle(s, year, theme);
}

const MONTH_NAMES_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// "January To December-2026" centred over the chart, as on the standard deck's feed and visit slides (the chart moves
// down under it). Year unknown: the subtitle is left out.
function withYearSubtitle(s: Slide, year: number | undefined, theme: Theme): Slide {
    if (!year) return s;
    const sub: TextElement = { id: newId(), kind: "text", text: `January To December-${year}`, x: 64, y: 128, w: 1152, h: 34, rotation: 0, z: 3, style: { fontSize: 15, bold: true, align: "center", ...themed(theme, { color: "titleColor" }) }, slot: "subtitle" };
    return { ...s, elements: [...s.elements.map((e) => (e.slot === "chart" ? { ...e, y: 166, h: e.h - 36 } : e)), sub] };
}

export function fcrByMonth(a: Annual, theme: Theme): Slide {
    return chartTableSlide({ title: "Yearly FCR record", chartType: "bar", categories: MONTHS_SHORT, series: [{ name: "FCR", values: byMonth(a, (r) => round(r.fcr)) }], source: "fcrByMonth" }, theme);
}

export function priceSummary(a: Annual, policies: { effectiveFrom: string | Date; baseSellPrice: string }[], year: number, theme: Theme): Slide {
    const ours = MONTHS_SHORT.map((_, i) => {
        const endOfMonth = new Date(year, i + 1, 0, 23, 59, 59);
        const p = policies.filter((x) => new Date(x.effectiveFrom) <= endOfMonth).sort((x, y) => +new Date(y.effectiveFrom) - +new Date(x.effectiveFrom))[0];
        return p ? Number(p.baseSellPrice) : null;
    });
    return chartTableSlide({ title: "My Area Yearly Price Summary", chartType: "bar", categories: MONTHS_SHORT, series: [{ name: "Our Price", values: ours }, { name: "Avg Price", values: byMonth(a, (r) => round(r.averagePrice)) }], source: "priceSummary" }, theme);
}

export function annualPerformance(a: Annual, theme: Theme): Slide[] {
    const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const rows = [["Month", "Chicks In", "Chicks Sold", "Age (days)", "Bird Weight", "Feed (Ton)", "Survival %", "EPI", "FCR", "Price"]];
    for (const r of [...a.monthlyData].sort((x, y) => x.monthNumber - y.monthNumber)) {
        if (!r.chicksIn && !r.chicksSold) continue;
        rows.push([names[r.monthNumber] ?? "", fmt(r.chicksIn), fmt(r.chicksSold), fmt(r.averageAge, 2), fmt(r.totalBirdWeight, 0), fmt(bagsToTons(r.feedConsumption), 2), fmt(r.survivalRate, 2), fmt(r.epi, 0), fmt(r.fcr, 2), fmt(r.averagePrice, 2)]);
    }
    // no data yet: the months with empty cells to type into (the standard deck's table)
    if (rows.length === 1) for (const n of names) rows.push([n, ...rows[0].slice(1).map(() => "")]);
    return tableSlides({ title: "Jan To Dec Broiler Performance", rows, headerRow: true, rowsPerSlide: 13, source: "annualPerformance" }, theme);
}

export function productionRecord(rows: { farmerName: string; doc: number; survivalRate: number; averageWeight: number; fcr: number; epi: number; age: number }[], theme: Theme): Slide[] {
    const head = ["Farmer", "DOC", "Surv. %", "Avg Wt (kg)", "FCR", "EPI", "Age"];
    if (!rows.length) return tableSlides({ title: "This Month Production Record", rows: [head, ...blankRows(head, 3)], headerRow: true, rowsPerSlide: 13, source: "productionRecord" }, theme);
    const t = [head, ...rows.map((r) => [r.farmerName, fmt(r.doc), Number.isFinite(r.survivalRate) ? `${fmt(r.survivalRate, 2)}%` : "", fmt(r.averageWeight, 2), fmt(r.fcr, 2), fmt(r.epi, 2), fmt(r.age, 2)])];
    return tableSlides({ title: "This Month Production Record", rows: t, headerRow: true, rowsPerSlide: 13, source: "productionRecord" }, theme);
}

type Active = { items: { farmerId: string; farmerName: string; farmerLocation?: string | null; doc: number; age: number; farmerMainStock?: number | null; mainStockUpdatedAt?: string | Date | null }[] };
// One row per running cycle, sorted by farmer then age. A farmer with several cycles has the farmer-level cells
// (name, main stock) merged down over their cycle rows, as in the officers' own reports. No "last stock update"
// column (officers asked for it to go).
export function runningStock(active: Active, theme: Theme): Slide[] {
    const sorted = [...active.items].sort((a, b) => a.farmerName.localeCompare(b.farmerName) || a.age - b.age);
    const rows = [["Farmer", "DOC", "Age", "Main Stock (bags)"]];
    const merges: TableMerge[] = [];
    let start = 1;
    sorted.forEach((c, i) => {
        const first = i === 0 || sorted[i - 1].farmerId !== c.farmerId;
        if (first) start = rows.length;
        rows.push([first ? c.farmerName : "", fmt(c.doc), fmt(c.age), first ? fmt(Number(c.farmerMainStock ?? 0), 2) : ""]);
        const last = i === sorted.length - 1 || sorted[i + 1].farmerId !== c.farmerId;
        const span = rows.length - start;
        if (last && span > 1) for (const col of [0, 3]) merges.push({ r: start, c: col, rowSpan: span, colSpan: 1 });
    });
    if (rows.length === 1) rows.push(...blankRows(rows[0], 3));
    return tableSlides({ title: "Doc and Feed Stock and Running Doc Input In This Month", rows, headerRow: true, rowsPerSlide: 14, source: "runningStock", merges }, theme);
}

export type FarmerRow = { id: string; name: string; location?: string | null; activeCyclesCount: number; mainStock?: number | string | null; createdAt?: string | Date | null };
type Farmers = { items: FarmerRow[] };
const EMPTY_HEAD = ["SL", "Farm Name", "Capacity", "Location", "Last Cycle Ended", "Feed Left (Ton)", "Days Empty"];
const cellNum = (v: string | undefined) => { const n = Number((v ?? "").replace(/,/g, "")); return v && Number.isFinite(n) ? n : null; };
const tonsOfBags = (bags: unknown) => {
    const n = Number(bags);
    return bags == null || bags === "" || !Number.isFinite(n) ? null : (n * KG_PER_BAG) / 1000;
};
// Farms empty longer than this are not listed (officers want the farms that only just finished a cycle).
export const EMPTY_FARM_MAX_DAYS = 60;
// Inactive farms (no running cycle) that have been empty at most EMPTY_FARM_MAX_DAYS days: since their last cycle
// ended, or since they were registered when they never had one (the server counts daysEmpty that way). With the
// extra report data: capacity, when the last cycle ended, feed left and days empty, longest empty first. The server
// sends every empty farm; the 60-day cut is made here so older servers get it too. Older servers without the extra
// data: the farmer list cannot tell how long a farm has been empty, so every farm without a running cycle is listed.
export function emptyFarmers(f: Farmers, theme: Theme, extras?: Pick<PresentationExtras, "emptyFarmers" | "farmCapacity">): Slide[] {
    let body: string[][];
    if (extras) {
        const list = extras.emptyFarmers.filter((x) => x.daysEmpty != null && x.daysEmpty <= EMPTY_FARM_MAX_DAYS).sort((a, b) => (b.daysEmpty ?? -1) - (a.daysEmpty ?? -1) || a.name.localeCompare(b.name));
        body = list.map((x, i) => [String(i + 1), x.name, fmt(x.capacity || null), realLocation(x.location) || "-", ddmmyyyy(x.lastCycleEnd), fmt(x.feedLeftTons, 2), x.daysEmpty == null ? "" : String(Math.round(x.daysEmpty))]);
    } else {
        const empty = f.items.filter((x) => x.activeCyclesCount === 0).sort((a, b) => a.name.localeCompare(b.name));
        body = empty.map((x, i) => [String(i + 1), x.name, "", realLocation(x.location) || "-", "", fmt(tonsOfBags(x.mainStock), 2), ""]);
    }
    // a Total row under the farms (capacity summed), as the standard deck; no farms: empty rows to type into
    const cap = body.reduce((n, r) => n + (cellNum(r[2]) ?? 0), 0);
    const rows = body.length ? [...body, ["", "Total:", cap ? String(cap) : "", "", "", "", ""]] : [...Array.from({ length: 3 }, () => EMPTY_HEAD.map(() => "")), ["", "Total:", "", "", "", "", ""]];
    return tableSlides({ title: "Empty Farmer List", rows: [EMPTY_HEAD, ...rows], headerRow: true, rowsPerSlide: 14, source: "emptyFarmers" }, theme);
}

// Distinct locations grouped ignoring case/extra spaces; most farmers first (ties: first seen). The label is the
// spelling used most in that group; `ids` are the group's farmers.
export function areaGroups(f: { items: { id: string; location?: string | null }[] }): { name: string; ids: string[] }[] {
    const groups = new Map<string, { ids: string[]; spellings: Map<string, number> }>();
    for (const x of f.items) {
        const sp = realLocation(x.location);   // "Nothing", "None", "-" ... are not areas
        if (!sp) continue;
        const k = sp.toLowerCase();
        const g = groups.get(k) ?? { ids: [], spellings: new Map<string, number>() };
        g.ids.push(x.id);
        g.spellings.set(sp, (g.spellings.get(sp) ?? 0) + 1);
        groups.set(k, g);
    }
    return [...groups.values()].map((g) => {
        let name = "", n = 0;
        for (const [sp, c] of g.spellings) if (c > n) { name = sp; n = c; }
        return { name, ids: g.ids };
    }).sort((a, b) => b.ids.length - a.ids.length);
}

const capacityMap = (extras?: Pick<PresentationExtras, "farmCapacity">) => new Map((extras?.farmCapacity ?? []).map((c) => [c.farmerId, c.capacity]));

// Farmers and their summed capacity (largest DOC placed) per area, eight areas and a Total. Capacity is in thousands
// of birds so both series read on one axis (20 farmers next to 40,000 birds would flatten the farmer bars).
// Older servers: no capacity.
export function farmerCapacity(f: Farmers, theme: Theme, extras?: Pick<PresentationExtras, "farmCapacity">): Slide {
    const areas = areaGroups(f).slice(0, 8);
    const cap = capacityMap(extras);
    const sum = (ids: string[]) => ids.reduce((n, id) => n + (cap.get(id) ?? 0), 0);
    const categories = areas.length ? [...areas.map((a) => a.name), "Total"] : ["Area 1", "Area 2", "Total"];
    const counts = areas.length ? [...areas.map((a) => a.ids.length), f.items.length] : categories.map(() => null);
    const capacity = extras && areas.length ? [...areas.map((a) => sum(a.ids) || null), sum(f.items.map((x) => x.id)) || null] : categories.map(() => null);
    // as on the standard slide: Total Quantity (birds, dark green) on the left axis, Farmer No (orange) on a second axis
    const s = chartTableSlide({ title: "My Area-Based Farmer No & Capacity", chartType: "bar", categories, series: [{ name: "Total Quantity", values: capacity }, { name: "Farmer No", values: counts }], source: "farmerCapacity" }, theme);
    return { ...s, elements: s.elements.map((e) => (e.kind === "chart" ? { ...e, secondAxis: true, seriesColors: ["chart2", "chart3"], valueLabels: { bold: true, thousands: true } } : e)) };
}

export const EQUIPMENT_HEAD = ["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"];
// Farms with a running cycle only, by name, Quantity = its capacity. Fan, sprinkler and generator are typed by the
// officer (kept by farm name when the slide is regenerated, see templates.ts keepTypedCells).
export function farmList(f: Farmers, theme: Theme, extras?: Pick<PresentationExtras, "farmCapacity">): Slide[] {
    const cap = capacityMap(extras);
    const farms = f.items.filter((x) => x.activeCyclesCount > 0).sort((a, b) => a.name.localeCompare(b.name));
    const rows = farms.length ? farms.map((x) => [x.name, fmt(cap.get(x.id) || null), (x.location ?? "").trim().replace(/\s+/g, " "), "", "", ""]) : blankRows(EQUIPMENT_HEAD, 3);
    return tableSlides({ title: "Total Farm List and Equipment", rows: [EQUIPMENT_HEAD, ...rows], headerRow: true, source: "farmList" }, theme);
}

// Average farm visits per working day (days with at least one visit report), month by month.
export function farmVisit(month: string, theme: Theme, extras?: Pick<PresentationExtras, "visitsByMonth">): Slide {
    const values = MONTHS_SHORT.map((_, i) => {
        const r = extras?.visitsByMonth.find((x) => x.month === i + 1);
        return r && r.avgPerDay > 0 ? round(r.avgPerDay, 1) : null;
    });
    // chart only, under the year line, as the standard deck (no table)
    const s = chartTableSlide({ title: "Month Wise Daily Avg. Farm Visit", chartType: "bar", categories: [...MONTH_NAMES_FULL], series: [{ name: "Visits", values }], source: "farmVisit" }, theme);
    const chartOnly = { ...s, elements: s.elements.filter((e) => e.slot !== "table").map((e) => (e.slot === "chart" ? { ...e, h: 560 } : e)) };
    return withYearSubtitle(chartOnly, Number(month.slice(0, 4)), theme);
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// One line per month with the diseases written in that month's visit reports (most frequent first, max 4).
export function problemsByMonth(month: string, theme: Theme, extras?: Pick<PresentationExtras, "problemsByMonth">): Slide {
    // 12 month cards as on the standard slide; months after the deck month on a tinted card
    const values = MONTH_NAMES.map((_, i) => (extras?.problemsByMonth.find((x) => x.month === i + 1)?.items ?? []).join(", "));
    return monthCardsSlide({ title: `Faced with problems from Jan To Dec - ${month.slice(0, 4)}`, months: MONTH_NAMES, values, current: Number(month.slice(5, 7)) - 1, source: "problemsByMonth" }, theme);
}

// Month | Name | Capacity | Total: one row per farmer; the month and its total merged down over that month's
// farmers; a month with none is one empty row; a Total row at the end.
function farmsByMonthRows(list: MonthFarmers[]): { rows: string[][]; merges: TableMerge[] } {
    const rows: string[][] = [["Month", "Name", "Capacity", "Total"]];
    const merges: TableMerge[] = [];
    let count = 0, all = 0;
    MONTH_NAMES.forEach((mn, i) => {
        const farmers = list.filter((x) => x.month === i + 1).flatMap((x) => x.farmers);
        if (!farmers.length) { rows.push([mn, "", "", ""]); return; }
        const total = farmers.reduce((n, x) => n + (x.capacity ?? 0), 0);
        const start = rows.length;
        farmers.forEach((x, k) => rows.push([k === 0 ? mn : "", x.name, fmt(x.capacity || null), k === 0 ? fmt(total || null) : ""]));
        if (farmers.length > 1) for (const c of [0, 3]) merges.push({ r: start, c, rowSpan: farmers.length, colSpan: 1 });
        count += farmers.length;
        all += total;
    });
    rows.push(["Total", count ? `${count} farm${count === 1 ? "" : "s"}` : "", "", fmt(all || null)]);
    return { rows, merges };
}

// New farmers per month with capacities. Older servers: as before, the names joined per month from the farmer
// list's join dates (deck year, up to the deck month), no capacities.
export function additions(f: Farmers, month: string, theme: Theme, extras?: Pick<PresentationExtras, "additions">): Slide[] {
    const title = "Jan – Dec Addition Farm List";
    if (extras) {
        const t = farmsByMonthRows(extras.additions);
        return tableSlides({ title, rows: t.rows, merges: t.merges, headerRow: true, source: "additions" }, theme);
    }
    const [y, m] = month.split("-").map(Number);
    const names = MONTH_NAMES.map(() => [] as string[]);
    for (const x of f.items) {
        if (!x.createdAt) continue;
        const d = new Date(x.createdAt);
        if (Number.isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() + 1 > m) continue;
        names[d.getMonth()].push(x.name);
    }
    const rows = MONTH_NAMES.map((mn, i) => [mn, names[i].join(", "), "", ""]);
    return tableSlides({ title, rows: [["Month", "Name", "Capacity", "Total"], ...rows, ["Total", "", "", ""]], headerRow: true, source: "additions" }, theme);
}

// Farmers archived per month with capacities (same table as additions). Older servers: the empty month list as before.
export function cancellations(theme: Theme, extras?: Pick<PresentationExtras, "cancellations">): Slide[] {
    const title = "Jan – Dec Cancelation Farm List";
    if (extras) {
        const t = farmsByMonthRows(extras.cancellations);
        return tableSlides({ title, rows: t.rows, merges: t.merges, headerRow: true, source: "cancellations" }, theme);
    }
    return tableSlides({ title, rows: [["Month", "Name", "Capacity"], ...MONTH_NAMES.map((mn) => [mn, "", ""]), ["Total", "", ""]], headerRow: true, source: "cancellations" }, theme);
}

export const CUSTOMER_HEAD = ["Farmer Name", "Quantity/Pcs/Day", "Location", "Mobile", "Remark"];
// Parties who bought birds in the deck month (top 20 by birds): birds per sale day; "regular" from 3 sale days.
export function customers(theme: Theme, extras?: Pick<PresentationExtras, "customers">): Slide[] {
    const list = extras?.customers ?? [];
    const rows = list.length
        ? list.map((c) => [c.party, fmt(Math.round(c.perDay)), realLocation(c.location), "", c.saleDays >= 3 ? "regular" : ""])
        : Array.from({ length: 3 }, () => CUSTOMER_HEAD.map(() => ""));
    return tableSlides({ title: "Broiler Customer List", rows: [CUSTOMER_HEAD, ...rows], headerRow: true, source: "customers" }, theme);
}

export const REGULAR_CUSTOMER_DAYS = 3;
export const REGULAR_CUSTOMER_HEAD = ["Customer Name", "Sale Days", "Total Birds", "Quantity/Pcs/Day", "Location", "Mobile"];
// Regular customers: parties who bought on at least REGULAR_CUSTOMER_DAYS days in the deck month, most sale days
// first. Its own slide, after the customer list. Location (when missing) and Mobile are typed by the officer.
export function regularCustomers(theme: Theme, extras?: Pick<PresentationExtras, "customers">): Slide[] {
    const list = (extras?.customers ?? []).filter((c) => c.saleDays >= REGULAR_CUSTOMER_DAYS)
        .sort((a, b) => b.saleDays - a.saleDays || b.birds - a.birds || a.party.localeCompare(b.party));
    const rows = list.length
        ? list.map((c) => [c.party, String(c.saleDays), fmt(Math.round(c.birds)), fmt(Math.round(c.perDay)), realLocation(c.location), ""])
        : Array.from({ length: 3 }, () => REGULAR_CUSTOMER_HEAD.map(() => ""));
    return tableSlides({ title: "Regular Customers", rows: [REGULAR_CUSTOMER_HEAD, ...rows], headerRow: true, source: "regularCustomers" }, theme);
}

// Area Wise Volume This Month, as the standard deck: three cards (the month's target, DOC input, and the achievement
// on a dark card), then one card per area with a coloured dot, the area and its DOC. Up to 5 areas in one row of tall
// cards, up to 10 in two rows of shorter ones; more: the 9 largest and "Others" with the rest. No placements: five
// empty area cards to type into. Numbers from month-figures.ts (the same as Monthly Target and Achievement).
export const AREA_CARD_COLORS: ColorRole[] = ["chart2", "chart1", "chart4", "chart3", "mutedColor"];
export const STAT_SLOT = "stat";
export function areaVolume(placements: { farmers: { farmerId: string; totalDoc: number }[] }, f: Farmers, p: { placed: number; target: number; month?: string; areas?: AreaDoc[] }, theme: Theme): Slide {
    const title = "Area Wise Volume This Month";
    const monthName = p.month ? monthLabel(p.month).split(/[\s-]/)[0] : "";
    const els: SlideElement[] = [...header(title, theme)];
    const t = (s: string, r: { x: number; y: number; w: number; h: number }, style: TextElement["style"], slot: string): TextElement =>
        ({ id: newId(), kind: "text", text: s, ...r, rotation: 0, z: 3, style, slot });
    const kpis: [string, string, boolean][] = [
        [`${monthName ? `${monthName} ` : ""}Actual Target:`, `${p.target ? `${p.target} ` : ""}Pcs`, false],
        ["Doc Input :", `${p.placed ? `${p.placed} ` : ""}Pcs`, false],
        ["Targets Achievement :", pct(p.placed, p.target) === "-" ? "" : pct(p.placed, p.target), true],
    ];
    kpis.forEach(([label, value, dark], i) => {
        const x = 54 + i * 401, slot = `${STAT_SLOT}${i}`;
        els.push(cardShape({ x, y: 144, w: 372, h: 186 }, theme, `${slot}:card`, dark ? "accent2" : "cardFill", 20));
        els.push(t(label, { x: x + 34, y: 186, w: 320, h: 34 }, { fontSize: 14, bold: true, ...themed(theme, { color: dark ? "onAccent" : "mutedColor" }) }, `${slot}:label`));
        els.push(t(value, { x: x + 34, y: 222, w: 320, h: 66 }, { fontSize: 36, bold: true, ...themed(theme, { color: dark ? "onAccent" : "titleColor" }) }, `${slot}:value`));
    });
    let areas: AreaDoc[] = p.areas ?? [];
    if (!p.areas) {
        const loc = new Map(f.items.map((x) => [x.id, realLocation(x.location)]));
        const m = new Map<string, AreaDoc>();
        for (const x of placements.farmers) {
            const name = loc.get(x.farmerId) || "Unknown area";
            const g = m.get(name.toLowerCase()) ?? { name, doc: 0 };
            g.doc += x.totalDoc;
            m.set(name.toLowerCase(), g);
        }
        areas = [...m.values()].sort((a, b) => b.doc - a.doc);
    }
    if (areas.length > 10) areas = [...areas.slice(0, 9), { name: "Others", doc: areas.slice(9).reduce((n, a) => n + a.doc, 0) }];
    const cards: { name: string; value: string }[] = areas.length ? areas.map((a) => ({ name: `${a.name}:`, value: `${a.doc} Pcs` })) : Array.from({ length: 5 }, () => ({ name: "Area:", value: "Pcs" }));
    const twoRows = cards.length > 5;
    const perRow = twoRows ? Math.ceil(cards.length / 2) : cards.length;
    const gap = 24, w = (1173 - gap * (perRow - 1)) / perRow, h = twoRows ? 140 : 226;
    cards.forEach((c, i) => {
        const row = Math.floor(i / perRow), col = i % perRow;
        const x = Math.round(54 + col * (w + gap)), y = 362 + row * (h + 18), slot = `${STAT_SLOT}${i + 3}`;
        const color = AREA_CARD_COLORS[i % AREA_CARD_COLORS.length];
        const d = twoRows ? 26 : 38;
        els.push(cardShape({ x, y, w: Math.round(w), h }, theme, `${slot}:card`, "cardFill", 20));
        els.push({ id: newId(), kind: "shape", shape: "ellipse", x: Math.round(x + w / 2 - d / 2), y: y + (twoRows ? 14 : 28), w: d, h: d, rotation: 0, z: 2, style: themed(theme, { fill: color }), slot: `${slot}:dot` });
        els.push(t(c.name, { x: x + 8, y: y + (twoRows ? 46 : 100), w: Math.round(w) - 16, h: 32 }, { fontSize: twoRows ? 15 : 17, bold: true, align: "center", ...themed(theme, { color: "bodyColor" }) }, `${slot}:label`));
        els.push(t(c.value, { x: x + 8, y: y + (twoRows ? 80 : 140), w: Math.round(w) - 16, h: twoRows ? 44 : 52 }, { fontSize: twoRows ? 22 : 26, bold: true, align: "center", ...themed(theme, { color }) }, `${slot}:value`));
    });
    return { id: newId(), type: "custom", layoutId: "areaVolume", title, source: "areaVolume", transition: "fade", elements: els };
}

// "Label" / "value" pairs of a card slide (Area Wise Volume): [label without its colon, value], in card order.
export function statRows(s: Slide): string[][] {
    const by = new Map<number, { label?: string; value?: string }>();
    for (const e of s.elements) {
        const m = e.kind === "text" ? new RegExp(`^${STAT_SLOT}(\\d+):(label|value)$`).exec(e.slot ?? "") : null;
        if (!m || e.kind !== "text") continue;
        const k = Number(m[1]);
        const r = by.get(k) ?? {};
        r[m[2] as "label" | "value"] = e.text.trim();
        by.set(k, r);
    }
    return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => [(r.label ?? "").replace(/\s*:\s*$/, "").trim(), r.value ?? ""]).filter((r) => r[0] || r[1]);
}
