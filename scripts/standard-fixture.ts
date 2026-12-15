// Realistic test data for one officer's November 2026 deck, shaped like the standard monthly deck
// (Nafi-Ul-Habib_Nov_2026.pptx): Jan..Nov placements and performance, 5 areas, running cycles, customers.
// Names are made up. Used by scripts/verify-presentation-standard.ts.
import type { PresentationExtras } from "../lib/presentation/extras";
import type { AutoData } from "../lib/presentation/templates";

const PERF: [number, number, number, number, number, number, number, number, number][] = [
    // chicksIn, sold, age, weight, feed bags, survival, epi, fcr, price
    [37300, 39550, 31.22, 64174, 2000, 93.5, 333, 1.56, 130.6],
    [38000, 31800, 31.27, 42068, 1394, 81.6, 253, 1.66, 138.4],
    [31720, 43020, 30.88, 66404, 2020, 90.7, 328, 1.53, 153.5],
    [39000, 25520, 32.4, 39886, 1320, 91.4, 289, 1.65, 138.4],
    [28520, 47800, 32.29, 7311, 2260, 91.23, 319, 1.59, 121.65],
    [25680, 28520, 32.21, 47796, 1410, 95.12, 354, 1.48, 114.16],
    [35840, 25600, 32.3, 42679, 1282, 94.7, 354, 1.49, 137.1],
    [35000, 33600, 32.1, 52764, 1652, 94.64, 318, 1.57, 142.7],
    [33200, 39320, 32.24, 61191, 1950, 92.62, 307, 1.59, 133.27],
    [38400, 33200, 32.35, 49127, 1568, 86.86, 285, 1.6, 133.82],
    [49540, 34880, 29.91, 55308, 1615, 93.03, 364, 1.46, 125.39],
];
export const annual = {
    monthlyData: PERF.map(([chicksIn, chicksSold, averageAge, totalBirdWeight, feedConsumption, survivalRate, epi, fcr, averagePrice], monthNumber) =>
        ({ month: "", monthNumber, chicksIn, chicksSold, averageAge, totalBirdWeight, feedConsumption, survivalRate, epi, fcr, averagePrice, totalRevenue: 0 })),
};

// 5 areas; DOC placed this month per area: Churkhai 13540, Bhaluka 9480, Ghatail 9070, Trishal 8900, Boilor 8550 (49540)
const AREAS: [string, number[]][] = [
    ["Churkhai", [3540, 3000, 2500, 2500, 2000]],
    ["Bhaluka", [3480, 3000, 3000]],
    ["Ghatail", [4070, 3000, 2000]],
    ["Trishal", [3900, 3000, 2000]],
    ["Boilor", [3550, 3000, 2000]],
];
const farmerList = AREAS.flatMap(([area, docs], a) => docs.map((doc, i) => ({ id: `f${a}-${i}`, name: `FARM ${area.toUpperCase()} ${i + 1}`, location: area, doc })));
// 6 farmers without a cycle this month (empty farms)
const idle = Array.from({ length: 6 }, (_, i) => ({ id: `e${i}`, name: `IDLE FARM ${i + 1}`, location: AREAS[i % 5][0], doc: 0 }));
export const farmers = { items: [...farmerList, ...idle].map((f) => ({ id: f.id, name: f.name, location: f.location, activeCyclesCount: f.doc > 0 ? 1 : 0, mainStock: 40 + f.doc / 100, createdAt: "2025-06-01" })) };
export const active = { items: farmerList.map((f, i) => ({ farmerId: f.id, farmerName: f.name, farmerLocation: f.location, doc: f.doc, age: 2 + (i * 3) % 30, farmerMainStock: 20 + i * 5, mainStockUpdatedAt: "2026-11-29" })) };
export const placements = { farmers: farmerList.map((f) => ({ farmerId: f.id, totalDoc: f.doc })) };
export const placedThisMonth = farmerList.reduce((n, f) => n + f.doc, 0);   // 49540

const m12 = <T>(f: (m: number) => T) => Array.from({ length: 12 }, (_, i) => f(i + 1));
export const extras: PresentationExtras = {
    feedSalesByMonth: m12((m) => ({ month: m, bags: PERF[m - 1]?.[4] ?? 0, tons: ((PERF[m - 1]?.[4] ?? 0) * 50) / 1000 })),
    farmCapacity: [...farmerList, ...idle].map((f, i) => ({ farmerId: f.id, capacity: 1000 + (i % 6) * 500 })),
    emptyFarmers: idle.map((f, i) => ({ farmerId: f.id, name: f.name, location: f.location, capacity: 1500 + i * 100, lastCycleEnd: `2026-11-${String(2 + i * 3).padStart(2, "0")}`, feedLeftTons: 0.2 * i, daysEmpty: 28 - i * 3 })),
    visitsByMonth: m12((m) => ({ month: m, visits: m <= 11 ? 110 : 0, visitDays: m <= 11 ? 22 : 0, avgPerDay: m <= 11 ? [4.7, 6.2, 5.2, 4.1, 5.2, 5.2, 5.48, 4.63, 5.3, 4.8, 5.1][m - 1] : 0 })),
    problemsByMonth: m12((m) => ({ month: m, items: m <= 11 ? [["Enteritis", "IBH", "Cold"], ["Cold", "Enteritis"], ["IBH"], ["CRD", "Indigestion"], ["Heat stroke"], ["Heat stroke"], ["Enteritis"], ["Indigestion", "Heat stroke"], ["Gout", "IBH"], ["Gout", "IBH", "Indigestion"], ["IBH"]][m - 1] : [] })),
    additions: m12((m) => ({ month: m, farmers: m === 1 ? [{ name: "NEW FARM A", capacity: 1000 }, { name: "NEW FARM B", capacity: 1200 }] : m === 11 ? [{ name: "NEW FARM C", capacity: 2000 }] : [] })),
    cancellations: m12((m) => ({ month: m, farmers: m === 2 ? [{ name: "OLD FARM A", capacity: 2500 }] : [] })),
    customers: [
        { party: "Trader One", location: "Fulbaria", birds: 40000, saleDays: 10, perDay: 4000 },
        { party: "Trader Two", location: "Trisal", birds: 20000, saleDays: 10, perDay: 2000 },
        { party: "Trader Three", location: "Mawna", birds: 8000, saleDays: 2, perDay: 4000 },
    ],
};

export const auto: AutoData = {
    annual, production: [{ farmerName: "FARM BHALUKA 1", doc: 3480, survivalRate: 96.35, averageWeight: 1.77, fcr: 1.42, epi: 385.14, age: 31.33 }],
    placements, active, farmers, policies: [{ effectiveFrom: "2026-01-01", baseSellPrice: "151", docPricePerBird: "41.5", feedPricePerBag: "3560" }],
    orgName: "New Hope Farms BD Ltd", placedThisMonth, extras,
};
export const targets: Record<string, number> = { "2026-01": 40000, "2026-05": 35000, "2026-06": 30000, "2026-07": 35000, "2026-09": 40000 };
