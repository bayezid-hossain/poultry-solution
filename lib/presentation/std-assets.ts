// Pictures of the standard monthly deck (Nafi-Ul-Habib_Nov_2026.pptx) shipped with the app, compressed. Image
// elements point at them with an "asset:" uri, like the logo: the app draws them from the bundle (SlideCanvas,
// asset-modules.ts) and the export embeds them (export.ts -> buildPptxBase64 `assets`). Pure: no React Native.

export const STD_ASSETS = {
    groupLogo: "asset:std-group-logo",           // New Hope Group logo on the section slides
    sectionDoc: "asset:std-section-doc",         // "Doc Placement" section picture
    sectionChicken: "asset:std-section-chicken", // "Analysis of Production Record" and "Target and Work Plan"
    sectionProblems: "asset:std-section-problems",
    achievement: "asset:std-achievement",        // Monthly Target and Achievement, right-hand picture
    thankYou: "asset:std-thank-you",
} as const;
export type StdAsset = (typeof STD_ASSETS)[keyof typeof STD_ASSETS];

// Natural sizes (pixels) of the shipped files: image elements keep their aspect ratio.
export const STD_ASSET_SIZE: Record<StdAsset, { w: number; h: number }> = {
    "asset:std-group-logo": { w: 192, h: 189 },
    "asset:std-section-doc": { w: 480, h: 480 },
    "asset:std-section-chicken": { w: 400, h: 483 },
    "asset:std-section-problems": { w: 340, h: 510 },
    "asset:std-achievement": { w: 560, h: 560 },
    "asset:std-thank-you": { w: 1280, h: 720 },
};
// File of each picture under assets/presentation (tests read them from disk).
export const STD_ASSET_FILE: Record<StdAsset, string> = {
    "asset:std-group-logo": "std-group-logo.png",
    "asset:std-section-doc": "std-section-doc.jpg",
    "asset:std-section-chicken": "std-section-chicken.jpg",
    "asset:std-section-problems": "std-section-problems.jpg",
    "asset:std-achievement": "std-achievement.jpg",
    "asset:std-thank-you": "std-thank-you.jpg",
};

// A picture that ships with the app (logo or a standard picture): not a photo file of the officer's.
export const isBundledImage = (uri: string) => uri === "asset:new-hope-logo" || uri in STD_ASSET_FILE;   // layouts.ts LOGO_URI
