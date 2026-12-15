import { useAiFlow } from "@/components/presentation/AiFlow";
import { elementJob } from "@/components/presentation/ai-jobs";
import { ActionSheet, ChartEditModal, TableEditModal, TextEditModal } from "@/components/presentation/EditModals";
import { applyChartData, applyTableEdit, chartFromTable, linkedTable, seriesColor, setSeriesColor, toggleTableLink, unlinkTable } from "@/lib/presentation/chart-link";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import {
    addElement, MIN_SIZE, newId, removeElement, rotateTo, SLIDE_H, SLIDE_W, slideBackground, updateElement, updateSlide,
    type ChartElement, type ChartType, type Deck, type ElementPatch, type ImageElement, type Slide, type SlideElement,
} from "@/lib/presentation/model";
import { coverCrop, fitRect, newImageElement, NO_CROP } from "@/lib/presentation/images";
import { importPhoto } from "@/lib/presentation/photos";
import { clearRunKey, compactRuns, runsOf, type RunKey } from "@/lib/presentation/rich-text";
import { ColourSwatches } from "@/components/presentation/ColourSwatches";
import { pickColor, themeSwatches, type Theme } from "@/lib/presentation/themes";
import { DIRECTION_NAMES, DIRECTIONS, EFFECT_NAMES, EFFECTS, moveAnimation, setAnimation } from "@/lib/presentation/animation";
import type { LucideIcon } from "lucide-react-native";
import {
    AArrowDown, AArrowUp, AlignCenter, AlignLeft, AlignRight, BarChart3, Bold, Camera, Copy, Crop as CropIcon, Eye, EyeOff,
    FlipHorizontal2, FlipVertical2, ImageIcon, Italic, List, Lock, Palette, Pencil, Proportions, RotateCw, Rows3, SendToBack,
    BringToFront, Link2, Link2Off, Sparkles, Table2, Trash2, Undo2, WandSparkles,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { toast } from "sonner-native";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Photo geometry lives in lib/presentation/images.ts; re-exported for existing imports.
export { coverCrop, fitRect, newImageElement };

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

// A small pill choice (animation effect, direction, order).
function Chip({ label, active, disabled, onPress }: { label: string; active?: boolean; disabled?: boolean; onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active, disabled: !!disabled }} disabled={disabled} onPress={onPress}
            className={`h-9 px-3 rounded-full border items-center justify-center active:opacity-70 ${active ? "bg-primary border-primary" : "border-border bg-background"} ${disabled ? "opacity-35" : ""}`}>
            <Text className={`text-xs font-bold ${active ? "text-primary-foreground" : "text-foreground"}`}>{label}</Text>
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
    const [animate, setAnimate] = useState(false);
    const ai = useAiFlow();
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
    // A colour picked from the swatches is the officer's own: it stays when the deck's theme changes.
    const setColour = (prop: "color" | "fill", c: string) => {
        const s = pickColor(el, prop, c, theme, slide);
        if (prop === "color") boxStyle(s, "c");
        else patch({ style: s });
    };

    const common = (
        <>
            <ToolButton label="Animate" icon={WandSparkles} active={animate || !!el.animation} onPress={() => { setAnimate(!animate); setColours(false); }} />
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

    // An infographic icon is coloured by its line colour (style.color), not a fill.
    const isIcon = el.kind === "shape" && el.shape === "icon";
    const colourProp: "color" | "fill" = el.kind === "shape" && !isIcon ? "fill" : "color";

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
                <ToolButton label="Colour" icon={Palette} active={colours} onPress={() => { setColours(!colours); setAnimate(false); }} />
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
    } else if (el.kind === "table" && linkedChart && el.chartMap) {
        // Linked cell by cell (an imported table in its own layout): edit the table itself, the chart follows.
        tools = (
            <>
                <ToolButton label="Edit" icon={Table2} onPress={() => setModal("table")} />
                <ToolButton label="Chart data" icon={Pencil} onPress={() => setModal("chart")} />
                <ToolButton label="Unlink" icon={Link2Off} onPress={() => editSlide((s) => ({ ...s, elements: s.elements.map((e) => (e.id === el.id && e.kind === "table" ? unlinkTable(e) : e)) }))} />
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
                <ToolButton label="Make chart" icon={BarChart3} onPress={() => {
                    // A chart of this table's numbers, linked to it (one undo step).
                    const made = chartFromTable(slide, el.id);
                    if (!made) { toast("This table has no numbers to chart."); return; }
                    editSlide(() => made.slide);
                    onSelect(made.chartId);
                    toast(made.replaced ? "Chart made from the table and linked to it. It replaces the drawn chart." : "Chart made from the table and linked to it.");
                }} />
            </>
        );
    } else if (el.kind === "shape") {
        tools = (
            <>
                {el.shape === "roundRect" && onAddPhoto && <ToolButton label="Photo" icon={ImageIcon} onPress={onAddPhoto} />}
                <ToolButton label={isIcon ? "Colour" : "Fill"} icon={Palette} active={colours} onPress={() => { setColours(!colours); setAnimate(false); }} />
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
                <ToolButton label="Colours" icon={Palette} active={colours} onPress={() => { setColours(!colours); setAnimate(false); }} />
                <ToolButton label={linkedTable(slide, el.id) ? "Unlink table" : "Link table"} icon={linkedTable(slide, el.id) ? Link2Off : Link2}
                    onPress={() => editSlide((s) => toggleTableLink(s, el.id, theme))} />
            </>
        );
    }

    // ✨ AI for this element (text, unlinked table, chart, photo card or image); the answer is applied in one commit.
    const aiTool = (el.kind === "text" || (el.kind === "table" && !el.linkedChartId) || el.kind === "chart" || el.kind === "image"
        || (el.kind === "shape" && el.shape === "roundRect"))
        ? <ToolButton label="AI" icon={Sparkles} onPress={() => {
            const job = elementJob({ utils: ai.utils, el, slide, theme, commit });
            if (job) ai.start(job);
        }} />
        : null;

    const swatches = themeSwatches(theme);
    const slideBg = slideBackground(slide, theme);

    const anim = el.animation;
    const clicks = Math.max(0, ...slide.elements.map((e) => e.animation?.order ?? 0));
    return (
        <View>
            {animate && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingVertical: 6, alignItems: "center" }}>
                    <Chip label="None" active={!anim} onPress={() => editSlide((s) => setAnimation(s, el.id, null))} />
                    {EFFECTS.map((e) => (
                        <Chip key={e} label={EFFECT_NAMES[e]} active={anim?.effect === e} onPress={() => editSlide((s) => setAnimation(s, el.id, e))} />
                    ))}
                    {anim?.effect === "flyIn" && <View className="w-px h-6 bg-border mx-1" />}
                    {anim?.effect === "flyIn" && DIRECTIONS.map((d) => (
                        <Chip key={d} label={DIRECTION_NAMES[d]} active={(anim.direction ?? "down") === d} onPress={() => editSlide((s) => setAnimation(s, el.id, "flyIn", d))} />
                    ))}
                    {anim && <View className="w-px h-6 bg-border mx-1" />}
                    {anim && <Text className="text-xs text-muted-foreground">Click {anim.order} of {clicks}</Text>}
                    {anim && <Chip label="Earlier" disabled={anim.order <= 1 && !slide.elements.some((e) => e.id !== el.id && e.animation?.order === anim.order)} onPress={() => editSlide((s) => moveAnimation(s, el.id, -1))} />}
                    {anim && <Chip label="Later" disabled={anim.order >= clicks && !slide.elements.some((e) => e.id !== el.id && e.animation?.order === anim.order)} onPress={() => editSlide((s) => moveAnimation(s, el.id, 1))} />}
                </ScrollView>
            )}
            {(el.kind === "text" || el.kind === "shape") && colours && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingVertical: 6, alignItems: "center" }}>
                    <ColourSwatches theme={swatches} size={36} current={colourProp === "fill" ? el.style.fill : el.style.color} onPick={(c) => setColour(colourProp, c)} />
                </ScrollView>
            )}
            {el.kind === "chart" && colours && el.series.map((s, i) => {
                const current = seriesColor(el, i, theme.chartColors).toUpperCase();
                return (
                    <ScrollView key={i} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingVertical: 4, alignItems: "center" }}>
                        <Text numberOfLines={1} className="text-xs font-semibold w-20">{s.name || `Series ${i + 1}`}</Text>
                        <ColourSwatches theme={swatches} size={30} label={`${s.name} colour`} current={current}
                            onPick={(c) => commit((d) => updateElement(d, slide.id, el.id, { seriesColors: setSeriesColor(el, i, c).seriesColors }))} />
                    </ScrollView>
                );
            })}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 8, alignItems: "center" }}>
                {aiTool}
                {tools}
                {tools ? <Divider /> : null}
                {common}
            </ScrollView>

            {el.kind === "text" && (
                <TextEditModal open={modal === "text"} text={el.text} runs={el.runs} swatches={swatches} background={el.style.fill ?? slideBg} darkBackground={theme.titleBackground}
                    base={{ bold: !!el.style.bold, italic: !!el.style.italic, color: el.style.color ?? theme.bodyColor }}
                    onCancel={() => setModal(null)} onSave={(v) => { setModal(null); patch({ text: v.text, runs: v.runs }); }} />
            )}
            {el.kind === "table" && (
                <TableEditModal open={modal === "table"} initial={el.rows} initialMerges={el.merges} headerRow={el.headerRow} onCancel={() => setModal(null)} onSave={(rows, merges) => { setModal(null); editSlide((s) => applyTableEdit(s, el.id, rows, merges)); }} />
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
            {ai.sheets}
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
        console.warn("Could not replace photo", e);
        const msg = String(e?.message ?? "");
        toast.error(msg.startsWith("Camera permission") ? msg : "Could not add the photo. Try again.");
    }
}
