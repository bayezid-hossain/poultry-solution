// The redesigns Beautify offers for one slide, best first (at most 4), gathered from the modules that know each kind
// of slide: a list (beautify-redesign.ts: icon cards, steps...), a paragraph (beautify-paragraph.ts: key point, two
// columns, highlight card), a table and / or chart (beautify-table.ts styled table and KPI cards, beautify-chart.ts
// best month, target line, clean values; on a chart + table slide they are COMBINED, e.g. "Styled table + best month")
// and the AI's small actions (beautify.ts beautifySlide: layout, emphasis, icons) as one more option when it looks
// different. Options that look the same as the slide or as an earlier option are dropped, so an empty list means
// "this slide already looks good". Everything here is built on the phone: an older server or a failed AI request
// still gets every local option. Pure: used by ai-jobs.ts and the tests.
import { visiblyChanged } from "./beautify";
import { chartBeautifyOptions, type ChartBeautifyOption } from "./beautify-chart";
import { keySentenceOf, paragraphBeautifyOptions, paragraphOf } from "./beautify-paragraph";
import { beautifyList, listOf } from "./beautify-redesign";
import { tableBeautifyOptions } from "./beautify-table";
import type { Slide } from "./model";
import type { Theme } from "./themes";

export const MAX_OPTIONS = 4;

// key: unique within the slide's options; label: the chip; detail: one line saying what changed.
export type BeautifyOption = { key: string; label: string; detail: string; slide: Slide };

export type BeautifyAi = {
    redesign?: unknown;                       // a list slide's headings / icons / fixes from the server (checked again)
    keySentence?: string;                     // a paragraph slide's most important sentence (accepted only verbatim)
    tidy?: { slide: Slide; detail: string };  // the slide after the AI's small actions (beautifySlide)
};

const PARAGRAPH_DETAIL: Record<string, string> = {
    "Key point": "Most important sentence as a large quote, the rest beside it",
    "Two columns": "Text split into two cards, each led by its first words in bold",
    "Highlight card": "Text on a tinted card with an accent bar and an icon",
};
const LIST_DETAIL: Record<string, string> = {
    grid: "Numbered cards with an icon and a heading each",
    cards: "Cards side by side, an icon and a heading each",
    list: "One numbered row per item, with icons",
    steps: "Numbered steps in order",
    timeline: "Items along a timeline",
};

// "Highlight best month" -> "best month", for a combined name ("Styled table + best month").
const chartPart = (c: ChartBeautifyOption) => (c.key === "highlight" ? c.name.replace(/^Highlight /, "") : c.name.toLowerCase());

// Table and chart options, combined: each table design with the chart highlighted, then the chart's second option
// (clean values / values + target) alone, then the table designs alone when there is no chart option.
function reportOptions(slide: Slide, theme: Theme): BeautifyOption[] {
    const tables = tableBeautifyOptions(slide, theme);
    const charts = chartBeautifyOptions(slide, theme);
    if (!tables.length) return charts.map((c) => ({ key: c.key, label: c.name, detail: c.detail, slide: c.slide }));
    const out: BeautifyOption[] = [];
    const highlight = charts.find((c) => c.key === "highlight");
    // styled table first (the chart keeps its size), then KPI cards (more to read, the chart gets shorter)
    for (const t of tables) {
        // the chart options worked out on the table design's slide (the KPI strip moved the chart; flags only change)
        const c = highlight ? chartBeautifyOptions(t.slide, theme).find((x) => x.key === "highlight") : undefined;
        if (c) out.push({ key: `${t.key}+${c.key}`, label: `${t.name} + ${chartPart(c)}`, detail: `${t.detail} · ${c.detail}`, slide: c.slide });
        else out.push({ key: t.key, label: t.name, detail: t.detail, slide: t.slide });
    }
    for (const c of charts) if (c.key !== "highlight") out.push({ key: c.key, label: c.name, detail: c.detail, slide: c.slide });
    // no chart on the slide (a table slide): the plain table designs are all there is
    return out;
}

// Same look: neither shows a visible difference from the other.
const sameLook = (a: Slide, b: Slide) => !visiblyChanged(a, b) && !visiblyChanged(b, a);

/** Every option for the slide, best first, distinct, at most MAX_OPTIONS; [] when nothing would look different. */
export function beautifyOptions(slide: Slide, theme: Theme, ai: BeautifyAi = {}): BeautifyOption[] {
    const found: BeautifyOption[] = [];
    const list = listOf(slide);
    if (list) {
        const red = beautifyList(slide, list, ai.redesign, theme);
        for (const o of red.options) found.push({ key: o.key, label: o.label, detail: `${LIST_DETAIL[o.key] ?? o.label}${red.ai ? " · AI headings" : ""}`, slide: o.slide });
    } else {
        const para = paragraphBeautifyOptions(slide, theme, ai.keySentence ? { keySentence: ai.keySentence } : undefined);
        const aiKey = para.length && ai.keySentence ? keySentenceOf(paragraphOf(slide)?.sentences ?? [], ai.keySentence)?.ai : false;
        para.forEach((o, i) => found.push({
            key: `p${i}`, label: o.name, slide: o.slide,
            detail: `${PARAGRAPH_DETAIL[o.name] ?? o.name}${aiKey && o.name === "Key point" ? " (sentence picked by AI)" : ""}`,
        }));
        if (!para.length) found.push(...reportOptions(slide, theme));
    }
    if (ai.tidy) found.push({ key: "ai", label: found.length ? "AI tidy" : "Tidy", detail: ai.tidy.detail, slide: ai.tidy.slide });
    const out: BeautifyOption[] = [];
    for (const o of found) {
        if (out.length >= MAX_OPTIONS) break;
        if (!visiblyChanged(slide, o.slide) || out.some((x) => sameLook(x.slide, o.slide))) continue;
        out.push(out.some((x) => x.key === o.key) ? { ...o, key: `${o.key}${out.length}` } : o);
    }
    return out;
}
