import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useKeyboardVisible } from "@/hooks/use-keyboard-visible";
import type { ChartSeries, TextRun } from "@/lib/presentation/model";
import { applyTextEdit, compactRuns, diffText, isRangeAll, rangeColor, runsOf, styleAt, styleRange, wordRange, type RunPatch } from "@/lib/presentation/rich-text";
import type { LucideIcon } from "lucide-react-native";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bold, Italic, KeyboardOff, Plus, RemoveFormatting, Trash2, Underline } from "lucide-react-native";
import { deleteCol, deleteRow, insertCol, insertRow, moveCol, moveRow, normalize } from "@/lib/presentation/grid";
import { memo, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text as RNText, ScrollView, TextInput, View } from "react-native";

// The editor follows the phone (portrait or landscape); on iOS a Modal only shows in orientations it lists.
const ORIENTATIONS = ["portrait", "landscape", "landscape-left", "landscape-right"] as const;

// A closed sheet renders nothing, so while it stays closed its props do not matter: skip re-rendering it when
// the parent re-renders (the editor re-renders on every move of a drag). Opening and closing render as usual.
const skipWhileClosed = (prev: { open: boolean }, next: { open: boolean }) => !prev.open && !next.open;

// Same look as the app's other sheets (components/cycles/confirm-modal.tsx): grab handle, black-weight title,
// muted subtitle, rounded-2xl buttons with uppercase labels.
// `compact` drops the grab handle and title (used while the keyboard leaves little room in landscape).
function Sheet({ open, onClose, title, subtitle, children, full, compact }: {
    open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode; full?: boolean; compact?: boolean;
}) {
    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen={full} supportedOrientations={[...ORIENTATIONS]}>
            {compact ? <View className="pt-3" /> : (
                <>
                    <View className="items-center pt-3">
                        <View className="w-10 h-1.5 rounded-full bg-muted-foreground/30" />
                    </View>
                    <View className="px-6 pt-3 pb-3">
                        <Text className="text-lg font-black text-foreground" numberOfLines={2}>{title}</Text>
                        {subtitle ? <Text className="text-sm text-muted-foreground mt-1 leading-5" numberOfLines={3}>{subtitle}</Text> : null}
                    </View>
                </>
            )}
            {children}
        </BottomSheetModal>
    );
}

function SheetButtons({ onCancel, onConfirm, confirmLabel, cancelLabel = "Cancel", destructive, disabled }: {
    onCancel: () => void; onConfirm: () => void; confirmLabel: string; cancelLabel?: string; destructive?: boolean; disabled?: boolean;
}) {
    return (
        <View className="flex-row gap-3 px-6 pt-3 pb-8">
            <Pressable accessibilityRole="button" onPress={onCancel} className="flex-1 h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80">
                <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">{cancelLabel}</Text>
            </Pressable>
            <Button onPress={onConfirm} disabled={disabled} variant={destructive ? "destructive" : "default"} className="flex-1 h-12 rounded-2xl">
                <Text className={`font-bold uppercase tracking-wider text-xs ${destructive ? "text-white" : ""}`}>{confirmLabel}</Text>
            </Button>
        </View>
    );
}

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
                <TextInput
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
                            {a.icon ? <Icon as={a.icon} size={20} className={a.destructive ? "text-destructive" : "text-primary"} /> : null}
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
// behind the box, so white or light text stays readable.
export const TextEditModal = memo(function TextEditModal({ open, text: initialText, runs: initialRuns, base, background, swatches, onCancel, onSave }: {
    open: boolean; text: string; runs?: TextRun[]; base: TextBase; background: string; swatches: string[];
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

    const runFull = (r: TextRun) => ({
        fontWeight: (r.b ?? base.bold) ? ("700" as const) : ("400" as const),
        fontStyle: (r.i ?? base.italic) ? ("italic" as const) : ("normal" as const),
        textDecorationLine: r.u ? ("underline" as const) : ("none" as const),
        color: r.c ?? base.color,
    });

    return (
        <Sheet open={open} onClose={onCancel} title="Edit text" full compact={keyboard}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" className="grow-0"
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 6, gap: 6, alignItems: "center" }}>
                <FormatButton label="Bold" icon={Bold} active={isOn("b")} onPress={() => toggle("b")} />
                <FormatButton label="Italic" icon={Italic} active={isOn("i")} onPress={() => toggle("i")} />
                <FormatButton label="Underline" icon={Underline} active={isOn("u")} onPress={() => toggle("u")} />
                <View className="w-px h-7 bg-border mx-1" />
                {swatches.map((c) => {
                    const current = colour === c.toUpperCase();
                    return (
                        <Pressable key={c} accessibilityLabel={`Colour ${c}`} accessibilityRole="button" accessibilityState={{ selected: current }} onPress={() => setColour(c)}
                            style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: current ? 3 : 1, borderColor: current ? "#3B82F6" : "#9CA3AF" }} />
                    );
                })}
                <View className="w-px h-7 bg-border mx-1" />
                <FormatButton label="Clear formatting" icon={RemoveFormatting} onPress={() => apply({ b: null, i: null, u: null, c: null })} />
                {keyboard && <FormatButton label="Hide keyboard" icon={KeyboardOff} onPress={() => Keyboard.dismiss()} />}
            </ScrollView>
            <View className="flex-1 px-5 pb-2">
                <TextInput
                    onChangeText={onChangeText}
                    onSelectionChange={onSelectionChange}
                    multiline
                    autoFocus
                    disableFullscreenUI
                    textAlignVertical="top"
                    style={{ backgroundColor: background, color: base.color, fontWeight: base.bold ? "700" : "400", fontStyle: base.italic ? "italic" : "normal" }}
                    className="flex-1 rounded-xl border border-border p-3 text-base"
                >
                    {runs.map((r, k) => <RNText key={k} style={runFull(r)}>{r.t}</RNText>)}
                </TextInput>
            </View>
            {!keyboard && <Footer onCancel={onCancel} onSave={() => onSave({ text, runs: compactRuns(runs) })} />}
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

// The row and column of the last tapped cell are highlighted; the grid tools act on them.
// Cells are plain text so swipes scroll the grid (a TextInput grabs the touch on Android). Tap a cell to
// select it (the tools act on its row/column); tap the selected cell again, or double-tap, to edit it in
// place. Only the cell being edited is a TextInput, which also keeps big tables light on weak phones.
// Keyboard "next" saves and moves to the next cell, still editing.
function CellGrid({ rows, onChange, focus, onFocusCell, headerRow, firstColLabel, numeric }: {
    rows: string[][]; onChange: (rows: string[][]) => void; focus: Cell; onFocusCell: (cell: Cell) => void;
    headerRow?: boolean; firstColLabel?: boolean; numeric?: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const lastTap = useRef({ r: -1, c: -1, t: 0 });
    const set = (i: number, j: number, v: string) => onChange(rows.map((r, ri) => (ri !== i ? r : r.map((c, cj) => (cj === j ? v : c)))));
    const tap = (i: number, j: number) => {
        const now = Date.now();
        const same = focus.r === i && focus.c === j;
        const double = lastTap.current.r === i && lastTap.current.c === j && now - lastTap.current.t < 350;
        lastTap.current = { r: i, c: j, t: now };
        if (same || double) setEditing(true);
        else { onFocusCell({ r: i, c: j }); setEditing(false); }
    };
    const next = () => {
        const cols = rows[focus.r]?.length ?? 0;
        if (focus.c + 1 < cols) onFocusCell({ r: focus.r, c: focus.c + 1 });
        else if (focus.r + 1 < rows.length) onFocusCell({ r: focus.r + 1, c: 0 });
        else setEditing(false);
    };
    return (
        <ScrollView horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled">
            <View>
                {rows.map((r, i) => (
                    <View key={i} className="flex-row">
                        {r.map((c, j) => {
                            const head = (headerRow && i === 0) || (firstColLabel && j === 0);
                            const selected = i === focus.r && j === focus.c;
                            const active = i === focus.r || j === focus.c;
                            const box = `h-10 border px-2 justify-center ${selected ? "border-primary border-2" : "border-border"} ${head ? "bg-muted" : active ? "bg-primary/10" : "bg-background"}`;
                            if (selected && editing) {
                                return (
                                    <TextInput
                                        key={j}
                                        value={c}
                                        autoFocus
                                        selectTextOnFocus
                                        onChangeText={(v) => set(i, j, v)}
                                        onBlur={() => setEditing(false)}
                                        returnKeyType="next"
                                        blurOnSubmit={false}
                                        onSubmitEditing={next}
                                        keyboardType={numeric && !head ? "numbers-and-punctuation" : "default"}
                                        style={{ width: CELL_W }}
                                        className={`${box} text-sm text-foreground ${head ? "font-bold" : ""}`}
                                    />
                                );
                            }
                            return (
                                <Pressable key={j} onPress={() => tap(i, j)} accessibilityRole="button"
                                    accessibilityLabel={`Row ${i + 1}, column ${j + 1}: ${c || "empty"}${selected ? ". Tap again to edit" : ""}`}
                                    style={{ width: CELL_W }} className={box}>
                                    <Text numberOfLines={1} className={`text-sm ${head ? "font-bold" : ""} ${c ? "text-foreground" : "text-muted-foreground"}`}>
                                        {c || (selected ? "Tap to edit" : "")}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                ))}
            </View>
        </ScrollView>
    );
}

// Insert / move / delete for the focused row and column. `firstRow` / `firstCol` protect label rows
// and columns (chart data: row 0 holds category names, column 0 holds series names).
function GridTools({ rows, focus, setRows, setFocus, rowName, colName, firstRow = 0, firstCol = 0, newRowLabel, newColLabel }: {
    rows: string[][]; focus: Cell; setRows: (rows: string[][]) => void; setFocus: (cell: Cell) => void;
    rowName: string; colName: string; firstRow?: number; firstCol?: number;
    newRowLabel?: (n: number) => string; newColLabel?: (n: number) => string;
}) {
    const nRows = rows.length;
    const nCols = Math.max(1, ...rows.map((r) => r.length));
    const r = Math.min(Math.max(focus.r, firstRow), nRows - 1);
    const c = Math.min(Math.max(focus.c, firstCol), nCols - 1);
    const rowOk = r >= firstRow && nRows > firstRow;
    const colOk = c >= firstCol && nCols > firstCol;
    const apply = (next: string[][], cell: Cell) => { setRows(next); setFocus(cell); };
    const withRowLabel = (g: string[][], at: number) => (newRowLabel ? g.map((row, i) => (i === at ? [newRowLabel(at), ...row.slice(1)] : row)) : g);
    const withColLabel = (g: string[][], at: number) => (newColLabel ? g.map((row, i) => (i === 0 ? row.map((v, j) => (j === at ? newColLabel(at) : v)) : row)) : g);
    return (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" className="grow-0" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8, gap: 16, alignItems: "center" }}>
            <View className="flex-row items-center gap-2">
                <Text className="text-xs font-bold text-muted-foreground mr-1">{rowName} {r + 1}</Text>
                <SmallButton label="Add above" icon={Plus} disabled={!rowOk} onPress={() => apply(withRowLabel(insertRow(rows, r), r), { r: r + 1, c })} />
                <SmallButton label="Add below" icon={Plus} onPress={() => apply(withRowLabel(insertRow(rows, r + 1), r + 1), { r: r + 1, c })} />
                <SmallButton label="Up" icon={ArrowUp} disabled={!rowOk || r <= firstRow} onPress={() => apply(moveRow(rows, r, r - 1), { r: r - 1, c })} />
                <SmallButton label="Down" icon={ArrowDown} disabled={!rowOk || r >= nRows - 1} onPress={() => apply(moveRow(rows, r, r + 1), { r: r + 1, c })} />
                <SmallButton label="Delete" icon={Trash2} disabled={!rowOk || nRows - firstRow <= 1} onPress={() => apply(deleteRow(rows, r), { r: Math.min(r, nRows - 2), c })} />
            </View>
            <View className="flex-row items-center gap-2">
                <Text className="text-xs font-bold text-muted-foreground mr-1">{colName} {c + 1}</Text>
                <SmallButton label="Add left" icon={Plus} disabled={!colOk} onPress={() => apply(withColLabel(insertCol(rows, c), c), { r, c: c + 1 })} />
                <SmallButton label="Add right" icon={Plus} onPress={() => apply(withColLabel(insertCol(rows, c + 1), c + 1), { r, c: c + 1 })} />
                <SmallButton label="Left" icon={ArrowLeft} disabled={!colOk || c <= firstCol} onPress={() => apply(moveCol(rows, c, c - 1), { r, c: c - 1 })} />
                <SmallButton label="Right" icon={ArrowRight} disabled={!colOk || c >= nCols - 1} onPress={() => apply(moveCol(rows, c, c + 1), { r, c: c + 1 })} />
                <SmallButton label="Delete" icon={Trash2} disabled={!colOk || nCols - firstCol <= 1} onPress={() => apply(deleteCol(rows, c), { r, c: Math.min(c, nCols - 2) })} />
            </View>
        </ScrollView>
    );
}

// ---------- Table ----------

export const TableEditModal = memo(function TableEditModal({ open, initial, headerRow, onCancel, onSave }: {
    open: boolean; initial: string[][]; headerRow: boolean; onCancel: () => void; onSave: (rows: string[][]) => void;
}) {
    const [rows, setRows] = useState(initial);
    const [focus, setFocus] = useState<Cell>({ r: 0, c: 0 });
    useEffect(() => { if (open) { setRows(initial); setFocus({ r: 0, c: 0 }); } }, [open, initial]);
    const norm = normalize(rows);
    return (
        <Sheet open={open} onClose={onCancel} title="Edit table" full>
            <Text variant="muted" numberOfLines={1} className="text-xs px-5 pb-1">Tap a cell to select it, tap it again to type. The buttons act on its row and column. Swipe to scroll.</Text>
            <GridTools rows={norm} focus={focus} setRows={setRows} setFocus={setFocus} rowName="Row" colName="Column" />
            <ScrollView className="flex-1 px-5" nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
                <CellGrid rows={norm} onChange={setRows} focus={focus} onFocusCell={setFocus} headerRow={headerRow} />
            </ScrollView>
            <Footer onCancel={onCancel} onSave={() => onSave(norm)} />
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
            <GridTools rows={rows} focus={focus} setRows={setRows} setFocus={setFocus} rowName="Series" colName="Category"
                firstRow={1} firstCol={1} newRowLabel={(n) => `Series ${n}`} newColLabel={(n) => `Item ${n}`} />
            <ScrollView className="flex-1 px-5" nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
                <CellGrid rows={rows} onChange={setRows} focus={focus} onFocusCell={setFocus} headerRow firstColLabel numeric />
            </ScrollView>
            <Footer onCancel={onCancel} onSave={save} />
        </Sheet>
    );
}, skipWhileClosed);
