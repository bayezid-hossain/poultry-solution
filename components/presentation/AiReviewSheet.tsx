// What AI suggests, before anything changes: one card per suggestion with a checkbox (on by default) and the
// text to edit, a small read-only table, or the generated image. Apply changes the slides (one undo step);
// Discard changes nothing.
import { Sheet, SheetButtons, skipWhileClosed } from "@/components/presentation/Sheet";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { Square, SquareCheck } from "lucide-react-native";
import { memo, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, TextInput, View } from "react-native";

export type ReviewItem = { id: string; title: string; text?: string; rows?: string[][]; imageUri?: string };

const MAX_ROWS = 12;   // rows drawn per table preview (weak phones); the rest is counted

function RowsPreview({ rows }: { rows: string[][] }) {
    const shown = rows.slice(0, MAX_ROWS);
    return (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}>
            <View>
                {shown.map((r, i) => (
                    <View key={i} className="flex-row">
                        {r.map((c, j) => (
                            <View key={j} style={{ width: 110 }} className={`border border-border px-2 py-1 ${i === 0 ? "bg-muted" : "bg-background"}`}>
                                <Text numberOfLines={2} className={`text-xs text-foreground ${i === 0 ? "font-bold" : ""}`}>{c}</Text>
                            </View>
                        ))}
                    </View>
                ))}
                {rows.length > shown.length ? <Text variant="muted" className="text-xs mt-1">+ {rows.length - shown.length} more rows</Text> : null}
            </View>
        </ScrollView>
    );
}

export const AiReviewSheet = memo(function AiReviewSheet({ open, loading, loadingLabel = "Writing…", title = "AI suggestions", items, onApply, onClose }: {
    open: boolean; loading: boolean; loadingLabel?: string; title?: string; items: ReviewItem[];
    onApply: (selected: ReviewItem[]) => void; onClose: () => void;
}) {
    const [edited, setEdited] = useState<ReviewItem[]>(items);
    const [off, setOff] = useState<Set<string>>(() => new Set());
    useEffect(() => {
        if (!open) return;
        setEdited(items);
        setOff(new Set());
    }, [open, items]);

    const toggle = (id: string) => setOff((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
    });
    const setText = (id: string, text: string) => setEdited((list) => list.map((it) => (it.id === id ? { ...it, text } : it)));
    const selected = edited.filter((it) => !off.has(it.id) && (it.text == null || it.text.trim() !== ""));

    return (
        <Sheet open={open} onClose={onClose} title={title} subtitle={loading ? undefined : "Check and edit before applying. Untick what you do not want."} full>
            {loading ? (
                <View className="flex-1 items-center justify-center gap-3">
                    <ActivityIndicator size="large" />
                    <Text variant="muted">{loadingLabel}</Text>
                </View>
            ) : (
                <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 12 }}>
                    {edited.map((it) => {
                        const on = !off.has(it.id);
                        return (
                            <View key={it.id} className={`rounded-2xl border p-3 gap-2 ${on ? "border-primary/40 bg-card" : "border-border/50 bg-muted/40"}`}>
                                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Use: ${it.title}`}
                                    onPress={() => toggle(it.id)} className="flex-row items-center gap-2 active:opacity-70">
                                    <Icon as={on ? SquareCheck : Square} size={22} className={on ? "text-primary" : "text-muted-foreground"} />
                                    <Text className="text-sm font-bold text-foreground flex-1" numberOfLines={1}>{it.title}</Text>
                                </Pressable>
                                {it.text != null && (
                                    <TextInput
                                        value={it.text}
                                        onChangeText={(t) => setText(it.id, t)}
                                        multiline
                                        editable={on}
                                        textAlignVertical="top"
                                        className={`rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground ${on ? "" : "opacity-50"}`}
                                    />
                                )}
                                {it.rows && <View className={on ? "" : "opacity-50"}><RowsPreview rows={it.rows} /></View>}
                                {it.imageUri && (
                                    <Image source={{ uri: it.imageUri }} resizeMode="contain" accessibilityLabel="Generated image"
                                        style={{ width: "100%", height: 200, opacity: on ? 1 : 0.5 }} className="rounded-xl bg-muted" />
                                )}
                            </View>
                        );
                    })}
                </ScrollView>
            )}
            <SheetButtons cancelLabel="Discard" onCancel={onClose} onConfirm={() => onApply(selected)} confirmLabel="Apply" disabled={loading || selected.length === 0} />
        </Sheet>
    );
}, skipWhileClosed);
