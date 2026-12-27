import { OfficerSelector } from "@/components/dashboard/officer-selector";
import { WeeklyReportEditor } from "@/components/field-reports/weekly-report-editor";
import { ymdOf, type WeeklyReport } from "@/components/field-reports/weekly-types";
import { ProBlocker } from "@/components/pro-blocker";
import { ScreenHeader } from "@/components/screen-header";
import { Icon } from "@/components/ui/icon";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Text } from "@/components/ui/text";
import { useGlobalFilter } from "@/context/global-filter-context";
import { durationTitle, weekStartFor } from "@/lib/field-reports/weekly";
import { trpc } from "@/lib/trpc";
import { CalendarRange, ChevronRight, Plus, User } from "lucide-react-native";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";

type EditorState = { weekStart: string; report: WeeklyReport | null } | null;

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
    return (
        <View className={`flex-1 items-center py-2 rounded-xl ${strong ? "bg-primary/10" : "bg-muted/50"}`}>
            <Text className={`text-lg font-black ${strong ? "text-primary" : "text-foreground"}`}>{value}</Text>
            <Text className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</Text>
        </View>
    );
}

export default function WeeklyReportScreen() {
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const orgId = membership?.orgId ?? "";
    const isManagement = membership?.activeMode === "MANAGEMENT";
    const isPro = !!membership?.isPro;
    const { selectedOfficerId } = useGlobalFilter();
    const [editor, setEditor] = useState<EditorState>(null);

    const officerList = trpc.officer.weeklyReports.list.useQuery({ orgId }, { enabled: !!orgId && isPro && !isManagement });
    const mgmtList = trpc.management.weeklyReports.list.useQuery(
        { orgId, officerId: selectedOfficerId ?? undefined },
        { enabled: !!orgId && isPro && isManagement },
    );
    const query = isManagement ? mgmtList : officerList;
    const reports = (query.data ?? []) as unknown as WeeklyReport[];

    if (membership && !isPro) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Weekly report" />
                <ProBlocker feature="Weekly report" description="Build, save and export your weekly farm visit report." />
            </View>
        );
    }

    const renderItem = ({ item }: { item: WeeklyReport }) => (
        <Pressable
            onPress={() => setEditor({ weekStart: ymdOf(item.weekStart), report: item })}
            className="mb-3 p-4 rounded-2xl border border-border bg-card active:opacity-80"
        >
            <View className="flex-row items-center mb-3 gap-2">
                <View className="flex-1">
                    <Text className="text-sm font-extrabold text-foreground">
                        {durationTitle(ymdOf(item.weekStart), ymdOf(item.weekEnd))}
                    </Text>
                    {isManagement && (
                        <View className="flex-row items-center gap-1 mt-1">
                            <Icon as={User} size={12} className="text-muted-foreground" />
                            <Text className="text-xs text-muted-foreground">{item.officerName ?? "Unknown officer"}</Text>
                        </View>
                    )}
                </View>
                <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
            </View>
            <View className="flex-row gap-2">
                <Stat label="New" value={item.totals?.newFarm ?? 0} />
                <Stat label="Old" value={item.totals?.oldFarm ?? 0} />
                <Stat label="Grand" value={item.totals?.grand ?? 0} strong />
            </View>
        </Pressable>
    );

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title="Weekly report" />

            <FlatList
                data={reports}
                keyExtractor={(r) => r.id}
                renderItem={renderItem}
                contentContainerClassName="p-4 pb-24"
                refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => query.refetch()} />}
                ListHeaderComponent={
                    <View className="mb-4 gap-3">
                        {isManagement ? (
                            <OfficerSelector orgId={orgId} />
                        ) : (
                            <Pressable
                                onPress={() => setEditor({ weekStart: weekStartFor(new Date()), report: null })}
                                disabled={!orgId}
                                className="h-12 flex-row items-center justify-center gap-2 rounded-xl bg-primary active:opacity-80"
                            >
                                <Plus size={18} color="#fff" />
                                <Text className="text-sm font-bold text-white">New report</Text>
                            </Pressable>
                        )}
                    </View>
                }
                ListEmptyComponent={
                    query.isLoading ? (
                        <BirdyLoader />
                    ) : (
                        <View className="items-center py-16 gap-2">
                            <Icon as={CalendarRange} size={36} className="text-muted-foreground" />
                            <Text className="text-sm text-muted-foreground">No weekly reports yet</Text>
                        </View>
                    )
                }
            />

            {editor && (
                <WeeklyReportEditor
                    open
                    orgId={orgId}
                    weekStart={editor.weekStart}
                    report={editor.report}
                    readOnly={isManagement}
                    onClose={() => setEditor(null)}
                />
            )}
        </View>
    );
}
