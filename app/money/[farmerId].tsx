import { EntryDetailsSheet } from "@/components/money/entry-details-sheet";
import { EntryFormSheet } from "@/components/money/entry-form-sheet";
import { EntryMessageSheet } from "@/components/money/entry-message-sheet";
import { FarmerCodeSheet } from "@/components/money/farmer-code-sheet";
import { OpeningBalanceSheet } from "@/components/money/opening-balance-sheet";
import { StatementRangeSheet } from "@/components/money/statement-range-sheet";
import type { FarmerRow } from "@/components/money/types";
import { ProBlocker } from "@/components/pro-blocker";
import { ScreenHeader } from "@/components/screen-header";
import { Icon } from "@/components/ui/icon";
import { BirdyLoader } from "@/components/ui/loading-state";
import { Text } from "@/components/ui/text";
import { statementDescription } from "@/lib/money/banks";
import { takaBD } from "@/lib/money/format";
import { trpc } from "@/lib/trpc";
import { useMoneyApi } from "@/lib/use-money-api";
import { format } from "date-fns";
import { router, useLocalSearchParams } from "expo-router";
import { ArrowLeft, Pencil } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { toast } from "sonner-native";

/** "−৳1,000" for negatives, "৳1,000" otherwise. */
const signedTaka = (n: number) => `${n < 0 ? "−" : ""}${takaBD(n)}`;
const kgText = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const balanceColor = (n: number) => (n > 0 ? "text-destructive" : n < 0 ? "text-primary" : "text-foreground");

function StatementRow({ row, onPress }: { row: FarmerRow; onPress: () => void }) {
    const e = row.entry;
    const sale = e.purpose === "broiler_sale";
    const reverted = e.status === "reverted";
    const kg = e.sales.reduce((s: number, x: { kg: number }) => s + x.kg, 0);
    const bank = e.bankCode ? ` · ${statementDescription(e.bankCode, e.fromBankCode)}` : "";
    const title = sale
        ? `Broiler sale · ${e.sales.length} ${e.sales.length === 1 ? "sale" : "sales"} · ${kgText(kg)} kg${bank}`
        : `${e.purpose === "deposit" ? "Deposit" : "Security money"}${bank}`;
    return (
        <Pressable onPress={onPress} className={`flex-row items-center gap-3 py-3 border-b border-border/60 active:opacity-70 ${reverted ? "opacity-50" : ""}`}>
            <View className={`w-9 h-9 rounded-xl items-center justify-center ${sale ? "bg-destructive/10" : "bg-primary/10"}`}>
                <Text className={`text-base font-black ${sale ? "text-destructive" : "text-primary"}`}>{sale ? "↑" : "↓"}</Text>
            </View>
            <View className="flex-1 min-w-0">
                <View className="flex-row items-center gap-1.5">
                    <Text numberOfLines={1} className="shrink text-sm font-semibold text-foreground">{title}</Text>
                    {reverted && (
                        <View className="px-1.5 py-0.5 rounded bg-amber-500/15">
                            <Text className="text-[10px] font-bold text-amber-600">REVERTED</Text>
                        </View>
                    )}
                </View>
                <Text className="text-xs text-muted-foreground mt-0.5">{format(new Date(e.entryDate), "dd MMM yyyy")}</Text>
            </View>
            <View className="items-end shrink-0">
                <Text className={`text-sm font-bold ${reverted ? "line-through text-muted-foreground" : sale ? "text-destructive" : "text-primary"}`}>
                    {sale ? "+" : "−"}{takaBD(row.amount)}
                </Text>
                <Text className="text-[11px] text-muted-foreground mt-0.5">Bal {signedTaka(row.balanceAfter)}</Text>
            </View>
        </Pressable>
    );
}

export default function MoneyFarmerScreen() {
    const { farmerId, new: newParam } = useLocalSearchParams<{ farmerId: string; new?: string }>();
    const { orgId, canEdit, api, isPro } = useMoneyApi();
    const money = api as typeof trpc.officer.money;

    const query = money.farmer.useQuery({ orgId, farmerId }, { enabled: !!orgId && !!farmerId && isPro });
    const { data, isLoading, refetch } = query;

    const [refreshing, setRefreshing] = useState(false);
    const [openingOpen, setOpeningOpen] = useState(false);
    const [codeOpen, setCodeOpen] = useState(false);
    const [statementOpen, setStatementOpen] = useState(false);
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<FarmerRow | null>(null);
    const [detailsId, setDetailsId] = useState<string | null>(null);
    const [msg, setMsg] = useState<{ message: string; balanceText: string } | null>(null);

    // First open: ask for the opening balance. `?new=1`: open the entry form once the account exists.
    const autoOpened = useRef(false);
    useEffect(() => {
        if (!data || autoOpened.current) return;
        autoOpened.current = true;
        if (!data.account) {
            if (canEdit) setOpeningOpen(true);
        } else if (newParam === "1" && canEdit) {
            setFormOpen(true);
        }
    }, [data, canEdit, newParam]);

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        try {
            await refetch();
        } finally {
            setRefreshing(false);
        }
    }, [refetch]);

    const back = (
        <Pressable onPress={() => router.back()} className="p-2 -ml-2 mr-1">
            <Icon as={ArrowLeft} size={24} className="text-foreground" />
        </Pressable>
    );

    if (orgId && !isPro) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Money" leftElement={back} />
                <ProBlocker feature="Money info" description="Track every farmer's payments, balances and statements." />
            </View>
        );
    }

    if (isLoading || !orgId) {
        return (
            <View className="flex-1 bg-background items-center justify-center">
                <BirdyLoader size={48} color={"#10b981"} />
            </View>
        );
    }

    if (!data) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Money" leftElement={back} />
                <View className="flex-1 items-center justify-center p-10">
                    <Text className="text-center text-muted-foreground">{query.error?.message ?? "Farmer not found"}</Text>
                </View>
            </View>
        );
    }

    const { farmer, account, balance, canAsk, docPrice, runningDoc, rows, logs } = data;
    const farmerRef = { id: farmer.id, name: farmer.name, code: farmer.code };
    // Look the row up on every render so the details sheet follows refetches (edit, revert).
    const detailsRow = detailsId ? rows.find((r: FarmerRow) => r.entry.id === detailsId) ?? null : null;
    const metaLocation = farmer.location ? ` · ${farmer.location}` : "";

    const caption =
        balance < 0
            ? canAsk != null && docPrice != null
                ? `Eligible for ${canAsk.toLocaleString("en-IN")} DOC at ৳${docPrice.toLocaleString("en-IN")} each`
                : "In advance"
            : balance > 0
                ? "To collect"
                : "Settled";

    // `message` is null for a broiler sale: nothing to send, so just confirm it.
    const onSaved = async (message: string | null) => {
        const wasEdit = !!editing;
        setFormOpen(false);
        setEditing(null);
        const r = await refetch();
        if (message) setMsg({ message, balanceText: signedTaka(r.data?.balance ?? balance) });
        else toast.success(wasEdit ? "Sale updated" : "Sale added");
    };

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title={farmer.name} leftElement={back} />

            {!account ? (
                <View className="flex-1 items-center justify-center p-10 gap-4">
                    <Text className="text-center text-muted-foreground">
                        {canEdit ? "Set the opening balance to start Money info for this farmer." : "Not set up yet"}
                    </Text>
                    {canEdit && (
                        <Pressable onPress={() => setOpeningOpen(true)} className="px-5 py-3 rounded-xl bg-primary active:opacity-80">
                            <Text className="font-bold text-white">Set opening balance</Text>
                        </Pressable>
                    )}
                </View>
            ) : (
                <ScrollView
                    className="flex-1"
                    contentContainerClassName="p-4 pb-20"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#16a34a"]} tintColor={"#16a34a"} />}
                >
                    {/* Hero */}
                    <View className="bg-card rounded-[24px] border border-border p-5">
                        <View className="flex-row items-center flex-wrap">
                            {farmer.code ? (
                                <Pressable disabled={!canEdit} onPress={() => setCodeOpen(true)} className="flex-row items-center gap-1">
                                    <Text className="text-xs font-bold text-primary">#{farmer.code}</Text>
                                    {canEdit && <Pencil size={11} color="#94a3b8" />}
                                </Pressable>
                            ) : (
                                <Pressable disabled={!canEdit} onPress={() => setCodeOpen(true)}>
                                    <Text className="text-xs font-bold text-amber-600">New farmer{canEdit ? " · add code" : ""}</Text>
                                </Pressable>
                            )}
                            <Text className="text-xs text-muted-foreground">{metaLocation} · Balance</Text>
                        </View>
                        <Text className={`text-4xl font-black mt-1 ${balanceColor(balance)}`}>{signedTaka(balance)}</Text>
                        <Text className="text-sm text-muted-foreground mt-1">{caption}</Text>

                        <View className="flex-row gap-2 mt-4">
                            <View className="flex-1 rounded-xl bg-muted/40 p-2.5">
                                <Text className="text-[10px] uppercase text-muted-foreground font-semibold">Running DOC</Text>
                                <Text className="text-sm font-bold text-foreground mt-0.5">{runningDoc.toLocaleString("en-IN")}</Text>
                            </View>
                            <View className="flex-1 rounded-xl bg-muted/40 p-2.5">
                                <Text className="text-[10px] uppercase text-muted-foreground font-semibold">Security money</Text>
                                <Text className="text-sm font-bold text-foreground mt-0.5">{takaBD(farmer.securityMoney)}</Text>
                            </View>
                            <Pressable disabled={!canEdit} onPress={() => setOpeningOpen(true)} className="flex-1 rounded-xl bg-muted/40 p-2.5 active:opacity-70">
                                <View className="flex-row items-center gap-1">
                                    <Text className="text-[10px] uppercase text-muted-foreground font-semibold">Opening</Text>
                                    {canEdit && <Pencil size={10} color="#94a3b8" />}
                                </View>
                                <Text className={`text-sm font-bold mt-0.5 ${balanceColor(account.openingBalance)}`}>{signedTaka(account.openingBalance)}</Text>
                            </Pressable>
                        </View>
                    </View>

                    {/* Actions */}
                    <View className="flex-row gap-3 mt-4">
                        {canEdit && (
                            <Pressable onPress={() => { setEditing(null); setFormOpen(true); }} className="flex-1 py-3 rounded-xl bg-primary items-center active:opacity-80">
                                <Text className="font-bold text-white">+ New entry</Text>
                            </Pressable>
                        )}
                        <Pressable onPress={() => setStatementOpen(true)} className="flex-1 py-3 rounded-xl border border-border bg-card items-center active:opacity-80">
                            <Text className="font-bold text-foreground">⬇ Statement</Text>
                        </Pressable>
                    </View>

                    {/* Statement list */}
                    <Text className="text-base font-bold text-foreground mt-6 mb-1">Statement</Text>
                    {rows.map((row: FarmerRow) => (
                        <StatementRow key={row.entry.id} row={row} onPress={() => setDetailsId(row.entry.id)} />
                    ))}
                    <View className="flex-row items-center gap-3 py-3">
                        <View className="w-9 h-9 rounded-xl items-center justify-center bg-muted">
                            <Text className="text-base font-black text-muted-foreground">•</Text>
                        </View>
                        <View className="flex-1 min-w-0">
                            <Text className="text-sm font-semibold text-foreground">Opening balance</Text>
                            <Text className="text-xs text-muted-foreground mt-0.5">{format(new Date(account.cutoffDate), "dd MMM yyyy")}</Text>
                        </View>
                        <Text className={`text-sm font-bold ${balanceColor(account.openingBalance)}`}>{signedTaka(account.openingBalance)}</Text>
                    </View>
                </ScrollView>
            )}

            <OpeningBalanceSheet
                open={openingOpen}
                farmerId={farmer.id}
                initial={account}
                onDone={() => {
                    setOpeningOpen(false);
                    // `account` is still the pre-save value here: first-time setup via ?new=1 continues to the entry form.
                    if (newParam === "1" && canEdit && !account) setFormOpen(true);
                }}
                onClose={() => setOpeningOpen(false)}
            />
            <FarmerCodeSheet open={codeOpen} farmerId={farmer.id} code={farmer.code} onClose={() => setCodeOpen(false)} />
            {account && (
                <StatementRangeSheet
                    open={statementOpen}
                    farmer={farmerRef}
                    defaultFrom={new Date(account.cutoffDate)}
                    onClose={() => setStatementOpen(false)}
                />
            )}
            {account && (
                <EntryFormSheet
                    open={formOpen}
                    farmer={farmerRef}
                    editing={editing}
                    onSaved={onSaved}
                    onClose={() => { setFormOpen(false); setEditing(null); }}
                />
            )}
            <EntryDetailsSheet
                open={!!detailsRow}
                row={detailsRow}
                logs={detailsRow ? logs[detailsRow.entry.id] ?? [] : []}
                farmer={farmerRef}
                canEdit={canEdit}
                onEdit={(row: FarmerRow) => {
                    setDetailsId(null);
                    setEditing(row);
                    setFormOpen(true);
                }}
                onClose={() => setDetailsId(null)}
            />
            <EntryMessageSheet
                open={!!msg}
                message={msg?.message ?? ""}
                balanceText={msg?.balanceText ?? ""}
                onClose={() => setMsg(null)}
            />
        </View>
    );
}
