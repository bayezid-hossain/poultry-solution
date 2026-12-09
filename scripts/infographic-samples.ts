// Sample backend answers (ai.presentation.infographic) for the tests and the PowerPoint fixtures: one per layout,
// a long-text one (every field at the backend's caps) and a Bangla one.
import type { Infographic } from "../lib/presentation/infographic-layouts";

export const SAMPLE_INFOGRAPHICS: Infographic[] = [
    {
        layout: "cycle", title: "Winter Management for Broiler Farms", subtitle: "FIVE HABITS THAT KEEP THE FLOCK WARM AND HEALTHY", centre: "Winter care",
        items: [
            { heading: "Brooding heat", body: "Keep 32–35°C in the first week; check the chicks spread evenly under the lamps.", icon: "thermometer" },
            { heading: "Minimum ventilation", body: "Open the curtains a little at noon to remove ammonia without cold drafts.", icon: "fan" },
            { heading: "Warm water", body: "Give lukewarm water in the morning; clean drinkers every day.", icon: "droplets" },
            { heading: "Dry litter", body: "Rake daily and replace wet patches around the drinkers.", icon: "warehouse" },
            { heading: "Daily health check", body: "Spot sneezing or huddling birds early and call the vet.", icon: "stethoscope" },
        ],
        footer: "Small daily checks in winter save the batch.",
    },
    {
        layout: "steps", title: "Biosecurity at the Farm Gate", subtitle: "EVERY VISITOR, EVERY DAY",
        items: [
            { heading: "Stop at the gate", body: "Visitors sign the register; no entry without a reason.", icon: "clipboard-list" },
            { heading: "Foot dip", body: "Change the disinfectant in the foot dip every two days.", icon: "spray-can" },
            { heading: "Clean clothes", body: "Farm boots and an apron for anyone entering the shed.", icon: "shield-check" },
            { heading: "Wash hands", body: "Soap and water before and after handling birds.", icon: "droplets" },
            { heading: "Record and check", body: "Note deaths and feed daily; report anything unusual.", icon: "check-circle" },
        ],
        footer: "Disease comes in on feet, hands and vehicles.",
    },
    {
        layout: "timeline", title: "Broiler Vaccination Schedule", subtitle: "FOLLOW THE DAYS; KEEP THE COLD CHAIN",
        items: [
            { heading: "Day 1", body: "Hatchery Marek's and ND+IB spray (check the chick box label).", icon: "egg" },
            { heading: "Day 7", body: "ND + IB eye drop; vitamins in water for two days.", icon: "syringe" },
            { heading: "Day 14", body: "Gumboro (IBD) in drinking water; no chlorine that day.", icon: "droplets" },
            { heading: "Day 21", body: "ND booster in water; watch the flock for reactions.", icon: "syringe" },
            { heading: "Day 24", body: "Gumboro booster where the area has outbreaks.", icon: "shield-check" },
            { heading: "Sale", body: "Keep the vaccine record for the buyer and the next batch.", icon: "clipboard-list" },
        ],
        footer: "Vaccines work only when stored at 2–8°C until use.",
    },
    {
        layout: "comparison", title: "Litter: What Works and What Hurts", subtitle: "DRY LITTER MEANS HEALTHY FEET AND LUNGS",
        items: [
            { heading: "Do", icon: "check-circle", body: "Every day, before noon:", points: ["Rake the litter to break caked spots", "Top up with fresh rice husk", "Fix leaking drinkers at once", "Ventilate after heavy rain"] },
            { heading: "Don't", icon: "alert-triangle", points: ["Leave wet patches under drinkers", "Pile new litter on wet litter", "Close every curtain all day", "Let visitors walk in from outside"] },
        ],
        footer: "Squeeze test: good litter crumbles apart in the hand.",
    },
    {
        layout: "tableCards", title: "Brooding Temperature Guide", subtitle: "TARGET HEAT BY AGE",
        table: [["Age", "Target °C", "Target °F"], ["Day 1–3", "33–34", "91–93"], ["Day 4–7", "31–33", "88–91"], ["Day 8–14", "29–31", "84–88"], ["Day 15–21", "26–29", "79–84"], ["Day 22+", "21–24", "70–75"]],
        items: [
            { heading: "Watch the chicks", body: "Spread evenly = right; huddled = too cold; at the edges = too hot.", icon: "bird" },
            { heading: "Pre-heat the house", body: "Start the brooder 12–24 hours before the chicks arrive.", icon: "thermometer" },
            { heading: "Lamp height", body: "Raise the lamp a little each week as the chicks grow.", icon: "lightbulb" },
        ],
        footer: "Measure at chick height, not at the roof.",
    },
];

const LONG_BODY = "Keep every drinker clean and full, check the water line pressure in the morning and the evening, and flush it weekly here.";
const cap = (s: string, n: number) => s.slice(0, n);
export const LONG_INFOGRAPHIC: Infographic = {
    layout: "steps",
    title: cap("A very long infographic title that uses every one of the eighty characters allowed ok", 80),
    subtitle: cap("A long subtitle line that keeps going to fill the one hundred and twenty characters the backend allows for the subtitle", 120),
    items: Array.from({ length: 5 }, (_, i) => ({ heading: cap(`Step heading number ${i + 1} quite long text`, 40), body: cap(LONG_BODY, 120), icon: "droplets" })),
    footer: cap("A footer that is long as well: it repeats the main point of the slide in one sentence, the way an officer would close the talk ok.", 160),
};

export const BANGLA_INFOGRAPHIC: Infographic = {
    layout: "cycle", title: "শীতকালে ব্রয়লার খামার ব্যবস্থাপনা", subtitle: "শীতে সঠিক যত্নই সফলতার চাবিকাঠি", centre: "শীতের যত্ন",
    items: [
        { heading: "তাপমাত্রা নিয়ন্ত্রণ", body: "প্রথম সপ্তাহে ৩২–৩৫°সে তাপ রাখুন; রাতে ঠান্ডা থেকে বাচ্চা রক্ষা করুন।", icon: "thermometer" },
        { heading: "বায়ু চলাচল", body: "দুপুরে পর্দা অল্প খুলে অ্যামোনিয়া দূর করুন, ঠান্ডা বাতাস ঢুকতে দেবেন না।", icon: "fan" },
        { heading: "খাদ্য ও পানি", body: "সকালে কুসুম গরম পানি দিন; প্রতিদিন পানির পাত্র পরিষ্কার করুন।", icon: "wheat" },
        { heading: "জীবনিরাপত্তা", body: "দর্শনার্থী সীমিত রাখুন, নিয়মিত জীবাণুনাশক দিন ও সময়মতো টিকা দিন।", icon: "shield-check" },
        { heading: "স্বাস্থ্য পর্যবেক্ষণ", body: "প্রতিদিন ঝাঁক দেখুন; অসুস্থ মুরগি দ্রুত আলাদা করুন ও চিকিৎসা দিন।", icon: "heart-pulse" },
    ],
    footer: "শীতে ছোট ছোট দৈনিক যত্নই পুরো ব্যাচ বাঁচায়।",
};
