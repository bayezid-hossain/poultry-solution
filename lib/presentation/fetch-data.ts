import type { trpc } from "@/lib/trpc";
import type { AutoData } from "./templates";

type Utils = ReturnType<typeof trpc.useUtils>;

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

// Officer-scoped data for one month ("YYYY-MM"). All procedures resolve the officer from the session.
export async function fetchAutoData(utils: Utils, orgId: string, month: string): Promise<AutoData> {
    const year = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7)); // 1-12
    const [annual, production, placements, active, farmers, policies] = await Promise.all([
        utils.officer.performanceReports.getAnnualPerformance.fetch({ year }),
        utils.officer.performanceReports.getMonthlyProductionRecord.fetch({ year, month: m - 1 }), // month is 0-11 here
        utils.officer.reports.getMonthlyDocPlacements.fetch({ month: m, year }),                   // month is 1-12 here
        allPages((page) => utils.officer.cycles.listActive.fetch({ orgId, page, pageSize: PAGE_SIZE })),
        allPages((page) => utils.officer.farmers.listWithStock.fetch({ orgId, page, pageSize: PAGE_SIZE })),
        utils.officer.pricePolicies.list.fetch({ orgId }).catch(() => []),
    ]);
    const auto = {
        annual,
        production,
        placements,
        active,
        farmers,
        policies,
        placedThisMonth: (placements as any)?.summary?.totalDoc ?? 0,
    };
    // API rows carry Date objects and extra fields; the generators only read the subset AutoData names.
    return auto as unknown as AutoData;
}
