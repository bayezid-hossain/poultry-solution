import { ActionSheet, type SheetAction } from "@/components/presentation/EditModals";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { exportDeck, isSharingUnavailable } from "@/lib/presentation/export";
import { fetchAutoData } from "@/lib/presentation/fetch-data";
import { chartTableSlide, photosSlide, sectionSlide, tableSlides, textSlide } from "@/lib/presentation/layouts";
import { addSlide, duplicateSlide, moveSlide, newId, removeSlide, updateSlide, type Deck, type Slide } from "@/lib/presentation/model";
import { carryOver } from "@/lib/presentation/templates";
import { getTheme, type Theme } from "@/lib/presentation/themes";
import { useDeck } from "@/lib/presentation/use-deck";
import { trpc } from "@/lib/trpc";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
    ArrowDown, ArrowLeft, ArrowUp, BarChart3, Copy, Eye, EyeOff, FileText, Heading, Image as ImageIcon, Pencil, Play, Plus,
    RefreshCw, Share2, Square, Table2, Trash2, Undo2,
} from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, useWindowDimensions, View } from "react-native";
import { toast } from "sonner-native";

const PAD = 16;
const GAP = 16;


type NewSlideKind = "text" | "table" | "chartTable" | "photos1" | "photos2" | "photos3" | "photos4" | "section" | "blank";

function buildSlide(kind: NewSlideKind, theme: Theme): Slide {
    switch (kind) {
        case "text": return textSlide({ title: "New slide", body: "Write here" }, theme);
        case "table": return tableSlides({ title: "Table", rows: [["Column 1", "Column 2", "Column 3"], ["", "", ""], ["", "", ""]], headerRow: true }, theme)[0];
        case "chartTable": return chartTableSlide({ title: "Chart", chartType: "bar", categories: ["Jan", "Feb", "Mar"], series: [{ name: "Series 1", values: [10, 20, 15] }] }, theme);
        case "photos1": return photosSlide({ title: "Photos", count: 1 }, theme);
        case "photos2": return photosSlide({ title: "Photos", count: 2 }, theme);
        case "photos3": return photosSlide({ title: "Photos", count: 3 }, theme);
        case "photos4": return photosSlide({ title: "Photos", count: 4 }, theme);
        case "section": return sectionSlide({ title: "Section title" }, theme);
        case "blank": return { id: newId(), type: "custom", layoutId: "blank", title: "Blank", transition: "fade", elements: [] };
    }
}

export default function SlideSorterScreen() {
    const { deckId } = useLocalSearchParams<{ deckId: string }>();
    const router = useRouter();
    const utils = trpc.useUtils();
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const { deck, error, loading, commit, reload, flush, undo, canUndo } = useDeck(deckId);
    const { width: screenW } = useWindowDimensions();
    const thumbW = Math.floor((screenW - 48) / 2);

    const [menuFor, setMenuFor] = useState<number | null>(null);
    const [addAt, setAddAt] = useState<number | null>(null);   // insert position while the add sheet is open
    const [refreshing, setRefreshing] = useState(false);
    const [exporting, setExporting] = useState(false);

    const onExport = async (d: Deck) => {
        if (exporting) return;
        setExporting(true);
        try {
            await flush();
            const { skippedImages } = await exportDeck(d);
            if (skippedImages > 0) toast.warning(`${skippedImages} photo(s) could not be added and were left out`);
        } catch (e: any) {
            console.warn("Export failed", e);
            toast.error(isSharingUnavailable(e) ? "Sharing is not available on this device." : "Could not create the PowerPoint file. Try again.");
        } finally {
            setExporting(false);
        }
    };

    // Coming back from the editor: pick up what it saved. The first focus is covered by the hook's own load.
    const focused = useRef(false);
    useFocusEffect(
        useCallback(() => {
            if (focused.current) reload();
            focused.current = true;
            return () => { flush(); };
        }, [reload, flush]),
    );

    const theme = getTheme(deck?.themeId ?? "");

    const openEditor = (index: number) => {
        flush();
        router.push(`/presentations/${deckId}/edit?slide=${index}` as any);
    };

    const refresh = async () => {
        const orgId = membership?.orgId;
        if (!deck || loading) return;
        if (!orgId) {
            toast.error("Your organization is still loading. Try again in a moment.");
            return;
        }
        setRefreshing(true);
        try {
            const auto = await fetchAutoData(utils, orgId, deck.month);
            commit((d) => {
                // Same month, so manual slides are only re-id'd; automatic slides are rebuilt in place
                // with the deck's own DOC targets. id, title and createdAt stay.
                const fresh = carryOver(d, { month: d.month, auto, targets: {} });
                return { ...d, slides: fresh.slides, targets: fresh.targets, updatedAt: fresh.updatedAt };
            });
            toast.success("Slides updated from your reports");
        } catch (e: any) {
            console.warn("Could not refresh presentation data", e);
            toast.error("Could not refresh the data. Check your connection and try again.");
        } finally {
            setRefreshing(false);
        }
    };

    const back = (
        <Pressable accessibilityLabel="Back to presentations" accessibilityRole="button" onPress={() => router.navigate("/presentations" as any)}
            className="w-10 h-10 items-center justify-center rounded-lg active:bg-accent mr-2">
            <Icon as={ArrowLeft} size={22} className="text-foreground" />
        </Pressable>
    );

    if (!deck) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Presentation" leftElement={back} />
                <View className="flex-1 items-center justify-center p-6">
                    {error ? <Text variant="muted" className="text-center">{error}</Text> : <ActivityIndicator />}
                </View>
            </View>
        );
    }

    const menuSlide = menuFor != null ? deck.slides[menuFor] : undefined;
    const menuActions: SheetAction[] = menuSlide && menuFor != null ? [
        { label: "Edit", icon: Pencil, onPress: () => openEditor(menuFor) },
        { label: "Duplicate", icon: Copy, onPress: () => commit((d) => duplicateSlide(d, menuSlide.id)) },
        { label: menuSlide.hidden ? "Show slide" : "Hide slide", icon: menuSlide.hidden ? Eye : EyeOff, onPress: () => commit((d) => updateSlide(d, menuSlide.id, { hidden: !menuSlide.hidden })) },
        ...(menuFor > 0 ? [{ label: "Move up", icon: ArrowUp, onPress: () => commit((d) => moveSlide(d, menuFor, menuFor - 1)) }] : []),
        ...(menuFor < deck.slides.length - 1 ? [{ label: "Move down", icon: ArrowDown, onPress: () => commit((d) => moveSlide(d, menuFor, menuFor + 1)) }] : []),
        { label: "Add slide after this", icon: Plus, onPress: () => setAddAt(menuFor + 1) },
        {
            label: "Delete", icon: Trash2, destructive: true, onPress: () =>
                Alert.alert("Delete slide?", `Slide ${menuFor + 1} will be removed.`, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Delete", style: "destructive", onPress: () => commit((d) => removeSlide(d, menuSlide.id)) },
                ]),
        },
    ] : [];

    const insert = (kind: NewSlideKind) => {
        const at = addAt ?? deck.slides.length;
        const slide = buildSlide(kind, theme);
        commit((d) => addSlide(d, slide, Math.min(at, d.slides.length)));
    };
    const addActions: SheetAction[] = [
        { label: "Text", icon: FileText, onPress: () => insert("text") },
        { label: "Table", icon: Table2, onPress: () => insert("table") },
        { label: "Chart + table", icon: BarChart3, onPress: () => insert("chartTable") },
        { label: "Photos: 1", icon: ImageIcon, onPress: () => insert("photos1") },
        { label: "Photos: 2", icon: ImageIcon, onPress: () => insert("photos2") },
        { label: "Photos: 3", icon: ImageIcon, onPress: () => insert("photos3") },
        { label: "Photos: 4", icon: ImageIcon, onPress: () => insert("photos4") },
        { label: "Section divider", icon: Heading, onPress: () => insert("section") },
        { label: "Blank", icon: Square, onPress: () => insert("blank") },
    ];

    const hasVisible = deck.slides.some((s) => !s.hidden);
    const actions = (
        <View className="gap-3 mb-4">
            <View className="flex-row gap-3">
                <Button className="flex-1 h-11 rounded-xl" disabled={loading || !hasVisible} onPress={async () => { await flush(); router.push(`/presentations/${deckId}/present` as any); }}>
                    <View className="flex-row items-center gap-2">
                        <Icon as={Play} size={18} className="text-primary-foreground" />
                        <Text className="font-bold">Present</Text>
                    </View>
                </Button>
                <Button variant="outline" className="flex-1 h-11 rounded-xl" disabled={loading || exporting || !hasVisible} onPress={() => onExport(deck)}>
                    <View className="flex-row items-center gap-2">
                        {exporting ? <ActivityIndicator size="small" /> : <Icon as={Share2} size={18} className="text-foreground" />}
                        <Text className="font-bold">Export</Text>
                    </View>
                </Button>
            </View>
            <View className="flex-row gap-3">
                <Button variant="outline" className="flex-1 h-11 rounded-xl" disabled={loading} onPress={() => setAddAt(deck.slides.length)}>
                    <View className="flex-row items-center gap-2">
                        <Icon as={Plus} size={18} className="text-foreground" />
                        <Text className="font-bold">Add slide</Text>
                    </View>
                </Button>
                <Button variant="outline" className="flex-1 h-11 rounded-xl" disabled={loading || refreshing} onPress={() =>
                    Alert.alert("Refresh data?", "Report slides are rebuilt from the latest data, and any changes you made on those slides will be replaced. Your own slides stay as they are. You can undo this.", [
                        { text: "Cancel", style: "cancel" },
                        { text: "Refresh", onPress: refresh },
                    ])}>
                    {refreshing ? <ActivityIndicator /> : (
                        <View className="flex-row items-center gap-2">
                            <Icon as={RefreshCw} size={18} className="text-foreground" />
                            <Text className="font-bold">Refresh data</Text>
                        </View>
                    )}
                </Button>
            </View>
            <Text variant="muted" className="text-xs">Tap a slide to edit it. Press and hold for more options.</Text>
        </View>
    );

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title={deck.title} leftElement={back} rightElement={
                <Pressable accessibilityLabel="Undo" accessibilityRole="button" accessibilityState={{ disabled: !canUndo }} disabled={!canUndo} onPress={undo}
                    className={`w-10 h-10 items-center justify-center rounded-lg active:bg-accent ${canUndo ? "" : "opacity-30"}`}>
                    <Icon as={Undo2} size={20} className="text-foreground" />
                </Pressable>
            } />
            <FlatList
                data={deck.slides}
                keyExtractor={(s) => s.id}
                numColumns={2}
                columnWrapperStyle={{ gap: GAP }}
                contentContainerStyle={{ padding: PAD, paddingBottom: 40 }}
                ItemSeparatorComponent={() => <View style={{ height: GAP }} />}
                ListHeaderComponent={actions}
                ListEmptyComponent={<Text variant="muted" className="text-center mt-6">No slides. Add one above.</Text>}
                renderItem={({ item, index }) => (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Slide ${index + 1}${item.title ? `, ${item.title}` : ""}${item.hidden ? ", hidden" : ""}`}
                        onPress={() => openEditor(index)}
                        onLongPress={() => setMenuFor(index)}
                        style={{ width: thumbW }}
                        className="active:opacity-80"
                    >
                        <View pointerEvents="none" className="rounded-lg overflow-hidden border border-border" style={{ opacity: item.hidden ? 0.4 : 1 }}>
                            <SlideCanvas slide={item} theme={theme} width={thumbW - 2} />
                        </View>
                        <View className="flex-row items-center gap-1 mt-1">
                            <Text className="text-xs font-bold text-foreground">{index + 1}</Text>
                            {item.hidden && <Icon as={EyeOff} size={12} className="text-muted-foreground" />}
                            <Text variant="muted" className="text-xs flex-1" numberOfLines={1}>{item.title ?? ""}</Text>
                        </View>
                    </Pressable>
                )}
            />

            <ActionSheet open={menuFor != null} title={menuFor != null ? `Slide ${menuFor + 1}` : ""} actions={menuActions} onClose={() => setMenuFor(null)} />
            <ActionSheet open={addAt != null} title="Add slide" actions={addActions} onClose={() => setAddAt(null)} />
        </View>
    );
}
