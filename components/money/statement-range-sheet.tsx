import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Text } from "@/components/ui/text";
import { saveWorkbook, shareFile } from "@/lib/export";
import { ddmmyyyy } from "@/lib/money/format";
import { buildStatementSheet, type SheetRow } from "@/lib/money/statement-sheet";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import DateTimePicker from "@react-native-community/datetimepicker";
import { format } from "date-fns";
import { CalendarIcon, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { toast } from "sonner-native";
import XLSX from "xlsx-js-style";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

interface StatementRangeSheetProps {
    open: boolean;
    farmer: { id: string; name: string; code: string | null };
    /** Default "from": the account's cutoff date. */
    defaultFrom: Date;
    onClose: () => void;
}

function DateField({ label, value, onChange, minimumDate }: { label: string; value: Date; onChange: (d: Date) => void; minimumDate?: Date }) {
    const [show, setShow] = useState(false);
    return (
        <View className="flex-1 gap-1.5">
            <Text className="text-sm font-semibold">{label}</Text>
            <Pressable onPress={() => setShow(true)} className="h-12 rounded-xl flex-row items-center px-3 border border-border bg-card">
                <CalendarIcon size={16} color="#94a3b8" />
                <Text className="ml-2 text-foreground">{format(value, "dd MMM yyyy")}</Text>
            </Pressable>
            {show && (
                <DateTimePicker
                    value={value}
                    mode="date"
                    display="default"
                    minimumDate={minimumDate}
                    onChange={(_e: unknown, d?: Date) => {
                        setShow(false);
                        if (d) onChange(d);
                    }}
                />
            )}
        </View>
    );
}

export function StatementRangeSheet({ open, farmer, defaultFrom, onClose }: StatementRangeSheetProps) {
    const { orgId, utils } = useMoneyApi();
    const moneyUtils = utils as ReturnType<typeof trpc.useUtils>["officer"]["money"];
    const [from, setFrom] = useState(defaultFrom);
    const [to, setTo] = useState(() => new Date());
    const [busy, setBusy] = useState(false);

    const defaultFromMs = defaultFrom.getTime();
    useEffect(() => {
        if (open) {
            setFrom(new Date(defaultFromMs));
            setTo(new Date());
        }
    }, [open, defaultFromMs]);

    const download = async () => {
        if (from > to) {
            toast.error("From date is after To date");
            return;
        }
        setBusy(true);
        try {
            const s = await moneyUtils.statement.fetch({ orgId, farmerId: farmer.id, from, to });
            const ws = buildStatementSheet({
                farmer: s.farmer,
                preparedBy: s.preparedBy ?? "",
                printedOn: new Date(),
                from,
                to,
                opening: s.opening,
                rows: s.rows.map((r: SheetRow) => ({ ...r, date: new Date(r.date) })),
                totalKg: s.totalKg,
                closing: s.closing,
            });
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Statement");
            const title = `Statement ${farmer.code ?? farmer.name} ${ddmmyyyy(from)}-${ddmmyyyy(to)}`;
            const uri = await saveWorkbook(wb, title);
            await shareFile(uri, title, XLSX_MIME);
            onClose();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not make the statement");
        } finally {
            setBusy(false);
        }
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()}>
            <View className="px-5 pt-5 pb-6">
                <View className="flex-row items-center justify-between mb-1">
                    <Text className="text-lg font-bold text-foreground">Statement</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                <Text className="text-xs text-muted-foreground mb-4">Excel customer statement for the period.</Text>
                <View className="flex-row gap-3">
                    <DateField label="From" value={from} onChange={setFrom} />
                    <DateField label="To" value={to} onChange={setTo} minimumDate={from} />
                </View>
                <Pressable
                    onPress={download}
                    disabled={busy}
                    className="mt-5 py-3.5 rounded-xl bg-primary items-center active:opacity-80"
                >
                    {busy ? <ActivityIndicator color="#fff" /> : <Text className="text-base font-bold text-white">⬇ Download</Text>}
                </Pressable>
            </View>
        </BottomSheetModal>
    );
}
