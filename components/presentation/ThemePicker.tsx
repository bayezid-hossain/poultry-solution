// Theme choice with a mini title slide per theme: a row for the create screen and a sheet for the slide sorter.
import { Sheet } from "@/components/presentation/Sheet";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { titleSlide } from "@/lib/presentation/layouts";
import type { Slide } from "@/lib/presentation/model";
import { listThemes, type Theme } from "@/lib/presentation/themes";
import { Check } from "lucide-react-native";
import { memo } from "react";
import { Pressable, ScrollView, View } from "react-native";

const previews = new Map<string, Slide>();
// A sample title slide in the theme (built once per theme).
function preview(theme: Theme): Slide {
    let s = previews.get(theme.id);
    if (!s) {
        s = titleSlide({ title: "Monthly Presentation", subtitle: "November - 2026", presenter: "Officer name", department: "CBF Department" }, theme);
        previews.set(theme.id, s);
    }
    return s;
}

const Tile = memo(function Tile({ theme, selected, width, onPick }: { theme: Theme; selected: boolean; width: number; onPick: (id: string) => void }) {
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${theme.name} theme`}
            onPress={() => onPick(theme.id)} style={{ width }} className="active:opacity-80">
            <View pointerEvents="none" className={`rounded-lg overflow-hidden ${selected ? "border-primary" : "border-border"}`} style={{ borderWidth: 2 }}>
                <SlideCanvas slide={preview(theme)} theme={theme} width={width - 4} thumbnail />
            </View>
            <View className="flex-row items-center gap-1 mt-1">
                {selected && <Icon as={Check} size={14} className="text-primary" />}
                <Text className={`text-xs font-bold ${selected ? "text-primary" : "text-foreground"}`} numberOfLines={1}>{theme.name}</Text>
            </View>
        </Pressable>
    );
});

// Horizontal row of themes (create screen: the new deck's starting theme).
export function ThemeRow({ selected, onPick, disabled }: { selected: string; onPick: (id: string) => void; disabled?: boolean }) {
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }} pointerEvents={disabled ? "none" : "auto"}>
            {listThemes().map((t) => <Tile key={t.id} theme={t} selected={t.id === selected} width={132} onPick={onPick} />)}
        </ScrollView>
    );
}

// Sheet for the whole deck: picking a theme restyles every slide (the caller commits it as one undo step).
export function ThemeSheet({ open, current, width, onPick, onClose }: { open: boolean; current: string; width: number; onPick: (id: string) => void; onClose: () => void }) {
    const tileW = Math.floor((width - 48 - 12) / 2);
    return (
        <Sheet open={open} onClose={onClose} title="Theme" subtitle="Restyles every slide. Colours you picked yourself stay. You can undo this.">
            {/* Scrolls when the tiles outgrow the sheet (landscape: wide tiles, short screen). */}
            <ScrollView className="grow-0" contentContainerClassName="flex-row flex-wrap px-6 pb-8" contentContainerStyle={{ gap: 12 }}>
                {open && listThemes().map((t) => (
                    <Tile key={t.id} theme={t} selected={t.id === current} width={tileW} onPick={(id) => { onClose(); if (id !== current) onPick(id); }} />
                ))}
            </ScrollView>
        </Sheet>
    );
}
