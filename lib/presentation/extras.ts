// Extra report data for the automatic slides (backend `officer.reports.presentationExtras`, feed-reminder-up).
// The server's rows are read defensively: a malformed row is dropped, not thrown on, and lists are capped, so an
// older or newer server can never break deck building. Pure: used by the app and the tests.

export type MonthFarmers = { month: number; farmers: { name: string; capacity: number | null }[] };
export type PresentationExtras = {
    feedSalesByMonth: { month: number; bags: number; tons: number }[];                     // month 1-12 of the deck year
    farmCapacity: { farmerId: string; capacity: number }[];                                // largest DOC placed per farmer
    // lastCycleEnd: "YYYY-MM-DD" (Dhaka date), null when the farm never had a cycle (daysEmpty then counts from creation)
    emptyFarmers: { farmerId: string; name: string; location: string; capacity: number | null; lastCycleEnd: string | null; feedLeftTons: number | null; daysEmpty: number | null }[];
    visitsByMonth: { month: number; visits: number; visitDays: number; avgPerDay: number }[];
    problemsByMonth: { month: number; items: string[] }[];
    additions: MonthFarmers[];
    cancellations: MonthFarmers[];
    customers: { party: string; location: string; birds: number; saleDays: number; perDay: number }[];
};

const MAX_ROWS = 500;
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_ROWS) : []);
// Numbers may arrive as strings (decimal columns).
const num = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : null;
};
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const monthOf = (v: unknown): number | null => {
    const m = num(v);
    return m != null && Number.isInteger(m) && m >= 1 && m <= 12 ? m : null;
};
// Dates: the server sends a Dhaka calendar date "YYYY-MM-DD" (kept as it is, no timezone shift); anything else
// that parses becomes an ISO time.
const isoOf = (v: unknown): string | null => {
    if (v == null || v === "") return null;
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const d = v instanceof Date ? v : new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
function rows<T>(v: unknown, read: (r: Record<string, unknown>) => T | null): T[] {
    const out: T[] = [];
    for (const x of list(v)) {
        const r = obj(x);
        const y = r ? read(r) : null;
        if (y != null) out.push(y);
    }
    return out;
}
const monthFarmers = (v: unknown): MonthFarmers[] => rows(v, (r) => {
    const month = monthOf(r.month);
    if (month == null) return null;
    const farmers = rows(r.farmers, (f) => {
        const name = str(f.name);
        return name ? { name, capacity: num(f.capacity) } : null;
    });
    return { month, farmers };
});

// The server's answer as PresentationExtras; undefined when it is not an object (no answer, older server).
export function normalizeExtras(raw: unknown): PresentationExtras | undefined {
    const r = obj(raw);
    if (!r) return undefined;
    return {
        feedSalesByMonth: rows(r.feedSalesByMonth, (x) => {
            const month = monthOf(x.month), tons = num(x.tons), bags = num(x.bags);
            if (month == null || (tons == null && bags == null)) return null;
            return { month, bags: bags ?? 0, tons: tons ?? ((bags ?? 0) * 50) / 1000 };
        }),
        farmCapacity: rows(r.farmCapacity, (x) => {
            const farmerId = str(x.farmerId, 64), capacity = num(x.capacity);
            return farmerId && capacity != null ? { farmerId, capacity } : null;
        }),
        emptyFarmers: rows(r.emptyFarmers, (x) => {
            const name = str(x.name);
            if (!name) return null;
            return { farmerId: str(x.farmerId, 64), name, location: str(x.location), capacity: num(x.capacity), lastCycleEnd: isoOf(x.lastCycleEnd), feedLeftTons: num(x.feedLeftTons), daysEmpty: num(x.daysEmpty) };
        }),
        visitsByMonth: rows(r.visitsByMonth, (x) => {
            const month = monthOf(x.month);
            if (month == null) return null;
            const visits = num(x.visits) ?? 0, visitDays = num(x.visitDays) ?? 0;
            return { month, visits, visitDays, avgPerDay: num(x.avgPerDay) ?? (visitDays > 0 ? visits / visitDays : 0) };
        }),
        problemsByMonth: rows(r.problemsByMonth, (x) => {
            const month = monthOf(x.month);
            if (month == null) return null;
            return { month, items: list(x.items).map((i) => str(i, 60)).filter(Boolean).slice(0, 4) };
        }),
        additions: monthFarmers(r.additions),
        cancellations: monthFarmers(r.cancellations),
        customers: rows(r.customers, (x) => {
            const party = str(x.party);
            if (!party) return null;
            return { party, location: str(x.location), birds: num(x.birds) ?? 0, saleDays: num(x.saleDays) ?? 0, perDay: num(x.perDay) ?? 0 };
        }).slice(0, 20),
    };
}
