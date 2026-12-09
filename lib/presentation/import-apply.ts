// Turns a reviewed import into the officer's deck. Same rules as "From last month": slides marked with a report
// source are regenerated from the officer's data (one fresh set where the first of them was), every other slide
// is copied with last month's label ("November - 2026") changed to the new month.
import type { Deck } from "./model";
import type { ImportResult } from "./pptx-import";
import { carryOver, EMPTY_AUTO, type AutoData } from "./templates";

// "2026-11" -> "2026-12"; "2026-12" -> "2027-01".
export function nextMonth(month: string): string {
    const [y, m] = month.split("-").map(Number);
    return m >= 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

// The month a new import starts with: the month after the file's month, else the current month.
export const defaultImportMonth = (fileMonth: string | null, now = new Date()) =>
    fileMonth ? nextMonth(fileMonth) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

/**
 * `update`: indexes of recognised slides whose "Update from my data" switch is on. `auto` is the officer's report
 * data for `month` (only read when `update` is not empty; pass EMPTY_AUTO otherwise).
 */
export function applyImportChoices(result: ImportResult, p: { month: string; update: Set<number>; auto?: AutoData; title?: string }): Deck {
    const prev: Deck = {
        ...result.deck,
        // The file's own month, so carryOver relabels "November - 2026" to the chosen month.
        month: result.fileMonth ?? p.month,
        slides: result.deck.slides.map((s, i) => {
            const source = p.update.has(i) ? result.report[i]?.recognisedSource : undefined;
            const { source: _old, ...rest } = s;
            return source ? { ...rest, source } : rest;
        }),
    };
    const deck = carryOver(prev, { month: p.month, auto: p.update.size ? p.auto ?? EMPTY_AUTO : EMPTY_AUTO, targets: {} });
    // Not carried from a deck on this phone.
    const { carriedFromDeckId: _c, ...rest } = deck;
    return p.title ? { ...rest, title: p.title } : rest;
}
