import type { NewFarmVisitInput } from "@/lib/field-reports/new-farm-visit";

/** A visit to a prospective farm that is not in the app (server row). */
export type NewFarmVisit = {
    id: string;
    officerId: string;
    officerName: string | null;
    visitDate: string; // YYYY-MM-DD
    location: string;
    farmerName: string;
    cap: number | null;
    feed: string | null;
    doc: string | null;
    company: string | null;
    note: string | null;
    createdAt: string | Date;
    updatedAt: string | Date;
};

export type NewFarmVisitSuggestions = {
    location: string[];
    feed: string[];
    doc: string[];
    company: string[];
};

export const toNewFarmVisitInput = (v: NewFarmVisit): NewFarmVisitInput => ({
    visitDate: v.visitDate,
    location: v.location ?? "",
    farmerName: v.farmerName ?? "",
    cap: v.cap ?? null,
    feed: v.feed ?? "",
    doc: v.doc ?? "",
    company: v.company ?? "",
    note: v.note ?? "",
});
