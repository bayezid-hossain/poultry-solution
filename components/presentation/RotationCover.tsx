import { memo } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

// Shown while the screen rotates (see useOrientationGate): a spinner on the screen's own background, so a
// slow rotation reads as "loading" instead of a frozen or half-drawn screen. Cheap to draw on weak phones.
export const RotationCover = memo(function RotationCover({ className = "bg-background", dark, overlay }: {
    className?: string;   // background, matching the screen behind it
    dark?: boolean;       // light spinner on a dark background (presenter)
    overlay?: boolean;    // absolutely fill the parent (cover mounted content) instead of taking the whole screen
}) {
    return (
        <View className={`${overlay ? "" : "flex-1 "}items-center justify-center ${className}`} style={overlay ? StyleSheet.absoluteFill : undefined}>
            <ActivityIndicator size="large" color={dark ? "#FFFFFF" : undefined} />
        </View>
    );
});
