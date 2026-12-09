export type Theme = {
    id: string;
    name: string;
    background: string;
    titleBackground: string;     // title and section slides
    titleColor: string;
    bodyColor: string;
    mutedColor: string;
    accent: string;
    accent2: string;
    onAccent: string;
    tableHeaderFill: string;
    tableHeaderColor: string;
    tableStripe: string;
    chartColors: string[];
    titleFont: string;
    bodyFont: string;
};

// Matches the reference monthly deck (New Hope green).
export const NEW_HOPE_GREEN: Theme = {
    id: "newhope",
    name: "New Hope Green",
    background: "#F7FAF7",
    titleBackground: "#14432A",
    titleColor: "#1F5F3A",
    bodyColor: "#1F2933",
    mutedColor: "#5B6770",
    accent: "#7DC142",
    accent2: "#1F5F3A",
    onAccent: "#FFFFFF",
    tableHeaderFill: "#1F5F3A",
    tableHeaderColor: "#FFFFFF",
    tableStripe: "#EEF6EA",
    chartColors: ["#7DC142", "#1F5F3A", "#F2A93B", "#3B82F6"],
    titleFont: "Calibri",
    bodyFont: "Calibri",
};

const THEMES: Record<string, Theme> = { [NEW_HOPE_GREEN.id]: NEW_HOPE_GREEN };
export const getTheme = (id: string): Theme => THEMES[id] ?? NEW_HOPE_GREEN;
export const listThemes = (): Theme[] => Object.values(THEMES);

// Colour choices offered for text, fills, chart series and single words: the theme palette plus black and white.
export const themeSwatches = (t: Theme): string[] =>
    [...new Set([t.titleColor, t.bodyColor, t.mutedColor, t.accent, t.accent2, ...t.chartColors, "#000000", "#FFFFFF"].map((c) => c.toUpperCase()))];
