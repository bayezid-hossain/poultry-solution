import { RotationCover } from "@/components/presentation/RotationCover";
import { ActionSheet } from "@/components/presentation/EditModals";
import { ElementHandles } from "@/components/presentation/ElementHandles";
import { coverCrop, ElementToolbar, fitRect, newImageElement, ToolButton } from "@/components/presentation/ElementToolbar";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { DRAG_DELAY, SortableGrid } from "@/components/presentation/SortableGrid";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { addElement, moveSlide, newId, removeElement, SLIDE_H, SLIDE_W, updateElement, updateSlide, type ElementPatch, type Slide, type SlideElement } from "@/lib/presentation/model";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { afterNextPaint, lockBeforeNavigating, lockOrientation, setRotationBackground, useOrientationGate } from "@/lib/presentation/orientation";
import { importPhoto } from "@/lib/presentation/photos";
import { getTheme, type Theme } from "@/lib/presentation/themes";
import { useDeck } from "@/lib/presentation/use-deck";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { LucideIcon } from "lucide-react-native";
import { Camera, Check, Eye, EyeOff, Image as ImageIcon, MoreVertical, PanelLeftClose, PanelLeftOpen, Redo2, Shapes, Table2, Type, Undo2, Unlock } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, ActivityIndicator, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";

const PAD = 48;      // room around the slide for handles and the rotate knob (SlideCanvas `pad`)
const RAIL = 72;     // left rail with the top-bar controls

// Slide sidebar (PowerPoint-style list of all slides between the rail and the canvas).
const SIDEBAR_W = 168;
const SIDE_PAD = 8;
const NUM_W = 20;                                   // slide number column
const SIDE_THUMB_W = SIDEBAR_W - 2 * SIDE_PAD - NUM_W;
const SIDE_BORDER = 2;
const SIDE_THUMB_H = Math.ceil(((SIDE_THUMB_W - 2 * SIDE_BORDER) * SLIDE_H) / SLIDE_W) + 2 * SIDE_BORDER;
const SIDE_GAP = 8;

// Collapsed or not, kept across sessions. Read once when this screen's module loads, so it is normally
// known before the editor first draws (it waits for the rotation anyway).
const SIDEBAR_KEY = "presentations:sidebarCollapsed";
let sidebarCollapsed: boolean | null = null;
const sidebarPref: Promise<boolean> = AsyncStorage.getItem(SIDEBAR_KEY)
    .then((v) => (sidebarCollapsed = v === "true"))
    .catch(() => false);

type PendingMove = { slideId: string; elId: string; patch: ElementPatch };

function RailButton({ label, icon, onPress, disabled }: { label: string; icon: LucideIcon; onPress: () => void; disabled?: boolean }) {
    return (
        <Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
            className={`w-12 h-12 items-center justify-center rounded-xl active:bg-accent ${disabled ? "opacity-30" : ""}`}>
            <Icon as={icon} size={22} className="text-foreground" />
        </Pressable>
    );
}

// The rails do not depend on the element being dragged, so they skip the re-render of every move.
const LeftRail = memo(function LeftRail({ top, canUndo, canRedo, collapsed, onDone, onUndo, onRedo, onMore, onToggleSlides }: {
    top: number; canUndo: boolean; canRedo: boolean; collapsed: boolean;
    onDone: () => void; onUndo: () => void; onRedo: () => void; onMore: () => void; onToggleSlides: () => void;
}) {
    return (
        <View style={{ width: RAIL, paddingTop: top }} className="items-center gap-2">
            <RailButton label="Done" icon={Check} onPress={onDone} />
            <RailButton label="Undo" icon={Undo2} disabled={!canUndo} onPress={onUndo} />
            <RailButton label="Redo" icon={Redo2} disabled={!canRedo} onPress={onRedo} />
            <RailButton label="More" icon={MoreVertical} onPress={onMore} />
            <RailButton label={collapsed ? "Show slides" : "Hide slides"} icon={collapsed ? PanelLeftOpen : PanelLeftClose} onPress={onToggleSlides} />
        </View>
    );
});

// One sidebar row: number + thumbnail. Memoized on the slide object, so only slides that changed (and the
// two whose "current" flag flips) redraw.
const SideThumb = memo(function SideThumb({ slide, index, current, theme, onGo, onDrag }: {
    slide: Slide; index: number; current: boolean; theme: Theme; onGo: (index: number) => void; onDrag: (index: number) => void;
}) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Slide ${index + 1}${slide.title ? `, ${slide.title}` : ""}${slide.hidden ? ", hidden" : ""}`}
            accessibilityState={{ selected: current }}
            accessibilityHint="Press and hold to move it"
            onPress={() => onGo(index)}
            onLongPress={() => onDrag(index)}
            delayLongPress={DRAG_DELAY}
            style={{ height: SIDE_THUMB_H }}
            className="flex-row active:opacity-80"
        >
            <View style={{ width: NUM_W }} className="items-center pt-0.5 gap-1">
                <Text className={`text-xs font-bold ${current ? "text-primary" : "text-muted-foreground"}`}>{index + 1}</Text>
                {slide.hidden && <Icon as={EyeOff} size={11} className="text-muted-foreground" />}
            </View>
            <View pointerEvents="none" className={`rounded-md overflow-hidden ${current ? "border-primary" : "border-border"}`}
                style={{ borderWidth: SIDE_BORDER, opacity: slide.hidden ? 0.4 : 1 }}>
                <SlideCanvas slide={slide} theme={theme} width={SIDE_THUMB_W - 2 * SIDE_BORDER} thumbnail />
            </View>
        </Pressable>
    );
});

// All slides, scrollable; tap to open one, press and hold to drag it to a new place. Gets the committed
// slides (not live gesture previews), so dragging an element on the canvas does not redraw it.
const SlideSidebar = memo(function SlideSidebar({ slides, current, theme, onGo, onMove }: {
    slides: Slide[]; current: number; theme: Theme; onGo: (index: number) => void; onMove: (from: number, to: number) => void;
}) {
    const renderItem = useCallback((item: Slide, index: number, drag: (index: number) => void) => (
        <SideThumb slide={item} index={index} current={index === current} theme={theme} onGo={onGo} onDrag={drag} />
    ), [current, theme, onGo]);
    return (
        <View style={{ width: SIDEBAR_W }} className="border-r border-border bg-muted/30">
            <View className="flex-row items-center justify-between px-3 h-9 border-b border-border">
                <Text className="text-xs font-bold text-foreground">Slides</Text>
                <Text accessibilityLabel={`Slide ${current + 1} of ${slides.length}`} className="text-xs font-bold text-muted-foreground">{current + 1} / {slides.length}</Text>
            </View>
            <SortableGrid
                data={slides}
                columns={1}
                cellW={SIDEBAR_W - 2 * SIDE_PAD}
                cellH={SIDE_THUMB_H}
                gapY={SIDE_GAP}
                left={SIDE_PAD}
                top={SIDE_PAD}
                contentContainerStyle={{ padding: SIDE_PAD }}
                renderItem={renderItem}
                onMove={onMove}
                focusIndex={current}
                floatingClassName="bg-background rounded-md"
                showsVerticalScrollIndicator={false}
                initialNumToRender={5}
                maxToRenderPerBatch={4}
                windowSize={5}
                removeClippedSubviews
            />
        </View>
    );
});

// Plain background shown until the window is landscape (see useOrientationGate); the status bar is hidden
// from the first frame so hiding it never shifts the real layout.
function Blank() {
    return (
        <>
            <StatusBar hidden />
            <RotationCover />
        </>
    );
}

export default function SlideEditorScreen() {
    const { deckId, slide: slideParam } = useLocalSearchParams<{ deckId: string; slide?: string }>();
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const gate = useOrientationGate("landscape");
    const { deck, committed, error, preview, beginGesture, endGesture, commit, undo, redo, canUndo, canRedo } = useDeck(deckId);
    const [index, setIndex] = useState(() => Math.max(0, Number(slideParam) || 0));
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [cropMode, setCropMode] = useState(false);
    const [area, setArea] = useState({ w: 0, h: 0 });
    const [sheet, setSheet] = useState<null | "more" | "image">(null);
    const [busy, setBusy] = useState(false);

    // Landscape while the editor is on screen. The app itself is portrait-only (app.json), so going
    // back restores portrait rather than unlocking (unlocking would let every other screen rotate).
    // The sorter locks landscape before opening the editor and Done locks portrait before going back;
    // these calls are the safety net (hardware back, deep links) and are free when already requested.
    useFocusEffect(
        useCallback(() => {
            lockOrientation("landscape");
            return () => { lockOrientation("portrait"); };
        }, []),
    );

    const count = deck?.slides.length ?? 0;
    const i = Math.min(index, Math.max(0, count - 1));
    const slide = deck?.slides[i];
    const theme = getTheme(deck?.themeId ?? "");
    const selected = slide?.elements.find((e) => e.id === selectedId);
    const slideId = slide?.id;

    const select = useCallback((id: string | null) => {
        setSelectedId(id);
        setCropMode(false);
    }, []);

    // Selection is per slide; an element that disappeared (undo, delete) or got locked is deselected.
    useEffect(() => {
        if (selectedId && (!selected || selected.locked)) select(null);
    }, [selectedId, selected, select]);

    // Live moves are applied at most once per frame: on a slow JS thread the gesture's updates would
    // otherwise queue up and replay stale positions. Patches are absolute values, so merging keeps the
    // latest; the gesture's commit applies whatever is still pending first.
    const pendingMove = useRef<PendingMove | null>(null);
    const frame = useRef<number | null>(null);
    const flushMove = useCallback(() => {
        if (frame.current != null) {
            cancelAnimationFrame(frame.current);
            frame.current = null;
        }
        const m = pendingMove.current;
        if (!m) return;
        pendingMove.current = null;
        preview((d) => updateElement(d, m.slideId, m.elId, m.patch));
    }, [preview]);
    const queueMove = useCallback((sid: string, elId: string, patch: ElementPatch) => {
        // The first change of a gesture records the deck as it was before it.
        beginGesture();
        const m = pendingMove.current;
        if (m && (m.slideId !== sid || m.elId !== elId)) flushMove();
        const cur = pendingMove.current;
        pendingMove.current = cur ? { ...cur, patch: { ...cur.patch, ...patch } as ElementPatch } : { slideId: sid, elId, patch };
        if (frame.current == null) {
            frame.current = requestAnimationFrame(() => {
                frame.current = null;
                flushMove();
            });
        }
    }, [beginGesture, flushMove]);
    useEffect(() => () => {
        if (frame.current != null) cancelAnimationFrame(frame.current);
    }, []);

    // A gesture whose end never arrived must not leak its snapshot into the next element's first change.
    useEffect(() => {
        flushMove();
        endGesture();
    }, [selectedId, endGesture, flushMove]);

    const onUndo = useCallback(() => { flushMove(); undo(); }, [flushMove, undo]);
    const onRedo = useCallback(() => { flushMove(); redo(); }, [flushMove, redo]);
    const onMore = useCallback(() => setSheet("more"), []);
    const closeSheet = useCallback(() => setSheet(null), []);

    const go = useCallback((to: number) => {
        if (to < 0 || to >= count) return;
        select(null);
        setIndex(to);
    }, [count, select]);

    // A slide dropped at a new place in the sidebar: one undo step; the editor stays on the slide it shows.
    const onMoveSlide = useCallback((from: number, to: number) => {
        flushMove();
        commit((d) => moveSlide(d, from, to));
        setIndex((cur) => {
            if (cur === from) return to;
            if (from < cur && to >= cur) return cur - 1;
            if (from > cur && to <= cur) return cur + 1;
            return cur;
        });
    }, [flushMove, commit]);

    // Sidebar shown or collapsed (remembered). The canvas is resized in one step (cheap on weak phones)
    // behind a quick fade instead of animating its size frame by frame.
    const [collapsed, setCollapsed] = useState(() => sidebarCollapsed ?? false);
    useEffect(() => {
        if (sidebarCollapsed == null) sidebarPref.then(setCollapsed);
    }, []);
    const canvasFade = useSharedValue(1);
    const canvasStyle = useAnimatedStyle(() => ({ opacity: canvasFade.value }));
    const toggleSlides = useCallback(() => {
        canvasFade.set(0);
        canvasFade.set(withDelay(60, withTiming(1, { duration: 180 })));
        setCollapsed((c) => {
            sidebarCollapsed = !c;
            AsyncStorage.setItem(SIDEBAR_KEY, String(!c)).catch(() => {});
            return !c;
        });
    }, [canvasFade]);

    // Portrait is requested before going back, so the sorter appears with the rotation already under way
    // (its gate covers it until the window is portrait) instead of being drawn at landscape size.
    const scheme = useColorScheme();
    const leaving = useRef(false);
    const [exiting, setExiting] = useState(false);   // loading cover shown before rotating back to portrait
    const done = useCallback(async () => {
        if (leaving.current) return;
        leaving.current = true;
        setExiting(true);
        await afterNextPaint();
        await setRotationBackground("screen", scheme);
        await lockBeforeNavigating("portrait");
        if (router.canGoBack()) router.back();
        else router.replace(`/presentations/${deckId}` as any);
    }, [router, deckId, scheme]);
    // Android back button / back gesture: leave through done() too, so the loading cover is up before rotating.
    useEffect(() => {
        const sub = BackHandler.addEventListener("hardwareBackPress", () => { done(); return true; });
        return () => sub.remove();
    }, [done]);

    const renderOverlay = useCallback((el: SlideElement, scale: number, origin: number) => (
        <ElementHandles
            key={el.id}
            el={el}
            scale={scale}
            origin={origin}
            cropMode={cropMode && el.kind === "image"}
            onChange={(p) => { if (slideId) queueMove(slideId, el.id, p); }}
            onCommit={() => { flushMove(); commit(); }}
        />
    ), [cropMode, slideId, queueMove, flushMove, commit]);

    if (!gate.ready) return <Blank />;

    if (!deck || !slide) {
        return (
            <View className="flex-1 bg-background items-center justify-center p-6">
                <StatusBar hidden />
                {error || (deck && !slide) ? (
                    <>
                        <Text variant="muted" className="text-center mb-4">{error ?? "This presentation has no slides."}</Text>
                        <RailButton label="Back" icon={Check} onPress={done} />
                    </>
                ) : <ActivityIndicator />}
                {exiting ? <RotationCover overlay /> : !gate.visible && <RotationCover overlay />}
            </View>
        );
    }

    // Slide width: fit the canvas area (minus the handle padding) at 16:9.
    const slideW = Math.max(120, Math.floor(Math.min(area.w - 2 * PAD, ((area.h - 2 * PAD) * 16) / 9)));
    const topZ = Math.max(0, ...slide.elements.map((e) => e.z)) + 1;
    const onDark = slide.type === "title" || slide.type === "section";

    const add = (el: SlideElement) => {
        commit((d) => addElement(d, slide.id, el));
        select(el.id);
    };
    const addText = () => add({
        id: newId(), kind: "text", text: "New text", x: 440, y: 310, w: 400, h: 80, rotation: 0, z: topZ,
        style: { fontSize: 20, color: onDark ? "#FFFFFF" : theme.bodyColor },
    });
    const addTable = () => add({
        id: newId(), kind: "table", rows: [["Column 1", "Column 2", "Column 3"], ["", "", ""], ["", "", ""]], headerRow: true,
        x: 240, y: 220, w: 800, h: 114, rotation: 0, z: topZ, style: { fontSize: 12, color: theme.bodyColor },
    });
    const addShape = () => add({
        id: newId(), kind: "shape", shape: "roundRect", x: 540, y: 260, w: 200, h: 200, rotation: 0, z: topZ,
        style: { fill: theme.accent, radius: 16 },
    });

    // With a photo card (rounded rectangle) selected the photo takes the card's exact place, cropped to
    // fill it (like Replace); otherwise it is fitted in the middle of the slide.
    const addImage = async (source: "library" | "camera") => {
        const card = selected?.kind === "shape" && selected.shape === "roundRect" ? selected : undefined;
        setBusy(true);
        try {
            const p = await importPhoto(source);
            if (!p) return;
            const img = card
                ? { ...newImageElement(p, { x: card.x, y: card.y, w: card.w, h: card.h }, card.z), crop: coverCrop(p.naturalW, p.naturalH, card) }
                : newImageElement(p, fitRect(p.naturalW, p.naturalH, { x: 240, y: 140, w: 800, h: 480 }), topZ);
            commit((d) => {
                const base = card ? removeElement(d, slide.id, card.id) : d;
                return addElement(base, slide.id, img);
            });
            select(img.id);
        } catch (e: any) {
            console.warn("Could not add photo", e);
            const msg = String(e?.message ?? "");
            toast.error(msg.startsWith("Camera permission") ? msg : "Could not add the photo. Try again.");
        } finally {
            setBusy(false);
        }
    };

    const lockedCount = slide.elements.filter((e) => e.locked).length;

    return (
        <View className="flex-1 bg-background" style={{ paddingLeft: insets.left, paddingRight: insets.right }}>
            <StatusBar hidden />
            <View className="flex-1 flex-row">
                {/* Left rail: done, undo, redo, more */}
                <LeftRail top={Math.max(insets.top, 8)} canUndo={canUndo} canRedo={canRedo} collapsed={collapsed}
                    onDone={done} onUndo={onUndo} onRedo={onRedo} onMore={onMore} onToggleSlides={toggleSlides} />

                {/* Slide sidebar */}
                {!collapsed && committed && <SlideSidebar slides={committed.slides} current={i} theme={theme} onGo={go} onMove={onMoveSlide} />}

                {/* Canvas */}
                <Animated.View style={[{ flex: 1, alignItems: "center", justifyContent: "center" }, canvasStyle]} onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
                    {area.w > 0 && (
                        <SlideCanvas
                            slide={slide}
                            theme={theme}
                            width={slideW}
                            pad={PAD}
                            selectedId={selectedId}
                            onSelect={select}
                            renderOverlay={renderOverlay}
                        />
                    )}
                    {slide.hidden && <Text className="absolute top-2 text-xs text-muted-foreground">Hidden slide (skipped when presenting)</Text>}
                    {busy && <ActivityIndicator style={{ position: "absolute", top: Math.max(insets.top, 8) + 4, right: 12 }} />}
                </Animated.View>
            </View>

            {/* Bottom: tools for the selection, or the add row */}
            <View className="bg-background border-t border-border" style={{ paddingBottom: Math.max(insets.bottom, 4), paddingTop: 4 }}>
                {selected ? (
                    <ElementToolbar
                        key={selected.id}
                        el={selected}
                        slide={slide}
                        theme={theme}
                        commit={commit}
                        cropMode={cropMode}
                        setCropMode={setCropMode}
                        onSelect={select}
                        onAddPhoto={() => setSheet("image")}
                    />
                ) : (
                    <View className="flex-row items-center justify-center gap-2">
                        <Text variant="muted" className="text-xs mr-2">Add</Text>
                        <ToolButton label="Text" icon={Type} onPress={addText} />
                        {/* Not disabled while busy: if a picker dies without answering, the button must still work. */}
                        <ToolButton label="Image" icon={ImageIcon} onPress={() => setSheet("image")} />
                        <ToolButton label="Table" icon={Table2} onPress={addTable} />
                        <ToolButton label="Shape" icon={Shapes} onPress={addShape} />
                    </View>
                )}
            </View>

            <ActionSheet open={sheet === "image"} title="Add photo" onClose={closeSheet} actions={[
                { label: "Choose from gallery", icon: ImageIcon, onPress: () => addImage("library") },
                { label: "Take a photo", icon: Camera, onPress: () => addImage("camera") },
            ]} />
            <ActionSheet open={sheet === "more"} title={`Slide ${i + 1}`} onClose={closeSheet} actions={[
                {
                    label: lockedCount ? `Unlock all (${lockedCount})` : "Unlock all (nothing is locked)",
                    icon: Unlock,
                    onPress: () => {
                        if (!lockedCount) return;
                        commit((d) => updateSlide(d, slide.id, { elements: (d.slides.find((s) => s.id === slide.id)?.elements ?? []).map((e) => (e.locked ? { ...e, locked: false } : e)) }));
                        toast("Everything on this slide can be selected again, including the logo");
                    },
                },
                {
                    label: slide.hidden ? "Show slide" : "Hide slide",
                    icon: slide.hidden ? Eye : EyeOff,
                    onPress: () => commit((d) => updateSlide(d, slide.id, { hidden: !slide.hidden })),
                },
            ]} />
            {/* Rotating away (photo picker, leaving): cover the content instead of drawing it at the wrong size. */}
            {exiting ? <RotationCover overlay /> : !gate.visible && <RotationCover overlay />}
        </View>
    );
}
