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
};

type Base = Rect & { id: string; rotation: number; z: number; style: ElementStyle; locked?: boolean };

export type TextElement = Base & { kind: "text"; text: string };
export type ImageElement = Base & { kind: "image"; uri: string; naturalW: number; naturalH: number; crop: Crop; flipH: boolean; flipV: boolean };
export type TableElement = Base & { kind: "table"; rows: string[][]; headerRow: boolean };
export type ChartType = "bar" | "barTarget" | "line";
export type ChartSeries = { name: string; values: (number | null)[] };
export type ChartElement = Base & { kind: "chart"; chartType: ChartType; categories: string[]; series: ChartSeries[]; showValues: boolean };
export type ShapeElement = Base & { kind: "shape"; shape: "rect" | "roundRect" | "ellipse" | "line" };
export type SlideElement = TextElement | ImageElement | TableElement | ChartElement | ShapeElement;

export type SlideType = "title" | "contents" | "section" | "text" | "table" | "chart" | "chartTable" | "photos" | "image" | "custom";
export type Slide = {
    id: string;
    type: SlideType;
    layoutId: string;
    source?: string;            // generator key for automatic slides
    title?: string;             // used by the contents slide
    transition: "none" | "fade" | "push";
    elements: SlideElement[];
    hidden?: boolean;
};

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

export function moveSlide(deck: Deck, from: number, to: number): Deck {
    const slides = [...deck.slides];
    const [s] = slides.splice(from, 1);
    slides.splice(to, 0, s);
    return touch({ ...deck, slides });
}

export function duplicateSlide(deck: Deck, slideId: string): Deck {
    const i = deck.slides.findIndex((s) => s.id === slideId);
    if (i < 0) return deck;
    const src = deck.slides[i];
    const copy: Slide = { ...src, id: newId(), elements: src.elements.map((e) => ({ ...e, id: newId() })) };
    return addSlide(deck, copy, i + 1);
}

export function updateSlide(deck: Deck, slideId: string, patch: Partial<Slide>): Deck {
    return touch({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s)) });
}

export function updateElement(deck: Deck, slideId: string, elementId: string, patch: Partial<SlideElement>): Deck {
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

// Resize from a handle. Corner + keepAspect scales both axes by the dominant drag; edges stretch one axis.
export function resizeRect(r: Rect, handle: Handle, dx: number, dy: number, keepAspect: boolean): Rect {
    let { x, y, w, h } = r;
    const left = handle.includes("l"), right = handle.includes("r"), top = handle.includes("t"), bottom = handle.includes("b");
    if (keepAspect && (left || right) && (top || bottom)) {
        const sx = (right ? dx : -dx) / w;
        const sy = (bottom ? dy : -dy) / h;
        const s = Math.abs(sx) >= Math.abs(sy) ? sx : sy;
        const nw = Math.max(MIN_SIZE, w * (1 + s));
        const nh = Math.max(MIN_SIZE, h * (1 + s));
        if (left) x += w - nw;
        if (top) y += h - nh;
        w = nw; h = nh;
    } else {
        if (right) w = Math.max(MIN_SIZE, w + dx);
        if (bottom) h = Math.max(MIN_SIZE, h + dy);
        if (left) { const nw = Math.max(MIN_SIZE, w - dx); x += w - nw; w = nw; }
        if (top) { const nh = Math.max(MIN_SIZE, h - dy); y += h - nh; h = nh; }
    }
    w = Math.min(w, SLIDE_W); h = Math.min(h, SLIDE_H);
    x = clamp(x, 0, SLIDE_W - w); y = clamp(y, 0, SLIDE_H - h);
    return { x, y, w, h };
}

export function rotateTo(deg: number, snap: boolean): number {
    let d = ((deg % 360) + 360) % 360;
    if (snap) d = (Math.round(d / 15) * 15) % 360;
    return Math.round(d);
}

// Keep at least 10% of the image visible on each axis.
export function applyCrop(c: Crop, patch: Partial<Crop>): Crop {
    const n = { ...c, ...patch };
    const fix = (a: number, b: number): [number, number] => {
        a = clamp(a, 0, 0.9); b = clamp(b, 0, 0.9);
        if (1 - a - b < 0.1) b = Math.max(0, 0.9 - a);
        return [a, b];
    };
    const [l, r] = fix(n.l, n.r);
    const [t, b] = fix(n.t, n.b);
    return { l, t, r, b };
}
