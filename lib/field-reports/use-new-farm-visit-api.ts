import { trpc } from "@/lib/trpc";

// Officers create/edit/delete their own new farm visits; management only lists them (whole org, or one officer).
export function useNewFarmVisitApi() {
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const isManagement = membership?.activeMode === "MANAGEMENT";
    const allUtils = trpc.useUtils();
    return {
        orgId: membership?.orgId ?? "",
        isManagement,
        canEdit: !isManagement,
        listApi: isManagement ? trpc.management.newFarmVisits.list : trpc.officer.newFarmVisits.list,
        officer: trpc.officer.newFarmVisits,
        invalidate: () =>
            Promise.all([
                allUtils.officer.newFarmVisits.list.invalidate(),
                allUtils.officer.newFarmVisits.suggestions.invalidate(),
                allUtils.management.newFarmVisits.list.invalidate(),
            ]),
    };
}
