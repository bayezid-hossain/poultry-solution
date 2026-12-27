import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { AlertTriangle } from "lucide-react-native";
import React from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

interface ConfirmModalProps {
    visible: boolean;
    title: string;
    description: string;
    descriptionNode?: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
    onCancel: () => void;
    destructive?: boolean;
    isLoading?: boolean;
    secondaryText?: string;
    onSecondary?: () => void;
}

export function ConfirmModal({
    visible,
    title,
    description,
    descriptionNode,
    confirmText = "Confirm",
    cancelText = "Cancel",
    onConfirm,
    onCancel,
    destructive = false,
    isLoading = false,
    secondaryText,
    onSecondary,
}: ConfirmModalProps) {
    return (
        <BottomSheetModal open={visible} onOpenChange={(v) => !v && onCancel()}>
            <View className="p-6 pb-10">
                {/* Icon */}
                <View className="w-14 h-14 rounded-2xl bg-destructive/10 items-center justify-center self-center mb-4">
                    <Icon
                        as={AlertTriangle}
                        size={26}
                        className={destructive ? "text-destructive" : "text-primary"}
                    />
                </View>

                {/* Title */}
                <Text className="text-lg font-black text-center text-foreground">
                    {title}
                </Text>

                {/* Description */}
                {descriptionNode ?? (
                    <Text className="text-sm text-muted-foreground text-center mt-3 leading-5">
                        {description}
                    </Text>
                )}

                {/* Buttons */}
                <View className="flex-row gap-3 mt-6">
                    <Pressable
                        onPress={onCancel}
                        className="flex-1 py-3 rounded-2xl bg-muted items-center justify-center"
                    >
                        <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">
                            {cancelText}
                        </Text>
                    </Pressable>

                    {secondaryText && onSecondary ? (
                        <Pressable
                            onPress={onSecondary}
                            disabled={isLoading}
                            className="flex-1 py-3 rounded-2xl bg-amber-500/15 items-center justify-center"
                        >
                            <Text className="font-bold text-amber-600 uppercase tracking-wider text-xs">
                                {secondaryText}
                            </Text>
                        </Pressable>
                    ) : null}

                    <Button
                        onPress={onConfirm}
                        variant={destructive ? "destructive" : "default"}
                        className="flex-1 h-12 rounded-2xl"
                        disabled={isLoading}
                    >
                        {isLoading ? (
                            <ActivityIndicator color={"#fff"} />
                        ) : (
                            <Text className={`font-bold uppercase tracking-wider text-xs ${destructive ? "text-white" : ""}`}>
                                {confirmText}
                            </Text>
                        )}
                    </Button>
                </View>
            </View>
        </BottomSheetModal>
    );
}