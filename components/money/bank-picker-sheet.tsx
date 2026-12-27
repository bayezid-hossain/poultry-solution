import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Bank, searchBanks } from "@/lib/money/banks";
import { Check, Search, X } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, SectionList, Text, TextInput, View } from "react-native";

interface BankPickerSheetProps {
    open: boolean;
    title: string;
    selected: string | null;
    onPick: (code: string | null) => void;
    onClose: () => void;
    allowNone?: boolean;
}

type Row = Bank | { code: "__NONE__" };

const badge = (b: Bank) => b.short.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || b.code.slice(0, 2);

export function BankPickerSheet({ open, title, selected, onPick, onClose, allowNone }: BankPickerSheetProps) {
    const [q, setQ] = useState("");

    useEffect(() => {
        if (open) setQ("");
    }, [open]);

    const sections = useMemo(() => {
        const { popular, all } = searchBanks(q);
        const out: { title: string; data: Row[] }[] = [];
        if (allowNone && !q.trim()) out.push({ title: "", data: [{ code: "__NONE__" }] });
        if (popular.length) out.push({ title: "Popular", data: popular });
        if (all.length) out.push({ title: "All banks A–Z", data: all });
        return out;
    }, [q, allowNone]);

    const renderRow = (row: Row) => {
        if (row.code === "__NONE__") {
            const on = selected === null;
            return (
                <Pressable
                    onPress={() => onPick(null)}
                    className={`flex-row items-center px-4 py-3 mx-3 mb-1 rounded-xl ${on ? "bg-primary/10" : ""}`}
                >
                    <View className="w-9 h-9 rounded-lg bg-muted items-center justify-center mr-3">
                        <Text className="text-xs font-bold text-muted-foreground">—</Text>
                    </View>
                    <Text className={`flex-1 text-base ${on ? "text-primary font-bold" : "text-foreground"}`}>Same bank</Text>
                    {on && <Check size={18} color="#16a34a" />}
                </Pressable>
            );
        }
        const bank = row as Bank;
        const on = selected === bank.code;
        return (
            <Pressable
                onPress={() => onPick(bank.code)}
                className={`flex-row items-center px-4 py-3 mx-3 mb-1 rounded-xl ${on ? "bg-primary/10" : ""}`}
            >
                <View className={`w-9 h-9 rounded-lg items-center justify-center mr-3 ${on ? "bg-primary" : "bg-muted"}`}>
                    <Text className={`text-xs font-bold ${on ? "text-white" : "text-muted-foreground"}`}>{badge(bank)}</Text>
                </View>
                <Text numberOfLines={1} className={`flex-1 text-base ${on ? "text-primary font-bold" : "text-foreground"}`}>
                    {bank.name}
                </Text>
                <Text className="text-xs text-muted-foreground ml-2">{bank.short}</Text>
                {on && <Check size={18} color="#16a34a" style={{ marginLeft: 8 }} />}
            </Pressable>
        );
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen>
            <View className="flex-1 pb-6">
                <View className="flex-row items-center justify-between px-5 pt-5 pb-3">
                    <Text className="text-lg font-bold text-foreground">{title}</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                <View className="flex-row items-center mx-4 mb-2 px-3 rounded-xl border border-border bg-card">
                    <Search size={18} color="#94a3b8" />
                    <TextInput
                        autoFocus
                        value={q}
                        onChangeText={setQ}
                        placeholder="Search bank"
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
                <SectionList
                    sections={sections}
                    keyExtractor={(r) => r.code}
                    keyboardShouldPersistTaps="handled"
                    renderItem={({ item }) => renderRow(item)}
                    renderSectionHeader={({ section }) =>
                        section.title ? (
                            <Text className="px-5 pt-3 pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground bg-card">
                                {section.title}
                            </Text>
                        ) : null
                    }
                    ListEmptyComponent={
                        <Text className="text-center text-muted-foreground py-10">No bank found</Text>
                    }
                />
            </View>
        </BottomSheetModal>
    );
}
