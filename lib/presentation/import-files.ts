// Device side of the PowerPoint import: pick the file, store its pictures in the shared photos folder.
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { expoFiles } from "./expo-files";
import { newId } from "./model";
import { ImportError, MAX_FILE_BYTES, type MediaInput, type SavedMedia } from "./pptx-import";
import { deckStore } from "./use-deck";

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const MAX_SIDE = 2000;   // same as picked photos (photos.ts)

/** Opens the system file picker. Null when cancelled; throws ImportError("tooLarge") over 50 MB. */
export async function pickPptx(): Promise<{ name: string; base64: string } | null> {
    const res = await DocumentPicker.getDocumentAsync({ type: PPTX_MIME, copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.length) return null;
    const file = res.assets[0];
    try {
        const size = file.size ?? ((await FileSystem.getInfoAsync(file.uri)) as { size?: number }).size ?? 0;
        if (size > MAX_FILE_BYTES) throw new ImportError("tooLarge");
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
        return { name: file.name ?? "presentation.pptx", base64 };
    } finally {
        // The picker's cache copy is only needed while reading.
        FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => {});
    }
}

/**
 * `saveMedia` for importPptx on the phone. PNG / JPEG pictures up to 2000 px are written as they are (fast, keeps PNG
 * transparency); bigger ones and GIF / BMP are downscaled to 2000 px on the longest side and re-encoded (PNG stays
 * PNG, others become JPEG 0.85), like picked photos.
 */
export async function saveImportedMedia(m: MediaInput): Promise<SavedMedia> {
    const dir = deckStore.photosDir();
    await expoFiles.ensureDir(dir);
    const direct = (m.ext === "png" || m.ext === "jpg") && m.width > 0 && m.height > 0 && Math.max(m.width, m.height) <= MAX_SIDE;
    if (direct) {
        const uri = `${dir}${newId()}.${m.ext}`;
        await FileSystem.writeAsStringAsync(uri, m.base64, { encoding: FileSystem.EncodingType.Base64 });
        return { uri, naturalW: m.width, naturalH: m.height };
    }
    const tmp = `${FileSystem.cacheDirectory}import-${newId()}.${m.ext}`;
    await FileSystem.writeAsStringAsync(tmp, m.base64, { encoding: FileSystem.EncodingType.Base64 });
    const ctx = ImageManipulator.manipulate(tmp);
    try {
        let ref = await ctx.renderAsync();
        if (Math.max(ref.width, ref.height) > MAX_SIDE) {
            const wide = ref.width >= ref.height;
            ref.release();
            ctx.reset();
            ctx.resize(wide ? { width: MAX_SIDE } : { height: MAX_SIDE });
            ref = await ctx.renderAsync();
        }
        try {
            const png = m.ext === "png" || m.ext === "gif";
            const out = await ref.saveAsync(png ? { format: SaveFormat.PNG } : { compress: 0.85, format: SaveFormat.JPEG });
            const uri = `${dir}${newId()}.${png ? "png" : "jpg"}`;
            await FileSystem.moveAsync({ from: out.uri, to: uri });
            return { uri, naturalW: out.width, naturalH: out.height };
        } finally {
            ref.release();
        }
    } finally {
        ctx.release();
        FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    }
}

/** Deletes the pictures of an import that was not turned into a deck. */
export async function discardImportedMedia(uris: string[]): Promise<void> {
    await Promise.all(uris.map((u) => FileSystem.deleteAsync(u, { idempotent: true }).catch(() => {})));
}
