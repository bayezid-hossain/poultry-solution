// Bundled modules of the standard deck's pictures (std-assets.ts), for the app only (Metro `require`).
import type { StdAsset } from "./std-assets";

export const STD_ASSET_MODULES: Record<StdAsset, number> = {
    "asset:std-group-logo": require("@/assets/presentation/std-group-logo.png"),
    "asset:std-section-doc": require("@/assets/presentation/std-section-doc.jpg"),
    "asset:std-section-chicken": require("@/assets/presentation/std-section-chicken.jpg"),
    "asset:std-section-problems": require("@/assets/presentation/std-section-problems.jpg"),
    "asset:std-achievement": require("@/assets/presentation/std-achievement.jpg"),
    "asset:std-thank-you": require("@/assets/presentation/std-thank-you.jpg"),
};
