// The colours offered wherever an officer picks a text, fill or chart colour: what they used lately,
// then the deck theme's colours, then a fixed set of standard colours (as PowerPoint's picker has).

export const STANDARD_COLOURS = [
    "#DC2626", // red
    "#EA580C", // orange
    "#FACC15", // yellow
    "#16A34A", // green
    "#0D9488", // teal
    "#2563EB", // blue
    "#7C3AED", // purple
    "#DB2777", // pink
    "#92400E", // brown
    "#6B7280", // grey
] as const;

const RECENT_MAX = 6;
let recent: string[] = [];

/** Remember a colour the officer picked; the newest comes first. Kept for the app session. */
export function rememberColour(c: string): void {
    const u = c.toUpperCase();
    recent = [u, ...recent.filter((x) => x !== u)].slice(0, RECENT_MAX);
}

export const recentColours = (): string[] => [...recent];

/** For tests. */
export function resetRecentColours(): void { recent = []; }

export type ColourGroup = { name: "Recent" | "Theme" | "Standard"; colours: string[] };

/** Groups in display order, each colour shown once (in the first group that has it), empty groups dropped. */
export function colourGroups(themeColours: string[], recentList: string[] = recent): ColourGroup[] {
    const seen = new Set<string>();
    const take = (list: readonly string[]) => list.map((c) => c.toUpperCase()).filter((c) => !seen.has(c) && (seen.add(c), true));
    const groups: ColourGroup[] = [
        { name: "Recent", colours: take(recentList) },
        { name: "Theme", colours: take(themeColours) },
        { name: "Standard", colours: take(STANDARD_COLOURS) },
    ];
    return groups.filter((g) => g.colours.length > 0);
}
