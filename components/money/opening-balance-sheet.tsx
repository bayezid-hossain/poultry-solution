import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Text } from "@/components/ui/text";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import DateTimePicker from "@react-native-community/datetimepicker";
import { format } from "date-fns";
import { CalendarIcon, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { toast } from "sonner-native";

interface OpeningBalanceSheetProps {
    open: boolean;
    farmerId: string;
    /** Present when editing an existing account; absent the first time. */
    initial?: { openingBalance: number; cutoffDate: Date } | null;
    onDone: () => void;
    onClose: () => void;
}

const startOfDay = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
};

export function OpeningBalanceSheet({ open, farmerId, initial, onDone, onClose }: OpeningBalanceSheetProps) {
    const { orgId, api, utils } = useMoneyApi();
    const money = api as typeof trpc.officer.money;
    const moneyUtils = utils as ReturnType<typeof trpc.useUtils>["officer"]["money"];

    const [advance, setAdvance] = useState(false);
    const [amount, setAmount] = useState("");
    const [date, setDate] = useState(() => startOfDay(new Date()));
    const [showPicker, setShowPicker] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Reset when the sheet opens; depend on values, not the object, so a refetch doesn't wipe typing.
    const initialBalance = initial?.openingBalance ?? null;
    const initialCutoffMs = initial ? new Date(initial.cutoffDate).getTime() : null;
    useEffect(() => {
        if (!open) return;
        setError(null);
        setShowPicker(false);
        if (initialBalance !== null && initialCutoffMs !== null) {
            setAdvance(initialBalance < 0);
            setAmount(initialBalance === 0 ? "" : String(Math.abs(initialBalance)));
            setDate(new Date(initialCutoffMs));
        } else {
            setAdvance(false);
            setAmount("");
            setDate(startOfDay(new Date()));
        }
    }, [open, initialBalance, initialCutoffMs]);

    const onSuccess = async () => {
        await Promise.all([moneyUtils.farmer.invalidate(), moneyUtils.list.invalidate(), moneyUtils.summary.invalidate()]);
        toast.success(initial ? "Opening balance updated" : "Opening balance saved");
        onDone();
    };
    const onError = (err: { message: string }) => setError(err.message);
    const submitting = useRef(false);
    const onSettled = () => { submitting.current = false; };
    const openMut = money.openAccount.useMutation({ onSuccess, onError, onSettled });
    const updateMut = money.updateAccount.useMutation({ onSuccess, onError, onSettled });
    const pending = openMut.isPending || updateMut.isPending;

    const parsed = amount.trim() === "" ? 0 : Number(amount.replace(/,/g, ""));
    const valid = Number.isFinite(parsed) && parsed >= 0;

    const save = () => {
        if (submitting.current) return;
        if (!valid) {
            setError("Enter a valid amount");
            return;
        }
        setError(null);
        submitting.current = true;
        const openingBalance = advance ? -parsed : parsed;
        if (initial) updateMut.mutate({ orgId, farmerId, openingBalance, cutoffDate: date });
        else openMut.mutate({ orgId, farmerId, openingBalance, cutoffDate: date });
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()}>
            <View className="px-5 pt-5 pb-6">
                <View className="flex-row items-center justify-between mb-1">
                    <Text className="text-lg font-bold text-foreground">Opening balance</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                <Text className="text-xs text-muted-foreground mb-4">
                    What the farmer owed or had in advance before you started Money info.
                </Text>

                <View className="flex-row gap-2 mb-3">
                    <Pressable
                        onPress={() => setAdvance(false)}
                        className={`flex-1 py-2.5 rounded-xl border items-center ${!advance ? "bg-destructive/10 border-destructive" : "border-border"}`}
                    >
                        <Text className={`font-semibold ${!advance ? "text-destructive" : "text-muted-foreground"}`}>Farmer owes (+)</Text>
                    </Pressable>
                    <Pressable
                        onPress={() => setAdvance(true)}
                        className={`flex-1 py-2.5 rounded-xl border items-center ${advance ? "bg-primary/10 border-primary" : "border-border"}`}
                    >
                        <Text className={`font-semibold ${advance ? "text-primary" : "text-muted-foreground"}`}>Farmer in advance (−)</Text>
                    </Pressable>
                </View>

                <Text className="text-sm font-semibold mb-1.5">Amount (৳)</Text>
                <TextInput
                    value={amount}
                    onChangeText={setAmount}
                    placeholder="0"
                    placeholderTextColor="#94a3b8"
                    keyboardType="numeric"
                    className="px-4 py-3 rounded-xl border border-border bg-card text-base text-foreground"
                />

                <Text className="text-sm font-semibold mt-4 mb-1.5">Date</Text>
                <Pressable
                    onPress={() => setShowPicker(true)}
                    className="h-12 rounded-xl flex-row items-center px-4 border border-border bg-card"
                >
                    <CalendarIcon size={18} color="#94a3b8" />
                    <Text className="ml-2 text-foreground">{format(date, "dd MMM yyyy")}</Text>
                </Pressable>
                {showPicker && (
                    <DateTimePicker
                        value={date}
                        mode="date"
                        display="default"
                        maximumDate={new Date()}
                        onChange={(_e: unknown, d?: Date) => {
                            setShowPicker(false);
                            if (d) setDate(startOfDay(d));
                        }}
                    />
                )}
                <Text className="text-xs text-muted-foreground mt-2">Sales before this date are inside the opening balance.</Text>

                {error && <Text className="text-sm text-destructive mt-3">{error}</Text>}

                <Pressable
                    onPress={save}
                    disabled={pending}
                    className="mt-5 py-3.5 rounded-xl bg-primary items-center active:opacity-80"
                >
                    {pending ? <ActivityIndicator color="#fff" /> : <Text className="text-base font-bold text-white">Save</Text>}
                </Pressable>
            </View>
        </BottomSheetModal>
    );
}
