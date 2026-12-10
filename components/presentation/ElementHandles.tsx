import { applyCrop, MIN_SIZE, panCrop, resizeRect, rotateTo, type Crop, type ElementPatch, type Handle, type Rect, type SlideElement } from "@/lib/presentation/model";
import { useMemo, useRef } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector, type GestureType, type GestureUpdateEvent, type PanGestureHandlerEventPayload } from "react-native-gesture-handler";

const HANDLES: Handle[] = ["tl", "t", "tr", "r", "br", "b", "bl", "l"];
const POS: Record<Handle, [number, number]> = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], r: [1, 0.5], br: [1, 1], b: [0.5, 1], bl: [0, 1], l: [0, 0.5] };
const BLUE = "#3B82F6";
const ORANGE = "#F2A93B";
const KNOB_OFFSET = 40; // px above the box top for the rotate knob
const KNOB = 22;
const DOT = 18;

type Start = { rect: Rect; rotation: number; crop?: Crop };
type Centre = { cx: number; cy: number };

const deg = (rad: number) => (rad * 180) / Math.PI;

// Screen deltas -> the element's own (unrotated) frame.
function toLocal(dx: number, dy: number, rotationDeg: number): [number, number] {
    const a = (rotationDeg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    return [dx * cos + dy * sin, -dx * sin + dy * cos];
}

// resizeRect works in the unrotated frame, which pins the opposite edge only when rotation is 0.
// For a rotated element, move the centre by the rotated centre shift so the opposite edge stays put on screen.
function keepAnchorRotated(old: Rect, next: Rect, rotationDeg: number): Rect {
    if (!rotationDeg) return next;
    const a = (rotationDeg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const dx = next.x + next.w / 2 - (old.x + old.w / 2), dy = next.y + next.h / 2 - (old.y + old.h / 2);
    const cx = old.x + old.w / 2 + dx * cos - dy * sin, cy = old.y + old.h / 2 + dx * sin + dy * cos;
    return { x: cx - next.w / 2, y: cy - next.h / 2, w: next.w, h: next.h };
}

// resizeRect clamps the moving edge to the slide, but it does so in the element's unrotated frame before
// keepAnchorRotated moves the box, so for a rotated element those clamps limit the wrong edges (the
// rotated box can still leave the slide, and an unrotated-frame edge at the slide border blocks a resize
// that would stay on the slide). For rotated elements we therefore skip the slide-edge clamps and only
// enforce MIN_SIZE, keeping the exact aspect ratio on corners. Same maths as resizeRect otherwise.
function resizeUnclamped(r: Rect, handle: Handle, dx: number, dy: number, keepAspect: boolean): Rect {
    let { x, y, w, h } = r;
    const left = handle.includes("l"), right = handle.includes("r"), top = handle.includes("t"), bottom = handle.includes("b");
    if (keepAspect && (left || right) && (top || bottom) && w > 0 && h > 0) {
        const sx = (right ? dx : -dx) / w, sy = (bottom ? dy : -dy) / h;
        const k = Math.max(1 + (Math.abs(sx) >= Math.abs(sy) ? sx : sy), MIN_SIZE / Math.min(w, h));
        const fx = left ? x + w : x, fy = top ? y + h : y;
        const nw = w * k, nh = h * k;
        return { x: left ? fx - nw : fx, y: top ? fy - nh : fy, w: nw, h: nh };
    }
    if (right) w = Math.max(MIN_SIZE, w + dx);
    if (bottom) h = Math.max(MIN_SIZE, h + dy);
    if (left) { const nx = Math.min(x + dx, x + w - MIN_SIZE); w = x + w - nx; x = nx; }
    if (top) { const ny = Math.min(y + dy, y + h - MIN_SIZE); h = y + h - ny; y = ny; }
    return { x, y, w, h };
}

type Rot = {
    centre?: Centre;
    fingerX: number; fingerY: number;
    angle0?: number;   // finger angle (about the centre) when the current pointer count began
    base: number;      // rotation shown when the current pointer count began
    shown: number;     // last rotation sent to onChange
    pointers: number;
};

const NO_GESTURES: GestureType[] = [];

// `scale` is canvas px per slide unit as laid out, including the editor's committed zoom (the editor
// re-renders the canvas at the zoomed width and leaves only a translation on screen), so finger deltas
// divided by it are slide units at any zoom.
export function ElementHandles({ el, scale, cropMode, onChange, onCommit, origin = 0, blocks = NO_GESTURES }: {
    el: SlideElement;
    scale: number;
    cropMode: boolean;
    onChange: (patch: ElementPatch) => void; // live preview
    onCommit: () => void;                    // gesture ended: push undo snapshot + save
    origin?: number;                         // px offset of the slide inside the overlay layer (SlideCanvas `pad`)
    blocks?: GestureType[];                  // outer gestures (the editor's pinch zoom) that must wait while the rotate knob is held
}) {
    const start = useRef<Start>({ rect: { x: el.x, y: el.y, w: el.w, h: el.h }, rotation: el.rotation });
    const centreRef = useRef<View>(null);
    const rot = useRef<Rot>({ fingerX: 0, fingerY: 0, base: 0, shown: 0, pointers: 1 });

    // The gestures below are memoized, so they read the live element and callbacks through refs and never
    // call a stale closure. Assigning during render is fine here: they are only read from gesture callbacks.
    const elRef = useRef(el);
    elRef.current = el;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onCommitRef = useRef(onCommit);
    onCommitRef.current = onCommit;

    const flipH = el.kind === "image" && el.flipH, flipV = el.kind === "image" && el.flipV;

    const { move, handles, rotate } = useMemo(() => {
        // Starting values are captured on begin; onUpdate reads only start.current, because onChange
        // re-renders with the live element on every move.
        const begin = () => {
            const e = elRef.current;
            start.current = { rect: { x: e.x, y: e.y, w: e.w, h: e.h }, rotation: e.rotation, crop: e.kind === "image" ? e.crop : undefined };
        };
        const change = (patch: ElementPatch) => onChangeRef.current(patch);
        // Each gesture commits exactly once: from onEnd normally, or from onFinalize when it is cancelled
        // or fails (onEnd does not run then), so a live preview never stays uncommitted.
        const track = () => {
            let open = false;
            return {
                start: () => { open = true; },
                end: () => {
                    if (!open) return;
                    open = false;
                    onCommitRef.current();
                },
            };
        };
        const u = (px: number) => px / scale;
        const imageCrop = cropMode && el.kind === "image";

        // All callbacks run on the JS thread (.runOnJS(true)) so they can use refs and plain closures.
        // Move and resize are one-finger gestures: a second finger cancels them (the preview so far is
        // committed) and leaves the two fingers to the editor's pinch zoom.
        const moveT = track();
        const move = Gesture.Pan()
            .runOnJS(true)
            .maxPointers(1)
            .onBegin(() => { moveT.start(); begin(); })
            .onUpdate((e: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
                const s = start.current;
                if (imageCrop && s.crop) {
                    const c = s.crop;
                    // Fractions of the full photo; the box shows (1 - l - r) of its width.
                    const [lx, ly] = toLocal(u(e.translationX), u(e.translationY), s.rotation);
                    let fx = (lx / s.rect.w) * (1 - c.l - c.r), fy = (ly / s.rect.h) * (1 - c.t - c.b);
                    if (flipH) fx = -fx;
                    if (flipV) fy = -fy;
                    // The photo follows the finger: dragging right shows more of the photo's left side,
                    // so the crop window moves left -> panCrop(c, -fx, -fy).
                    change({ crop: panCrop(c, -fx, -fy) });
                } else {
                    // Body move stays in screen space (x/y are unrotated slide coordinates).
                    change({ x: Math.round(s.rect.x + u(e.translationX)), y: Math.round(s.rect.y + u(e.translationY)) });
                }
            })
            .onEnd(moveT.end)
            .onFinalize(moveT.end);

        const handle = (h: Handle) => {
            const t = track();
            return Gesture.Pan()
                .runOnJS(true)
                .hitSlop(14)
                .maxPointers(1)
                .onBegin(() => { t.start(); begin(); })
                .onUpdate((e: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
                    const s = start.current;
                    const [dx, dy] = toLocal(u(e.translationX), u(e.translationY), s.rotation);
                    if (imageCrop && s.crop) {
                        change(cropFromHandle(s.rect, s.crop, s.rotation, h, dx, dy, flipH, flipV));
                    } else {
                        const rotated = s.rotation % 360 !== 0;
                        const next = (rotated ? resizeUnclamped : resizeRect)(s.rect, h, dx, dy, h.length === 2);
                        change(keepAnchorRotated(s.rect, next, s.rotation));
                    }
                })
                .onEnd(t.end)
                .onFinalize(t.end);
        };
        const handles = Object.fromEntries(HANDLES.map((h) => [h, handle(h)])) as Record<Handle, ReturnType<typeof handle>>;

        // Absolute angle of the finger about the element centre. One finger snaps to 15 degrees; with a second
        // finger down the rotation is free. Pan reports the centroid of all pointers, so whenever the pointer
        // count changes we re-base (angle0 = current angle, base = rotation on screen) to avoid a jump.
        // While the knob is held the editor's pinch waits (blocks), so the second finger rotates instead of zooming.
        // The centre is measured in window coordinates; at rest the zoomed canvas carries only a translation
        // (the zoom is committed into the layout), and measureInWindow includes transforms, so it stays exact.
        const rotT = track();
        const rotate = Gesture.Pan()
            .runOnJS(true)
            .hitSlop(14)
            .minPointers(1)
            .maxPointers(2)
            .blocksExternalGesture(...blocks)
            .onBegin((e) => {
                rotT.start();
                begin();
                const r0 = start.current.rotation;
                rot.current = { fingerX: e.absoluteX, fingerY: e.absoluteY, base: r0, shown: r0, pointers: e.numberOfPointers || 1 };
                // The centre marker is an unrotated 0x0 view at the element centre, so its window position is exact.
                centreRef.current?.measureInWindow((x, y) => {
                    const r = rot.current;
                    r.centre = { cx: x, cy: y };
                    if (r.angle0 === undefined) r.angle0 = deg(Math.atan2(r.fingerY - y, r.fingerX - x));
                });
            })
            .onUpdate((e: GestureUpdateEvent<PanGestureHandlerEventPayload>) => {
                const r = rot.current;
                if (!r.centre) return; // measurement not back yet
                const now = deg(Math.atan2(e.absoluteY - r.centre.cy, e.absoluteX - r.centre.cx));
                const pointers = e.numberOfPointers;
                if (r.angle0 === undefined || pointers !== r.pointers) {
                    r.angle0 = now;
                    r.base = r.shown;
                    r.pointers = pointers;
                }
                r.shown = rotateTo(r.base + (now - r.angle0), pointers < 2);
                change({ rotation: r.shown });
            })
            .onEnd(rotT.end)
            .onFinalize(rotT.end);

        return { move, handles, rotate };
        // el.kind and el.id stand in for "a different element"; live values come from elRef/start.current.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scale, cropMode, el.kind, flipH, flipV, el.id, blocks]);

    const W = el.w * scale, H = el.h * scale;
    const left = origin + el.x * scale, top = origin + el.y * scale;
    const color = cropMode ? ORANGE : BLUE;
    return (
        <>
            <View ref={centreRef} collapsable={false} pointerEvents="none"
                style={{ position: "absolute", left: left + W / 2, top: top + H / 2, width: 0, height: 0 }} />
            <View pointerEvents="box-none"
                style={{ position: "absolute", left, top, width: W, height: H, transform: [{ rotate: `${el.rotation}deg` }] }}>
                <GestureDetector gesture={move}>
                    <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: color, borderStyle: cropMode ? "dashed" : "solid" }} />
                </GestureDetector>
                {HANDLES.map((h) => (
                    <GestureDetector key={h} gesture={handles[h]}>
                        <View style={{ position: "absolute", left: POS[h][0] * W - DOT / 2, top: POS[h][1] * H - DOT / 2, width: DOT, height: DOT,
                            borderRadius: h.length === 2 ? DOT / 2 : 3, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: color }} />
                    </GestureDetector>
                ))}
                {/* PowerPoint cannot rotate table or chart frames, so they get no rotate knob (app matches the export). */}
                {!cropMode && el.kind !== "table" && el.kind !== "chart" && (
                    <>
                        <View pointerEvents="none" style={{ position: "absolute", left: W / 2 - 1, top: -KNOB_OFFSET + KNOB, width: 2, height: KNOB_OFFSET - KNOB, backgroundColor: BLUE }} />
                        <GestureDetector gesture={rotate}>
                            <View style={{ position: "absolute", left: W / 2 - KNOB / 2, top: -KNOB_OFFSET, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: BLUE }} />
                        </GestureDetector>
                    </>
                )}
            </View>
        </>
    );
}

// PowerPoint-style crop: the dragged edge trims the photo and the box shrinks with it, so the photo does not
// rescale. dx/dy are in the element's local frame (slide units). Only the changed sides go to applyCrop.
function cropFromHandle(rect: Rect, c: Crop, rotation: number, h: Handle, dx: number, dy: number, flipH: boolean, flipV: boolean): ElementPatch {
    const fullW = rect.w / Math.max(0.01, 1 - c.l - c.r), fullH = rect.h / Math.max(0.01, 1 - c.t - c.b);
    // With a flip, the screen-left edge shows the photo's right side.
    const leftKey = flipH ? "r" : "l", rightKey = flipH ? "l" : "r";
    const topKey = flipV ? "b" : "t", bottomKey = flipV ? "t" : "b";
    const p: Partial<Crop> = {};
    if (h.includes("l")) p[leftKey] = c[leftKey] + dx / fullW;
    if (h.includes("r")) p[rightKey] = c[rightKey] - dx / fullW;
    if (h.includes("t")) p[topKey] = c[topKey] + dy / fullH;
    if (h.includes("b")) p[bottomKey] = c[bottomKey] - dy / fullH;
    const crop = applyCrop(c, p);

    // Move the box edges by what the clamped crop actually allowed.
    let { x, y, w, h: hh } = rect;
    if (h.includes("l")) { const d = (crop[leftKey] - c[leftKey]) * fullW; x += d; w -= d; }
    if (h.includes("r")) w -= (crop[rightKey] - c[rightKey]) * fullW;
    if (h.includes("t")) { const d = (crop[topKey] - c[topKey]) * fullH; y += d; hh -= d; }
    if (h.includes("b")) hh -= (crop[bottomKey] - c[bottomKey]) * fullH;
    return { crop, ...keepAnchorRotated(rect, { x, y, w, h: hh }, rotation) };
}
