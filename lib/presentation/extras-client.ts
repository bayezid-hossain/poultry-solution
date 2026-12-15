// Calls to the two backend procedures added with "more auto-fill + beautify" (feed-reminder-up, branch
// feat/presentation-extras): `officer.reports.presentationExtras` and `ai.presentation.beautify`.
// They are typed narrowly here on purpose: the app's AppRouter type (imported from the backend's working tree)
// may not have them yet, and an older server answers NOT_FOUND. Nothing typed `any` leaves this module.
import type { AiLang, AiUtils } from "./ai-client";
import { OLD_SERVER_TEXT_CAP, TEXT_CAP, type BeautifyInput } from "./beautify";
import { normalizeExtras, type PresentationExtras } from "./extras";

type ExtrasClient = {
    officer: { reports: { presentationExtras: { query: (input: { year: number; month: number }) => Promise<unknown> } } };
    ai: { presentation: { beautify: { mutate: (input: { lang: AiLang; slide: BeautifyInput }) => Promise<unknown> } } };
};
const client = (utils: AiUtils) => utils.client as unknown as ExtrasClient;

// The extras for the deck month (`month` 1-12), or undefined when the server does not have them (older backend,
// NOT_FOUND) or the call fails: the slides are then built from the other reports as before.
export async function fetchPresentationExtras(utils: AiUtils, year: number, month: number): Promise<PresentationExtras | undefined> {
    try {
        return normalizeExtras(await client(utils).officer.reports.presentationExtras.query({ year, month }));
    } catch (e) {
        console.warn("[presentations] no extra report data", (e as { message?: string } | null)?.message ?? e);
        return undefined;
    }
}

// One AI design pass for one slide (one text use). The actions are checked again on the phone (beautify.ts).
// textCap: how many characters of each text the server read (older servers do not say: 300).
// redesign: for a slide sent with `list`, the AI's headings, icons and light copy-edits (unchecked; older servers: none).
// keySentence: for a slide sent with `sentences`, the one the AI finds most important (checked again on the phone).
export async function runBeautify(utils: AiUtils, slide: BeautifyInput, lang: AiLang): Promise<{ actions: unknown[]; textCap: number; redesign?: unknown; keySentence?: string }> {
    const r = (await client(utils).ai.presentation.beautify.mutate({ lang, slide })) as { actions?: unknown; textCap?: unknown; redesign?: unknown; keySentence?: unknown } | null;
    const cap = typeof r?.textCap === "number" && Number.isFinite(r.textCap) ? Math.max(0, Math.min(TEXT_CAP, Math.floor(r.textCap))) : OLD_SERVER_TEXT_CAP;
    return {
        actions: Array.isArray(r?.actions) ? r.actions : [], textCap: cap, redesign: r?.redesign ?? undefined,
        ...(typeof r?.keySentence === "string" && r.keySentence.trim() ? { keySentence: r.keySentence } : {}),
    };
}
