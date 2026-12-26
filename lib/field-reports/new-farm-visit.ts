export type NewFarmVisitInput = {
    visitDate: string; // YYYY-MM-DD
    location: string;
    farmerName: string;
    cap: number | null;
    feed: string;
    doc: string;
    company: string;
    note: string;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-26" -> "26 December 26" (plain calendar date, no timezone shift). */
export function visitDateLabel(ymd: string) {
    const [y, m, d] = ymd.split("-").map(Number);
    return `${d} ${MONTHS[m - 1]} ${String(y % 100).padStart(2, "0")}`;
}

/** WhatsApp-style message officers send after visiting a prospective farm. */
export function newFarmVisitMessage(v: NewFarmVisitInput): string {
    const t = (s: string) => (s ?? "").trim();
    const lines = [
        `Date: ${visitDateLabel(t(v.visitDate))}`,
        "",
        "New farm visit",
        `Location: ${t(v.location)}`,
        `Farmer name: ${t(v.farmerName)}`,
        `Cap: ${v.cap == null ? "" : `${v.cap} pcs`}`,
        `Feed: ${t(v.feed)}`,
        `Doc: ${t(v.doc)}`,
        `Company : ${t(v.company)}`,
    ];
    const note = t(v.note);
    if (note) lines.push("", note);
    return lines.join("\n");
}
