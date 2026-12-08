import * as G from "./generators";
import { contentsSlide, photosSlide, sectionSlide, tableSlides, textSlide, titleSlide } from "./layouts";
import { monthLabel, newDeck, newId, type Deck, type Slide } from "./model";
import { getTheme, type Theme } from "./themes";

export type AutoData = {
    annual: Parameters<typeof G.docPlacementByMonth>[0];
    production: Parameters<typeof G.productionRecord>[0];
    placements: Parameters<typeof G.areaVolume>[0];
    active: Parameters<typeof G.runningStock>[0];
    farmers: Parameters<typeof G.emptyFarmers>[0];
    policies: { effectiveFrom: string; baseSellPrice: string }[];
    placedThisMonth: number;
};

export const SECTIONS = ["DOC Placements & Overview", "Customers & Farm Equipment", "Analysis Of Production Record", "Seasonal Management", "Policy", "Problems and Solution", "Feed Stock", "Month wise Doc placement", "Month wise Production Record", "Month wise Price", "Farmer analysis", "Target & Workplan"];

function autoSlides(month: string, auto: AutoData, targets: Record<string, number>, theme: Theme): Record<string, Slide[]> {
    const year = Number(month.slice(0, 4));
    const target = targets[month] ?? 0;
    return {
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
    };
}

const manual = {
    workingArea: (t: Theme) => textSlide({ title: "Working Area", body: "This year my working area was:\n1. \n2. \n3. " }, t),
    competitorCapacity: (t: Theme) => tableSlides({ title: "Area Wise Other Company Capacity", rows: [["", "CP", "ACI", "Paragon", "Kazi", "Other"], ["Volume", "", "", "", "", ""]], headerRow: true }, t),
    farmEquipment: (t: Theme) => tableSlides({ title: "Total Farm List and Equipment", rows: [["Farm Name", "Quantity", "Location", "Fan", "Sprinkler/Shower", "Generator"], ["", "", "", "", "", ""]], headerRow: true }, t),
    customers: (t: Theme) => tableSlides({ title: "Broiler Customer List", rows: [["Farmer Name", "Quantity/Pcs/Day", "Location", "Mobile", "Remark"], ["", "", "", "", ""]], headerRow: true }, t),
    companyPolicy: (t: Theme) => tableSlides({ title: "Broiler Contract Farming Other Companies Policy", rows: [["Company Name", "DOC Price/Pcs", "Feed Price/Bag", "Ready Broiler Price/Kg"], ["New Hope", "", "", ""]], headerRow: true }, t),
    otherProduction: (t: Theme) => tableSlides({ title: "Other Company Production Record In This Month", rows: [["Name", "Company", "Doc", "Age", "A wt", "Fcr", "Profit"], ["", "", "", "", "", "", ""]], headerRow: true }, t),
    problemsByMonth: (t: Theme) => textSlide({ title: "Faced with problems this year", body: "January: \nFebruary: \nMarch: " }, t),
    problemsSolution: (t: Theme) => tableSlides({ title: "Problems & Solution", rows: [["Problems", "Solution"], ["", ""]], headerRow: true }, t),
    targets: (t: Theme, month: string) => textSlide({ title: `Targets ${monthLabel(month)}`, body: "1. Keep mortality under 5%\n2. Achieve FCR under 1.55\n3. " }, t),
    workPlan: (t: Theme) => textSlide({ title: "Work Plan", body: "1. Search and develop new farmers.\n2. " }, t),
    marketVisit: (t: Theme) => photosSlide({ title: "Market Visit", count: 4 }, t),
    thankYou: (t: Theme) => ({ ...sectionSlide({ title: "Thank You All" }, t), type: "section" as const }),
};

function assemble(month: string, officerName: string, department: string, theme: Theme, a: Record<string, Slide[]>): Slide[] {
    const one = (s: Slide) => [s];
    const body: Slide[] = [
        ...one(sectionSlide({ title: `Doc Placement ${monthLabel(month)}` }, theme)),
        ...one(manual.workingArea(theme)),
        ...manual.competitorCapacity(theme),
        ...a.targetVsAchievement, ...a.areaVolume, ...a.docByMonth,
        ...a.runningStock, ...a.emptyFarmers,
        ...manual.farmEquipment(theme), ...manual.customers(theme), ...manual.companyPolicy(theme),
        ...one(sectionSlide({ title: "Analysis of Production Record" }, theme)),
        ...a.productionRecord, ...a.annualPerformance, ...manual.otherProduction(theme),
        ...a.feedByMonth, ...one(manual.problemsByMonth(theme)), ...a.fcrByMonth, ...a.priceSummary,
        ...one(sectionSlide({ title: "Problems and Seasonal Management" }, theme)),
        ...manual.problemsSolution(theme),
        ...one(sectionSlide({ title: "Target and Work Plan" }, theme)),
        ...one(manual.targets(theme, month)), ...one(manual.workPlan(theme)),
        ...one(manual.marketVisit(theme)),
        ...one(manual.thankYou(theme)),
    ];
    const title = titleSlide({ title: "Monthly Presentation", subtitle: monthLabel(month), presenter: officerName, department }, theme);
    return [title, contentsSlide({ items: SECTIONS }, theme), ...body];
}

export function buildDeck(p: { month: string; officerName: string; department: string; themeId: string; auto: AutoData; targets: Record<string, number> }): Deck {
    const theme = getTheme(p.themeId);
    const d = newDeck({ month: p.month, officerName: p.officerName, themeId: p.themeId });
    return { ...d, targets: { ...p.targets }, slides: assemble(p.month, p.officerName, p.department, theme, autoSlides(p.month, p.auto, p.targets, theme)) };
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
    const relabel = (t: string) => (oldLabel && oldLabel !== newLabel ? t.split(oldLabel).join(newLabel) : t);
    const copy = (s: Slide, onlyExact: boolean): Slide => ({
        ...s,
        id: newId(),
        title: onlyExact || s.title == null ? s.title : relabel(s.title),
        elements: s.elements.map((e) => {
            if (e.kind !== "text") return { ...e, id: newId() };
            const text = onlyExact ? (e.text === oldLabel ? newLabel : e.text) : relabel(e.text);
            return { ...e, id: newId(), text };
        }),
    });
    const used = new Set<string>();
    const slides: Slide[] = [];
    for (const s of prev.slides) {
        if (s.type === "title") {
            // Only the month line changes; presenter, department and any styling edits stay.
            slides.push(copy(s, true));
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
