export const SLIDE_W = 1280;
export const SLIDE_H = 720;
export const MIN_SIZE = 20;

export type Rect = { x: number; y: number; w: number; h: number };
export type Crop = { l: number; t: number; r: number; b: number };
export type Handle = "tl" | "t" | "tr" | "r" | "br" | "b" | "bl" | "l";

export type ElementStyle = {
    fontSize?: number;          // points on a 7.5in tall slide
    bold?: boolean;
    italic?: boolean;
    color?: string;             // "#RRGGBB"
    fill?: string;              // "#RRGGBB" background / shape fill
    align?: "left" | "center" | "right";
    bullets?: boolean;
    font?: "title" | "body";
    radius?: number;            // units
    borderColor?: string;
    // Theme roles of the colours above (see themes.ts restyleDeck): "bodyColor", "accent@40" (token + alpha byte).
    // A colour with a role follows the deck's theme; one without (the officer's own pick) stays.
    // Missing `roles` (decks made before themes could be switched): colours are matched against the theme.
    roles?: { color?: string; fill?: string; borderColor?: string };
};

export type AnimationEffect = "appear" | "fade" | "flyIn" | "zoom";
// The edge a "fly in" element comes from: up = from the top, down = from the bottom.
export type AnimationDirection = "left" | "right" | "up" | "down";
// Entrance effect. Elements with the same order play together on one click; orders are 1..n (animation.ts).
export type Animation = { effect: AnimationEffect; order: number; direction?: AnimationDirection };
export type Transition = "none" | "fade" | "push";

// slot: the element's place in its slide's layout ("title", "chart", "photo", "deco:band", ...), used by
// layout-variants.ts to move it when the layout changes. Missing on older slides (found by heuristics).
type Base = Rect & { id: string; rotation: number; z: number; style: ElementStyle; locked?: boolean; slot?: string; animation?: Animation };

// One piece of a text element with its own formatting on top of the element's style (see rich-text.ts).
// b/i/u: bold/italic/underline on (true) or off (false); c: colour "#RRGGBB". A missing key = the element's style.
// cr: theme role of `c` (see ElementStyle.roles); dropped whenever `c` changes.
export type TextRun = { t: string; b?: boolean; i?: boolean; u?: boolean; c?: string; cr?: string };
// `text` is always the plain text. `runs` (optional) splits it into formatted pieces: their `t` joined === text.
// aiRole "insights": the AI "Key insights" panel (ai-apply.ts); re-running insights replaces only this element.
export type TextElement = Base & { kind: "text"; text: string; runs?: TextRun[]; aiRole?: "insights" };
export type ImageElement = Base & { kind: "image"; uri: string; naturalW: number; naturalH: number; crop: Crop; flipH: boolean; flipV: boolean };
// linkedChartId: the table mirrors that chart's data (rewritten whenever the chart data is saved).
// merges: merged cells (table-merge.ts): 0-based rectangles into `rows`, the text in the top-left cell, covered
// cells "". Missing on older decks and on tables without merged cells; readers clean them (mergesOf).
export type TableMerge = { r: number; c: number; rowSpan: number; colSpan: number };
// look "styled": Beautify's table styling (table-look.ts: accent header, bands, highlighted highest / lowest values, a
// bold total row), worked out from the cells when drawn, so edits and theme switches keep it right. Missing = plain.
// better: set with the styled look when the table's one series row has a name with no direction ("Ton") but the slide
// title gives one ("Monthly Feed Sale"): the same direction the chart highlight uses (table-look.ts contextSense).
// chartMap: a NON-destructive link (import-link.ts), set when an imported table already holds the chart's numbers in
// its own layout (transposed, extra Total / % columns, units, blank future months): only the mapped cells follow the
// chart and the chart follows them; every other cell stays as typed. Missing = the table is rewritten from the chart.
export type TableCell = [number, number];
// A cell that was a formula of mapped cells when linked (the numbers held within rounding), recomputed when they change.
// sample: its text then (format: decimals, %, thousands separators, units).
export type ChartFormula = { cell: TableCell; op: "sum" | "pct"; refs: TableCell[]; sample: string };
// categories[i] / series[j]: the label cell of the chart's category i / series j (null: not in the table);
// values[j][i]: the cell of series j's value for category i (null: not in the table).
export type ChartMap = { orientation: "rows" | "cols"; categories: (TableCell | null)[]; series: (TableCell | null)[]; values: (TableCell | null)[][]; formulas?: ChartFormula[] };
export type TableElement = Base & { kind: "table"; rows: string[][]; headerRow: boolean; linkedChartId?: string; chartMap?: ChartMap; merges?: TableMerge[]; look?: "styled"; better?: "higher" | "lower" };
export type ChartType = "bar" | "barTarget" | "line";
export type ChartSeries = { name: string; values: (number | null)[] };
// seriesColors[i]: colour of series i ("#RRGGBB"); null or missing = the theme's chart colour.
// tableTotal: a table linked to the chart gets a "Total" column (each series' sum); the chart itself has no total.
// Chart beautify (beautify-chart.ts, drawn by chart-style.ts), all optional (older charts look as before):
// clean: lighter grid, muted value axis, consistent number format, value labels thinned so none overlap, a legend
// only with several series. highlightBest: the best point of the first series (computed from the data on every
// draw, so it follows data edits; every tied point) in the theme's highlight colour with a "Best: <category>" callout;
// `better` says which way is best ("neutral": no known direction, the highest is marked and called "Highest"). targetLine: the target series of a barTarget chart as one thick dashed line labelled "Target".
export type ChartHighlight = { better: "higher" | "lower" | "neutral" };
export type ChartElement = Base & { kind: "chart"; chartType: ChartType; categories: string[]; series: ChartSeries[]; showValues: boolean; seriesColors?: (string | null)[]; tableTotal?: boolean; clean?: boolean; highlightBest?: ChartHighlight; targetLine?: boolean;
    // one-series bar chart: a colour per bar (theme roles such as "chart2"), and value labels' weight / size (pt)
    pointColors?: string[]; valueLabels?: { bold?: boolean; size?: number; thousands?: boolean };
    secondAxis?: boolean };   // bar chart: the last series on a second value axis (right), as on the standard deck's slide 8
// shape "icon": a line icon (infographic-icons.ts, by `icon` name) drawn in style.color, no fill.
export type ShapeElement = Base & { kind: "shape"; shape: "rect" | "roundRect" | "ellipse" | "line" | "icon"; icon?: string };
export type SlideElement = TextElement | ImageElement | TableElement | ChartElement | ShapeElement;

export type SlideType = "title" | "contents" | "section" | "text" | "table" | "chart" | "chartTable" | "photos" | "image" | "custom";
export type Slide = {
    id: string;
    type: SlideType;
    layoutId: string;
    source?: string;            // generator key for automatic slides
    reportSource?: string;      // an imported slide recognised as this report but kept as imported ("Update from my data" rebuilds it)
    title?: string;             // used by the contents slide
    transition: Transition;
    elements: SlideElement[];
    hidden?: boolean;
    background?: string;        // "#RRGGBB" slide colour (imported slides); missing = the theme's colour for the type
};

// The slide's background colour: its own (imported slides) or the theme's for its type.
export const slideBackground = (s: Pick<Slide, "type" | "background">, theme: { background: string; titleBackground: string }) =>
    s.background ?? (s.type === "title" || s.type === "section" ? theme.titleBackground : theme.background);

export type Deck = {
    id: string;
    title: string;
    month: string;              // "YYYY-MM"
    officerName: string;
    themeId: string;
    slides: Slide[];
    createdAt: string;
    updatedAt: string;
    carriedFromDeckId?: string;
    // DOC targets by month ("YYYY-MM" -> DOCs). Carried into the next month's deck so the
    // month-wise chart keeps earlier targets. Optional: decks saved before this field have none.
    targets?: Record<string, number>;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return `${MONTHS[m - 1]} - ${y}`;
};

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function newDeck(p: { month: string; officerName: string; themeId: string }): Deck {
    const now = new Date().toISOString();
    return { id: newId(), title: `Monthly Presentation ${monthLabel(p.month)}`, month: p.month, officerName: p.officerName, themeId: p.themeId, slides: [], createdAt: now, updatedAt: now };
}

const touch = (d: Deck): Deck => ({ ...d, updatedAt: new Date().toISOString() });

export function addSlide(deck: Deck, slide: Slide, index = deck.slides.length): Deck {
    const slides = [...deck.slides];
    slides.splice(index, 0, slide);
    return touch({ ...deck, slides });
}

export function removeSlide(deck: Deck, slideId: string): Deck {
    return touch({ ...deck, slides: deck.slides.filter((s) => s.id !== slideId) });
}

// The slide the editor shows after deleting slide `index` of `count`: the one that took its place (the next slide),
// or the new last slide when the last one was deleted.
export const indexAfterDelete = (index: number, count: number) => Math.max(0, Math.min(index, count - 2));

export function moveSlide(deck: Deck, from: number, to: number): Deck {
    const slides = [...deck.slides];
    const [s] = slides.splice(from, 1);
    slides.splice(to, 0, s);
    return touch({ ...deck, slides });
}

// Gives a slide's elements new ids, keeping a table linked to its chart (linkedChartId follows the chart's new id).
export function withNewIds<E extends SlideElement>(elements: E[]): E[] {
    const ids = new Map(elements.map((e) => [e.id, newId()]));
    return elements.map((e) => {
        const out = { ...e, id: ids.get(e.id)! };
        if (out.kind === "table" && out.linkedChartId) out.linkedChartId = ids.get(out.linkedChartId);
        return out;
    });
}

export function duplicateSlide(deck: Deck, slideId: string): Deck {
    const i = deck.slides.findIndex((s) => s.id === slideId);
    if (i < 0) return deck;
    const src = deck.slides[i];
    const copy: Slide = { ...src, id: newId(), elements: withNewIds(JSON.parse(JSON.stringify(src.elements)) as SlideElement[]) };
    return addSlide(deck, copy, i + 1);
}

export function updateSlide(deck: Deck, slideId: string, patch: Partial<Slide>): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s)) });
}

export type ElementPatch = SlideElement extends infer E ? (E extends SlideElement ? Partial<Omit<E, "id" | "kind">> : never) : never;

export function updateElement(deck: Deck, slideId: string, elementId: string, patch: ElementPatch): Deck {
    return touch({
        ...deck,
        slides: deck.slides.map((s) =>
            s.id !== slideId ? s : { ...s, elements: s.elements.map((e) => (e.id === elementId ? ({ ...e, ...patch } as SlideElement) : e)) },
        ),
    });
}

export function addElement(deck: Deck, slideId: string, el: SlideElement): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, elements: [...s.elements, el] } : s)) });
}

export function removeElement(deck: Deck, slideId: string, elementId: string): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, elements: s.elements.filter((e) => e.id !== elementId) } : s)) });
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Resize from a handle. The opposite edge/corner stays anchored; the moving edge is clamped to the slide.
// Corner + keepAspect scales both axes by one factor so the ratio is exact.
export function resizeRect(r: Rect, handle: Handle, dx: number, dy: number, keepAspect: boolean): Rect {
    let { x, y, w, h } = r;
    const left = handle.includes("l"), right = handle.includes("r"), top = handle.includes("t"), bottom = handle.includes("b");
    if (keepAspect && (left || right) && (top || bottom) && w > 0 && h > 0) {
        const sx = (right ? dx : -dx) / w;
        const sy = (bottom ? dy : -dy) / h;
        const s = Math.abs(sx) >= Math.abs(sy) ? sx : sy;
        const fx = left ? x + w : x;
        const fy = top ? y + h : y;
        const roomX = left ? fx : SLIDE_W - fx;
        const roomY = top ? fy : SLIDE_H - fy;
        const kMin = MIN_SIZE / Math.min(w, h);
        const kMax = Math.min(roomX / w, roomY / h);
        const k = clamp(1 + s, kMin, Math.max(kMax, kMin));
        const nw = w * k, nh = h * k;
        return { x: left ? fx - nw : fx, y: top ? fy - nh : fy, w: nw, h: nh };
    }
    if (right) w = clamp(w + dx, MIN_SIZE, Math.max(MIN_SIZE, SLIDE_W - x));
    if (bottom) h = clamp(h + dy, MIN_SIZE, Math.max(MIN_SIZE, SLIDE_H - y));
    if (left) { const nx = clamp(x + dx, 0, x + w - MIN_SIZE); w = x + w - nx; x = nx; }
    if (top) { const ny = clamp(y + dy, 0, y + h - MIN_SIZE); h = y + h - ny; y = ny; }
    return { x, y, w, h };
}

export function rotateTo(deg: number, snap: boolean): number {
    if (!Number.isFinite(deg)) return 0;
    let d = ((deg % 360) + 360) % 360;
    if (snap) d = (Math.round(d / 15) * 15) % 360;
    return Math.round(d) % 360;
}

// Keep at least 10% of the image visible on each axis. Only the sides present in the patch are limited,
// against the other side's current value.
export function applyCrop(c: Crop, patch: Partial<Crop>): Crop {
    const axis = (a: number, b: number, pa: number | undefined, pb: number | undefined): [number, number] => {
        if (pa !== undefined && pb !== undefined) {
            b = clamp(pb, 0, 0.9);
            a = clamp(pa, 0, 0.9 - b);
            b = clamp(b, 0, 0.9 - a);
        } else if (pa !== undefined) {
            a = clamp(pa, 0, Math.max(0, 0.9 - b));
        } else if (pb !== undefined) {
            b = clamp(pb, 0, Math.max(0, 0.9 - a));
        }
        return [a, b];
    };
    const [l, r] = axis(c.l, c.r, patch.l, patch.r);
    const [t, b] = axis(c.t, c.b, patch.t, patch.b);
    return { l, t, r, b };
}

// Move the visible window without changing its size.
export function panCrop(c: Crop, dx: number, dy: number): Crop {
    const sumX = c.l + c.r, sumY = c.t + c.b;
    const l = clamp(c.l + dx, 0, sumX);
    const t = clamp(c.t + dy, 0, sumY);
    return { l, r: sumX - l, t, b: sumY - t };
}
