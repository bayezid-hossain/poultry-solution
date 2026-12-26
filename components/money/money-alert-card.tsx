import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { takaBD } from "@/lib/money/format";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import { router } from "expo-router";
import { ChevronRight, Wallet } from "lucide-react-native";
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
        <Card className="mb-6 border-destructive/20 bg-card overflow-hidden">
            <CardHeader className="pb-4 border-b border-border/10">
                <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-3 flex-1">
                        <View className="p-2 rounded-xl bg-destructive/10">
                            <Icon as={Wallet} size={20} className="text-destructive" />
                        </View>
                        <View className="flex-1">
                            <Text className="text-sm font-black uppercase tracking-tight text-foreground">Money to collect</Text>
                            <Text className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground opacity-60">
                                {data.count} {data.count === 1 ? "farmer owes" : "farmers owe"}
                            </Text>
                        </View>
                    </View>
                    <Text className="text-lg font-black text-destructive">{takaBD(data.total)}</Text>
                </View>
            </CardHeader>
            <CardContent className="pt-4">
                <View className="gap-3">
                    {data.top.map((f: { farmerId: string; name: string; code: string | null; balance: number }) => (
                        <Pressable
                            key={f.farmerId}
                            onPress={() => router.push(`/money/${f.farmerId}` as any)}
                            className="flex-row items-center justify-between p-4 bg-muted/30 rounded-2xl border border-border/50 active:bg-muted/50"
                        >
                            <View className="flex-1 mr-2">
                                <Text className="font-black text-sm uppercase tracking-tight text-foreground" numberOfLines={1}>
                                    {f.name}
                                </Text>
                                {f.code ? (
                                    <Text className="text-[10px] font-bold text-muted-foreground mt-1">#{f.code}</Text>
                                ) : (
                                    <Text className="text-[10px] font-black uppercase text-amber-600 mt-1">New farmer</Text>
                                )}
                            </View>
                            <Text className="text-sm font-black text-destructive">{takaBD(f.balance)}</Text>
                        </Pressable>
                    ))}
                </View>
                <Pressable
                    onPress={() => router.push("/(drawer)/(tabs)/money?filter=collect" as any)}
                    className="mt-3 flex-row items-center justify-center gap-1 py-2 active:opacity-70"
                >
                    <Text className="text-xs font-black uppercase tracking-widest text-primary">
                        {more > 0 ? `View all · ${more} more` : "Open Money"}
                    </Text>
                    <Icon as={ChevronRight} size={14} className="text-primary" />
                </Pressable>
            </CardContent>
        </Card>
    );
}
