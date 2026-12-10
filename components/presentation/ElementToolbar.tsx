import { ActionSheet, ChartEditModal, TableEditModal, TextEditModal } from "@/components/presentation/EditModals";
import { applyChartData, linkedTable, seriesColor, setSeriesColor, toggleTableLink } from "@/lib/presentation/chart-link";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import {
    addElement, MIN_SIZE, newId, removeElement, rotateTo, SLIDE_H, SLIDE_W, updateElement, updateSlide,
    type ChartElement, type ChartType, type Crop, type Deck, type ElementPatch, type ImageElement, type Rect, type Slide, type SlideElement,
} from "@/lib/presentation/model";
import { importPhoto } from "@/lib/presentation/photos";
import { clearRunKey, compactRuns, runsOf, type RunKey } from "@/lib/presentation/rich-text";
import { themeSwatches, type Theme } from "@/lib/presentation/themes";
import type { LucideIcon } from "lucide-react-native";
import {
    AArrowDown, AArrowUp, AlignCenter, AlignLeft, AlignRight, BarChart3, Bold, Camera, Copy, Crop as CropIcon, Eye, EyeOff,
    FlipHorizontal2, FlipVertical2, ImageIcon, Italic, List, Lock, Palette, Pencil, Proportions, RotateCw, Rows3, SendToBack,
    BringToFront, Link2, Link2Off, Table2, Trash2, Undo2,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { toast } from "sonner-native";

const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Crop that fills `box` with the photo without stretching it (centred, like "cover").
export function coverCrop(naturalW: number, naturalH: number, box: { w: number; h: number }): Crop {
    const img = naturalW / naturalH, target = box.w / box.h;
    if (!Number.isFinite(img) || !Number.isFinite(target) || img <= 0 || target <= 0) return NO_CROP;
    if (img > target) {
        const cut = (1 - target / img) / 2;
        return { l: cut, r: cut, t: 0, b: 0 };
    }
    const cut = (1 - img / target) / 2;
    return { l: 0, r: 0, t: cut, b: cut };
}

// Largest rect with the photo's ratio that fits inside `box`, centred.
export function fitRect(naturalW: number, naturalH: number, box: Rect): Rect {
    const ratio = naturalH / naturalW;
    if (!Number.isFinite(ratio) || ratio <= 0) return box;
    let w = box.w, h = w * ratio;
    if (h > box.h) { h = box.h; w = h / ratio; }
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

export function newImageElement(p: { uri: string; naturalW: number; naturalH: number }, rect: Rect, z: number): ImageElement {
    return { id: newId(), kind: "image", uri: p.uri, naturalW: p.naturalW, naturalH: p.naturalH, crop: NO_CROP, flipH: false, flipV: false, ...rect, rotation: 0, z, style: {} };
}

// Moves one element a step up or down in the drawing order and renumbers z 0..n-1.
function reorder(slide: Slide, id: string, dir: 1 | -1): SlideElement[] {
    const sorted = [...slide.elements].sort((a, b) => a.z - b.z);
    const i = sorted.findIndex((e) => e.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sorted.length) return slide.elements;
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
    const z = new Map(sorted.map((e, k) => [e.id, k]));
    return slide.elements.map((e) => ({ ...e, z: z.get(e.id)! }));
}

export function ToolButton({ label, icon, onPress, active, disabled, destructive }: {
    label: string; icon: LucideIcon; onPress: () => void; active?: boolean; disabled?: boolean; destructive?: boolean;
}) {
    return (
        <Pressable
            accessibilityLabel={label}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!disabled, selected: !!active }}
            disabled={disabled}
            onPress={onPress}
            className={`items-center justify-center min-w-[56px] h-14 px-2 rounded-xl active:bg-accent ${active ? "bg-primary/15" : ""} ${disabled ? "opacity-35" : ""}`}
        >
            <Icon as={icon} size={20} className={destructive ? "text-destructive" : active ? "text-primary" : "text-foreground"} />
            <Text className={`text-[10px] mt-0.5 ${destructive ? "text-destructive" : "text-muted-foreground"}`} numberOfLines={1}>{label}</Text>
        </Pressable>
    );
}

const Divider = () => <View className="w-px h-8 bg-border mx-1 self-center" />;

export function ElementToolbar({ el, slide, theme, commit, cropMode, setCropMode, onSelect, onAddPhoto }: {
    el: SlideElement;
    slide: Slide;
    theme: Theme;
    commit: (fn: (d: Deck) => Deck) => void;
    cropMode: boolean;
    setCropMode: (on: boolean) => void;
    onSelect: (id: string | null) => void;
    onAddPhoto?: () => void;   // shown for photo placeholder cards (rounded rectangles)
}) {
    const [modal, setModal] = useState<null | "text" | "table" | "chart" | "replace">(null);
    const [colours, setColours] = useState(false);
    const patch = (p: ElementPatch) => commit((d) => updateElement(d, slide.id, el.id, p));
    // Changes that touch several elements of this slide (chart data + its linked table).
    const editSlide = (fn: (s: Slide) => Slide) => commit((d) => {
        const s = d.slides.find((x) => x.id === slide.id);
        return s ? updateSlide(d, slide.id, { elements: fn(s).elements }) : d;
    });
    const linkedChart = el.kind === "table" && el.linkedChartId
        ? slide.elements.find((e): e is ChartElement => e.id === el.linkedChartId && e.kind === "chart")
        : undefined;
    const dataChart = el.kind === "chart" ? el : linkedChart;   // whose data the "chart" modal edits
    const style = (s: Partial<SlideElement["style"]>) => patch({ style: { ...el.style, ...s } });
    // Whole-box bold / italic / colour also removes that override from single words, so the change shows everywhere.
    const boxStyle = (s: Partial<SlideElement["style"]>, key: RunKey) => {
        if (el.kind !== "text" || !el.runs) return style(s);
        patch({ style: { ...el.style, ...s }, runs: compactRuns(clearRunKey(runsOf(el), key)) });
    };

    const common = (
        <>
            <ToolButton label="Copy" icon={Copy} onPress={() => {
                const copy = { ...JSON.parse(JSON.stringify(el)), id: newId(), x: Math.min(el.x + 24, SLIDE_W - el.w), y: Math.min(el.y + 24, SLIDE_H - el.h), z: Math.max(...slide.elements.map((e) => e.z)) + 1, locked: false } as SlideElement;
                commit((d) => addElement(d, slide.id, copy));
                onSelect(copy.id);
            }} />
            <ToolButton label="Forward" icon={BringToFront} onPress={() => commit((d) => updateSlide(d, slide.id, { elements: reorder(slide, el.id, 1) }))} />
            <ToolButton label="Back" icon={SendToBack} onPress={() => commit((d) => updateSlide(d, slide.id, { elements: reorder(slide, el.id, -1) }))} />
            <ToolButton label="Lock" icon={Lock} onPress={() => {
                patch({ locked: true });
                onSelect(null);
                toast("Locked. Use \"Unlock all\" in the menu to edit it again.");
            }} />
            <ToolButton label="Delete" icon={Trash2} destructive onPress={() => {
                commit((d) => removeElement(d, slide.id, el.id));
                onSelect(null);
            }} />
        </>
    );

    let tools: React.ReactNode = null;
    if (el.kind === "text") {
        const size = el.style.fontSize ?? 18;
        const align = el.style.align ?? "left";
        const nextAlign = align === "left" ? "center" : align === "center" ? "right" : "left";
        tools = (
            <>
                <ToolButton label="Edit" icon={Pencil} onPress={() => setModal("text")} />
                <ToolButton label="Smaller" icon={AArrowDown} disabled={size <= 8} onPress={() => style({ fontSize: clamp(size - 2, 8, 96) })} />
                <ToolButton label="Larger" icon={AArrowUp} disabled={size >= 96} onPress={() => style({ fontSize: clamp(size + 2, 8, 96) })} />
                <ToolButton label="Bold" icon={Bold} active={!!el.style.bold} onPress={() => boxStyle({ bold: !el.style.bold }, "b")} />
                <ToolButton label="Italic" icon={Italic} active={!!el.style.italic} onPress={() => boxStyle({ italic: !el.style.italic }, "i")} />
                <ToolButton label="Align" icon={align === "left" ? AlignLeft : align === "center" ? AlignCenter : AlignRight} onPress={() => style({ align: nextAlign })} />
                <ToolButton label="Colour" icon={Palette} active={colours} onPress={() => setColours(!colours)} />
                <ToolButton label="Bullets" icon={List} active={!!el.style.bullets} onPress={() => style({ bullets: !el.style.bullets })} />
            </>
        );
    } else if (el.kind === "image") {
        const visW = el.naturalW * (1 - el.crop.l - el.crop.r), visH = el.naturalH * (1 - el.crop.t - el.crop.b);
        const originalRatio = () => {
            const ratio = visH / visW;
            if (!Number.isFinite(ratio) || ratio <= 0) return;
            let w = el.w, h = w * ratio;
            const room = SLIDE_H - el.y;
            if (h > room) { h = Math.max(MIN_SIZE, room); w = h / ratio; }
            patch({ w, h });
        };
        tools = (
            <>
                <ToolButton label="Replace" icon={ImageIcon} onPress={() => setModal("replace")} />
                <ToolButton label={cropMode ? "Done" : "Crop"} icon={CropIcon} active={cropMode} onPress={() => setCropMode(!cropMode)} />
                <ToolButton label="Rotate" icon={RotateCw} onPress={() => patch({ rotation: rotateTo(el.rotation + 90, false) })} />
                <ToolButton label="Flip H" icon={FlipHorizontal2} active={el.flipH} onPress={() => patch({ flipH: !el.flipH })} />
                <ToolButton label="Flip V" icon={FlipVertical2} active={el.flipV} onPress={() => patch({ flipV: !el.flipV })} />
                <ToolButton label="No crop" icon={Undo2} onPress={() => patch({ crop: NO_CROP })} />
                <ToolButton label="Ratio" icon={Proportions} onPress={originalRatio} />
            </>
        );
    } else if (el.kind === "table" && linkedChart) {
        // A linked table mirrors its chart: edit the chart's data instead, or unlink to edit freely.
        tools = (
            <>
                <ToolButton label="Chart data" icon={Pencil} onPress={() => setModal("chart")} />
                <ToolButton label="Unlink" icon={Link2Off} onPress={() => patch({ linkedChartId: undefined })} />
            </>
        );
    } else if (el.kind === "table") {
        const cols = Math.max(1, ...el.rows.map((r) => r.length));
        tools = (
            <>
                <ToolButton label="Edit" icon={Table2} onPress={() => setModal("table")} />
                <ToolButton label="+ Row" icon={Rows3} onPress={() => patch({ rows: [...el.rows, Array(cols).fill("")] })} />
                <ToolButton label="+ Col" icon={Table2} onPress={() => patch({ rows: el.rows.map((r) => [...r, ...Array(cols - r.length).fill(""), ""]) })} />
                <ToolButton label="Header" icon={el.headerRow ? Eye : EyeOff} active={el.headerRow} onPress={() => patch({ headerRow: !el.headerRow })} />
            </>
        );
    } else if (el.kind === "shape") {
        tools = (
            <>
                {el.shape === "roundRect" && onAddPhoto && <ToolButton label="Photo" icon={ImageIcon} onPress={onAddPhoto} />}
                <ToolButton label="Fill" icon={Palette} active={colours} onPress={() => setColours(!colours)} />
            </>
        );
    } else if (el.kind === "chart") {
        const types: ChartType[] = ["bar", "barTarget", "line"];
        const names: Record<ChartType, string> = { bar: "Bars", barTarget: "Bar+line", line: "Line" };
        const next = types[(types.indexOf(el.chartType) + 1) % types.length];
        tools = (
            <>
                <ToolButton label="Data" icon={Pencil} onPress={() => setModal("chart")} />
                <ToolButton label={names[el.chartType]} icon={BarChart3} onPress={() => patch({ chartType: next })} />
                <ToolButton label="Values" icon={el.showValues ? Eye : EyeOff} active={el.showValues} onPress={() => patch({ showValues: !el.showValues })} />
                <ToolButton label="Colours" icon={Palette} active={colours} onPress={() => setColours(!colours)} />
                <ToolButton label={linkedTable(slide, el.id) ? "Unlink table" : "Link table"} icon={linkedTable(slide, el.id) ? Link2Off : Link2}
                    onPress={() => editSlide((s) => toggleTableLink(s, el.id, theme))} />
            </>
        );
    }

    const swatches = themeSwatches(theme);
    const slideBg = slide.type === "title" || slide.type === "section" ? theme.titleBackground : theme.background;

    return (
        <View>
            {(el.kind === "text" || el.kind === "shape") && colours && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 10, paddingVertical: 6 }}>
                    {swatches.map((c) => {
                        const current = ((el.kind === "shape" ? el.style.fill : el.style.color) ?? "").toUpperCase() === c;
                        return (
                            <Pressable key={c} accessibilityLabel={`Colour ${c}`} accessibilityRole="button" onPress={() => (el.kind === "shape" ? style({ fill: c }) : boxStyle({ color: c }, "c"))}
                                style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: current ? 3 : 1, borderColor: current ? "#3B82F6" : "#9CA3AF" }} />
                        );
                    })}
                </ScrollView>
            )}
            {el.kind === "chart" && colours && el.series.map((s, i) => {
                const current = seriesColor(el, i, theme.chartColors).toUpperCase();
                return (
                    <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingVertical: 4, alignItems: "center" }}>
                        <Text numberOfLines={1} className="text-xs font-semibold w-20">{s.name || `Series ${i + 1}`}</Text>
                        {swatches.map((c) => (
                            <Pressable key={c} accessibilityLabel={`${s.name} colour ${c}`} accessibilityRole="button"
                                onPress={() => commit((d) => updateElement(d, slide.id, el.id, { seriesColors: setSeriesColor(el, i, c).seriesColors }))}
                                style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: current === c ? 3 : 1, borderColor: current === c ? "#3B82F6" : "#9CA3AF" }} />
                        ))}
                    </ScrollView>
                );
            })}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 8, alignItems: "center" }}>
                {tools}
                {tools ? <Divider /> : null}
                {common}
            </ScrollView>

            {el.kind === "text" && (
                <TextEditModal open={modal === "text"} text={el.text} runs={el.runs} swatches={swatches} background={el.style.fill ?? slideBg}
                    base={{ bold: !!el.style.bold, italic: !!el.style.italic, color: el.style.color ?? theme.bodyColor }}
                    onCancel={() => setModal(null)} onSave={(v) => { setModal(null); patch({ text: v.text, runs: v.runs }); }} />
            )}
            {el.kind === "table" && (
                <TableEditModal open={modal === "table"} initial={el.rows} headerRow={el.headerRow} onCancel={() => setModal(null)} onSave={(rows) => { setModal(null); patch({ rows }); }} />
            )}
            {dataChart && (
                <ChartEditModal open={modal === "chart"} categories={dataChart.categories} series={dataChart.series} onCancel={() => setModal(null)}
                    onSave={(data) => { setModal(null); editSlide((s) => applyChartData(s, dataChart.id, data)); }} />
            )}
            {el.kind === "image" && (
                <ActionSheet open={modal === "replace"} title="Replace photo" onClose={() => setModal(null)} actions={[
                    { label: "Choose from gallery", icon: ImageIcon, onPress: () => replaceImage(el, "library", patch) },
                    { label: "Take a photo", icon: Camera, onPress: () => replaceImage(el, "camera", patch) },
                ]} />
            )}
        </View>
    );
}

// Keeps the box where it is and crops the new photo to fill it without stretching.
async function replaceImage(el: ImageElement, source: "library" | "camera", patch: (p: ElementPatch) => void) {
    try {
        const p = await importPhoto(source);
        if (!p) return;
        patch({ uri: p.uri, naturalW: p.naturalW, naturalH: p.naturalH, crop: coverCrop(p.naturalW, p.naturalH, el), flipH: false, flipV: false });
    } catch (e: any) {
        toast.error(e?.message ?? "Could not add the photo");
    }
}
