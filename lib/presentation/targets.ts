// DOC targets carry forward. Targets are only typed by the officer ("YYYY-MM" -> DOCs, kept in each deck's
// `targets`); the target a month shows is the one typed for it, else the latest one typed for an earlier month
// (across years). Months before the first typed target have none. Decks store only typed targets; the effective
// ones are computed when slides are generated. Pure.

export type TargetMap = Record<string, number>;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// Typed targets from several decks in one map; a later map wins for the same month (pass oldest first, the
// current deck last). Bad keys and non-positive / non-numeric values are ignored.
export function mergeTargets(maps: (TargetMap | null | undefined)[]): TargetMap {
    const out: TargetMap = {};
    for (const m of maps) {
        if (!m) continue;
        for (const [k, v] of Object.entries(m)) if (MONTH.test(k) && typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
}

// The target for `month`: typed for it, else the latest typed for an earlier month; undefined when none.
export function latestTarget(maps: (TargetMap | null | undefined)[], month: string): number | undefined {
    const all = mergeTargets(maps);
    if (all[month] != null) return all[month];
    const earlier = Object.keys(all).filter((k) => k < month).sort();
    return earlier.length ? all[earlier[earlier.length - 1]] : undefined;
}

// Effective targets for the 12 months of `year` ("YYYY-01".."YYYY-12"), the step-function fill above.
export function effectiveTargets(maps: (TargetMap | null | undefined)[], year: number): TargetMap {
    const all = mergeTargets(maps);
    const out: TargetMap = {};
    for (let m = 1; m <= 12; m++) {
        const key = `${year}-${String(m).padStart(2, "0")}`;
        const t = latestTarget([all], key);
        if (t != null) out[key] = t;
    }
    return out;
}

// Typed targets of every saved deck (summaries carry `targets`), oldest edit first so newer decks win.
export function targetHistory(decks: { updatedAt: string; targets?: TargetMap }[]): TargetMap {
    return mergeTargets([...decks].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).map((d) => d.targets));
}
