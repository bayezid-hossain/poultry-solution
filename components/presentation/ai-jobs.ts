// What AI offers at each level (element, text selection, slide, deck) and how each answer is applied.
// Payloads come from ai-facts, changes from ai-apply; every `apply` is one commit (one undo step).
import { reviewSlide, type ReviewItem } from "@/components/presentation/AiReviewSheet";
import { PHOTO_NOTE, type AiAction, type AiRunOptions } from "@/components/presentation/AiSheet";
import type { AiJob, AiResult } from "@/components/presentation/AiFlow";
import { applyDraft, applyImageToCard, applyInsights, applyPhotoRows, applyRewriteRows, insertSlidesAfter, normalizePhotoRows, normalizePhotoTable, photoTableForTable, photoTableSlides } from "@/lib/presentation/ai-apply";
import {
    aiErrorMessage, discardImage, runDraft, runImage, runInfographic, runInsights, runRewrite, runTableFromPhoto, runTranscribe, runVoiceToContent,
    type AiLang, type AiUtils, type RewriteRequest, type VoiceResult,
} from "@/lib/presentation/ai-client";
import { draftFacts, draftPayload, draftSlide, insightSlides, rewriteInput } from "@/lib/presentation/ai-facts";
import { backgroundPrompt, beautifyInput, beautifySlide, canHaveBackground, describeActions, withBackground } from "@/lib/presentation/beautify";
import { beautifyOptions, type BeautifyAi } from "@/lib/presentation/beautify-options";
import { paragraphOf } from "@/lib/presentation/beautify-paragraph";
import { listOf } from "@/lib/presentation/beautify-redesign";
import { runBeautify } from "@/lib/presentation/extras-client";
import { infographicSlide, infographicTopics } from "@/lib/presentation/infographic-layouts";
import { layoutName } from "@/lib/presentation/layout-variants";
import { LOGO_URI } from "@/lib/presentation/layouts";
import { tablePhotoFromImage } from "@/lib/presentation/photos";
import { readRecording } from "@/lib/presentation/recording";
import { seasonOf } from "@/lib/presentation/templates";
import { imageToTable, isPairsTable, voiceHeaders, voiceRowsForTable, voiceText, voiceTextBox, type VoiceTarget } from "@/lib/presentation/voice-apply";
import { toast } from "sonner-native";
import { coverCrop, newImageElement } from "@/lib/presentation/images";
import { addElement, addSlide, monthLabel, SLIDE_H, SLIDE_W, updateElement, updateSlide, type ChartElement, type Deck, type ImageElement, type Slide, type SlideElement, type TableElement, type TextElement } from "@/lib/presentation/model";
import { setPlainText } from "@/lib/presentation/rich-text";
import type { Merge } from "@/lib/presentation/table-merge";
import type { Theme } from "@/lib/presentation/themes";
import { Briefcase, Camera, FileText, Heading, ImagePlus, Languages, LayoutDashboard, Lightbulb, Mic, PenLine, Scissors, SpellCheck, Table2, Type, WandSparkles } from "lucide-react-native";

type Commit = (fn: (d: Deck) => Deck) => void;
const TEXT_CAP = 3000;
const langName = (l: AiLang) => (l === "bn" ? "Bangla" : "English");

// ---- shared pieces

const TEXT_ACTIONS: AiAction[] = [
    { key: "shorter", label: "Shorter", description: "Same meaning in fewer words", icon: Scissors, kind: "text" },
    { key: "professional", label: "Professional", description: "Clear, formal wording for the review", icon: Briefcase, kind: "text" },
    { key: "grammar", label: "Fix grammar", description: "Spelling and grammar only", icon: SpellCheck, kind: "text" },
    { key: "translate", label: "Translate", description: "Into the language chosen above", icon: Languages, kind: "text" },
    { key: "custom", label: "Rewrite as…", description: "Your own instruction", icon: PenLine, kind: "text", needsPrompt: true, placeholder: "e.g. as three bullet points" },
];

const imageAction = (label: string, description: string): AiAction => ({
    key: "image", label, description, icon: ImagePlus, kind: "image", needsPrompt: true, placeholder: "e.g. healthy broiler chicks in a clean shed",
});

function textRequest(key: string, opts: AiRunOptions, text: string): RewriteRequest {
    const mode = key as RewriteRequest["mode"];
    if (mode === "translate") return { mode, instruction: `Translate into ${langName(opts.lang)}.`, text };
    if (mode === "custom") return { mode, instruction: opts.prompt, text };
    return { mode, text };
}

const slideOf = (d: Deck, slideId: string) => d.slides.find((s) => s.id === slideId);
const withSlide = (d: Deck, slideId: string, fn: (s: Slide) => Slide): Deck => {
    const s = slideOf(d, slideId);
    return s ? updateSlide(d, slideId, { elements: fn(s).elements }) : d;
};
const elementOf = <K extends SlideElement["kind"]>(d: Deck, slideId: string, id: string, kind: K) =>
    slideOf(d, slideId)?.elements.find((e): e is Extract<SlideElement, { kind: K }> => e.id === id && e.kind === kind);

// New plain text for a text element; its word formatting follows the edit (rich-text helpers).
function setText(d: Deck, slideId: string, id: string, text: string): Deck {
    const el = elementOf(d, slideId, id, "text");
    return el ? updateElement(d, slideId, id, setPlainText(el, text)) : d;
}

const bulletsText = (bullets: { text: string }[]) => bullets.map((b) => `• ${b.text}`).join("\n");
const parseBullets = (text: string) => text.split("\n").map((l) => l.replace(/^\s*[•\-*]\s*/, "").trim()).filter(Boolean);
const short = (t: string, n = 40) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);

// ---- table from a photo

const photoAction = (label: string, description: string): AiAction => ({ key: "photo", label, description, icon: Camera, kind: "vision" });
const rowCount = (n: number) => `${n} row${n === 1 ? "" : "s"}`;

// New table slide(s) from a photo, inserted by `place` (one commit). The preview is the whole table, editable.
async function photoSlidesFor(utils: AiUtils, opts: AiRunOptions, theme: Theme, commit: Commit, place: (d: Deck, slides: Slide[]) => Deck): Promise<AiResult | null> {
    if (!opts.photoBase64) return null;
    const r = await runTableFromPhoto(utils, opts.photoBase64, opts.lang);
    const { rows, merges } = normalizePhotoTable(r.rows ?? [], r.merges);
    if (!rows.length) return null;
    return {
        items: [{ id: "photo-table", title: `Table from photo: ${rowCount(rows.length - 1)}`, rows, merges, editableRows: true, note: PHOTO_NOTE }],
        apply: ([it]) => {
            const slides = photoTableSlides(it.rows ?? [], theme, it.merges);
            if (slides.length) commit((d) => place(d, slides));
        },
    };
}

// "Fill from photo" on a table: the header row is sent as the column hint and kept; the rows read replace the
// body, and rows beyond what fits on the slide go to "(continued)" slides right after it. One commit.
async function fillFromPhoto(utils: AiUtils, el: TableElement, sid: string, opts: AiRunOptions, theme: Theme, commit: Commit): Promise<AiResult | null> {
    if (!opts.photoBase64) return null;
    const headers = el.headerRow && el.rows[0]?.slice(0, 12).some((c) => c.trim()) ? el.rows[0] : undefined;
    const r = await runTableFromPhoto(utils, opts.photoBase64, opts.lang, headers);
    const { rows, merges } = photoTableForTable(el, r.rows ?? [], r.merges, !!headers);
    const body = rows.length - (el.headerRow ? 1 : 0);
    if (body <= 0) return null;
    return {
        items: [{ id: el.id, title: `Fill from photo: ${rowCount(body)}`, rows, merges, editableRows: true, note: PHOTO_NOTE }],
        apply: ([it]) => commit((d) => {
            const s = slideOf(d, sid);
            if (!s || !it.rows?.length) return d;
            const { slide, extra } = applyPhotoRows(s, el.id, it.rows, theme, it.merges ?? []);
            return insertSlidesAfter(updateSlide(d, sid, { elements: slide.elements }), sid, extra);
        }),
    };
}

// A job with only "Table from photo": the slide sorter's Add slide sheet. Slides go in at `at`.
export function photoTableJob(p: { utils: AiUtils; theme: Theme; commit: Commit; at: number }): AiJob {
    const { utils, theme, commit, at } = p;
    return {
        title: "Table from photo",
        subtitle: "Take or choose a photo of a register or list; AI reads it into a new table slide",
        actions: [photoAction("Table from photo", "A new table slide")],
        run: (_key, opts) => photoSlidesFor(utils, opts, theme, commit, (d, slides) =>
            slides.reduce((acc, s, k) => addSlide(acc, s, Math.min(at + k, acc.slides.length)), d)),
    };
}

// ---- voice to slide

const SPEAK_HINT = "Speak in the language chosen above. Up to one minute.";
const voiceAction = (key: string, label: string, description: string): AiAction => ({ key, label, description: `${description}. ${SPEAK_HINT}`, icon: Mic, kind: "voice" });

// The recording -> text (one recording use; the file is deleted by AiFlow), then the text -> `target` (one text use).
// The review shows what was heard; "Structure again" re-runs only the second step. When the second step fails the
// transcript is still shown, so it can be corrected and structured again.
async function voiceFor(utils: AiUtils, opts: AiRunOptions, target: VoiceTarget, headers: string[] | undefined,
    build: (r: VoiceResult) => ReviewItem[] | null, apply: (sel: ReviewItem[]) => void): Promise<AiResult | null> {
    if (!opts.audio) return null;
    const audio = await readRecording(opts.audio.uri);
    const heard = (await runTranscribe(utils, audio, opts.lang, opts.audio.durationMs)).text?.trim() ?? "";
    if (!heard) throw new Error("AI_NOTHING_HEARD");
    const restructure = async (t: string) => build(await runVoiceToContent(utils, t, target, opts.lang, headers));
    let items: ReviewItem[] = [];
    try {
        items = (await restructure(heard)) ?? [];
    } catch (e) {
        console.warn("[ai] voice structure failed", e);
        toast.error(aiErrorMessage(e, "text"));
    }
    return { items, apply, transcript: { text: heard, restructure } };
}

// Spoken rows into an existing table (header kept; rows that do not fit go to "(continued)" slides). Problems &
// Solution tables take problem / solution pairs.
function voiceTableJob(utils: AiUtils, el: TableElement, slide: Slide, opts: AiRunOptions, theme: Theme, commit: Commit): Promise<AiResult | null> {
    const sid = slide.id;
    const pairs = isPairsTable(slide, el);
    const headers = pairs ? undefined : voiceHeaders(el);
    return voiceFor(utils, opts, pairs ? "pairs" : "rows", headers, (r) => {
        if (!r.rows?.length) return null;
        const rows = voiceRowsForTable(el, r.rows, pairs ? "pairs" : "rows", !!headers);
        const body = rows.length - (el.headerRow ? 1 : 0);
        return body > 0 ? [{ id: el.id, title: `Spoken ${pairs ? "problems and solutions" : "rows"}: ${rowCount(body)}`, rows, editableRows: true, note: "Replaces the rows under the header." }] : null;
    }, ([it]) => commit((d) => {
        const s = slideOf(d, sid);
        if (!s || !it?.rows?.length) return d;
        const { slide: next, extra } = applyPhotoRows(s, el.id, it.rows, theme);
        return insertSlidesAfter(updateSlide(d, sid, { elements: next.elements }), sid, extra);
    }));
}

// ---- infographics

// The deck's month and season, so the content fits the time of year.
const deckContext = (deck: Pick<Deck, "month">) => (deck.month ? `This presentation is for ${monthLabel(deck.month)} (${seasonOf(deck.month)} season) in Bangladesh.` : undefined);

const infographicAction = (deck: Pick<Deck, "month">, description: string): AiAction => ({
    key: "infographic", label: "Make an infographic", description, icon: LayoutDashboard, kind: "infographic",
    placeholder: "Topic, e.g. Brooding management", suggestions: infographicTopics(deck.month ? seasonOf(deck.month) : "Season"),
});

// A new infographic slide (and optionally a generated background photo behind it), inserted by `place`.
async function infographicFor(utils: AiUtils, deck: Pick<Deck, "month">, opts: AiRunOptions, theme: Theme, commit: Commit, place: (d: Deck, slide: Slide) => Deck): Promise<AiResult | null> {
    const topic = opts.prompt?.trim();
    if (!topic) return null;
    const g = await runInfographic(utils, topic, opts.lang, opts.layout, deckContext(deck));
    let photo: { uri: string; naturalW: number; naturalH: number } | null = null;
    if (opts.background) {
        try {
            photo = await runImage(utils, `${topic}: a calm poultry farm scene, soft light, plain background, no text, no letters, no signs`, "photo", "slide");
        } catch (e) {
            console.warn("[ai] infographic background failed", e);
            toast.error(`No background photo: ${aiErrorMessage(e, "image")}`);
        }
    }
    const slide = infographicSlide(g, theme, photo ? { background: photo } : {});
    return {
        items: [{ id: slide.id, title: `Infographic: ${short(g.title, 50)}`, slide, theme }],
        apply: () => commit((d) => place(d, slide)),
        discard: photo ? () => { discardImage(photo!.uri); } : undefined,
    };
}

// A job with only "Make an infographic": the slide sorter's Add slide sheet. The slide goes in at `at`.
export function infographicJob(p: { utils: AiUtils; deck: Deck; theme: Theme; commit: Commit; at: number }): AiJob {
    const { utils, deck, theme, commit, at } = p;
    return {
        title: "Make an infographic",
        subtitle: "Pick a topic; AI writes a one-slide infographic you can edit",
        actions: [infographicAction(deck, "A new slide here")],
        run: (_key, opts) => infographicFor(utils, deck, opts, theme, commit, (d, slide) => addSlide(d, slide, Math.min(at, d.slides.length))),
    };
}

// A one-slide deck for the ai-facts payload builders (they only read `slides`). `onlyChartId`: that chart is
// the one described (ai-facts takes the largest chart of a slide).
function oneSlideDeck(slide: Slide, onlyChartId?: string): Deck {
    const elements = onlyChartId ? slide.elements.filter((e) => e.kind !== "chart" || e.id === onlyChartId) : slide.elements;
    return { id: "", title: "", month: "", officerName: "", themeId: "", createdAt: "", updatedAt: "", slides: [{ ...slide, hidden: false, elements }] };
}

// The slide's title text box: the text equal to the slide title, else the highest text near the top.
function titleElementOf(slide: Slide): TextElement | undefined {
    const texts = slide.elements.filter((e): e is TextElement => e.kind === "text" && !e.aiRole);
    const t = (slide.title ?? "").trim();
    return (t ? texts.find((e) => e.text.trim() === t) : undefined) ?? [...texts].filter((e) => e.y < 140).sort((a, b) => a.y - b.y)[0];
}

// Every selected item applied in ONE commit (one undo step).
const commitAll = (commit: Commit, sel: ReviewItem[], fn: (d: Deck, it: ReviewItem) => Deck) => commit((d) => sel.reduce(fn, d));

async function insightsFor(utils: AiUtils, deck: Deck, opts: AiRunOptions, theme: Theme, commit: Commit): Promise<AiResult | null> {
    const payload = insightSlides(deck);
    if (!payload.length) return null;
    const r = await runInsights(utils, payload, opts.lang);
    const titles = new Map(payload.map((p) => [p.slideId, p.title]));
    const items: ReviewItem[] = r.slides
        .filter((s) => s.bullets.length > 0)
        .map((s) => ({ id: s.slideId, title: `Key insights: ${titles.get(s.slideId) || "slide"}`, text: bulletsText(s.bullets) }));
    return {
        items,
        apply: (sel) => commitAll(commit, sel, (d, it) => withSlide(d, it.id, (s) => applyInsights(s, parseBullets(it.text ?? ""), theme))),
    };
}

async function imageFor(utils: AiUtils, opts: AiRunOptions, shape: "slide" | "card", title: string, place: (d: Deck, photo: { uri: string; naturalW: number; naturalH: number }) => Deck, commit: Commit): Promise<AiResult> {
    const photo = await runImage(utils, opts.prompt ?? "", opts.style ?? "photo", shape);
    return {
        items: [{ id: "image", title, imageUri: photo.uri }],
        apply: () => commit((d) => place(d, photo)),
        discard: () => { discardImage(photo.uri); },
    };
}

// ---- element level (✨ in the element toolbar)

export function elementJob(p: { utils: AiUtils; el: SlideElement; slide: Slide; theme: Theme; commit: Commit }): AiJob | null {
    const { utils, el, slide, theme, commit } = p;
    const sid = slide.id;

    if (el.kind === "text") {
        return {
            title: "AI: this text",
            actions: [...TEXT_ACTIONS, voiceAction("speak", "Speak", "Say the points; AI writes them as bullets here")],
            run: async (key, opts) => {
                if (key === "speak") {
                    return voiceFor(utils, opts, "bullets", undefined, (r) => (r.text?.trim() ? [{
                        id: el.id, title: "Spoken points", text: r.text.trim(),
                        choice: { options: [{ key: "replace", label: "Replace the text" }, { key: "append", label: "Add below" }], value: el.text.trim() ? "append" : "replace" },
                    }] : null), ([it]) => commit((d) => {
                        const cur = elementOf(d, sid, el.id, "text");
                        if (!cur || !it?.text?.trim()) return d;
                        return setText(d, sid, el.id, voiceText(cur, it.text, it.choice?.value === "replace" ? "replace" : "append"));
                    }));
                }
                const r = await runRewrite(utils, textRequest(key, opts, el.text.slice(0, TEXT_CAP)), opts.lang);
                const out = r.text?.trim();
                if (!out) return null;
                const rest = el.text.slice(TEXT_CAP);   // a very long box: only the first part was sent
                return {
                    items: [{ id: el.id, title: TEXT_ACTIONS.find((a) => a.key === key)?.label ?? "Text", text: out }],
                    apply: ([it]) => commit((d) => setText(d, sid, el.id, (it.text ?? "") + rest)),
                };
            },
        };
    }

    if (el.kind === "table") {
        if (el.linkedChartId) return null;   // mirrors its chart: edit the chart instead
        const actions: AiAction[] = [
            { key: "names", label: "Fix names and spelling", description: "Spelling, capitals, the same name written the same way", icon: SpellCheck, kind: "text" },
            ...(el.headerRow ? [{ key: "headers", label: "Translate headers", description: "Column headers into the language chosen above", icon: Languages, kind: "text" as const }] : []),
            { key: "fill", label: "Fill empty cells", description: "From the other columns where the answer is clear", icon: Table2, kind: "text" },
            { key: "custom", label: "Rewrite as…", description: "Your own instruction", icon: PenLine, kind: "text", needsPrompt: true, placeholder: "e.g. write areas in capitals" },
            photoAction("Fill from photo", "Rows from a photo of a register or list; keeps the header"),
            isPairsTable(slide, el)
                ? voiceAction("speak", "Speak problems and solutions", "Say each problem and its solution; they become the rows")
                : voiceAction("speak", "Speak rows", "Say the rows; they fill this table under its header"),
        ];
        return {
            title: "AI: this table",
            actions,
            run: async (key, opts) => {
                if (key === "photo") return fillFromPhoto(utils, el, sid, opts, theme, commit);
                if (key === "speak") return voiceTableJob(utils, el, slide, opts, theme, commit);
                const input = rewriteInput(el);
                if (!("rows" in input)) return null;
                const rows = key === "headers" ? input.rows.slice(0, 1) : input.rows;
                const req: RewriteRequest =
                    key === "names" ? { mode: "grammar", instruction: "Fix spelling and capitalisation; write the same name the same way in every row.", rows }
                    : key === "headers" ? { mode: "translate", instruction: `Translate these column headers into ${langName(opts.lang)}.`, rows }
                    : key === "fill" ? { mode: "custom", instruction: "Fill empty cells from the other columns where the answer is clear. Leave a cell empty when unsure. Do not change filled cells.", rows }
                    : { mode: "custom", instruction: opts.prompt, rows };
                const r = await runRewrite(utils, req, opts.lang);
                if (!r.rows?.length) return null;
                const preview = applyRewriteRows(el, input.cols, r.rows);
                return {
                    items: [{ id: el.id, title: actions.find((a) => a.key === key)?.label ?? "Table", rows: preview }],
                    apply: () => commit((d) => {
                        const cur = elementOf(d, sid, el.id, "table");
                        return cur ? updateElement(d, sid, el.id, { rows: applyRewriteRows(cur, input.cols, r.rows!) }) : d;
                    }),
                };
            },
        };
    }

    if (el.kind === "chart") {
        return {
            title: "AI: this chart",
            actions: [
                { key: "insights", label: "Write insights", description: "2-3 key points beside the chart, from its numbers", icon: Lightbulb, kind: "text" },
                { key: "title", label: "Suggest a clearer title", description: "A short title that says what the chart shows", icon: Heading, kind: "text" },
            ],
            run: async (key, opts) => {
                if (key === "insights") return insightsFor(utils, oneSlideDeck(slide, el.id), opts, theme, commit);
                const r = await runRewrite(utils, { mode: "custom", instruction: "Suggest one short, clear slide title (at most 8 words) for this chart. Reply with the title only.", text: chartSummary(slide, el) }, opts.lang);
                const t = r.text?.trim().replace(/^["'“]|["'”]$/g, "");
                if (!t) return null;
                return {
                    items: [{ id: "title", title: "Slide title", text: t }],
                    apply: ([it]) => commit((d) => {
                        const s = slideOf(d, sid);
                        const title = (it.text ?? "").trim();
                        if (!s || !title) return d;
                        const te = titleElementOf(s);
                        const next = te ? setText(d, sid, te.id, title) : d;
                        return updateSlide(next, sid, { title });
                    }),
                };
            },
        };
    }

    if ((el.kind === "shape" && el.shape === "roundRect") || el.kind === "image") {
        const picture = el.kind === "image" && el.uri !== LOGO_URI ? el : null;
        return {
            title: "AI: image",
            actions: [
                imageAction("Generate image", "Describe it in a few words; it fills this card"),
                ...(picture ? [{ key: "convert", label: "Convert to table", description: "A picture of a table becomes a table you can edit, in its place", icon: Table2, kind: "vision" as const, ownPhoto: true }] : []),
            ],
            run: async (key, opts) => {
                if (key === "convert" && picture) return convertToTable(utils, picture, sid, opts, theme, commit);
                return imageFor(utils, opts, "card", "Generated image", (d, photo) => applyImageToCard(d, sid, el.id, photo), commit);
            },
        };
    }
    return null;
}

// "Convert to table": the picture's visible part is read (vision use) and, after review, replaced by a table at
// its place; rows that do not fit go to "(continued)" slides. One commit.
async function convertToTable(utils: AiUtils, el: ImageElement, sid: string, opts: AiRunOptions, theme: Theme, commit: Commit): Promise<AiResult | null> {
    const photo = await tablePhotoFromImage(el);
    let rows: string[][], merges: Merge[];
    try {
        const r = await runTableFromPhoto(utils, photo.base64, opts.lang);
        ({ rows, merges } = normalizePhotoTable(r.rows ?? [], r.merges));
    } finally {
        photo.discard();
    }
    if (!rows.length) return null;
    return {
        items: [{ id: el.id, title: `Table from picture: ${rowCount(Math.max(0, rows.length - 1))}`, rows, merges, editableRows: true, note: `The picture is replaced by this table. ${PHOTO_NOTE}` }],
        apply: ([it]) => commit((d) => {
            const s = slideOf(d, sid);
            if (!s || !it?.rows?.length) return d;
            const { slide: next, extra } = imageToTable(s, el.id, it.rows, theme, it.merges);
            return insertSlidesAfter(updateSlide(d, sid, { elements: next.elements }), sid, extra);
        }),
    };
}

function chartSummary(slide: Slide, c: ChartElement): string {
    const lines = [
        `Current title: ${slide.title ?? ""}`,
        `Categories: ${c.categories.join(", ")}`,
        ...c.series.map((s) => `${s.name}: ${s.values.map((v) => (v == null ? "-" : String(v))).join(", ")}`),
    ];
    return lines.join("\n").slice(0, TEXT_CAP);
}

// ---- text editor (acts on the selected words, or all)

export function selectionJob(p: { utils: AiUtils; text: string; range: [number, number]; onApply: (next: string) => void }): AiJob {
    const { utils, text, onApply } = p;
    const [a, b] = p.range;
    const part = text.slice(a, b);
    return {
        title: a === 0 && b === text.length ? "AI: all text" : "AI: selected words",
        subtitle: short(part.replace(/\s+/g, " "), 80),
        actions: TEXT_ACTIONS,
        run: async (key, opts) => {
            const r = await runRewrite(utils, textRequest(key, opts, part.slice(0, TEXT_CAP)), opts.lang);
            const out = r.text?.trim();
            if (!out) return null;
            return {
                items: [{ id: "sel", title: TEXT_ACTIONS.find((x) => x.key === key)?.label ?? "Text", text: out }],
                apply: ([it]) => onApply(text.slice(0, a) + (it.text ?? "") + part.slice(TEXT_CAP) + text.slice(b)),
            };
        },
    };
}

// ---- beautify

const BEAUTIFY_HINT = "Offers 2-4 redesigns to flip between: icon cards for lists, key point for paragraphs, styled tables, KPI cards and best-month charts. Your words, numbers and names stay.";

// Each slide: one AI design pass (one text use each, one after the other), then every redesign that fits the slide
// (beautify-options.ts: list / paragraph / table / chart designs, combined on a chart + table slide, and the AI's own
// small actions), best first, built on the phone. A failed request (or an older server) still gets the local designs;
// a slide with none is skipped (said once) and when every one fails the error is shown. `background`: a generated
// picture behind a title / section slide (one image use). The review shows before / after with the options as chips;
// Apply changes every ticked slide in ONE commit (one undo step).
async function beautifyFor(utils: AiUtils, slides: Slide[], opts: AiRunOptions, theme: Theme, commit: Commit, label: (s: Slide) => string): Promise<AiResult | null> {
    const items: ReviewItem[] = [];
    const photos: string[] = [];
    let firstError: unknown = null, failed = 0;
    for (const slide of slides) {
        const list = listOf(slide);
        const para = list ? null : paragraphOf(slide);
        let ai: BeautifyAi = {};
        let aiError: unknown = null;
        try {
            const r = await runBeautify(utils, beautifyInput(slide, list?.items, para?.sentences), opts.lang);
            const done = beautifySlide(slide, r.actions, theme, r.textCap);
            let after = done.slide;
            let detail = describeActions(done.actions, layoutName);
            let changed = done.changed;
            if (opts.background && canHaveBackground(slide)) {
                try {
                    const photo = await runImage(utils, backgroundPrompt(slide), "photo", "slide");
                    photos.push(photo.uri);
                    after = withBackground(after, photo, theme);
                    detail += " · background picture";
                    changed = true;
                } catch (e) {
                    console.warn("[ai] beautify background failed", e);
                    toast.error(`No background picture: ${aiErrorMessage(e, "image")}`);
                }
            }
            ai = { redesign: r.redesign, keySentence: r.keySentence, ...(changed ? { tidy: { slide: after, detail } } : {}) };
        } catch (e) {
            console.warn("[ai] beautify failed; local designs only", e);
            aiError = e;
        }
        const options = beautifyOptions(slide, theme, ai);
        if (!options.length) {
            // nothing to see: not offered (two identical previews looked like Beautify did nothing)
            if (aiError) { firstError ??= aiError; failed++; }
            continue;
        }
        const first = options[0];
        items.push({
            id: slide.id, title: label(slide), slide: first.slide, before: slide, theme,
            note: options.length > 1 ? `${options.length} designs: tap one to preview it` + (aiError ? " · AI not reached: designs made on the phone" : "") : aiError ? "AI not reached: design made on the phone" : undefined,
            choice: { options: options.map((o) => ({ key: o.key, label: o.label })), value: first.key },
            slides: Object.fromEntries(options.map((o) => [o.key, o.slide])),
            details: Object.fromEntries(options.map((o) => [o.key, o.detail])),
        });
    }
    if (!items.length && firstError) throw firstError;
    if (failed) toast.error(`${failed} slide${failed > 1 ? "s" : ""} could not be beautified: ${aiErrorMessage(firstError, "text")}`);
    const used = new Set<string>();
    return {
        items,
        empty: slides.length > 1 ? "These slides already look good. Nothing to change." : "This slide already looks good. Nothing to change.",
        apply: (sel) => {
            for (const it of sel) reviewSlide(it)?.elements.forEach((e) => { if (e.kind === "image") used.add(e.uri); });
            for (const uri of photos) if (!used.has(uri)) discardImage(uri);
            commitAll(commit, sel, (d, it) => {
                const s = reviewSlide(it);
                return s && slideOf(d, it.id) ? updateSlide(d, it.id, { elements: s.elements, layoutId: s.layoutId, type: s.type, title: s.title }) : d;
            });
        },
        discard: photos.length ? () => { for (const uri of photos) discardImage(uri); } : undefined,
    };
}

// ---- slide level (✨ in the editor's right rail)

// Text boxes "Improve all text" rewrites: not the title, not the AI insights panel, not empty.
const improvable = (slide: Slide) => {
    const title = titleElementOf(slide);
    return slide.elements.filter((e): e is TextElement => e.kind === "text" && !e.aiRole && e.id !== title?.id && e.text.trim().length > 2);
};
const PART = /^\[(\d+)\]\s*$/;

export function slideJob(p: { utils: AiUtils; deck: Deck; slide: Slide; theme: Theme; commit: Commit }): AiJob {
    const { utils, deck, slide, theme, commit } = p;
    const sid = slide.id;
    const hasInsights = insightSlides(oneSlideDeck(slide)).length > 0;
    const draft = draftSlide(slide);
    const texts = improvable(slide);
    const cards = slide.elements.filter((e) => e.kind === "shape" && e.shape === "roundRect").sort((x, y) => x.y - y.y || x.x - y.x);
    const background = !cards.length && ["title", "section", "image", "custom", "text"].includes(slide.type);
    const table = slide.elements.filter((e): e is TableElement => e.kind === "table" && !e.linkedChartId).sort((a, b) => b.w * b.h - a.w * a.h)[0];

    const actions: AiAction[] = [
        ...(hasInsights ? [{ key: "insights", label: "Write insights", description: "2-3 key points from this slide's numbers", icon: Lightbulb, kind: "text" as const }] : []),
        ...(draft ? [{ key: "draft", label: "Draft this slide", description: "From this month's numbers; keeps your own lines", icon: FileText, kind: "text" as const }] : []),
        ...(texts.length ? [{ key: "improve", label: "Improve all text", description: `Clearer wording for ${texts.length} text box${texts.length > 1 ? "es" : ""}`, icon: Type, kind: "text" as const }] : []),
        ...(cards.length ? [imageAction("Generate an illustration", "Fills the first photo card on this slide")]
            : background ? [imageAction("Generate a background", "A picture behind everything on this slide")] : []),
        photoAction("Table from photo", "A new table slide after this one, read from a photo"),
        voiceAction("speakText", "Speak bullet points", "A new text box on this slide"),
        table ? voiceAction("speakRows", isPairsTable(slide, table) ? "Speak problems and solutions" : "Speak rows", "They fill this slide's table under its header")
            : voiceAction("speakRows", "Speak a table", "A new table slide after this one"),
        infographicAction(deck, "A new slide after this one"),
        { key: "beautify", label: "Beautify this slide", description: BEAUTIFY_HINT, icon: WandSparkles, kind: "beautify", allowBackground: canHaveBackground(slide) },
    ];

    return {
        title: "AI: this slide",
        subtitle: slide.title ? short(slide.title, 60) : undefined,
        actions,
        empty: "Nothing for AI on this slide yet. Add text, a table or a chart.",
        run: async (key, opts) => {
            if (key === "insights") return insightsFor(utils, oneSlideDeck(slide), opts, theme, commit);
            if (key === "beautify") return beautifyFor(utils, [slide], opts, theme, commit, (s) => `Beautify: ${short(s.title ?? "slide", 50)}`);
            if (key === "photo") return photoSlidesFor(utils, opts, theme, commit, (d, slides) => insertSlidesAfter(d, sid, slides));
            if (key === "infographic") return infographicFor(utils, deck, opts, theme, commit, (d, s) => insertSlidesAfter(d, sid, [s]));
            if (key === "speakText") {
                return voiceFor(utils, opts, "bullets", undefined, (r) => (r.text?.trim() ? [{ id: "voice-text", title: "New text box", text: r.text.trim() }] : null),
                    ([it]) => commit((d) => {
                        const s = slideOf(d, sid);
                        return s && it?.text?.trim() ? addElement(d, sid, voiceTextBox(s, it.text, theme)) : d;
                    }));
            }
            if (key === "speakRows") {
                if (table) return voiceTableJob(utils, table, slide, opts, theme, commit);
                return voiceFor(utils, opts, "rows", undefined, (r) => {
                    const rows = normalizePhotoRows(r.rows ?? []);
                    return rows.length ? [{ id: "voice-table", title: `New table: ${rowCount(Math.max(0, rows.length - 1))}`, rows, editableRows: true }] : null;
                }, ([it]) => {
                    const slides = photoTableSlides(it?.rows ?? [], theme);
                    if (slides.length) commit((d) => insertSlidesAfter(d, sid, slides));
                });
            }
            if (key === "draft" && draft) {
                const r = await runDraft(utils, { facts: draftFacts(deck), slides: [draft] }, opts.lang);
                const s = r.slides.find((x) => x.slideId === sid) ?? r.slides[0];
                if (!s || (!s.text?.trim() && !s.rows?.length)) return null;
                return {
                    items: [{ id: sid, title: `Draft: ${short(slide.title ?? "slide")}`, text: s.rows?.length ? undefined : s.text?.trim(), rows: s.rows }],
                    apply: ([it]) => commit((d) => withSlide(d, sid, (x) => applyDraft(x, it.rows ? { rows: it.rows } : { text: it.text }))),
                };
            }
            if (key === "improve") {
                const joined = texts.map((t, k) => `[${k + 1}]\n${t.text}`).join("\n").slice(0, TEXT_CAP);
                const r = await runRewrite(utils, { mode: "professional", instruction: "Improve each numbered part separately. Keep every [n] marker line and the order.", text: joined }, opts.lang);
                const parts = splitParts(r.text ?? "");
                const items: ReviewItem[] = texts
                    .map((t, k) => ({ el: t, out: parts.get(k + 1)?.trim() }))
                    .filter((x): x is { el: TextElement; out: string } => !!x.out && x.out !== x.el.text.trim())
                    .map((x) => ({ id: x.el.id, title: short(x.el.text.replace(/\s+/g, " ")), text: x.out }));
                return { items, apply: (sel) => commitAll(commit, sel, (d, it) => setText(d, sid, it.id, it.text ?? "")) };
            }
            if (key === "image") {
                if (cards.length) {
                    const card = cards[0];
                    return imageFor(utils, opts, "card", "Illustration for the photo card", (d, photo) => applyImageToCard(d, sid, card.id, photo), commit);
                }
                return imageFor(utils, opts, "slide", "Slide background", (d, photo) => {
                    const s = slideOf(d, sid);
                    if (!s) return d;
                    const box = { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H };
                    const z = Math.min(0, ...s.elements.map((e) => e.z)) - 1;
                    return addElement(d, sid, { ...newImageElement(photo, box, z), crop: coverCrop(photo.naturalW, photo.naturalH, box) });
                }, commit);
            }
            return null;
        },
    };
}

// "[1]\n...\n[2]\n..." -> part number -> text.
function splitParts(text: string): Map<number, string> {
    const out = new Map<number, string>();
    let cur: number | null = null;
    let buf: string[] = [];
    const flush = () => { if (cur != null) out.set(cur, buf.join("\n")); };
    for (const line of text.split("\n")) {
        const m = PART.exec(line.trim());
        if (m) { flush(); cur = Number(m[1]); buf = []; }
        else if (cur != null) buf.push(line);
    }
    flush();
    return out;
}

// ---- deck level (✨ in the slide sorter)

export function deckJob(p: { utils: AiUtils; deck: Deck; theme: Theme; commit: Commit }): AiJob {
    const { utils, deck, theme, commit } = p;
    const data = insightSlides(deck);
    const drafts = draftPayload(deck);
    const index = new Map(deck.slides.map((s, i) => [s.id, i + 1]));
    const actions: AiAction[] = [
        ...(data.length ? [{ key: "insights", label: "Insights for all data slides", description: `${data.length} slide${data.length > 1 ? "s" : ""}, one AI use`, icon: Lightbulb, kind: "text" as const }] : []),
        ...(drafts.slides.length ? [{ key: "drafts", label: "Draft all narrative slides", description: "Targets, Work Plan, Problems; one AI use", icon: FileText, kind: "text" as const }] : []),
        ...(deck.slides.length ? [{
            key: "beautify", label: "Beautify slides…", description: "Pick slides; one AI use each. " + BEAUTIFY_HINT, icon: WandSparkles, kind: "beautify" as const,
            choices: deck.slides.filter((s) => !s.hidden).map((s) => ({ id: s.id, label: `${index.get(s.id)}. ${short(s.title || "Untitled slide", 50)}` })),
        }] : []),
    ];
    return {
        title: "AI: whole presentation",
        actions,
        empty: "No slides in this presentation.",
        run: async (key, opts) => {
            if (key === "beautify") {
                const pick = new Set(opts.slideIds ?? []);
                const slides = deck.slides.filter((s) => pick.has(s.id));
                return beautifyFor(utils, slides, opts, theme, commit, (s) => `Slide ${index.get(s.id) ?? "?"}: ${short(s.title || "Untitled slide", 50)}`);
            }
            if (key === "insights") {
                const r = await insightsFor(utils, deck, opts, theme, commit);
                if (r) r.items = r.items.map((it) => ({ ...it, title: `Slide ${index.get(it.id) ?? "?"}: ${it.title.replace(/^Key insights: /, "")}` }));
                return r;
            }
            if (key === "drafts") {
                const r = await runDraft(utils, drafts, opts.lang);
                const items: ReviewItem[] = r.slides
                    .filter((s) => index.has(s.slideId) && (s.text?.trim() || s.rows?.length))
                    .map((s) => {
                        const slide = deck.slides.find((x) => x.id === s.slideId);
                        return { id: s.slideId, title: `Slide ${index.get(s.slideId)}: ${short(slide?.title ?? "")}`, text: s.rows?.length ? undefined : s.text?.trim(), rows: s.rows };
                    });
                return {
                    items,
                    apply: (sel) => commitAll(commit, sel, (d, it) => withSlide(d, it.id, (x) => applyDraft(x, it.rows ? { rows: it.rows } : { text: it.text }))),
                };
            }
            return null;
        },
    };
}

