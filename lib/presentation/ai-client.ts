// Thin wrappers over the backend `ai.presentation` procedures (feed-reminder-up trpc/routers/ai-presentation.ts)
// plus the three messages an officer sees when AI cannot help, the language choice and generated-image saving.
// Calls go through the vanilla client of `trpc.useUtils()`, so a screen needs no mutation hooks.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { trpc } from "../trpc";
import type { DraftPayload, InsightSlide } from "./ai-facts";
import { expoFiles } from "./expo-files";
import { newId } from "./model";
import type { ImportedPhoto } from "./photos";
import { deckStore } from "./use-deck";

export type AiUtils = ReturnType<typeof trpc.useUtils>;
export type AiLang = "en" | "bn";
export type ImageStyle = "photo" | "illustration" | "icon";
export type RewriteMode = "shorter" | "professional" | "grammar" | "translate" | "custom";
export type RewriteRequest = { mode: RewriteMode; instruction?: string; text?: string; rows?: string[][] };

// Results, typed here: the app's typecheck cannot resolve the backend's own imports (its "@/" alias points at
// this app), so parts of the router's inferred outputs come through as `any`. Inputs are checked by the router type.
// `vision` is missing on a server without "table from photo" (older backend): treated as not limited here.
export type AiQuota = { text: { used: number; limit: number }; image: { used: number; limit: number }; vision?: { used: number; limit: number } };
export type InsightsResult = { slides: { slideId: string; bullets: { text: string; numbers: string[] }[] }[] };
export type DraftResult = { slides: { slideId: string; text?: string; rows?: string[][] }[] };
export type RewriteResult = { text?: string; rows?: string[][] };
export type PhotoTableResult = { rows: string[][] };

export const AI_MESSAGES = {
    network: "AI needs internet.",
    limit: "You've used today's AI uses. Try again tomorrow.",
    busy: "AI is busy right now. Try again later.",
    badImage: "This photo can't be read. Try a clearer JPEG or PNG.",
    tooLarge: "This photo is too large.",
} as const;

// TRPCClientError: a server error carries `data` (or `shape`) with the tRPC code; a failed fetch has neither
// and its message / cause is the fetch error ("Network request failed" on React Native).
// `kind` "vision": a photo was sent, so AI_TOO_LARGE is about the photo (text requests keep the busy message).
export function aiErrorMessage(e: unknown, kind?: "text" | "image" | "vision"): string {
    const err = e as { message?: unknown; data?: { code?: string } | null; shape?: { data?: { code?: string } } | null; cause?: unknown; name?: string } | null;
    const message = String(err?.message ?? "");
    const code = err?.data?.code ?? err?.shape?.data?.code;
    if (message === "AI_LIMIT" || code === "TOO_MANY_REQUESTS") return AI_MESSAGES.limit;
    if (message === "AI_BAD_IMAGE") return AI_MESSAGES.badImage;
    if (message === "AI_TOO_LARGE" && kind === "vision") return AI_MESSAGES.tooLarge;
    if (!err?.data && !err?.shape) {
        const cause = String((err?.cause as { message?: unknown } | undefined)?.message ?? "");
        if (/network|failed to fetch|internet|offline|timed? ?out|aborted/i.test(`${message} ${cause}`) || err?.cause instanceof TypeError) return AI_MESSAGES.network;
    }
    return AI_MESSAGES.busy;
}

// ---- language (English / বাংলা), remembered across sessions

const LANG_KEY = "presentations:aiLang";
let lang: AiLang | null = null;
let langLoad: Promise<AiLang> | null = null;

export function loadAiLang(): Promise<AiLang> {
    if (lang) return Promise.resolve(lang);
    langLoad ??= AsyncStorage.getItem(LANG_KEY)
        .then((v) => (lang = v === "bn" ? "bn" : "en"))
        .catch(() => (lang = "en"));
    return langLoad;
}
export const currentAiLang = (): AiLang => lang ?? "en";
export function saveAiLang(next: AiLang) {
    lang = next;
    AsyncStorage.setItem(LANG_KEY, next).catch(() => {});
}

// ---- procedures

const api = (utils: AiUtils) => utils.client.ai.presentation;

export const getQuota = (utils: AiUtils): Promise<AiQuota> => api(utils).quota.query();

export const runInsights = (utils: AiUtils, slides: InsightSlide[], l: AiLang): Promise<InsightsResult> =>
    api(utils).insights.mutate({ lang: l, slides });

export const runDraft = (utils: AiUtils, payload: DraftPayload, l: AiLang): Promise<DraftResult> =>
    api(utils).draft.mutate({ lang: l, facts: payload.facts, slides: payload.slides });

export const runRewrite = (utils: AiUtils, input: RewriteRequest, l: AiLang): Promise<RewriteResult> =>
    api(utils).rewrite.mutate({ lang: l, ...input });

// A table read from a photo (JPEG base64). `headers`: the table's header row; the answer's first row is then
// those headers and every row has that many columns. Headers are cut to what the server accepts (12 x 60).
export function runTableFromPhoto(utils: AiUtils, imageBase64: string, l: AiLang, headers?: string[]): Promise<PhotoTableResult> {
    const h = headers?.slice(0, 12).map((x) => x.trim().slice(0, 60));
    return api(utils).tableFromPhoto.mutate({ imageBase64, lang: l, hint: h?.length && h.some(Boolean) ? { headers: h } : undefined }) as Promise<PhotoTableResult>;
}

// The use was taken on the server: refresh the "N left today" line next time a sheet opens.
export const refreshQuota = (utils: AiUtils) => utils.ai.presentation.quota.invalidate().catch(() => {});

// ---- generated images

const MAX_SIDE = 1600;

// The backend returns a JPEG (1024x1024, ~700 KB) as base64. It is written to the shared photos folder,
// downscaled if its longest side is over 1600 px, re-encoded as JPEG 0.8 under a unique name (like a picked
// photo, so crop, export and cleanup treat it the same) and returned with its pixel size.
export async function saveGeneratedImage(jpegBase64: string): Promise<ImportedPhoto> {
    const dir = deckStore.photosDir();
    await expoFiles.ensureDir(dir);
    const raw = `${dir}ai-raw-${newId()}.jpg`;
    await FileSystem.writeAsStringAsync(raw, jpegBase64, { encoding: FileSystem.EncodingType.Base64 });
    try {
        let ref = await ImageManipulator.manipulate(raw).renderAsync();
        const longest = Math.max(ref.width, ref.height);
        if (longest > MAX_SIDE) {
            const ctx = ImageManipulator.manipulate(ref);
            if (ref.width >= ref.height) ctx.resize({ width: MAX_SIDE });
            else ctx.resize({ height: MAX_SIDE });
            ref = await ctx.renderAsync();
        }
        const out = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
        const uri = `${dir}${newId()}.jpg`;
        await FileSystem.moveAsync({ from: out.uri, to: uri });
        return { uri, naturalW: out.width, naturalH: out.height };
    } finally {
        await FileSystem.deleteAsync(raw, { idempotent: true }).catch(() => {});
    }
}

export async function runImage(utils: AiUtils, prompt: string, style: ImageStyle, shape: "slide" | "card"): Promise<ImportedPhoto> {
    const { jpegBase64 } = await api(utils).generateImage.mutate({ prompt, style, shape });
    return saveGeneratedImage(jpegBase64);
}

// A generated image the officer discarded: its file is not used by any deck.
export const discardImage = (uri: string) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
