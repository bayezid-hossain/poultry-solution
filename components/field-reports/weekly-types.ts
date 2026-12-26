import type { WeeklyDay } from "@/lib/field-reports/weekly";

/** A saved weekly report as the officer/management routers return it. */
export type WeeklyReport = {
    id: string;
    officerId: string;
    officerName: string | null;
    weekStart: string;
    weekEnd: string;
    days: WeeklyDay[];
    feedCondition: string;
    marketCondition: string;
    docPlan: string;
    remarks: string;
    createdAt: string | Date;
    updatedAt: string | Date;
    totals: { newFarm: number; oldFarm: number; grand: number };
};

/** officer.weeklyReports.prefill output. */
export type WeeklyPrefill = {
    weekStart: string;
    weekEnd: string;
    days: WeeklyDay[];
    totals?: unknown;
    feedCondition: string;
    marketCondition: string;
    docPlan: string;
    remarks: string;
    existing: WeeklyReport | null;
};

/** "2026-12-19" or a Date-ish value -> "2026-12-19". */
export const ymdOf = (v: string | Date): string =>
    typeof v === "string" ? v.slice(0, 10) : `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
