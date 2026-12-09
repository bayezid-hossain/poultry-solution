import * as G from "./generators";
import { broodingSlide, captionedPhotosSlide, chartTableSlide, contentsSlide, keyPointsSlide, LOGO_URI, sectionSlide, tableSlides, textSlide, titleSlide } from "./layouts";
import { monthLabel, newDeck, newId, withNewIds, type Deck, type Slide, type TextElement } from "./model";
import { compactRuns, replaceInRuns, runsOf, setPlainText } from "./rich-text";
import { seasonContent } from "./season-content";
import { getTheme, type Theme } from "./themes";

type FarmerItem = Parameters<typeof G.emptyFarmers>[0]["items"][number] & { createdAt?: string | Date | null };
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

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const COMPETITORS = ["CP", "ACI", "Paragon", "Alal 71", "Suguna", "Kazi", "Mars", "Agro Get", "Biswash", "Abir", "Towa", "Other"];
// Competitors listed under the officer's own organization (first row) in the policy table.
export const POLICY_COMPETITORS = ["C.P Company", "Paragon", "March Feed", "Tamim Agro", "Kazi Farm", "Biswas", "Suguna"];
const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
const EQUIPMENT_HEAD = ["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"];
const TARGETS_TEXT = "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. Ensure 100% farmer brooding training.\n4. Improve documentation & farm management.\n5. Clear feed stock batch wise.\n6. Select good farmers and avoid bad farmers.\n7. Maintain target DOC, feed and sale properly.";
const WORK_PLAN_TEXT = "1. Search and develop new farmers to expand the business.\n2. Motivate farmers to do business with us.\n3. Ensure maximum supervision for every farm.\n4. Keep farm mortality as low as possible.\n5. Develop regular parties/traders who take our ready broiler continuously.\n6. Increase supervision so that illegal loss of chickens does not occur at farmer level.\n7. Fulfil my target every month.";
const CAPTION = "Name:\nCapacity:  Pcs\nLocation:";

// Long titles get a smaller header font so they stay on one line above the content.
function fitTitles(slides: Slide[]): Slide[] {
    return slides.map((s) => {
        const len = (s.title ?? "").length;
        if (len <= 44 || s.type === "title" || s.type === "section") return s;
        const size = len > 56 ? 22 : 24;
        return { ...s, elements: s.elements.map((e) => (e.kind === "text" && e.text === s.title && e.y === 34 && (e.style.fontSize ?? 0) > size ? { ...e, style: { ...e.style, fontSize: size } } : e)) };
    });
}

const cleanLoc = (l?: string | null) => (l ?? "").trim().replace(/\s+/g, " ");
// Distinct locations grouped ignoring case/extra spaces; most farmers first (ties: first seen).
// The label is the spelling used most in that group.
export function farmerAreas(f: { items: FarmerItem[] }): { name: string; count: number }[] {
    const groups = new Map<string, { count: number; spellings: Map<string, number> }>();
    for (const x of f.items) {
        const sp = G.realLocation(x.location);   // "Nothing", "None", "-" ... are not areas
        if (!sp) continue;
        const k = sp.toLowerCase();
        const g = groups.get(k) ?? { count: 0, spellings: new Map<string, number>() };
        g.count++;
        g.spellings.set(sp, (g.spellings.get(sp) ?? 0) + 1);
        groups.set(k, g);
    }
    return [...groups.values()].map((g) => {
        let name = "", n = 0;
        for (const [sp, c] of g.spellings) if (c > n) { name = sp; n = c; }
        return { name, count: g.count };
    }).sort((a, b) => b.count - a.count);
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

function autoSlides(month: string, auto: AutoData, targets: Record<string, number>, theme: Theme): Record<string, Slide[]> {
    const year = Number(month.slice(0, 4));
    const target = targets[month] ?? 0;
    const all: Record<string, Slide[]> = {
        targetVsAchievement: [G.targetVsAchievement({ placed: auto.placedThisMonth, target }, theme)],
        areaVolume: [G.areaVolume(auto.placements, auto.farmers, { placed: auto.placedThisMonth, target }, theme)],
        docByMonth: [G.docPlacementByMonth(auto.annual, targets, theme, year)],
        runningStock: G.runningStock(auto.active, theme),
        emptyFarmers: G.emptyFarmers(auto.farmers, theme),
        productionRecord: G.productionRecord(auto.production, theme),
        annualPerformance: G.annualPerformance(auto.annual, theme),
        feedByMonth: [G.feedByMonth(auto.annual, theme)],
        fcrByMonth: [G.fcrByMonth(auto.annual, theme)],
        priceSummary: [G.priceSummary(auto.annual, auto.policies, year, theme)],
        seasonManagement: seasonSlides(month, theme),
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
    workingArea: (t: Theme, auto: AutoData) => {
        const areas = farmerAreas(auto.farmers).slice(0, 8);
        const list = areas.length ? areas.map((a, i) => `${i + 1}. ${a.name}`).join("\n") : "1. \n2. \n3. ";
        return textSlide({ title: "Working Area", body: `This year my working area was:\n${list}` }, t);
    },
    competitorCapacity: (t: Theme) => chartTableSlide({ title: "Area Wise Other Company Capacity", chartType: "bar", categories: [...COMPETITORS], series: [{ name: "Volume", values: COMPETITORS.map(() => null) }] }, t),
    farmerNo: (t: Theme, auto: AutoData) => {
        const areas = farmerAreas(auto.farmers).slice(0, 8);
        const categories = areas.length ? [...areas.map((a) => a.name), "Total"] : ["Area 1", "Area 2", "Total"];
        const counts = areas.length ? [...areas.map((a) => a.count), auto.farmers.items.length] : categories.map(() => null);
        return chartTableSlide({ title: "My Area-Based Farmer No & Capacity", chartType: "bar", categories, series: [{ name: "Farmer No", values: counts }, { name: "Total Quantity", values: categories.map(() => null) }] }, t);
    },
    farmEquipment: (t: Theme, auto: AutoData) => {
        const farms = [...auto.farmers.items].sort((a, b) => Number(b.activeCyclesCount > 0) - Number(a.activeCyclesCount > 0) || a.name.localeCompare(b.name));
        const rows = farms.length ? farms.map((f) => [f.name, "", cleanLoc(f.location), "", "", ""]) : [empty(6)];
        return tableSlides({ title: "Total Farm List and Equipment", rows: [EQUIPMENT_HEAD, ...rows], headerRow: true }, t);
    },
    ownEquipment: (t: Theme) => tableSlides({ title: "Own Farms Equipment", rows: rowsOf(EQUIPMENT_HEAD, 1), headerRow: true }, t),
    customers: (t: Theme) => tableSlides({ title: "Broiler Customer List", rows: rowsOf(["Farmer Name", "Quantity/Pcs/Day", "Location", "Mobile", "Remark"], 3), headerRow: true }, t),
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
    farmVisit: (t: Theme, month: string) => {
        const s = chartTableSlide({ title: "Month Wise Daily Avg. Farm Visit", chartType: "bar", categories: [...G.MONTHS_SHORT], series: [{ name: "Visits", values: G.MONTHS_SHORT.map(() => null) }] }, t);
        s.elements.push({ id: newId(), kind: "text", text: `January To December - ${month.slice(0, 4)}`, x: 64, y: 98, w: 700, h: 30, rotation: 0, z: 3, style: { fontSize: 14, italic: true, color: t.bodyColor } });
        return s;
    },
    otherProduction: (t: Theme) => tableSlides({ title: "Other Company Production Record In This Month", rows: rowsOf(["Name", "Company", "Doc", "Age", "A wt", "Fcr", "Profit"], 3), headerRow: true }, t),
    problemsByMonth: (t: Theme, month: string) => textSlide({ title: `Faced with problems from Jan To Dec - ${month.slice(0, 4)}`, body: MONTH_NAMES.map((m) => `${m}: `).join("\n") }, t),
    additions: (t: Theme, auto: AutoData, month: string) => {
        const [y, m] = month.split("-").map(Number);
        const names = MONTH_NAMES.map(() => [] as string[]);
        for (const f of auto.farmers.items) {
            if (!f.createdAt) continue;
            const d = new Date(f.createdAt);
            if (Number.isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() + 1 > m) continue;
            names[d.getMonth()].push(f.name);
        }
        const rows = MONTH_NAMES.map((mn, i) => [mn, names[i].join(", "), "", ""]);
        return tableSlides({ title: "Jan – Dec Addition Farm List", rows: [["Month", "Name", "Capacity", "Total"], ...rows, ["Total", "", "", ""]], headerRow: true }, t);
    },
    cancellations: (t: Theme) => tableSlides({ title: "Jan – Dec Cancelation Farm List", rows: [["Month", "Name", "Capacity"], ...MONTH_NAMES.map((mn) => [mn, "", ""]), ["Total", "", ""]], headerRow: true }, t),
    // Long sentences: smaller text and taller rows so each answer fits in two lines (the app shows two lines per cell).
    problemsSolution: (t: Theme) => tableSlides({ title: "Problems & Solution", rows: PROBLEMS_ROWS.map((r) => [...r]), headerRow: true }, t)
        .map((s) => ({ ...s, elements: s.elements.map((e) => (e.kind === "table" ? { ...e, h: 60 * e.rows.length, style: { ...e.style, fontSize: 10 } } : e)) })),
    targets: (t: Theme, month: string) => textSlide({ title: `Targets ${monthLabel(month)}`, body: TARGETS_TEXT }, t),
    workPlan: (t: Theme) => textSlide({ title: "Work Plan", body: WORK_PLAN_TEXT }, t),
    marketVisit: (t: Theme) => captionedPhotosSlide({ title: "Market Visit", subtitle: "New farm & old farm visit pictures", caption: CAPTION }, t),
    thankYou: (t: Theme) => ({ ...sectionSlide({ title: "Thank You All" }, t), type: "section" as const }),
};

function assemble(month: string, officerName: string, department: string, theme: Theme, a: Record<string, Slide[]>, auto: AutoData): Slide[] {
    const body: Slide[] = [
        sectionSlide({ title: `Doc Placement ${monthLabel(month)}` }, theme),
        manual.workingArea(theme, auto),
        manual.competitorCapacity(theme),
        ...a.targetVsAchievement, ...a.areaVolume,
        manual.farmerNo(theme, auto),
        ...a.docByMonth, ...a.runningStock, ...a.emptyFarmers,
        ...manual.farmEquipment(theme, auto), ...manual.ownEquipment(theme),
        ...manual.customers(theme), ...manual.companyPolicy(theme, auto, month),
        manual.farmVisit(theme, month),
        sectionSlide({ title: "Analysis of Production Record" }, theme),
        ...a.productionRecord, ...a.annualPerformance, ...manual.otherProduction(theme),
        ...a.feedByMonth, manual.problemsByMonth(theme, month),
        ...manual.additions(theme, auto, month), ...manual.cancellations(theme),
        ...a.fcrByMonth, ...a.priceSummary,
        sectionSlide({ title: `Problems and ${seasonOf(month)} Management` }, theme),
        ...a.seasonManagement,
        ...manual.problemsSolution(theme),
        sectionSlide({ title: "Target and Work Plan" }, theme),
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
    return { ...d, targets: { ...p.targets }, slides: assemble(p.month, p.officerName, p.department, theme, autoSlides(p.month, p.auto, p.targets, theme), p.auto) };
}

// The report a slide shows: its generator, or the report an imported slide was recognised as.
export const reportSourceOf = (s: Slide): string | undefined => s.source ?? s.reportSource;

// "Update from my data" on one slide: every slide of that report (e.g. a table and its "(continued)" slides,
// or a copy the officer made) is replaced by ONE fresh set built from `auto` for the deck's own month and DOC
// targets, placed where the first of them was. Same rule as carryOver: the first one's `hidden` flag applies
// to the whole set. Fresh slides use the deck's current theme. Other slides are untouched.
// Returns the deck unchanged when the source is not a report.
export function refreshSource(deck: Deck, source: string, auto: AutoData): Deck {
    const fresh = autoSlides(deck.month, auto, deck.targets ?? {}, getTheme(deck.themeId))[source];
    if (!fresh || !deck.slides.some((s) => reportSourceOf(s) === source)) return deck;
    const slides: Slide[] = [];
    let placed = false;
    for (const s of deck.slides) {
        if (reportSourceOf(s) !== source) { slides.push(s); continue; }
        if (placed) continue;
        slides.push(...fresh.map((f) => (s.hidden ? { ...f, hidden: true } : f)));
        placed = true;
    }
    return { ...deck, slides, updatedAt: new Date().toISOString() };
}

// New month from an existing deck: automatic slides are regenerated in place (same order),
// manual slides (no `source`) are copied with new ids and last month's label ("November - 2026")
// replaced by the new one; the title slide is copied the same way so the officer's edits survive.
// `p.targets` holds only what was typed now; it is merged over prev.targets.
export function carryOver(prev: Deck, p: { month: string; auto: AutoData; targets: Record<string, number> }): Deck {
    const theme = getTheme(prev.themeId);
    // Earlier months' targets come from the previous deck; a target typed now wins.
    const targets = { ...(prev.targets ?? {}), ...p.targets };
    const fresh = autoSlides(p.month, p.auto, targets, theme);
    const oldLabel = monthLabel(prev.month), newLabel = monthLabel(p.month);
    // Replacements in order. Year-wide labels ("Jan To Dec - 2026", "January To December - 2026") move to the new
    // year first, so the month relabel cannot turn "December - 2026" inside them into the new month. Then last
    // month's label, then "<Season> Management" (section, contents item, photos slide) follows the new season.
    const oldYear = prev.month.slice(0, 4), newYear = p.month.slice(0, 4);
    const oldSeason = seasonOf(prev.month), newSeason = seasonOf(p.month);
    const pairs: [string, string][] = [
        ...(oldYear !== newYear ? [[`To Dec - ${oldYear}`, `To Dec - ${newYear}`], [`To December - ${oldYear}`, `To December - ${newYear}`]] as [string, string][] : []),
        ...(oldLabel && oldLabel !== newLabel ? [[oldLabel, newLabel]] as [string, string][] : []),
        ...(oldSeason !== newSeason ? [[`${oldSeason} Management`, `${newSeason} Management`]] as [string, string][] : []),
    ];
    const relabel = (t: string) => pairs.reduce((acc, [a, b]) => acc.split(a).join(b), t);
    // Formatted text keeps its formatting: each replacement takes the style of the first character it replaces.
    const relabelText = (e: TextElement, onlyExact: boolean): TextElement => {
        if (onlyExact) return e.text === oldLabel ? { ...e, ...setPlainText(e, newLabel) } : e;
        const text = relabel(e.text);
        if (text === e.text) return e;
        if (!e.runs) return { ...e, text };
        const runs = pairs.reduce((acc, [a, b]) => replaceInRuns(acc, a, b), runsOf(e));
        return { ...e, text, runs: compactRuns(runs) };
    };
    const copy = (s: Slide, onlyExact: boolean): Slide => ({
        ...s,
        id: newId(),
        title: onlyExact || s.title == null ? s.title : relabel(s.title),
        elements: withNewIds(s.elements.map((e) => (e.kind !== "text" ? e : relabelText(e, onlyExact)))),
    });
    const used = new Set<string>();
    const slides: Slide[] = [];
    for (const s of prev.slides) {
        if (s.type === "title") {
            // Only the month line changes; presenter, department and any styling edits stay.
            slides.push(copy(s, true));
        } else if (!s.source && s.type === "photos" && s.layoutId === "photos2" && s.title === `${oldSeason} Management` && !s.elements.some((e) => e.kind === "image" && e.uri !== LOGO_URI)) {
            // Decks built before the seasonal slides had two empty photo cards here (no photo added, only the logo):
            // the season pair takes its place.
            if (!used.has("seasonManagement")) {
                slides.push(...fresh.seasonManagement);
                used.add("seasonManagement");
            }
        } else if (s.source && fresh[s.source]) {
            // All slides of one automatic source (e.g. a table spilling onto "(continued)" slides,
            // or a slide the officer duplicated) are replaced by ONE fresh set, placed where the
            // first of them was. The first one's `hidden` flag applies to the whole fresh set.
            if (!used.has(s.source)) {
                slides.push(...fresh[s.source].map((f) => (s.hidden ? { ...f, hidden: true } : f)));
                used.add(s.source);
            }
        } else {
            slides.push(copy(s, false));
        }
    }
    const d = newDeck({ month: p.month, officerName: prev.officerName, themeId: prev.themeId });
    return { ...d, slides, targets, carriedFromDeckId: prev.id };
}
