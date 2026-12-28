import { useMoneyApi } from "@/lib/use-money-api";
import { taka, takaBD } from "@/lib/money/format";
import { format } from "date-fns";
import { ChevronDown, ChevronUp, TriangleAlert } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { AvailableSale } from "./types";

interface SalePickListProps {
    farmerId: string;
    /** The entry being edited, so its own sales are offered too. */
    entryId?: string;
    /** Picked ids. New entries hold at most one; an old entry may start with several. */
    selected: string[];
    onChange: (picked: AvailableSale[]) => void;
}

/** Recent sales not in any active entry; tap one to pick it (replaces any earlier pick). */
export function SalePickList({ farmerId, entryId, selected, onChange }: SalePickListProps) {
    const { orgId, api } = useMoneyApi();
    const [includeOlder, setIncludeOlder] = useState(false);
    const query = api.availableSales.useQuery(
        { orgId, farmerId, includeOlder, entryId },
        { enabled: !!orgId && !!farmerId },
    );
    const sales = useMemo(() => (query.data ?? []) as AvailableSale[], [query.data]);

    // One sale per entry. An old entry holding several can drop them one by one, or switch to another.
    const pick = (s: AvailableSale) =>
        onChange(
            selected.length > 1 && selected.includes(s.saleEventId)
                ? sales.filter((x) => x.saleEventId !== s.saleEventId && selected.includes(x.saleEventId))
                : [s],
        );

    // Keep the parent's picked rows in step with fresh data (amounts can change after a sale edit).
    useEffect(() => {
        if (!query.data || selected.length === 0) return;
        const picked = sales.filter((s) => selected.includes(s.saleEventId));
        // A new entry drops a pick that is no longer offered (taken elsewhere, or older sales hidden),
        // so the Save button never counts a sale that isn't on screen.
        if (picked.length > 0 || !entryId) onChange(picked);
        // Editing: a hidden pick falls back to the entry's own sales, so Save never counts a sale off screen.
        else onChange(sales.filter((s) => s.inThisEntry));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query.data]);

    if (query.isLoading) {
        return <View className="py-8 items-center"><ActivityIndicator /></View>;
    }

    if (query.error) {
        return (
            <View className="py-6 items-center gap-2">
                <Text className="text-center text-sm text-destructive">{query.error.message}</Text>
                <Pressable onPress={() => query.refetch()} hitSlop={8} className="px-4 py-2 rounded-lg bg-muted active:opacity-70">
                    <Text className="text-xs font-semibold text-foreground">Retry</Text>
                </Pressable>
            </View>
        );
    }

    return (
        <View>
            {sales.length === 0 && (
                <Text className="text-center text-sm text-muted-foreground py-6">No sales left to add</Text>
            )}
            {sales.map((s) => {
                const on = selected.includes(s.saleEventId);
                return (
                    <Pressable
                        key={s.saleEventId}
                        onPress={() => pick(s)}
                        className={`flex-row items-center gap-3 px-3 py-3 mb-2 rounded-2xl border ${on ? "border-destructive/50 bg-destructive/5" : "border-border bg-card"}`}
                    >
                        <View className={`w-5 h-5 rounded-full border-2 items-center justify-center ${on ? "border-destructive" : "border-muted-foreground"}`}>
                            {on && <View className="w-2.5 h-2.5 rounded-full bg-destructive" />}
                        </View>
                        <View className="flex-1 min-w-0">
                            <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
                                {format(new Date(s.saleDate), "dd MMM yyyy")} · {taka(s.kg)} kg
                            </Text>
                            <Text className="text-xs text-muted-foreground mt-0.5" numberOfLines={1}>
                                {s.saleType}
                                {s.doc != null ? ` · ${s.doc.toLocaleString("en-US")} DOC cycle` : s.cycleName ? ` · ${s.cycleName}` : ""}
                            </Text>
                            {s.olderThanCutoff && (
                                <View className="self-start mt-1 px-1.5 py-0.5 rounded-md bg-amber-500/15">
                                    <Text className="text-[10px] font-bold text-amber-600">Before opening date</Text>
                                </View>
                            )}
                        </View>
                        <Text className={`text-sm font-bold ${on ? "text-destructive" : "text-foreground"}`}>{takaBD(s.amount)}</Text>
                    </Pressable>
                );
            })}
            <View className="items-center pt-1 pb-2">
                <Pressable onPress={() => setIncludeOlder((v) => !v)} hitSlop={8} className="flex-row items-center gap-1 py-2">
                    <Text className="text-xs font-semibold text-muted-foreground">{includeOlder ? "Hide older sales" : "Show older sales"}</Text>
                    {includeOlder ? <ChevronUp size={14} color="#94a3b8" /> : <ChevronDown size={14} color="#94a3b8" />}
                </Pressable>
                {includeOlder && (
                    <View className="flex-row items-start gap-2 mt-1 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                        <TriangleAlert size={14} color="#d97706" style={{ marginTop: 1 }} />
                        <Text className="flex-1 text-xs text-amber-700 dark:text-amber-400">
                            Sales before the opening balance date should already be inside the opening balance.
                        </Text>
                    </View>
                )}
            </View>
        </View>
    );
}
