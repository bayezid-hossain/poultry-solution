import { useAiFlow } from "@/components/presentation/AiFlow";
import { ColourSwatches } from "@/components/presentation/ColourSwatches";
import { selectionJob } from "@/components/presentation/ai-jobs";
import { ORIENTATIONS, Sheet, SheetButtons, skipWhileClosed } from "@/components/presentation/Sheet";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useKeyboardVisible } from "@/hooks/use-keyboard-visible";
import type { ChartSeries, TextRun } from "@/lib/presentation/model";
import { differsText, shortMonth, type MonthDiff } from "@/lib/presentation/month-merge";
import { applyTextEdit, compactRuns, diffText, isRangeAll, rangeColor, runsOf, styleAt, styleRange, wordRange, type RunPatch } from "@/lib/presentation/rich-text";
import type { LucideIcon } from "lucide-react-native";
import { dominantColor, editorBackground } from "@/lib/presentation/themes";
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowRightToLine, ArrowUp, Bold, Italic, KeyboardOff, Plus, RemoveFormatting, Sparkles, TextSelect, Trash2, Underline, Ungroup } from "lucide-react-native";
import { deleteColT, deleteRowT, insertColT, insertRowT, mergeAt, mergeCells, moveColT, moveRowT, normalizeTable, unmergeCell, visibleCells, type Merge, type MergedTable } from "@/lib/presentation/table-merge";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, Text as RNText, ScrollView, TextInput, View } from "react-native";

function Footer({ onCancel, onSave, saveLabel = "Save" }: { onCancel: () => void; onSave: () => void; saveLabel?: string }) {
    return <SheetButtons onCancel={onCancel} onConfirm={onSave} confirmLabel={saveLabel} />;
}

// ---------- Confirm (replaces native Alert dialogs, which do not match the app) ----------

export const ConfirmSheet = memo(function ConfirmSheet({ open, title, description, confirmLabel, icon, destructive, onConfirm, onCancel }: {
    open: boolean; title: string; description: string; confirmLabel: string; icon: LucideIcon; destructive?: boolean;
    onConfirm: () => void; onCancel: () => void;
}) {
    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onCancel()} supportedOrientations={[...ORIENTATIONS]}>
            <View className="px-6 pt-6">
                <View className={`w-14 h-14 rounded-2xl items-center justify-center self-center mb-4 ${destructive ? "bg-destructive/10" : "bg-primary/10"}`}>
                    <Icon as={icon} size={26} className={destructive ? "text-destructive" : "text-primary"} />
                </View>
                <Text className="text-lg font-black text-center text-foreground">{title}</Text>
                <Text className="text-sm text-muted-foreground text-center mt-3 leading-5">{description}</Text>
            </View>
            <View className="pt-3">
                <SheetButtons onCancel={onCancel} onConfirm={onConfirm} confirmLabel={confirmLabel} destructive={destructive} />
            </View>
        </BottomSheetModal>
    );
}, skipWhileClosed);

// ---------- "Update from my data" when earlier months differ ----------

// Month-by-month report slides take only the deck's month from the data unless the officer chooses all months
// (month-merge.ts). Shown when the slides and the data disagree on other months, or when a report table the officer
// restructured can only be replaced whole. `scope`: one slide or the whole deck (one sheet for every slide).
export const MonthUpdateSheet = memo(function MonthUpdateSheet({ open, scope, month, differs, restructured, onMonth, onAll, onCancel }: {
    open: boolean; scope: "slide" | "deck"; month: string; differs: MonthDiff[]; restructured: string[];
    onMonth: () => void; onAll: () => void; onCancel: () => void;
}) {
    const choice = differs.length > 0;
    const replaced = restructured.length === 0 ? ""
        : scope === "slide" ? "This slide's table was changed by you; replace it with fresh data?"
            : restructured.length === 1 ? `The table on "${restructured[0]}" was changed by you and will be replaced with fresh data.`
                : `Tables you changed on ${restructured.length} slides (${restructured.join(", ")}) will be replaced with fresh data.`;
    const description = [choice ? `Your data now differs for ${differsText(differs)}. Keep what the slides show?` : "", replaced].filter(Boolean).join(" ");
    const title = choice ? "Earlier months differ" : scope === "slide" ? "Replace this table?" : "Replace changed tables?";
    return (
        <Sheet open={open} onClose={onCancel} title={title}>
            <ScrollView style={{ maxHeight: 140 }} contentContainerClassName="px-6">
                <Text className="text-sm text-muted-foreground leading-5">{description}</Text>
            </ScrollView>
            <View className="px-6 pt-4 pb-8 gap-3">
                <Button onPress={onMonth} className="h-12 rounded-2xl" accessibilityHint={choice ? "Earlier months keep what the slides show" : undefined}>
                    <Text className="font-bold uppercase tracking-wider text-xs">{choice ? `Update ${shortMonth(month)} only` : "Replace with fresh data"}</Text>
                </Button>
                <View className="flex-row gap-3">
                    <Pressable accessibilityRole="button" onPress={onCancel} className="flex-1 h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80">
                        <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">Cancel</Text>
                    </Pressable>
                    {choice && (
                        <Button variant="outline" onPress={onAll} className="flex-1 h-12 rounded-2xl">
                            <Text className="font-bold uppercase tracking-wider text-xs" numberOfLines={1}>Update all months</Text>
                        </Button>
                    )}
                </View>
            </View>
        </Sheet>
    );
}, skipWhileClosed);

// ---------- One-line text prompt (Alert.prompt is iOS-only) ----------

export const PromptSheet = memo(function PromptSheet({ open, title, initial, confirmLabel = "Save", placeholder, onSave, onCancel }: {
    open: boolean; title: string; initial: string; confirmLabel?: string; placeholder?: string;
    onSave: (value: string) => void; onCancel: () => void;
}) {
    const [value, setValue] = useState(initial);
    useEffect(() => { if (open) setValue(initial); }, [open, initial]);
    const save = () => { if (value.trim()) onSave(value.trim()); };
    return (
        <Sheet open={open} onClose={onCancel} title={title}>
            <View className="px-6">
                <TextInput disableFullscreenUI
                    value={value}
                    onChangeText={setValue}
                    autoFocus
                    selectTextOnFocus
                    placeholder={placeholder}
                    returnKeyType="done"
                    onSubmitEditing={save}
                    className="h-12 rounded-2xl border border-border bg-background px-4 text-base text-foreground"
                />
            </View>
            <SheetButtons onCancel={onCancel} onConfirm={save} confirmLabel={confirmLabel} disabled={!value.trim()} />
        </Sheet>
    );
}, skipWhileClosed);


// ---------- Action sheet (Android Alert holds at most 3 buttons) ----------

// Every action has an icon (an empty tile looks broken).
export type SheetAction = { label: string; description?: string; icon: LucideIcon; destructive?: boolean; onPress: () => void };

export const ActionSheet = memo(function ActionSheet({ open, title, subtitle, actions, onClose }: {
    open: boolean; title: string; subtitle?: string; actions: SheetAction[]; onClose: () => void;
}) {
    return (
        <Sheet open={open} onClose={onClose} title={title} subtitle={subtitle}>
            <ScrollView className="grow-0" contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
                {actions.map((a) => (
                    <Pressable
                        key={a.label}
                        accessibilityRole="button"
                        onPress={() => {
                            onClose();
                            a.onPress();
                        }}
                        className="flex-row items-center gap-3 p-3 rounded-2xl border border-border/50 bg-card active:opacity-80"
                    >
                        <View className={`w-10 h-10 rounded-xl items-center justify-center ${a.destructive ? "bg-destructive/10" : "bg-primary/10"}`}>
                            <Icon as={a.icon} size={20} className={a.destructive ? "text-destructive" : "text-primary"} />
                        </View>
                        <View className="flex-1">
                            <Text className={`text-base font-bold ${a.destructive ? "text-destructive" : "text-foreground"}`}>{a.label}</Text>
                            {a.description ? <Text className="text-xs text-muted-foreground mt-0.5" numberOfLines={2}>{a.description}</Text> : null}
                        </View>
                    </Pressable>
                ))}
            </ScrollView>
            <View className="px-6 pt-3 pb-8">
                <Pressable accessibilityRole="button" onPress={onClose} className="h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80">
                    <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">Cancel</Text>
                </Pressable>
            </View>
        </Sheet>
    );
}, skipWhileClosed);

// ---------- Text ----------

function FormatButton({ label, icon, active, onPress }: { label: string; icon: LucideIcon; active?: boolean; onPress: () => void }) {
    return (
        <Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
            className={`w-10 h-10 items-center justify-center rounded-lg active:bg-accent ${active ? "bg-primary/15" : ""}`}>
            <Icon as={icon} size={20} className={active ? "text-primary" : "text-foreground"} />
        </Pressable>
    );
}

type Sel = { start: number; end: number };
// Format chosen with the caret in empty space: applied to what is typed next at that spot.
type Pending = { at: number; patch: RunPatch };
export type TextBase = { bold: boolean; italic: boolean; color: string };

// What-you-see editing: the TextInput's children are the formatted runs (no `value`). Typing goes through
// applyTextEdit so the formatting follows the text. B / I / U / colour / Clear act on the selection; with no
// selection, on the word around the caret, or (caret between words) on what is typed next.
// `base`: the element's own bold / italic / colour, shown where a run has no override. `background`: the slide
// behind the box. The typing box uses it when the text reads on it; otherwise it turns dark for light text
// (`darkBackground`, the theme's title background) or white for dark text, following colour changes as they happen.
export const TextEditModal = memo(function TextEditModal({ open, text: initialText, runs: initialRuns, base, background, darkBackground, swatches, onCancel, onSave }: {
    open: boolean; text: string; runs?: TextRun[]; base: TextBase; background: string; darkBackground?: string; swatches: string[];
    onCancel: () => void; onSave: (v: { text: string; runs: TextRun[] | undefined }) => void;
}) {
    const [runs, setRuns] = useState<TextRun[]>(() => runsOf({ text: initialText, runs: initialRuns }));
    const [sel, setSel] = useState<Sel>({ start: initialText.length, end: initialText.length });
    const [pending, setPending] = useState<Pending | null>(null);
    // Mirrors of the state for event handlers: on a slow phone several key events can arrive before a re-render.
    const runsRef = useRef(runs);
    const pendingRef = useRef(pending);
    const keyboard = useKeyboardVisible();
    const updateRuns = (r: TextRun[]) => { runsRef.current = r; setRuns(r); };
    const updatePending = (p: Pending | null) => { pendingRef.current = p; setPending(p); };
    useEffect(() => {
        if (!open) return;
        const r = runsOf({ text: initialText, runs: initialRuns });
        runsRef.current = r;
        pendingRef.current = null;
        setRuns(r);
        setPending(null);
        setSel({ start: initialText.length, end: initialText.length });
    }, [open, initialText, initialRuns]);

    const text = runs.map((r) => r.t).join("");
    const s = Math.min(sel.start, sel.end), e = Math.max(sel.start, sel.end);
    const target = e > s ? ([s, e] as [number, number]) : wordRange(text, s);
    const baseOf = { b: base.bold, i: base.italic, u: false };
    const caretStyle = styleAt(runs, s);
    const isOn = (k: "b" | "i" | "u") => {
        if (target) return isRangeAll(runs, target[0], target[1], k, baseOf[k]);
        if (pending && k in pending.patch) return pending.patch[k] ?? baseOf[k];
        return caretStyle[k] ?? baseOf[k];
    };
    const colour = target ? rangeColor(runs, target[0], target[1], base.color)
        : ((pending && "c" in pending.patch ? pending.patch.c : undefined) ?? caretStyle.c ?? base.color).toUpperCase();

    const inputRef = useRef<TextInput>(null);
    const keepSelection = (a: number, b: number) => {
        setSel({ start: a, end: b });
        requestAnimationFrame(() => requestAnimationFrame(() => inputRef.current?.setSelection(a, b)));
    };
    const onChangeText = (next: string) => {
        const cur = runsRef.current;
        const d = diffText(cur.map((r) => r.t).join(""), next);
        let r = applyTextEdit(cur, next);
        const p = pendingRef.current;
        if (p) {
            if (d.start === p.at && d.end === d.start && d.text) {
                r = styleRange(r, d.start, d.start + d.text.length, p.patch);
                updatePending({ at: d.start + d.text.length, patch: p.patch });
            } else updatePending(null);
        }
        updateRuns(r);
    };
    const onSelectionChange = (ev: { nativeEvent: { selection: Sel } }) => {
        const v = ev.nativeEvent.selection;
        setSel({ start: v.start, end: v.end });
        if (v.start !== v.end && pendingRef.current) updatePending(null);
    };
    const apply = (patch: RunPatch) => {
        if (target) {
            updateRuns(styleRange(runsRef.current, target[0], target[1], patch));
            // Restyled text makes Android drop the selection: put it back so several colours / B / I / U can be
            // tried on the same words without selecting them again.
            if (e > s) keepSelection(s, e);
            return;
        }
        const p = pendingRef.current;
        updatePending({ at: s, patch: { ...(p && p.at === s ? p.patch : {}), ...patch } });
    };
    // An override equal to the element's own style is removed instead of stored.
    const toggle = (k: "b" | "i" | "u") => {
        const v = !isOn(k);
        apply({ [k]: v === baseOf[k] ? null : v });
    };
    const setColour = (c: string) => apply({ c: c.toUpperCase() === base.color.toUpperCase() ? null : c });
    // One tap to select everything, so a colour (or B / I / U) can go on all the text at once.
    const selectAll = () => {
        const n = runsRef.current.map((r) => r.t).join("").length;
        setSel({ start: 0, end: n });
        updatePending(null);
        inputRef.current?.focus();
        keepSelection(0, n);
    };

    // AI rewrites the selected words, or all the text. The answer goes in through applyTextEdit, so the
    // formatting of the words around it (and of words AI kept) survives; Save then commits as usual.
    const ai = useAiFlow();
    const askAi = () => {
        Keyboard.dismiss();
        const range: [number, number] = e > s ? [s, e] : [0, text.length];
        ai.start(selectionJob({
            utils: ai.utils, text, range,
            onApply: (next) => { updatePending(null); updateRuns(applyTextEdit(runsRef.current, next)); },
        }));
    };

    // what is typed next counts too (a colour picked with the caret in empty space)
    const inputBg = editorBackground(dominantColor(pending?.patch.c ? [...runs, { t: "x", c: pending.patch.c }] : runs, base.color), background, darkBackground);
    const runFull = (r: TextRun) => ({
        fontWeight: (r.b ?? base.bold) ? ("700" as const) : ("400" as const),
        fontStyle: (r.i ?? base.italic) ? ("italic" as const) : ("normal" as const),
        textDecorationLine: r.u ? ("underline" as const) : ("none" as const),
        color: r.c ?? base.color,
    });

    return (
        <Sheet open={open} onClose={onCancel} title="Edit text" full compact={keyboard}>
            {/* Text box first, the format row under it (above the keyboard): Android's Cut / Copy / Share bar
                opens next to the selected words and used to cover the colours when they sat on top. */}
            <View className="flex-1 px-5 pt-1">
                <TextInput
                    ref={inputRef}
                    onChangeText={onChangeText}
                    onSelectionChange={onSelectionChange}
                    multiline
                    autoFocus
                    disableFullscreenUI
                    textAlignVertical="top"
                    style={{ backgroundColor: inputBg, color: base.color, fontWeight: base.bold ? "700" : "400", fontStyle: base.italic ? "italic" : "normal" }}
                    className="flex-1 rounded-xl border border-border p-3 text-base"
                >
                    {runs.map((r, k) => <RNText key={k} style={runFull(r)}>{r.t}</RNText>)}
                </TextInput>
            </View>
            <Text className="px-5 pt-1 text-[11px] text-muted-foreground">
                {e > s ? "Colour and B / I / U change the selected words." : target ? "Changes the word at the cursor. Select words, or tap All, to change more." : "Changes what you type next. Tap All to change all the text."}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" className="grow-0"
                contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 6, alignItems: "center" }}>
                <FormatButton label="Select all the text" icon={TextSelect} active={text.length > 0 && s === 0 && e === text.length} onPress={selectAll} />
                <FormatButton label="Bold" icon={Bold} active={isOn("b")} onPress={() => toggle("b")} />
                <FormatButton label="Italic" icon={Italic} active={isOn("i")} onPress={() => toggle("i")} />
                <FormatButton label="Underline" icon={Underline} active={isOn("u")} onPress={() => toggle("u")} />
                <View className="w-px h-7 bg-border mx-1" />
                <ColourSwatches theme={swatches} current={colour} onPick={setColour} />
                <View className="w-px h-7 bg-border mx-1" />
                <FormatButton label="Clear formatting" icon={RemoveFormatting} onPress={() => apply({ b: null, i: null, u: null, c: null })} />
                <View className="w-px h-7 bg-border mx-1" />
                <FormatButton label={e > s ? "AI for the selected words" : "AI for all the text"} icon={Sparkles} onPress={() => { if (text.trim()) askAi(); }} />
                {keyboard && <FormatButton label="Hide keyboard" icon={KeyboardOff} onPress={() => Keyboard.dismiss()} />}
            </ScrollView>
            {!keyboard && <Footer onCancel={onCancel} onSave={() => onSave({ text, runs: compactRuns(runs) })} />}
            {ai.sheets}
        </Sheet>
    );
}, skipWhileClosed);

// ---------- Grid of cells (tables and chart data) ----------

const CELL_W = 120;

function SmallButton({ label, icon, onPress, disabled }: { label: string; icon: LucideIcon; onPress: () => void; disabled?: boolean }) {
    return (
        <Pressable accessibilityLabel={label} accessibilityRole="button" disabled={disabled} onPress={onPress}
            className={`flex-row items-center gap-1 px-3 h-10 rounded-lg border border-border active:bg-accent ${disabled ? "opacity-40" : ""}`}>
            <Icon as={icon} size={16} className="text-foreground" />
            <Text className="text-xs font-semibold">{label}</Text>
        </Pressable>
    );
}

type Cell = { r: number; c: number };
const CELL_H = 40;

// The row and column of the last tapped cell are highlighted; the grid tools act on them.
// Cells are plain text so swipes scroll the grid (a TextInput grabs the touch on Android). Tap a cell to
// select it (the tools act on its row/column); tap the selected cell again, or double-tap, to edit it in
// place. Only the cell being edited is a TextInput, which also keeps big tables light on weak phones.
// Keyboard "next" saves and moves to the next cell, still editing.
// Merged cells (`merges`, table-merge.ts) are one box over the cells they cover; their text is the top-left cell's.
function CellGrid({ rows, merges, onChange, focus, onFocusCell, headerRow, firstColLabel, numeric }: {
    rows: string[][]; merges?: Merge[]; onChange: (rows: string[][]) => void; focus: Cell; onFocusCell: (cell: Cell) => void;
    headerRow?: boolean; firstColLabel?: boolean; numeric?: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const lastTap = useRef({ r: -1, c: -1, t: 0 });
    const nCols = Math.max(1, ...rows.map((r) => r.length));
    const cells = useMemo(() => visibleCells(rows.length, nCols, merges ?? []), [rows.length, nCols, merges]);
    const at = mergeAt(merges ?? [], focus.r, focus.c);
    const sel = at ? { r: at.r, c: at.c } : focus;
    const set = (i: number, j: number, v: string) => onChange(rows.map((r, ri) => (ri !== i ? r : r.map((c, cj) => (cj === j ? v : c)))));
    const tap = (i: number, j: number) => {
        const now = Date.now();
        const same = sel.r === i && sel.c === j;
        const double = lastTap.current.r === i && lastTap.current.c === j && now - lastTap.current.t < 350;
        lastTap.current = { r: i, c: j, t: now };
        if (same || double) { onFocusCell({ r: i, c: j }); setEditing(true); }
        else { onFocusCell({ r: i, c: j }); setEditing(false); }
    };
    const next = () => {
        const k = cells.findIndex((x) => x.r === sel.r && x.c === sel.c);
        if (k >= 0 && k + 1 < cells.length) onFocusCell({ r: cells[k + 1].r, c: cells[k + 1].c });
        else setEditing(false);
    };
    return (
        <ScrollView horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled">
            <View style={{ width: nCols * CELL_W, height: rows.length * CELL_H }}>
                {cells.map(({ r: i, c: j, rowSpan, colSpan }) => {
                    const c = rows[i]?.[j] ?? "";
                    const head = (headerRow && i === 0) || (firstColLabel && j === 0);
                    const selected = i === sel.r && j === sel.c;
                    const active = (focus.r >= i && focus.r < i + rowSpan) || (focus.c >= j && focus.c < j + colSpan);
                    const merged = rowSpan > 1 || colSpan > 1;
                    const pos = { position: "absolute" as const, left: j * CELL_W, top: i * CELL_H, width: colSpan * CELL_W, height: rowSpan * CELL_H };
                    const box = `border px-2 justify-center ${selected ? "border-primary border-2" : "border-border"} ${head ? "bg-muted" : active ? "bg-primary/10" : "bg-background"}`;
                    if (selected && editing) {
                        return (
                            <TextInput disableFullscreenUI
                                key={`${i}-${j}`}
                                value={c}
                                autoFocus
                                selectTextOnFocus
                                onChangeText={(v) => set(i, j, v)}
                                onBlur={() => setEditing(false)}
                                returnKeyType="next"
                                blurOnSubmit={false}
                                onSubmitEditing={next}
                                keyboardType={numeric && !head ? "numbers-and-punctuation" : "default"}
                                style={pos}
                                className={`${box} text-sm text-foreground ${head ? "font-bold" : ""}`}
                            />
                        );
                    }
                    return (
                        <Pressable key={`${i}-${j}`} onPress={() => tap(i, j)} accessibilityRole="button"
                            accessibilityLabel={`Row ${i + 1}, column ${j + 1}${merged ? `, merged over ${rowSpan} rows and ${colSpan} columns` : ""}: ${c || "empty"}${selected ? ". Tap again to edit" : ""}`}
                            style={pos} className={box}>
                            <Text numberOfLines={rowSpan} className={`text-sm ${head ? "font-bold" : ""} ${c ? "text-foreground" : "text-muted-foreground"}`}>
                                {c || (selected ? "Tap to edit" : "")}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>
        </ScrollView>
    );
}

// Insert / move / delete for the focused row and column. `firstRow` / `firstCol` protect label rows
// and columns (chart data: row 0 holds category names, column 0 holds series names).
// `merges` (tables): the operations keep merged cells consistent (table-merge.ts) and Merge right / Merge down /
// Unmerge act on the focused cell. Charts pass none.
function GridTools({ rows, merges, focus, setTable, setFocus, rowName, colName, firstRow = 0, firstCol = 0, newRowLabel, newColLabel }: {
    rows: string[][]; merges?: Merge[]; focus: Cell; setTable: (t: MergedTable) => void; setFocus: (cell: Cell) => void;
    rowName: string; colName: string; firstRow?: number; firstCol?: number;
    newRowLabel?: (n: number) => string; newColLabel?: (n: number) => string;
}) {
    const nRows = rows.length;
    const nCols = Math.max(1, ...rows.map((r) => r.length));
    const r = Math.min(Math.max(focus.r, firstRow), nRows - 1);
    const c = Math.min(Math.max(focus.c, firstCol), nCols - 1);
    const rowOk = r >= firstRow && nRows > firstRow;
    const colOk = c >= firstCol && nCols > firstCol;
    const t: MergedTable = { rows, merges: merges ?? [] };
    const apply = (next: MergedTable, cell: Cell) => { setTable(next); setFocus(cell); };
    const withRowLabel = (g: MergedTable, at: number) => (newRowLabel ? { ...g, rows: g.rows.map((row, i) => (i === at ? [newRowLabel(at), ...row.slice(1)] : row)) } : g);
    const withColLabel = (g: MergedTable, at: number) => (newColLabel ? { ...g, rows: g.rows.map((row, i) => (i === 0 ? row.map((v, j) => (j === at ? newColLabel(at) : v)) : row)) } : g);
    const cellMerge = merges ? mergeAt(merges, r, c) : undefined;
    const span = cellMerge ?? { r, c, rowSpan: 1, colSpan: 1 };
    return (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" className="grow-0" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8, gap: 16, alignItems: "center" }}>
            <View className="flex-row items-center gap-2">
                <Text className="text-xs font-bold text-muted-foreground mr-1">{rowName} {r + 1}</Text>
                <SmallButton label="Add above" icon={Plus} disabled={!rowOk} onPress={() => apply(withRowLabel(insertRowT(t, r), r), { r: r + 1, c })} />
                <SmallButton label="Add below" icon={Plus} onPress={() => apply(withRowLabel(insertRowT(t, r + 1), r + 1), { r: r + 1, c })} />
                <SmallButton label="Up" icon={ArrowUp} disabled={!rowOk || r <= firstRow} onPress={() => { const m = moveRowT(t, r, r - 1); apply(m, { r: m.at, c }); }} />
                <SmallButton label="Down" icon={ArrowDown} disabled={!rowOk || r >= nRows - 1} onPress={() => { const m = moveRowT(t, r, r + 1); apply(m, { r: m.at, c }); }} />
                <SmallButton label="Delete" icon={Trash2} disabled={!rowOk || nRows - firstRow <= 1} onPress={() => apply(deleteRowT(t, r), { r: Math.min(r, nRows - 2), c })} />
            </View>
            <View className="flex-row items-center gap-2">
                <Text className="text-xs font-bold text-muted-foreground mr-1">{colName} {c + 1}</Text>
                <SmallButton label="Add left" icon={Plus} disabled={!colOk} onPress={() => apply(withColLabel(insertColT(t, c), c), { r, c: c + 1 })} />
                <SmallButton label="Add right" icon={Plus} onPress={() => apply(withColLabel(insertColT(t, c + 1), c + 1), { r, c: c + 1 })} />
                <SmallButton label="Left" icon={ArrowLeft} disabled={!colOk || c <= firstCol} onPress={() => { const m = moveColT(t, c, c - 1); apply(m, { r, c: m.at }); }} />
                <SmallButton label="Right" icon={ArrowRight} disabled={!colOk || c >= nCols - 1} onPress={() => { const m = moveColT(t, c, c + 1); apply(m, { r, c: m.at }); }} />
                <SmallButton label="Delete" icon={Trash2} disabled={!colOk || nCols - firstCol <= 1} onPress={() => apply(deleteColT(t, c), { r, c: Math.min(c, nCols - 2) })} />
            </View>
            {merges && (
                <View className="flex-row items-center gap-2">
                    <Text className="text-xs font-bold text-muted-foreground mr-1">Cell</Text>
                    <SmallButton label="Merge right" icon={ArrowRightToLine} disabled={span.c + span.colSpan >= nCols}
                        onPress={() => apply(mergeCells(t, span.r, span.c, span.r + span.rowSpan - 1, span.c + span.colSpan), { r: span.r, c: span.c })} />
                    <SmallButton label="Merge down" icon={ArrowDownToLine} disabled={span.r + span.rowSpan >= nRows}
                        onPress={() => apply(mergeCells(t, span.r, span.c, span.r + span.rowSpan, span.c + span.colSpan - 1), { r: span.r, c: span.c })} />
                    <SmallButton label="Unmerge" icon={Ungroup} disabled={!cellMerge} onPress={() => apply(unmergeCell(t, r, c), { r: span.r, c: span.c })} />
                </View>
            )}
        </ScrollView>
    );
}

// ---------- Table ----------

export const TableEditModal = memo(function TableEditModal({ open, initial, initialMerges, headerRow, onCancel, onSave }: {
    open: boolean; initial: string[][]; initialMerges?: Merge[]; headerRow: boolean; onCancel: () => void; onSave: (rows: string[][], merges: Merge[]) => void;
}) {
    const [table, setTable] = useState<MergedTable>(() => normalizeTable(initial, initialMerges));
    const [focus, setFocus] = useState<Cell>({ r: 0, c: 0 });
    useEffect(() => { if (open) { setTable(normalizeTable(initial, initialMerges)); setFocus({ r: 0, c: 0 }); } }, [open, initial, initialMerges]);
    const setRows = useCallback((rows: string[][]) => setTable((t) => ({ ...t, rows })), []);
    return (
        <Sheet open={open} onClose={onCancel} title="Edit table" full>
            <Text variant="muted" numberOfLines={2} className="text-xs px-5 pb-1">Tap a cell to select it, tap it again to type. The buttons act on its row, column and cell (merge). Swipe to scroll.</Text>
            <GridTools rows={table.rows} merges={table.merges} focus={focus} setTable={setTable} setFocus={setFocus} rowName="Row" colName="Column" />
            <ScrollView className="flex-1 px-5" nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
                <CellGrid rows={table.rows} merges={table.merges} onChange={setRows} focus={focus} onFocusCell={setFocus} headerRow={headerRow} />
            </ScrollView>
            <Footer onCancel={onCancel} onSave={() => { const t = normalizeTable(table.rows, table.merges); onSave(t.rows, t.merges); }} />
        </Sheet>
    );
}, skipWhileClosed);

// ---------- Chart ----------

const toCell = (v: number | null) => (v == null ? "" : String(v));
const parseNum = (s: string): number | null => {
    const t = s.trim().replace(/,/g, "");
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
};

// Grid layout: first row = ["", ...categories]; each following row = [series name, ...values].
export const ChartEditModal = memo(function ChartEditModal({ open, categories, series, onCancel, onSave }: {
    open: boolean; categories: string[]; series: ChartSeries[]; onCancel: () => void;
    onSave: (data: { categories: string[]; series: ChartSeries[] }) => void;
}) {
    const build = () => [["Series", ...categories], ...series.map((s) => [s.name, ...categories.map((_, i) => toCell(s.values[i] ?? null))])];
    const [rows, setRows] = useState<string[][]>(build);
    const [focus, setFocus] = useState<Cell>({ r: 1, c: 1 });
    useEffect(() => { if (open) { setRows(build()); setFocus({ r: 1, c: 1 }); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const save = () => {
        const cats = rows[0].slice(1);
        onSave({
            categories: cats,
            series: rows.slice(1).map((r, i) => ({ name: r[0] || `Series ${i + 1}`, values: cats.map((_, j) => parseNum(r[j + 1] ?? "")) })),
        });
    };
    return (
        <Sheet open={open} onClose={onCancel} title="Edit chart data" full>
            <Text variant="muted" numberOfLines={2} className="text-xs px-5 pb-1">Row 1: categories. Other rows: series name, then values (empty = no data). Tap a cell to select it, tap it again to type.</Text>
            <GridTools rows={rows} focus={focus} setTable={(t) => setRows(t.rows)} setFocus={setFocus} rowName="Series" colName="Category"
                firstRow={1} firstCol={1} newRowLabel={(n) => `Series ${n}`} newColLabel={(n) => `Item ${n}`} />
            <ScrollView className="flex-1 px-5" nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
                <CellGrid rows={rows} onChange={setRows} focus={focus} onFocusCell={setFocus} headerRow firstColLabel numeric />
            </ScrollView>
            <Footer onCancel={onCancel} onSave={save} />
        </Sheet>
    );
}, skipWhileClosed);
