// The officer's report data for a deck month (Refresh data, "Update from my data" on one slide). Shows the
// friendly message and returns null when it cannot be fetched: no organization yet, or no connection.
import { fetchAutoData, noOrgMessage } from "@/lib/presentation/fetch-data";
import type { AutoData } from "@/lib/presentation/templates";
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
            return { ...(await fetchAutoData(utils, orgId, month)), orgName: membership?.orgName };
        } catch (e) {
            console.warn("Could not fetch report data", e);
            toast.error("Could not refresh the data. Check your connection and try again.");
            return null;
        }
    }, [utils, membership]);
}
