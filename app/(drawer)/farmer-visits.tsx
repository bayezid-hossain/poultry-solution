import { OfficerSelector } from "@/components/dashboard/officer-selector";
import { DateField } from "@/components/farmer-visits/date-field";
import { VisitCard, type VisitListItem } from "@/components/farmer-visits/visit-card";
import { NewFarmVisitCard } from "@/components/field-reports/new-farm-visit-card";
import { NewFarmVisitMessageSheet } from "@/components/field-reports/new-farm-visit-message-sheet";
import { NewFarmVisitSheet } from "@/components/field-reports/new-farm-visit-sheet";
import type { NewFarmVisit } from "@/components/field-reports/types";
import { ScreenHeader } from "@/components/screen-header";
import { Icon } from "@/components/ui/icon";
import { ProBlocker } from "@/components/pro-blocker";
import { Input } from "@/components/ui/input";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Text } from "@/components/ui/text";
import { useGlobalFilter } from "@/context/global-filter-context";
import { useNewFarmVisitApi } from "@/lib/field-reports/use-new-farm-visit-api";
import { trpc } from "@/lib/trpc";
import { useFarmerVisitApi } from "@/lib/use-farmer-visit-api";
import { useRouter } from "expo-router";
import { ArrowDown, ArrowUp, ClipboardList, Plus, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { toast } from "sonner-native";

type VisitPage = { items: VisitListItem[]; nextCursor: number | null };
type SortKey = "date" | "farmer";
type Row = { kind: "visit"; item: VisitListItem } | { kind: "nfv"; item: NewFarmVisit };

/**
 * Slot new farm visits into the (server-sorted, paginated) visit list without reordering it.
 * A new farm visit that sorts after the last loaded visit waits until the next page loads (or the list ends).
 */
function mergeRows(visits: VisitListItem[], nfvs: NewFarmVisit[], sort: SortKey, order: "asc" | "desc", hasMore: boolean): Row[] {
    const dir = order === "asc" ? 1 : -1;
    const key = (r: { visitDate: string; farmerName: string }) => (sort === "date" ? r.visitDate : (r.farmerName ?? "").toLowerCase());
    const cmp = (a: { visitDate: string; farmerName: string }, b: { visitDate: string; farmerName: string }) => {
        const ka = key(a), kb = key(b);
        return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir;
    };
    const sorted = [...nfvs].sort(cmp);
    const rows: Row[] = [];
    let i = 0;
    for (const v of visits) {
        while (i < sorted.length && cmp(sorted[i], v) <= 0) rows.push({ kind: "nfv", item: sorted[i++] });
        rows.push({ kind: "visit", item: v });
    }
    if (!hasMore) while (i < sorted.length) rows.push({ kind: "nfv", item: sorted[i++] });
    return rows;
}

export default function FarmerVisitsScreen() {
    const router = useRouter();
    const utils = trpc.useUtils();
    const { orgId, api, isPro, isManagement } = useFarmerVisitApi();
    const nfvApi = useNewFarmVisitApi();
    const { selectedOfficerId } = useGlobalFilter();

    const [searchText, setSearchText] = useState("");
    const [search, setSearch] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [sort, setSort] = useState<SortKey>("date");
    const [order, setOrder] = useState<"asc" | "desc">("desc");

    // Debounce typing so every keystroke does not hit the API.
    useEffect(() => {
        const t = setTimeout(() => setSearch(searchText.trim()), 300);
        return () => clearTimeout(t);
    }, [searchText]);

    const query = api.list.useInfiniteQuery(
        {
            orgId,
            search: search || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            sort,
            order,
            // Manager mode only: narrows to one officer. Officers always get their own visits.
            officerId: isManagement ? (selectedOfficerId || undefined) : undefined,
        },
        {
            enabled: !!orgId && isPro,
            initialCursor: 1,
            getNextPageParam: (last: VisitPage) => last.nextCursor ?? undefined,
        },
    );

    const remove = api.delete.useMutation({
        onSuccess: () => { toast.success("Report deleted"); utils.invalidate(); },
        onError: (e) => toast.error(e.message),
    });

    const items = useMemo(
        () => (query.data?.pages.flatMap((p: VisitPage) => p.items) ?? []) as unknown as VisitListItem[],
        [query.data],
    );

    // New farm visits (prospects not in the app): same search + date filters, merged into the list by date/farmer.
    const nfvQuery = nfvApi.listApi.useQuery(
        {
            orgId,
            officerId: nfvApi.isManagement ? selectedOfficerId || undefined : undefined,
            search: search || undefined,
            from: dateFrom || undefined,
            to: dateTo || undefined,
        },
        { enabled: !!orgId && isPro },
    );
    const nfvs = useMemo(() => (nfvQuery.data ?? []) as unknown as NewFarmVisit[], [nfvQuery.data]);
    const rows = useMemo(
        () => mergeRows(items, nfvs, sort, order, !!query.hasNextPage),
        [items, nfvs, sort, order, query.hasNextPage],
    );

    const [nfvFormOpen, setNfvFormOpen] = useState(false);
    const [nfvEditing, setNfvEditing] = useState<NewFarmVisit | null>(null);
    const [nfvMessage, setNfvMessage] = useState<string | null>(null);
    const removeNfv = nfvApi.officer.delete.useMutation({
        onSuccess: () => { toast.success("Visit deleted"); nfvApi.invalidate(); },
        onError: (e) => toast.error(e.message),
    });
    const openNewFarmVisit = (v: NewFarmVisit | null) => { setNfvEditing(v); setNfvFormOpen(true); };

    const toggleSort = (key: SortKey) => {
        if (sort === key) setOrder(order === "asc" ? "desc" : "asc");
        else { setSort(key); setOrder(key === "farmer" ? "asc" : "desc"); }
    };

    const SortChip = ({ k, label }: { k: SortKey; label: string }) => {
        const active = sort === k;
        return (
            <Pressable
                onPress={() => toggleSort(k)}
                className={`flex-row items-center gap-1 h-9 px-3 rounded-full border active:opacity-70 ${active ? "bg-primary/10 border-primary/40" : "border-border"}`}
            >
                <Text className={`text-xs font-bold ${active ? "text-primary" : "text-foreground"}`}>{label}</Text>
                {active && <Icon as={order === "asc" ? ArrowUp : ArrowDown} size={12} className="text-primary" />}
            </Pressable>
        );
    };

    if (!isPro) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Farmer Visits" />
                <ProBlocker feature="Farmer Visit Reports" description="Create, track and share farmer visit reports with automatic FCR and standard comparisons." />
            </View>
        );
    }

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title="Farmer Visits" />

            <View className="px-4 pt-3 pb-2 gap-3 border-b border-border/50">
                {isManagement && <OfficerSelector orgId={orgId} />}
                <View className="flex-row items-center h-11 rounded-xl border border-border bg-card px-3 gap-2">
                    <Icon as={Search} size={16} className="text-muted-foreground" />
                    <Input
                        className="flex-1 h-9 border-0 bg-transparent px-0 shadow-none"
                        placeholder="Search farmer name"
                        value={searchText}
                        onChangeText={setSearchText}
                    />
                </View>
                <View className="flex-row gap-3">
                    <DateField placeholder="From" value={dateFrom} onChange={setDateFrom} maximumDate={new Date()} clearable />
                    <DateField placeholder="To" value={dateTo} onChange={setDateTo} maximumDate={new Date()} clearable />
                </View>
                <View className="flex-row items-center gap-2">
                    <Text className="text-xs font-semibold text-muted-foreground">Sort</Text>
                    <SortChip k="date" label="Date" />
                    <SortChip k="farmer" label="Farmer" />
                    {nfvApi.canEdit && (
                        <Pressable
                            onPress={() => openNewFarmVisit(null)}
                            className="ml-auto flex-row items-center gap-1 h-9 px-3 rounded-full bg-primary active:opacity-80"
                        >
                            <Icon as={Plus} size={14} className="text-primary-foreground" />
                            <Text className="text-xs font-bold text-primary-foreground">New farm visit</Text>
                        </Pressable>
                    )}
                </View>
            </View>

            {query.isLoading ? (
                <View className="flex-1 items-center justify-center"><BirdyLoader /></View>
            ) : query.isError ? (
                <View className="flex-1 items-center justify-center px-8 gap-3">
                    <Text className="text-center text-muted-foreground">{query.error.message}</Text>
                    <Pressable className="h-10 px-4 rounded-xl border border-border items-center justify-center active:bg-accent" onPress={() => query.refetch()}>
                        <Text className="font-bold text-foreground">Try again</Text>
                    </Pressable>
                </View>
            ) : (
                <FlatList
                    data={rows}
                    keyExtractor={(r) => `${r.kind}:${r.item.id}`}
                    contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
                    renderItem={({ item: row }) =>
                        row.kind === "nfv" ? (
                            <NewFarmVisitCard
                                item={row.item}
                                canEdit={nfvApi.canEdit}
                                showOfficer={nfvApi.isManagement}
                                onEdit={() => openNewFarmVisit(row.item)}
                                onDelete={() => removeNfv.mutate({ orgId, id: row.item.id })}
                                deleting={removeNfv.isPending}
                            />
                        ) : (
                            <VisitCard
                                item={row.item}
                                onPress={() => router.push(`/cycle/${row.item.cycleId}/farmer-visit?date=${row.item.visitDate}` as any)}
                                onDelete={() => remove.mutate({ orgId, id: row.item.id })}
                                showOfficer={isManagement}
                            />
                        )
                    }
                    onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && query.fetchNextPage()}
                    onEndReachedThreshold={0.4}
                    refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => { query.refetch(); nfvQuery.refetch(); }} />}
                    ListEmptyComponent={
                        <View className="flex-1 items-center justify-center px-8 gap-2">
                            <Icon as={ClipboardList} size={36} className="text-muted-foreground/50" />
                            <Text className="text-base font-bold text-foreground">No visit reports yet</Text>
                            <Text className="text-sm text-muted-foreground text-center">
                                Open a cycle, choose Farmer Visit from its menu, and your reports will appear here.
                            </Text>
                        </View>
                    }
                    ListFooterComponent={query.isFetchingNextPage ? <View className="py-4"><BirdyLoader /></View> : null}
                />
            )}

            {nfvApi.canEdit && (
                <NewFarmVisitSheet
                    open={nfvFormOpen}
                    editing={nfvEditing}
                    onSaved={(message) => {
                        setNfvFormOpen(false);
                        setNfvEditing(null);
                        setNfvMessage(message);
                    }}
                    onClose={() => { setNfvFormOpen(false); setNfvEditing(null); }}
                />
            )}
            <NewFarmVisitMessageSheet open={nfvMessage !== null} message={nfvMessage ?? ""} onClose={() => setNfvMessage(null)} />
        </View>
    );
}
