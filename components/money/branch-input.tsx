import { useMoneyApi } from "@/lib/use-money-api";
import { MapPin, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { BranchSuggestion } from "./types";

interface BranchInputProps {
    bankCode: string | null;
    value: string;
    onChange: (v: string) => void;
}

/** Branch name with suggestions from what officers typed before for this bank. Free text is allowed. */
export function BranchInput({ bankCode, value, onChange }: BranchInputProps) {
    const { orgId, api } = useMoneyApi();
    const [focused, setFocused] = useState(false);
    const [q, setQ] = useState(value);

    // Debounce the search text (250 ms).
    useEffect(() => {
        const t = setTimeout(() => setQ(value.trim()), 250);
        return () => clearTimeout(t);
    }, [value]);

    const { data } = api.branches.useQuery(
        { orgId, bankCode: bankCode ?? "", q },
        { enabled: !!orgId && !!bankCode && focused && q.length >= 1 },
    );

    const disabled = !bankCode;
    const suggestions = ((data ?? []) as BranchSuggestion[])
        .filter((b) => b.name.toLowerCase() !== value.trim().toLowerCase())
        .slice(0, 6);

    return (
        <View>
            <View
                className={`h-12 flex-row items-center px-3 rounded-xl border border-border bg-card ${disabled ? "opacity-50" : ""}`}
            >
                <MapPin size={16} color="#94a3b8" />
                <TextInput
                    value={value}
                    onChangeText={onChange}
                    editable={!disabled}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setTimeout(() => setFocused(false), 150)}
                    placeholder={disabled ? "Pick a bank first" : "Search…"}
                    placeholderTextColor="#94a3b8"
                    autoCorrect={false}
                    className="flex-1 px-2 text-base text-foreground"
                />
                {value.length > 0 && !disabled && (
                    <Pressable onPress={() => onChange("")} hitSlop={10}>
                        <X size={16} color="#94a3b8" />
                    </Pressable>
                )}
            </View>
            {focused && !disabled && suggestions.length > 0 && (
                <View className="mt-1 rounded-xl border border-border bg-card overflow-hidden">
                    {suggestions.map((b, i) => (
                        <Pressable
                            key={b.name}
                            onPress={() => {
                                onChange(b.name);
                                setFocused(false);
                            }}
                            className={`px-4 py-3 active:bg-muted ${i > 0 ? "border-t border-border" : ""}`}
                        >
                            <Text className="text-sm text-foreground" numberOfLines={1}>{b.name}</Text>
                        </Pressable>
                    ))}
                </View>
            )}
        </View>
    );
}
