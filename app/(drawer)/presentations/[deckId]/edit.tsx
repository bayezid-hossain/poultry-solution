import { useAiFlow } from "@/components/presentation/AiFlow";
import { slideJob } from "@/components/presentation/ai-jobs";
import { RotationCover } from "@/components/presentation/RotationCover";
import { ActionSheet, ConfirmSheet, MonthUpdateSheet } from "@/components/presentation/EditModals";
import { ElementHandles } from "@/components/presentation/ElementHandles";
import { coverCrop, ElementToolbar, fitRect, newImageElement, ToolButton } from "@/components/presentation/ElementToolbar";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { DRAG_DELAY, SortableGrid } from "@/components/presentation/SortableGrid";
import { clampPan, clampZoom, FIT_MS, zoomAbout } from "@/components/presentation/zoom";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { addElement, indexAfterDelete, moveSlide, newId, removeElement, removeSlide, SLIDE_H, SLIDE_W, updateElement, updateSlide, type ElementPatch, type Slide, type SlideElement } from "@/lib/presentation/model";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { afterNextPaint, lockBeforeNavigating, lockOrientation, setRotationBackground, useOrientationGate } from "@/lib/presentation/orientation";
import { importPhoto } from "@/lib/presentation/photos";
import { applyTransitionToAll, setTransition, TRANSITION_NAMES, TRANSITIONS } from "@/lib/presentation/animation";
import { currentLayout, layoutVariants, nextLayout } from "@/lib/presentation/layout-variants";
import { getTheme, themed, type Theme } from "@/lib/presentation/themes";
import { refreshPlan, refreshSource, reportSourceOf, type AutoData, type UpdatePlan } from "@/lib/presentation/templates";
import { useReportData } from "@/components/presentation/use-report-data";
import { SYNC_ACTIONS } from "@/components/presentation/sync-actions";
import { useDeck } from "@/lib/presentation/use-deck";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { LucideIcon } from "lucide-react-native";
import { Camera, Check, CopyCheck, Eye, EyeOff, Film, LayoutTemplate, Image as ImageIcon, Maximize, MoreVertical, PanelLeftClose, PanelLeftOpen, Redo2, RefreshCw, Shapes, Sparkles, Table2, Trash2, Type, Undo2, Unlock } from "lucide-react-native";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BackHandler, ActivityIndicator, Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";

const PAD = 48;      // room around the slide for handles and the rotate knob (SlideCanvas `pad`)
const RAIL = 72;     // right rail with the top-bar controls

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
const ActionRail = memo(function ActionRail({ top, left, right, canUndo, canRedo, collapsed, onDone, onUndo, onRedo, onAi, onMore, onToggleSlides }: {
    top: number; left: number; right: number; canUndo: boolean; canRedo: boolean; collapsed: boolean;
    onDone: () => void; onUndo: () => void; onRedo: () => void; onAi: () => void; onMore: () => void; onToggleSlides: () => void;
}) {
    return (
        <View style={{ width: RAIL + left + right, paddingTop: top, paddingLeft: left, paddingRight: right }} className="items-center gap-2 border-l border-border">
            <RailButton label="Done" icon={Check} onPress={onDone} />
            <RailButton label="Undo" icon={Undo2} disabled={!canUndo} onPress={onUndo} />
            <RailButton label="Redo" icon={Redo2} disabled={!canRedo} onPress={onRedo} />
            <RailButton label="AI for this slide" icon={Sparkles} onPress={onAi} />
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
    const [sheet, setSheet] = useState<null | "more" | "image" | "transition" | "delete" | "sync">(null);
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

    // Delete the slide on screen (More > Delete slide, after the confirm sheet): one undo step; the editor goes to the
    // slide that took its place (or the new last one). The last remaining slide is never deleted.
    const deleteSlide = useCallback(() => {
        setSheet(null);
        if (!slideId || count <= 1) { toast("A presentation needs at least one slide"); return; }
        flushMove();
        select(null);
        commit((d) => (d.slides.length > 1 ? removeSlide(d, slideId) : d));
        setIndex(indexAfterDelete(i, count));
    }, [slideId, count, i, flushMove, select, commit]);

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

    // Slide width at zoom 1: fit the canvas area (minus the handle padding) at 16:9.
    const slideW = Math.max(120, Math.floor(Math.min(area.w - 2 * PAD, ((area.h - 2 * PAD) * 16) / 9)));
    const slideH = (slideW * SLIDE_H) / SLIDE_W;

    // Pinch zoom. zoom / tx / ty (UI thread) place the canvas: drawn at `zoom` times its fit size, its centre
    // moved by (tx, ty) from the area's centre. A pinch changes only these (a transform, no re-render).
    // When the fingers lift the zoom is committed: the canvas is laid out at slideW * zoom (sharp text, and
    // ElementHandles' `scale` includes the zoom) inside a view scaled by 1 / zoom, which cancels the outer
    // scale exactly, so at rest only the translation is left. The new layout width and its 1 / zoom arrive in
    // the same React commit, so committing never moves anything on screen, however late it lands.
    const zoom = useSharedValue(1);
    const tx = useSharedValue(0);
    const ty = useSharedValue(0);
    const pinching = useSharedValue(false);
    const panning = useSharedValue(false);
    const lastScale = useSharedValue(1);
    const lastX = useSharedValue(0);
    const lastY = useSharedValue(0);
    const zoomStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: zoom.value }] }));

    // The committed zoom belongs to one slide at one canvas size: another slide, a rotation or the sidebar
    // folding shows the slide at fit again.
    const viewKey = `${slideId}:${area.w}x${area.h}`;
    const [committedZoom, setCommittedZoom] = useState({ key: viewKey, z: 1 });
    const zc = committedZoom.key === viewKey ? committedZoom.z : 1;
    useLayoutEffect(() => {
        zoom.set(1);
        tx.set(0);
        ty.set(0);
    }, [viewKey, zoom, tx, ty]);
    const commitZoom = useCallback((z: number) => setCommittedZoom({ key: viewKey, z }), [viewKey]);

    const toFit = useCallback(() => {
        "worklet";
        zoom.value = withTiming(1, { duration: FIT_MS }, (finished) => {
            if (finished) scheduleOnRN(commitZoom, 1);
        });
        tx.value = withTiming(0, { duration: FIT_MS });
        ty.value = withTiming(0, { duration: FIT_MS });
    }, [zoom, tx, ty, commitZoom]);
    const fit = useCallback(() => scheduleOnUI(toFit), [toFit]);

    // Pinch and two-finger pan have both ended: commit the zoom (or settle back to fit when nearly there).
    const settle = useCallback(() => {
        "worklet";
        if (pinching.value || panning.value) return;
        if (zoom.value < 1.03) toFit();
        else scheduleOnRN(commitZoom, zoom.value);
    }, [pinching, panning, zoom, toFit, commitZoom]);

    // Read by the double tap (a JS callback) without rebuilding the gestures on every edit.
    const slideRef = useRef(slide);
    useEffect(() => { slideRef.current = slide; });
    const selectedRef = useRef(selectedId);
    useEffect(() => { selectedRef.current = selectedId; });

    // ✨ AI for the current slide (insights, draft, improve text, image). Reads the deck and slide at the tap
    // through a ref, so the rail keeps a stable callback and skips re-renders during drags.
    const { start: startAi, sheets: aiSheets, utils: aiUtils } = useAiFlow();
    const deckNow = useRef(deck);
    useEffect(() => { deckNow.current = deck; });
    const onAi = useCallback(() => {
        flushMove();
        const d = deckNow.current, s = slideRef.current;
        if (!d || !s) return;
        startAi(slideJob({ utils: aiUtils, deck: d, slide: s, theme: getTheme(d.themeId), commit }));
    }, [startAi, aiUtils, flushMove, commit]);

    // "Update from my data": this report slide (and its "(continued)" slides) rebuilt from the officer's data
    // for the deck's month, one undo step. The slide at this position afterwards is the fresh first one.
    const reportData = useReportData();
    const updating = useRef(false);
    // mode "month": only the deck's month takes fresh values (earlier months keep what the slide shows);
    // "all": the whole year is rebuilt from the data. A table the officer restructured is asked about first.
    const updateFromData = useCallback(async (mode: "month" | "all") => {
        const d = deckNow.current, s = slideRef.current;
        const source = s ? reportSourceOf(s) : undefined;
        if (!d || !source || updating.current) return;
        updating.current = true;
        setBusy(true);
        try {
            const auto = await reportData(d.month);
            if (!auto) return;
            if (mode === "month") {
                const plan = refreshPlan(deckNow.current ?? d, source, auto);
                if (plan && plan.restructured.length) { setMonthAsk({ source, auto, plan }); return; }
            }
            select(null);
            commit((x) => refreshSource(x, source, auto, mode));
            toast.success(mode === "month" ? "This month's data synced. Undo goes back." : "Whole year synced from your reports. Undo goes back.");
        } finally {
            updating.current = false;
            setBusy(false);
        }
    }, [reportData, commit, select]);
    const [monthAsk, setMonthAsk] = useState<null | { source: string; auto: AutoData; plan: UpdatePlan }>(null);
    // One undo step either way; rebuilt from the deck as it is now.
    const applyMonthAsk = useCallback((mode: "month" | "all") => {
        const a = monthAsk;
        setMonthAsk(null);
        if (!a) return;
        select(null);
        commit((x) => refreshSource(x, a.source, a.auto, mode));
        toast.success(mode === "month" && a.plan.differs.length ? "Slide updated for this month" : "Slide updated from your reports");
    }, [monthAsk, commit, select]);

    const { viewGesture, zoomGestures } = useMemo(() => {
        const cx = area.w / 2, cy = area.h / 2, extra = 2 * PAD;
        const pinch = Gesture.Pinch()
            .onStart((e) => {
                pinching.value = true;
                lastScale.value = e.scale;
            })
            .onUpdate((e) => {
                const z0 = zoom.value, z1 = clampZoom(z0 * (e.scale / lastScale.value));
                lastScale.value = e.scale;
                const ratio = z1 / z0;
                zoom.value = z1;
                tx.value = clampPan(zoomAbout(tx.value, e.focalX - cx, ratio), z1, slideW, extra, area.w);
                ty.value = clampPan(zoomAbout(ty.value, e.focalY - cy, ratio), z1, slideH, extra, area.h);
            })
            .onFinalize(() => {
                if (!pinching.value) return;
                pinching.value = false;
                settle();
            });
        // Two fingers moving together (the centroid) pan the view; the pinch alone only zooms about its focal point.
        const pan = Gesture.Pan()
            .minPointers(2)
            .averageTouches(true)
            .onStart((e) => {
                panning.value = true;
                lastX.value = e.translationX;
                lastY.value = e.translationY;
            })
            .onUpdate((e) => {
                const z = zoom.value;
                tx.value = clampPan(tx.value + e.translationX - lastX.value, z, slideW, extra, area.w);
                ty.value = clampPan(ty.value + e.translationY - lastY.value, z, slideH, extra, area.h);
                lastX.value = e.translationX;
                lastY.value = e.translationY;
            })
            .onFinalize(() => {
                if (!panning.value) return;
                panning.value = false;
                settle();
            });

        // Is (x, y) in the canvas area over an element that can be selected? Rotation-aware.
        const hitsElement = (x: number, y: number) => {
            const s = slideRef.current;
            if (!s) return false;
            const k = (slideW / SLIDE_W) * zoom.get();
            const ux = SLIDE_W / 2 + (x - cx - tx.get()) / k, uy = SLIDE_H / 2 + (y - cy - ty.get()) / k;
            return s.elements.some((el) => {
                if (el.locked) return false;
                const a = (-el.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
                const dx = ux - (el.x + el.w / 2), dy = uy - (el.y + el.h / 2);
                return Math.abs(dx * cos - dy * sin) <= el.w / 2 && Math.abs(dx * sin + dy * cos) <= el.h / 2;
            });
        };
        // Near the selected element, including its handles and the rotate knob above it (screen px margin).
        const nearSelection = (x: number, y: number) => {
            const s = slideRef.current;
            const el = s?.elements.find((e) => e.id === selectedRef.current);
            if (!el) return false;
            const k = (slideW / SLIDE_W) * zoom.get();
            const ux = SLIDE_W / 2 + (x - cx - tx.get()) / k, uy = SLIDE_H / 2 + (y - cy - ty.get()) / k;
            const m = 56 / k; // handles stick out ~10 px, the rotate knob sits ~40 px above the box
            const a = (-el.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
            const dx = ux - (el.x + el.w / 2), dy = uy - (el.y + el.h / 2);
            return Math.abs(dx * cos - dy * sin) <= el.w / 2 + m && Math.abs(dx * sin + dy * cos) <= el.h / 2 + m;
        };
        // Double tap on empty space (not on an element) goes back to fit.
        const doubleTap = Gesture.Tap()
            .runOnJS(true)
            .numberOfTaps(2)
            .maxDistance(20)
            .onEnd((e, success) => {
                if (success && !hitsElement(e.x, e.y)) fit();
            });
        // Single tap anywhere in the canvas area that is not on an element or the selection's handles clears
        // the selection (the slide itself already does this; this covers the grey area around it).
        const singleTap = Gesture.Tap()
            .runOnJS(true)
            .maxDistance(12)
            .onEnd((e, success) => {
                if (success && selectedRef.current && !hitsElement(e.x, e.y) && !nearSelection(e.x, e.y)) select(null);
            });
        return {
            viewGesture: Gesture.Race(Gesture.Simultaneous(pinch, pan), Gesture.Simultaneous(doubleTap, singleTap)),
            zoomGestures: [pinch, pan],
        };
    }, [area.w, area.h, slideW, slideH, zoom, tx, ty, pinching, panning, lastScale, lastX, lastY, settle, fit, select]);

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
    // Registered only while focused, so it never runs alongside another presentation screen's handler.
    useFocusEffect(
        useCallback(() => {
            const sub = BackHandler.addEventListener("hardwareBackPress", () => { done(); return true; });
            return () => sub.remove();
        }, [done]),
    );

    const renderOverlay = useCallback((el: SlideElement, scale: number, origin: number) => (
        <ElementHandles
            key={el.id}
            el={el}
            scale={scale}
            origin={origin}
            blocks={zoomGestures}
            cropMode={cropMode && el.kind === "image"}
            onChange={(p) => { if (slideId) queueMove(slideId, el.id, p); }}
            onCommit={() => { flushMove(); commit(); }}
        />
    ), [cropMode, slideId, queueMove, flushMove, commit, zoomGestures]);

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

    const topZ = Math.max(0, ...slide.elements.map((e) => e.z)) + 1;
    const onDark = slide.type === "title" || slide.type === "section";

    const add = (el: SlideElement) => {
        commit((d) => addElement(d, slide.id, el));
        select(el.id);
    };
    const addText = () => add({
        id: newId(), kind: "text", text: "New text", x: 440, y: 310, w: 400, h: 80, rotation: 0, z: topZ,
        style: { fontSize: 20, ...themed(theme, { color: onDark ? "onTitle" : "bodyColor" }) },
    });
    const addTable = () => add({
        id: newId(), kind: "table", rows: [["Column 1", "Column 2", "Column 3"], ["", "", ""], ["", "", ""]], headerRow: true,
        x: 240, y: 220, w: 800, h: 114, rotation: 0, z: topZ, style: { fontSize: 12, ...themed(theme, { color: "bodyColor" }) },
    });
    const addShape = () => add({
        id: newId(), kind: "shape", shape: "roundRect", x: 540, y: 260, w: 200, h: 200, rotation: 0, z: topZ,
        style: { radius: 16, ...themed(theme, { fill: "accent" }) },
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
                // the photo takes the card's place in the layout too (slot), so layout changes move it
                ? { ...newImageElement(p, { x: card.x, y: card.y, w: card.w, h: card.h }, card.z), crop: coverCrop(p.naturalW, p.naturalH, card), ...(card.slot ? { slot: card.slot } : {}), ...(card.animation ? { animation: card.animation } : {}) }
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
    const layouts = layoutVariants(slide);
    const layout = currentLayout(slide);
    const nextLayoutName = layouts.length > 1 && layout ? layouts[(layouts.findIndex((l) => l.id === layout.id) + 1) % layouts.length].name : null;

    return (
        <View className="flex-1 bg-background">
            <StatusBar hidden />
            <View className="flex-1 flex-row">
            {/* Sidebar + canvas + bottom toolbar; the action rail takes the right edge. */}
            <View className="flex-1" style={{ paddingLeft: insets.left }}>
            <View className="flex-1 flex-row">
                {/* Slide sidebar */}
                {!collapsed && committed && <SlideSidebar slides={committed.slides} current={i} theme={theme} onGo={go} onMove={onMoveSlide} />}

                {/* Canvas: two fingers zoom and pan it; the zoomed slide is clipped to this area. */}
                <GestureDetector gesture={viewGesture}>
                    <Animated.View style={[{ flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" }, canvasStyle]}
                        onLayout={(e) => {
                            const { width: w, height: h } = e.nativeEvent.layout;
                            setArea((a) => (a.w === w && a.h === h ? a : { w, h }));
                        }}>
                        {area.w > 0 && (
                            <Animated.View collapsable={false} style={zoomStyle}>
                                <View collapsable={false} style={zc !== 1 ? { transform: [{ scale: 1 / zc }] } : undefined}>
                                    <SlideCanvas
                                        slide={slide}
                                        theme={theme}
                                        width={slideW * zc}
                                        pad={PAD}
                                        selectedId={selectedId}
                                        onSelect={select}
                                        renderOverlay={renderOverlay}
                                        showAnimationOrder
                                    />
                                </View>
                            </Animated.View>
                        )}
                        {slide.hidden && <Text className="absolute top-2 text-xs text-muted-foreground">Hidden slide (skipped when presenting)</Text>}
                        {busy && <ActivityIndicator style={{ position: "absolute", top: Math.max(insets.top, 8) + 4, right: 12 }} />}
                        {zc !== 1 && (
                            <View style={{ position: "absolute", right: 8, bottom: 8 }} className="flex-row items-center rounded-full border border-border bg-background/90 pl-3">
                                <Text accessibilityLabel={`Zoom ${Math.round(zc * 100)} percent`} className="text-xs font-bold text-muted-foreground">{Math.round(zc * 100)}%</Text>
                                <Pressable accessibilityLabel="Fit slide" accessibilityRole="button" onPress={fit} hitSlop={6}
                                    className="w-9 h-9 items-center justify-center rounded-full active:bg-accent">
                                    <Icon as={Maximize} size={18} className="text-foreground" />
                                </Pressable>
                            </View>
                        )}
                    </Animated.View>
                </GestureDetector>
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
                        {reportSourceOf(slide) && (
                            <>
                                <View className="w-px h-8 bg-border mx-1 self-center" />
                                <ToolButton label="My data" icon={RefreshCw} disabled={busy} onPress={() => setSheet("sync")} />
                            </>
                        )}
                    </View>
                )}
            </View>
            </View>

            {/* Right rail: done, undo, redo, AI, more, slides toggle */}
            <ActionRail left={0} right={insets.right} top={Math.max(insets.top, 8)} canUndo={canUndo} canRedo={canRedo} collapsed={collapsed}
                onDone={done} onUndo={onUndo} onRedo={onRedo} onAi={onAi} onMore={onMore} onToggleSlides={toggleSlides} />
            </View>

            <ActionSheet open={sheet === "sync"} title="Sync from my data" onClose={closeSheet} actions={SYNC_ACTIONS(updateFromData)} />
            <ActionSheet open={sheet === "image"} title="Add photo" onClose={closeSheet} actions={[
                { label: "Choose from gallery", icon: ImageIcon, onPress: () => addImage("library") },
                { label: "Take a photo", icon: Camera, onPress: () => addImage("camera") },
            ]} />
            <ActionSheet open={sheet === "more"} title={`Slide ${i + 1}`} onClose={closeSheet} actions={[
                ...(reportSourceOf(slide) ? SYNC_ACTIONS(updateFromData) : []),
                ...(layout && nextLayoutName ? [{
                    label: `Layout: ${layout.name}`,
                    description: `Tap to switch to ${nextLayoutName} (${layouts.map((l) => l.name).join(", ")}). Undo goes back.`,
                    icon: LayoutTemplate,
                    onPress: () => {
                        commit((d) => {
                            const s = d.slides.find((x) => x.id === slide.id);
                            if (!s) return d;
                            const n = nextLayout(s, theme);
                            return updateSlide(d, slide.id, { elements: n.elements, layoutId: n.layoutId });
                        });
                        select(null);
                        toast(`Layout: ${nextLayoutName}`);
                    },
                }] : []),
                {
                    label: `Transition: ${TRANSITION_NAMES[slide.transition ?? "none"]}`,
                    description: "How this slide appears when presenting and in PowerPoint",
                    icon: Film,
                    // The More sheet closes first; the transition sheet opens after it.
                    onPress: () => setTimeout(() => setSheet("transition"), 250),
                },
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
                {
                    label: "Delete slide",
                    description: count > 1 ? "Removes this slide. Undo brings it back." : "The only slide can't be deleted",
                    icon: Trash2,
                    destructive: true,
                    onPress: () => {
                        if (count <= 1) { toast("A presentation needs at least one slide"); return; }
                        // The More sheet closes first; the confirm sheet opens after it.
                        setTimeout(() => setSheet("delete"), 250);
                    },
                },
            ]} />
            <ConfirmSheet open={sheet === "delete"} title="Delete slide?" description={`Slide ${i + 1}${slide.title ? ` (${slide.title})` : ""} will be removed. You can undo this.`}
                confirmLabel="Delete" icon={Trash2} destructive onCancel={closeSheet} onConfirm={deleteSlide} />
            <ActionSheet open={sheet === "transition"} title="Slide transition" subtitle={`Slide ${i + 1}: ${TRANSITION_NAMES[slide.transition ?? "none"]}`} onClose={closeSheet} actions={[
                ...TRANSITIONS.map((t) => ({
                    label: TRANSITION_NAMES[t] + (t === (slide.transition ?? "none") ? " (current)" : ""),
                    description: t === "none" ? "The slide just appears" : t === "fade" ? "The slide fades in over the previous one" : "The slide pushes the previous one out to the left",
                    icon: Film,
                    onPress: () => commit((d) => setTransition(d, slide.id, t)),
                })),
                {
                    label: "Apply transition to all slides",
                    description: `Every slide gets ${TRANSITION_NAMES[slide.transition ?? "none"]}`,
                    icon: CopyCheck,
                    onPress: () => {
                        commit((d) => applyTransitionToAll(d, slide.transition ?? "none"));
                        toast(`${TRANSITION_NAMES[slide.transition ?? "none"]} on every slide`);
                    },
                },
            ]} />
            <MonthUpdateSheet open={monthAsk != null} scope="slide" month={deck.month} differs={monthAsk?.plan.differs ?? []} restructured={monthAsk?.plan.restructured ?? []}
                onMonth={() => applyMonthAsk("month")} onAll={() => applyMonthAsk("all")} onCancel={() => setMonthAsk(null)} />
            {aiSheets}
            {/* Rotating away (photo picker, leaving): cover the content instead of drawing it at the wrong size. */}
            {exiting ? <RotationCover overlay /> : !gate.visible && <RotationCover overlay />}
        </View>
    );
}
