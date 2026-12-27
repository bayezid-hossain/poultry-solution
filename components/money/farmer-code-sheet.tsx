import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { useMoneyApi } from "@/lib/use-money-api";
import { trpc } from "@/lib/trpc";
import { X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { toast } from "sonner-native";

interface FarmerCodeSheetProps {
    open: boolean;
    farmerId: string;
    code: string | null;
    onClose: () => void;
}

export function FarmerCodeSheet({ open, farmerId, code, onClose }: FarmerCodeSheetProps) {
    const { orgId, api, utils } = useMoneyApi();
    const allUtils = trpc.useUtils();
    const [value, setValue] = useState(code ?? "");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open) {
            setValue(code ?? "");
            setError(null);
        }
    }, [open, code]);

    const mutation = (api as any).setFarmerCode.useMutation({
        onSuccess: async () => {
            await Promise.all([
                (utils as any).list.invalidate(),
                (utils as any).farmer.invalidate(),
                (utils as any).summary.invalidate(),
                allUtils.officer.farmers.getDetails.invalidate(),
                allUtils.management.farmers.getDetails.invalidate(),
            ]);
            toast.success("Farmer code saved");
            onClose();
        },
        onError: (err: { message: string }) => setError(err.message),
    });

    const save = () => {
        setError(null);
        mutation.mutate({ orgId, farmerId, code: value.trim() || null });
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()}>
            <View className="px-5 pt-5 pb-6">
                <View className="flex-row items-center justify-between mb-4">
                    <Text className="text-lg font-bold text-foreground">Farmer code</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                <TextInput
                    autoFocus
                    value={value}
                    onChangeText={setValue}
                    placeholder="Farmer code"
                    placeholderTextColor="#94a3b8"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    className="px-4 py-3 rounded-xl border border-border bg-card text-base text-foreground"
                />
                {error ? (
                    <Text className="text-sm text-destructive mt-2">{error}</Text>
                ) : (
                    <Text className="text-xs text-muted-foreground mt-2">Leave empty for no code (New farmer).</Text>
                )}
                <Pressable
                    onPress={save}
                    disabled={mutation.isPending}
                    className="mt-5 py-3.5 rounded-xl bg-primary items-center active:opacity-80"
                >
                    {mutation.isPending ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text className="text-base font-bold text-white">Save</Text>
                    )}
                </Pressable>
            </View>
        </BottomSheetModal>
    );
}
