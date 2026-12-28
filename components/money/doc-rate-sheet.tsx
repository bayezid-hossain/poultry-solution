import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { toast } from "sonner-native";

export function DocRateSheet({ open, rate, onClose }: { open: boolean; rate: number; onClose: () => void }) {
    const { orgId, utils } = useMoneyApi();
    const [text, setText] = useState(String(rate));
    useEffect(() => { if (open) setText(String(rate)); }, [open, rate]);
    const value = Number(text.replace(/[,\s]/g, ""));
    const valid = Number.isFinite(value) && value > 0 && value <= 100000;
    // Officer-only: managers see the rate but cannot change it, so there is no management procedure.
    const save = trpc.officer.money.setCanAskPrice.useMutation({
        onSuccess: async () => {
            await Promise.all([utils.list.invalidate(), utils.farmer.invalidate()]);
            onClose();
        },
        onError: (e: { message: string }) => toast.error(e.message),
    });
    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()}>
            <View className="px-5 pt-5 pb-8">
                <Text className="text-lg font-bold text-foreground">DOC rate</Text>
                <Text className="text-xs text-muted-foreground mt-1 mb-4">Used for "Eligible: N DOC" = advance ÷ rate.</Text>
                <TextInput value={text} onChangeText={setText} keyboardType="decimal-pad" autoFocus
                    className="h-14 px-3 rounded-xl border border-border bg-card text-2xl font-extrabold text-foreground" />
                <Pressable onPress={() => setText("50")} className="self-start mt-2 py-1">
                    <Text className="text-xs font-semibold text-primary">Reset to 50</Text>
                </Pressable>
                <Pressable disabled={!valid || save.isPending} onPress={() => save.mutate({ orgId, price: value })}
                    className={`h-12 mt-4 rounded-xl items-center justify-center bg-primary ${valid ? "" : "opacity-50"}`}>
                    {save.isPending ? <ActivityIndicator color="#fff" /> : <Text className="text-base font-extrabold text-white">Save</Text>}
                </Pressable>
            </View>
        </BottomSheetModal>
    );
}
