// What AI suggests, before anything changes: one card per suggestion with a checkbox (on by default) and the
// text to edit, a small table (read-only, or tap a cell to fix it for a table read from a photo), or the
// generated image, or a slide preview (infographic). A voice answer starts with what was heard: it can be corrected
// and structured again. Apply changes the slides (one undo step); Discard changes nothing.
import { Sheet, SheetButtons, skipWhileClosed } from "@/components/presentation/Sheet";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import type { Slide } from "@/lib/presentation/model";
import { sliceTable, visibleCells, type Merge } from "@/lib/presentation/table-merge";
import type { Theme } from "@/lib/presentation/themes";
import { RefreshCw, Square, SquareCheck } from "lucide-react-native";
import { memo, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, TextInput, View } from "react-native";

// editableRows: cells can be corrected before applying (one text field at a time, for weak phones).
// note: a short warning under the title.
// slide + theme: a preview of a new slide; with `before`, the slide before and after the change side by side. choice: a small either/or for how to apply (e.g. replace or add).
// merges: merged cells of `rows` (table-merge.ts), shown merged and carried to apply.
// slides: one "after" slide per choice option (Beautify's designs); the chosen one is previewed and applied
// (reviewSlide), built on the phone, so flipping between them costs no AI use. details: one line per option saying
// what it changes, shown under the chips.
export type ReviewItem = {
    id: string; title: string; text?: string; rows?: string[][]; merges?: Merge[]; imageUri?: string; editableRows?: boolean; note?: string;
    slide?: Slide; before?: Slide; theme?: Theme; choice?: { options: { key: string; label: string }[]; value: string };
    slides?: Record<string, Slide>; details?: Record<string, string>;
};
// The slide an item applies: the chosen option's when it has one per option.
export const reviewSlide = (it: ReviewItem): Slide | undefined => (it.slides && it.choice ? it.slides[it.choice.value] ?? it.slide : it.slide);

const MAX_ROWS = 12;        // rows drawn per table preview (weak phones); the rest is counted
const MAX_EDIT_ROWS = 40;   // a table read from a photo: more rows to check

const PREVIEW_W = 110, PREVIEW_H = 40;
// Before / after side by side from this card width (a phone in landscape; the after 62% wide); narrower: stacked.
const WIDE = 560;

// Merged cells (`merges`, table-merge.ts) are drawn as one box; only their top-left cell can be edited.
function RowsPreview({ rows, merges, onEdit }: { rows: string[][]; merges?: Merge[]; onEdit?: (r: number, c: number, text: string) => void }) {
    const limit = onEdit ? MAX_EDIT_ROWS : MAX_ROWS;
    const shown = useMemo(() => sliceTable({ rows, merges: merges ?? [] }, 0, limit), [rows, merges, limit]);
    const nCols = Math.max(1, ...shown.rows.map((r) => r.length));
    const cells = useMemo(() => visibleCells(shown.rows.length, nCols, shown.merges), [shown.rows.length, nCols, shown.merges]);
    const [cell, setCell] = useState<{ r: number; c: number } | null>(null);
    return (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View>
                <View style={{ width: nCols * PREVIEW_W, height: shown.rows.length * PREVIEW_H }}>
                    {cells.map(({ r: i, c: j, rowSpan, colSpan }) => {
                        const c = shown.rows[i]?.[j] ?? "";
                        const pos = { position: "absolute" as const, left: j * PREVIEW_W, top: i * PREVIEW_H, width: colSpan * PREVIEW_W, height: rowSpan * PREVIEW_H };
                        const box = `border border-border px-2 justify-center ${i === 0 ? "bg-muted" : "bg-background"}`;
                        const label = `text-xs text-foreground ${i === 0 ? "font-bold" : ""}`;
                        if (onEdit && cell?.r === i && cell.c === j) {
                            return (
                                <View key={`${i}-${j}`} style={pos} className={`${box} border-primary`}>
                                    <TextInput disableFullscreenUI value={c} autoFocus onChangeText={(t) => onEdit(i, j, t)} onBlur={() => setCell(null)} onSubmitEditing={() => setCell(null)}
                                        accessibilityLabel={`Row ${i + 1}, column ${j + 1}`} className={`${label} p-0`} />
                                </View>
                            );
                        }
                        return onEdit ? (
                            <Pressable key={`${i}-${j}`} style={pos} className={box} onPress={() => setCell({ r: i, c: j })}
                                accessibilityRole="button" accessibilityLabel={`Edit row ${i + 1}, column ${j + 1}: ${c}`}>
                                <Text numberOfLines={2 * rowSpan} className={label}>{c}</Text>
                            </Pressable>
                        ) : (
                            <View key={`${i}-${j}`} style={pos} className={box}>
                                <Text numberOfLines={2 * rowSpan} className={label}>{c}</Text>
                            </View>
                        );
                    })}
                </View>
                {rows.length > shown.rows.length ? <Text variant="muted" className="text-xs mt-1">+ {rows.length - shown.rows.length} more rows{onEdit ? " (check them on the slides)" : ""}</Text> : null}
            </View>
        </ScrollView>
    );
}

export const AiReviewSheet = memo(function AiReviewSheet({ open, loading, loadingLabel = "Writing…", title = "AI suggestions", items, transcript, onRestructure, onApply, onClose }: {
    open: boolean; loading: boolean; loadingLabel?: string; title?: string; items: ReviewItem[];
    transcript?: string; onRestructure?: (text: string) => void;
    onApply: (selected: ReviewItem[]) => void; onClose: () => void;
}) {
    const [edited, setEdited] = useState<ReviewItem[]>(items);
    const [off, setOff] = useState<Set<string>>(() => new Set());
    const [heard, setHeard] = useState(transcript ?? "");
    const [previewW, setPreviewW] = useState(0);
    useEffect(() => {
        if (!open) return;
        setEdited(items);
        setOff(new Set());
    }, [open, items]);
    useEffect(() => { if (open) setHeard(transcript ?? ""); }, [open, transcript]);

    const toggle = (id: string) => setOff((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
    });
    const setText = (id: string, text: string) => setEdited((list) => list.map((it) => (it.id === id ? { ...it, text } : it)));
    const setCell = (id: string, r: number, c: number, text: string) => setEdited((list) => list.map((it) => (it.id !== id || !it.rows ? it
        : { ...it, rows: it.rows.map((row, i) => (i !== r ? row : row.map((v, j) => (j === c ? text : v)))) })));
    const setChoice = (id: string, value: string) => setEdited((list) => list.map((it) => (it.id === id && it.choice ? { ...it, choice: { ...it.choice, value } } : it)));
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
                    {transcript != null && (
                        <View className="rounded-2xl border border-border/50 bg-muted/30 p-3 gap-2">
                            <Text className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">What you said</Text>
                            <TextInput disableFullscreenUI value={heard} onChangeText={setHeard} multiline textAlignVertical="top" accessibilityLabel="What you said"
                                className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" />
                            {onRestructure ? (
                                <Pressable accessibilityRole="button" disabled={!heard.trim() || heard.trim() === transcript.trim()} onPress={() => onRestructure(heard)}
                                    className={`flex-row items-center justify-center gap-2 h-10 rounded-xl border border-primary/40 active:opacity-80 ${!heard.trim() || heard.trim() === transcript.trim() ? "opacity-40" : ""}`}>
                                    <Icon as={RefreshCw} size={16} className="text-primary" />
                                    <Text className="text-xs font-bold text-primary uppercase tracking-wider">Structure again</Text>
                                </Pressable>
                            ) : null}
                        </View>
                    )}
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
                                    <TextInput disableFullscreenUI
                                        value={it.text}
                                        onChangeText={(t) => setText(it.id, t)}
                                        multiline
                                        editable={on}
                                        textAlignVertical="top"
                                        className={`rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground ${on ? "" : "opacity-50"}`}
                                    />
                                )}
                                {it.choice && it.choice.options.length > 1 && (
                                    // chips in one scrolling row: long design names ("KPI cards + styled table + best month") stay on one line
                                    <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
                                        {it.choice.options.map((o) => {
                                            const active = it.choice!.value === o.key;
                                            return (
                                                <Pressable key={o.key} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setChoice(it.id, o.key)}
                                                    className={`px-3 h-9 rounded-full items-center justify-center border ${active ? "bg-primary border-primary" : "bg-background border-border"} active:opacity-80`}>
                                                    <Text numberOfLines={1} className={`text-xs font-semibold ${active ? "text-primary-foreground" : "text-foreground"}`}>{o.label}</Text>
                                                </Pressable>
                                            );
                                        })}
                                    </ScrollView>
                                )}
                                {it.choice && it.details?.[it.choice.value] ? (
                                    <Text numberOfLines={2} className="text-xs font-medium text-foreground">{it.details[it.choice.value]}</Text>
                                ) : null}
                                {it.note ? <Text className="text-xs text-muted-foreground">{it.note}</Text> : null}
                                {it.slide && it.before && it.theme ? (
                                    // side by side when there is room (landscape, tablets), the "after" larger (62%) so a styled
                                    // table or chart can be read; stacked on a narrow phone, each preview full width
                                    <View onLayout={(e) => setPreviewW(Math.floor(e.nativeEvent.layout.width))} style={{ opacity: on ? 1 : 0.5 }} className={previewW >= WIDE ? "flex-row gap-2 items-start" : "gap-2"}>
                                        {([["Before", it.before], [`After${it.choice && it.slides ? `: ${it.choice.options.find((o) => o.key === it.choice!.value)?.label ?? ""}` : ""}`, reviewSlide(it) ?? it.slide]] as const).map(([label, sl], k) => {
                                            const w = previewW >= WIDE ? (k ? previewW - 8 - Math.floor((previewW - 8) * 0.38) : Math.floor((previewW - 8) * 0.38)) : previewW;
                                            return (
                                                <View key={k} style={previewW > 0 ? { width: w } : undefined} className="gap-1">
                                                    <Text numberOfLines={1} className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{label}</Text>
                                                    <View className="rounded-xl overflow-hidden border border-border/50" accessibilityLabel={`${k ? "After" : "Before"} preview`}>
                                                        {previewW > 0 ? <SlideCanvas slide={sl} theme={it.theme!} width={w - 2} thumbnail /> : <View style={{ aspectRatio: 16 / 9 }} />}
                                                    </View>
                                                </View>
                                            );
                                        })}
                                    </View>
                                ) : it.slide && it.theme && (
                                    <View onLayout={(e) => setPreviewW(Math.floor(e.nativeEvent.layout.width))} style={{ opacity: on ? 1 : 0.5 }}
                                        className="rounded-xl overflow-hidden border border-border/50" accessibilityLabel="Slide preview">
                                        {previewW > 0 ? <SlideCanvas slide={it.slide} theme={it.theme} width={previewW - 2} thumbnail /> : <View style={{ aspectRatio: 16 / 9 }} />}
                                    </View>
                                )}
                                {it.rows && <View className={on ? "" : "opacity-50"}>
                                    <RowsPreview rows={it.rows} merges={it.merges} onEdit={it.editableRows && on ? (r, c, t) => setCell(it.id, r, c, t) : undefined} />
                                </View>}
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
