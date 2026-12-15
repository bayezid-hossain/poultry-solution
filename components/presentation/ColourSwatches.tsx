import { Text } from "@/components/ui/text";
import { colourGroups, recentColours, rememberColour } from "@/lib/presentation/colours";
import { contrastRatio } from "@/lib/presentation/themes";
import { Check } from "lucide-react-native";
import { Fragment, useState } from "react";
import { Pressable, View } from "react-native";

// Swatches grouped Recent / Theme / Standard, for a horizontal row. The chosen colour has a blue ring and a tick.
// "Recent" is read once when the row appears, so swatches do not jump under the finger while picking.
export function ColourSwatches({ theme, current, onPick, size = 34, label = "Colour" }: {
    theme: string[]; current?: string; onPick: (c: string) => void; size?: number; label?: string;
}) {
    const [recent] = useState(recentColours);
    const cur = current?.toUpperCase();
    const inner = size - 8;
    return (
        <>
            {colourGroups(theme, recent).map((g, gi) => (
                <Fragment key={g.name}>
                    {gi > 0 && <View className="w-px h-7 bg-border mx-1" />}
                    <Text className="text-[10px] font-semibold text-muted-foreground uppercase">{g.name}</Text>
                    {g.colours.map((c) => {
                        const on = cur === c;
                        const tick = contrastRatio("#FFFFFF", c) >= contrastRatio("#111827", c) ? "#FFFFFF" : "#111827";
                        return (
                            <Pressable key={c} accessibilityLabel={`${label} ${c}`} accessibilityRole="button" accessibilityState={{ selected: on }}
                                hitSlop={4}
                                onPress={() => { rememberColour(c); onPick(c); }}
                                style={{ width: size, height: size, borderRadius: size / 2, borderWidth: on ? 3 : 0, borderColor: "#3B82F6", alignItems: "center", justifyContent: "center" }}>
                                <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c, borderWidth: 1, borderColor: "#9CA3AF", alignItems: "center", justifyContent: "center" }}>
                                    {on ? <Check size={Math.round(inner * 0.6)} color={tick} strokeWidth={3} /> : null}
                                </View>
                            </Pressable>
                        );
                    })}
                </Fragment>
            ))}
        </>
    );
}
