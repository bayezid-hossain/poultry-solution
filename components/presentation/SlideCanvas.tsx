import { AnimatedReveal, type RevealState } from "@/components/presentation/AnimatedReveal";
import { ChartView } from "@/components/presentation/ChartView";
import { ICON_PATHS } from "@/lib/presentation/infographic-icons";
import { isIconName } from "@/lib/presentation/infographic-layouts";
import { STD_ASSET_MODULES } from "@/lib/presentation/asset-modules";
import { LOGO_URI } from "@/lib/presentation/layouts";
import type { StdAsset } from "@/lib/presentation/std-assets";
import { SLIDE_H, SLIDE_W, slideBackground, type Slide, type SlideElement, type TableElement, type TextElement, type TextRun } from "@/lib/presentation/model";
import { mergesOf, visibleCells } from "@/lib/presentation/table-merge";
import { tableLook } from "@/lib/presentation/table-look";
import { runsOf, splitRunLines } from "@/lib/presentation/rich-text";
import type { Theme } from "@/lib/presentation/themes";
import { Image } from "expo-image";
import { memo, useMemo, type ReactNode } from "react";
import { Pressable, Text, View, type TextStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

const LOGO = require("@/assets/presentation/new-hope-logo.png");
const PT_TO_UNITS = SLIDE_H / 540; // 540 pt per slide height

type SlideCanvasProps = {
    slide: Slide;
    theme: Theme;
    width: number;
    selectedId?: string | null;
    onSelect?: (id: string | null) => void;
    renderOverlay?: (el: SlideElement, scale: number, origin: number) => ReactNode;
    pad?: number;
    thumbnail?: boolean;
    showAnimationOrder?: boolean;                  // editor: a small click-number badge on animated elements
    reveal?: { groups: Map<string, number>; played: number; animate: boolean };   // presenter: entrance animations
};

// `pad` (px, default 0) surrounds the slide with that much empty space inside the outer container
// (outer size = slide + 2 * pad, slide at (pad, pad)). Android hit-tests a touch against every ancestor's
// bounds, so handles and the rotate knob drawn outside the slide only receive touches when the overlay's
// parent is this padded area. The overlay layer therefore covers the whole padded container, and
// renderOverlay gets `origin` (= pad): the overlay must draw at origin + slide px (ElementHandles' `origin`).
// The editor should pass pad ~= 48 (the rotate knob sits 40 px above the box); thumbnails keep 0.
// `thumbnail`: small, static rendering (sorter) - photos may be decoded at view size.
//
// Memoized with a shallow prop comparison: model updates are immutable, so an unchanged slide keeps its
// identity. Callers must pass stable onSelect / renderOverlay callbacks (useCallback) for this to help.
// Each element is memoized on its own object too, so moving one element re-renders only that element.
// `reveal` (presenter): elements in click group g (reveal.groups) show once `played` > g; the group just played
// (g = played - 1) animates in when `animate` is set (a forward click), otherwise everything snaps.
export const SlideCanvas = memo(function SlideCanvas({ slide, theme, width, selectedId, onSelect, renderOverlay, pad = 0, thumbnail = false, showAnimationOrder, reveal }: SlideCanvasProps) {
    const scale = width / SLIDE_W;
    const height = SLIDE_H * scale;
    const bg = slideBackground(slide, theme);
    const selected = selectedId && renderOverlay ? slide.elements.find((e) => e.id === selectedId) : undefined;
    const sorted = useMemo(() => [...slide.elements].sort((a, b) => a.z - b.z), [slide.elements]);
    return (
        <View style={{ width: width + 2 * pad, height: height + 2 * pad, padding: pad }}>
            <View style={{ width, height }}>
                <Pressable disabled={!onSelect} onPress={() => onSelect?.(null)} style={{ width, height, backgroundColor: bg, overflow: "hidden" }}>
                    {sorted.map((el) => {
                        const g = reveal?.groups.get(el.id);
                        const state: RevealState | undefined = g == null || !reveal ? undefined
                            : g >= reveal.played ? "hidden" : reveal.animate && g === reveal.played - 1 ? "enter" : "shown";
                        return <ElementItem key={el.id} el={el} theme={theme} scale={scale} onSelect={onSelect} thumbnail={thumbnail} badge={showAnimationOrder} reveal={state} />;
                    })}
                </Pressable>
            </View>
            {/* The overlay sits outside the clipped slide so handles on the slide edge are not cut off. */}
            {selected && (
                <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: width + 2 * pad, height: height + 2 * pad }}>
                    {renderOverlay?.(selected, scale, pad)}
                </View>
            )}
        </View>
    );
});

const ElementItem = memo(function ElementItem({ el, theme, scale, onSelect, thumbnail, badge, reveal }: {
    el: SlideElement; theme: Theme; scale: number; onSelect?: (id: string | null) => void; thumbnail: boolean; badge?: boolean; reveal?: RevealState;
}) {
    const body = <ElementBody el={el} theme={theme} scale={scale} thumbnail={thumbnail} />;
    // fly in starts just off the slide on the chosen side
    const from = el.animation?.effect === "flyIn" ? {
        x: el.animation.direction === "left" ? -(el.x + el.w) * scale : el.animation.direction === "right" ? (SLIDE_W - el.x) * scale : 0,
        y: el.animation.direction === "up" ? -(el.y + el.h) * scale : el.animation.direction === "down" || !el.animation.direction ? (SLIDE_H - el.y) * scale : 0,
    } : { x: 0, y: 0 };
    return (
        <Pressable disabled={!onSelect || el.locked} onPress={() => onSelect?.(el.id)}
            style={{ position: "absolute", left: el.x * scale, top: el.y * scale, width: el.w * scale, height: el.h * scale, transform: [{ rotate: `${el.rotation}deg` }] }}>
            {reveal && el.animation ? <AnimatedReveal state={reveal} animation={el.animation} from={from}>{body}</AnimatedReveal> : body}
            {badge && el.animation && (
                <View pointerEvents="none" accessibilityLabel={`Animation, click ${el.animation.order}`}
                    style={{ position: "absolute", left: -2, top: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: "#F59E0B", borderWidth: 1, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ color: "#111827", fontSize: 11, fontWeight: "700", lineHeight: 13 }}>{el.animation.order}</Text>
                </View>
            )}
        </Pressable>
    );
});

// Formatted words as nested Text: the parent Text carries the element style, each run only its overrides.
// Lines are split at line breaks so bullets can start each one.
function RichRuns({ el }: { el: TextElement }) {
    const lines = splitRunLines(runsOf(el));
    const nodes: ReactNode[] = [];
    lines.forEach((line, li) => {
        if (li > 0) nodes.push("\n");
        if (el.style.bullets) nodes.push("• ");
        line.forEach((r, k) => {
            if (r.b === undefined && r.i === undefined && r.u === undefined && r.c === undefined) nodes.push(r.t);
            else nodes.push(<Text key={`${li}-${k}`} style={runStyle(r)}>{r.t}</Text>);
        });
    });
    return <>{nodes}</>;
}

export function runStyle(r: TextRun): TextStyle {
    const s: TextStyle = {};
    if (r.b !== undefined) s.fontWeight = r.b ? "700" : "400";
    if (r.i !== undefined) s.fontStyle = r.i ? "italic" : "normal";
    if (r.u) s.textDecorationLine = "underline";
    if (r.c) s.color = r.c;
    return s;
}

// An infographic icon: lucide's stroked paths on a 24 x 24 grid, scaled to the box (the export draws the same paths).
function IconGlyph({ name, color }: { name?: string; color: string }) {
    const paths = ICON_PATHS[isIconName(name) ? name : "lightbulb"];
    return (
        <Svg width="100%" height="100%" viewBox="0 0 24 24" preserveAspectRatio="none">
            {paths.map((d, i) => <Path key={i} d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />)}
        </Svg>
    );
}

const ElementBody = memo(function ElementBody({ el, theme, scale, thumbnail }: { el: SlideElement; theme: Theme; scale: number; thumbnail: boolean }) {
    const px = (pt?: number) => (pt ?? 18) * PT_TO_UNITS * scale;
    switch (el.kind) {
        case "text":
            return (
                // Filled text (cards, pills) is centred vertically, as in PowerPoint.
                <View style={{ flex: 1, backgroundColor: el.style.fill, borderRadius: (el.style.radius ?? 0) * scale, padding: 6 * scale, justifyContent: el.style.fill ? "center" : "flex-start" }}>
                    <Text style={{ fontSize: px(el.style.fontSize), fontWeight: el.style.bold ? "700" : "400", fontStyle: el.style.italic ? "italic" : "normal", color: el.style.color ?? theme.bodyColor, textAlign: el.style.align ?? "left" }}>
                        {el.runs?.length ? <RichRuns el={el} /> : el.style.bullets ? el.text.split("\n").map((l) => `• ${l}`).join("\n") : el.text}
                    </Text>
                </View>
            );
        case "image": {
            const visW = Math.max(0.01, 1 - el.crop.l - el.crop.r), visH = Math.max(0.01, 1 - el.crop.t - el.crop.b);
            const fullW = (el.w * scale) / visW, fullH = (el.h * scale) / visH;
            // Crop is in the photo's own coordinates; the flip mirrors the cropped box (as PowerPoint does),
            // so it goes on the clipping view, not on the image.
            // expo-image never downscales with contentFit "fill" (it decodes the whole photo). In a thumbnail whose box
            // has the photo's own aspect ratio, "cover" draws the same picture and lets it decode at view size.
            // The editor keeps "fill": a downscaled image would be decoded again on every resize step.
            const sameRatio = el.naturalW > 0 && el.naturalH > 0 && Math.abs((fullW / fullH) / (el.naturalW / el.naturalH) - 1) < 0.02;
            return (
                <View style={{ flex: 1, overflow: "hidden", transform: [{ scaleX: el.flipH ? -1 : 1 }, { scaleY: el.flipV ? -1 : 1 }] }}>
                    <Image source={el.uri === LOGO_URI ? LOGO : STD_ASSET_MODULES[el.uri as StdAsset] ?? { uri: el.uri }} contentFit={thumbnail && sameRatio ? "cover" : "fill"}
                        recyclingKey={el.id} cachePolicy={thumbnail ? "memory-disk" : undefined}
                        style={{ position: "absolute", width: fullW, height: fullH, left: -el.crop.l * fullW, top: -el.crop.t * fullH }} />
                </View>
            );
        }
        case "shape":
            if (el.shape === "icon") return <IconGlyph name={el.icon} color={el.style.color ?? theme.accent} />;
            if (el.shape === "line") {
                const color = el.style.borderColor ?? el.style.fill ?? theme.accent;
                return <View style={{ flex: 1, justifyContent: "center" }}><View style={{ height: Math.max(1, 2 * scale), backgroundColor: color }} /></View>;
            }
            return (
                <View style={{ flex: 1, backgroundColor: el.style.fill, borderRadius: el.shape === "ellipse" ? 9999 : (el.style.radius ?? 0) * scale,
                    borderWidth: el.style.borderColor ? 1 : 0, borderColor: el.style.borderColor }} />
            );
        case "table":
            return <TableBody el={el} theme={theme} scale={scale} />;
        case "chart":
            return <ChartView el={el} theme={theme} width={el.w * scale} height={el.h * scale} scale={scale} />;
    }
});

// Cells laid out absolutely: a merged cell (table-merge.ts) is one box over the rows and columns it spans, text
// centred both ways. The layout is recomputed only when the rows or merges change, not on a move or resize.
const TableBody = memo(function TableBody({ el, theme, scale }: { el: TableElement; theme: Theme; scale: number }) {
    const layout = useMemo(() => {
        const nRows = Math.max(1, el.rows.length), nCols = Math.max(1, ...el.rows.map((r) => r.length));
        return { nRows, nCols, cells: visibleCells(el.rows.length, nCols, mergesOf(el)) };
    }, [el.rows, el.merges]); // eslint-disable-line react-hooks/exhaustive-deps
    // Beautify's "styled" look (table-look.ts): per-cell colours, horizontal rules only.
    const look = useMemo(() => (el.look ? tableLook(el, theme) : null), [el.look, el.better, el.rows, el.merges, el.headerRow, el.linkedChartId, theme]); // eslint-disable-line react-hooks/exhaustive-deps
    const cw = (el.w * scale) / layout.nCols, rh = (el.h * scale) / layout.nRows;
    const fontSize = (el.style.fontSize ?? 12) * PT_TO_UNITS * scale;
    return (
        <View style={{ flex: 1 }}>
            {layout.cells.map((c) => {
                const header = c.r === 0 && el.headerRow;
                const lk = look?.get(`${c.r},${c.c}`);
                return (
                    <View key={`${c.r}-${c.c}`}
                        style={{ position: "absolute", left: c.c * cw, top: c.r * rh, width: c.colSpan * cw, height: c.rowSpan * rh, justifyContent: "center",
                            backgroundColor: lk ? lk.fill : header ? theme.tableHeaderFill : c.r % 2 === 0 ? theme.tableStripe : theme.tableRow,
                            ...(lk ? { borderBottomWidth: 0.5, borderColor: theme.tableBorder, borderTopWidth: lk.ruleTop ? Math.max(1, 1.5 * scale) : 0, borderTopColor: lk.ruleTop?.color } : { borderWidth: 0.5, borderColor: theme.tableBorder }),
                            paddingHorizontal: (lk?.align === "left" ? 8 : 2) * scale }}>
                        <Text numberOfLines={2 * c.rowSpan}
                            style={{ textAlign: lk?.align ?? "center", fontSize, fontWeight: (lk ? lk.bold : header) ? "700" : "400", color: lk ? lk.color : header ? theme.tableHeaderColor : theme.bodyColor }}>
                            {el.rows[c.r]?.[c.c] ?? ""}
                        </Text>
                    </View>
                );
            })}
        </View>
    );
});
