import { AddMortalityModal } from "@/components/cycles/add-mortality-modal";
import { BackdateCycleModal } from "@/components/cycles/backdate-cycle-modal";
import { CorrectAgeModal } from "@/components/cycles/correct-age-modal";
import { EditBirdTypeModal } from "@/components/cycles/edit-bird-type-modal";
import { CorrectDocModal } from "@/components/cycles/correct-doc-modal";
import { CorrectMortalityModal } from "@/components/cycles/correct-mortality-modal";
import { CycleAction, CycleCard } from "@/components/cycles/cycle-card";
import { CycleModal } from "@/components/cycles/cycle-modal";
import { CycleRowAccordion } from "@/components/cycles/cycle-row-accordion";
import { DeleteCycleModal } from "@/components/cycles/delete-cycle-modal";
import { EndCycleModal } from "@/components/cycles/end-cycle-modal";
import { ReopenCycleModal } from "@/components/cycles/reopen-cycle-modal";
import { SellModal } from "@/components/cycles/sell-modal";
import { DeleteFarmerModal } from "@/components/farmers/delete-farmer-modal";
import { EditFarmerModal } from "@/components/farmers/edit-farmer-modal";
import { EditFeedTypeModal } from "@/components/farmers/edit-feed-type-modal";
import { FeedDistributionModal } from "@/components/farmers/feed-distribution-modal";
import { ProblematicFeedModal } from "@/components/farmers/problematic-feed-modal";
import { RestockModal } from "@/components/farmers/restock-modal";
import { SecurityMoneyModal } from "@/components/farmers/security-money-modal";
import { StockCorrectionModal } from "@/components/farmers/stock-correction-modal";
import { StockDistributionChips } from "@/components/farmers/stock-distribution-chips";
import { TransferStockModal } from "@/components/farmers/transfer-stock-modal";
import { FarmerCodeSheet } from "@/components/money/farmer-code-sheet";
import { ProAccessModal } from "@/components/pro-access-modal";
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Text } from "@/components/ui/text";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import { format } from "date-fns";
import { router, useLocalSearchParams } from "expo-router";
import { Activity, AlertCircle, Archive, ArrowLeft, ArrowRightLeft, Bird, CalendarIcon, ChevronDown, ChevronUp, History, Link, MoreVertical, Package, Pencil, Plus, Scale, ShoppingCart, Tag, Trash2, Wallet, Wrench } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";

export default function FarmerDetailScreen() {
    const utils = trpc.useUtils();
    const { id } = useLocalSearchParams<{ id: string }>();

    // Farmer-level modal states
    const [isRestockOpen, setIsRestockOpen] = useState(false);
    const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
    const [isSecurityOpen, setIsSecurityOpen] = useState(false);
    const [isProblematicOpen, setIsProblematicOpen] = useState(false);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [isCodeOpen, setIsCodeOpen] = useState(false);
    const { canEdit: canEditMoney } = useMoneyApi();
    const [isStartCycleOpen, setIsStartCycleOpen] = useState(false);
    const [isDeleteOpen, setIsDeleteOpen] = useState(false);
    const [isTransferOpen, setIsTransferOpen] = useState(false);
    const [editingFeedTypeLog, setEditingFeedTypeLog] = useState<any | null>(null);
    const [isFeedDistributionOpen, setIsFeedDistributionOpen] = useState(false);

    // Accordion states
    const [activeExpanded, setActiveExpanded] = useState(true);
    const [salesExpanded, setSalesExpanded] = useState(false);
    const [historyExpanded, setHistoryExpanded] = useState(false);
    const [ledgerExpanded, setLedgerExpanded] = useState(false);
    const [proModal, setProModal] = useState<{ open: boolean, feature: string }>({ open: false, feature: "" });

    // Cycle action modal states
    const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
    const [isSellOpen, setIsSellOpen] = useState(false);
    const [isAddMortalityOpen, setIsAddMortalityOpen] = useState(false);
    const [isEditDocOpen, setIsEditDocOpen] = useState(false);
    const [isEditAgeOpen, setIsEditAgeOpen] = useState(false);
    const [isEditBirdTypeOpen, setIsEditBirdTypeOpen] = useState(false);
    const [isCorrectMortalityOpen, setIsCorrectMortalityOpen] = useState(false);
    const [isEndCycleOpen, setIsEndCycleOpen] = useState(false);
    const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
    const [isDeleteCycleOpen, setIsDeleteCycleOpen] = useState(false);
    const [isBackdateOpen, setIsBackdateOpen] = useState(false);

    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const isManagement = membership?.activeMode === "MANAGEMENT";

    const detailProcedure = isManagement ? trpc.management.farmers.getDetails : trpc.officer.farmers.getDetails;
    const { data: farmer, isLoading, refetch } = (detailProcedure as any).useQuery(
        { farmerId: id ?? "", orgId: membership?.orgId ?? "" },
        { enabled: !!id && (isManagement ? !!membership?.orgId : true) }
    );

    const listPastProcedure = isManagement ? trpc.management.cycles.listPast : trpc.officer.cycles.listPast;
    const { data: historyData, isLoading: historyLoading } = (listPastProcedure as any).useQuery(
        {
            orgId: membership?.orgId ?? "",
            farmerId: id,
            pageSize: 50,
        },
        { enabled: !!id && !!membership?.orgId && historyExpanded }
    );

    const { data: salesData, isLoading: salesLoading } = trpc.officer.sales.getSaleEvents.useQuery(
        { farmerId: id },
        { enabled: !!id && salesExpanded }
    );

    const groupedSales = useMemo(() => {
        if (!salesData) return [];

        const cycles: Record<string, any> = {};

        salesData.forEach((sale: any) => {
            const cKey = sale.cycleId || sale.historyId || "unknown";
            const cName = sale.cycleName || "Unknown Cycle";

            if (!cycles[cKey]) {
                cycles[cKey] = {
                    id: cKey,
                    name: cName,
                    sales: [sale],
                    doc: sale.cycleContext?.doc || Number(sale.cycle?.doc) || 0,
                    age: sale.cycleContext?.age || 0,
                    totalSold: sale.cycleContext?.cumulativeBirdsSold || sale.birdsSold || 0,
                    isEnded: !!sale.historyId
                };
            } else {
                cycles[cKey].sales.push(sale);
                cycles[cKey].totalSold = Math.max(
                    cycles[cKey].totalSold,
                    sale.cycleContext?.cumulativeBirdsSold || 0
                );
            }
        });

        return Object.values(cycles).sort((a: any, b: any) => {
            // Sort by latest sale date in each cycle
            const latestA = Math.max(...a.sales.map((s: any) => new Date(s.saleDate).getTime()));
            const latestB = Math.max(...b.sales.map((s: any) => new Date(s.saleDate).getTime()));
            return latestB - latestA;
        });
    }, [salesData]);

    const stockHistoryProcedure = isManagement ? trpc.management.stock.getHistory : trpc.officer.stock.getHistory;
    const { data: ledgerData, isLoading: ledgerLoading } = (stockHistoryProcedure as any).useQuery(
        { farmerId: id ?? "", orgId: membership?.orgId ?? "" },
        { enabled: !!id && (isManagement ? !!membership?.orgId : true) && ledgerExpanded }
    );

    const stockBreakdownProcedure = isManagement ? trpc.management.stock.getStockBreakdown : trpc.officer.stock.getStockBreakdown;
    const { data: stockBreakdown, isLoading: isBreakdownLoading } = (stockBreakdownProcedure as any).useQuery(
        { farmerId: id ?? "", orgId: membership?.orgId ?? "" },
        { enabled: !!id && (isManagement ? !!membership?.orgId : true) }
    );

    const refetchAll = useCallback(async () => {
        await Promise.all([
            refetch(),
            utils.officer.cycles.listPast.invalidate({ farmerId: id }),
            utils.management.cycles.listPast.invalidate({ farmerId: id }),
            utils.officer.sales.getSaleEvents.invalidate(),
            utils.management.sales.getRecentSales.invalidate(),
            utils.officer.stock.getHistory.invalidate({ farmerId: id }),
            utils.management.stock.getHistory.invalidate({ farmerId: id }),
            utils.officer.stock.getStockBreakdown.invalidate({ farmerId: id }),
            utils.management.stock.getStockBreakdown.invalidate({ farmerId: id }),
            utils.officer.cycles.getDetails.invalidate(),
            utils.management.cycles.getDetails.invalidate(),
        ]);
    }, [id, refetch, utils]);

    const [refreshing, setRefreshing] = useState(false);
    const handleRefresh = useCallback(async () => {
        setRefreshing(true);
        await refetchAll();
        setRefreshing(false);
    }, [refetchAll]);

    const handleCycleAction = useCallback((action: CycleAction, cycle: any) => {
        setSelectedCycleId(cycle.id);
        const requiresPro = ['sell', 'edit_doc', 'edit_age', 'correct_mortality', 'backdate'];
        if (requiresPro.includes(action) && !membership?.isPro) {
            setProModal({ open: true, feature: "Advanced Cycle Actions" });
            return;
        }

        switch (action) {
            case 'sell': setIsSellOpen(true); break;
            case 'add_mortality': setIsAddMortalityOpen(true); break;
            case 'edit_doc': setIsEditDocOpen(true); break;
            case 'edit_age': setIsEditAgeOpen(true); break;
            case 'edit_bird_type': setIsEditBirdTypeOpen(true); break;
            case 'correct_mortality': setIsCorrectMortalityOpen(true); break;
            case 'end_cycle': setIsEndCycleOpen(true); break;
            case 'reopen': setIsReopenModalOpen(true); break;
            case 'delete': setIsDeleteCycleOpen(true); break;
            case 'backdate': setIsBackdateOpen(true); break;
        }
    }, [membership?.isPro]);

    const [renderSalesCards, setRenderSalesCards] = useState(false);
    const [renderHistoryCards, setRenderHistoryCards] = useState(false);
    const [renderLedgerCards, setRenderLedgerCards] = useState(false);

    useEffect(() => {
        if (salesExpanded && salesData?.length && !salesLoading) {
            const timer = setTimeout(() => {
                setRenderSalesCards(true);
            }, 100);
            return () => clearTimeout(timer);
        } else {
            setRenderSalesCards(false);
        }
    }, [salesExpanded, salesData, salesLoading]);

    useEffect(() => {
        if (historyExpanded && historyData?.items?.length && !historyLoading) {
            const timer = setTimeout(() => {
                setRenderHistoryCards(true);
            }, 100);
            return () => clearTimeout(timer);
        } else {
            setRenderHistoryCards(false);
        }
    }, [historyExpanded, historyData, historyLoading]);

    useEffect(() => {
        if (ledgerExpanded && ledgerData?.length && !ledgerLoading) {
            const timer = setTimeout(() => {
                setRenderLedgerCards(true);
            }, 100);
            return () => clearTimeout(timer);
        } else {
            setRenderLedgerCards(false);
        }
    }, [ledgerExpanded, ledgerData, ledgerLoading]);

    if (isLoading) {
        return (
            <View className="flex-1 bg-background items-center justify-center">
                <BirdyLoader size={48} color={"#10b981"} />
                <Text className="mt-4 text-muted-foreground font-medium uppercase tracking-widest text-xs">Fetching Detail...</Text>
            </View>
        );
    }

    if (!farmer) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Farmer Details" />
                <View className="flex-1 items-center justify-center p-10 opacity-50">
                    <Text className="text-center text-lg font-medium">Farmer not found</Text>
                </View>
            </View>
        );
    }

    const { cycles: rawActiveCycles = [] } = farmer;
    const activeCycles = rawActiveCycles.filter((c: any) => c.status === 'active');
    const archivedCycles = historyData?.items ?? [];

    const mainStock = Number(farmer.mainStock ?? 0);
    const activeConsumption = activeCycles.reduce((acc: number, c: any) => acc + (parseFloat(c.intake) || 0), 0);
    const availableStock = mainStock - activeConsumption;

    const activeCyclesCount = activeCycles.length;
    const lastCycleEndDate = farmer.lastCycleEndDate ? new Date(farmer.lastCycleEndDate) : null;

    const idleDays =
        activeCyclesCount === 0 && lastCycleEndDate
            ? (() => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const end = new Date(lastCycleEndDate);
                end.setHours(0, 0, 0, 0);
                return Math.max(0, Math.floor((today.getTime() - end.getTime()) / (1000 * 60 * 60 * 24)));
            })()
            : null;

    const selectedCycle = (() => {
        if (!selectedCycleId) return null;
        const active = activeCycles.find((c: any) => c.id === selectedCycleId);
        if (active) return active;
        const archived = archivedCycles.find((c: any) => c.id === selectedCycleId);
        if (archived) return { ...archived, type: 'history' };
        return null;
    })();

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader
                title=""
                leftElement={
                    <Pressable onPress={() => router.back()} className="p-2 -ml-2">
                        <Icon as={ArrowLeft} size={24} className="text-foreground" />
                    </Pressable>
                }
            />

            <ScrollView keyboardShouldPersistTaps="handled"
                contentContainerClassName="p-4 pb-20"
                className="flex-1"
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={handleRefresh}
                        colors={["#16a34a"]}
                        tintColor={"#16a34a"}
                    />
                }
            >
                {/* Farmer Title Section */}
                <View className="mb-8 bg-card p-5 rounded-[24px] border border-border/50 shadow-sm">
                    <View className="flex-row items-center gap-4">
                        {/* Avatar/Icon Circle */}
                        <View className="w-16 h-16 rounded-2xl bg-primary/10 items-center justify-center border border-primary/20">
                            <Icon as={Activity} size={32} className="text-primary" />
                        </View>

                        <View className="flex-1">
                            <View className="flex-row justify-between items-start">
                                <View className="flex-1">
                                    <Text className="text-2xl font-black text-foreground uppercase tracking-tight">{farmer.name}</Text>
                                    {farmer.code ? (
                                        <Pressable disabled={!canEditMoney} onPress={() => setIsCodeOpen(true)} className="flex-row items-center gap-1.5 mt-0.5">
                                            <Text className="text-sm font-bold text-primary">#{farmer.code}</Text>
                                            {canEditMoney && <Icon as={Pencil} size={12} className="text-muted-foreground" />}
                                        </Pressable>
                                    ) : canEditMoney ? (
                                        <Pressable onPress={() => setIsCodeOpen(true)} className="flex-row items-center gap-1.5 mt-0.5">
                                            <Text className="text-sm font-bold text-amber-500">New farmer · Add code</Text>
                                        </Pressable>
                                    ) : (
                                        <Text className="text-sm font-bold text-amber-500 mt-0.5">New farmer</Text>
                                    )}
                                    <View className="flex-row items-center gap-1.5 mt-0.5">
                                        <View className="w-2 h-2 rounded-full bg-emerald-500" />
                                        <Text className="text-sm font-bold text-muted-foreground">{farmer.location || "No location"}</Text>
                                    </View>
                                </View>
                                <Pressable
                                    onPress={() => setIsEditOpen(true)}
                                    className="h-10 w-10 items-center justify-center rounded-xl bg-muted/30 border border-border/50 active:bg-muted/50"
                                >
                                    <Icon as={MoreVertical} size={20} className="text-muted-foreground" />
                                </Pressable>
                            </View>
                        </View>
                    </View>

                    {/* Metadata Badges */}
                    <View className="flex-row flex-wrap gap-2 mt-5 pt-4 border-t border-border/30">
                        {farmer.createdAt && (
                            <View className="bg-primary/5 px-3 py-1.5 rounded-full border border-primary/10 flex-row items-center gap-1.5">
                                <Icon as={CalendarIcon} size={12} className="text-primary" />
                                <Text className="text-[10px] font-bold text-primary uppercase tracking-wider">
                                    Joined {format(new Date(farmer.createdAt), "dd MMM yy")}
                                </Text>
                            </View>
                        )}
                        {idleDays !== null && (
                            <View className="bg-orange-500/5 px-3 py-1.5 rounded-full border border-orange-500/10 flex-row items-center gap-1.5">
                                <View className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                                <Text className="text-[10px] font-bold text-orange-500 uppercase tracking-wider">
                                    Idle {idleDays} day{idleDays === 1 ? "" : "s"}
                                </Text>
                            </View>
                        )}
                        <View className="bg-muted/30 px-3 py-1.5 rounded-full border border-border/50 flex-row items-center gap-1.5">
                            <Icon as={Bird} size={12} className="text-muted-foreground" />
                            <Text className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                                {activeCycles.length} Active Cycles
                            </Text>
                        </View>
                    </View>
                </View>

                {/* ESTIMATED REMAINING Card */}
                <Card className="mb-4 bg-card border-border/50 overflow-hidden">
                    <CardContent className="p-5">
                        <Text className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">Estimated Remaining</Text>
                        <View className="flex-row items-baseline gap-2 mb-6">
                            <Text className="text-4xl font-black text-foreground">{availableStock.toFixed(2)}</Text>
                            <Text className="text-sm text-muted-foreground">bags</Text>
                        </View>

                        <View className="flex-row justify-between mb-3">
                            <View>
                                <Text className="text-xs text-muted-foreground mb-1">Active Cycle Use</Text>
                                <Text className="text-sm font-bold text-orange-500">+{activeConsumption.toFixed(2)} bags</Text>
                            </View>
                            <View className="items-start">
                                <Text className="text-xs text-muted-foreground mb-1">Total Provisioned (Ledger)</Text>
                                <Text className="text-sm font-bold text-foreground">{mainStock.toFixed(2)} bags</Text>
                            </View>
                        </View>

                        {/* Progress bar */}
                        <View className="h-2 w-full bg-emerald-500/20 rounded-full mt-1 overflow-hidden flex-row">
                            <View className="h-full bg-emerald-500" style={{ width: `${mainStock > 0 ? (availableStock / mainStock) * 100 : 0}%` }} />
                            <View className="h-full bg-orange-500" style={{ width: `${mainStock > 0 ? (activeConsumption / mainStock) * 100 : 0}%` }} />
                        </View>

                        <StockDistributionChips
                            data={stockBreakdown}
                            isLoading={isBreakdownLoading}
                            className="mt-4"
                            onEditPress={() => setIsFeedDistributionOpen(true)}
                        />
                    </CardContent>
                </Card>

                {/* QUICK ACTIONS BAR */}
                <View className="flex-row gap-2 mb-4">
                    <Pressable
                        onPress={() => setIsRestockOpen(true)}
                        className="flex-1 bg-emerald-500/10 h-12 rounded-xl items-center justify-center flex-row gap-1.5 border border-emerald-500/20 active:bg-emerald-500/20"
                    >
                        <Icon as={Package} size={14} className="text-emerald-500" />
                        <Text className="text-emerald-500 font-bold text-[10px] uppercase tracking-wider">Restock</Text>
                    </Pressable>
                    <Pressable
                        onPress={() => setIsCorrectionOpen(true)}
                        className="flex-1 bg-amber-500/10 h-12 rounded-xl items-center justify-center flex-row gap-1.5 border border-amber-500/20 active:bg-amber-500/20"
                    >
                        <Icon as={Wrench} size={14} className="text-amber-500" />
                        <Text className="text-amber-500 font-bold text-[10px] uppercase tracking-wider">Fix</Text>
                    </Pressable>
                    <Pressable
                        onPress={() => setIsTransferOpen(true)}
                        className="flex-1 bg-blue-500/10 h-12 rounded-xl items-center justify-center flex-row gap-1.5 border border-blue-500/20 active:bg-blue-500/20"
                    >
                        <Icon as={ArrowRightLeft} size={14} className="text-blue-500" />
                        <Text className="text-blue-500 font-bold text-[10px] uppercase tracking-wider">Transfer</Text>
                    </Pressable>
                    <Pressable
                        onPress={() => setIsStartCycleOpen(true)}
                        className="flex-1 bg-primary/10 h-12 rounded-xl items-center justify-center flex-row gap-1.5 border border-primary/20 active:bg-primary/20"
                    >
                        <Icon as={Plus} size={14} className="text-primary" />
                        <Text className="text-primary font-bold text-[10px] uppercase tracking-wider">Cycle</Text>
                    </Pressable>
                </View>

                {/* MONEY INFO: opens this farmer's Money info page */}
                <Pressable
                    onPress={() => router.push(`/money/${farmer.id}` as any)}
                    className="mb-4 h-12 rounded-xl flex-row items-center justify-center gap-2 bg-violet-500/10 border border-violet-500/20 active:bg-violet-500/20"
                >
                    <Icon as={Wallet} size={14} className="text-violet-500" />
                    <Text className="text-violet-500 font-bold text-[10px] uppercase tracking-wider">Money info</Text>
                </Pressable>

                {/* SECURITY DEPOSIT Card */}
                <Card className="mb-8 border-border/50 bg-card overflow-hidden">
                    <CardContent className="p-5">
                        <View className="flex-row items-center gap-2 mb-3">
                            <Icon as={Link} size={14} className="text-muted-foreground" />
                            <Text className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Security Deposit</Text>
                        </View>
                        <Text className="text-2xl font-black text-foreground mb-6">TK. {Number(farmer.securityMoney ?? 0).toLocaleString()}</Text>

                        <View className="flex-row gap-3">
                            <Button variant="outline" className="flex-1 bg-transparent border-border/50 flex-row gap-2 h-10" onPress={() => setIsSecurityOpen(true)}>
                                <Icon as={Pencil} size={14} className="text-foreground" />
                                <Text className="font-bold text-foreground text-sm">Edit Amount</Text>
                            </Button>
                            <Button variant="outline" className="flex-1 bg-transparent border-border/50 flex-row gap-2 h-10" onPress={() => router.push({ pathname: `/farmer/${farmer.id}/ledger`, params: { initialTab: 'security' } } as any)}>
                                <Icon as={History} size={14} className="text-foreground" />
                                <Text className="font-bold text-foreground text-sm">History</Text>
                            </Button>
                        </View>
                    </CardContent>
                </Card>

                {/* PROBLEMATIC FEED Card */}
                <Card className="mb-8 border-red-500/20 overflow-hidden">
                    <CardContent className="p-5">
                        <View className="flex-row items-center gap-2 mb-3">
                            <Icon as={AlertCircle} size={14} className="text-red-500" />
                            <Text className="text-xs font-bold text-red-500 uppercase tracking-wider">Problematic Feed</Text>
                        </View>
                        <Text className="text-2xl font-black text-foreground mb-6">{Number(farmer.problematicFeed ?? 0).toLocaleString()} <Text className="text-base text-muted-foreground">bags</Text></Text>

                        <View className="flex-row gap-3">
                            <Button variant="outline" className="flex-1 bg-destructive/10 border-destructive/20 flex-row gap-2 h-10" onPress={() => setIsProblematicOpen(true)}>
                                <Icon as={Pencil} size={14} className="text-destructive" />
                                <Text className="font-bold text-red-500 text-sm">Update Record</Text>
                            </Button>
                        </View>
                    </CardContent>
                </Card>

                {/* Accordions */}
                <View className="mb-8 mt-4">
                    {/* ACTIVE CYCLES */}
                    <View className="border-t border-border/10">
                        <Pressable className="flex-row items-center justify-between py-5" onPress={() => setActiveExpanded(!activeExpanded)}>
                            <View className="flex-row items-center gap-3">
                                <Icon as={Activity} size={20} className="text-emerald-500" />
                                <Text className="text-lg font-black text-foreground">Active Cycles</Text>
                            </View>
                            <Icon as={activeExpanded ? ChevronUp : ChevronDown} size={20} className="text-muted-foreground" />
                        </Pressable>
                        {activeExpanded && (
                            <View className="pb-5">
                                {activeCycles.length > 0 ? (
                                    activeCycles.map((cycle: any) => (
                                        <CycleCard
                                            key={cycle.id}
                                            cycle={{
                                                ...cycle,
                                                intake: Number(cycle.intake),
                                                farmerMainStock: mainStock,
                                                farmerProblematicFeed: Number(farmer.problematicFeed ?? 0),
                                            }}
                                            onPress={() => router.push(`/cycle/${cycle.id}` as any)}
                                            onAction={handleCycleAction}
                                        />
                                    ))
                                ) : (
                                    <Card className="border-dashed border-border/50 bg-muted/10 h-32 mt-2">
                                        <CardContent className="flex-1 items-center justify-center gap-2">
                                            <Icon as={Bird} size={32} className="text-muted-foreground/20" />
                                            <Text className="text-muted-foreground text-sm font-medium">No active cycles</Text>
                                            <Button variant="ghost" size="sm" className="mt-1" onPress={() => setIsStartCycleOpen(true)}>
                                                <Text className="text-primary font-bold">Launch First Batch</Text>
                                            </Button>
                                        </CardContent>
                                    </Card>
                                )}
                            </View>
                        )}
                    </View>

                    {/* SALES HISTORY */}
                    <View className="border-t border-border/10">
                        <Pressable className="flex-row items-center justify-between py-5" onPress={() => {
                            if (!membership?.isPro) {
                                setProModal({ open: true, feature: "Sales History" });
                                return;
                            }
                            setSalesExpanded(!salesExpanded);
                        }}>
                            <View className="flex-row items-center gap-3">
                                <Icon as={ShoppingCart} size={20} className="text-blue-500" />
                                <Text className="text-lg font-black text-foreground">Sales History</Text>
                            </View>
                            <Icon as={salesExpanded ? ChevronUp : ChevronDown} size={20} className="text-muted-foreground" />
                        </Pressable>
                        {salesExpanded && (
                            <View className="pb-5">
                                {salesLoading ? (
                                    <View className="py-20 items-center justify-center">
                                        <BirdyLoader size={48} />
                                        <Text className="text-[10px] text-muted-foreground font-black uppercase tracking-[0.2em] mt-4 opacity-50">Fetching Sales</Text>
                                    </View>
                                ) : groupedSales.length ? (
                                    renderSalesCards ? (
                                        <View className="gap-2">
                                            {groupedSales.map((cycleGroup: any, idx: number) => (
                                                <CycleRowAccordion
                                                    key={cycleGroup.id}
                                                    cycle={cycleGroup}
                                                    isLast={idx === groupedSales.length - 1}
                                                    onRefresh={refetchAll}
                                                />
                                            ))}
                                        </View>
                                    ) : (
                                        <View className="py-20 items-center justify-center">
                                            <BirdyLoader size={48} color="#10b981" />
                                            <Text className="text-[10px] text-muted-foreground font-black uppercase tracking-[0.2em] mt-4 opacity-50">Rendering Cards</Text>
                                        </View>
                                    )
                                ) : (
                                    <Card className="border-dashed border-border/50 bg-muted/10 p-6 items-center">
                                        <Text className="text-muted-foreground text-sm font-medium">No sales recorded</Text>
                                    </Card>
                                )}
                            </View>
                        )}
                    </View>

                    {/* CYCLES HISTORY */}
                    <View className="border-t border-border/10">
                        <Pressable className="flex-row items-center justify-between py-5" onPress={() => setHistoryExpanded(!historyExpanded)}>
                            <View className="flex-row items-center gap-3">
                                <Icon as={Archive} size={20} className="text-muted-foreground" />
                                <Text className="text-lg font-black text-foreground">Cycles History</Text>
                            </View>
                            <Icon as={historyExpanded ? ChevronUp : ChevronDown} size={20} className="text-muted-foreground" />
                        </Pressable>
                        {historyExpanded && (
                            <View className="pb-5">
                                {historyLoading ? (
                                    <View className="py-20 items-center justify-center">
                                        <BirdyLoader size={48} />
                                        <Text className="text-[10px] text-muted-foreground font-black uppercase tracking-[0.2em] mt-4 opacity-50">Fetching History</Text>
                                    </View>
                                ) : archivedCycles.length > 0 ? (
                                    renderHistoryCards ? (
                                        archivedCycles.map((cycle: any) => (
                                            <CycleCard
                                                key={cycle.id}
                                                cycle={cycle as any}
                                                onPress={() => router.push(`/cycle/${cycle.id}` as any)}
                                                onAction={handleCycleAction}
                                            />
                                        ))
                                    ) : (
                                        <View className="py-20 items-center justify-center">
                                            <BirdyLoader size={48} color="#10b981" />
                                            <Text className="text-[10px] text-muted-foreground font-black uppercase tracking-[0.2em] mt-4 opacity-50">Rendering Cards</Text>
                                        </View>
                                    )
                                ) : (
                                    <Card className="border-dashed border-border/50 bg-muted/10 p-6 items-center">
                                        <Text className="text-muted-foreground text-sm font-medium">No past cycles</Text>
                                    </Card>
                                )}
                            </View>
                        )}
                    </View>

                    {/* STOCK LEDGER */}
                    <View className="border-y border-border/10">
                        <Pressable className="flex-row items-center justify-between py-5" onPress={() => setLedgerExpanded(!ledgerExpanded)}>
                            <View className="flex-row items-center gap-3">
                                <Icon as={Scale} size={20} className="text-orange-500" />
                                <Text className="text-lg font-black text-foreground">Stock Ledger</Text>
                            </View>
                            <Icon as={ledgerExpanded ? ChevronUp : ChevronDown} size={20} className="text-muted-foreground" />
                        </Pressable>
                        {ledgerExpanded && (
                            <View className="pb-5">
                                <View className="mb-4 bg-muted/10 p-3 rounded-xl border border-border/30 gap-2">
                                    <View className="flex-row items-center justify-between">
                                        <Text className="text-xs text-muted-foreground uppercase font-bold tracking-widest">Main Stock</Text>
                                        <View className="flex-row items-baseline gap-1">
                                            <Text className="text-xl font-black text-foreground">{farmer.mainStock.toFixed(2) || 0}</Text>
                                            <Text className="text-xs font-medium text-muted-foreground">b</Text>
                                        </View>
                                    </View>
                                    <StockDistributionChips
                                        data={stockBreakdown}
                                        isLoading={isBreakdownLoading}
                                        onEditPress={() => setIsFeedDistributionOpen(true)}
                                    />
                                </View>
                                {ledgerLoading ? (
                                    <View className="py-20 items-center justify-center">
                                        <BirdyLoader size={48} />
                                        <Text className="text-[10px] text-muted-foreground font-black uppercase tracking-[0.2em] mt-4 opacity-50">Fetching Ledger</Text>
                                    </View>
                                ) : ledgerData && ledgerData.length > 0 ? (
                                    renderLedgerCards ? (() => {

                                        const DATE_BORDER_PALETTE = [
                                            "border-primary/30",
                                            "border-blue-400/30",
                                            "border-amber-400/30",
                                            "border-emerald-400/30",
                                            "border-purple-400/30",
                                        ];
                                        const entries = ledgerData.slice(0, 5);
                                        const groups: { dateKey: string; logs: any[] }[] = [];
                                        entries.forEach((log: any) => {
                                            const dateKey = format(new Date(log.createdAt), "yyyy-MM-dd");
                                            const lastGroup = groups[groups.length - 1];
                                            if (lastGroup && lastGroup.dateKey === dateKey) {
                                                lastGroup.logs.push(log);
                                            } else {
                                                groups.push({ dateKey, logs: [log] });
                                            }
                                        });

                                        return (
                                            <>
                                                {groups.map((group, groupIndex) => (
                                                    <View
                                                        key={group.dateKey}
                                                        className={`mb-3 rounded-2xl border-2 overflow-hidden ${DATE_BORDER_PALETTE[groupIndex % DATE_BORDER_PALETTE.length]}`}
                                                    >
                                                        <View className="px-3 py-1.5 bg-muted/20">
                                                            <Text className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">
                                                                {format(new Date(group.logs[0].createdAt), "dd MMM yyyy")}
                                                            </Text>
                                                        </View>
                                                        {group.logs.map((log: any) => {
                                                            const amt = parseFloat(log.amount);
                                                            const isPositive = amt > 0;
                                                            return (
                                                                <Card key={log.id} className="border-0 border-t border-border/10 rounded-none bg-card overflow-hidden">
                                                                    <CardContent className="p-0">
                                                                        <View className="flex-row items-center">
                                                                            {/* Left color strip */}
                                                                            <View className={`w-1 self-stretch ${isPositive ? 'bg-emerald-500' : 'bg-orange-500'}`} />
                                                                            <View className="flex-1 p-3">
                                                                                <View className="flex-row justify-between items-start">
                                                                                    <View className="flex-1">
                                                                                        <View className="flex-row items-center gap-1.5">
                                                                                            <Text className="font-bold text-foreground text-sm">{log.type}</Text>
                                                                                            {log.feedType && (
                                                                                                <View className="bg-primary/10 px-1.5 py-0.5 rounded">
                                                                                                    <Text className="text-[9px] font-black text-primary uppercase">{log.feedType}</Text>
                                                                                                </View>
                                                                                            )}
                                                                                        </View>
                                                                                        {log.note ? <Text className="text-[10px] text-muted-foreground/70 mt-0.5" numberOfLines={1}>{log.note}</Text> : null}
                                                                                    </View>
                                                                                    <View className="items-end gap-1">
                                                                                        <Text className={`font-black text-sm ${isPositive ? 'text-emerald-500' : 'text-orange-500'}`}>
                                                                                            {isPositive ? '+' : ''}{amt.toFixed(1)} b
                                                                                        </Text>
                                                                                        <Pressable
                                                                                            onPress={() => setEditingFeedTypeLog(log)}
                                                                                            hitSlop={8}
                                                                                            className="p-1"
                                                                                        >
                                                                                            <Icon as={Tag} size={12} className="text-blue-500" />
                                                                                        </Pressable>
                                                                                    </View>
                                                                                </View>
                                                                            </View>
                                                                        </View>
                                                                    </CardContent>
                                                                </Card>
                                                            );
                                                        })}
                                                    </View>
                                                ))}
                                                <Button variant="outline" className="mt-2 h-10 border-border/50" onPress={() => router.push(`/farmer/${farmer.id}/ledger` as any)}>
                                                    <Text className="text-foreground font-bold">View Full Ledger</Text>
                                                </Button>
                                            </>
                                        );
                                    })() : (
                                        <View className="py-20 items-center justify-center">
                                            <BirdyLoader size={48} color="#10b981" />
                                            <Text className="text-[10px] text-muted-foreground font-black uppercase tracking-[0.2em] mt-4 opacity-50">Rendering Logs</Text>
                                        </View>
                                    )
                                ) : (
                                    <Card className="border-dashed border-border/50 bg-muted/10 p-6 items-center">
                                        <Text className="text-muted-foreground text-sm font-medium">No stock transactions</Text>
                                    </Card>
                                )}
                            </View>
                        )}
                    </View>
                </View>

                {/* Dangerous Zone */}
                <View className="mt-12 mb-10">
                    <Card className="border-destructive/20 bg-destructive/5 overflow-hidden rounded-[24px]">
                        <CardContent className="p-6">
                            <View className="flex-row items-center gap-3 mb-4">
                                <View className="w-10 h-10 rounded-full bg-destructive/10 items-center justify-center">
                                    <Icon as={AlertCircle} size={20} className="text-destructive" />
                                </View>
                                <View>
                                    <Text className="text-base font-black text-foreground uppercase tracking-tight">Danger Zone</Text>
                                    <Text className="text-xs text-muted-foreground">Permanent actions for this profile</Text>
                                </View>
                            </View>

                            <Text className="text-sm text-muted-foreground mb-6 leading-5">
                                Deleting this farmer profile will permanently remove all associated cycles, stock history, and sales record. This action cannot be undone.
                            </Text>

                            <Button
                                variant="destructive"
                                onPress={() => setIsDeleteOpen(true)}
                                className="h-14 rounded-2xl flex-row items-center justify-center gap-2 shadow-none"
                            >
                                <Icon as={Trash2} size={18} className="text-destructive-foreground" />
                                <Text className="text-destructive-foreground font-bold">Delete Farmer Profile</Text>
                            </Button>
                        </CardContent>
                    </Card>
                </View>
            </ScrollView>

            {/* Farmer-level Modals */}
            <RestockModal
                open={isRestockOpen}
                onOpenChange={setIsRestockOpen}
                farmerId={farmer.id}
                farmerName={farmer.name} onSuccess={() => {
                    refetchAll(); utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                }}
            />
            <StockCorrectionModal
                open={isCorrectionOpen}
                onOpenChange={setIsCorrectionOpen}
                farmerId={farmer.id}
                farmerName={farmer.name} onSuccess={() => {
                    refetchAll(); utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                }}
            />
            <SecurityMoneyModal
                open={isSecurityOpen}
                onOpenChange={setIsSecurityOpen}
                farmer={farmer} onSuccess={() => {
                    refetchAll(); utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                }}
            />
            <ProblematicFeedModal
                open={isProblematicOpen}
                onOpenChange={setIsProblematicOpen}
                farmer={farmer} onSuccess={() => {
                    refetchAll(); utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                    utils.officer.cycles.listActive.invalidate();
                    utils.management.cycles.listActive.invalidate();
                }}
            />
            <FarmerCodeSheet open={isCodeOpen} farmerId={farmer.id} code={farmer.code ?? null} onClose={() => setIsCodeOpen(false)} />
            <EditFarmerModal
                open={isEditOpen}
                onOpenChange={setIsEditOpen}
                farmer={farmer} onSuccess={() => {
                    refetchAll(); utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                }}
            />
            <CycleModal
                open={isStartCycleOpen}
                onOpenChange={setIsStartCycleOpen}
                orgId={membership?.orgId || ""}
                initialFarmer={farmer}
                onSuccess={() => {
                    refetchAll(); utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                }}
            />
            <DeleteFarmerModal
                open={isDeleteOpen}
                onOpenChange={setIsDeleteOpen}
                farmerId={farmer.id}
                organizationId={farmer.organizationId}
                farmerName={farmer.name}
            />
            <TransferStockModal
                open={isTransferOpen}
                onOpenChange={setIsTransferOpen}
                sourceFarmerId={farmer.id}
                sourceFarmerName={farmer.name}
                availableStock={mainStock}
                onSuccess={() => {
                    refetchAll();
                    utils.officer.stock.getAllFarmersStock.invalidate();
                    utils.management.stock.getAllFarmersStock.invalidate();
                }}
            />

            <FeedDistributionModal
                farmerId={farmer.id}
                orgId={membership?.orgId}
                open={isFeedDistributionOpen}
                onOpenChange={setIsFeedDistributionOpen}
                onSuccess={refetchAll}
            />

            <EditFeedTypeModal
                log={editingFeedTypeLog}
                orgId={membership?.orgId}
                open={!!editingFeedTypeLog}
                onOpenChange={(open) => !open && setEditingFeedTypeLog(null)}
                onSuccess={refetchAll}
            />

            {/* Cycle-level Modals */}
            {selectedCycle && (
                <>
                    <SellModal
                        cycleId={selectedCycle.id}
                        farmerId={selectedCycle.farmerId || farmer.id}
                        cycleName={selectedCycle.name}
                        farmerName={selectedCycle.farmerName || farmer.name}
                        farmerLocation={selectedCycle.farmerLocation || farmer.location || ''}
                        farmerMobile={selectedCycle.farmerMobile || farmer.mobile || ''}
                        cycleAge={selectedCycle.age || 0}
                        doc={selectedCycle.doc}
                        mortality={selectedCycle.mortality || 0}
                        birdsSold={selectedCycle.birdsOut ?? selectedCycle.birdsSold ?? 0}
                        intake={parseFloat(String(selectedCycle.intake || 0))}
                        startDate={selectedCycle.createdAt ? new Date(selectedCycle.createdAt) : new Date()}
                        officialInputDate={selectedCycle.officialInputDate ? new Date(selectedCycle.officialInputDate) : undefined}
                        open={isSellOpen}
                        onOpenChange={setIsSellOpen}
                        onSuccess={refetchAll}
                    />

                    <AddMortalityModal
                        cycleId={selectedCycle.id}
                        startDate={selectedCycle.createdAt ? new Date(selectedCycle.createdAt) : null}
                        farmerName={selectedCycle.farmerName || farmer.name}
                        open={isAddMortalityOpen}
                        onOpenChange={setIsAddMortalityOpen}
                        onSuccess={refetchAll}
                    />

                    <CorrectDocModal
                        cycleId={selectedCycle.id}
                        currentDoc={parseInt(String(selectedCycle.doc || 0))}
                        open={isEditDocOpen}
                        onOpenChange={setIsEditDocOpen}
                        onSuccess={refetchAll}
                    />

                    <CorrectAgeModal
                        cycleId={selectedCycle.id}
                        currentAge={selectedCycle.age}
                        open={isEditAgeOpen}
                        onOpenChange={setIsEditAgeOpen}
                        onSuccess={refetchAll}
                    />

                    <EditBirdTypeModal
                        cycleId={selectedCycle.id}
                        currentBirdType={selectedCycle.birdType}
                        open={isEditBirdTypeOpen}
                        onOpenChange={setIsEditBirdTypeOpen}
                        onSuccess={refetchAll}
                    />

                    <CorrectMortalityModal
                        cycleId={selectedCycle.id}
                        open={isCorrectMortalityOpen}
                        onOpenChange={setIsCorrectMortalityOpen}
                        onSuccess={refetchAll}
                    />

                    <EndCycleModal
                        cycle={selectedCycle}
                        farmerName={selectedCycle.farmerName || farmer.name}
                        open={isEndCycleOpen}
                        onOpenChange={setIsEndCycleOpen}
                        onRecordSale={() => {
                            if (!membership?.isPro) {
                                setProModal({ open: true, feature: "Sell Birds" });
                                return;
                            }
                            setIsSellOpen(true);
                        }}
                        onSuccess={refetchAll}
                    />

                    <ReopenCycleModal
                        open={isReopenModalOpen}
                        onOpenChange={setIsReopenModalOpen}
                        historyId={selectedCycle.id}
                        cycleName={selectedCycle.cycle?.name || selectedCycle.name || "Unknown Cycle"}
                        onSuccess={refetchAll}
                    />

                    <DeleteCycleModal
                        open={isDeleteCycleOpen}
                        onOpenChange={setIsDeleteCycleOpen}
                        historyId={selectedCycle.id}
                        cycleName={selectedCycle.cycle?.name || selectedCycle.name || "Unknown Cycle"}
                        onSuccess={refetchAll}
                    />

                    <BackdateCycleModal
                        cycle={{
                            id: selectedCycle.id,
                            startDate: selectedCycle.startDate || selectedCycle.createdAt || new Date(),
                            endDate: selectedCycle.endDate || new Date(),
                        }}
                        farmerName={selectedCycle.farmerName || farmer.name}
                        open={isBackdateOpen}
                        onOpenChange={setIsBackdateOpen}
                        onSuccess={refetchAll}
                    />
                </>
            )}

            <ProAccessModal
                open={proModal.open}
                onOpenChange={(open) => setProModal(prev => ({ ...prev, open }))}
                feature={proModal.feature}
            />
        </View>
    );
}
