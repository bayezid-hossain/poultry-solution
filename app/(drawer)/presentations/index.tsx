import { ProBlocker } from "@/components/pro-blocker";
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { expoFiles } from "@/lib/presentation/expo-files";
import { fetchAutoData } from "@/lib/presentation/fetch-data";
import { createDeckStore, type DeckSummary } from "@/lib/presentation/storage";
import { newId } from "@/lib/presentation/model";
import { buildDeck, carryOver, DEPARTMENT } from "@/lib/presentation/templates";
import { trpc } from "@/lib/trpc";
import { useFocusEffect, useRouter } from "expo-router";
import { CopyPlus, FilePlus2, Presentation } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, View } from "react-native";
import { toast } from "sonner-native";

const store = createDeckStore(expoFiles);
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

const thisMonth = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const LOAD_ERROR = "Could not load your report data. Check your connection and try again.";

const isValidMonth = (m: string) => {
    const match = MONTH_RE.exec(m);
    if (!match) return false;
    const year = Number(match[1]);
    return year >= 2020 && year <= 2100; // getAnnualPerformance accepts 2020-2100
};

export default function PresentationsScreen() {
    const router = useRouter();
    const utils = trpc.useUtils();
    const { data: membership } = trpc.auth.getMyMembership.useQuery();
    const { data: session } = trpc.auth.getSession.useQuery();
    const [decks, setDecks] = useState<DeckSummary[]>([]);
    const [month, setMonth] = useState(thisMonth());
    const [target, setTarget] = useState("");
    const [busy, setBusy] = useState<"fresh" | "last" | null>(null);
    const creating = useRef(false);
    // DOC targets stored in the newest deck; used to pre-fill the target and to seed a fresh deck.
    const [storedTargets, setStoredTargets] = useState<Record<string, number>>({});
    // Long-press menu: the deck it is for, and whether the rename field is showing.
    const [menu, setMenu] = useState<{ deck: DeckSummary; renaming: boolean; title: string } | null>(null);

    const reload = useCallback(() => {
        store
            .list()
            .then(async (list) => {
                setDecks(list);
                const newest = list[0] ? await store.load(list[0].id).catch(() => null) : null;
                setStoredTargets(newest?.targets ?? {});
            })
            .catch(() => toast.error("Could not load presentations"));
    }, []);

    useFocusEffect(reload);

    // Pre-fill the target when the newest deck already has one for the selected month.
    useEffect(() => {
        const t = storedTargets[month];
        if (t != null) setTarget(String(t));
    }, [month, storedTargets]);

    const monthOk = isValidMonth(month);

    const create = async (fromLast: boolean) => {
        if (creating.current) return; // double tap
        if (!monthOk) {
            toast.error("Enter the month as YYYY-MM, for example 2026-12");
            return;
        }
        const orgId = membership?.orgId;
        if (!orgId) {
            toast.error("Your organization is still loading. Try again in a moment.");
            return;
        }
        creating.current = true;
        setBusy(fromLast ? "last" : "fresh");
        try {
            let auto;
            try {
                auto = await fetchAutoData(utils, orgId, month);
            } catch (e) {
                console.warn("Presentation report data failed to load", e);
                toast.error(LOAD_ERROR);
                return;
            }
            // Only the typed target; carryOver merges it over the previous deck's targets.
            const typed: Record<string, number> = target ? { [month]: Number(target) } : {};
            let deck;
            if (fromLast && decks.length > 0) {
                // The newest deck for an earlier month, or the most recently edited deck.
                const prev = [...decks].filter((d) => d.month < month).sort((a, b) => b.month.localeCompare(a.month))[0] ?? decks[0];
                deck = carryOver(await store.load(prev.id), { month, auto, targets: typed });
            } else {
                deck = buildDeck({
                    month,
                    officerName: session?.user?.name ?? "",
                    department: session?.user?.branchName ? `${DEPARTMENT}, ${session.user.branchName} Branch` : DEPARTMENT,
                    themeId: "newhope",
                    auto,
                    targets: { ...storedTargets, ...typed },
                });
            }
            await store.save(deck);
            router.push(`/presentations/${deck.id}` as any);
        } catch (e: any) {
            console.warn("Presentation build failed", e);
            toast.error("Could not build the presentation. Try again.");
        } finally {
            creating.current = false;
            setBusy(null);
        }
    };

    const manage = (d: DeckSummary) => setMenu({ deck: d, renaming: false, title: d.title });

    const rename = async () => {
        if (!menu) return;
        const title = menu.title.trim();
        if (!title) {
            toast.error("Enter a name");
            return;
        }
        setMenu(null);
        try {
            const deck = await store.load(menu.deck.id);
            await store.save({ ...deck, title, updatedAt: new Date().toISOString() });
            toast.success("Presentation renamed");
        } catch (e) {
            console.warn("Rename failed", e);
            toast.error("Could not rename the presentation");
        }
        reload();
    };

    const duplicate = async (d: DeckSummary) => {
        setMenu(null);
        try {
            const deck = await store.load(d.id);
            const now = new Date().toISOString();
            // Photos live in one shared folder and are only deleted when no deck uses them, so the copy can share them.
            await store.save({ ...deck, id: newId(), title: `${deck.title} (copy)`, createdAt: now, updatedAt: now });
            toast.success("Presentation duplicated");
        } catch (e) {
            console.warn("Duplicate failed", e);
            toast.error("Could not duplicate the presentation");
        }
        reload();
    };

    const confirmDelete = (d: DeckSummary) => {
        setMenu(null);
        Alert.alert("Delete presentation?", `"${d.title}" and its photos will be removed from this phone.`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: async () => {
                    try {
                        await store.remove(d.id);
                        toast.success("Presentation deleted");
                    } catch {
                        toast.error("Could not delete the presentation");
                    }
                    reload();
                },
            },
        ]);
    };

    if (membership && !membership.isPro) {
        return (
            <View className="flex-1 bg-background">
                <ScreenHeader title="Presentations" />
                <ProBlocker feature="Presentations" description="Build your monthly presentation from your reports and export it to PowerPoint." />
            </View>
        );
    }

    const header = (
        <Card className="mb-6 overflow-hidden border-border/50">
            <CardContent className="p-5 gap-4">
                <View className="flex-row items-center gap-4">
                    <View className="w-12 h-12 rounded-2xl bg-primary/10 items-center justify-center border border-primary/20">
                        <Icon as={Presentation} size={24} className="text-primary" />
                    </View>
                    <View className="flex-1">
                        <Text className="text-lg font-black text-foreground uppercase tracking-tight">New presentation</Text>
                        <Text variant="muted" className="text-xs font-medium leading-4">
                            Slides are filled from your reports for the month. You can edit everything afterwards.
                        </Text>
                    </View>
                </View>

                <View className="flex-row gap-3">
                    <View className="flex-1 gap-1">
                        <Text className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Month</Text>
                        <Input
                            value={month}
                            onChangeText={(t) => setMonth(t.replace(/[^\d-]/g, "").slice(0, 7))}
                            placeholder="YYYY-MM"
                            keyboardType="numbers-and-punctuation"
                            maxLength={7}
                            editable={!busy}
                            className={`h-11 rounded-xl ${monthOk ? "" : "border-destructive"}`}
                        />
                    </View>
                    <View className="flex-1 gap-1">
                        <Text className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">DOC target</Text>
                        <Input
                            value={target}
                            onChangeText={(t) => setTarget(t.replace(/\D/g, ""))}
                            placeholder="Optional"
                            keyboardType="number-pad"
                            editable={!busy}
                            className="h-11 rounded-xl"
                        />
                    </View>
                </View>
                {!monthOk && <Text className="text-xs text-destructive -mt-2">Use the format YYYY-MM, for example 2026-12.</Text>}

                <View className="flex-row gap-3">
                    <Button className="flex-1 h-12 rounded-xl" disabled={!!busy || !monthOk} onPress={() => create(false)}>
                        {busy === "fresh" ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <View className="flex-row items-center gap-2">
                                <Icon as={FilePlus2} size={18} className="text-primary-foreground" />
                                <Text className="font-bold">Start fresh</Text>
                            </View>
                        )}
                    </Button>
                    <Button
                        variant="outline"
                        className="flex-1 h-12 rounded-xl"
                        disabled={!!busy || !monthOk || decks.length === 0}
                        onPress={() => create(true)}
                    >
                        {busy === "last" ? (
                            <ActivityIndicator />
                        ) : (
                            <View className="flex-row items-center gap-2">
                                <Icon as={CopyPlus} size={18} className="text-foreground" />
                                <Text className="font-bold">From last month</Text>
                            </View>
                        )}
                    </Button>
                </View>
            </CardContent>
        </Card>
    );

    return (
        <View className="flex-1 bg-background">
            <ScreenHeader title="Presentations" />
            <FlatList
                data={decks}
                keyExtractor={(d) => d.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
                ListHeaderComponent={
                    <>
                        {header}
                        {decks.length > 0 && (
                            <Text className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4">My presentations</Text>
                        )}
                    </>
                }
                ListEmptyComponent={
                    <Text variant="muted" className="text-center mt-6">
                        No presentations yet. Create your first one above.
                    </Text>
                }
                ItemSeparatorComponent={() => <View className="h-3" />}
                renderItem={({ item }) => (
                    <Pressable
                        onPress={() => router.push(`/presentations/${item.id}` as any)}
                        onLongPress={() => manage(item)}
                        disabled={!!busy}
                        className="rounded-2xl border border-border/50 bg-card p-4 active:opacity-80"
                    >
                        <Text className="text-base font-bold text-foreground" numberOfLines={2}>{item.title}</Text>
                        <Text variant="muted" className="text-xs mt-1">
                            {item.slideCount} slides · updated {new Date(item.updatedAt).toLocaleString()}
                        </Text>
                    </Pressable>
                )}
            />
            {/* Alert.prompt is iOS-only and Android alerts hold at most 3 buttons, so the menu is a small modal. */}
            <Modal visible={!!menu} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
                <Pressable className="flex-1 bg-black/50 items-center justify-center px-6" onPress={() => setMenu(null)}>
                    <Pressable className="w-full max-w-sm rounded-2xl bg-card p-5 gap-3" onPress={() => {}}>
                        <Text className="text-base font-bold text-foreground" numberOfLines={2}>{menu?.deck.title}</Text>
                        {menu?.renaming ? (
                            <>
                                <Input
                                    value={menu.title}
                                    onChangeText={(t) => setMenu((m) => (m ? { ...m, title: t } : m))}
                                    autoFocus
                                    selectTextOnFocus
                                    returnKeyType="done"
                                    onSubmitEditing={rename}
                                    className="h-11 rounded-xl"
                                />
                                <View className="flex-row gap-3">
                                    <Button variant="outline" className="flex-1 h-11 rounded-xl" onPress={() => setMenu(null)}>
                                        <Text className="font-bold">Cancel</Text>
                                    </Button>
                                    <Button className="flex-1 h-11 rounded-xl" onPress={rename}>
                                        <Text className="font-bold">Save</Text>
                                    </Button>
                                </View>
                            </>
                        ) : (
                            <>
                                <Text variant="muted" className="text-xs -mt-2">{menu?.deck.slideCount} slides</Text>
                                <Button variant="outline" className="h-11 rounded-xl" onPress={() => setMenu((m) => (m ? { ...m, renaming: true } : m))}>
                                    <Text className="font-bold">Rename</Text>
                                </Button>
                                <Button variant="outline" className="h-11 rounded-xl" onPress={() => menu && duplicate(menu.deck)}>
                                    <Text className="font-bold">Duplicate</Text>
                                </Button>
                                <Button variant="destructive" className="h-11 rounded-xl" onPress={() => menu && confirmDelete(menu.deck)}>
                                    <Text className="font-bold">Delete</Text>
                                </Button>
                                <Button variant="ghost" className="h-11 rounded-xl" onPress={() => setMenu(null)}>
                                    <Text className="font-bold">Cancel</Text>
                                </Button>
                            </>
                        )}
                    </Pressable>
                </Pressable>
            </Modal>
        </View>
    );
}
