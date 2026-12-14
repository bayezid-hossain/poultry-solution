// Seasonal management content for the monthly deck: a "key points" slide and a brooding slide per season,
// written for contract broiler farming in Bangladesh. Each card body is two short lines ("\n" between them)
// so it fits its card on the slide (see keyPointsSlide / broodingSlide in layouts.ts).
import type { Season } from "./templates";

export type Point = { heading: string; body: string };

export type KeyPointsContent = { title: string; subtitle: string; centre: string; points: Point[]; footer: string };
export type BroodingContent = { title: string; centre: string; sections: Point[]; tableTitle: string; table: string[][]; note: Point };
export type SeasonContent = { keyPoints: KeyPointsContent; brooding: BroodingContent };

const TABLE_HEAD = ["Age", "Target °C", "Target °F"];

export const SEASON_CONTENT: Record<Season, SeasonContent> = {
    Winter: {
        keyPoints: {
            title: "Winter Management: Key to Success for Local Broiler Farms",
            subtitle: "MANAGEMENT IS EVERYTHING IN WINTER",
            centre: "Management\nis everything\nin winter",
            points: [
                { heading: "Temperature control", body: "Keep brooding temp at 32–35°C\nPrevent cold stress at night" },
                { heading: "Ventilation", body: "Controlled minimum ventilation\nRemove ammonia, give fresh air" },
                { heading: "Feed & water", body: "Warm water, nutritious feed\nMinimize feed wastage" },
                { heading: "Biosecurity", body: "Restrict visitors, disinfect often\nVaccinate on schedule" },
                { heading: "Health monitoring", body: "Daily flock check; spot sick birds\nTreat respiratory problems early" },
            ],
            footer: "Optimizing local broiler production in cold weather.",
        },
        brooding: {
            title: "Brooding Management Is Everything in Winter",
            centre: "Maximizing chick comfort & growth",
            sections: [
                { heading: "Pre-arrival & setup", body: "Clean & disinfect; set lamps, feeders, guards\nPre-heat the house before arrival; dry litter" },
                { heading: "Feeding & watering", body: "Enough feeders and bell drinkers\nLukewarm water and fresh starter feed" },
                { heading: "Ventilation & litter quality", body: "Correct airflow without cold drafts\nSqueeze test: good litter crumbles apart" },
            ],
            tableTitle: "Recommended broiler chick winter temperature",
            table: [TABLE_HEAD, ["Day 1–3", "33–34", "91–93"], ["Day 4–7", "31–33", "88–91"], ["Day 8–14", "29–31", "84–88"], ["Day 15–21", "26–29", "79–84"], ["Day 22–28", "24–26", "75–79"], ["Day 29–35", "21–23", "70–73"], ["Day 36+", "21", "70"]],
            note: { heading: "Heat lamp height check", body: "Correct: chicks spread evenly under the lamp\nWrong: huddled = too cold; at edges = too hot" },
        },
    },
    Summer: {
        keyPoints: {
            title: "Summer Management: Beating Heat Stress in Broiler Farms",
            subtitle: "HEAT STRESS IS THE BIGGEST RISK IN SUMMER",
            centre: "Keep birds\ncool, calm\nand drinking",
            points: [
                { heading: "Cooling & ventilation", body: "Fans, foggers/sprinklers, roof shade\nOpen the curtains fully by day" },
                { heading: "Water", body: "Cool, clean water; extra drinkers\nAdd electrolytes and vitamin C" },
                { heading: "Feeding time", body: "Feed in the cool morning and night\nNo feeding in peak heat (12–4 pm)" },
                { heading: "Density & biosecurity", body: "Place fewer birds per square foot\nDisinfect regularly, limit visitors" },
                { heading: "Health monitoring", body: "Watch for panting, spread wings\nCheck heat-stroke deaths at noon" },
            ],
            footer: "Protecting growth and survival in hot weather.",
        },
        brooding: {
            title: "Brooding Management in Summer: Avoid Overheating",
            centre: "Comfortable chicks, strong start",
            sections: [
                { heading: "Pre-arrival & setup", body: "Clean & disinfect; set feeders and chick guards\nLight pre-heat only; place chicks in cool hours" },
                { heading: "Feeding & watering", body: "Extra drinkers with cool, clean water\nElectrolytes on arrival; fresh starter feed" },
                { heading: "Ventilation & litter quality", body: "Open curtains early; run fans on hot days\nThin, dry litter; remove caked patches" },
            ],
            tableTitle: "Recommended broiler chick temperature in hot weather",
            table: [TABLE_HEAD, ["Day 1–3", "32–33", "90–91"], ["Day 4–7", "30–32", "86–90"], ["Day 8–14", "28–30", "82–86"], ["Day 15–21", "26–28", "79–82"], ["Day 22–28", "24–26", "75–79"], ["Day 29–35", "22–24", "72–75"], ["Day 36+", "21–23", "70–73"]],
            note: { heading: "Watch the chicks", body: "Correct: chicks spread evenly and active\nToo hot: panting, wings out, away from heat" },
        },
    },
    Monsoon: {
        keyPoints: {
            title: "Monsoon Management: Controlling Humidity and Wet Litter",
            subtitle: "DRY LITTER, DRY FEED, HEALTHY BIRDS",
            centre: "Keep the shed\ndry, keep the\nflock healthy",
            points: [
                { heading: "Litter", body: "Keep litter dry; replace wet patches\nRake daily, top up with fresh litter" },
                { heading: "Shed & drainage", body: "Fix roof leaks, cover open sides\nDrain rainwater away from the shed" },
                { heading: "Ventilation", body: "Ventilate to remove humid air\nRun fans when the air is still" },
                { heading: "Feed storage", body: "Store bags dry, on pallets\nNever use mouldy feed (mycotoxins)" },
                { heading: "Health & biosecurity", body: "Watch coccidiosis: bloody droppings\nSanitize water; foot dip at the gate" },
            ],
            footer: "Protecting the flock through the rainy season.",
        },
        brooding: {
            title: "Brooding Management in Monsoon: Keep It Dry",
            centre: "Dry, warm chicks grow best",
            sections: [
                { heading: "Pre-arrival & setup", body: "Fix roof leaks; dry the floor before littering\nThick, dry litter; pre-heat before chicks arrive" },
                { heading: "Feeding & watering", body: "Fresh starter feed, kept dry and covered\nSanitized lukewarm water; clean drinkers daily" },
                { heading: "Ventilation & litter quality", body: "Ventilate to drive out humid air\nChange wet litter around the drinkers" },
            ],
            tableTitle: "Recommended broiler chick temperature in monsoon",
            table: [TABLE_HEAD, ["Day 1–3", "32–34", "90–93"], ["Day 4–7", "30–32", "86–90"], ["Day 8–14", "28–30", "82–86"], ["Day 15–21", "26–28", "79–82"], ["Day 22–28", "24–26", "75–79"], ["Day 29–35", "22–24", "72–75"], ["Day 36+", "21–22", "70–72"]],
            note: { heading: "Heat & humidity check", body: "Correct: chicks spread evenly, litter dry\nWrong: huddling chicks, wet or caked litter" },
        },
    },
};

export const seasonContent = (season: Season): SeasonContent => SEASON_CONTENT[season];
