import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { trpc } from "@/lib/trpc";
import { Bird, Check, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { toast } from "sonner-native";

interface EditBirdTypeModalProps {
    cycleId: string;
    currentBirdType?: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSuccess?: () => void;
}

export function EditBirdTypeModal({
    cycleId,
    currentBirdType,
    open,
    onOpenChange,
    onSuccess,
}: EditBirdTypeModalProps) {
    const utils = trpc.useUtils();
    const [birdType, setBirdType] = useState("");
    const [error, setError] = useState<string | null>(null);

    // Same list the start-cycle form uses.
    const { data: birdTypes, isLoading } = trpc.officer.docOrders.getBirdTypes.useQuery(undefined, {
        enabled: open,
    });

    useEffect(() => {
        if (open) {
            setBirdType(currentBirdType ?? "");
            setError(null);
        }
    }, [open, currentBirdType]);

    const mutation = trpc.officer.cycles.updateBirdType.useMutation({
        onSuccess: (res) => {
            if (res.changed) {
                toast.success("Bird type updated");
                utils.officer.cycles.invalidate();
                utils.management.cycles.invalidate();
            }
            onOpenChange(false);
            onSuccess?.();
        },
        onError: (err: any) => {
            setError(err.message);
        },
    });

    const handleSubmit = () => {
        if (!birdType) {
            setError("Please select a bird type");
            return;
        }
        if (birdType === currentBirdType) {
            onOpenChange(false);
            return;
        }
        mutation.mutate({ cycleId, birdType });
    };

    return (
        <BottomSheetModal open={open} onOpenChange={onOpenChange}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="pb-10">
                <View className="p-6 pb-2 flex-row justify-between items-center">
                    <View className="flex-row items-center gap-3">
                        <View className="w-10 h-10 rounded-full bg-primary/10 items-center justify-center">
                            <Icon as={Bird} size={20} className="text-primary" />
                        </View>
                        <View>
                            <Text className="text-xl font-bold text-foreground">Edit Bird Type</Text>
                            <Text className="text-xs text-muted-foreground mt-0.5">
                                Current: {currentBirdType || "Not set"}
                            </Text>
                        </View>
                    </View>
                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" onPress={() => onOpenChange(false)}>
                        <Icon as={X} size={18} className="text-muted-foreground" />
                    </Button>
                </View>

                <View className="p-6 gap-y-2">
                    <Text className="text-sm font-bold text-foreground ml-1">Bird Type</Text>
                    <View className="rounded-xl border border-border/50 bg-muted/30 overflow-hidden">
                        {isLoading ? (
                            <View className="py-6 items-center"><ActivityIndicator /></View>
                        ) : (birdTypes ?? []).length === 0 ? (
                            <Text className="py-6 text-center text-muted-foreground">No bird types found</Text>
                        ) : (
                            (birdTypes ?? []).map((type: { id: string; name: string }, i: number) => {
                                const selected = birdType === type.name;
                                return (
                                    <Pressable
                                        key={type.id}
                                        onPress={() => { setBirdType(type.name); setError(null); }}
                                        className={`flex-row items-center justify-between p-4 active:bg-muted/50 ${i > 0 ? "border-t border-border/20" : ""} ${selected ? "bg-primary/5" : ""}`}
                                    >
                                        <Text className={`font-medium flex-1 ${selected ? "text-primary" : "text-foreground"}`} numberOfLines={1}>
                                            {type.name}
                                        </Text>
                                        {selected && <Icon as={Check} size={16} className="text-primary" />}
                                    </Pressable>
                                );
                            })
                        )}
                    </View>

                    {error && (
                        <View className="bg-destructive/10 p-3 rounded-lg border border-destructive/20">
                            <Text className="text-destructive text-xs text-center font-medium">{error}</Text>
                        </View>
                    )}

                    <View className="flex-row gap-3 pt-2">
                        <Button
                            variant="outline"
                            className="flex-1 h-12 rounded-xl"
                            onPress={() => onOpenChange(false)}
                        >
                            <Text className="font-bold">Cancel</Text>
                        </Button>
                        <Button
                            className="flex-1 h-12 bg-primary rounded-xl shadow-none"
                            onPress={handleSubmit}
                            disabled={mutation.isPending || isLoading}
                        >
                            <Text className="text-primary-foreground font-bold">
                                {mutation.isPending ? "Saving..." : "Save"}
                            </Text>
                        </Button>
                    </View>
                </View>
            </ScrollView>
        </BottomSheetModal>
    );
}
