// Review of an imported PowerPoint file before it becomes a deck: month, ONE "Update report slides from my data"
// switch for every recognised report slide (each marked "Report slide"), slide thumbnails and notes on what could
// not be brought over. Kept slides can be updated one by one later ("Update from my data" on the slide).
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { Button } from "@/components/ui/button";
import { AppModal } from "@/components/ui/app-modal";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { checkDrawnChart, drawnChartNote } from "@/lib/presentation/drawn-chart";
import { linkImportedCharts, mappedLinkCount } from "@/lib/presentation/import-link";
import { LOGO_URI } from "@/lib/presentation/layouts";
import { monthLabel, SLIDE_H, SLIDE_W } from "@/lib/presentation/model";
import type { ImportResult } from "@/lib/presentation/pptx-import";
import { getTheme } from "@/lib/presentation/themes";
import { AlertTriangle, BarChart3, Link2, RefreshCw, Table2, X } from "lucide-react-native";
import { memo, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const isValidMonth = (m: string) => { const r = MONTH_RE.exec(m); return !!r && Number(r[1]) >= 2020 && Number(r[1]) <= 2100; };
const THUMB_W = 132;
const PRIMARY = "#16A34A";

type Props = {
    result: ImportResult | null;
    fileName: string;
    initialMonth: string;
    busy: boolean;
    onCancel: () => void;
    onCreate: (p: { month: string; updateReports: boolean; fillDrawn: number[] }) => void;
};

export function ImportReview({ result, fileName, initialMonth, busy, onCancel, onCreate }: Props) {
    const insets = useSafeAreaInsets();
    const [month, setMonth] = useState(initialMonth);
    // Off by default: the file's slides stay exactly as imported. On, recognised report slides are synced from the
    // officer's data (this month only; earlier months keep the file's values).
    const [updateReports, setUpdateReports] = useState(false);
    // slides whose drawn chart disagrees with the table and the officer chose "Fill table from chart, then link"
    const [fillDrawn, setFillDrawn] = useState<number[]>([]);
    const setFill = useCallback((i: number, on: boolean) => setFillDrawn((f) => (on ? [...f.filter((x) => x !== i), i] : f.filter((x) => x !== i))), []);
    const theme = useMemo(() => getTheme(result?.deck.themeId ?? "newhope"), [result]);
    if (!result) return null;
    const monthOk = isValidMonth(month);
    const recognised = result.report.filter((r) => r.recognisedSource);
    const s = result.stats;
    const fileMonth = result.fileMonth ? monthLabel(result.fileMonth) : null;

    const header = (
        <View className="gap-4 pb-4">
            <View className="rounded-2xl border border-border/50 bg-card p-4 gap-1">
                <Text className="text-sm font-bold text-foreground" numberOfLines={1}>{fileName}</Text>
                <Text variant="muted" className="text-xs leading-4">
                    {s.slides} slides · {s.texts} texts · {s.pictures} pictures · {s.tables} tables · {s.charts} charts
                    {fileMonth ? ` · made for ${fileMonth}` : ""}
                </Text>
            </View>
            <View className="gap-1">
                <Text className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Month of the new presentation</Text>
                <Input value={month} onChangeText={(t) => setMonth(t.replace(/[^\d-]/g, "").slice(0, 7))} placeholder="YYYY-MM"
                    keyboardType="numbers-and-punctuation" maxLength={7} editable={!busy} className={`h-11 rounded-xl ${monthOk ? "" : "border-destructive"}`} />
                {!monthOk && <Text className="text-xs text-destructive">Use the format YYYY-MM, for example 2026-12.</Text>}
            </View>
            {recognised.length > 0 && (
                <Pressable onPress={() => setUpdateReports((v) => !v)} disabled={busy} accessibilityRole="switch" accessibilityState={{ checked: updateReports }}
                    accessibilityLabel="Sync report slides from my data"
                    className="flex-row items-center gap-3 rounded-2xl border border-border/50 bg-card px-4 py-3 active:opacity-80">
                    <Icon as={RefreshCw} size={18} className="text-primary" />
                    <View className="flex-1">
                        <Text className="text-sm font-semibold text-foreground">Sync report slides from my data</Text>
                        <Text variant="muted" className="text-[11px] leading-4">
                            {updateReports
                                ? `${recognised.length} report slide${recognised.length === 1 ? " is" : "s are"} synced: this month's numbers from your reports, earlier months keep the file's values.`
                                : `${recognised.length} report slide${recognised.length === 1 ? " stays" : "s stay"} as imported. You can sync one later from its menu.`}
                        </Text>
                    </View>
                    <Switch value={updateReports} onValueChange={setUpdateReports} disabled={busy} trackColor={{ false: "#9CA3AF", true: PRIMARY }} thumbColor="#FFFFFF" />
                </Pressable>
            )}
            <Text variant="muted" className="text-xs leading-4">
                {recognised.length ? "Slides marked \"Report slide\" are the ones this switch affects." : "No report slides were recognised. Every slide is kept as imported."}
                {fileMonth && monthOk ? ` "${fileMonth}" in the slides becomes "${monthLabel(month)}".` : ""}
            </Text>
        </View>
    );

    return (
        <AppModal visible animationType="slide" onRequestClose={() => !busy && onCancel()} statusBarTranslucent={false}>
            <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
                <View className="flex-row items-center gap-3 px-5 pt-3 pb-3 border-b border-border/50">
                    <Pressable accessibilityRole="button" accessibilityLabel="Cancel import" onPress={onCancel} disabled={busy} hitSlop={8}
                        className="w-10 h-10 rounded-xl bg-muted items-center justify-center active:opacity-80">
                        <Icon as={X} size={20} className="text-foreground" />
                    </Pressable>
                    <View className="flex-1">
                        <Text className="text-lg font-black text-foreground uppercase tracking-tight">Review import</Text>
                        <Text variant="muted" className="text-xs">Check the slides, then create the presentation</Text>
                    </View>
                </View>
                <FlatList
                    data={result.report}
                    keyExtractor={(r) => String(r.slideIndex)}
                    ListHeaderComponent={header}
                    contentContainerStyle={{ padding: 20, paddingBottom: 24 }}
                    ItemSeparatorComponent={Separator}
                    initialNumToRender={5}
                    windowSize={5}
                    maxToRenderPerBatch={4}
                    removeClippedSubviews
                    renderItem={({ item }) => (
                        <SlideRow
                            index={item.slideIndex}
                            slide={result.deck.slides[item.slideIndex]}
                            theme={theme}
                            title={item.title}
                            skipped={item.skipped}
                            recognised={!!item.recognisedSource}
                            updating={updateReports}
                            fill={fillDrawn.includes(item.slideIndex)}
                            onFill={setFill}
                        />
                    )}
                />
                <View className="flex-row gap-3 px-5 pt-3 border-t border-border/50" style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}>
                    <Pressable accessibilityRole="button" onPress={onCancel} disabled={busy} className="flex-1 h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80">
                        <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">Cancel</Text>
                    </Pressable>
                    <Button onPress={() => onCreate({ month, updateReports: updateReports && recognised.length > 0, fillDrawn })} disabled={busy || !monthOk} className="flex-1 h-12 rounded-2xl">
                        {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-bold uppercase tracking-wider text-xs">Create deck</Text>}
                    </Button>
                </View>
            </View>
        </AppModal>
    );
}

// A picture big enough to hold a table (not a logo or an icon): at least 8% of the slide.
const hasPictures = (slide: ImportResult["deck"]["slides"][number]) =>
    slide.elements.some((e) => e.kind === "image" && e.uri !== LOGO_URI && e.w * e.h >= 0.08 * SLIDE_W * SLIDE_H);

const Separator = () => <View className="h-3" />;

const SlideRow = memo(function SlideRow({ index, slide, theme, title, skipped, recognised, updating, fill, onFill }: {
    index: number; slide: ImportResult["deck"]["slides"][number]; theme: ReturnType<typeof getTheme>; title: string; skipped: string[];
    recognised: boolean; updating: boolean; fill: boolean; onFill: (index: number, on: boolean) => void;
}) {
    const on = recognised && updating;
    // charts that get linked to their table when the deck is made (import-apply.ts)
    const links = useMemo(() => mappedLinkCount(linkImportedCharts(slide)), [slide]);
    // a chart drawn with shapes: replaced by a real linked chart, or a note on how it differs from the table
    const drawn = useMemo(() => checkDrawnChart(slide), [slide]);
    const drawnNote = drawnChartNote(drawn);
    return (
        <View className="rounded-2xl border border-border/50 bg-card p-3 gap-3">
            <View className="flex-row gap-3">
                <View className="rounded-lg overflow-hidden border border-border/50" style={{ width: THUMB_W + 2 }}>
                    <SlideCanvas slide={slide} theme={theme} width={THUMB_W} thumbnail />
                </View>
                <View className="flex-1 gap-1">
                    <Text className="text-[10px] font-black text-primary uppercase tracking-widest">Slide {index + 1}{slide.hidden ? " · hidden" : ""}</Text>
                    <Text className="text-sm font-bold text-foreground" numberOfLines={3}>{title || "Untitled slide"}</Text>
                    {recognised && (
                        <View className="flex-row items-center gap-1 self-start rounded-full bg-primary/10 px-2 py-0.5">
                            <Icon as={BarChart3} size={11} className="text-primary" />
                            <Text className="text-[10px] font-bold text-primary">Report slide{on ? " · updated from my data" : " · kept as imported"}</Text>
                        </View>
                    )}
                </View>
            </View>
            {(!recognised || !on) && hasPictures(slide) && (
                <View className="flex-row gap-2 rounded-xl bg-muted/40 px-3 py-2">
                    <Icon as={Table2} size={14} className="text-muted-foreground mt-0.5" />
                    <Text variant="muted" className="flex-1 text-[11px] leading-4">Has pictures — select one in the editor and use AI → Convert to table if it shows a table.</Text>
                </View>
            )}
            {!on && links > 0 && (
                <View className="flex-row gap-2 rounded-xl bg-primary/10 px-3 py-2">
                    <Icon as={Link2} size={14} className="text-primary mt-0.5" />
                    <Text className="flex-1 text-[11px] leading-4 text-primary">Chart and table linked: editing the table updates the chart.</Text>
                </View>
            )}
            {!on && drawn && drawnNote && (
                <View className={`gap-2 rounded-xl px-3 py-2 ${drawn.kind === "differ" ? "bg-amber-500/10" : drawn.kind === "agree" ? "bg-primary/10" : "bg-muted/40"}`}>
                    <View className="flex-row gap-2">
                        <Icon as={drawn.kind === "differ" ? AlertTriangle : drawn.kind === "agree" ? Link2 : BarChart3} size={14}
                            className={`mt-0.5 ${drawn.kind === "differ" ? "text-amber-600" : drawn.kind === "agree" ? "text-primary" : "text-muted-foreground"}`} />
                        <Text className={`flex-1 text-[11px] leading-4 ${drawn.kind === "differ" ? "text-amber-700" : drawn.kind === "agree" ? "text-primary" : "text-muted-foreground"}`}>
                            {drawnNote}
                        </Text>
                    </View>
                    {drawn.kind === "differ" && (
                        <View className="flex-row gap-2">
                            {([[false, "Keep as is"], [true, "Fill table from chart, then link"]] as const).map(([value, label]) => (
                                <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: fill === value }} onPress={() => onFill(index, value)}
                                    className={`rounded-full border px-3 py-1 active:opacity-80 ${fill === value ? "border-primary bg-primary/10" : "border-border bg-card"}`}>
                                    <Text className={`text-[11px] font-semibold ${fill === value ? "text-primary" : "text-muted-foreground"}`}>{label}</Text>
                                </Pressable>
                            ))}
                        </View>
                    )}
                </View>
            )}
            {skipped.length > 0 && (
                <View className="flex-row gap-2 rounded-xl bg-amber-500/10 px-3 py-2">
                    <Icon as={AlertTriangle} size={14} className="text-amber-600 mt-0.5" />
                    <Text className="flex-1 text-[11px] leading-4 text-amber-700">Partly imported: {skipped.join("; ")}</Text>
                </View>
            )}
        </View>
    );
});
