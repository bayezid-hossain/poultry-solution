import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import type { ChartSeries } from "@/lib/presentation/model";
import type { LucideIcon } from "lucide-react-native";
import { Minus, Plus } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

// The editor runs in landscape; on iOS a Modal only shows in orientations it lists.
const ORIENTATIONS = ["portrait", "landscape", "landscape-left", "landscape-right"] as const;

function Sheet({ open, onClose, title, children, full }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; full?: boolean }) {
    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen={full} supportedOrientations={[...ORIENTATIONS]}>
            <View className="px-5 pt-5 pb-2">
                <Text className="text-lg font-bold text-foreground">{title}</Text>
            </View>
            {children}
        </BottomSheetModal>
    );
}

function Footer({ onCancel, onSave, saveLabel = "Save" }: { onCancel: () => void; onSave: () => void; saveLabel?: string }) {
    return (
        <View className="flex-row gap-3 px-5 pt-2 pb-6">
            <Button variant="outline" className="flex-1 h-11 rounded-xl" onPress={onCancel}>
                <Text className="font-bold">Cancel</Text>
            </Button>
            <Button className="flex-1 h-11 rounded-xl" onPress={onSave}>
                <Text className="font-bold">{saveLabel}</Text>
            </Button>
        </View>
    );
}

// ---------- Action sheet (Android Alert holds at most 3 buttons) ----------

export type SheetAction = { label: string; icon?: LucideIcon; destructive?: boolean; onPress: () => void };

export function ActionSheet({ open, title, actions, onClose }: { open: boolean; title: string; actions: SheetAction[]; onClose: () => void }) {
    return (
        <Sheet open={open} onClose={onClose} title={title}>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24 }}>
                {actions.map((a) => (
                    <Pressable
                        key={a.label}
                        accessibilityRole="button"
                        onPress={() => {
                            onClose();
                            a.onPress();
                        }}
                        className="flex-row items-center gap-3 px-3 min-h-[48px] rounded-xl active:bg-accent"
                    >
                        {a.icon && <Icon as={a.icon} size={20} className={a.destructive ? "text-destructive" : "text-foreground"} />}
                        <Text className={`text-base ${a.destructive ? "text-destructive" : "text-foreground"}`}>{a.label}</Text>
                    </Pressable>
                ))}
            </ScrollView>
        </Sheet>
    );
}

// ---------- Text ----------

export function TextEditModal({ open, initial, onCancel, onSave }: { open: boolean; initial: string; onCancel: () => void; onSave: (text: string) => void }) {
    const [text, setText] = useState(initial);
    useEffect(() => { if (open) setText(initial); }, [open, initial]);
    return (
        <Sheet open={open} onClose={onCancel} title="Edit text" full>
            <View className="flex-1 px-5">
                <TextInput
                    value={text}
                    onChangeText={setText}
                    multiline
                    autoFocus
                    textAlignVertical="top"
                    className="flex-1 rounded-xl border border-border bg-background p-3 text-base text-foreground"
                />
            </View>
            <Footer onCancel={onCancel} onSave={() => onSave(text)} />
        </Sheet>
    );
}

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

function CellGrid({ rows, onChange, headerRow, firstColLabel, numeric }: {
    rows: string[][]; onChange: (rows: string[][]) => void; headerRow?: boolean; firstColLabel?: boolean; numeric?: boolean;
}) {
    const set = (i: number, j: number, v: string) => onChange(rows.map((r, ri) => (ri !== i ? r : r.map((c, cj) => (cj === j ? v : c)))));
    return (
        <ScrollView horizontal keyboardShouldPersistTaps="handled">
            <View>
                {rows.map((r, i) => (
                    <View key={i} className="flex-row">
                        {r.map((c, j) => {
                            const head = (headerRow && i === 0) || (firstColLabel && j === 0);
                            return (
                                <TextInput
                                    key={j}
                                    value={c}
                                    onChangeText={(v) => set(i, j, v)}
                                    keyboardType={numeric && !head ? "numbers-and-punctuation" : "default"}
                                    style={{ width: CELL_W }}
                                    className={`h-10 border border-border px-2 text-sm text-foreground ${head ? "bg-muted font-bold" : "bg-background"}`}
                                />
                            );
                        })}
                    </View>
                ))}
            </View>
        </ScrollView>
    );
}

// ---------- Table ----------

export function TableEditModal({ open, initial, headerRow, onCancel, onSave }: {
    open: boolean; initial: string[][]; headerRow: boolean; onCancel: () => void; onSave: (rows: string[][]) => void;
}) {
    const [rows, setRows] = useState(initial);
    useEffect(() => { if (open) setRows(initial); }, [open, initial]);
    const cols = Math.max(1, ...rows.map((r) => r.length));
    const norm = rows.map((r) => [...r, ...Array(cols - r.length).fill("")]);
    return (
        <Sheet open={open} onClose={onCancel} title="Edit table" full>
            <View className="flex-row flex-wrap gap-2 px-5 pb-3">
                <SmallButton label="Row" icon={Plus} onPress={() => setRows([...norm, Array(cols).fill("")])} />
                <SmallButton label="Row" icon={Minus} disabled={norm.length <= 1} onPress={() => setRows(norm.slice(0, -1))} />
                <SmallButton label="Column" icon={Plus} onPress={() => setRows(norm.map((r) => [...r, ""]))} />
                <SmallButton label="Column" icon={Minus} disabled={cols <= 1} onPress={() => setRows(norm.map((r) => r.slice(0, -1)))} />
            </View>
            <ScrollView className="flex-1 px-5" keyboardShouldPersistTaps="handled">
                <CellGrid rows={norm} onChange={setRows} headerRow={headerRow} />
            </ScrollView>
            <Footer onCancel={onCancel} onSave={() => onSave(norm)} />
        </Sheet>
    );
}

// ---------- Chart ----------

const toCell = (v: number | null) => (v == null ? "" : String(v));
const parseNum = (s: string): number | null => {
    const t = s.trim().replace(/,/g, "");
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
};

// Grid layout: first row = ["", ...categories]; each following row = [series name, ...values].
export function ChartEditModal({ open, categories, series, onCancel, onSave }: {
    open: boolean; categories: string[]; series: ChartSeries[]; onCancel: () => void;
    onSave: (data: { categories: string[]; series: ChartSeries[] }) => void;
}) {
    const build = () => [["Series", ...categories], ...series.map((s) => [s.name, ...categories.map((_, i) => toCell(s.values[i] ?? null))])];
    const [rows, setRows] = useState<string[][]>(build);
    useEffect(() => { if (open) setRows(build()); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    const cols = rows[0]?.length ?? 1;
    const save = () => {
        const cats = rows[0].slice(1);
        onSave({
            categories: cats,
            series: rows.slice(1).map((r, i) => ({ name: r[0] || `Series ${i + 1}`, values: cats.map((_, j) => parseNum(r[j + 1] ?? "")) })),
        });
    };
    return (
        <Sheet open={open} onClose={onCancel} title="Edit chart data" full>
            <View className="flex-row flex-wrap gap-2 px-5 pb-3">
                <SmallButton label="Category" icon={Plus} onPress={() => setRows(rows.map((r, i) => [...r, i === 0 ? `Item ${cols}` : ""]))} />
                <SmallButton label="Category" icon={Minus} disabled={cols <= 2} onPress={() => setRows(rows.map((r) => r.slice(0, -1)))} />
                <SmallButton label="Series" icon={Plus} onPress={() => setRows([...rows, [`Series ${rows.length}`, ...Array(cols - 1).fill("")]])} />
                <SmallButton label="Series" icon={Minus} disabled={rows.length <= 2} onPress={() => setRows(rows.slice(0, -1))} />
            </View>
            <Text variant="muted" className="text-xs px-5 pb-2">First row: category names. Each other row: series name, then its values. Leave a value empty for no data.</Text>
            <ScrollView className="flex-1 px-5" keyboardShouldPersistTaps="handled">
                <CellGrid rows={rows} onChange={setRows} headerRow firstColLabel numeric />
            </ScrollView>
            <Footer onCancel={onCancel} onSave={save} />
        </Sheet>
    );
}
