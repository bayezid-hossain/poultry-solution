import type { PresentationExtras } from "./extras";
import * as G from "./generators";
import { broodingSlide, cardListSlide, chartTableSlide, contentsSlide, keyPointsSlide, LOGO_URI, marketVisitSlide, sectionSlide, tableSlides, thankYouSlide, titleSlide, workingAreaSlide } from "./layouts";
import { monthLabel, newDeck, newId, withNewIds, type Deck, type Slide, type TableElement, type TextElement } from "./model";
import { annualWithDocIn, monthFigures } from "./month-figures";
import { monthMerge, sumDiffers, type MonthDiff } from "./month-merge";
import { monthEdits } from "./month-label";
import { applyTextEdit, compactRuns, replaceInRuns, runsOf } from "./rich-text";
import { seasonContent } from "./season-content";
import { STD_ASSETS } from "./std-assets";
import { effectiveTargets } from "./targets";
import { getTheme, type Theme } from "./themes";

type FarmerItem = G.FarmerRow;
// Price policy rows from officer.pricePolicies.list (decimal columns arrive as strings).
export type PolicyRow = { effectiveFrom: string | Date; baseSellPrice: string; docPricePerBird?: string | number | null; feedPricePerBag?: string | number | null };

export type AutoData = {
    annual: Parameters<typeof G.docPlacementByMonth>[0];
    production: Parameters<typeof G.productionRecord>[0];
    placements: Parameters<typeof G.areaVolume>[0];
    active: Parameters<typeof G.runningStock>[0];
    farmers: { items: FarmerItem[] };
    policies: PolicyRow[];
    orgName?: string | null;   // the officer's organization (own row of the policy table)
    placedThisMonth: number;
    // officer.reports.presentationExtras; missing on an older server (those slides fall back to the data above)
    extras?: PresentationExtras;
    // Typed DOC targets of every saved deck (targets.ts targetHistory); the deck's own typed targets win over them.
    targetHistory?: Record<string, number>;
};

// Department line on the title slide.
// Title-slide department line from the officer's account: "CBF Department, <organization>, <branch> Branch".
export function departmentLine(orgName?: string | null, branch?: string | null): string {
    return ["CBF Department", orgName?.trim(), branch?.trim() ? `${branch.trim()} Branch` : null].filter(Boolean).join(", ");
}

export type Season = "Summer" | "Monsoon" | "Winter";
// Mar–Jun Summer, Jul–Oct Monsoon, Nov–Feb Winter. `month` is "YYYY-MM".
export function seasonOf(month: string): Season {
    const m = Number(month.slice(5, 7));
    return m >= 3 && m <= 6 ? "Summer" : m >= 7 && m <= 10 ? "Monsoon" : "Winter";
}

export const contentsItems = (month: string) => ["DOC Placements & Overview", "Customers & Farm Equipment", "Analysis Of Production Record", `${seasonOf(month)} Management`, "Policy", "Problems and Solution", "Overview", "Feed Stock", "Month wise Doc placement", "Month wise Production Record", "Month wise Price", "Farmer analysis", "Target & Workplan"];
// Kept for callers that want the list without a month (season word is generic).
export const SECTIONS = contentsItems("2026-01").map((t) => (t === "Winter Management" ? "Seasonal Management" : t));

export const COMPETITORS = ["CP", "ACI", "Paragon", "Alal 71", "Suguna", "Kazi", "Mars", "Agro Get", "Biswash", "Abir", "Towa", "Other"];
// Competitors listed under the officer's own organization (first row) in the policy table.
export const POLICY_COMPETITORS = ["C.P Company", "Paragon", "March Feed", "Tamim Agro", "Kazi Farm", "Biswas", "Suguna"];
const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
const EQUIPMENT_HEAD = G.EQUIPMENT_HEAD;
const TARGETS_TEXT = "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. Ensure 100% farmer brooding training.\n4. Improve documentation & farm management.\n5. Clear feed stock batch wise.\n6. Select good farmers and avoid bad farmers.\n7. Maintain target DOC, feed and sale properly.";
const WORK_PLAN_TEXT = "1. Search and develop new farmers to expand the business.\n2. Motivate farmers to do business with us.\n3. Ensure maximum supervision for every farm.\n4. Keep farm mortality as low as possible.\n5. Develop regular parties/traders who take our ready broiler continuously.\n6. Increase supervision so that illegal loss of chickens does not occur at farmer level.\n7. Fulfil my target every month.";
const CAPTION = "Name:\nCapacity:  Pcs\nLocation:";
// The work plan continues the targets, titled as in the standard deck.
export const WORK_PLAN_TITLE = "Continue……";
// "December, 2026" for the November deck: the month the targets are for.
export function targetsMonthLabel(month: string): string {
    const [y, m] = month.split("-").map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    return monthLabel(next).replace(" - ", ", ");
}

// Long titles get a smaller header font so they stay on one line above the content.
function fitTitles(slides: Slide[]): Slide[] {
    return slides.map((s) => {
        const len = (s.title ?? "").length;
        if (len <= 44 || s.type === "title" || s.type === "section") return s;
        const size = len > 56 ? 22 : 24;
        return { ...s, elements: s.elements.map((e) => (e.kind === "text" && e.text === s.title && e.y === 34 && (e.style.fontSize ?? 0) > size ? { ...e, style: { ...e.style, fontSize: size } } : e)) };
    });
}

// Distinct locations grouped ignoring case/extra spaces; most farmers first (ties: first seen).
// The label is the spelling used most in that group.
export function farmerAreas(f: { items: FarmerItem[] }): { name: string; count: number }[] {
    return G.areaGroups(f).map((g) => ({ name: g.name, count: g.ids.length }));
}

function latestPolicy(policies: PolicyRow[], month: string): PolicyRow | undefined {
    const [y, m] = month.split("-").map(Number);
    const end = new Date(y, m, 0, 23, 59, 59);
    return policies.filter((x) => new Date(x.effectiveFrom) <= end).sort((a, b) => +new Date(b.effectiveFrom) - +new Date(a.effectiveFrom))[0];
}
const bdt = (v: string | number | null | undefined) => (v == null || v === "" || !Number.isFinite(Number(v)) ? "" : `${Number(v)} BDT`);

// "<Season> Management": key points + brooding sheet for the deck month's season. Automatic (source
// "seasonManagement") so each new month gets the right season's pair, in this order.
export function seasonSlides(month: string, theme: Theme): Slide[] {
    const c = seasonContent(seasonOf(month));
    return [
        keyPointsSlide({ ...c.keyPoints, source: "seasonManagement" }, theme),
        broodingSlide({ ...c.brooding, source: "seasonManagement" }, theme),
    ];
}

// Problems & Solution starts with the officer's standing issues (edited freely; a manual slide).
export const PROBLEMS_ROWS: string[][] = [
    ["Problems", "Solution"],
    ["The farmer bill is very late, this is a very bad issue for our company", "Dear Boss, we request that the farm bill be paid as soon as possible. Other companies deliver in 3 days, such as CP, Paragon, Mars. This needs to be solved ASAP."],
    ["Feed load and unload is delayed due to depot transfer", "Feed load and unloading should be on time"],
    ["", ""],
];

// The officer's branch from the title slide's department line ("CBF Department, <org>, <branch> Branch", made by
// departmentLine from the account), for the feed sale title. Unknown: undefined (the title goes without it).
export function branchOf(department: string | undefined): string | undefined {
    const m = /,\s*([^,]+?)\s+Branch\s*$/i.exec(department ?? "");
    return m?.[1].trim() || undefined;
}
const deckBranch = (d: Deck) => branchOf(d.slides.find((s) => s.type === "title")?.elements.find((e): e is TextElement => e.kind === "text" && e.slot === "department")?.text);

function autoSlides(month: string, auto: AutoData, targets: Record<string, number>, theme: Theme, branch?: string): Record<string, Slide[]> {
    const year = Number(month.slice(0, 4));
    // Typed targets carry forward: a month without one shows the latest earlier target (targets.ts).
    const eff = effectiveTargets([auto.targetHistory, targets], year);
    // target, DOC IN and achievement of the deck month: one computation for every slide that shows them
    const fig = monthFigures(month, auto, targets);
    const annual = annualWithDocIn(auto.annual, fig);
    const all: Record<string, Slide[]> = {
        targetVsAchievement: [G.targetVsAchievement({ placed: fig.docIn, target: fig.target }, theme)],
        areaVolume: [G.areaVolume(auto.placements, auto.farmers, { placed: fig.docIn, target: fig.target, month, areas: fig.areas }, theme)],
        docByMonth: [G.docPlacementByMonth(annual, eff, theme, year, { month, value: fig.docIn })],
        runningStock: G.runningStock(auto.active, theme),
        emptyFarmers: G.emptyFarmers(auto.farmers, theme, auto.extras),
        productionRecord: G.productionRecord(auto.production, theme),
        annualPerformance: G.annualPerformance(annual, theme),
        feedByMonth: [G.feedByMonth(auto.annual, theme, auto.extras, year, branch)],
        fcrByMonth: [G.fcrByMonth(auto.annual, theme)],
        priceSummary: [G.priceSummary(auto.annual, auto.policies, year, theme)],
        seasonManagement: seasonSlides(month, theme),
        farmerCapacity: [G.farmerCapacity(auto.farmers, theme, auto.extras)],
        farmList: G.farmList(auto.farmers, theme, auto.extras),
        customers: G.customers(theme, auto.extras),
        regularCustomers: G.regularCustomers(theme, auto.extras),
        farmVisit: [G.farmVisit(month, theme, auto.extras)],
        problemsByMonth: [G.problemsByMonth(month, theme, auto.extras)],
        additions: G.additions(auto.farmers, month, theme, auto.extras),
        cancellations: G.cancellations(theme, auto.extras),
    };
    for (const k of Object.keys(all)) all[k] = fitTitles(all[k]);
    return all;
}

// Report data with nothing in it: carryOver needs AutoData even when no slide is regenerated (imports with every
// "Update from my data" switch off).
export const EMPTY_AUTO: AutoData = { annual: { monthlyData: [] }, production: [], placements: { farmers: [] }, active: { items: [] }, farmers: { items: [] }, policies: [], placedThisMonth: 0 };

// Titles of the automatic slides by generator key (all three seasons), built from the generators themselves so
// imported slides are recognised by the same titles the templates write.
let titlesCache: Record<string, string[]> | null = null;
export function templateTitles(): Record<string, string[]> {
    if (titlesCache) return titlesCache;
    const out: Record<string, string[]> = {};
    for (const month of ["2026-01", "2026-04", "2026-08"]) {
        for (const [key, slides] of Object.entries(autoSlides(month, EMPTY_AUTO, {}, getTheme("newhope")))) {
            const list = (out[key] ??= []);
            for (const s of slides) if (s.title && !list.includes(s.title)) list.push(s.title);
        }
    }
    return (titlesCache = out);
}

const empty = (n: number) => Array.from({ length: n }, () => "");
const rowsOf = (head: string[], n: number) => [head, ...Array.from({ length: n }, () => empty(head.length))];

// Manual slides: no `source`, so carryOver copies them (with the officer's edits) instead of regenerating.
// Some are prefilled from the officer's data when the deck is first built.
const manual = {
    workingArea: (t: Theme, auto: AutoData) => workingAreaSlide({ areas: farmerAreas(auto.farmers).map((a) => a.name) }, t),
    competitorCapacity: (t: Theme) => chartTableSlide({ title: "Area Wise Other Company Capacity", chartType: "bar", categories: [...COMPETITORS], series: [{ name: "Volume", values: COMPETITORS.map(() => null) }] }, t),
    ownEquipment: (t: Theme) => tableSlides({ title: "Own Farms Equipment", rows: rowsOf(EQUIPMENT_HEAD, 1), headerRow: true }, t),
    companyPolicy: (t: Theme, auto: AutoData, month: string) => {
        const p = latestPolicy(auto.policies ?? [], month);
        // Own organization first (filled from the officer's price policy), then the competitors; a competitor
        // whose name matches the organization is not listed twice.
        const own = auto.orgName?.trim() || "Our company";
        const ownRow = p ? [own, bdt(p.docPricePerBird), bdt(p.feedPricePerBag), bdt(p.baseSellPrice)] : [own, "", "", ""];
        const others = POLICY_COMPETITORS.filter((c) => !norm(own).includes(norm(c)) && !norm(c).includes(norm(own)));
        const rows = [ownRow, ...others.map((c) => [c, "", "", ""])];
        return tableSlides({ title: "Broiler Contract Farming Other Companies Policy", rows: [["Company Name", "DOC Price/Pcs", "Feed Price/Bag", "Ready Broiler Price/Kg"], ...rows], headerRow: true }, t);
    },
    otherProduction: (t: Theme) => tableSlides({ title: "Other Company Production Record In This Month", rows: rowsOf(["Name", "Company", "Doc", "Age", "A wt", "Fcr", "Profit"], 3), headerRow: true }, t),
    // Long sentences: smaller text and taller rows so each answer fits in two lines (the app shows two lines per cell).
    // Long sentences: taller rows and 13 pt, as the standard deck
    problemsSolution: (t: Theme) => tableSlides({ title: "Problems & Solution", rows: PROBLEMS_ROWS.map((r) => [...r]), headerRow: true }, t)
        .map((s) => ({ ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, h: 105 * e.rows.length, style: { ...e.style, fontSize: 13 } } : e)) })),
    // the targets set for the coming month ("Targets December, 2026" in the November deck), as the standard deck
    targets: (t: Theme, month: string) => cardListSlide({ title: `Targets ${targetsMonthLabel(month)}`, lines: TARGETS_TEXT.split("\n"), dot: "chart3" }, t),
    workPlan: (t: Theme) => cardListSlide({ title: WORK_PLAN_TITLE, lines: WORK_PLAN_TEXT.split("\n"), dot: "accent" }, t),
    marketVisit: (t: Theme) => marketVisitSlide({ title: "Market Visit", subtitle: "New farm & Old Farm visit pictures", caption: CAPTION }, t),
    thankYou: (t: Theme) => thankYouSlide({ title: "Thank You All" }, t),
};

function assemble(month: string, officerName: string, department: string, theme: Theme, a: Record<string, Slide[]>, auto: AutoData): Slide[] {
    const body: Slide[] = [
        sectionSlide({ title: `Doc Placement ${monthLabel(month).split(" - ")[0]}`, picture: STD_ASSETS.sectionDoc }, theme),
        manual.workingArea(theme, auto),
        manual.competitorCapacity(theme),
        ...a.targetVsAchievement, ...a.areaVolume,
        ...a.farmerCapacity,
        ...a.docByMonth, ...a.runningStock, ...a.emptyFarmers,
        ...a.farmList, ...manual.ownEquipment(theme),
        ...a.customers, ...a.regularCustomers, ...manual.companyPolicy(theme, auto, month),
        ...a.farmVisit,
        sectionSlide({ title: "Analysis of Production Record", picture: STD_ASSETS.sectionChicken }, theme),
        ...a.productionRecord, ...a.annualPerformance, ...manual.otherProduction(theme),
        ...a.feedByMonth, ...a.problemsByMonth,
        ...a.additions, ...a.cancellations,
        ...a.fcrByMonth, ...a.priceSummary,
        sectionSlide({ title: `Problems and ${seasonOf(month)} Management`, picture: STD_ASSETS.sectionProblems }, theme),
        ...a.seasonManagement,
        ...manual.problemsSolution(theme),
        sectionSlide({ title: "Target and Work Plan", picture: STD_ASSETS.sectionChicken }, theme),
        manual.targets(theme, month), manual.workPlan(theme),
        manual.marketVisit(theme),
        manual.thankYou(theme),
    ];
    const title = titleSlide({ title: "Monthly Presentation", subtitle: monthLabel(month), presenter: officerName, department }, theme);
    return fitTitles([title, contentsSlide({ items: contentsItems(month) }, theme), ...body]);
}

export function buildDeck(p: { month: string; officerName: string; department: string; themeId: string; auto: AutoData; targets: Record<string, number> }): Deck {
    const theme = getTheme(p.themeId);
    const d = newDeck({ month: p.month, officerName: p.officerName, themeId: p.themeId });
    return { ...d, targets: { ...p.targets }, slides: assemble(p.month, p.officerName, p.department, theme, autoSlides(p.month, p.auto, p.targets, theme, branchOf(p.department)), p.auto) };
}

// Columns of a regenerated report the data cannot fill, typed by the officer: kept from the slides being replaced,
// matched by the row's name (first column, case and spacing ignored), and only where the fresh cell is empty.
const TYPED_COLUMNS: Record<string, string[]> = {
    farmList: ["Quantity", "Fan", "Sprinkler/Shower", "Generator"],
    customers: ["Quantity/Pcs/Day", "Location", "Mobile", "Remark"],
    regularCustomers: ["Location", "Mobile"],
};
const keyOfName = (v: string | undefined) => (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
export function keepTypedCells(source: string, old: Slide[], fresh: Slide[]): Slide[] {
    const cols = TYPED_COLUMNS[source];
    if (!cols) return fresh;
    const tables = (list: Slide[]) => list.flatMap((s) => s.elements.filter((e): e is TableElement => e.kind === "table" && e.headerRow));
    const typed = new Map<string, Map<string, string>>();   // name -> header -> value
    for (const t of tables(old)) {
        const head = t.rows[0] ?? [];
        for (const r of t.rows.slice(1)) {
            const name = keyOfName(r[0]);
            if (!name) continue;
            const m = typed.get(name) ?? new Map<string, string>();
            head.forEach((h, c) => { if (cols.includes(h.trim()) && (r[c] ?? "").trim() && !m.has(h.trim())) m.set(h.trim(), r[c]); });
            typed.set(name, m);
        }
    }
    if (!typed.size) return fresh;
    return fresh.map((s) => ({
        ...s,
        elements: s.elements.map((e) => {
            if (e.kind !== "table" || !e.headerRow) return e;
            const head = e.rows[0] ?? [];
            return { ...e, rows: e.rows.map((r, i) => {
                const m = i === 0 ? undefined : typed.get(keyOfName(r[0]));
                return m ? r.map((v, c) => (v.trim() ? v : m.get(head[c]?.trim() ?? "") ?? v)) : r;
            }) };
        }),
    }));
}

// The report a slide shows: its generator, or the report an imported slide was recognised as.
export const reportSourceOf = (s: Slide): string | undefined => s.source ?? s.reportSource;

// What an update from the officer's data would make of a deck: `month` takes fresh values only for the deck's month
// on month-by-month report slides (other months as the slides show them; month-merge.ts), `all` rebuilds every month
// (the old behaviour). `differs`: earlier months where the slides and the data disagree; `restructured`: titles of
// report slides whose table the officer changed so much it could not be matched (both decks rebuild those whole).
// Snapshot reports (farmer lists of the month) are rebuilt whole in both.
export type UpdatePlan = { month: Deck; all: Deck; differs: MonthDiff[]; restructured: string[] };
export const planChanged = (p: UpdatePlan) => p.differs.length > 0 || p.restructured.length > 0;

// "Update from my data" on one slide: every slide of that report (e.g. a table and its "(continued)" slides,
// or a copy the officer made) is replaced by ONE fresh set built from `auto` for the deck's own month and DOC
// targets, placed where the first of them was. Same rule as carryOver: the first one's `hidden` flag applies
// to the whole set. Fresh slides use the deck's current theme. Other slides are untouched.
// Null when the source is not a report of this deck.
// Reports showing the same numbers (month-figures.ts: the month's target, DOC IN, achievement): updating one updates
// the others too, so they never disagree.
export const LINKED_REPORTS: string[][] = [["targetVsAchievement", "areaVolume", "docByMonth"]];
const linkedTo = (source: string) => LINKED_REPORTS.find((g) => g.includes(source)) ?? [source];

export function refreshPlan(deck: Deck, source: string, auto: AutoData): UpdatePlan | null {
    const fresh = autoSlides(deck.month, auto, deck.targets ?? {}, getTheme(deck.themeId), deckBranch(deck));
    if (!fresh[source] || !deck.slides.some((s) => reportSourceOf(s) === source)) return null;
    const group = linkedTo(source).filter((src) => fresh[src] && deck.slides.some((s) => reportSourceOf(s) === src));
    const mms = new Map(group.map((src) => {
        const old = deck.slides.filter((s) => reportSourceOf(s) === src);
        return [src, { old, mm: monthMerge(src, old, keepTypedCells(src, old, fresh[src]), deck.month) }] as const;
    }));
    const place = (pick: "merged" | "all"): Deck => {
        const slides: Slide[] = [];
        const placed = new Set<string>();
        for (const s of deck.slides) {
            const src = reportSourceOf(s);
            const m = src ? mms.get(src) : undefined;
            if (!src || !m) { slides.push(s); continue; }
            if (placed.has(src)) continue;
            slides.push(...m.mm[pick].map((f) => (s.hidden ? { ...f, hidden: true } : f)));
            placed.add(src);
        }
        return { ...deck, slides, updatedAt: new Date().toISOString() };
    };
    const all = [...mms.values()];
    return { month: place("merged"), all: place("all"), differs: sumDiffers(all.map((m) => m.mm.differs)), restructured: all.filter((m) => m.mm.restructured).map((m) => m.old[0].title ?? source) };
}

// The deck with that report updated; `mode` "month" (default): month-by-month slides take only the deck's month.
// Returns the deck unchanged when the source is not a report.
export function refreshSource(deck: Deck, source: string, auto: AutoData, mode: "month" | "all" = "month"): Deck {
    const plan = refreshPlan(deck, source, auto);
    return plan ? plan[mode] : deck;
}

// Automatic slides added to the template later: a deck made before one of them gets it right after the slides of
// the source it follows (once), so "From last month" and imports pick it up.
const ADDED_AFTER: Record<string, string> = { regularCustomers: "customers" };

// New month from an existing deck: automatic slides are regenerated in place (same order), manual slides (no
// `source`) are copied with new ids and their month words moved to the new month (month-label.ts: "Targets November
// - 2026", "Doc Placement October", "Targets December, 2026", "Jan To Dec - 2026" ...; titles and text boxes only,
// never table cells); the title slide is copied the same way (its presenter and department lines untouched) so the
// officer's edits survive. `p.targets` holds only what was typed now; it is merged over prev.targets.
// Month-by-month report slides take fresh values only for the new month; earlier months of the same year keep what
// the previous deck's slides show (month-merge.ts). Refresh (same month) uses carryOverPlan to offer "all months".
export function carryOver(prev: Deck, p: { month: string; auto: AutoData; targets: Record<string, number> }): Deck {
    return carryOverPlan(prev, p).month;
}

export function carryOverPlan(prev: Deck, p: { month: string; auto: AutoData; targets: Record<string, number> }): UpdatePlan {
    const theme = getTheme(prev.themeId);
    // Earlier months' targets come from the previous deck; a target typed now wins.
    const targets = { ...(prev.targets ?? {}), ...p.targets };
    const fresh = autoSlides(p.month, p.auto, targets, theme, deckBranch(prev));
    // "<Season> Management" (section, contents item, photos slide) follows the new season.
    const oldSeason = seasonOf(prev.month), newSeason = seasonOf(p.month);
    const pairs: [string, string][] = oldSeason !== newSeason ? [[`${oldSeason} Management`, `${newSeason} Management`]] : [];
    // "Targets December, 2026" names the month after the deck's (targetsMonthLabel): it moves with that month
    const after = (m: string) => { const [y, n] = m.split("-").map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`; };
    const editsOf = (t: string) => {
        const next = /^\s*Targets\b/.test(t) ? monthEdits(t, after(prev.month), after(p.month)) : [];
        return next.length ? next : monthEdits(t, prev.month, p.month);
    };
    const relabel = (t: string) => {
        const edits = editsOf(t);
        const moved = [...edits].reverse().reduce((acc, e) => acc.slice(0, e.start) + e.text + acc.slice(e.end), t);
        return pairs.reduce((acc, [a, b]) => acc.split(a).join(b), moved);
    };
    // Formatted text keeps its formatting: each replacement takes the style of the first character it replaces.
    const relabelText = (e: TextElement): TextElement => {
        const text = relabel(e.text);
        if (text === e.text) return e;
        if (!e.runs) return { ...e, text };
        let runs = runsOf(e), cur = e.text;
        for (const ed of [...editsOf(e.text)].reverse()) {
            cur = cur.slice(0, ed.start) + ed.text + cur.slice(ed.end);
            runs = applyTextEdit(runs, cur);
        }
        runs = pairs.reduce((acc, [a, b]) => replaceInRuns(acc, a, b), runs);
        return { ...e, text, runs: compactRuns(runs) };
    };
    const KEEP_ON_TITLE = new Set(["presenter", "presenterLabel", "department"]);
    const copy = (s: Slide): Slide => ({
        ...s,
        id: newId(),
        title: s.title == null ? s.title : relabel(s.title),
        elements: withNewIds(s.elements.map((e) => (e.kind !== "text" || (s.type === "title" && e.slot && KEEP_ON_TITLE.has(e.slot)) ? e : relabelText(e)))),
    });
    const used = new Set<string>();
    const has = new Set(prev.slides.map((s) => s.source).filter(Boolean));
    const slides: Slide[] = [];   // month-merged
    const allSlides: Slide[] = [];   // every month fresh
    const differs: MonthDiff[][] = [];
    const restructured: string[] = [];
    const push = (merged: Slide[], all = merged) => { slides.push(...merged); allSlides.push(...all); };
    for (const s of prev.slides) {
        if (!s.source && s.type === "photos" && s.layoutId === "photos2" && s.title === `${oldSeason} Management` && !s.elements.some((e) => e.kind === "image" && e.uri !== LOGO_URI)) {
            // Decks built before the seasonal slides had two empty photo cards here (no photo added, only the logo):
            // the season pair takes its place.
            if (!used.has("seasonManagement")) {
                push(fresh.seasonManagement);
                used.add("seasonManagement");
            }
        } else if (s.source && fresh[s.source]) {
            // All slides of one automatic source (e.g. a table spilling onto "(continued)" slides,
            // or a slide the officer duplicated) are replaced by ONE fresh set, placed where the
            // first of them was. The first one's `hidden` flag applies to the whole fresh set.
            if (!used.has(s.source)) {
                const src = s.source;
                const old = prev.slides.filter((x) => x.source === src);
                const mm = monthMerge(src, old, keepTypedCells(src, old, fresh[src]), p.month, prev.month);
                const hide = (list: Slide[]) => list.map((f) => (s.hidden ? { ...f, hidden: true } : f));
                push(hide(mm.merged), hide(mm.all));
                differs.push(mm.differs);
                if (mm.restructured) restructured.push(s.title ?? src);
                used.add(s.source);
                // a newer automatic slide that belongs after this one, missing from the old deck
                for (const [added, after] of Object.entries(ADDED_AFTER)) {
                    if (after === src && !has.has(added) && !used.has(added) && fresh[added]) {
                        push(fresh[added]);
                        used.add(added);
                    }
                }
            }
        } else {
            push([copy(s)]);
        }
    }
    const d = newDeck({ month: p.month, officerName: prev.officerName, themeId: prev.themeId });
    return {
        month: { ...d, slides, targets, carriedFromDeckId: prev.id },
        all: { ...d, slides: allSlides, targets, carriedFromDeckId: prev.id },
        differs: sumDiffers(differs),
        restructured,
    };
}
