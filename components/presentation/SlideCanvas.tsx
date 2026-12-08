import { ChartView } from "@/components/presentation/ChartView";
import { LOGO_URI } from "@/lib/presentation/layouts";
import { SLIDE_H, SLIDE_W, type Slide, type SlideElement } from "@/lib/presentation/model";
import type { Theme } from "@/lib/presentation/themes";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

const LOGO = require("@/assets/presentation/new-hope-logo.png");
const PT_TO_UNITS = SLIDE_H / 540; // 540 pt per slide height

// `pad` (px, default 0) surrounds the slide with that much empty space inside the outer container
// (outer size = slide + 2 * pad, slide at (pad, pad)). Android hit-tests a touch against every ancestor's
// bounds, so handles and the rotate knob drawn outside the slide only receive touches when the overlay's
// parent is this padded area. The overlay layer therefore covers the whole padded container, and
// renderOverlay gets `origin` (= pad): the overlay must draw at origin + slide px (ElementHandles' `origin`).
// The editor should pass pad ~= 48 (the rotate knob sits 40 px above the box); thumbnails keep 0.
export function SlideCanvas({ slide, theme, width, selectedId, onSelect, renderOverlay, pad = 0 }: {
    slide: Slide;
    theme: Theme;
    width: number;
    selectedId?: string | null;
    onSelect?: (id: string | null) => void;
    renderOverlay?: (el: SlideElement, scale: number, origin: number) => ReactNode;
    pad?: number;
}) {
    const scale = width / SLIDE_W;
    const height = SLIDE_H * scale;
    const bg = slide.type === "title" || slide.type === "section" ? theme.titleBackground : theme.background;
    const selected = selectedId && renderOverlay ? slide.elements.find((e) => e.id === selectedId) : undefined;
    return (
        <View style={{ width: width + 2 * pad, height: height + 2 * pad, padding: pad }}>
            <View style={{ width, height }}>
                <Pressable disabled={!onSelect} onPress={() => onSelect?.(null)} style={{ width, height, backgroundColor: bg, overflow: "hidden" }}>
                    {[...slide.elements].sort((a, b) => a.z - b.z).map((el) => (
                        <Pressable key={el.id} disabled={!onSelect || el.locked} onPress={() => onSelect?.(el.id)}
                            style={{ position: "absolute", left: el.x * scale, top: el.y * scale, width: el.w * scale, height: el.h * scale, transform: [{ rotate: `${el.rotation}deg` }] }}>
                            <ElementBody el={el} theme={theme} scale={scale} />
                        </Pressable>
                    ))}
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
}

function ElementBody({ el, theme, scale }: { el: SlideElement; theme: Theme; scale: number }) {
    const px = (pt?: number) => (pt ?? 18) * PT_TO_UNITS * scale;
    switch (el.kind) {
        case "text":
            return (
                <View style={{ flex: 1, backgroundColor: el.style.fill, borderRadius: (el.style.radius ?? 0) * scale, padding: 6 * scale }}>
                    <Text style={{ fontSize: px(el.style.fontSize), fontWeight: el.style.bold ? "700" : "400", fontStyle: el.style.italic ? "italic" : "normal", color: el.style.color ?? theme.bodyColor, textAlign: el.style.align ?? "left" }}>
                        {el.style.bullets ? el.text.split("\n").map((l) => `• ${l}`).join("\n") : el.text}
                    </Text>
                </View>
            );
        case "image": {
            const visW = Math.max(0.01, 1 - el.crop.l - el.crop.r), visH = Math.max(0.01, 1 - el.crop.t - el.crop.b);
            const fullW = (el.w * scale) / visW, fullH = (el.h * scale) / visH;
            // Crop is in the photo's own coordinates; the flip mirrors the cropped box (as PowerPoint does),
            // so it goes on the clipping view, not on the image.
            return (
                <View style={{ flex: 1, overflow: "hidden", transform: [{ scaleX: el.flipH ? -1 : 1 }, { scaleY: el.flipV ? -1 : 1 }] }}>
                    <Image source={el.uri === LOGO_URI ? LOGO : { uri: el.uri }} contentFit="fill"
                        style={{ position: "absolute", width: fullW, height: fullH, left: -el.crop.l * fullW, top: -el.crop.t * fullH }} />
                </View>
            );
        }
        case "shape":
            if (el.shape === "line") {
                const color = el.style.borderColor ?? el.style.fill ?? theme.accent;
                return <View style={{ flex: 1, justifyContent: "center" }}><View style={{ height: Math.max(1, 2 * scale), backgroundColor: color }} /></View>;
            }
            return (
                <View style={{ flex: 1, backgroundColor: el.style.fill, borderRadius: el.shape === "ellipse" ? 9999 : (el.style.radius ?? 0) * scale,
                    borderWidth: el.style.borderColor ? 1 : 0, borderColor: el.style.borderColor }} />
            );
        case "table":
            return (
                <View style={{ flex: 1 }}>
                    {el.rows.map((r, i) => {
                        const header = i === 0 && el.headerRow;
                        return (
                            <View key={i} style={{ flexDirection: "row", flex: 1, backgroundColor: header ? theme.tableHeaderFill : i % 2 === 0 ? theme.tableStripe : "#FFFFFF" }}>
                                {r.map((c, j) => (
                                    <Text key={j} numberOfLines={2}
                                        style={{ flex: 1, textAlign: "center", textAlignVertical: "center", fontSize: px(el.style.fontSize ?? 12), fontWeight: header ? "700" : "400",
                                            color: header ? theme.tableHeaderColor : theme.bodyColor, borderWidth: 0.5, borderColor: "#D7E0D9", paddingHorizontal: 2 * scale }}>
                                        {c}
                                    </Text>
                                ))}
                            </View>
                        );
                    })}
                </View>
            );
        case "chart":
            return <ChartView el={el} theme={theme} width={el.w * scale} height={el.h * scale} scale={scale} />;
    }
}
