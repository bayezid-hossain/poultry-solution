import { monoFont } from "@/components/money/entry-message-sheet";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Icon } from "@/components/ui/icon";
import * as Clipboard from "expo-clipboard";
import { Copy, Share2, X } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, Share, Text, View } from "react-native";
import { toast } from "sonner-native";

interface NewFarmVisitMessageSheetProps {
    open: boolean;
    message: string;
    onClose: () => void;
}

/** Shown after saving a new farm visit: the message, ready to copy or share. */
export function NewFarmVisitMessageSheet({ open, message, onClose }: NewFarmVisitMessageSheetProps) {
    const copy = async () => {
        await Clipboard.setStringAsync(message);
        toast.success("Copied");
    };
    const share = async () => {
        try {
            await Share.share({ message });
        } catch {
            toast.error("Couldn't open share");
        }
    };

    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()}>
            <ScrollView contentContainerClassName="px-5 pt-5 pb-8">
                <View className="flex-row items-center justify-between mb-4">
                    <Text className="text-lg font-bold text-foreground">Visit saved</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 ml-0.5">Message</Text>
                <View className="p-4 mb-4 rounded-2xl border border-border bg-muted/40">
                    <Text selectable style={{ fontFamily: monoFont }} className="text-[13px] leading-6 text-foreground">
                        {message}
                    </Text>
                </View>
                <View className="flex-row gap-3">
                    <Pressable
                        onPress={copy}
                        className="flex-1 flex-row items-center justify-center gap-2 py-3.5 rounded-xl border border-border bg-card active:opacity-80"
                    >
                        <Copy size={18} color="#16a34a" />
                        <Text className="text-base font-bold text-foreground">Copy</Text>
                    </Pressable>
                    <Pressable
                        onPress={share}
                        className="flex-1 flex-row items-center justify-center gap-2 py-3.5 rounded-xl bg-primary active:opacity-80"
                    >
                        <Icon as={Share2} size={18} className="text-primary-foreground" />
                        <Text className="text-base font-bold text-primary-foreground">Share</Text>
                    </Pressable>
                </View>
                <Text className="text-xs text-muted-foreground mt-3 text-center">
                    You can copy this message again from the visit card.
                </Text>
            </ScrollView>
        </BottomSheetModal>
    );
}
