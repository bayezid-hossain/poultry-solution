import { DateField } from "@/components/farmer-visits/date-field";
import { monoFont } from "@/components/money/entry-message-sheet";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { newFarmVisitMessage } from "@/lib/field-reports/new-farm-visit";
import { useNewFarmVisitApi } from "@/lib/field-reports/use-new-farm-visit-api";
import { format } from "date-fns";
import { X } from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { toNewFarmVisitInput, type NewFarmVisit, type NewFarmVisitSuggestions } from "./types";

interface NewFarmVisitSheetProps {
    open: boolean;
    /** A visit to edit; omit (or null) for a new one. */
    editing?: NewFarmVisit | null;
    /** Called after a successful save with the final message. */
    onSaved: (message: string) => void;
    onClose: () => void;
}

type SuggestKey = keyof NewFarmVisitSuggestions;

const Label = ({ children }: { children: React.ReactNode }) => (
    <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 ml-0.5">{children}</Text>
);

const inputBox = "h-12 px-3 rounded-xl border border-border bg-card text-sm text-foreground";

const today = () => format(new Date(), "yyyy-MM-dd");

/** "1,300" / "1300" → 1300; "" → null; anything else → NaN (invalid). */
const parseCap = (s: string): number | null => {
    const t = s.replace(/[,\s]/g, "");
    if (!t) return null;
    return /^\d+$/.test(t) ? Number(t) : NaN;
};

/** Full-screen form for a visit to a farm that is not in the app. Create and edit. */
export function NewFarmVisitSheet({ open, editing, onSaved, onClose }: NewFarmVisitSheetProps) {
    const { orgId, officer, invalidate } = useNewFarmVisitApi();

    const [visitDate, setVisitDate] = useState(today);
    const [location, setLocation] = useState("");
    const [farmerName, setFarmerName] = useState("");
    const [capText, setCapText] = useState("");
    const [feed, setFeed] = useState("");
    const [doc, setDoc] = useState("");
    const [company, setCompany] = useState("");
    const [note, setNote] = useState("");
    const [focused, setFocused] = useState<SuggestKey | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);

    // Fill the form each time it opens: from the visit being edited, or blank.
    useEffect(() => {
        if (!open) return;
        setVisitDate(editing?.visitDate ?? today());
        setLocation(editing?.location ?? "");
        setFarmerName(editing?.farmerName ?? "");
        setCapText(editing?.cap != null ? String(editing.cap) : "");
        setFeed(editing?.feed ?? "");
        setDoc(editing?.doc ?? "");
        setCompany(editing?.company ?? "");
        setNote(editing?.note ?? "");
        setFocused(null);
        setServerError(null);
        // Only when opening (or switching the visit being edited).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, editing?.id]);

    const suggestionsQuery = officer.suggestions.useQuery({ orgId }, { enabled: open && !!orgId });
    const suggestions = suggestionsQuery.data as NewFarmVisitSuggestions | undefined;

    const cap = parseCap(capText);
    const problem = useMemo(() => {
        if (!location.trim()) return "Enter the location";
        if (!farmerName.trim()) return "Enter the farmer name";
        if (cap != null && Number.isNaN(cap)) return "Cap must be a whole number";
        return null;
    }, [location, farmerName, cap]);

    const fields = {
        visitDate,
        location,
        farmerName,
        cap: cap != null && !Number.isNaN(cap) ? cap : null,
        feed,
        doc,
        company,
        note,
    };
    const message = newFarmVisitMessage(fields);

    const submitting = useRef(false);
    const onSuccess = async (saved: unknown) => {
        await invalidate();
        const row = saved as NewFarmVisit | null | undefined;
        onSaved(row?.visitDate ? newFarmVisitMessage(toNewFarmVisitInput(row)) : message);
    };
    const onError = (err: { message: string }) => setServerError(err.message);
    const onSettled = () => { submitting.current = false; };
    const create = officer.create.useMutation({ onSuccess, onError, onSettled });
    const update = officer.update.useMutation({ onSuccess, onError, onSettled });
    const saving = create.isPending || update.isPending;

    const save = () => {
        if (problem || saving || submitting.current) return;
        submitting.current = true;
        setServerError(null);
        const input = {
            orgId,
            visitDate,
            location: location.trim(),
            farmerName: farmerName.trim(),
            cap: fields.cap,
            feed: feed.trim(),
            doc: doc.trim(),
            company: company.trim(),
            note: note.trim(),
        };
        if (editing) update.mutate({ ...input, id: editing.id });
        else create.mutate(input);
    };

    /** Past values for a field, filtered by what's typed (hides an exact match). */
    const chipsFor = (key: SuggestKey, value: string) => {
        const all = suggestions?.[key] ?? [];
        const q = value.trim().toLowerCase();
        return all
            .filter((s) => s && s.toLowerCase() !== q && (!q || s.toLowerCase().includes(q)))
            .slice(0, 12);
    };

    const renderSuggestField = ({
        k, label, value, onChange, placeholder, autoCapitalize = "words",
    }: {
        k: SuggestKey; label: string; value: string; onChange: (v: string) => void; placeholder: string;
        autoCapitalize?: "words" | "sentences" | "characters" | "none";
    }) => {
        const chips = focused === k ? chipsFor(k, value) : [];
        return (
            <View className="mb-4">
                <Label>{label}</Label>
                <TextInput
                    value={value}
                    onChangeText={onChange}
                    onFocus={() => setFocused(k)}
                    onBlur={() => setFocused((f) => (f === k ? null : f))}
                    placeholder={placeholder}
                    placeholderTextColor="#94a3b8"
                    autoCapitalize={autoCapitalize}
                    autoCorrect={false}
                    className={inputBox}
                />
                {chips.length > 0 && (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        contentContainerClassName="gap-1.5 pt-2"
                    >
                        {chips.map((s) => (
                            <Pressable
                                key={s}
                                onPress={() => onChange(s)}
                                className="px-3 py-1.5 rounded-full border border-primary/30 bg-primary/10 active:opacity-70"
                            >
                                <Text className="text-xs font-semibold text-primary">{s}</Text>
                            </Pressable>
                        ))}
                    </ScrollView>
                )}
            </View>
        );
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen>
            <View className="flex-1">
                <View className="flex-row items-center justify-between px-5 pt-5 pb-3">
                    <Text className="text-lg font-bold text-foreground">{editing ? "Edit new farm visit" : "New farm visit"}</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>

                <ScrollView className="flex-1" contentContainerClassName="px-4 pb-6" keyboardShouldPersistTaps="handled">
                    <Label>Date</Label>
                    <View className="flex-row mb-4">
                        <DateField value={visitDate} onChange={(v) => v && setVisitDate(v)} maximumDate={new Date()} />
                    </View>

                    {renderSuggestField({ k: "location", label: "Location", value: location, onChange: setLocation, placeholder: "Village / area" })}

                    <View className="mb-4">
                        <Label>Farmer name</Label>
                        <TextInput
                            value={farmerName}
                            onChangeText={setFarmerName}
                            placeholder="Farmer name"
                            placeholderTextColor="#94a3b8"
                            autoCapitalize="words"
                            autoCorrect={false}
                            className={inputBox}
                        />
                    </View>

                    <View className="mb-4">
                        <Label>Cap</Label>
                        <View className="h-12 flex-row items-center px-3 rounded-xl border border-border bg-card">
                            <TextInput
                                value={capText}
                                onChangeText={setCapText}
                                keyboardType="number-pad"
                                placeholder="0"
                                placeholderTextColor="#94a3b8"
                                className="flex-1 h-12 text-sm text-foreground"
                            />
                            <Text className="text-sm font-semibold text-muted-foreground">pcs</Text>
                        </View>
                    </View>

                    {renderSuggestField({ k: "feed", label: "Feed", value: feed, onChange: setFeed, placeholder: "Feed brand" })}
                    {renderSuggestField({ k: "doc", label: "Doc", value: doc, onChange: setDoc, placeholder: "DOC source" })}
                    {renderSuggestField({ k: "company", label: "Company", value: company, onChange: setCompany, placeholder: "Dealer / company" })}

                    <Label>Note</Label>
                    <TextInput
                        value={note}
                        onChangeText={setNote}
                        placeholder="Optional"
                        placeholderTextColor="#94a3b8"
                        multiline
                        textAlignVertical="top"
                        className="min-h-20 px-3 py-3 mb-4 rounded-xl border border-border bg-card text-sm text-foreground"
                    />

                    <Label>Message</Label>
                    <View className="p-4 rounded-2xl border border-border bg-muted/40">
                        <Text style={{ fontFamily: monoFont }} className="text-xs leading-5 text-foreground">{message}</Text>
                    </View>
                </ScrollView>

                <View className="px-4 pt-3 pb-6 border-t border-border bg-card">
                    {!!serverError && <Text className="text-xs font-semibold text-destructive text-center mb-2">{serverError}</Text>}
                    {!serverError && !!problem && <Text className="text-xs text-muted-foreground text-center mb-2">{problem}</Text>}
                    <Pressable
                        onPress={save}
                        disabled={!!problem || saving}
                        className={`h-12 rounded-xl items-center justify-center bg-primary active:opacity-80 ${problem ? "opacity-50" : ""}`}
                    >
                        {saving ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <Text className="text-base font-extrabold text-white">{editing ? "Save changes" : "Save visit"}</Text>
                        )}
                    </Pressable>
                </View>
            </View>
        </BottomSheetModal>
    );
}
