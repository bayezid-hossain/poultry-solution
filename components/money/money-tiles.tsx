import { Text } from "@/components/ui/text";
import { takaBD } from "@/lib/money/format";
import { Pressable, View } from "react-native";

export type MoneyFilter = "all" | "collect" | "advance";

interface Tile { total: number; count: number }

interface MoneyTilesProps {
    toCollect: Tile;
    advance: Tile;
    onPress: (filter: MoneyFilter) => void;
}

const farmers = (n: number) => `${n} ${n === 1 ? "farmer" : "farmers"}`;

export function MoneyTiles({ toCollect, advance, onPress }: MoneyTilesProps) {
    return (
        <View className="flex-row gap-2.5">
            <Pressable
                onPress={() => onPress("collect")}
                className="flex-1 rounded-2xl px-3.5 py-3 bg-destructive/10 border border-destructive/25 active:opacity-80"
            >
                <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">To collect</Text>
                <Text className="text-xl font-extrabold text-destructive mt-1" numberOfLines={1} adjustsFontSizeToFit>
                    {takaBD(toCollect.total)}
                </Text>
                <Text className="text-[11px] text-muted-foreground mt-0.5">{farmers(toCollect.count)}</Text>
            </Pressable>
            <Pressable
                onPress={() => onPress("advance")}
                className="flex-1 rounded-2xl px-3.5 py-3 bg-primary/10 border border-primary/25 active:opacity-80"
            >
                <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">In advance</Text>
                <Text className="text-xl font-extrabold text-primary mt-1" numberOfLines={1} adjustsFontSizeToFit>
                    {takaBD(advance.total)}
                </Text>
                <Text className="text-[11px] text-muted-foreground mt-0.5">{farmers(advance.count)}</Text>
            </Pressable>
        </View>
    );
}
