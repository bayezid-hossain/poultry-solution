import { ActionSheet, ConfirmSheet, PromptSheet } from "@/components/presentation/EditModals";
import { ImportReview } from "@/components/presentation/ImportReview";
import { ThemeRow } from "@/components/presentation/ThemePicker";
import { ProBlocker } from "@/components/pro-blocker";
import { ScreenHeader } from "@/components/screen-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { fetchAutoData, noOrgMessage } from "@/lib/presentation/fetch-data";
import { applyImportChoices, defaultImportMonth } from "@/lib/presentation/import-apply";
import { discardImportedMedia, pickPptx, saveImportedMedia } from "@/lib/presentation/import-files";
import { ImportError, importErrorCode, importPptx, type ImportResult } from "@/lib/presentation/pptx-import";
import { type DeckSummary } from "@/lib/presentation/storage";
import { deckStore as store, flushPendingSave, loadDeck } from "@/lib/presentation/use-deck";
import { newId } from "@/lib/presentation/model";
import { latestTarget, targetHistory } from "@/lib/presentation/targets";
import { restyleDeck } from "@/lib/presentation/themes";
import { buildDeck, carryOver, departmentLine, EMPTY_AUTO, type AutoData } from "@/lib/presentation/templates";
import { trpc } from "@/lib/trpc";
import { useFocusEffect, useRouter } from "expo-router";
import { Copy, CopyPlus, FilePlus2, FileUp, Pencil, Presentation, Trash2 } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import { toast } from "sonner-native";

// The deck list shares the editor's store (lib/presentation/use-deck.ts): saves of one deck are queued per
// store, and a second store racing the editor's last save could delete the deck file. Decks are read with
// loadDeck, which writes out a save still pending from the editor first.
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
    const [busy, setBusy] = useState<"fresh" | "last" | "import" | null>(null);
    // PowerPoint import: progress label while reading, then the review screen.
    const [importLabel, setImportLabel] = useState<string | null>(null);
    const [review, setReview] = useState<{ result: ImportResult; name: string; month: string } | null>(null);
    const [importCreating, setImportCreating] = useState(false);
    const creating = useRef(false);
    // DOC targets typed in all saved decks (newer decks win): pre-fill / hint the target and seed a fresh deck.
    const [storedTargets, setStoredTargets] = useState<Record<string, number>>({});
    // Starting theme: the newest deck's until the officer picks one.
    const [themeId, setThemeId] = useState("newhope");
    const themePicked = useRef(false);
    // Long-press: the menu sheet, then the rename prompt or the delete confirmation for that deck.
    const [sheet, setSheet] = useState<{ deck: DeckSummary; mode: "menu" | "rename" | "delete" } | null>(null);
    const closeSheet = useCallback(() => setSheet(null), []);

    const reload = useCallback(() => {
        store
            .list()
            .then(async (list) => {
                setDecks(list);
                const newest = list[0] ? await loadDeck(list[0].id).catch(() => null) : null;
                setStoredTargets(targetHistory(list));
                if (newest?.themeId && !themePicked.current) setThemeId(newest.themeId);
            })
            .catch(() => toast.error("Could not load presentations"));
    }, []);

    useFocusEffect(reload);

    // Pre-fill the target when a deck already has one typed for the selected month; otherwise the hint shows the
    // target carried from an earlier month (typing a value overrides it from that month on).
    useEffect(() => {
        const t = storedTargets[month];
        if (t != null) setTarget(String(t));
    }, [month, storedTargets]);
    const carried = isValidMonth(month) && storedTargets[month] == null ? latestTarget([storedTargets], month) : undefined;

    const monthOk = isValidMonth(month);

    const create = async (fromLast: boolean) => {
        if (creating.current) return; // double tap
        if (!monthOk) {
            toast.error("Enter the month as YYYY-MM, for example 2026-12");
            return;
        }
        const orgId = membership?.orgId;
        if (!orgId) {
            toast.error(noOrgMessage(membership));
            return;
        }
        creating.current = true;
        setBusy(fromLast ? "last" : "fresh");
        try {
            let auto;
            try {
                auto = { ...(await fetchAutoData(utils, orgId, month)), orgName: membership?.orgName };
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
                deck = carryOver(await loadDeck(prev.id), { month, auto: { ...auto, targetHistory: storedTargets }, targets: typed });
                if (deck.themeId !== themeId) deck = restyleDeck(deck, themeId);
            } else {
                deck = buildDeck({
                    month,
                    officerName: session?.user?.name ?? "",
                    department: departmentLine(membership?.orgName, session?.user?.branchName),
                    themeId,
                    auto: { ...auto, targetHistory: storedTargets },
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

    const importFile = async () => {
        if (creating.current) return;
        creating.current = true;
        setBusy("import");
        setImportLabel("Opening file");
        try {
            const file = await pickPptx();
            if (!file) return;
            setImportLabel("Reading slides");
            const result = await importPptx(file.base64, {
                saveMedia: saveImportedMedia,
                onProgress: (done, total) => setImportLabel(`Reading slides ${done}/${total}`),
                officerName: session?.user?.name ?? "",
            });
            setReview({ result, name: file.name, month: defaultImportMonth(result.fileMonth) });
        } catch (e) {
            const code = importErrorCode(e);
            if (!code) console.warn("PowerPoint import failed", e);
            toast.error(code ? new ImportError(code).message : "Could not import this file. Try again.");
        } finally {
            creating.current = false;
            setBusy(null);
            setImportLabel(null);
        }
    };

    const cancelImport = () => {
        if (review) discardImportedMedia(review.result.mediaUris).catch(() => {});
        setReview(null);
    };

    const createFromImport = async ({ month: m, updateReports: wantUpdate, fillDrawn }: { month: string; updateReports: boolean; fillDrawn?: number[] }) => {
        if (!review || importCreating) return;
        setImportCreating(true);
        try {
            // Report data only when report slides are rebuilt from it.
            let auto: AutoData = EMPTY_AUTO;
            let updateReports = wantUpdate;
            if (updateReports) {
                const orgId = membership?.orgId;
                if (!orgId && (membership?.status === "NO_ORG" || membership?.status === "PENDING" || membership?.status === "REJECTED")) {
                    // No organization: the import still works, report slides stay as imported.
                    updateReports = false;
                    toast(noOrgMessage(membership));
                } else if (!orgId) {
                    toast.error(noOrgMessage(membership));
                    return;
                }
            }
            if (updateReports) {
                const orgId = membership!.orgId!;
                try {
                    auto = { ...(await fetchAutoData(utils, orgId, m)), orgName: membership?.orgName, targetHistory: storedTargets };
                } catch (e) {
                    console.warn("Presentation report data failed to load", e);
                    toast.error(LOAD_ERROR);
                    return;
                }
            }
            const deck = applyImportChoices(review.result, { month: m, updateReports, auto, fillDrawn });
            await store.save(deck);
            // Pictures of slides that were rebuilt from data are not used by the new deck.
            const used = new Set(deck.slides.flatMap((s) => s.elements.map((e) => (e.kind === "image" ? e.uri : ""))));
            discardImportedMedia(review.result.mediaUris.filter((u) => !used.has(u))).catch(() => {});
            setReview(null);
            router.push(`/presentations/${deck.id}` as any);
        } catch (e) {
            console.warn("Imported presentation could not be created", e);
            toast.error("Could not create the presentation. Try again.");
        } finally {
            setImportCreating(false);
        }
    };

    const manage = (d: DeckSummary) => setSheet({ deck: d, mode: "menu" });

    const rename = async (d: DeckSummary, title: string) => {
        setSheet(null);
        try {
            const deck = await loadDeck(d.id);
            await store.save({ ...deck, title, updatedAt: new Date().toISOString() });
            toast.success("Presentation renamed");
        } catch (e) {
            console.warn("Rename failed", e);
            toast.error("Could not rename the presentation");
        }
        reload();
    };

    const duplicate = async (d: DeckSummary) => {
        try {
            const deck = await loadDeck(d.id);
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

    const remove = async (d: DeckSummary) => {
        setSheet(null);
        try {
            await flushPendingSave(d.id);   // a late save must not bring the deck back
            await store.remove(d.id);
            toast.success("Presentation deleted");
        } catch {
            toast.error("Could not delete the presentation");
        }
        reload();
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
                            placeholder={carried != null ? `${carried.toLocaleString("en-US")} (from earlier)` : "Optional"}
                            keyboardType="number-pad"
                            editable={!busy}
                            className="h-11 rounded-xl"
                        />
                    </View>
                </View>
                {!monthOk && <Text className="text-xs text-destructive -mt-2">Use the format YYYY-MM, for example 2026-12.</Text>}

                <View className="gap-1">
                    <Text className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Theme</Text>
                    <ThemeRow selected={themeId} disabled={!!busy} onPick={(id) => { themePicked.current = true; setThemeId(id); }} />
                </View>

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
                <Button variant="outline" className="h-12 rounded-xl" disabled={!!busy} onPress={importFile}>
                    {busy === "import" ? (
                        <View className="flex-row items-center gap-2">
                            <ActivityIndicator />
                            <Text className="font-bold">{importLabel ?? "Reading slides"}</Text>
                        </View>
                    ) : (
                        <View className="flex-row items-center gap-2">
                            <Icon as={FileUp} size={18} className="text-foreground" />
                            <Text className="font-bold">Import PowerPoint</Text>
                        </View>
                    )}
                </Button>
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
            {review && (
                <ImportReview
                    result={review.result}
                    fileName={review.name}
                    initialMonth={review.month}
                    busy={importCreating}
                    onCancel={cancelImport}
                    onCreate={createFromImport}
                />
            )}
            <ActionSheet
                open={sheet?.mode === "menu"}
                title={sheet?.deck.title ?? ""}
                subtitle={sheet ? `${sheet.deck.slideCount} slides` : undefined}
                onClose={closeSheet}
                actions={sheet ? [
                    { label: "Rename", description: "Change the presentation name", icon: Pencil, onPress: () => setSheet({ deck: sheet.deck, mode: "rename" }) },
                    { label: "Duplicate", description: "Make a copy with all slides and photos", icon: Copy, onPress: () => duplicate(sheet.deck) },
                    { label: "Delete", description: "Remove it from this phone", icon: Trash2, destructive: true, onPress: () => setSheet({ deck: sheet.deck, mode: "delete" }) },
                ] : []}
            />
            <PromptSheet
                open={sheet?.mode === "rename"}
                title="Rename presentation"
                initial={sheet?.deck.title ?? ""}
                placeholder="Presentation name"
                onCancel={closeSheet}
                onSave={(t) => sheet && rename(sheet.deck, t)}
            />
            <ConfirmSheet
                open={sheet?.mode === "delete"}
                title="Delete presentation?"
                description={sheet ? `"${sheet.deck.title}" and its photos will be removed from this phone. This cannot be undone.` : ""}
                confirmLabel="Delete"
                icon={Trash2}
                destructive
                onCancel={closeSheet}
                onConfirm={() => sheet && remove(sheet.deck)}
            />
        </View>
    );
}
