import { ConfirmModal } from "@/components/cycles/confirm-modal";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { newFarmVisitMessage } from "@/lib/field-reports/new-farm-visit";
import * as Clipboard from "expo-clipboard";
import { Copy, Pencil, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { toast } from "sonner-native";
import { toNewFarmVisitInput, type NewFarmVisit } from "./types";

interface NewFarmVisitCardProps {
    item: NewFarmVisit;
    /** Officers can edit/delete their own; managers only view. */
    canEdit: boolean;
    showOfficer?: boolean;
    onEdit: () => void;
    onDelete: () => void;
    deleting?: boolean;
}

export function NewFarmVisitCard({ item, canEdit, showOfficer, onEdit, onDelete, deleting }: NewFarmVisitCardProps) {
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [y, m, d] = item.visitDate.split("-");
    const extras = [
        item.feed ? `Feed ${item.feed}` : null,
        item.doc ? `Doc ${item.doc}` : null,
        item.company ? `Company ${item.company}` : null,
    ].filter(Boolean).join(" · ");

    const copy = async () => {
        await Clipboard.setStringAsync(newFarmVisitMessage(toNewFarmVisitInput(item)));
        toast.success("Message copied");
    };

    return (
        <View className="rounded-2xl border border-amber-500/30 bg-card p-4 gap-3">
            <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1">
                    <View className="self-start bg-amber-500/15 px-2 py-0.5 rounded-md mb-1.5">
                        <Text className="text-[10px] font-black tracking-widest text-amber-600">NEW FARM</Text>
                    </View>
                    <Text className="text-base font-black text-foreground" numberOfLines={1}>{item.farmerName}</Text>
                    <Text className="text-xs text-muted-foreground" numberOfLines={1}>
                        {item.location}
                    </Text>
                    {showOfficer && item.officerName ? (
                        <Text className="text-xs font-bold text-blue-500 mt-0.5" numberOfLines={1}>Officer: {item.officerName}</Text>
                    ) : null}
                </View>
                <View className="bg-primary/10 px-2.5 py-1 rounded-full">
                    <Text className="text-xs font-bold text-primary">{`${d}/${m}/${y}`}</Text>
                </View>
            </View>

            {(item.cap != null || !!extras) && (
                <View className="rounded-xl bg-muted/40 px-3 py-2 gap-0.5">
                    {item.cap != null && <Text className="text-sm font-black text-foreground">Cap {item.cap} pcs</Text>}
                    {!!extras && <Text className="text-xs text-muted-foreground" numberOfLines={2}>{extras}</Text>}
                </View>
            )}

            <View className="flex-row justify-end gap-2">
                <Pressable className="flex-row items-center gap-1.5 h-9 px-3 rounded-xl border border-border active:bg-accent" onPress={copy}>
                    <Icon as={Copy} size={14} className="text-foreground" />
                    <Text className="text-xs font-bold text-foreground">Copy</Text>
                </Pressable>
                {canEdit && (
                    <>
                        <Pressable className="flex-row items-center gap-1.5 h-9 px-3 rounded-xl border border-border active:bg-accent" onPress={onEdit}>
                            <Icon as={Pencil} size={14} className="text-foreground" />
                            <Text className="text-xs font-bold text-foreground">Edit</Text>
                        </Pressable>
                        <Pressable
                            className="flex-row items-center gap-1.5 h-9 px-3 rounded-xl border border-destructive/40 active:bg-destructive/10"
                            onPress={() => setConfirmOpen(true)}
                        >
                            <Icon as={Trash2} size={14} className="text-destructive" />
                            <Text className="text-xs font-bold text-destructive">Delete</Text>
                        </Pressable>
                    </>
                )}
            </View>

            {canEdit && (
                <ConfirmModal
                    visible={confirmOpen}
                    title="Delete new farm visit"
                    description={`Delete the ${d}/${m}/${y} visit to ${item.farmerName}?`}
                    confirmText="Delete"
                    destructive
                    isLoading={deleting}
                    onConfirm={() => {
                        setConfirmOpen(false);
                        onDelete();
                    }}
                    onCancel={() => setConfirmOpen(false)}
                />
            )}
        </View>
    );
}
