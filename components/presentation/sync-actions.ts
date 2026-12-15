import type { SheetAction } from "@/components/presentation/EditModals";
import { CalendarCheck, CalendarRange } from "lucide-react-native";

export type SyncMode = "month" | "all";

// The two ways a report slide (or the whole deck) is synced from the officer's data.
export const SYNC_ACTIONS = (run: (mode: SyncMode) => void, scope: "slide" | "deck" = "slide"): SheetAction[] => [
    {
        label: "Sync this month's data",
        description: scope === "deck"
            ? "Only this month's numbers are filled in. Earlier months stay as the slides show them. Undo goes back."
            : "Only this month's numbers are filled in. Earlier months stay as the slide shows them. Undo goes back.",
        icon: CalendarCheck,
        onPress: () => run("month"),
    },
    {
        label: "Sync whole year data",
        description: "Every month is rebuilt from your reports, replacing what the slides show for earlier months. Undo goes back.",
        icon: CalendarRange,
        onPress: () => run("all"),
    },
];
