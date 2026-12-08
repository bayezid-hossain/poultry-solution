import { applyCrop, panCrop, resizeRect, rotateTo, type Crop, type ElementPatch, type Handle, type Rect, type SlideElement } from "@/lib/presentation/model";
import { useRef } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector, type PanGestureHandlerEventPayload } from "react-native-gesture-handler";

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

export function ElementHandles({ el, scale, cropMode, onChange, onCommit }: {
    el: SlideElement;
    scale: number;
    cropMode: boolean;
    onChange: (patch: ElementPatch) => void; // live preview
    onCommit: () => void;                    // gesture ended: push undo snapshot + save
}) {
    const start = useRef<Start>({ rect: { x: el.x, y: el.y, w: el.w, h: el.h }, rotation: el.rotation });
    const centreRef = useRef<View>(null);
    const rot = useRef<{ centre?: Centre; fingerX: number; fingerY: number; angle0?: number }>({ fingerX: 0, fingerY: 0 });

    // Starting values are captured here; onUpdate reads only start.current, never `el`, because onChange
    // re-renders with the live element on every move.
    const begin = () => {
        start.current = { rect: { x: el.x, y: el.y, w: el.w, h: el.h }, rotation: el.rotation, crop: el.kind === "image" ? el.crop : undefined };
    };
    const u = (px: number) => px / scale;
    const imageCrop = cropMode && el.kind === "image";
    const flipH = el.kind === "image" && el.flipH, flipV = el.kind === "image" && el.flipV;

    // All callbacks run on the JS thread (.runOnJS(true)) so they can use refs and plain closures.
    const move = Gesture.Pan()
        .runOnJS(true)
        .onBegin(begin)
        .onUpdate((e: PanGestureHandlerEventPayload) => {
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
                onChange({ crop: panCrop(c, -fx, -fy) });
            } else {
                // Body move stays in screen space (x/y are unrotated slide coordinates).
                onChange({ x: Math.round(s.rect.x + u(e.translationX)), y: Math.round(s.rect.y + u(e.translationY)) });
            }
        })
        .onEnd(onCommit);

    const handle = (h: Handle) =>
        Gesture.Pan()
            .runOnJS(true)
            .hitSlop(14)
            .onBegin(begin)
            .onUpdate((e: PanGestureHandlerEventPayload) => {
                const s = start.current;
                const [dx, dy] = toLocal(u(e.translationX), u(e.translationY), s.rotation);
                if (imageCrop && s.crop) {
                    onChange(cropFromHandle(s.rect, s.crop, s.rotation, h, dx, dy, flipH, flipV));
                } else {
                    const next = resizeRect(s.rect, h, dx, dy, h.length === 2);
                    onChange(keepAnchorRotated(s.rect, next, s.rotation));
                }
            })
            .onEnd(onCommit);

    const rotate = Gesture.Pan()
        .runOnJS(true)
        .hitSlop(14)
        .onBegin((e) => {
            begin();
            rot.current = { fingerX: e.absoluteX, fingerY: e.absoluteY };
            // The centre marker is an unrotated 0x0 view at the element centre, so its window position is exact.
            centreRef.current?.measureInWindow((x, y) => {
                rot.current.centre = { cx: x, cy: y };
                rot.current.angle0 = deg(Math.atan2(rot.current.fingerY - y, rot.current.fingerX - x));
            });
        })
        .onUpdate((e: PanGestureHandlerEventPayload) => {
            const { centre, angle0 } = rot.current;
            if (!centre || angle0 === undefined) return; // measurement not back yet
            const now = deg(Math.atan2(e.absoluteY - centre.cy, e.absoluteX - centre.cx));
            onChange({ rotation: rotateTo(start.current.rotation + (now - angle0), true) });
        })
        .onEnd(onCommit);

    const W = el.w * scale, H = el.h * scale;
    const color = cropMode ? ORANGE : BLUE;
    return (
        <>
            <View ref={centreRef} collapsable={false} pointerEvents="none"
                style={{ position: "absolute", left: el.x * scale + W / 2, top: el.y * scale + H / 2, width: 0, height: 0 }} />
            <View pointerEvents="box-none"
                style={{ position: "absolute", left: el.x * scale, top: el.y * scale, width: W, height: H, transform: [{ rotate: `${el.rotation}deg` }] }}>
                <GestureDetector gesture={move}>
                    <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: color, borderStyle: cropMode ? "dashed" : "solid" }} />
                </GestureDetector>
                {HANDLES.map((h) => (
                    <GestureDetector key={h} gesture={handle(h)}>
                        <View style={{ position: "absolute", left: POS[h][0] * W - DOT / 2, top: POS[h][1] * H - DOT / 2, width: DOT, height: DOT,
                            borderRadius: h.length === 2 ? DOT / 2 : 3, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: color }} />
                    </GestureDetector>
                ))}
                {!cropMode && (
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
