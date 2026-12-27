/** Local shapes for the Download Reports builders (tRPC types may resolve to `any` until the backend deploys). */
import type { VisitListItem } from "@/components/farmer-visits/visit-card";
import type { SheetRow } from "@/lib/money/statement-sheet";

/** One farmer's statement for the period, as officer/management.money.statements return it. */
export type FarmerStatement = {
    farmerId: string;
    officerId: string;
    officerName: string;
    farmer: { code: string | null; name: string; location: string | null };
    from: Date | string;
    to: Date | string;
    opening: number;
    /** Same rows as the single-farmer statement (dates may arrive as strings). */
    rows: (Omit<SheetRow, "date"> & { date: Date | string })[];
    totalKg: number;
    closing: number;
    status: "Owes" | "Advance" | "Settled";
};

export type MoneyStatements = { farmers: FarmerStatement[] };

/** A running-farm visit as farmerVisits.exportList returns it (sorted officer, farmer, date). */
export type FarmerVisitExportItem = VisitListItem & { officerId: string; officerName: string | null };

/** An officer as management.performanceReports.getOfficersInOrg returns it. */
export type OrgOfficer = { id: string; name: string; branchName?: string | null; mobile?: string | null };
