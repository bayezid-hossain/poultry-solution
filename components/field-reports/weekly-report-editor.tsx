import { ConfirmModal } from "@/components/cycles/confirm-modal";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Text } from "@/components/ui/text";
import { ensureInternalDirectory, getDatePath, getVersionedFileName, shareFile } from "@/lib/export";
import {
    buildWeeklySheet, durationTitle, weekDays, weeklyFileName, weeklyTotals, weekStartFor, WEEKLY_DEFAULTS,
    type WeeklyDay,
} from "@/lib/field-reports/weekly";
import { trpc } from "@/lib/trpc";
import DateTimePicker from "@react-native-community/datetimepicker";
import { File, Paths } from "expo-file-system";
import { Calendar, Download, Save, Trash2, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";
import { toast } from "sonner-native";
import XLSX from "xlsx-js-style";
import { ymdOf, type WeeklyPrefill, type WeeklyReport } from "./weekly-types";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type DayRow = { date: string; newFarm: string; oldFarm: string };
type Texts = { feedCondition: string; marketCondition: string; docPlan: string; remarks: string };

interface WeeklyReportEditorProps {
    open: boolean;
    orgId: string;
    /** Week to open (a Saturday). Ignored when `report` is given. */
    weekStart: string;
    /** A saved report to open. Required for management (read-only). */
    report?: WeeklyReport | null;
    /** Management: view + export only. */
    readOnly?: boolean;
    onClose: () => void;
}

const Label = ({ children }: { children: React.ReactNode }) => (
    <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 ml-0.5">{children}</Text>
);

const mdy = (s: string) => { const [y, m, d] = s.split("-"); return `${m}/${d}/${y}`; };
const toDate = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const count = (s: string) => (s.trim() === "" ? 0 : parseInt(s, 10) || 0);
const toRows = (days: WeeklyDay[]): DayRow[] => days.map((d) => ({ date: ymdOf(d.date), newFarm: String(d.newFarm ?? 0), oldFarm: String(d.oldFarm ?? 0) }));
const blankRows = (ws: string): DayRow[] => weekDays(ws).map((date) => ({ date, newFarm: "0", oldFarm: "0" }));
const textsOf = (r: Texts): Texts => ({
    feedCondition: r.feedCondition || WEEKLY_DEFAULTS.feedCondition,
    marketCondition: r.marketCondition || WEEKLY_DEFAULTS.marketCondition,
    docPlan: r.docPlan || WEEKLY_DEFAULTS.docPlan,
    remarks: r.remarks || WEEKLY_DEFAULTS.remarks,
});

/** Keeps the name readable (spaces, hyphens); only strips characters file systems reject. */
const safeName = (name: string) => name.replace(/\.xlsx$/i, "").replace(/[\\/:*?"<>|]/g, "").trim() || "Weekly report";

export function WeeklyReportEditor({ open, orgId, weekStart: initialWeek, report, readOnly = false, onClose }: WeeklyReportEditorProps) {
    const utils = trpc.useUtils();
    const { data: session } = trpc.auth.getSession.useQuery(undefined, { enabled: !readOnly });

    const [weekStart, setWeekStart] = useState(initialWeek);
    const [rows, setRows] = useState<DayRow[]>(() => blankRows(initialWeek));
    const [texts, setTexts] = useState<Texts>(WEEKLY_DEFAULTS);
    const [savedId, setSavedId] = useState<string | null>(null);
    const [justSaved, setJustSaved] = useState(false);
    // Unsaved edits since the last load/save. Excel is only made from a saved, unchanged report.
    const [dirty, setDirty] = useState(false);
    const [loading, setLoading] = useState(false);
    const [showPicker, setShowPicker] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const submitting = useRef(false);
    const loadSeq = useRef(0);

    const applyReport = (r: WeeklyReport) => {
        setWeekStart(ymdOf(r.weekStart));
        setRows(toRows(r.days));
        setTexts(textsOf(r));
        setSavedId(r.id);
        setDirty(false);
    };

    /** Officer: load counts + text defaults for a week; a saved report for that week wins. */
    const loadWeek = async (ws: string) => {
        const seq = ++loadSeq.current;
        setWeekStart(ws);
        setRows(blankRows(ws));
        setSavedId(null);
        setJustSaved(false);
        setDirty(false);
        setLoading(true);
        try {
            const p = (await utils.officer.weeklyReports.prefill.fetch({ orgId, weekStart: ws }, { staleTime: 0 })) as unknown as WeeklyPrefill;
            if (seq !== loadSeq.current) return;
            if (p.existing) applyReport(p.existing);
            else {
                setRows(toRows(p.days));
                setTexts(textsOf(p));
            }
        } catch (e) {
            if (seq === loadSeq.current) toast.error(e instanceof Error ? e.message : "Could not load the week");
        } finally {
            if (seq === loadSeq.current) setLoading(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        setJustSaved(false);
        setConfirmDelete(false);
        if (report) {
            loadSeq.current++;
            setLoading(false);
            applyReport(report);
        } else if (!readOnly && orgId) {
            loadWeek(initialWeek);
        }
        // Re-initialise only when the sheet opens or the target changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, report?.id, initialWeek, orgId]);

    const save = trpc.officer.weeklyReports.save.useMutation({
        onSuccess: (data) => {
            const r = data as unknown as WeeklyReport;
            setSavedId(r.id);
            setJustSaved(true);
            setDirty(false);
            utils.officer.weeklyReports.list.invalidate();
            utils.officer.weeklyReports.prefill.invalidate();
            toast.success("Weekly report saved");
        },
        onError: (e) => toast.error(e.message),
        onSettled: () => { submitting.current = false; },
    });

    const remove = trpc.officer.weeklyReports.delete.useMutation({
        onSuccess: () => {
            utils.officer.weeklyReports.list.invalidate();
            utils.officer.weeklyReports.prefill.invalidate();
            toast.success("Weekly report deleted");
            setConfirmDelete(false);
            onClose();
        },
        onError: (e) => toast.error(e.message),
    });

    const days: WeeklyDay[] = rows.map((r) => ({ date: r.date, newFarm: count(r.newFarm), oldFarm: count(r.oldFarm) }));
    const totals = weeklyTotals(days);
    const weekEnd = weekDays(weekStart)[5];
    const emptyField = (Object.entries(texts) as [keyof Texts, string][]).find(([, v]) => !v.trim());
    const FIELD_NAMES: Record<keyof Texts, string> = { feedCondition: "Feed Condition", marketCondition: "Market Condition", docPlan: "DOC Plan", remarks: "Remarks" };
    const saveProblem = emptyField ? `${FIELD_NAMES[emptyField[0]]} can't be empty` : null;
    const canSave = !readOnly && !loading && !saveProblem && !save.isPending;

    const edit = () => { setJustSaved(false); setDirty(true); };
    const setCount = (i: number, key: "newFarm" | "oldFarm", v: string) => {
        edit();
        const clean = v.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
        setRows((cur) => cur.map((r, k) => (k === i ? { ...r, [key]: clean } : r)));
    };
    const setText = (key: keyof Texts, v: string) => { edit(); setTexts((t) => ({ ...t, [key]: v })); };

    const onSave = () => {
        if (!canSave || submitting.current) return;
        submitting.current = true;
        save.mutate({
            orgId,
            weekStart,
            days,
            feedCondition: texts.feedCondition.trim(),
            marketCondition: texts.marketCondition.trim(),
            docPlan: texts.docPlan.trim(),
            remarks: texts.remarks.trim(),
        });
    };

    // User (2026-12-27): the Excel must come from a saved report.
    const exportBlock = readOnly ? null : !savedId ? "Save the report first" : dirty ? "Save your changes first" : null;

    const onExport = async () => {
        if (exportBlock) {
            toast.error(exportBlock);
            return;
        }
        if (exporting) return;
        setExporting(true);
        try {
            const ws = buildWeeklySheet({ weekStart, weekEnd, days, ...texts });
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Weekly report");
            const officerName = (readOnly ? report?.officerName : session?.user?.name) || report?.officerName || "Officer";
            const base = safeName(weeklyFileName(officerName, weekStart));
            const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
            const dir = await ensureInternalDirectory(Paths.document, getDatePath());
            const file = new File(dir, await getVersionedFileName(dir, base, "xlsx"));
            await file.write(bytes);
            await shareFile(file.uri, base, XLSX_MIME, "org.openxmlformats.spreadsheetml.sheet");
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not make the Excel file");
        } finally {
            setExporting(false);
        }
    };

    const status = readOnly
        ? `By ${report?.officerName ?? "officer"} · view only`
        : loading ? "Loading week…"
        : justSaved ? "Saved"
        : savedId ? "Saved report — editing"
        : "New report — not saved yet";

    const cellInput = "h-10 mx-1 my-1 rounded-lg border border-border bg-card text-center text-base font-bold text-foreground";
    const area = "min-h-20 px-3 py-3 mb-4 rounded-xl border border-border bg-card text-sm text-foreground";

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen>
            <View className="flex-1">
                {/* Top bar */}
                <View className="flex-row items-center px-4 pt-5 pb-3 border-b border-border gap-2">
                    <Pressable onPress={onClose} hitSlop={10} className="w-9 h-9 items-center justify-center">
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                    <Text className="flex-1 text-lg font-bold text-foreground" numberOfLines={1}>Weekly report</Text>
                    <Pressable
                        onPress={onExport}
                        disabled={exporting || loading}
                        className={`h-9 px-3 flex-row items-center gap-1.5 rounded-xl border border-border active:opacity-70 ${exportBlock ? "opacity-40" : ""}`}
                    >
                        {exporting ? <ActivityIndicator size="small" /> : <Download size={16} color="#16a34a" />}
                        <Text className="text-xs font-bold text-foreground">Excel</Text>
                    </Pressable>
                    {!readOnly && (
                        <Pressable
                            onPress={onSave}
                            disabled={!canSave}
                            className={`h-9 px-4 flex-row items-center gap-1.5 rounded-xl bg-primary active:opacity-80 ${canSave ? "" : "opacity-40"}`}
                        >
                            {save.isPending ? <ActivityIndicator size="small" color="#fff" /> : <Save size={16} color="#fff" />}
                            <Text className="text-xs font-bold text-white">Save</Text>
                        </Pressable>
                    )}
                </View>

                <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="p-4 pb-16">
                    {/* Week */}
                    <View className="flex-row items-center justify-between mb-1 gap-2">
                        <Text className="flex-1 text-base font-extrabold text-foreground">{durationTitle(weekStart, weekEnd)}</Text>
                        {!readOnly && (
                            <Pressable
                                onPress={() => setShowPicker(true)}
                                disabled={save.isPending}
                                className="h-9 px-3 flex-row items-center gap-1.5 rounded-xl border border-border active:opacity-70"
                            >
                                <Calendar size={14} color="#94a3b8" />
                                <Text className="text-xs font-bold text-foreground">Change week</Text>
                            </Pressable>
                        )}
                    </View>
                    <Text className={`text-xs mb-4 ${justSaved ? "text-emerald-600 font-bold" : "text-muted-foreground"}`}>{status}</Text>
                    {showPicker && (
                        <DateTimePicker
                            value={toDate(weekStart)}
                            mode="date"
                            display="default"
                            onChange={(_e: unknown, d?: Date) => {
                                setShowPicker(false);
                                if (!d) return;
                                const ws = weekStartFor(d);
                                if (ws !== weekStart) loadWeek(ws);
                            }}
                        />
                    )}

                    {/* Table */}
                    <View className="rounded-xl border border-border overflow-hidden mb-5">
                        <View className="flex-row bg-muted/50 border-b border-border">
                            <Text className="flex-[1.3] py-2 px-2 text-xs font-bold text-foreground">Date</Text>
                            <Text className="flex-1 py-2 text-xs font-bold text-foreground text-center">New Farm</Text>
                            <Text className="flex-1 py-2 text-xs font-bold text-foreground text-center">Old Farm</Text>
                        </View>
                        {rows.map((r, i) => (
                            <View key={r.date} className="flex-row items-center border-b border-border">
                                <Text className="flex-[1.3] px-2 text-sm text-foreground">{mdy(r.date)}</Text>
                                <View className="flex-1">
                                    <TextInput
                                        value={r.newFarm}
                                        onChangeText={(v) => setCount(i, "newFarm", v)}
                                        keyboardType="number-pad"
                                        editable={!readOnly && !loading}
                                        selectTextOnFocus
                                        placeholder="0"
                                        placeholderTextColor="#94a3b8"
                                        className={cellInput}
                                    />
                                </View>
                                <View className="flex-1">
                                    <TextInput
                                        value={r.oldFarm}
                                        onChangeText={(v) => setCount(i, "oldFarm", v)}
                                        keyboardType="number-pad"
                                        editable={!readOnly && !loading}
                                        selectTextOnFocus
                                        placeholder="0"
                                        placeholderTextColor="#94a3b8"
                                        className={cellInput}
                                    />
                                </View>
                            </View>
                        ))}
                        <View className="flex-row items-center bg-muted/30 border-b border-border">
                            <Text className="flex-[1.3] py-2.5 px-2 text-sm font-bold text-foreground">Total</Text>
                            <Text className="flex-1 py-2.5 text-base font-extrabold text-foreground text-center">{totals.newTotal}</Text>
                            <Text className="flex-1 py-2.5 text-base font-extrabold text-foreground text-center">{totals.oldTotal}</Text>
                        </View>
                        <View className="flex-row items-center bg-primary/10">
                            <Text className="flex-[1.3] py-2.5 px-2 text-sm font-bold text-foreground">Grand Total</Text>
                            <Text className="flex-[2] py-2.5 text-lg font-black text-primary text-center">{totals.grandTotal}</Text>
                        </View>
                    </View>

                    {/* Text fields */}
                    <Label>Feed Condition</Label>
                    <TextInput value={texts.feedCondition} onChangeText={(v) => setText("feedCondition", v)} multiline editable={!readOnly && !loading} textAlignVertical="top" className={area} />
                    <Label>Market Condition</Label>
                    <TextInput value={texts.marketCondition} onChangeText={(v) => setText("marketCondition", v)} multiline editable={!readOnly && !loading} textAlignVertical="top" className={area} />
                    <Label>DOC Plan</Label>
                    <TextInput
                        value={texts.docPlan}
                        onChangeText={(v) => setText("docPlan", v)}
                        keyboardType="numeric"
                        editable={!readOnly && !loading}
                        className="h-12 px-3 mb-4 rounded-xl border border-border bg-card text-base font-bold text-foreground"
                    />
                    <Label>Remarks</Label>
                    <TextInput value={texts.remarks} onChangeText={(v) => setText("remarks", v)} multiline editable={!readOnly && !loading} textAlignVertical="top" className={area} />

                    {!readOnly && saveProblem && (
                        <Text className="text-xs font-bold text-destructive mb-4">{saveProblem} — fill it in to save.</Text>
                    )}

                    {!readOnly && savedId && (
                        <Pressable
                            onPress={() => setConfirmDelete(true)}
                            className="mt-2 h-11 flex-row items-center justify-center gap-2 rounded-xl border border-destructive/40 active:opacity-70"
                        >
                            <Trash2 size={16} color="#ef4444" />
                            <Text className="text-sm font-bold text-destructive">Delete this report</Text>
                        </Pressable>
                    )}
                </ScrollView>
            </View>

            <ConfirmModal
                visible={confirmDelete}
                title="Delete weekly report?"
                description={`${durationTitle(weekStart, weekEnd)} will be deleted. This can't be undone.`}
                confirmText="Delete"
                destructive
                isLoading={remove.isPending}
                onConfirm={() => savedId && !remove.isPending && remove.mutate({ orgId, id: savedId })}
                onCancel={() => setConfirmDelete(false)}
            />
        </BottomSheetModal>
    );
}

