import { Icon } from "@/components/ui/icon";
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import * as Clipboard from "expo-clipboard";
import { CircleCheck, Copy, Share2, X } from "lucide-react-native";
import React from "react";
import { Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { toast } from "sonner-native";

interface EntryMessageSheetProps {
    open: boolean;
    message: string;
    balanceText: string;
    onClose: () => void;
}

export const monoFont = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });

/** Shown after saving an entry: the deposit message, ready to copy or share. */
export function EntryMessageSheet({ open, message, balanceText, onClose }: EntryMessageSheetProps) {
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
                    <Text className="text-lg font-bold text-foreground">Entry saved</Text>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <X size={22} color="#94a3b8" />
                    </Pressable>
                </View>
                {!!balanceText && (
                    <View className="flex-row items-center gap-2 px-3 py-3 mb-4 rounded-2xl bg-primary/10 border border-primary/30">
                        <CircleCheck size={18} color="#16a34a" />
                        <Text className="flex-1 text-sm font-bold text-primary">Balance now {balanceText}</Text>
                    </View>
                )}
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
                    You can copy this message again from the entry&apos;s details.
                </Text>
            </ScrollView>
        </BottomSheetModal>
    );
}
