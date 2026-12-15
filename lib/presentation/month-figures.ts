// The deck month's headline numbers, computed once and shown on several slides: the DOC target, DOC placed ("DOC IN")
// and the achievement % (Monthly Target and Achievement, Area Wise Volume This Month, the deck month of This Year
// Month Wise Doc Placement and of Jan To Dec Broiler Performance), and DOC placed per area (Area Wise Volume, summing to
// DOC IN). Every slide reads them from here so they can never disagree. Pure.
import { realLocation } from "./generators";
import { effectiveTargets, type TargetMap } from "./targets";

type Placements = { farmers: { farmerId: string; totalDoc: number }[] };
type Farmers = { items: { id: string; location?: string | null }[] };
type Annual = { monthlyData: { monthNumber: number; chicksIn: number }[] };

export type AreaDoc = { name: string; doc: number };
export type MonthFigures = {
    month: string;          // "YYYY-MM"
    target: number;         // 0: no target typed for this month or any earlier one
    docIn: number;          // DOC placed in the month
    achievedPct: number | null;   // whole percent; null without a target
    areas: AreaDoc[];       // DOC placed per area, most first; sums to docIn when placements are known
};

// "124%", or "-" without a target.
export const pctText = (f: Pick<MonthFigures, "achievedPct">) => (f.achievedPct == null ? "-" : `${f.achievedPct}%`);

// DOC placed per area from this month's placements: locations grouped ignoring case and spaces, labelled with the
// spelling used most; farmers without a location under "Unknown area".
export function areaDoc(placements: Placements, farmers: Farmers): AreaDoc[] {
    const loc = new Map(farmers.items.map((x) => [x.id, realLocation(x.location)]));
    const groups = new Map<string, { total: number; spellings: Map<string, number> }>();
    for (const x of placements.farmers) {
        const spelling = loc.get(x.farmerId) || "Unknown area";
        const key = spelling.toLowerCase();
        const g = groups.get(key) ?? { total: 0, spellings: new Map<string, number>() };
        g.total += Number(x.totalDoc) || 0;
        g.spellings.set(spelling, (g.spellings.get(spelling) ?? 0) + 1);
        groups.set(key, g);
    }
    return [...groups.values()].map((g) => {
        let name = "", n = 0;
        for (const [sp, c] of g.spellings) if (c > n) { name = sp; n = c; }
        return { name, doc: g.total };
    }).filter((a) => a.doc > 0).sort((a, b) => b.doc - a.doc);
}

// The figures of `month`. DOC IN: the month's placement report total (`placedThisMonth`), else the sum of its farmers,
// else the annual report's chicks in for the month. Target: typed for the month, else carried forward (targets.ts).
export function monthFigures(month: string, d: { placements: Placements; farmers: Farmers; annual: Annual; placedThisMonth: number; targetHistory?: TargetMap }, typedTargets: TargetMap): MonthFigures {
    const year = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)) - 1;
    const target = effectiveTargets([d.targetHistory, typedTargets], year)[month] ?? 0;
    const areas = areaDoc(d.placements, d.farmers);
    const fromAreas = areas.reduce((n, a) => n + a.doc, 0);
    const fromAnnual = d.annual.monthlyData.find((r) => r.monthNumber === m)?.chicksIn ?? 0;
    const docIn = d.placedThisMonth > 0 ? d.placedThisMonth : fromAreas > 0 ? fromAreas : fromAnnual > 0 ? fromAnnual : 0;
    // the placement total and its farmers come from one report; should they ever differ, the rest is listed as such
    // so the area cards still add up to DOC IN
    if (fromAreas > 0 && docIn > fromAreas) areas.push({ name: "Unknown area", doc: docIn - fromAreas });
    return { month, target, docIn, achievedPct: target > 0 ? Math.round((docIn / target) * 100) : null, areas };
}

// The annual report with the deck month's chicks in set to DOC IN (a row is added when the report has none), so the
// month-wise DOC chart and the performance table show the same number as the target slides.
export function annualWithDocIn<A extends Annual>(annual: A, f: MonthFigures): A {
    const m = Number(f.month.slice(5, 7)) - 1;
    if (!(f.docIn > 0)) return annual;
    const has = annual.monthlyData.some((r) => r.monthNumber === m);
    if (has) return { ...annual, monthlyData: annual.monthlyData.map((r) => (r.monthNumber === m ? { ...r, chicksIn: f.docIn } : r)) };
    return annual;
}
