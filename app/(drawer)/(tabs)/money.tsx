import { OfficerSelector } from "@/components/dashboard/officer-selector";
import { DateField } from "@/components/farmer-visits/date-field";
import { DocRateSheet } from "@/components/money/doc-rate-sheet";
import { FarmerCodeSheet } from "@/components/money/farmer-code-sheet";
import { MoneyFarmerCard, type MoneyListItem } from "@/components/money/money-farmer-card";
import { MoneyFilterChips, type MoneyFilter } from "@/components/money/money-filter-chips";
import { ProBlocker } from "@/components/pro-blocker";
import { ScreenHeader } from "@/components/screen-header";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Text } from "@/components/ui/text";
import { useGlobalFilter } from "@/context/global-filter-context";
import { useMoneyApi } from "@/lib/use-money-api";
import { keepPreviousData } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { router, useLocalSearchParams } from "expo-router";
import { Search, Wallet, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { FlatList, Pressable, View } from "react-native";

const asFilter = (v: unknown): MoneyFilter | null =>
    v === "all" || v === "collect" || v === "advance" ? v : null;

export default function MoneyScreen() {
    const { orgId, isManagement, canEdit, api, isPro } = useMoneyApi();
    const { selectedOfficerId } = useGlobalFilter();
    const params = useLocalSearchParams<{ filter?: string }>();

    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<MoneyFilter>(asFilter(params.filter) ?? "all");
    // yyyy-MM-dd strings, "" when unset
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [rangeOpen, setRangeOpen] = useState(false);
    const [rateOpen, setRateOpen] = useState(false);
    const [codeFor, setCodeFor] = useState<{ farmerId: string; code: string | null } | null>(null);

    // The tab stays mounted, so follow later links like ?filter=collect from the Dashboard alert.
    useEffect(() => {
        const f = asFilter(params.filter);
        if (f) {
            setFilter(f);
            // Clear it so tapping the same link again re-applies the filter.
            router.setParams({ filter: undefined });
        }
    }, [params.filter]);

    const [debouncedSearch, setDebouncedSearch] = useState("");
    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(search), 300);
        return () => clearTimeout(t);
    }, [search]);

    const query = api.list.useQuery(
        {
            orgId,
            officerId: isManagement ? selectedOfficerId || undefined : undefined,
            search: debouncedSearch.trim() || undefined,
            filter,
            from: from ? parseISO(from) : undefined,
            to: to ? parseISO(to) : undefined,
        },
        { enabled: !!orgId && isPro, placeholderData: keepPreviousData }
    );

    const items: MoneyListItem[] = query.data?.items ?? [];
    const hasRange = !!from || !!to;
    const rangeLabel = hasRange
        ? `${from ? format(parseISO(from), "d MMM") : "…"} – ${to ? format(parseISO(to), "d MMM") : "…"}`
        : "Date range";

    if (!isPro) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Money" />
                <ProBlocker feature="Money info" description="Track every farmer's payments, balances and statements." />
            </View>
        );
    }

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title="Money" />

            <FlatList
                data={items}
                keyExtractor={(item) => item.farmerId}
                keyboardShouldPersistTaps="handled"
                contentContainerClassName="px-4 pt-3 pb-20"
                onRefresh={() => query.refetch()}
                refreshing={query.isRefetching}
                ListHeaderComponent={
                    <View className="mb-3 gap-3">
                        {isManagement && <OfficerSelector orgId={orgId} />}

                        <View className="relative justify-center">
                            <View className="absolute left-3.5 z-10">
                                <Icon as={Search} size={16} className="text-muted-foreground opacity-60" />
                            </View>
                            <Input
                                placeholder="Search farmer or code"
                                className="pl-10 pr-10 h-11 bg-card border-border/50 rounded-xl text-sm"
                                value={search}
                                onChangeText={setSearch}
                            />
                            {search.length > 0 && (
                                <Pressable onPress={() => setSearch("")} hitSlop={8} className="absolute right-3 z-20">
                                    <Icon as={X} size={16} className="text-muted-foreground" />
                                </Pressable>
                            )}
                        </View>

                        <MoneyFilterChips
                            filter={filter}
                            onFilter={setFilter}
                            allCount={filter === "all" && !debouncedSearch.trim() && !hasRange && query.data && !query.isPlaceholderData ? items.length : null}
                            toCollect={query.data?.toCollect ?? { total: 0, count: 0 }}
                            advance={query.data?.advance ?? { total: 0, count: 0 }}
                            rangeLabel={rangeLabel}
                            rangeOn={hasRange || rangeOpen}
                            onRange={() => {
                                // Tapping an active range clears it (unselect); otherwise open/close the pickers.
                                if (hasRange) { setFrom(""); setTo(""); setRangeOpen(false); }
                                else setRangeOpen((o) => !o);
                            }}
                            docRate={query.data?.canAskPrice ?? null}
                            onDocRate={isManagement ? undefined : () => setRateOpen(true)}
                        />

                        {rangeOpen && (
                            <View className="gap-2">
                                <View className="flex-row gap-2">
                                    <DateField label="From" value={from} onChange={setFrom} maximumDate={to ? parseISO(to) : undefined} clearable />
                                    <DateField label="To" value={to} onChange={setTo} minimumDate={from ? parseISO(from) : undefined} clearable />
                                </View>
                                {hasRange && (
                                    <Pressable onPress={() => { setFrom(""); setTo(""); }} className="self-start active:opacity-70">
                                        <Text className="text-xs font-semibold text-primary">Clear dates</Text>
                                    </Pressable>
                                )}
                            </View>
                        )}
                    </View>
                }
                renderItem={({ item }) => (
                    <MoneyFarmerCard
                        item={item}
                        canEdit={canEdit}
                        onOpen={() => router.push(`/money/${item.farmerId}` as any)}
                        onEditCode={() => setCodeFor({ farmerId: item.farmerId, code: item.code })}
                        onNewEntry={() => router.push(`/money/${item.farmerId}?new=1` as any)}
                    />
                )}
                ListEmptyComponent={
                    query.isLoading ? (
                        <View className="items-center justify-center py-16">
                            <BirdyLoader size={40} color={"#10b981"} />
                            <Text className="mt-3 text-xs font-medium uppercase tracking-widest text-muted-foreground">Loading money...</Text>
                        </View>
                    ) : query.error ? (
                        <View className="items-center justify-center py-16 px-6">
                            <Text className="text-center text-sm text-destructive">{query.error.message}</Text>
                        </View>
                    ) : (
                        <View className="items-center justify-center py-16 opacity-50">
                            <Icon as={Wallet} size={48} className="text-muted-foreground mb-4" />
                            <Text className="text-center text-sm font-bold text-muted-foreground">
                                {search || filter !== "all" || hasRange ? "No farmers match" : "No farmers yet"}
                            </Text>
                        </View>
                    )
                }
            />

            <DocRateSheet open={rateOpen} rate={query.data?.canAskPrice ?? 50} onClose={() => setRateOpen(false)} />
            {codeFor && (
                <FarmerCodeSheet
                    open={!!codeFor}
                    farmerId={codeFor.farmerId}
                    code={codeFor.code}
                    onClose={() => setCodeFor(null)}
                />
            )}
        </View>
    );
}
