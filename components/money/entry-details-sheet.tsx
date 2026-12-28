import { monoFont } from "@/components/money/entry-message-sheet";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { messageBankLine, statementDescription } from "@/lib/money/banks";
import { taka, takaBD } from "@/lib/money/format";
import { entryMessage } from "@/lib/money/message";
import { useMoneyApi } from "@/lib/use-money-api";
import * as Clipboard from "expo-clipboard";
import { format } from "date-fns";
import { Copy, Pencil, RotateCcw, TriangleAlert, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { toast } from "sonner-native";
import type { FarmerRow, LogRow } from "./types";

interface EntryDetailsSheetProps {
    open: boolean;
    row: FarmerRow | null;
    logs: LogRow[];
    farmer: { id: string; name: string; code: string | null };
    canEdit: boolean;
    onEdit: (row: FarmerRow) => void;
    onClose: () => void;
}

const DetailLine = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <View className="flex-row items-start justify-between gap-4 py-2.5 border-b border-border">
        <Text className="text-xs text-muted-foreground">{label}</Text>
        {typeof value === "string" ? (
            <Text className="flex-1 text-right text-sm text-foreground">{value}</Text>
        ) : (
            value
        )}
    </View>
);

/** One entry: hero, details, Copy message, Edit / Revert, and its history. */
export function EntryDetailsSheet({ open, row, logs, farmer, canEdit, onEdit, onClose }: EntryDetailsSheetProps) {
    const { orgId, api, utils } = useMoneyApi();
    const [reverting, setReverting] = useState(false);
    const [reason, setReason] = useState("");

    useEffect(() => {
        if (open) {
            setReverting(false);
            setReason("");
        }
    }, [open, row?.entry.id]);

    const revert = api.revertEntry.useMutation({
        onSuccess: async () => {
            await Promise.all([
                utils.list.invalidate(),
                utils.summary.invalidate(),
                utils.farmer.invalidate(),
                utils.availableSales.invalidate(),
            ]);
            setReverting(false);
            setReason("");
            toast.success("Entry reverted");
        },
        onError: (err: { message: string }) => toast.error(err.message),
    });

    if (!row) return null;

    const e = row.entry;
    const isSale = e.purpose === "broiler_sale";
    const active = e.status === "active";
    const amount = row.amount;
    const entryDate = new Date(e.entryDate);
    const purposeLabel = isSale ? "Broiler sale" : e.purpose === "deposit" ? "Deposit" : "Security money";
    // Broiler sales made now carry no bank, and have no message to send.
    const bankLine = e.bankCode ? messageBankLine(e.bankCode, e.fromBankCode, e.bankNote) : null;
    const history = [...logs].sort((a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime());

    const message = isSale || !e.bankCode ? null : entryMessage({
        date: entryDate, farmerCode: farmer.code, accountName: farmer.name, amount,
        bankCharge: e.bankCharge, bankCode: e.bankCode, fromBankCode: e.fromBankCode, bankNote: e.bankNote,
        branchName: e.branchName, purpose: e.purpose,
    });
    const copy = async () => {
        if (!message) return;
        await Clipboard.setStringAsync(message);
        toast.success("Copied");
    };

    const submitRevert = () => {
        const why = reason.trim();
        if (!why || revert.isPending) return;
        revert.mutate({ orgId, entryId: e.id, reason: why });
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen>
            <View className="flex-1">
                <View className="flex-row items-center justify-between px-5 pt-5 pb-3">
                    <Text className="text-lg font-bold text-foreground">Entry</Text>
                    <View className="flex-row items-center gap-5">
                        {!!message && (
                            <Pressable onPress={copy} hitSlop={10} accessibilityLabel="Copy message">
                                <Copy size={20} color="#16a34a" />
                            </Pressable>
                        )}
                        <Pressable onPress={onClose} hitSlop={10}>
                            <X size={22} color="#94a3b8" />
                        </Pressable>
                    </View>
                </View>

                <ScrollView className="flex-1" contentContainerClassName="px-4 pb-8" keyboardShouldPersistTaps="handled">
                    {!active && (
                        <View className="flex-row items-start gap-2 px-3 py-3 mb-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                            <TriangleAlert size={16} color="#d97706" style={{ marginTop: 1 }} />
                            <Text className="flex-1 text-sm font-semibold text-amber-700 dark:text-amber-400">
                                Reverted: {e.revertReason ?? "no reason given"}
                            </Text>
                        </View>
                    )}

                    {/* Hero */}
                    <View className={`items-center px-4 py-5 mb-3 rounded-3xl border border-border bg-card ${active ? "" : "opacity-60"}`}>
                        <Text className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                            {purposeLabel}{e.bankNote ? ` · ${e.bankNote}` : ""}
                        </Text>
                        <Text
                            className={`text-4xl font-extrabold mt-1.5 ${isSale ? "text-destructive" : "text-primary"} ${active ? "" : "line-through"}`}
                        >
                            {isSale ? "+" : "−"}{takaBD(amount)}
                        </Text>
                        <Text className="text-xs text-muted-foreground text-center mt-1.5">
                            {format(entryDate, "dd MMM yyyy")} · {bankLine ? `${bankLine} · ` : ""}{farmer.name}{farmer.code ? ` #${farmer.code}` : ""}
                        </Text>
                    </View>

                    {/* Actions */}
                    {canEdit && active && !reverting && (
                        <View className="flex-row gap-3 mb-4">
                            <Pressable
                                onPress={() => onEdit(row)}
                                className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl border border-border bg-card active:opacity-80"
                            >
                                <Pencil size={16} color="#16a34a" />
                                <Text className="text-sm font-bold text-foreground">Edit</Text>
                            </Pressable>
                            <Pressable
                                onPress={() => setReverting(true)}
                                className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl border border-destructive/40 bg-destructive/10 active:opacity-80"
                            >
                                <RotateCcw size={16} color="#ef4444" />
                                <Text className="text-sm font-bold text-destructive">Revert</Text>
                            </Pressable>
                        </View>
                    )}
                    {canEdit && active && reverting && (
                        <View className="p-3 mb-4 rounded-2xl border border-destructive/40 bg-destructive/5">
                            <Text className="text-sm font-bold text-foreground mb-1">Revert this entry?</Text>
                            <Text className="text-xs text-muted-foreground mb-3">
                                It stays in the list greyed out, leaves the balance and the Excel
                                {isSale ? ", and its sales become free again." : e.purpose === "deposit" ? "." : ", and the security money goes back down."}
                            </Text>
                            <TextInput
                                autoFocus
                                value={reason}
                                onChangeText={setReason}
                                placeholder="Reason (required)"
                                placeholderTextColor="#94a3b8"
                                maxLength={300}
                                className="px-3 py-3 mb-3 rounded-xl border border-border bg-card text-sm text-foreground"
                            />
                            <View className="flex-row gap-3">
                                <Pressable
                                    onPress={() => { setReverting(false); setReason(""); }}
                                    className="flex-1 items-center py-3 rounded-xl border border-border bg-card"
                                >
                                    <Text className="text-sm font-bold text-foreground">Cancel</Text>
                                </Pressable>
                                <Pressable
                                    onPress={submitRevert}
                                    disabled={!reason.trim() || revert.isPending}
                                    className={`flex-1 items-center py-3 rounded-xl bg-destructive ${!reason.trim() ? "opacity-50" : ""}`}
                                >
                                    {revert.isPending ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <Text className="text-sm font-bold text-white">Revert</Text>
                                    )}
                                </Pressable>
                            </View>
                        </View>
                    )}

                    {/* Details */}
                    <View className="mb-4">
                        <DetailLine label="Date" value={format(entryDate, "dd MMM yyyy")} />
                        {!!bankLine && <DetailLine label="Bank" value={bankLine} />}
                        {!!e.bankCode && <DetailLine label="Statement" value={statementDescription(e.bankCode, e.fromBankCode)} />}
                        {!!e.branchName && <DetailLine label="Branch" value={e.branchName} />}
                        {e.bankCharge != null && e.bankCharge > 0 && <DetailLine label="Bank charge" value={`৳${taka(e.bankCharge)}`} />}
                        {isSale && !!e.orderNo && <DetailLine label="Order no" value={e.orderNo} />}
                        <DetailLine label="Balance after" value={active ? takaBD(row.balanceAfter) + (row.balanceAfter > 0 ? " to collect" : row.balanceAfter < 0 ? " in advance" : "") : "—"} />
                        {!!e.note && <DetailLine label="Note (personal)" value={e.note} />}
                    </View>

                    {isSale && e.sales.length > 0 && (
                        <View className="mb-4">
                            <Text className="text-sm font-bold text-foreground mb-1">
                                Sales ({e.sales.length})
                            </Text>
                            {e.sales.map((s) => (
                                <View key={s.saleEventId} className="flex-row items-center justify-between py-2.5 border-b border-border">
                                    <View className="flex-1 min-w-0">
                                        <Text className="text-sm text-foreground">
                                            {format(new Date(s.saleDate), "dd MMM yyyy")} · {taka(s.kg)} kg
                                        </Text>
                                        <Text className="text-xs text-muted-foreground">{s.saleType}</Text>
                                    </View>
                                    <Text className="text-sm font-bold text-foreground">{takaBD(s.amount)}</Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {!!message && (
                        <>
                            <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 ml-0.5">Message</Text>
                            <Pressable onPress={copy} className="p-4 mb-4 rounded-2xl border border-border bg-muted/40 active:opacity-80">
                                <Text style={{ fontFamily: monoFont }} className="text-xs leading-5 text-foreground">{message}</Text>
                                <Text className="text-[11px] text-primary font-semibold mt-2">Tap to copy</Text>
                            </Pressable>
                        </>
                    )}

                    <Text className="text-sm font-bold text-foreground mb-1">History</Text>
                    {history.length === 0 ? (
                        <Text className="text-xs text-muted-foreground py-2">No history yet.</Text>
                    ) : (
                        history.map((h, i) => (
                            <View key={`${h.kind}-${i}`} className="flex-row items-start justify-between gap-3 py-2.5 border-b border-border">
                                <Text className="flex-1 text-xs text-muted-foreground">
                                    <Text className="font-bold text-foreground">
                                        {h.kind === "Reverted" && h.reason ? `Reverted: ${h.reason}` : h.kind}
                                    </Text>
                                    {h.changedByName ? ` by ${h.changedByName}` : ""}
                                </Text>
                                <Text className="text-xs text-muted-foreground">{format(new Date(h.changedAt), "dd MMM, h:mm a")}</Text>
                            </View>
                        ))
                    )}
                </ScrollView>
            </View>
        </BottomSheetModal>
    );
}
