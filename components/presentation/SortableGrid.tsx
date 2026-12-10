import * as Haptics from "expo-haptics";
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type Ref } from "react";
import { View, type FlatList, type FlatListProps, type LayoutChangeEvent, type ListRenderItemInfo, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
    scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming, type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

// Drag-to-reorder for a virtualized list or grid of fixed-size cells (slide sorter, editor sidebar).
//
// - A long press on a cell (the cell's own Pressable calls `startDrag(index)` from onLongPress) lifts a
//   floating copy of the cell; the finger moves it on the UI thread. The cell itself stays as a dimmed
//   placeholder that slides to the drop position while its neighbours slide out of the way.
// - Every cell has the same size, so the drop position is plain arithmetic on the UI thread; nothing runs on
//   the JS thread while dragging. Near the top/bottom edge the list scrolls by itself.
// - On release `onMove(from, to)` is called once (the screen commits one undo step). Cells whose position
//   changed get a new key, so they mount fresh at their new place instead of briefly showing the offset
//   they had while dragging.

const IDLE = 0, DRAGGING = 1, DROPPING = 2;
const SHIFT = { duration: 160 };
const SETTLE = { duration: 140 };
const LONG_PRESS = 300; // ms; pass to the cell Pressable's delayLongPress

export const DRAG_DELAY = LONG_PRESS;

type Geo = { cols: number; cellW: number; cellH: number; pitchX: number; pitchY: number; left: number; top: number; n: number };

type Shared = {
    phase: SharedValue<number>;
    active: SharedValue<number>;                       // index of the dragged cell at drag start, -1 when idle
    target: SharedValue<number>;                       // where it would drop now
    startIndex: SharedValue<Record<string, number>>;   // id -> index when the drag started
    geo: SharedValue<Geo>;
};

function slotX(g: Geo, k: number) {
    "worklet";
    return g.left + (k % g.cols) * g.pitchX;
}
function slotY(g: Geo, k: number) {
    "worklet";
    return g.top + Math.floor(k / g.cols) * g.pitchY;
}
// Where the cell that was at `old` sits while the cell at `a` is held over `t`.
function displaced(old: number, a: number, t: number) {
    "worklet";
    if (old === a) return t;
    if (a < t && old > a && old <= t) return old - 1;
    if (a > t && old >= t && old < a) return old + 1;
    return old;
}
function clamp(v: number, lo: number, hi: number) {
    "worklet";
    return Math.max(lo, Math.min(hi, v));
}

// Wraps one cell: shifts it while another cell is dragged over its slot.
const Cell = memo(function Cell({ id, index, s, children }: { id: string; index: number; s: Shared; children: ReactElement }) {
    const style = useAnimatedStyle(() => {
        const a = s.active.value;
        if (a < 0) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] };
        const g = s.geo.value;
        const old = s.startIndex.value[id] ?? index;
        const k = displaced(old, a, s.target.value);
        const dx = ((k % g.cols) - (index % g.cols)) * g.pitchX;
        const dy = (Math.floor(k / g.cols) - Math.floor(index / g.cols)) * g.pitchY;
        // Animate only while dragging: once dropped the offsets are final, and a fresh cell must not animate in.
        const live = s.phase.value === DRAGGING;
        return {
            opacity: old === a ? 0.3 : 1,
            transform: [{ translateX: live ? withTiming(dx, SHIFT) : dx }, { translateY: live ? withTiming(dy, SHIFT) : dy }],
        };
    });
    return <Animated.View style={style}>{children}</Animated.View>;
});

type OverlayHandle<T> = { show: (item: T, index: number) => void; hide: () => void };

// The floating copy under the finger. Its content is set once when a drag starts.
function Overlay<T>({ handle, x, y, on, width, height, render, className }: {
    handle: Ref<OverlayHandle<T>>; x: SharedValue<number>; y: SharedValue<number>; on: SharedValue<number>;
    width: number; height: number; render: (item: T, index: number) => ReactElement; className?: string;
}) {
    const [shown, setShown] = useState<{ item: T; index: number } | null>(null);
    useImperativeHandle(handle, () => ({ show: (item, index) => setShown({ item, index }), hide: () => setShown(null) }), []);
    const style = useAnimatedStyle(() => ({
        opacity: on.value,
        transform: [{ translateX: x.value }, { translateY: y.value }, { scale: on.value ? 1.05 : 1 }],
    }));
    return (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width, height }, style]}>
            {shown && (
                <View className={className} style={{ elevation: 10, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }}>
                    {render(shown.item, shown.index)}
                </View>
            )}
        </Animated.View>
    );
}

type PassThrough<T> = Pick<FlatListProps<T>,
    "ListHeaderComponent" | "ListEmptyComponent" | "ListFooterComponent" | "contentContainerStyle" | "initialNumToRender"
    | "maxToRenderPerBatch" | "windowSize" | "removeClippedSubviews" | "showsVerticalScrollIndicator">;

export type SortableGridProps<T extends { id: string }> = PassThrough<T> & {
    data: readonly T[];
    columns: number;
    cellW: number;        // every cell has exactly this size
    cellH: number;
    gapX?: number;        // between columns
    gapY: number;         // between rows
    left: number;         // x of the first column inside the content (left padding)
    top: number;          // y of the first row inside the content (top padding + header)
    // `drag(index)` starts a drag; call it from the cell's onLongPress (delayLongPress = DRAG_DELAY). Must be
    // memo-friendly: renderItem's identity should only change when the cells really need to redraw.
    renderItem: (item: T, index: number, drag: (index: number) => void) => ReactElement;
    onMove: (from: number, to: number) => void;
    focusIndex?: number;  // kept scrolled into view (editor sidebar)
    floatingClassName?: string; // background of the floating copy (it casts a shadow)
    style?: StyleProp<ViewStyle>;
};

const noop = () => {};

export function SortableGrid<T extends { id: string }>(props: SortableGridProps<T>) {
    const { data, columns: cols, cellW, cellH, gapX = 0, gapY, left, top, renderItem, onMove, focusIndex, floatingClassName, style, ...rest } = props;
    const pitchX = cellW + gapX, pitchY = cellH + gapY;

    const listRef = useAnimatedRef<FlatList<T>>();
    const overlay = useRef<OverlayHandle<T>>(null);
    const phase = useSharedValue(IDLE);
    const active = useSharedValue(-1);
    const target = useSharedValue(-1);
    const startIndex = useSharedValue<Record<string, number>>({});
    const geo = useSharedValue<Geo>({ cols, cellW, cellH, pitchX, pitchY, left, top, n: data.length });
    const scrollY = useSharedValue(0);
    const startScroll = useSharedValue(0);
    const viewH = useSharedValue(0);
    const contentH = useSharedValue(0);
    const floatX = useSharedValue(0);
    const floatY = useSharedValue(0);
    const floatOn = useSharedValue(0);
    const touching = useSharedValue(false);
    const lastT = useSharedValue({ x: 0, y: 0 });   // finger translation since touch down
    const baseT = useSharedValue({ x: 0, y: 0 });   // ... when the drag started
    const s = useMemo<Shared>(() => ({ phase, active, target, startIndex, geo }), [phase, active, target, startIndex, geo]);

    useEffect(() => {
        geo.set({ cols, cellW, cellH, pitchX, pitchY, left, top, n: data.length });
    }, [geo, cols, cellW, cellH, pitchX, pitchY, left, top, data.length]);

    // Read from callbacks that must keep their identity (so memoized cells do not redraw).
    const dataRef = useRef(data);
    const onMoveRef = useRef(onMove);
    useEffect(() => {
        dataRef.current = data;
        onMoveRef.current = onMove;
    });

    // Cells moved by a drag get a new key (see the comment at the top).
    const gen = useRef(new Map<string, number>());
    const keyExtractor = useCallback((item: T) => {
        const g = gen.current.get(item.id);
        return g ? `${item.id}.${g}` : item.id;
    }, []);

    const setScrollEnabled = useCallback((on: boolean) => {
        // setNativeProps: no re-render of the list (and its cells) to switch scrolling off for the drag.
        (listRef.current as any)?.setNativeProps?.({ scrollEnabled: on });
    }, [listRef]);

    const retarget = useCallback(() => {
        "worklet";
        const g = geo.value;
        if (g.n === 0) return;
        const cx = floatX.value + g.cellW / 2, cy = floatY.value + scrollY.value + g.cellH / 2;
        const row = Math.floor((cy - g.top + (g.pitchY - g.cellH) / 2) / g.pitchY);
        const col = clamp(Math.floor((cx - g.left + (g.pitchX - g.cellW) / 2) / g.pitchX), 0, g.cols - 1);
        const t = clamp(Math.max(0, row) * g.cols + col, 0, g.n - 1);
        if (t !== target.value) target.value = t;
    }, [geo, floatX, floatY, scrollY, target]);

    // Near the top or bottom edge, scroll the list while the finger is held there.
    const autoScroll = useFrameCallback((frame) => {
        "worklet";
        if (phase.value !== DRAGGING) return;
        const vh = viewH.value;
        const g = geo.value;
        const edge = Math.min(72, vh * 0.25);
        const centre = floatY.value + g.cellH / 2;
        let v = 0;
        if (centre < edge) v = -(edge - centre) / edge;
        else if (centre > vh - edge) v = (centre - (vh - edge)) / edge;
        if (v === 0) return;
        const dt = Math.min(48, frame.timeSincePreviousFrame ?? 16);
        const max = Math.max(0, contentH.value - vh);
        const next = clamp(scrollY.value + clamp(v, -1, 1) * 14 * (dt / 16), 0, max);
        if (next === scrollY.value) return;
        scrollY.value = next;
        scrollTo(listRef, 0, next, false);
        retarget();
    }, false);

    const pendingReset = useRef(false);
    const hideOverlay = useCallback(() => overlay.current?.hide(), []);
    const reset = useCallback(() => {
        "worklet";
        phase.value = IDLE;
        active.value = -1;
        target.value = -1;
        floatOn.value = 0;
        scheduleOnRN(hideOverlay);
    }, [phase, active, target, floatOn, hideOverlay]);

    const dragging = useRef(false);
    const endDrag = useCallback(() => {
        dragging.current = false;
        setScrollEnabled(true);
        autoScroll.setActive(false);
    }, [setScrollEnabled, autoScroll]);
    const abort = useCallback(() => {
        endDrag();
        overlay.current?.hide();
    }, [endDrag]);

    const finish = useCallback((from: number, to: number) => {
        endDrag();
        const items = dataRef.current;
        if (from === to || !items[from]) {
            scheduleOnUI(reset);
            return;
        }
        for (let k = Math.min(from, to); k <= Math.max(from, to); k++) {
            const id = items[k]?.id;
            if (id) gen.current.set(id, (gen.current.get(id) ?? 0) + 1);
        }
        pendingReset.current = true;
        onMoveRef.current(from, to);
        // If the move did not change the data (e.g. the deck is reloading), still let go.
        setTimeout(() => {
            if (!pendingReset.current) return;
            pendingReset.current = false;
            scheduleOnUI(reset);
        }, 800);
    }, [endDrag, reset]);

    // The reordered data is on screen: drop the drag offsets (cells are at their new places now).
    useEffect(() => {
        if (!pendingReset.current) return;
        pendingReset.current = false;
        requestAnimationFrame(() => scheduleOnUI(reset));
    }, [data, reset]);

    const beginDrag = useCallback((index: number, map: Record<string, number>) => {
        "worklet";
        if (!touching.value || phase.value !== IDLE) {
            scheduleOnRN(abort);
            return;
        }
        const g = geo.value;
        startIndex.value = map;
        active.value = index;
        target.value = index;
        startScroll.value = scrollY.value;
        baseT.value = lastT.value;
        floatX.value = slotX(g, index);
        floatY.value = slotY(g, index) - scrollY.value;
        phase.value = DRAGGING;
        floatOn.value = 1;
    }, [touching, phase, abort, geo, startIndex, active, target, startScroll, scrollY, baseT, lastT, floatX, floatY, floatOn]);

    const startDrag = useCallback((index: number) => {
        const items = dataRef.current;
        const item = items[index];
        if (dragging.current || !item || items.length < 2) return;
        dragging.current = true;
        const map: Record<string, number> = {};
        items.forEach((it, i) => { map[it.id] = i; });
        overlay.current?.show(item, index);
        setScrollEnabled(false);
        autoScroll.setActive(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        scheduleOnUI(beginDrag, index, map);
    }, [setScrollEnabled, autoScroll, beginDrag]);

    const drop = useCallback(() => {
        "worklet";
        phase.value = DROPPING;
        const a = active.value, t = target.value, g = geo.value;
        floatX.value = withTiming(slotX(g, t), SETTLE);
        floatY.value = withTiming(slotY(g, t) - scrollY.value, SETTLE, () => {
            scheduleOnRN(finish, a, t);
        });
    }, [phase, active, target, geo, floatX, floatY, scrollY, finish]);

    // One pan over the whole list, running alongside the list's own scrolling. It only tracks the finger;
    // a drag is started by a cell's long press and then follows this pan.
    const gesture = useMemo(() => {
        const pan = Gesture.Pan()
            .onBegin(() => {
                touching.value = true;
                lastT.value = { x: 0, y: 0 };
            })
            .onUpdate((e) => {
                lastT.value = { x: e.translationX, y: e.translationY };
                if (phase.value !== DRAGGING) return;
                const g = geo.value, a = active.value;
                floatX.value = g.cols > 1 ? slotX(g, a) + e.translationX - baseT.value.x : slotX(g, a);
                floatY.value = slotY(g, a) - startScroll.value + e.translationY - baseT.value.y;
                retarget();
            })
            .onFinalize(() => {
                touching.value = false;
                if (phase.value === DRAGGING) drop();
            });
        return Gesture.Simultaneous(Gesture.Native(), pan);
    }, [touching, lastT, phase, geo, active, floatX, floatY, baseT, startScroll, retarget, drop]);

    const onScroll = useAnimatedScrollHandler({
        onScroll: (e) => {
            scrollY.value = e.contentOffset.y;
        },
    });

    // Keep `focusIndex` in view (instantly on the first layout, animated afterwards).
    const viewHRef = useRef(0);
    const scrollToFocus = useCallback((animated: boolean) => {
        const vh = viewHRef.current;
        if (focusIndex == null || vh <= 0) return;
        const y = top + Math.floor(focusIndex / cols) * pitchY;
        const cur = scrollY.get();
        if (y >= cur && y + cellH <= cur + vh) return;
        const offset = Math.max(0, y - (vh - cellH) / 2);
        listRef.current?.scrollToOffset({ offset, animated });
    }, [focusIndex, top, cols, pitchY, cellH, scrollY, listRef]);
    useEffect(() => {
        scrollToFocus(true);
    }, [scrollToFocus]);
    // The first jump waits until both the list and its content have a size.
    const contentHRef = useRef(0);
    const placed = useRef(false);
    const placeFirst = useCallback(() => {
        if (placed.current || viewHRef.current <= 0 || contentHRef.current <= 0) return;
        placed.current = true;
        scrollToFocus(false);
    }, [scrollToFocus]);
    const onLayout = useCallback((e: LayoutChangeEvent) => {
        viewHRef.current = e.nativeEvent.layout.height;
        viewH.set(e.nativeEvent.layout.height);
        placeFirst();
    }, [viewH, placeFirst]);
    const onContentSizeChange = useCallback((_: number, h: number) => {
        contentHRef.current = h;
        contentH.set(h);
        placeFirst();
    }, [contentH, placeFirst]);

    const renderCell = useCallback(({ item, index }: ListRenderItemInfo<T>) => (
        <Cell id={item.id} index={index} s={s}>{renderItem(item, index, startDrag)}</Cell>
    ), [renderItem, startDrag, s]);
    const renderFloating = useCallback((item: T, index: number) => renderItem(item, index, noop), [renderItem]);
    const getItemLayout = useCallback((_: unknown, row: number) => ({ length: cellH, offset: top + row * pitchY, index: row }), [cellH, top, pitchY]);
    const separator = useMemo(() => {
        const Separator = () => <View style={{ height: gapY }} />;
        return Separator;
    }, [gapY]);

    return (
        <View style={[{ flex: 1 }, style]}>
            <GestureDetector gesture={gesture}>
                <Animated.FlatList
                    {...rest}
                    ref={listRef}
                    data={data as T[]}
                    keyExtractor={keyExtractor}
                    renderItem={renderCell}
                    numColumns={cols}
                    columnWrapperStyle={cols > 1 ? { gap: gapX } : undefined}
                    ItemSeparatorComponent={separator}
                    getItemLayout={getItemLayout}
                    onScroll={onScroll}
                    scrollEventThrottle={16}
                    onLayout={onLayout}
                    onContentSizeChange={onContentSizeChange}
                />
            </GestureDetector>
            <Overlay handle={overlay} x={floatX} y={floatY} on={floatOn} width={cellW} height={cellH} render={renderFloating} className={floatingClassName} />
        </View>
    );
}
