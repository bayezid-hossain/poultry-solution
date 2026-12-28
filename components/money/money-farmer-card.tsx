import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { takaBD } from "@/lib/money/format";
import { Pencil, Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";

export interface MoneyListItem {
    farmerId: string;
    name: string;
    code: string | null;
    location: string | null;
    opened: boolean;
    balance: number;
    canAsk: number | null;
    runningDoc: number;
}

interface MoneyFarmerCardProps {
    item: MoneyListItem;
    canEdit: boolean;
    onOpen: () => void;
    onEditCode: () => void;
    onNewEntry: () => void;
}

const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

const num = (n: number) => n.toLocaleString("en-IN");

export function MoneyFarmerCard({ item, canEdit, onOpen, onEditCode, onNewEntry }: MoneyFarmerCardProps) {
    const { balance } = item;

    return (
        <Pressable onPress={onOpen} className="mb-2 rounded-2xl border border-border/50 bg-card px-3.5 py-3 active:opacity-90">
            {/* Top row: avatar, name + meta, balance */}
            <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                    <Text className="text-sm font-extrabold text-primary">{initials(item.name)}</Text>
                </View>
                <View className="flex-1 min-w-0">
                    <Text className="text-sm font-bold text-foreground" numberOfLines={1}>{item.name}</Text>
                    <View className="mt-0.5 flex-row items-center gap-1.5">
                        {item.code ? (
                            <Text className="text-[11px] font-semibold text-foreground" numberOfLines={1}>#{item.code}</Text>
                        ) : (
                            <Text className="text-[11px] font-bold text-amber-500">New farmer</Text>
                        )}
                        {canEdit && (
                            <Pressable onPress={onEditCode} hitSlop={10} className="active:opacity-60">
                                <Icon as={Pencil} size={11} className="text-muted-foreground" />
                            </Pressable>
                        )}
                        {item.location ? (
                            <Text className="text-[11px] text-muted-foreground flex-shrink" numberOfLines={1}>· {item.location}</Text>
                        ) : null}
                    </View>
                </View>
                <View className="shrink-0 items-end">
                    {!item.opened ? (
                        <Text className="text-xs font-semibold text-muted-foreground">Not set up</Text>
                    ) : balance === 0 ? (
                        <Text className="text-sm font-bold text-muted-foreground">Settled</Text>
                    ) : (
                        <>
                            <Text className={`text-[15px] font-extrabold ${balance > 0 ? "text-destructive" : "text-primary"}`}>
                                {balance < 0 ? "−" : ""}{takaBD(balance)}
                            </Text>
                            <Text className="text-[10px] text-muted-foreground">{balance > 0 ? "to collect" : "in advance"}</Text>
                        </>
                    )}
                </View>
            </View>

            {/* Bottom row: chips + New entry */}
            <View className="mt-2.5 flex-row items-center gap-1.5 border-t border-border/50 pt-2.5">
                {item.canAsk != null && (
                    <View className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5">
                        <Text className="text-[10px] font-bold text-primary">Eligible: {num(item.canAsk)} DOC</Text>
                    </View>
                )}
                <View className="flex-shrink rounded-md border border-border/50 bg-muted/50 px-1.5 py-0.5">
                    <Text className="text-[10px] font-bold text-muted-foreground" numberOfLines={1}>
                        🐣 Running {num(item.runningDoc)} DOC
                    </Text>
                </View>
                {canEdit && (
                    <Pressable
                        onPress={onNewEntry}
                        className="ml-auto shrink-0 flex-row items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 active:opacity-80"
                    >
                        <Icon as={Plus} size={12} className="text-primary-foreground" />
                        <Text className="text-[11px] font-bold text-primary-foreground">New entry</Text>
                    </Pressable>
                )}
            </View>
        </Pressable>
    );
}
