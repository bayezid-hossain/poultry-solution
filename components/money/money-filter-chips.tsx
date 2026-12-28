import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { takaShort } from "@/lib/money/format";
import { CalendarDays } from "lucide-react-native";
import { Pressable, View } from "react-native";

export type MoneyFilter = "all" | "collect" | "advance";
interface Tile { total: number; count: number }

interface MoneyFilterChipsProps {
    filter: MoneyFilter;
    onFilter: (f: MoneyFilter) => void;
    /** null when the loaded list is narrowed (filter, search or dates), so it is not the full count. */
    allCount: number | null;
    toCollect: Tile;
    advance: Tile;
    rangeLabel: string;
    rangeOn: boolean;
    onRange: () => void;
    /** Shown rate; null hides the chip (manager, all officers). */
    docRate: number | null;
    /** Officers can edit; managers see it read-only. */
    onDocRate?: () => void;
}

const base = "flex-row items-center gap-1 rounded-full border px-3 py-1.5 active:opacity-80";

export function MoneyFilterChips(p: MoneyFilterChipsProps) {
    const tone = (key: MoneyFilter, onCls: string, offCls: string) => (p.filter === key ? onCls : offCls);
    return (
        <View className="flex-row flex-wrap gap-1.5">
            <Pressable onPress={() => p.onFilter("all")} className={`${base} ${tone("all", "bg-primary/15 border-primary/35", "bg-muted/50 border-border/50")}`}>
                <Text className={`text-[11px] font-semibold ${p.filter === "all" ? "text-primary" : "text-muted-foreground"}`}>{p.allCount != null ? `All ${p.allCount}` : "All"}</Text>
            </Pressable>
            <Pressable onPress={() => p.onFilter(p.filter === "collect" ? "all" : "collect")}
                className={`${base} ${tone("collect", "bg-destructive/10 border-destructive/50", "bg-card border-destructive/25")}`}>
                <Text className="text-[11px] font-extrabold text-destructive">{takaShort(p.toCollect.total)}</Text>
                <Text className="text-[11px] font-semibold text-muted-foreground">collect · {p.toCollect.count}</Text>
            </Pressable>
            <Pressable onPress={() => p.onFilter(p.filter === "advance" ? "all" : "advance")}
                className={`${base} ${tone("advance", "bg-primary/10 border-primary/50", "bg-card border-primary/25")}`}>
                <Text className="text-[11px] font-extrabold text-primary">{p.advance.total !== 0 ? "−" : ""}{takaShort(p.advance.total)}</Text>
                <Text className="text-[11px] font-semibold text-muted-foreground">advance · {p.advance.count}</Text>
            </Pressable>
            <Pressable onPress={p.onRange} className={`${base} ${p.rangeOn ? "bg-primary/15 border-primary/35" : "bg-muted/50 border-border/50"}`}>
                <Icon as={CalendarDays} size={12} className={p.rangeOn ? "text-primary" : "text-muted-foreground"} />
                <Text className={`text-[11px] font-semibold ${p.rangeOn ? "text-primary" : "text-muted-foreground"}`}>{p.rangeLabel}</Text>
            </Pressable>
            {p.docRate != null && (
                <Pressable disabled={!p.onDocRate} onPress={p.onDocRate} className={`${base} bg-muted/50 border-border/50`}>
                    <Text className="text-[11px] font-semibold text-muted-foreground">DOC rate ৳{p.docRate.toLocaleString("en-IN")}</Text>
                </Pressable>
            )}
        </View>
    );
}
