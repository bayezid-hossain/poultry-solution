// Turns a reviewed import into the officer's deck. Same rules as "From last month": recognised report slides are
// regenerated from the officer's data (one fresh set where the first of them was) when the review's switch is on,
// every other slide is copied with last month's label ("November - 2026") changed to the new month.
import { replaceDrawnChart } from "./drawn-chart";
import { linkImportedCharts } from "./import-link";
import type { Deck } from "./model";
import { guessMonthWithoutYear } from "./month-label";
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
 * `updateReports`: the review's one "Update report slides from my data" switch. On, every recognised report slide
 * is rebuilt from `auto` (the officer's report data for `month`; only read when on, pass EMPTY_AUTO otherwise).
 * Off, they stay as imported but remember their report (`reportSource`), so "Update from my data" on one slide
 * can still rebuild it later.
 */
export function applyImportChoices(result: ImportResult, p: { month: string; updateReports: boolean; auto?: AutoData; title?: string; fillDrawn?: number[] }): Deck {
    const prev: Deck = {
        ...result.deck,
        // The file's own month, so carryOver relabels "November - 2026" to the chosen month. A file that names its
        // month without a year ("Doc Placement October") is read as that month before the chosen one.
        month: result.fileMonth ?? guessMonthWithoutYear(result.deck.slides.map((s) => s.title ?? ""), p.month) ?? p.month,
        // a chart and the table showing its numbers are linked cell by cell (import-link.ts); a chart drawn with shapes
        // becomes a real linked chart when it agrees with its table, or when the officer chose to fill the table from it
        // (`fillDrawn`: slide indexes; drawn-chart.ts)
        slides: result.deck.slides.map((s, i) => linkImportedCharts(replaceDrawnChart(s, !!p.fillDrawn?.includes(i)))).map((s, i) => {
            const recognised = result.report[i]?.recognisedSource;
            const { source: _old, reportSource: _r, ...rest } = s;
            if (!recognised) return rest;
            return p.updateReports ? { ...rest, source: recognised } : { ...rest, reportSource: recognised };
        }),
    };
    const deck = carryOver(prev, { month: p.month, auto: p.updateReports ? p.auto ?? EMPTY_AUTO : EMPTY_AUTO, targets: {} });
    // Not carried from a deck on this phone.
    const { carriedFromDeckId: _c, ...rest } = deck;
    return p.title ? { ...rest, title: p.title } : rest;
}
