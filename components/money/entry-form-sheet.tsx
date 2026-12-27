import { BankPickerSheet } from "@/components/money/bank-picker-sheet";
import { BranchInput } from "@/components/money/branch-input";
import { monoFont } from "@/components/money/entry-message-sheet";
import { SalesPickerSheet } from "@/components/money/sales-picker-sheet";
import { ConfirmModal } from "@/components/cycles/confirm-modal";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { bankByCode } from "@/lib/money/banks";
import { taka, takaBD } from "@/lib/money/format";
import { entryMessage } from "@/lib/money/message";
import { useMoneyApi } from "@/lib/use-money-api";
import DateTimePicker from "@react-native-community/datetimepicker";
import { format } from "date-fns";
import { Calendar, ChevronDown, X } from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { toast } from "sonner-native";
import type { AvailableSale, FarmerRow, Purpose } from "./types";

interface EntryFormSheetProps {
    open: boolean;
    farmer: { id: string; name: string; code: string | null };
    /** A statement row to edit; omit (or null) for a new entry. */
    editing?: FarmerRow | null;
    onSaved: (message: string) => void;
    onClose: () => void;
}

const BANK_NOTES = ["NPSB", "BFTN", "EFTN", "RTGS"] as const;
type BankNote = (typeof BANK_NOTES)[number];

/** "1,00,000" / "100000" / "1250.5" → number, or null when empty or not a number. */
const parseAmount = (s: string): number | null => {
    const t = s.replace(/[,\s]/g, "");
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
};

const Label = ({ children }: { children: React.ReactNode }) => (
    <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 ml-0.5">{children}</Text>
);

const fieldBox = "h-12 flex-row items-center justify-between px-3 rounded-xl border border-border bg-card";

/** One form for both purposes: Broiler sale (+, picks sales) and Security money (−, typed amount). */
export function EntryFormSheet({ open, farmer, editing, onSaved, onClose }: EntryFormSheetProps) {
    const { orgId, api, utils } = useMoneyApi();
    const editEntry = editing?.entry ?? null;

    const [purpose, setPurpose] = useState<Purpose>("broiler_sale");
    const [sales, setSales] = useState<AvailableSale[]>([]);
    const [amountText, setAmountText] = useState("");
    const [date, setDate] = useState(() => new Date());
    const [bankCode, setBankCode] = useState<string | null>(null);
    const [fromBankCode, setFromBankCode] = useState<string | null>(null);
    const [bankNote, setBankNote] = useState<BankNote | null>(null);
    const [bankChargeText, setBankChargeText] = useState("");
    const [branchName, setBranchName] = useState("");
    const [orderNo, setOrderNo] = useState("");
    const [note, setNote] = useState("");

    const [salesOpen, setSalesOpen] = useState(false);
    const [bankPicker, setBankPicker] = useState<"bank" | "from" | null>(null);
    const [showDate, setShowDate] = useState(false);
    const [confirmOlder, setConfirmOlder] = useState(false);

    // Fill the form each time it opens: from the entry being edited, or blank.
    useEffect(() => {
        if (!open) return;
        const e = editing?.entry;
        setPurpose(e?.purpose ?? "broiler_sale");
        setSales(
            (e?.sales ?? []).map((s) => ({
                saleEventId: s.saleEventId, saleDate: s.saleDate, kg: s.kg, amount: s.amount, saleType: s.saleType,
                cycleName: null, doc: null, olderThanCutoff: false, inThisEntry: true,
            })),
        );
        setAmountText(e?.purpose === "security_money" && e.amount != null ? String(e.amount) : "");
        setDate(e ? new Date(e.entryDate) : new Date());
        setBankCode(e?.bankCode ?? null);
        setFromBankCode(e?.fromBankCode ?? null);
        setBankNote((e?.bankNote as BankNote | null) ?? null);
        setBankChargeText(e?.bankCharge != null ? String(e.bankCharge) : "");
        setBranchName(e?.branchName ?? "");
        setOrderNo(e?.orderNo ?? "");
        setNote(e?.note ?? "");
        setSalesOpen(false);
        setBankPicker(null);
        setShowDate(false);
        // Only when opening (or switching the entry being edited).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, editing?.entry.id]);

    const isSale = purpose === "broiler_sale";
    const salesTotal = sales.reduce((sum, s) => sum + s.amount, 0);
    const salesKg = sales.reduce((sum, s) => sum + s.kg, 0);
    const typedAmount = parseAmount(amountText);
    const amount = isSale ? salesTotal : typedAmount ?? 0;
    const bankCharge = parseAmount(bankChargeText);

    const problem = useMemo(() => {
        if (isSale && sales.length === 0) return "Pick at least one sale";
        if (!isSale && !(typedAmount != null && typedAmount > 0)) return "Enter the amount";
        if (!bankCode) return "Pick the bank";
        if (fromBankCode && !bankNote) return "Pick NPSB, BFTN, EFTN or RTGS";
        if (bankChargeText.trim() && (bankCharge == null || bankCharge < 0)) return "Bank charge must be a number";
        return null;
    }, [isSale, sales.length, typedAmount, bankCode, fromBankCode, bankNote, bankChargeText, bankCharge]);

    const message = entryMessage({
        date, farmerCode: farmer.code, accountName: farmer.name, amount,
        bankCharge: bankCharge && bankCharge > 0 ? bankCharge : null,
        bankCode: bankCode ?? "", fromBankCode, bankNote: fromBankCode ? bankNote : null,
        branchName: branchName.trim() || null, purpose,
    });

    const onSuccess = async () => {
        await Promise.all([
            utils.list.invalidate(),
            utils.summary.invalidate(),
            utils.farmer.invalidate(),
            utils.availableSales.invalidate(),
        ]);
        onSaved(message);
    };
    const onError = (err: { message: string; data?: { code?: string } | null }) => {
        toast.error(err.message);
        if (err.data?.code === "CONFLICT") {
            // A picked sale was just added elsewhere: reload the list and let the officer pick again.
            utils.availableSales.invalidate();
            setSalesOpen(true);
        }
    };
    const submitting = useRef(false);
    const onSettled = () => { submitting.current = false; };
    const create = api.createEntry.useMutation({ onSuccess, onError, onSettled });
    const update = api.updateEntry.useMutation({ onSuccess, onError, onSettled });
    const saving = create.isPending || update.isPending;

    const submit = () => {
        if (submitting.current) return;
        submitting.current = true;
        const common = {
            entryDate: date,
            bankCode: bankCode!,
            fromBankCode,
            bankNote: fromBankCode ? bankNote : null,
            bankCharge: bankCharge && bankCharge > 0 ? bankCharge : null,
            branchName: branchName.trim() || null,
            note: note.trim() || null,
        };
        const entry = isSale
            ? { purpose: "broiler_sale" as const, saleEventIds: sales.map((s) => s.saleEventId), orderNo: orderNo.trim() || null, ...common }
            : { purpose: "security_money" as const, amount: typedAmount!, ...common };
        if (editEntry) update.mutate({ orgId, entryId: editEntry.id, entry });
        else create.mutate({ orgId, farmerId: farmer.id, entry });
    };

    const save = () => {
        if (problem || saving) return;
        const older = isSale && sales.some((s) => s.olderThanCutoff && !s.inThisEntry);
        if (older) {
            setConfirmOlder(true);
            return;
        }
        submit();
    };

    const removeSale = (id: string) => setSales((cur) => cur.filter((s) => s.saleEventId !== id));

    const bankLabel = (code: string | null) => (code ? bankByCode(code)?.name ?? code : null);

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen>
            <View className="flex-1">
                <View className="flex-row items-center justify-between px-5 pt-5 pb-3">
                    <Text className="text-lg font-bold text-foreground">{editEntry ? "Edit entry" : "New entry"}</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>

                <ScrollView className="flex-1" contentContainerClassName="px-4 pb-6" keyboardShouldPersistTaps="handled">
                    {/* Farmer */}
                    <View className="flex-row items-center gap-3 px-3 py-2.5 mb-4 rounded-2xl border border-border bg-card">
                        <View className="w-9 h-9 rounded-full bg-primary/15 items-center justify-center">
                            <Text className="text-xs font-bold text-primary">
                                {farmer.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
                            </Text>
                        </View>
                        <View className="flex-1 min-w-0">
                            <Text className="text-sm font-bold text-foreground" numberOfLines={1}>{farmer.name}</Text>
                            {farmer.code ? (
                                <Text className="text-xs text-muted-foreground">#{farmer.code}</Text>
                            ) : (
                                <Text className="text-xs font-semibold text-amber-600">New farmer</Text>
                            )}
                        </View>
                    </View>

                    {/* Purpose */}
                    <Label>Purpose</Label>
                    <View className={`flex-row gap-2 mb-4 ${editEntry ? "opacity-60" : ""}`}>
                        {(["broiler_sale", "security_money"] as const).map((p) => {
                            const on = purpose === p;
                            const tone = p === "broiler_sale"
                                ? "border-destructive/50 bg-destructive/10"
                                : "border-primary/50 bg-primary/10";
                            return (
                                <Pressable
                                    key={p}
                                    disabled={!!editEntry}
                                    onPress={() => setPurpose(p)}
                                    className={`flex-1 items-center py-3 rounded-xl border ${on ? tone : "border-border bg-card"}`}
                                >
                                    <Text
                                        className={`text-sm font-bold ${on ? (p === "broiler_sale" ? "text-destructive" : "text-primary") : "text-muted-foreground"}`}
                                    >
                                        {p === "broiler_sale" ? "Broiler sale (+)" : "Security money (−)"}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                    {!!editEntry && (
                        <Text className="text-xs text-muted-foreground -mt-2 mb-4 ml-0.5">Purpose can&apos;t be changed.</Text>
                    )}

                    {/* Sales or amount */}
                    {isSale ? (
                        <>
                            <Label>Sales</Label>
                            <Pressable onPress={() => setSalesOpen(true)} className="mb-4 px-3 py-3 rounded-xl border border-border bg-card">
                                <View className="flex-row items-center justify-between">
                                    <Text className={`text-sm ${sales.length ? "font-bold text-foreground" : "text-muted-foreground"}`}>
                                        {sales.length
                                            ? `${sales.length} ${sales.length === 1 ? "sale" : "sales"} · ${taka(salesKg)} kg`
                                            : "Select sales"}
                                    </Text>
                                    <View className="flex-row items-center gap-1">
                                        {sales.length > 0 && <Text className="text-sm font-bold text-destructive">{takaBD(salesTotal)}</Text>}
                                        <ChevronDown size={16} color="#94a3b8" />
                                    </View>
                                </View>
                                {sales.length > 0 && (
                                    <View className="flex-row flex-wrap gap-1.5 mt-2.5">
                                        {sales.map((s) => (
                                            <Pressable
                                                key={s.saleEventId}
                                                onPress={() => removeSale(s.saleEventId)}
                                                hitSlop={4}
                                                className="flex-row items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-full bg-muted"
                                            >
                                                <Text className="text-xs font-semibold text-foreground">
                                                    {format(new Date(s.saleDate), "dd MMM")} · {takaBD(s.amount)}
                                                </Text>
                                                <X size={12} color="#94a3b8" />
                                            </Pressable>
                                        ))}
                                    </View>
                                )}
                            </Pressable>
                        </>
                    ) : (
                        <>
                            <Label>Amount (tk)</Label>
                            <TextInput
                                value={amountText}
                                onChangeText={setAmountText}
                                keyboardType="decimal-pad"
                                placeholder="0"
                                placeholderTextColor="#94a3b8"
                                className="h-14 px-3 mb-4 rounded-xl border border-border bg-card text-2xl font-extrabold text-foreground"
                            />
                        </>
                    )}

                    {/* Date + bank */}
                    <View className="flex-row gap-2 mb-4">
                        <View className="flex-1 min-w-0">
                            <Label>Date</Label>
                            <Pressable onPress={() => setShowDate(true)} className={fieldBox}>
                                <Text className="text-sm text-foreground">{format(date, "dd/MM/yyyy")}</Text>
                                <Calendar size={16} color="#94a3b8" />
                            </Pressable>
                        </View>
                        <View className="flex-1 min-w-0">
                            <Label>Bank name</Label>
                            <Pressable onPress={() => setBankPicker("bank")} className={fieldBox}>
                                <Text numberOfLines={1} className={`flex-1 text-sm ${bankCode ? "text-foreground" : "text-muted-foreground"}`}>
                                    {bankCode ?? "Pick bank"}
                                </Text>
                                <ChevronDown size={16} color="#94a3b8" />
                            </Pressable>
                        </View>
                    </View>
                    {showDate && (
                        <DateTimePicker
                            value={date}
                            mode="date"
                            display="default"
                            onChange={(_, d) => {
                                setShowDate(false);
                                if (d) setDate(d);
                            }}
                        />
                    )}

                    <View className="flex-row gap-2 mb-4">
                        <View className="flex-1 min-w-0">
                            <Label>From bank</Label>
                            <Pressable onPress={() => setBankPicker("from")} className={fieldBox}>
                                <Text numberOfLines={1} className={`flex-1 text-sm ${fromBankCode ? "text-foreground" : "text-muted-foreground"}`}>
                                    {bankLabel(fromBankCode) ?? "Same bank"}
                                </Text>
                                {fromBankCode ? (
                                    <Pressable onPress={() => { setFromBankCode(null); setBankNote(null); }} hitSlop={10}>
                                        <X size={16} color="#94a3b8" />
                                    </Pressable>
                                ) : (
                                    <ChevronDown size={16} color="#94a3b8" />
                                )}
                            </Pressable>
                        </View>
                        <View className="flex-1 min-w-0">
                            <Label>Branch</Label>
                            <BranchInput bankCode={bankCode} value={branchName} onChange={setBranchName} />
                        </View>
                    </View>

                    {!!fromBankCode && (
                        <>
                            <Label>Bank note</Label>
                            <View className="flex-row gap-2 mb-4">
                                {BANK_NOTES.map((n) => {
                                    const on = bankNote === n;
                                    return (
                                        <Pressable
                                            key={n}
                                            onPress={() => setBankNote(n)}
                                            className={`flex-1 items-center py-2.5 rounded-xl border ${on ? "border-primary/50 bg-primary/10" : "border-border bg-card"}`}
                                        >
                                            <Text className={`text-xs font-bold ${on ? "text-primary" : "text-muted-foreground"}`}>{n}</Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </>
                    )}

                    <View className="flex-row gap-2 mb-4">
                        <View className="flex-1 min-w-0">
                            <Label>Bank charge</Label>
                            <TextInput
                                value={bankChargeText}
                                onChangeText={setBankChargeText}
                                keyboardType="decimal-pad"
                                placeholder="0"
                                placeholderTextColor="#94a3b8"
                                className="h-12 px-3 rounded-xl border border-border bg-card text-sm text-foreground"
                            />
                        </View>
                        {isSale && (
                            <View className="flex-1 min-w-0">
                                <Label>Order no</Label>
                                <TextInput
                                    value={orderNo}
                                    onChangeText={setOrderNo}
                                    placeholder="Optional"
                                    placeholderTextColor="#94a3b8"
                                    autoCorrect={false}
                                    autoCapitalize="characters"
                                    className="h-12 px-3 rounded-xl border border-border bg-card text-sm text-foreground"
                                />
                            </View>
                        )}
                    </View>

                    <Label>Note (personal)</Label>
                    <TextInput
                        value={note}
                        onChangeText={setNote}
                        placeholder="Only you see this"
                        placeholderTextColor="#94a3b8"
                        multiline
                        className="min-h-12 px-3 py-3 mb-4 rounded-xl border border-border bg-card text-sm text-foreground"
                    />

                    <Label>Message</Label>
                    <View className="p-4 rounded-2xl border border-border bg-muted/40">
                        <Text style={{ fontFamily: monoFont }} className="text-xs leading-5 text-foreground">{message}</Text>
                    </View>
                </ScrollView>

                <View className="px-4 pt-3 pb-6 border-t border-border bg-card">
                    {!!problem && <Text className="text-xs text-muted-foreground text-center mb-2">{problem}</Text>}
                    <Pressable
                        onPress={save}
                        disabled={!!problem || saving}
                        className={`h-12 rounded-xl items-center justify-center active:opacity-80 ${isSale ? "bg-destructive" : "bg-primary"} ${problem ? "opacity-50" : ""}`}
                    >
                        {saving ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <Text className="text-base font-extrabold text-white">
                                Save · {isSale ? "+" : "−"}{takaBD(amount)}
                            </Text>
                        )}
                    </Pressable>
                </View>
            </View>

            <SalesPickerSheet
                open={salesOpen}
                farmerId={farmer.id}
                entryId={editEntry?.id}
                selected={sales.map((s) => s.saleEventId)}
                onDone={(_, picked) => {
                    setSales(picked);
                    setSalesOpen(false);
                }}
                onClose={() => setSalesOpen(false)}
            />
            <BankPickerSheet
                open={bankPicker !== null}
                title={bankPicker === "from" ? "From bank" : "Bank name"}
                selected={bankPicker === "from" ? fromBankCode : bankCode}
                allowNone={bankPicker === "from"}
                onPick={(code) => {
                    if (bankPicker === "from") {
                        setFromBankCode(code);
                        if (!code) setBankNote(null);
                    } else if (code) {
                        if (code !== bankCode) setBranchName("");
                        setBankCode(code);
                    }
                    setBankPicker(null);
                }}
                onClose={() => setBankPicker(null)}
            />
            <ConfirmModal
                visible={confirmOlder}
                title="Sale before opening date"
                description="This sale is before the opening balance date. It should already be inside the opening balance. Add it anyway?"
                confirmText="Add anyway"
                onConfirm={() => {
                    setConfirmOlder(false);
                    submit();
                }}
                onCancel={() => setConfirmOlder(false)}
            />
        </BottomSheetModal>
    );
}
