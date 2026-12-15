import { useAiFlow } from "@/components/presentation/AiFlow";
import { deckJob, infographicJob, photoTableJob } from "@/components/presentation/ai-jobs";
import { RotationCover } from "@/components/presentation/RotationCover";
import { ActionSheet, ConfirmSheet, MonthUpdateSheet, type SheetAction } from "@/components/presentation/EditModals";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { ThemeSheet } from "@/components/presentation/ThemePicker";
import { DRAG_DELAY, SortableGrid } from "@/components/presentation/SortableGrid";
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { exportDeck, isSharingUnavailable } from "@/lib/presentation/export";
import { chartTableSlide, photosSlide, sectionSlide, tableSlides, textSlide } from "@/lib/presentation/layouts";
import { addSlide, duplicateSlide, moveSlide, newId, removeSlide, SLIDE_H, SLIDE_W, updateSlide, type Deck, type Slide } from "@/lib/presentation/model";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { afterNextPaint, lockBeforeNavigating, setRotationBackground, useOrientationGate } from "@/lib/presentation/orientation";
import { carryOverPlan, refreshPlan, refreshSource, reportSourceOf, type AutoData, type UpdatePlan } from "@/lib/presentation/templates";
import { SYNC_ACTIONS, type SyncMode } from "@/components/presentation/sync-actions";
import { useReportData } from "@/components/presentation/use-report-data";
import { getTheme, restyleDeck, type Theme } from "@/lib/presentation/themes";
import { useDeck } from "@/lib/presentation/use-deck";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
    ArrowDown, ArrowLeft, ArrowUp, BarChart3, Camera, Copy, Eye, EyeOff, FileText, Heading, Image as ImageIcon, LayoutDashboard, MoreHorizontal, Pencil, Play, Plus,
    Palette, RefreshCw, Share2, Sparkles, Square, Table2, Trash2, Undo2,
} from "lucide-react-native";
import { memo, useCallback, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, PixelRatio, Pressable, useWindowDimensions, View } from "react-native";
import { toast } from "sonner-native";

const PAD = 16;
const GAP = 16;
const LABEL_GAP = 4; // space between a thumbnail and its label

// One sorter cell. Memoized: a deck change re-renders only the slides whose object changed (model updates
// are immutable), and rotating or reloading with the same deck re-renders none.
// Tap opens the slide, press and hold drags it (SortableGrid), the "..." button opens the slide menu.
const Thumbnail = memo(function Thumbnail({ slide, index, theme, width, labelH, busy, onOpen, onMenu, onDrag }: {
    slide: Slide; index: number; theme: Theme; width: number; labelH: number; busy?: boolean;
    onOpen: (index: number) => void; onMenu: (index: number) => void; onDrag: (index: number) => void;
}) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Slide ${index + 1}${slide.title ? `, ${slide.title}` : ""}${slide.hidden ? ", hidden" : ""}`}
            accessibilityHint="Press and hold to move it"
            onPress={() => onOpen(index)}
            onLongPress={() => onDrag(index)}
            delayLongPress={DRAG_DELAY}
            style={{ width }}
            className="active:opacity-80"
        >
            <View pointerEvents="none" className="rounded-lg overflow-hidden border border-border" style={{ opacity: slide.hidden ? 0.4 : 1 }}>
                <SlideCanvas slide={slide} theme={theme} width={width - 2} thumbnail />
                {busy && <View className="absolute inset-0 items-center justify-center bg-background/60"><ActivityIndicator /></View>}
            </View>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Slide ${index + 1} options`}
                onPress={() => onMenu(index)}
                hitSlop={6}
                className="absolute top-1 right-1 w-8 h-8 items-center justify-center rounded-full bg-background/90 border border-border active:opacity-70"
            >
                <Icon as={MoreHorizontal} size={18} className="text-foreground" />
            </Pressable>
            {/* Fixed height so every row has the same, known height (getItemLayout). */}
            <View className="flex-row items-center gap-1" style={{ marginTop: LABEL_GAP, height: labelH }}>
                <Text className="text-xs font-bold text-foreground">{index + 1}</Text>
                {slide.hidden && <Icon as={EyeOff} size={12} className="text-muted-foreground" />}
                <Text variant="muted" className="text-xs flex-1" numberOfLines={1}>{slide.title ?? ""}</Text>
            </View>
        </Pressable>
    );
});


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
    const reportData = useReportData();
    const { deck, error, loading, commit, reload, flush, undo, canUndo } = useDeck(deckId);
    const gate = useOrientationGate("portrait");
    const { width: winW, height: winH } = useWindowDimensions();
    // The sorter is portrait-only: size thumbnails from the short side, so the window turning landscape
    // under the editor does not re-render every thumbnail at a new width.
    const thumbW = Math.floor((Math.min(winW, winH) - 48) / 2);
    const thumbH = Math.ceil(((thumbW - 2) * SLIDE_H) / SLIDE_W) + 2; // canvas + 1 px border top and bottom
    const labelH = Math.ceil(18 * PixelRatio.getFontScale());          // one line of text-xs at the user's font scale
    const rowH = thumbH + LABEL_GAP + labelH;
    const [headerH, setHeaderH] = useState(0);

    const [menuFor, setMenuFor] = useState<number | null>(null);
    const [addAt, setAddAt] = useState<number | null>(null);   // insert position while the add sheet is open
    const [confirm, setConfirm] = useState<null | { kind: "deleteSlide"; slideId: string; index: number }>(null);
    const [syncOpen, setSyncOpen] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [themeOpen, setThemeOpen] = useState(false);
    const [exporting, setExporting] = useState(false);
    const ai = useAiFlow("portrait");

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
    const navigating = useRef(false);
    // Loading cover drawn over the list before rotating into the editor ("screen" background) or the
    // presenter ("black"); cleared when the list is focused again.
    const [opening, setOpening] = useState<null | "screen" | "black">(null);
    const scheme = useColorScheme();
    useFocusEffect(
        useCallback(() => {
            if (focused.current) reload();
            focused.current = true;
            navigating.current = false;
            setOpening(null);
            return () => { flush(); };
        }, [reload, flush]),
    );

    const theme = getTheme(deck?.themeId ?? "");

    // The editor and presenter are landscape: lock first, then push (they appear without an animation and
    // show a plain background until the rotation has settled). A second tap meanwhile is ignored.
    // The presenter reads the deck from disk, so it waits for the save; the editor's own load does that.
    const openLandscape = useCallback(async (path: string, waitForSave: boolean) => {
        if (navigating.current) return;
        navigating.current = true;
        setOpening(waitForSave ? "black" : "screen");
        const saved = flush();
        await afterNextPaint();
        if (waitForSave) await saved;
        await setRotationBackground(waitForSave ? "black" : "screen", scheme);
        await lockBeforeNavigating("landscape");
        router.push(path as any);
    }, [flush, router, scheme]);

    const openEditor = useCallback((index: number) => {
        openLandscape(`/presentations/${deckId}/edit?slide=${index}`, false);
    }, [openLandscape, deckId]);

    // "Update from my data" on one report slide: the slide whose data is being fetched shows a spinner.
    const [updating, setUpdating] = useState<string | null>(null);
    const renderItem = useCallback((item: Slide, index: number, drag: (index: number) => void) => (
        <Thumbnail slide={item} index={index} theme={theme} width={thumbW} labelH={labelH} busy={updating === item.id} onOpen={openEditor} onMenu={setMenuFor} onDrag={drag} />
    ), [theme, thumbW, labelH, openEditor, updating]);
    // Dropping a dragged slide: one undo step.
    const onMove = useCallback((from: number, to: number) => commit((d) => moveSlide(d, from, to)), [commit]);

    // Month-by-month report slides take fresh values only for the deck's month; when the data disagrees with
    // what the slides show for other months (or a report table was restructured), one sheet asks first.
    const [monthAsk, setMonthAsk] = useState<null | { scope: "slide" | "deck"; source?: string; auto: AutoData; plan: UpdatePlan }>(null);
    // Same month, so manual slides are only re-id'd; automatic slides are rebuilt in place with the deck's own
    // DOC targets. id, title and createdAt stay. One undo step.
    const applyRefresh = useCallback((auto: AutoData, mode: "month" | "all") => commit((d) => {
        const fresh = carryOverPlan(d, { month: d.month, auto, targets: {} })[mode];
        return { ...d, slides: fresh.slides, targets: fresh.targets, updatedAt: fresh.updatedAt };
    }), [commit]);

    // Sync the whole deck: "month" fills only the deck's month on month-by-month slides (earlier months stay as
    // shown), "all" rebuilds every month. A report table the officer restructured is asked about first.
    const refresh = async (mode: SyncMode) => {
        if (!deck || loading || refreshing) return;
        setRefreshing(true);
        try {
            const auto = await reportData(deck.month);
            if (!auto) return;
            if (mode === "month") {
                const plan = carryOverPlan(deck, { month: deck.month, auto, targets: {} });
                if (plan.restructured.length) { setMonthAsk({ scope: "deck", auto, plan }); return; }
            }
            applyRefresh(auto, mode);
            toast.success(mode === "month" ? "This month's data synced. Undo goes back." : "Whole year synced from your reports. Undo goes back.");
        } finally {
            setRefreshing(false);
        }
    };

    // One report slide (and its "(continued)" slides) synced from the officer's data: one undo step.
    const updateFromData = async (slide: Slide, mode: SyncMode) => {
        const source = reportSourceOf(slide);
        if (!deck || !source || updating || refreshing) return;
        setUpdating(slide.id);
        try {
            const auto = await reportData(deck.month);
            if (!auto) return;
            if (mode === "month") {
                const plan = refreshPlan(deck, source, auto);
                if (plan && plan.restructured.length) { setMonthAsk({ scope: "slide", source, auto, plan }); return; }
            }
            commit((d) => refreshSource(d, source, auto, mode));
            toast.success(mode === "month" ? "This month's data synced. Undo goes back." : "Whole year synced from your reports. Undo goes back.");
        } finally {
            setUpdating(null);
        }
    };

    const answerMonthAsk = (mode: "month" | "all") => {
        const a = monthAsk;
        setMonthAsk(null);
        if (!a) return;
        if (a.source) commit((d) => refreshSource(d, a.source!, a.auto, mode));
        else applyRefresh(a.auto, mode);
        const what = a.scope === "deck" ? "Slides" : "Slide";
        toast.success(mode === "month" && a.plan.differs.length ? `${what} updated for this month` : `${what} updated from your reports`);
    };

    // Back from the sorter goes to the deck list. The sorter is the first screen of its own Stack inside the
    // app Drawer, and the Drawer's default back behaviour ("firstRoute") would jump to the dashboard. Scoped
    // to focus, so it is not registered while the editor or presenter (pushed on top) handles back itself.
    const toDeckList = useCallback(() => { router.navigate("/presentations" as any); }, [router]);
    useFocusEffect(
        useCallback(() => {
            const sub = BackHandler.addEventListener("hardwareBackPress", () => { toDeckList(); return true; });
            return () => sub.remove();
        }, [toDeckList]),
    );

    const back = (
        <Pressable accessibilityLabel="Back to presentations" accessibilityRole="button" onPress={toDeckList}
            className="w-10 h-10 items-center justify-center rounded-lg active:bg-accent mr-2">
            <Icon as={ArrowLeft} size={22} className="text-foreground" />
        </Pressable>
    );

    if (!gate.ready) return <RotationCover />;

    // Returning from a landscape screen: cover the list until the window is portrait again (it stays
    // mounted, so the scroll position is kept).
    const cover = opening ? <RotationCover overlay className={opening === "black" ? "bg-black" : "bg-background"} dark={opening === "black"} />
        : gate.visible ? null : <RotationCover overlay />;

    if (!deck) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Presentation" leftElement={back} />
                <View className="flex-1 items-center justify-center p-6">
                    {error ? <Text variant="muted" className="text-center">{error}</Text> : <ActivityIndicator />}
                </View>
                {cover}
            </View>
        );
    }

    const menuSlide = menuFor != null ? deck.slides[menuFor] : undefined;
    const menuActions: SheetAction[] = menuSlide && menuFor != null ? [
        { label: "Edit", icon: Pencil, onPress: () => openEditor(menuFor) },
        ...(reportSourceOf(menuSlide) ? SYNC_ACTIONS((mode) => updateFromData(menuSlide, mode)) : []),
        { label: "Duplicate", icon: Copy, onPress: () => commit((d) => duplicateSlide(d, menuSlide.id)) },
        { label: menuSlide.hidden ? "Show slide" : "Hide slide", icon: menuSlide.hidden ? Eye : EyeOff, onPress: () => commit((d) => updateSlide(d, menuSlide.id, { hidden: !menuSlide.hidden })) },
        ...(menuFor > 0 ? [{ label: "Move up", icon: ArrowUp, onPress: () => commit((d) => moveSlide(d, menuFor, menuFor - 1)) }] : []),
        ...(menuFor < deck.slides.length - 1 ? [{ label: "Move down", icon: ArrowDown, onPress: () => commit((d) => moveSlide(d, menuFor, menuFor + 1)) }] : []),
        { label: "Add slide after this", icon: Plus, onPress: () => setAddAt(menuFor + 1) },
        {
            label: "Delete", icon: Trash2, destructive: true, onPress: () =>
                setConfirm({ kind: "deleteSlide", slideId: menuSlide.id, index: menuFor }),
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
        { label: "Table from photo", description: "AI reads a photo of a register or list", icon: Camera, onPress: () => {
            const at = addAt ?? deck.slides.length;
            ai.start(photoTableJob({ utils: ai.utils, theme, commit, at }));
        } },
        { label: "Make an infographic", description: "AI designs a one-slide infographic on a topic", icon: LayoutDashboard, onPress: () => {
            const at = addAt ?? deck.slides.length;
            ai.start(infographicJob({ utils: ai.utils, deck, theme, commit, at }));
        } },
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
        <View className="gap-3 pb-4" onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
            <View className="flex-row gap-3">
                <Button className="flex-1 h-11 rounded-xl" disabled={loading || !hasVisible} onPress={() => openLandscape(`/presentations/${deckId}/present`, true)}>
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
                {/* ✨ AI for the whole deck: insights for every data slide, drafts for the narrative slides. */}
                <Button variant="outline" className="h-11 px-4 rounded-xl" disabled={loading} accessibilityLabel="AI for the whole presentation"
                    onPress={() => ai.start(deckJob({ utils: ai.utils, deck, theme, commit }))}>
                    <View className="flex-row items-center gap-2">
                        <Icon as={Sparkles} size={18} className="text-foreground" />
                        <Text className="font-bold">AI</Text>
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
                <Button variant="outline" className="flex-1 h-11 rounded-xl" disabled={loading || refreshing} onPress={() => setSyncOpen(true)}>
                    {refreshing ? <ActivityIndicator /> : (
                        <View className="flex-row items-center gap-2">
                            <Icon as={RefreshCw} size={18} className="text-foreground" />
                            <Text className="font-bold">Sync data</Text>
                        </View>
                    )}
                </Button>
            </View>
            <Text variant="muted" className="text-xs">Tap a slide to edit it. Press and hold to drag it to a new place. Tap ⋯ for more options.</Text>
        </View>
    );

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title={deck.title} leftElement={back} rightElement={
                <View className="flex-row items-center">
                <Pressable accessibilityLabel="Theme" accessibilityHint="Choose the look of every slide" accessibilityRole="button" disabled={loading} onPress={() => setThemeOpen(true)}
                    className="h-10 px-2 flex-row items-center gap-1 rounded-lg active:bg-accent">
                    <Icon as={Palette} size={20} className="text-foreground" />
                    <Text className="text-xs font-bold text-foreground">Theme</Text>
                </Pressable>
                <Pressable accessibilityLabel="Undo" accessibilityRole="button" accessibilityState={{ disabled: !canUndo }} disabled={!canUndo} onPress={undo}
                    className={`w-10 h-10 items-center justify-center rounded-lg active:bg-accent ${canUndo ? "" : "opacity-30"}`}>
                    <Icon as={Undo2} size={20} className="text-foreground" />
                </Pressable>
                </View>
            } />
            <SortableGrid
                data={deck.slides}
                columns={2}
                cellW={thumbW}
                cellH={rowH}
                gapX={GAP}
                gapY={GAP}
                left={PAD}
                top={PAD + headerH}
                contentContainerStyle={{ padding: PAD, paddingBottom: 40 }}
                ListHeaderComponent={actions}
                ListEmptyComponent={<Text variant="muted" className="text-center mt-6">No slides. Add one above.</Text>}
                renderItem={renderItem}
                onMove={onMove}
                floatingClassName="bg-background rounded-lg"
                // Weak phones: draw few thumbnails per batch and keep a small window around the screen.
                initialNumToRender={4}
                maxToRenderPerBatch={4}
                windowSize={5}
                removeClippedSubviews
            />

            <ActionSheet open={menuFor != null} title={menuFor != null ? `Slide ${menuFor + 1}` : ""} actions={menuActions} onClose={() => setMenuFor(null)} />
            <ActionSheet open={addAt != null} title="Add slide" subtitle="Choose a layout for the new slide" actions={addActions} onClose={() => setAddAt(null)} />
            <ConfirmSheet
                open={confirm?.kind === "deleteSlide"}
                title="Delete slide?"
                description={confirm?.kind === "deleteSlide" ? `Slide ${confirm.index + 1} will be removed. You can undo this.` : ""}
                confirmLabel="Delete"
                icon={Trash2}
                destructive
                onCancel={() => setConfirm(null)}
                onConfirm={() => {
                    const c = confirm;
                    setConfirm(null);
                    if (c?.kind === "deleteSlide") commit((d) => removeSlide(d, c.slideId));
                }}
            />
            <ActionSheet open={syncOpen} title="Sync data" subtitle="Report slides are synced from your reports. Your own slides stay as they are."
                onClose={() => setSyncOpen(false)} actions={SYNC_ACTIONS((mode) => { setSyncOpen(false); refresh(mode); }, "deck")} />
            <MonthUpdateSheet open={monthAsk != null} scope={monthAsk?.scope ?? "deck"} month={deck.month} differs={monthAsk?.plan.differs ?? []} restructured={monthAsk?.plan.restructured ?? []}
                onMonth={() => answerMonthAsk("month")} onAll={() => answerMonthAsk("all")} onCancel={() => setMonthAsk(null)} />
            <ThemeSheet open={themeOpen} current={deck.themeId} width={Math.min(winW, winH)} onClose={() => setThemeOpen(false)}
                onPick={(id) => {
                    commit((d) => restyleDeck(d, id));
                    toast(`Theme: ${getTheme(id).name}. Undo to go back.`);
                }} />
            {ai.sheets}
            {cover}
        </View>
    );
}
