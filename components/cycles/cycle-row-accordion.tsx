import { Icon } from "@/components/ui/icon";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Text } from "@/components/ui/text";
import { trpc } from "@/lib/trpc";
import { router } from "expo-router";
import { CheckCircle2, ChevronDown, ChevronUp, CircleDashed, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, TouchableOpacity, View } from "react-native";
import { ProAccessModal } from "../pro-access-modal";
import { ConfirmModal } from "./confirm-modal";
import { SaleEventCard } from "./sale-event-card";

interface CycleRowAccordionProps {
    cycle: any;
    isLast: boolean;
    onRefresh: () => void;
}

export function CycleRowAccordion({ cycle, isLast, onRefresh }: CycleRowAccordionProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const [isProModalOpen, setIsProModalOpen] = useState(false);
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const trpcContext = trpc.useUtils();

    const handlePress = () => {
        if (!membership?.isPro) {
            setIsProModalOpen(true);
            return;
        }
        setIsOpen(!isOpen);
    };

    const deleteMutation = trpc.officer.sales.delete.useMutation({
        onSuccess: () => {
            onRefresh();
            trpcContext.officer.cycles.listActive.invalidate();
            trpcContext.officer.farmers.listWithStock.invalidate();
            setIsConfirmOpen(false);
        },
        onError: (err: any) => {
            alert(err.message || "Failed to delete sales record.");
        }
    });

    const onConfirmDelete = () => {
        deleteMutation.mutate({
            saleEventId: cycle.sales[0].id,
            historyId: cycle.sales[0].historyId
        });
    };

    return (
        <View className={`${!isLast ? 'border-b border-border/10' : ''}`}>
            <ConfirmModal
                visible={isConfirmOpen}
                title="⚠ Delete ALL sales of this cycle?"
                description=""
                descriptionNode={
                    <View className="mt-3 gap-2">
                        <Text className="text-sm text-destructive font-bold text-center leading-5">
                            {`Every sale of this cycle will be deleted (${cycle.sales.length} ${cycle.sales.length === 1 ? "sale" : "sales"}), not just this one. This cannot be undone.`}
                        </Text>
                        <Text className="text-sm text-muted-foreground text-center leading-5">
                            {cycle.isEnded
                                ? "The cycle's stats and status stay the same."
                                : "Birds out and mortality go back to before the sales."}
                        </Text>
                        <Text className="text-xs text-muted-foreground text-center leading-5">
                            Wrong numbers? Adjust the sale instead of deleting.
                        </Text>
                    </View>
                }
                confirmText={`Delete all ${cycle.sales.length} ${cycle.sales.length === 1 ? "sale" : "sales"}`}
                cancelText="Keep"
                secondaryText="Adjust instead"
                onSecondary={() => {
                    setIsConfirmOpen(false);
                    router.push(`/cycle/${cycle.id}` as any);
                }}
                destructive
                isLoading={deleteMutation.isPending}
                onConfirm={onConfirmDelete}
                onCancel={() => setIsConfirmOpen(false)}
            />
            <TouchableOpacity
                activeOpacity={0.7}
                className="py-3 px-3 flex-row items-center justify-between active:bg-muted/10 transition-colors"
                onPress={handlePress}
            >
                <View className="flex-row items-center gap-1.5 flex-[1.5]">
                    <View className="ml-1 justify-center">
                        {cycle.isEnded ? (
                            <Icon as={CheckCircle2} size={16} className="text-emerald-500" />
                        ) : (
                            <View className="animate-spin">
                                <Icon as={CircleDashed} size={16} className="text-emerald-500" />
                            </View>
                        )}
                    </View>
                    <Text className="text-xs font-bold text-muted-foreground uppercase tracking-wider pl-1">
                        {cycle.sales.length} {cycle.sales.length === 1 ? 'SALE' : 'SALES'}
                    </Text>
                </View>

                <View className="flex-1 items-center">
                    <Text className="text-xs font-black text-foreground">{cycle.age}d</Text>
                </View>

                <View className="flex-[1.5] items-center">
                    <Text className="text-xs font-black text-foreground">{cycle.doc.toLocaleString()}</Text>
                </View>

                <View className="flex-[1.5] items-center">
                    <Text className="text-xs font-black text-emerald-500">{cycle.totalSold.toLocaleString()}</Text>
                </View>

                <View className="flex-row items-center flex-1 justify-end gap-2">
                    <Pressable
                        className="p-1 active:bg-destructive/10 rounded-full"
                        onPress={(e) => {
                            e.stopPropagation();
                            setIsConfirmOpen(true);
                        }}
                        disabled={deleteMutation.isPending}
                    >
                        {deleteMutation.isPending ? (
                            <BirdyLoader size={16} color="#ef4444" />
                        ) : (
                            <Icon as={Trash2} size={14} className="text-destructive/80" />
                        )}
                    </Pressable>
                    <Icon as={isOpen ? ChevronUp : ChevronDown} size={16} className="text-muted-foreground/70" />
                </View>
            </TouchableOpacity>

            {isOpen && (
                <View className="bg-muted/10 px-2 pt-3 pb-1 border-t border-border/10">
                    {[...cycle.sales].sort((a: any, b: any) => {
                        return new Date(b.createdAt || b.saleDate).getTime() - new Date(a.createdAt || a.saleDate).getTime();
                    }).map((event: any, sIdx: number) => (
                        <SaleEventCard
                            key={event.id}
                            sale={event}
                            isLatest={sIdx === 0}
                        />
                    ))}
                </View>
            )}

            <ProAccessModal
                open={isProModalOpen}
                onOpenChange={setIsProModalOpen}
                feature="Sales History Logs"
                description="Detailed sales history is available exclusively on the Pro plan."
            />
        </View>
    );
}
