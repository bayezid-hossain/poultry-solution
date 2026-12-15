import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as Sharing from "expo-sharing";
import { STD_ASSET_MODULES } from "./asset-modules";
import { isBundledImage, STD_ASSET_FILE, type StdAsset } from "./std-assets";
import type { Deck, ImageElement } from "./model";
import { buildPptxBase64 } from "./pptx";

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const readBase64 = (uri: string) => FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });

const hasCrop = (el: ImageElement) => el.crop.l > 0 || el.crop.t > 0 || el.crop.r > 0 || el.crop.b > 0;

// Crop (in the photo's own pixel coordinates), then mirror, matching SlideCanvas. Returns a JPEG data URL, or PNG for
// .png files (pictures imported from a PowerPoint file, such as logos, keep their transparency).
async function bakeImage(el: ImageElement): Promise<string> {
    const png = /\.png$/i.test(el.uri.split(/[?#]/)[0]);
    const ctx = ImageManipulator.manipulate(el.uri);
    try {
        if (hasCrop(el) || el.flipH || el.flipV) {
            if (hasCrop(el)) {
                // Real dimensions of the decoded image (EXIF rotation can make them differ from naturalW/H).
                const probe = await ctx.renderAsync();
                const W = probe.width, H = probe.height;
                probe.release();
                ctx.reset();
                const clamp01 = (v: number) => Math.min(1, Math.max(0, v || 0));
                const x0 = Math.min(W - 1, Math.max(0, Math.round(clamp01(el.crop.l) * W)));
                const y0 = Math.min(H - 1, Math.max(0, Math.round(clamp01(el.crop.t) * H)));
                const x1 = Math.max(x0 + 1, Math.min(W, Math.round((1 - clamp01(el.crop.r)) * W)));
                const y1 = Math.max(y0 + 1, Math.min(H, Math.round((1 - clamp01(el.crop.b)) * H)));
                ctx.crop({ originX: x0, originY: y0, width: x1 - x0, height: y1 - y0 });
            }
            if (el.flipH) ctx.flip("horizontal");
            if (el.flipV) ctx.flip("vertical");
        }
        const ref = await ctx.renderAsync();
        try {
            const out = await ref.saveAsync(png ? { format: SaveFormat.PNG } : { compress: 0.85, format: SaveFormat.JPEG });
            try {
                return `data:image/${png ? "png" : "jpeg"};base64,${await readBase64(out.uri)}`;
            } finally {
                FileSystem.deleteAsync(out.uri, { idempotent: true }).catch(() => {});
            }
        } finally {
            ref.release();
        }
    } finally {
        ctx.release();
    }
}

async function moduleDataUrl(mod: number, mime: string): Promise<string | undefined> {
    try {
        const a = Asset.fromModule(mod);
        await a.downloadAsync();
        return `data:${mime};base64,${await readBase64(a.localUri ?? a.uri)}`;
    } catch (e) {
        console.warn("Could not load a bundled picture for export", e);
        return undefined;
    }
}
const logoDataUrl = () => moduleDataUrl(require("@/assets/presentation/new-hope-logo.png"), "image/png");

// The standard deck's pictures the deck uses (std-assets.ts), as data URLs by uri.
async function stdAssetDataUrls(deck: Deck): Promise<Record<string, string>> {
    const used = new Set<string>();
    for (const s of deck.slides) if (!s.hidden) for (const el of s.elements) if (el.kind === "image" && el.uri in STD_ASSET_MODULES) used.add(el.uri);
    const out: Record<string, string> = {};
    for (const uri of used) {
        const data = await moduleDataUrl(STD_ASSET_MODULES[uri as StdAsset], STD_ASSET_FILE[uri as StdAsset].endsWith(".png") ? "image/png" : "image/jpeg");
        if (data) out[uri] = data;
    }
    return out;
}

// Keeps letters of any script (Bangla titles stay readable); drops only characters file systems reject.
export const safeFileName = (title: string) =>
    // eslint-disable-next-line no-control-regex
    title.replace(/[\\/:*?"<>|\x00-\x1F]/g, "").replace(/\s+/g, " ").trim().slice(0, 80).trim() || "presentation";

const SHARING_UNAVAILABLE = "SHARING_UNAVAILABLE";

// Thrown by exportDeck when the device has no share sheet. Checked by code rather than instanceof,
// which is unreliable for Error subclasses after transpiling.
export class SharingUnavailableError extends Error {
    readonly code = SHARING_UNAVAILABLE;
    constructor() {
        super("Sharing is not available on this device.");
        this.name = "SharingUnavailableError";
    }
}

export const isSharingUnavailable = (e: unknown) => (e as { code?: unknown } | null)?.code === SHARING_UNAVAILABLE;

/**
 * Bakes photo crops/flips, builds the .pptx and opens the share sheet.
 * Photos whose files are missing are left out (reported through onProgress) instead of failing the export.
 */
export async function exportDeck(deck: Deck, onProgress?: (msg: string) => void): Promise<{ skippedImages: number }> {
    if (!(await Sharing.isAvailableAsync())) throw new SharingUnavailableError();

    const photos: ImageElement[] = [];
    for (const s of deck.slides) {
        if (s.hidden) continue;
        for (const el of s.elements) if (el.kind === "image" && !isBundledImage(el.uri)) photos.push(el);
    }

    const images: Record<string, string> = {};
    let skipped = 0;
    for (let i = 0; i < photos.length; i++) {
        onProgress?.(`Preparing photos ${i + 1}/${photos.length}`);
        const el = photos[i];
        try {
            const info = await FileSystem.getInfoAsync(el.uri);
            if (!info.exists) { skipped++; continue; }
            images[el.id] = await bakeImage(el);
        } catch (e) {
            console.warn("Skipping photo in export", el.uri, e);
            skipped++;
        }
    }
    if (skipped) onProgress?.(`${skipped} photo${skipped === 1 ? "" : "s"} could not be added and will be left out`);

    onProgress?.("Building PowerPoint file");
    let b64: string | null = await buildPptxBase64(deck, images, { logoDataUrl: await logoDataUrl(), assets: await stdAssetDataUrls(deck) });
    for (const k of Object.keys(images)) delete images[k];

    const uri = `${FileSystem.cacheDirectory}${safeFileName(deck.title)}.pptx`;
    await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
    b64 = null;

    onProgress?.("Sharing");
    await Sharing.shareAsync(uri, { mimeType: PPTX_MIME, UTI: "org.openxmlformats.presentationml.presentation", dialogTitle: deck.title });
    return { skippedImages: skipped };
}
