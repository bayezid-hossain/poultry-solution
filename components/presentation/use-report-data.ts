// The officer's report data for a deck month (Refresh data, "Update from my data" on one slide). Shows the
// friendly message and returns null when it cannot be fetched: no organization yet, or no connection.
import { fetchAutoData, noOrgMessage } from "@/lib/presentation/fetch-data";
import { targetHistory } from "@/lib/presentation/targets";
import type { AutoData } from "@/lib/presentation/templates";
import { deckStore } from "@/lib/presentation/use-deck";
import { trpc } from "@/lib/trpc";
import { useCallback } from "react";
import { toast } from "sonner-native";

export function useReportData(): (month: string) => Promise<AutoData | null> {
    const utils = trpc.useUtils();
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    return useCallback(async (month: string) => {
        const orgId = membership?.orgId;
        if (!orgId) {
            toast.error(noOrgMessage(membership));
            return null;
        }
        try {
            // DOC targets typed in any saved deck carry forward into this one's target slides
            const [auto, decks] = await Promise.all([fetchAutoData(utils, orgId, month), deckStore.list().catch(() => [])]);
            return { ...auto, orgName: membership?.orgName, targetHistory: targetHistory(decks) };
        } catch (e) {
            console.warn("Could not fetch report data", e);
            toast.error("Could not refresh the data. Check your connection and try again.");
            return null;
        }
    }, [utils, membership]);
}
