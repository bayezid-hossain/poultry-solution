// The presentation builder's sheet look, shared by EditModals and the AI sheets.
import { BottomSheetModal } from "@/components/ui/bottom-sheet-modal";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { Pressable, View } from "react-native";

// The editor follows the phone (portrait or landscape); on iOS a Modal only shows in orientations it lists.
export const ORIENTATIONS = ["portrait", "landscape", "landscape-left", "landscape-right"] as const;

// A closed sheet renders nothing, so while it stays closed its props do not matter: skip re-rendering it when
// the parent re-renders (the editor re-renders on every move of a drag). Opening and closing render as usual.
export const skipWhileClosed = (prev: { open: boolean }, next: { open: boolean }) => !prev.open && !next.open;

// Same look as the app's other sheets (components/cycles/confirm-modal.tsx): grab handle, black-weight title,
// muted subtitle, rounded-2xl buttons with uppercase labels.
// `compact` drops the grab handle and title (used while the keyboard leaves little room in landscape).
export function Sheet({ open, onClose, title, subtitle, children, full, compact }: {
    open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode; full?: boolean; compact?: boolean;
}) {
    return (
        <BottomSheetModal open={open} onOpenChange={(o) => !o && onClose()} fullScreen={full} supportedOrientations={[...ORIENTATIONS]}>
            {compact ? <View className="pt-3" /> : (
                <>
                    <View className="items-center pt-3">
                        <View className="w-10 h-1.5 rounded-full bg-muted-foreground/30" />
                    </View>
                    <View className="px-6 pt-3 pb-3">
                        <Text className="text-lg font-black text-foreground" numberOfLines={2}>{title}</Text>
                        {subtitle ? <Text className="text-sm text-muted-foreground mt-1 leading-5" numberOfLines={3}>{subtitle}</Text> : null}
                    </View>
                </>
            )}
            {children}
        </BottomSheetModal>
    );
}

export function SheetButtons({ onCancel, onConfirm, confirmLabel, cancelLabel = "Cancel", destructive, disabled }: {
    onCancel: () => void; onConfirm: () => void; confirmLabel: string; cancelLabel?: string; destructive?: boolean; disabled?: boolean;
}) {
    return (
        <View className="flex-row gap-3 px-6 pt-3 pb-8">
            <Pressable accessibilityRole="button" onPress={onCancel} className="flex-1 h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80">
                <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">{cancelLabel}</Text>
            </Pressable>
            <Button onPress={onConfirm} disabled={disabled} variant={destructive ? "destructive" : "default"} className="flex-1 h-12 rounded-2xl">
                <Text className={`font-bold uppercase tracking-wider text-xs ${destructive ? "text-white" : ""}`}>{confirmLabel}</Text>
            </Button>
        </View>
    );
}
