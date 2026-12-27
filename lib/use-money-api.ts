import { trpc } from "@/lib/trpc";

// Both routers expose the same procedures; management sees the whole org (filterable by officer),
// officers only their own farmers. View-only managers can look but not change anything.
export function useMoneyApi() {
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const isManagement = membership?.activeMode === "MANAGEMENT";
    const allUtils = trpc.useUtils();
    return {
        orgId: membership?.orgId ?? "",
        isManagement,
        isPro: !!membership?.isPro,
        canEdit: !isManagement || membership?.accessLevel === "EDIT",
        api: isManagement ? trpc.management.money : trpc.officer.money,
        utils: isManagement ? allUtils.management.money : allUtils.officer.money,
    };
}
