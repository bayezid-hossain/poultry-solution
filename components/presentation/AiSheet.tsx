// The AI action sheet for one level (element, text selection, slide or deck): today's uses left, the
// English / বাংলা switch, and the actions. An action that needs words from the officer (own instruction,
// image description) opens a small form first; image actions add style chips.
import { Sheet, SheetButtons, skipWhileClosed } from "@/components/presentation/Sheet";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { currentAiLang, loadAiLang, saveAiLang, type AiLang, type AiQuota, type ImageStyle } from "@/lib/presentation/ai-client";
import { trpc } from "@/lib/trpc";
import type { LucideIcon } from "lucide-react-native";
import { memo, useEffect, useState } from "react";
import { Keyboard, Pressable, ScrollView, TextInput, View } from "react-native";

export type AiAction = {
    key: string;
    label: string;
    description?: string;
    icon: LucideIcon;
    kind: "text" | "image";
    needsPrompt?: boolean;
    placeholder?: string;
};
export type AiRunOptions = { lang: AiLang; prompt?: string; style?: ImageStyle };

const STYLES: { key: ImageStyle; label: string }[] = [
    { key: "photo", label: "Photo" },
    { key: "illustration", label: "Illustration" },
    { key: "icon", label: "Icon" },
];

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
            className={`px-4 h-9 rounded-full items-center justify-center border ${active ? "bg-primary border-primary" : "bg-background border-border"} active:opacity-80`}>
            <Text className={`text-sm font-semibold ${active ? "text-primary-foreground" : "text-foreground"}`}>{label}</Text>
        </Pressable>
    );
}

const left = (q: { used: number; limit: number }) => Math.max(0, q.limit - q.used);

export const AiSheet = memo(function AiSheet({ open, title, subtitle, actions, empty, onRun, onClose }: {
    open: boolean; title: string; subtitle?: string; actions: AiAction[];
    empty?: string;                      // shown when there are no actions
    onRun: (key: string, opts: AiRunOptions) => void; onClose: () => void;
}) {
    const [lang, setLang] = useState<AiLang>(currentAiLang);
    const [picked, setPicked] = useState<AiAction | null>(null);
    const [prompt, setPrompt] = useState("");
    const [style, setStyle] = useState<ImageStyle>("photo");
    const quotaQuery = trpc.ai.presentation.quota.useQuery(undefined, { enabled: open, retry: false, staleTime: 0 });
    const quota = quotaQuery.data as AiQuota | undefined;

    useEffect(() => {
        if (!open) return;
        setPicked(null);
        setPrompt("");
        loadAiLang().then(setLang);
    }, [open]);

    const pickLang = (l: AiLang) => { setLang(l); saveAiLang(l); };
    const hasImage = actions.some((a) => a.kind === "image");
    const hasText = actions.some((a) => a.kind === "text");
    const noneLeft = (a: AiAction) => !!quota && left(a.kind === "image" ? quota.image : quota.text) <= 0;

    const run = (a: AiAction, p?: string) => {
        Keyboard.dismiss();
        onRun(a.key, { lang, prompt: p, style: a.kind === "image" ? style : undefined });
    };
    const choose = (a: AiAction) => {
        if (a.needsPrompt) { setPicked(a); setPrompt(""); }
        else run(a);
    };
    const minPrompt = picked?.kind === "image" ? 3 : 2;
    const canRun = prompt.trim().length >= minPrompt;

    const quotaLine = quota
        ? [hasText ? `${left(quota.text)} of ${quota.text.limit} left today` : null, hasImage ? `${left(quota.image)} of ${quota.image.limit} images left` : null]
            .filter(Boolean).join(" · ")
        : quotaQuery.isLoading ? "Checking today's uses…" : "";

    return (
        <Sheet open={open} onClose={onClose} title={picked ? picked.label : title} subtitle={picked ? picked.description : subtitle}>
            <View className="flex-row items-center justify-between px-6 pb-3 gap-3">
                <Text className="text-xs text-muted-foreground flex-1" numberOfLines={1}>{quotaLine}</Text>
                <View className="flex-row rounded-full bg-muted p-1">
                    {(["en", "bn"] as const).map((l) => (
                        <Pressable key={l} accessibilityRole="button" accessibilityLabel={l === "en" ? "Write in English" : "Write in Bangla"}
                            accessibilityState={{ selected: lang === l }} onPress={() => pickLang(l)}
                            className={`px-3 h-8 rounded-full items-center justify-center ${lang === l ? "bg-background" : ""}`}>
                            <Text className={`text-xs font-bold ${lang === l ? "text-foreground" : "text-muted-foreground"}`}>{l === "en" ? "English" : "বাংলা"}</Text>
                        </Pressable>
                    ))}
                </View>
            </View>

            {picked ? (
                <>
                    <ScrollView className="grow-0" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, gap: 12 }}>
                        <TextInput
                            value={prompt}
                            onChangeText={setPrompt}
                            autoFocus
                            multiline
                            maxLength={picked.kind === "image" ? 300 : 200}
                            placeholder={picked.placeholder}
                            textAlignVertical="top"
                            className="min-h-[80px] max-h-[140px] rounded-2xl border border-border bg-background px-4 py-3 text-base text-foreground"
                        />
                        {picked.kind === "image" && (
                            <View className="flex-row gap-2">
                                {STYLES.map((s) => <Chip key={s.key} label={s.label} active={style === s.key} onPress={() => setStyle(s.key)} />)}
                            </View>
                        )}
                    </ScrollView>
                    <SheetButtons cancelLabel="Back" onCancel={() => setPicked(null)} onConfirm={() => run(picked, prompt.trim())}
                        confirmLabel={picked.kind === "image" ? "Generate" : "Rewrite"} disabled={!canRun || noneLeft(picked)} />
                </>
            ) : (
                <>
                    <ScrollView className="grow-0" contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
                        {actions.length === 0 && empty ? <Text variant="muted" className="text-sm px-2 py-4 text-center">{empty}</Text> : null}
                        {actions.map((a) => {
                            const out = noneLeft(a);
                            return (
                                <Pressable key={a.key} accessibilityRole="button" accessibilityState={{ disabled: out }} disabled={out} onPress={() => choose(a)}
                                    className={`flex-row items-center gap-3 p-3 rounded-2xl border border-border/50 bg-card active:opacity-80 ${out ? "opacity-40" : ""}`}>
                                    <View className="w-10 h-10 rounded-xl items-center justify-center bg-primary/10">
                                        <Icon as={a.icon} size={20} className="text-primary" />
                                    </View>
                                    <View className="flex-1">
                                        <Text className="text-base font-bold text-foreground">{a.label}</Text>
                                        {out ? <Text className="text-xs text-muted-foreground mt-0.5">No uses left today</Text>
                                            : a.description ? <Text className="text-xs text-muted-foreground mt-0.5" numberOfLines={2}>{a.description}</Text> : null}
                                    </View>
                                </Pressable>
                            );
                        })}
                    </ScrollView>
                    <View className="px-6 pt-3 pb-8">
                        <Pressable accessibilityRole="button" onPress={onClose} className="h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80">
                            <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">Cancel</Text>
                        </Pressable>
                    </View>
                </>
            )}
        </Sheet>
    );
}, skipWhileClosed);
