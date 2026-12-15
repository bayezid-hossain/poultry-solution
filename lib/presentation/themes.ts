import type { Deck, ElementStyle, Slide, SlideElement, TextRun } from "./model";

export type Theme = {
    id: string;
    name: string;
    background: string;
    titleBackground: string;     // title and section slides
    titleColor: string;          // slide titles on content slides
    bodyColor: string;
    mutedColor: string;
    accent: string;
    accent2: string;
    onAccent: string;            // text on accent / accent2 fills
    onTitle: string;             // text on the title background (title and section slides)
    onTitleMuted: string;        // secondary text on the title background
    tableHeaderFill: string;
    tableHeaderColor: string;
    tableStripe: string;         // even table rows, card fills
    tableRow: string;            // odd table rows
    tableBorder: string;
    gridColor: string;           // chart grid lines
    cardFill: string;            // photo cards
    cardBorder: string;          // borders of cards and photo cards
    chartColors: string[];
    titleFont: string;
    bodyFont: string;
    // Colours written by earlier versions of the templates that are not tokens of their own (theme switch
    // of decks made before roles were recorded): colour -> role.
    legacyColors?: Record<string, ColorRole>;
};

// Every colour token of a theme. A role is a token, optionally with an alpha byte: "accent@40".
export const COLOR_TOKENS = [
    "background", "titleBackground", "titleColor", "bodyColor", "mutedColor", "accent", "accent2", "onAccent", "onTitle", "onTitleMuted",
    "tableHeaderFill", "tableHeaderColor", "tableStripe", "tableRow", "tableBorder", "gridColor", "cardFill", "cardBorder",
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];
// The theme's chart colours as roles: "chart1" is chartColors[0] (wrapping round), e.g. the area cards' colours.
export type ChartToken = "chart1" | "chart2" | "chart3" | "chart4";
export type ColorRole = ColorToken | ChartToken | `${ColorToken | ChartToken}@${string}`;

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
    onTitle: "#FFFFFF",
    onTitleMuted: "#CFE7C4",
    tableHeaderFill: "#1F5F3A",
    tableHeaderColor: "#FFFFFF",
    tableStripe: "#EEF6EA",
    tableRow: "#FFFFFF",
    tableBorder: "#D7E0D9",
    gridColor: "#E3E8E4",
    cardFill: "#FFFFFF",
    cardBorder: "#D7E6D2",
    chartColors: ["#7DC142", "#1F5F3A", "#F2A93B", "#3B82F6"],
    titleFont: "Calibri",
    bodyFont: "Calibri",
    legacyColors: { "#DDEBD8": "onTitleMuted" },
};

// Charcoal slides, light text, teal and amber accents. Good for dim rooms and projectors with strong contrast.
export const DARK: Theme = {
    id: "dark",
    name: "Dark",
    background: "#1E2329",
    titleBackground: "#111418",
    titleColor: "#F5F7FA",
    bodyColor: "#E4E8EE",
    mutedColor: "#A3ADB8",
    accent: "#4FC3A1",
    accent2: "#F2B544",
    onAccent: "#111418",
    onTitle: "#FFFFFF",
    onTitleMuted: "#A3ADB8",
    tableHeaderFill: "#4FC3A1",
    tableHeaderColor: "#111418",
    tableStripe: "#2A3139",
    tableRow: "#222830",
    tableBorder: "#3A424C",
    gridColor: "#38414B",
    cardFill: "#2A3139",
    cardBorder: "#3A424C",
    chartColors: ["#4FC3A1", "#F2B544", "#7AA7FF", "#F27D72"],
    titleFont: "Calibri",
    bodyFont: "Calibri",
};

// White slides, near-black type, one vermilion accent. Title slides are light grey.
export const LIGHT_MINIMAL: Theme = {
    id: "minimal",
    name: "Light Minimal",
    background: "#FFFFFF",
    titleBackground: "#F3F4F6",
    titleColor: "#111827",
    bodyColor: "#1F2937",
    mutedColor: "#6B7280",
    accent: "#D9462A",
    accent2: "#374151",
    onAccent: "#FFFFFF",
    onTitle: "#111827",
    onTitleMuted: "#4B5563",
    tableHeaderFill: "#111827",
    tableHeaderColor: "#FFFFFF",
    tableStripe: "#F3F4F6",
    tableRow: "#FFFFFF",
    tableBorder: "#E5E7EB",
    gridColor: "#E5E7EB",
    cardFill: "#F9FAFB",
    cardBorder: "#E5E7EB",
    chartColors: ["#374151", "#D9462A", "#9CA3AF", "#2563EB"],
    titleFont: "Calibri Light",
    bodyFont: "Calibri",
};

// Navy title slides, blue accents on a cool white.
export const CORPORATE_BLUE: Theme = {
    id: "corporate",
    name: "Corporate Blue",
    background: "#F7F9FC",
    titleBackground: "#0B2E59",
    titleColor: "#0B3D7A",
    bodyColor: "#1F2933",
    mutedColor: "#5B6770",
    accent: "#4A9BFF",
    accent2: "#0B3D7A",
    onAccent: "#FFFFFF",
    onTitle: "#FFFFFF",
    onTitleMuted: "#BFD3EE",
    tableHeaderFill: "#0B3D7A",
    tableHeaderColor: "#FFFFFF",
    tableStripe: "#EAF1FB",
    tableRow: "#FFFFFF",
    tableBorder: "#D3DDEA",
    gridColor: "#E1E7EF",
    cardFill: "#FFFFFF",
    cardBorder: "#D3DDEA",
    chartColors: ["#2F80ED", "#0B3D7A", "#F2994A", "#27AE60"],
    titleFont: "Calibri",
    bodyFont: "Calibri",
};

const THEMES: Record<string, Theme> = Object.fromEntries([NEW_HOPE_GREEN, DARK, LIGHT_MINIMAL, CORPORATE_BLUE].map((t) => [t.id, t]));
export const getTheme = (id: string): Theme => THEMES[id] ?? NEW_HOPE_GREEN;
export const listThemes = (): Theme[] => Object.values(THEMES);

// Colour choices offered for text, fills, chart series and single words: the theme palette plus black and white.
export const themeSwatches = (t: Theme): string[] =>
    [...new Set([t.titleColor, t.bodyColor, t.mutedColor, t.accent, t.accent2, ...t.chartColors, "#000000", "#FFFFFF"].map((c) => c.toUpperCase()))];

// ---------------------------------------------------------------- roles

const isToken = (k: string): k is ColorToken => (COLOR_TOKENS as readonly string[]).includes(k);

// "accent@40" -> theme.accent + "40". Unknown token -> undefined.
export function roleColor(theme: Theme, role: string): string | undefined {
    const [token, alpha] = role.split("@");
    const chart = /^chart([1-9])$/.exec(token);
    const base = chart ? theme.chartColors[(Number(chart[1]) - 1) % theme.chartColors.length] : isToken(token) ? theme[token] : undefined;
    if (!base) return undefined;
    return alpha ? `${base}${alpha}` : base;
}

type ColorProp = "color" | "fill" | "borderColor";
const PROPS: ColorProp[] = ["color", "fill", "borderColor"];

// Style colours taken from the theme, with their roles recorded so a theme switch can follow them.
export function themed(theme: Theme, roles: Partial<Record<ColorProp, ColorRole>>): Pick<ElementStyle, ColorProp | "roles"> {
    const out: Pick<ElementStyle, ColorProp | "roles"> = { roles: {} };
    for (const p of PROPS) {
        const r = roles[p];
        if (!r) continue;
        out[p] = roleColor(theme, r);
        out.roles![p] = r;
    }
    return out;
}

// A run coloured with a theme colour.
export const themedRun = (theme: Theme, t: string, role: ColorRole, extra: Omit<TextRun, "t" | "c" | "cr"> = {}): TextRun =>
    ({ t, ...extra, c: roleColor(theme, role), cr: role });

const same = (a?: string, b?: string) => !!a && !!b && a.toUpperCase() === b.toUpperCase();

// Old decks: which role does this colour most likely play? Title and section slides read white as text on the
// title background; content slides as a card or as text on an accent fill.
const PRIORITY: Record<"title" | "content", Record<ColorProp, ColorToken[]>> = {
    title: {
        color: ["onTitle", "onTitleMuted", "accent", "titleColor", "bodyColor", "mutedColor", "accent2"],
        fill: ["onTitle", "accent", "accent2", "cardFill", "tableStripe"],
        borderColor: ["cardBorder", "accent", "tableBorder"],
    },
    content: {
        color: ["titleColor", "bodyColor", "mutedColor", "accent2", "accent", "onAccent", "onTitle"],
        fill: ["cardFill", "tableStripe", "accent", "accent2", "titleBackground", "tableHeaderFill"],
        borderColor: ["cardBorder", "tableBorder", "accent", "accent2"],
    },
};

// The role a colour of an element without recorded roles plays in `theme`, if any (alpha kept).
export function guessRole(theme: Theme, value: string | undefined, prop: ColorProp, slide: Pick<Slide, "type">): ColorRole | undefined {
    if (!value || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) return undefined;
    const base = value.slice(0, 7).toUpperCase(), alpha = value.length === 9 ? value.slice(7) : "";
    const ctx = slide.type === "title" || slide.type === "section" ? "title" : "content";
    let token: string | undefined = PRIORITY[ctx][prop].find((t) => same(theme[t], base)) ?? COLOR_TOKENS.find((t) => same(theme[t], base));
    if (!token && theme.legacyColors) token = Object.entries(theme.legacyColors).find(([c]) => same(c, base))?.[1];
    if (!token) return undefined;
    return (alpha ? `${token}@${alpha}` : token) as ColorRole;
}

// Roles of an element's colours: the recorded ones, or guessed from the colours (old decks).
export function rolesOf(el: Pick<SlideElement, "style">, theme: Theme, slide: Pick<Slide, "type">): NonNullable<ElementStyle["roles"]> {
    if (el.style.roles) return el.style.roles;
    const roles: NonNullable<ElementStyle["roles"]> = {};
    for (const p of PROPS) {
        const r = guessRole(theme, el.style[p], p, slide);
        if (r) roles[p] = r;
    }
    return roles;
}

// The officer picked a colour: set it and drop that property's role, so a theme switch keeps it.
export function pickColor(el: SlideElement, prop: ColorProp, value: string, theme: Theme, slide: Pick<Slide, "type">): ElementStyle {
    const roles = { ...rolesOf(el, theme, slide) };
    delete roles[prop];
    return { ...el.style, [prop]: value, roles };
}

// Is `v` still the colour `role` gives in `theme`? Old decks may hold one of the theme's legacy colours instead.
const holds = (theme: Theme, v: string, role: string, legacy: boolean) =>
    same(v, roleColor(theme, role)) || (legacy && !role.includes("@") && Object.entries(theme.legacyColors ?? {}).some(([c, r]) => r === role && same(c, v)));

function restyleElement(el: SlideElement, from: Theme, to: Theme, slide: Slide): SlideElement {
    if (el.kind === "image") return el;
    const legacy = !el.style.roles;
    const roles = rolesOf(el, from, slide);
    let style: ElementStyle = el.style;
    const nextRoles: NonNullable<ElementStyle["roles"]> = {};
    for (const p of PROPS) {
        const role = roles[p];
        const v = el.style[p];
        if (!role || !v) continue;
        // A role whose colour no longer matches was overridden by the officer: keep the colour, drop the role.
        if (!holds(from, v, role, legacy)) continue;
        const nv = roleColor(to, role);
        if (!nv) continue;
        if (nv !== v) style = { ...style, [p]: nv };
        nextRoles[p] = role;
    }
    style = { ...style, roles: nextRoles };
    let out: SlideElement = { ...el, style } as SlideElement;
    if (el.kind === "text" && el.runs?.length) {
        let changed = false;
        const runs = el.runs.map((r) => {
            if (!r.c) return r;
            const role = r.cr ?? (legacy ? guessRole(from, r.c, "color", slide) : undefined);
            if (!role || !holds(from, r.c, role, legacy)) return r;
            const c = roleColor(to, role);
            if (!c) return r;
            changed = true;
            return { ...r, c, cr: role };
        });
        if (changed) out = { ...out, runs } as SlideElement;
    }
    return out;
}

// The whole deck in another theme, as one new deck (one undo step). Colours with a theme role follow the new
// theme; the officer's own colours (no role, or a role whose colour was changed since) stay. Charts use the
// theme's palette unless a series colour was set; tables always use the theme. Imported slide backgrounds stay.
export function restyleDeck(deck: Deck, toThemeId: string): Deck {
    const from = getTheme(deck.themeId), to = getTheme(toThemeId);
    if (from.id === to.id && deck.themeId === to.id) return deck;
    return {
        ...deck,
        themeId: to.id,
        updatedAt: new Date().toISOString(),
        slides: deck.slides.map((s) => ({ ...s, elements: s.elements.map((e) => restyleElement(e, from, to, s)) })),
    };
}

// ---------------------------------------------------------------- contrast (WCAG 2)

export function luminance(hexColor: string): number {
    const h = hexColor.replace("#", "").slice(0, 6);
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// "#RRGGBB" mixed: `alpha` (0-1) of `top` over `bottom`.
export function blend(top: string, bottom: string, alpha: number): string {
    const ch = (h: string, i: number) => parseInt(h.replace("#", "").slice(i, i + 2), 16);
    const out = [0, 2, 4].map((i) => Math.round(alpha * ch(top, i) + (1 - alpha) * ch(bottom, i)));
    return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

// Background pictures sit under a wash of the slide colour so its text stays readable. The wash is as light as it
// can be: the lowest opacity at which every text colour keeps `minContrast` against the wash over the darkest and the
// lightest picture possible (black and white), between 35% and 80%. The alpha byte for a role ("titleBackground@8C").
export const WASH_MIN = 0x59, WASH_MAX = 0xcc;
export function washAlpha(wash: string, texts: string[], minContrast = 3): number {
    for (let a = WASH_MIN; a <= WASH_MAX; a++) {
        const ok = ["#404040", "#C0C0C0"].every((photo) => {
            const bg = blend(wash, photo, a / 255);
            return texts.every((t) => contrastRatio(t, bg) >= minContrast);
        });
        if (ok) return a;
    }
    return WASH_MAX;
}
export const washRole = (theme: Theme, token: ColorToken, texts: string[]): ColorRole =>
    `${token}@${washAlpha(theme[token], texts).toString(16).toUpperCase().padStart(2, "0")}` as ColorRole;

// The colour most of a text is written in: the colour covering the most non-space characters (runs without their own
// colour count as `base`).
export function dominantColor(runs: { t: string; c?: string }[], base: string): string {
    const count = new Map<string, number>();
    for (const r of runs) {
        const c = (r.c ?? base).toUpperCase();
        count.set(c, (count.get(c) ?? 0) + r.t.replace(/\s/g, "").length);
    }
    let best = base.toUpperCase(), n = -1;
    for (const [c, k] of count) if (k > n) { best = c; n = k; }
    return best;
}

export const EDITOR_DARK = "#1F2933";
// Background of a box the officer types styled text in: the slide colour behind the text (`preferred`) when the text
// reads on it; otherwise dark for light text (relative luminance over 0.6: `dark`, e.g. the theme's title background,
// when the text reads on it, else EDITOR_DARK) and white for dark text.
export function editorBackground(textColor: string, preferred: string, dark: string = EDITOR_DARK): string {
    if (contrastRatio(textColor, preferred) >= 3) return preferred;
    if (luminance(textColor) > 0.6) return contrastRatio(textColor, dark) >= 3 ? dark : EDITOR_DARK;
    return "#FFFFFF";
}
