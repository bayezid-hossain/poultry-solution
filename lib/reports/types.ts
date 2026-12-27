/** Local shapes for the Download Reports builders (tRPC types may resolve to `any` until the backend deploys). */

export type MoneySummaryRow = {
    farmerId: string;
    code: string | null;
    name: string;
    location: string | null;
    opening: number;
    sales: number;
    security: number;
    balance: number;
    status: "Owes" | "Advance" | "Settled";
    canAsk: number | null;
};

export type MoneySummaryTotals = {
    sales: number;
    security: number;
    balance: number;
    toCollect: number;
    advance: number;
    farmersOwing: number;
};

export type MoneySummary = { rows: MoneySummaryRow[]; totals: MoneySummaryTotals };

export type MoneySummaryOfficer = MoneySummary & { officerId: string; officerName: string };

/** management.money.summaryReport without officerId. */
export type MoneySummaryByOfficer = { officers: MoneySummaryOfficer[] };

/** An officer as management.performanceReports.getOfficersInOrg returns it. */
export type OrgOfficer = { id: string; name: string; branchName?: string | null; mobile?: string | null };
