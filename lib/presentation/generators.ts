import { chartTableSlide, contentsSlide, tableSlides, textSlide } from "./layouts";
import { newId, type Slide, type TableMerge } from "./model";
import { themed, type Theme } from "./themes";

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
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
// Table cell for a number: blank instead of "NaN"/"Infinity" when the value is missing or broken.
const fmt = (n: number | null | undefined, digits?: number) => (n == null || !Number.isFinite(n) ? "" : digits == null ? String(n) : round(n, digits).toFixed(digits));
const pct = (placed: number, target: number) => (target > 0 ? `${Math.round((placed / target) * 100)}%` : "-");
// Local time on purpose: the officer reads the date in their own timezone.
const ddmmyyyy = (iso?: string | Date | null) => {
    if (!iso) return "";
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

export function docPlacementByMonth(a: Annual, targets: Record<string, number>, theme: Theme, year?: number): Slide {
    const y = year ?? new Date().getFullYear();
    const target = MONTHS_SHORT.map((_, i) => targets[`${y}-${String(i + 1).padStart(2, "0")}`] ?? null);
    return chartTableSlide({ title: "This Year Month Wise Doc Placement", chartType: "barTarget", categories: MONTHS_SHORT, series: [{ name: "Actual", values: byMonth(a, (r) => r.chicksIn) }, { name: "Target", values: target }], source: "docByMonth" }, theme);
}

export function targetVsAchievement(p: { placed: number; target: number }, theme: Theme): Slide {
    const s = chartTableSlide({ title: "Monthly Target and Achievement", chartType: "bar", categories: ["DOC Target", "DOC IN"], series: [{ name: "DOC", values: [p.target || null, p.placed] }], source: "targetVsAchievement" }, theme);
    s.elements.push({ id: newId(), kind: "text", text: `Target Achieved: ${pct(p.placed, p.target)}`, x: 880, y: 140, w: 336, h: 60, rotation: 0, z: 3, style: { fontSize: 20, bold: true, align: "right", ...themed(theme, { color: "titleColor" }) }, slot: "kpi" });
    return s;
}

export function feedByMonth(a: Annual, theme: Theme): Slide {
    const tons = byMonth(a, (r) => round((r.feedConsumption * KG_PER_BAG) / 1000, 1));
    return chartTableSlide({ title: "Monthly Feed Sale (Ton)", chartType: "bar", categories: MONTHS_SHORT, series: [{ name: "Ton", values: tons }], source: "feedByMonth" }, theme);
}

export function fcrByMonth(a: Annual, theme: Theme): Slide {
    return chartTableSlide({ title: "Yearly FCR record", chartType: "line", categories: MONTHS_SHORT, series: [{ name: "FCR", values: byMonth(a, (r) => round(r.fcr)) }], source: "fcrByMonth" }, theme);
}

export function priceSummary(a: Annual, policies: { effectiveFrom: string | Date; baseSellPrice: string }[], year: number, theme: Theme): Slide {
    const ours = MONTHS_SHORT.map((_, i) => {
        const endOfMonth = new Date(year, i + 1, 0, 23, 59, 59);
        const p = policies.filter((x) => new Date(x.effectiveFrom) <= endOfMonth).sort((x, y) => +new Date(y.effectiveFrom) - +new Date(x.effectiveFrom))[0];
        return p ? Number(p.baseSellPrice) : null;
    });
    return chartTableSlide({ title: "My Area Yearly Price Summary", chartType: "line", categories: MONTHS_SHORT, series: [{ name: "Our Price", values: ours }, { name: "Avg Price", values: byMonth(a, (r) => round(r.averagePrice)) }], source: "priceSummary" }, theme);
}

export function annualPerformance(a: Annual, theme: Theme): Slide[] {
    const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const rows = [["Month", "Chicks In", "Chicks Sold", "Age (days)", "Bird Weight", "Feed (Ton)", "Survival %", "EPI", "FCR", "Price"]];
    for (const r of [...a.monthlyData].sort((x, y) => x.monthNumber - y.monthNumber)) {
        if (!r.chicksIn && !r.chicksSold) continue;
        rows.push([names[r.monthNumber] ?? "", fmt(r.chicksIn), fmt(r.chicksSold), fmt(r.averageAge, 2), fmt(r.totalBirdWeight, 0), fmt((r.feedConsumption * KG_PER_BAG) / 1000, 1), fmt(r.survivalRate, 2), fmt(r.epi, 0), fmt(r.fcr, 2), fmt(r.averagePrice, 2)]);
    }
    return tableSlides({ title: "Jan To Dec Broiler Performance", rows, headerRow: true, rowsPerSlide: 13, source: "annualPerformance" }, theme);
}

export function productionRecord(rows: { farmerName: string; doc: number; survivalRate: number; averageWeight: number; fcr: number; epi: number; age: number }[], theme: Theme): Slide[] {
    const t = [["Farmer", "DOC", "Surv. %", "Avg Wt (kg)", "FCR", "EPI", "Age"], ...rows.map((r) => [r.farmerName, fmt(r.doc), Number.isFinite(r.survivalRate) ? `${fmt(r.survivalRate, 2)}%` : "", fmt(r.averageWeight, 2), fmt(r.fcr, 2), fmt(r.epi, 2), fmt(r.age, 2)])];
    return tableSlides({ title: "This Month Production Record", rows: t, headerRow: true, rowsPerSlide: 13, source: "productionRecord" }, theme);
}

type Active = { items: { farmerId: string; farmerName: string; farmerLocation?: string | null; doc: number; age: number; farmerMainStock?: number | null; mainStockUpdatedAt?: string | Date | null }[] };
// One row per running cycle, sorted by farmer then age. A farmer with several cycles has the farmer-level cells
// (name, main stock, last stock update) merged down over their cycle rows, as in the officers' own reports.
export function runningStock(active: Active, theme: Theme): Slide[] {
    const sorted = [...active.items].sort((a, b) => a.farmerName.localeCompare(b.farmerName) || a.age - b.age);
    const rows = [["Farmer", "DOC", "Age", "Main Stock (bags)", "Last Stock Updated"]];
    const merges: TableMerge[] = [];
    let start = 1;
    sorted.forEach((c, i) => {
        const first = i === 0 || sorted[i - 1].farmerId !== c.farmerId;
        if (first) start = rows.length;
        rows.push([first ? c.farmerName : "", fmt(c.doc), fmt(c.age), first ? fmt(Number(c.farmerMainStock ?? 0), 2) : "", first ? ddmmyyyy(c.mainStockUpdatedAt) : ""]);
        const last = i === sorted.length - 1 || sorted[i + 1].farmerId !== c.farmerId;
        const span = rows.length - start;
        if (last && span > 1) for (const col of [0, 3, 4]) merges.push({ r: start, c: col, rowSpan: span, colSpan: 1 });
    });
    return tableSlides({ title: "Doc and Feed Stock and Running Doc Input In This Month", rows, headerRow: true, rowsPerSlide: 14, source: "runningStock", merges }, theme);
}

type Farmers = { items: { id: string; name: string; location?: string | null; activeCyclesCount: number }[] };
export function emptyFarmers(f: Farmers, theme: Theme): Slide[] {
    const empty = f.items.filter((x) => x.activeCyclesCount === 0).sort((a, b) => a.name.localeCompare(b.name));
    const rows = [["SL No", "Farm Name", "CV Code", "Quantity", "Location"], ...empty.map((x, i) => [String(i + 1), x.name, "", "", x.location || "-"])];
    return tableSlides({ title: "Empty Farmer List", rows, headerRow: true, rowsPerSlide: 14, source: "emptyFarmers" }, theme);
}

export function areaVolume(placements: { farmers: { farmerId: string; totalDoc: number }[] }, f: Farmers, p: { placed: number; target: number }, theme: Theme): Slide {
    // Group "Bhaluka", " bhaluka ", "BHALUKA" together; show the spelling used most (ties: first seen).
    const keyOf = (l: string) => l.trim().replace(/\s+/g, " ").toLowerCase();
    const loc = new Map(f.items.map((x) => [x.id, realLocation(x.location)]));
    const groups = new Map<string, { total: number; spellings: Map<string, number> }>();
    for (const x of placements.farmers) {
        const spelling = loc.get(x.farmerId) || "Unknown area";
        const key = keyOf(spelling);
        const g = groups.get(key) ?? { total: 0, spellings: new Map<string, number>() };
        g.total += x.totalDoc;
        g.spellings.set(spelling, (g.spellings.get(spelling) ?? 0) + 1);
        groups.set(key, g);
    }
    const totals = new Map<string, number>();
    for (const g of groups.values()) {
        let best = "", n = 0;
        for (const [sp, c] of g.spellings) if (c > n) { best = sp; n = c; }
        totals.set(best, g.total);
    }
    const lines = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([a, v]) => `${a}: ${v} Pcs`);
    const body = [`Actual Target: ${p.target || "-"} Pcs`, `Doc Input : ${p.placed} Pcs`, `Targets Achievement : ${pct(p.placed, p.target)}`, "", ...lines].join("\n");
    return textSlide({ title: "Area Wise Volume This Month", body, source: "areaVolume" }, theme);
}
