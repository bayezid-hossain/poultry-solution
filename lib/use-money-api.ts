import { trpc } from "@/lib/trpc";

// Both routers expose the same procedures; management sees the whole org (filterable by officer),
// officers only their own farmers. View-only managers can look but not change anything.
export function useMoneyApi() {
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const isManagement = membership?.activeMode === "MANAGEMENT";
    return {
        orgId: membership?.orgId ?? "",
        isManagement,
        canEdit: !isManagement || membership?.accessLevel === "EDIT",
        api: isManagement ? trpc.management.money : trpc.officer.money,
        utils: isManagement ? trpc.useUtils().management.money : trpc.useUtils().officer.money,
    };
}
