// One AI round trip: action sheet -> request -> review sheet -> apply. Screens describe a job (actions + how
// to run them); the job's `apply` makes its change with ONE commit, so Undo takes the whole AI change back.
// A photo action ("vision") first closes the sheet and takes the photo (camera or gallery), then sends it; the
// photo's temporary files are deleted once the answer is back.
import { AiReviewSheet, type ReviewItem } from "@/components/presentation/AiReviewSheet";
import { AiSheet, type AiAction, type AiRunOptions } from "@/components/presentation/AiSheet";
import { aiErrorMessage, refreshQuota, type AiUtils } from "@/lib/presentation/ai-client";
import type { Orientation } from "@/lib/presentation/orientation";
import { pickTablePhoto, type TablePhoto } from "@/lib/presentation/photos";
import { trpc } from "@/lib/trpc";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner-native";

export type AiResult = {
    items: ReviewItem[];
    apply: (selected: ReviewItem[]) => void;
    discard?: () => void;              // nothing applied (Discard, nothing ticked, sheet closed): e.g. delete a generated file
};
export type AiJob = {
    title: string;
    subtitle?: string;
    actions: AiAction[];
    empty?: string;
    // null or no items: AI had nothing to suggest.
    run: (key: string, opts: AiRunOptions) => Promise<AiResult | null>;
};

const NO_ITEMS: ReviewItem[] = [];

const LOADING_LABEL = { text: "Writing…", image: "Making the image…", vision: "Reading the table…" } as const;

// `screen`: the orientation the screen is locked to (restored after the photo picker).
export function useAiFlow(screen: Orientation = "landscape") {
    const utils: AiUtils = trpc.useUtils();
    const [job, setJob] = useState<AiJob | null>(null);
    const [stage, setStage] = useState<null | "pick" | "review">(null);
    const [loading, setLoading] = useState<null | "text" | "image" | "vision">(null);
    const [result, setResult] = useState<AiResult | null>(null);
    const resultRef = useRef<AiResult | null>(null);
    const token = useRef(0);   // a closed or newer round ignores an older answer

    const setRes = (r: AiResult | null) => { resultRef.current = r; setResult(r); };

    const start = useCallback((j: AiJob) => {
        token.current++;
        setJob(j);
        setRes(null);
        setLoading(null);
        setStage("pick");
    }, []);

    const close = useCallback(() => {
        token.current++;
        resultRef.current?.discard?.();
        setRes(null);
        setLoading(null);
        setStage(null);
    }, []);

    const onRun = useCallback(async (key: string, opts: AiRunOptions) => {
        if (!job) return;
        const action = job.actions.find((a) => a.key === key);
        const kind = action?.kind ?? "text";
        const t = ++token.current;
        setRes(null);
        let photo: TablePhoto | null = null;
        if (kind === "vision") {
            setStage(null);
            try {
                photo = await pickTablePhoto(opts.photoSource ?? "library", screen);
            } catch (e: any) {
                if (t === token.current) toast.error(String(e?.message ?? "").startsWith("Camera permission") ? e.message : "Could not open the photo. Try again.");
                return;
            }
            if (!photo) return;   // cancelled
            if (t !== token.current) { photo.discard(); return; }
        }
        setLoading(kind);
        setStage("review");
        try {
            const r = await job.run(key, photo ? { ...opts, photoBase64: photo.base64 } : opts);
            if (t !== token.current) { r?.discard?.(); return; }
            if (!r || r.items.length === 0) {
                r?.discard?.();
                setStage(null);
                toast("AI had nothing to suggest here. Try another action.");
                return;
            }
            setRes(r);
        } catch (e) {
            if (t !== token.current) return;
            console.warn("[ai] request failed", e);
            setStage(null);
            toast.error(aiErrorMessage(e, kind));
        } finally {
            photo?.discard();
            if (t === token.current) setLoading(null);
            refreshQuota(utils);
        }
    }, [job, utils, screen]);

    const onApply = useCallback((selected: ReviewItem[]) => {
        const r = resultRef.current;
        token.current++;
        resultRef.current = null;
        setResult(null);
        setStage(null);
        if (!r) return;
        if (selected.length) r.apply(selected);
        else r.discard?.();
    }, []);

    const sheets = (
        <>
            <AiSheet open={stage === "pick"} title={job?.title ?? "AI"} subtitle={job?.subtitle} actions={job?.actions ?? []} empty={job?.empty}
                onRun={onRun} onClose={close} />
            <AiReviewSheet open={stage === "review"} loading={loading != null} loadingLabel={LOADING_LABEL[loading ?? "text"]}
                items={result?.items ?? NO_ITEMS} onApply={onApply} onClose={close} />
        </>
    );

    return { start, sheets, utils };
}
