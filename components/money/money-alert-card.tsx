import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { takaBD } from "@/lib/money/format";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import { router } from "expo-router";
import { AlertTriangle } from "lucide-react-native";
import { Pressable, View } from "react-native";

interface MoneyAlertCardProps {
    /** Managers: the officer picked in the global filter. Ignored for officers. */
    officerId?: string | null;
}

/** Dashboard card: who owes money. Renders nothing while loading or when nobody owes. */
export function MoneyAlertCard({ officerId }: MoneyAlertCardProps) {
    const { orgId, isManagement } = useMoneyApi();
    // The two summary inputs differ (only management takes officerId), so call each router directly.
    const officerQ = trpc.officer.money.summary.useQuery({ orgId }, { enabled: !!orgId && !isManagement });
    const mgmtQ = trpc.management.money.summary.useQuery(
        { orgId, officerId: officerId || undefined },
        { enabled: !!orgId && isManagement }
    );
    const data = isManagement ? mgmtQ.data : officerQ.data;

    if (!data || data.count === 0) return null;
    const more = data.count - data.top.length;

    return (
        <View className="mb-4 rounded-3xl border border-destructive/40 bg-destructive/10 p-3.5">
            <View className="flex-row items-center gap-2">
                <Icon as={AlertTriangle} size={14} className="text-destructive" />
                <Text className="text-xs font-extrabold uppercase tracking-wider text-destructive">Money to collect</Text>
            </View>
            <Text className="mt-1 mb-2 text-[26px] font-extrabold text-foreground">{takaBD(data.total)}</Text>

            {data.top.map((f: { farmerId: string; name: string; code: string | null; balance: number }) => (
                <Pressable
                    key={f.farmerId}
                    onPress={() => router.push(`/money/${f.farmerId}` as any)}
                    className="flex-row items-center justify-between gap-3 border-t border-destructive/20 py-2 active:opacity-70"
                >
                    <Text className="flex-1 text-xs text-foreground" numberOfLines={1}>
                        {f.name} · {f.code ? `#${f.code}` : <Text className="text-xs font-bold text-amber-500">New farmer</Text>}
                    </Text>
                    <Text className="text-xs font-extrabold text-destructive">{takaBD(f.balance)}</Text>
                </Pressable>
            ))}

            <View className="flex-row items-center justify-between border-t border-destructive/20 pt-2">
                <Text className="text-xs text-muted-foreground">{more > 0 ? `+ ${more} more` : ""}</Text>
                <Pressable
                    onPress={() => router.push("/(drawer)/(tabs)/money?filter=collect" as any)}
                    hitSlop={8}
                    className="active:opacity-70"
                >
                    <Text className="text-xs font-extrabold text-primary">Open Money →</Text>
                </Pressable>
            </View>
        </View>
    );
}
