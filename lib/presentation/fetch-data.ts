import type { trpc } from "@/lib/trpc";
import { fetchPresentationExtras } from "./extras-client";
import type { AutoData } from "./templates";

type Utils = ReturnType<typeof trpc.useUtils>;

// Why report data cannot be fetched yet: an officer without an approved organization never gets an orgId,
// so "still loading" would be wrong for them. (Importing a .pptx still works without one.)
export function noOrgMessage(membership: { status?: string | null } | null | undefined): string {
    const s = membership?.status;
    return s === "NO_ORG" || s === "PENDING" || s === "REJECTED"
        ? "Join an organization to build slides from your reports."
        : "Your organization is still loading. Try again in a moment.";
}

const PAGE_SIZE = 200;

// listActive and listWithStock are paginated ({ items, total }). Read every page so
// large officers are not cut off.
async function allPages<T>(fetchPage: (page: number) => Promise<{ items: T[]; total: number | string }>): Promise<{ items: T[] }> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
        const res = await fetchPage(page);
        items.push(...res.items);
        if (res.items.length < PAGE_SIZE || items.length >= Number(res.total)) break;
    }
    return { items };
}

// Offset paging can repeat a row when the list changes between page reads; keep the first of each id.
function uniqueById<T>(res: { items: T[] }): { items: T[] } {
    const seen = new Set<unknown>();
    return {
        items: res.items.filter((r) => {
            const id = (r as { id?: unknown } | null)?.id;
            if (id == null) return true;
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
        }),
    };
}

// Officer-scoped data for one month ("YYYY-MM"). All procedures resolve the officer from the session.
export async function fetchAutoData(utils: Utils, orgId: string, month: string): Promise<AutoData> {
    const year = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7)); // 1-12
    const [annual, production, placements, active, farmers, policies, extras] = await Promise.all([
        utils.officer.performanceReports.getAnnualPerformance.fetch({ year }),
        utils.officer.performanceReports.getMonthlyProductionRecord.fetch({ year, month: m - 1 }), // month is 0-11 here
        utils.officer.reports.getMonthlyDocPlacements.fetch({ month: m, year }),                   // month is 1-12 here
        allPages((page) => utils.officer.cycles.listActive.fetch({ orgId, page, pageSize: PAGE_SIZE })).then(uniqueById),
        allPages((page) => utils.officer.farmers.listWithStock.fetch({ orgId, page, pageSize: PAGE_SIZE })).then(uniqueById),
        utils.officer.pricePolicies.list.fetch({ orgId }).catch(() => []),
        // feed deliveries, capacities, empty farms, visits, problems, additions, cancellations, customers;
        // undefined on an older server (the slides then fall back to the reports above)
        fetchPresentationExtras(utils, year, m),
    ]);
    const auto = {
        annual,
        production,
        placements,
        active,
        farmers,
        policies,
        extras,
        placedThisMonth: (placements as any)?.summary?.totalDoc ?? 0,
    };
    // API rows carry Date objects and extra fields; the generators only read the subset AutoData names.
    return auto as unknown as AutoData;
}
