import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { taka, takaBD } from "@/lib/money/format";
import { useMoneyApi } from "@/lib/use-money-api";
import { format } from "date-fns";
import { Check, ChevronDown, ChevronUp, Search, TriangleAlert, X } from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import type { AvailableSale } from "./types";

interface SalesPickerSheetProps {
    open: boolean;
    farmerId: string;
    /** When editing: this entry's own sales are offered (ticked) along with all free sales. */
    entryId?: string;
    selected: string[];
    onDone: (ids: string[], sales: AvailableSale[]) => void;
    onClose: () => void;
}

const longDate = (d: Date) => format(new Date(d), "dd MMM yyyy");

/** Bottom sheet with a checkbox list of the farmer's sales that are not in any active entry. */
export function SalesPickerSheet({ open, farmerId, entryId, selected, onDone, onClose }: SalesPickerSheetProps) {
    const { orgId, api } = useMoneyApi();
    const [includeOlder, setIncludeOlder] = useState(false);
    const [q, setQ] = useState("");
    const [ticked, setTicked] = useState<string[]>(selected);
    // Every sale seen so far, so a ticked older sale is still known after "Show older sales" is turned off.
    const seen = useRef(new Map<string, AvailableSale>());

    const query = api.availableSales.useQuery(
        { orgId, farmerId, includeOlder, entryId },
        { enabled: open && !!orgId && !!farmerId },
    );
    const sales = useMemo(() => (query.data ?? []) as AvailableSale[], [query.data]);

    useEffect(() => {
        // Only older sales need remembering; everything else is resolved from the fresh list.
        for (const s of sales) if (s.olderThanCutoff) seen.current.set(s.saleEventId, s);
    }, [sales]);

    // Fresh start each time the sheet opens; reload so sales taken elsewhere disappear.
    const { refetch } = query;
    useEffect(() => {
        if (!open) return;
        setTicked(selected);
        setQ("");
        seen.current.clear();
        if (orgId && farmerId) refetch();
        // Only on open: `selected` changes while open are this sheet's own ticks.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const shown = useMemo(() => {
        const t = q.trim().toLowerCase();
        if (!t) return sales;
        return sales.filter((s) =>
            longDate(s.saleDate).toLowerCase().includes(t)
            || String(s.kg).includes(t)
            || taka(s.kg).includes(t),
        );
    }, [sales, q]);

    // Fresh list first; the remembered older sales only stand in while "Show older sales" is off.
    const known = (id: string) =>
        sales.find((s) => s.saleEventId === id) ?? (includeOlder ? undefined : seen.current.get(id));
    const pickedSales = ticked.map(known).filter((s): s is AvailableSale => !!s);
    const total = pickedSales.reduce((sum, s) => sum + s.amount, 0);
    const notAdded = sales.filter((s) => !s.inThisEntry).length;

    const toggle = (id: string) =>
        setTicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

    const done = () => {
        // Drop ids that are no longer offered (e.g. just added to another entry).
        const ids = pickedSales.map((s) => s.saleEventId);
        onDone(ids, pickedSales);
    };

    const renderRow = ({ item: s }: { item: AvailableSale }) => {
        const on = ticked.includes(s.saleEventId);
        return (
            <Pressable
                onPress={() => toggle(s.saleEventId)}
                className={`flex-row items-center gap-3 px-3 py-3 mx-4 mb-2 rounded-2xl border ${on ? "border-destructive/50 bg-destructive/5" : "border-border bg-card"}`}
            >
                <View
                    className={`w-5 h-5 rounded-md border-2 items-center justify-center ${on ? "bg-destructive border-destructive" : "border-muted-foreground"}`}
                >
                    {on && <Check size={14} color="#fff" strokeWidth={3} />}
                </View>
                <View className="flex-1 min-w-0">
                    <Text className="text-sm font-bold text-foreground" numberOfLines={1}>
                        {longDate(s.saleDate)} · {taka(s.kg)} kg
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
    };

    const olderLink = (
        <View className="items-center pt-2 pb-6 px-6">
            <Pressable onPress={() => setIncludeOlder((v) => !v)} hitSlop={8} className="flex-row items-center gap-1 py-2">
                <Text className="text-xs font-semibold text-muted-foreground">
                    {includeOlder ? "Hide older sales" : "Show older sales"}
                </Text>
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
    );

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen>
            <View className="flex-1">
                <View className="flex-row items-center justify-between px-5 pt-5 pb-3">
                    <View className="flex-row items-baseline gap-2">
                        <Text className="text-lg font-bold text-foreground">Select sales</Text>
                        <Text className="text-xs text-muted-foreground">{notAdded} not added</Text>
                    </View>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                <View className="flex-row items-center mx-4 mb-3 px-3 rounded-xl border border-border bg-card">
                    <Search size={18} color="#94a3b8" />
                    <TextInput
                        value={q}
                        onChangeText={setQ}
                        placeholder="Search date or kg…"
                        placeholderTextColor="#94a3b8"
                        autoCorrect={false}
                        autoCapitalize="none"
                        className="flex-1 py-3 px-2 text-base text-foreground"
                    />
                    {q.length > 0 && (
                        <Pressable onPress={() => setQ("")} hitSlop={10}>
                            <X size={16} color="#94a3b8" />
                        </Pressable>
                    )}
                </View>
                {query.isLoading ? (
                    <View className="flex-1 items-center justify-center">
                        <ActivityIndicator />
                    </View>
                ) : (
                    <FlatList
                        data={shown}
                        keyExtractor={(s) => s.saleEventId}
                        renderItem={renderRow}
                        keyboardShouldPersistTaps="handled"
                        ListEmptyComponent={
                            <Text className="text-center text-muted-foreground py-10 px-6">
                                {q.trim() ? "No sale matches" : "No sales left to add"}
                            </Text>
                        }
                        ListFooterComponent={olderLink}
                    />
                )}
                <View className="flex-row items-center gap-3 px-5 pt-3 pb-6 border-t border-border bg-card">
                    <View className="flex-1">
                        <Text className="text-xs text-muted-foreground">{pickedSales.length} selected</Text>
                        <Text className="text-lg font-extrabold text-destructive">{takaBD(total)}</Text>
                    </View>
                    <Pressable onPress={done} className="px-8 py-3.5 rounded-xl bg-primary active:opacity-80">
                        <Text className="text-base font-bold text-primary-foreground">Done</Text>
                    </Pressable>
                </View>
            </View>
        </BottomSheetModal>
    );
}
