// Entrance animations and slide transitions: editing helpers and the presenter's click steps. Pure functions.
// Orders are kept compact (1..n). Elements sharing an order form one click group and play together.
import type { AnimationDirection, AnimationEffect, Deck, Slide, SlideElement, Transition } from "./model";

export const EFFECTS: AnimationEffect[] = ["appear", "fade", "flyIn", "zoom"];
export const EFFECT_NAMES: Record<AnimationEffect, string> = { appear: "Appear", fade: "Fade", flyIn: "Fly in", zoom: "Zoom" };
export const DIRECTIONS: AnimationDirection[] = ["left", "right", "up", "down"];
// The edge the element comes from.
export const DIRECTION_NAMES: Record<AnimationDirection, string> = { left: "From left", right: "From right", up: "From top", down: "From bottom" };
export const TRANSITIONS: Transition[] = ["none", "fade", "push"];
export const TRANSITION_NAMES: Record<Transition, string> = { none: "None", fade: "Fade", push: "Push" };
export const DEFAULT_DIRECTION: AnimationDirection = "down";

// Renumbers the orders in use to 1..n, keeping their sequence (and their groups).
export function compactOrders(elements: SlideElement[]): SlideElement[] {
    const orders = [...new Set(elements.filter((e) => e.animation).map((e) => e.animation!.order))].sort((a, b) => a - b);
    const to = new Map(orders.map((o, i) => [o, i + 1]));
    let changed = false;
    const out = elements.map((e) => {
        if (!e.animation || to.get(e.animation.order) === e.animation.order) return e;
        changed = true;
        return { ...e, animation: { ...e.animation, order: to.get(e.animation.order)! } } as SlideElement;
    });
    return changed ? out : elements;
}

const maxOrder = (s: Slide) => Math.max(0, ...s.elements.map((e) => e.animation?.order ?? 0));

// Sets (or with null removes) an element's entrance effect. A new animation plays after all the others;
// changing the effect keeps its place. Fly in keeps or gets a direction; other effects have none.
export function setAnimation(slide: Slide, elementId: string, effect: AnimationEffect | null, direction?: AnimationDirection): Slide {
    const el = slide.elements.find((e) => e.id === elementId);
    if (!el) return slide;
    let elements: SlideElement[];
    if (!effect) {
        if (!el.animation) return slide;
        elements = slide.elements.map((e) => {
            if (e.id !== elementId) return e;
            const { animation: _a, ...rest } = e;
            return rest as SlideElement;
        });
    } else {
        const order = el.animation?.order ?? maxOrder(slide) + 1;
        const animation = effect === "flyIn"
            ? { effect, order, direction: direction ?? el.animation?.direction ?? DEFAULT_DIRECTION }
            : { effect, order };
        elements = slide.elements.map((e) => (e.id === elementId ? ({ ...e, animation } as SlideElement) : e));
    }
    return { ...slide, elements: compactOrders(elements) };
}

// Plays the element one click earlier (-1) or later (+1): it swaps places with the neighbouring group. An element
// that shares its group with others moves out on its own.
export function moveAnimation(slide: Slide, elementId: string, dir: -1 | 1): Slide {
    const el = slide.elements.find((e) => e.id === elementId);
    if (!el?.animation) return slide;
    const o = el.animation.order, max = maxOrder(slide);
    const shared = slide.elements.some((e) => e.id !== elementId && e.animation?.order === o);
    const target = o + dir;
    if (target < 1 && !shared) return slide;
    if (target > max && !shared) return slide;
    const elements = slide.elements.map((e) => {
        if (!e.animation) return e;
        if (e.id === elementId) {
            // leaving a shared group: just before / after it
            const order = shared ? o + dir * 0.5 : target;
            return { ...e, animation: { ...e.animation, order } } as SlideElement;
        }
        if (!shared && e.animation.order === target) return { ...e, animation: { ...e.animation, order: o } } as SlideElement;
        return e;
    });
    return { ...slide, elements: compactOrders(elements) };
}

// Click groups in play order: element ids per group.
export function animationSteps(slide: Pick<Slide, "elements">): string[][] {
    const groups = new Map<number, string[]>();
    for (const e of slide.elements) if (e.animation) groups.set(e.animation.order, [...(groups.get(e.animation.order) ?? []), e.id]);
    return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, ids]) => ids);
}

// Element id -> index of its click group (0-based). Elements without animation are not in the map.
export function stepOf(slide: Pick<Slide, "elements">): Map<string, number> {
    const m = new Map<string, number>();
    animationSteps(slide).forEach((ids, i) => ids.forEach((id) => m.set(id, i)));
    return m;
}

export function setTransition(deck: Deck, slideId: string, transition: Transition): Deck {
    return { ...deck, updatedAt: new Date().toISOString(), slides: deck.slides.map((s) => (s.id === slideId ? { ...s, transition } : s)) };
}

export function applyTransitionToAll(deck: Deck, transition: Transition): Deck {
    return { ...deck, updatedAt: new Date().toISOString(), slides: deck.slides.map((s) => (s.transition === transition ? s : { ...s, transition })) };
}

// ---------------------------------------------------------------- presenter
// Position = slide index + how many click groups of that slide have played. `steps[i]` = click groups of slide
// i (0 when animations are skipped).

export type Position = { slide: number; step: number };

// Next click: the next group of this slide, then the next slide with nothing played yet.
export function stepForward(p: Position, steps: number[]): Position {
    if (p.step < (steps[p.slide] ?? 0)) return { slide: p.slide, step: p.step + 1 };
    if (p.slide < steps.length - 1) return { slide: p.slide + 1, step: 0 };
    return p;
}

// Back: undo the last group played, then the previous slide as it ended (every group played).
export function stepBack(p: Position, steps: number[]): Position {
    if (p.step > 0) return { slide: p.slide, step: p.step - 1 };
    if (p.slide > 0) return { slide: p.slide - 1, step: steps[p.slide - 1] ?? 0 };
    return p;
}

// Straight to another slide (swipe, slide changes): nothing played going forward, everything going back.
export function goToSlide(p: Position, to: number, steps: number[]): Position {
    const t = Math.max(0, Math.min(to, steps.length - 1));
    if (t === p.slide) return p;
    return { slide: t, step: t < p.slide ? steps[t] ?? 0 : 0 };
}
