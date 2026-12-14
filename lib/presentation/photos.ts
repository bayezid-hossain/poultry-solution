import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { lockOrientation, type Orientation } from "./orientation";
import { Alert, Linking } from "react-native";
import { expoFiles } from "./expo-files";
import { newId } from "./model";
import { deckStore } from "./use-deck";

const MAX_SIDE = 2000;

export type ImportedPhoto = { uri: string; naturalW: number; naturalH: number };

// Pick a photo (no system editing UI), downscale so the longest side is at most 2000 px,
// re-encode as JPEG 0.85 and copy it into the shared photos folder under a unique name.
// Returns null when the user cancels; throws with a readable message when camera permission is denied.
// The gallery uses the system photo picker, which needs no permission, so none is requested for it.
// When camera permission was permanently denied, an alert offers to open the app settings (returns null).
export async function importPhoto(source: "library" | "camera"): Promise<ImportedPhoto | null> {
    const asset = await pickAsset(source, "landscape");
    if (!asset) return null;

    const ctx = ImageManipulator.manipulate(asset.uri);
    const longest = Math.max(asset.width || 0, asset.height || 0);
    if (longest > MAX_SIDE) {
        if ((asset.width || 0) >= (asset.height || 0)) ctx.resize({ width: MAX_SIDE });
        else ctx.resize({ height: MAX_SIDE });
    }
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });

    const dir = deckStore.photosDir();
    await expoFiles.ensureDir(dir);
    const uri = `${dir}${newId()}.jpg`;
    await FileSystem.copyAsync({ from: out.uri, to: uri });
    await FileSystem.deleteAsync(out.uri, { idempotent: true }).catch(() => {});
    return { uri, naturalW: out.width, naturalH: out.height };
}

// Camera permission (see importPhoto), then the camera or the system photo picker. `screen`: the orientation
// the calling screen is locked to, restored after picking.
async function pickAsset(source: "library" | "camera", screen: Orientation): Promise<ImagePicker.ImagePickerAsset | null> {
    if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
            if (!perm.canAskAgain) {
                Alert.alert("Camera access is off", "To take photos, allow camera access for this app in your phone settings.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Open settings", onPress: () => { Linking.openSettings().catch(() => {}); } },
                ]);
                return null;
            }
            throw new Error("Camera permission is needed to take a photo.");
        }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: false, quality: 1, exif: false };
    // The editor is locked to landscape. On Android the system photo picker opened over a
    // landscape-locked screen never got an input window (it froze, then ANR), so pick in portrait
    // and go back to the screen's orientation afterwards.
    await lockOrientation("portrait");
    let res: ImagePicker.ImagePickerResult;
    try {
        res = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    } finally {
        if (screen !== "portrait") await lockOrientation(screen);
    }
    if (res.canceled || !res.assets?.length) return null;
    return res.assets[0];
}

// ---- a photo of a table, sent to AI (never kept in the deck)

const TABLE_SIDE = 1600;
const TABLE_MAX_CHARS = 1_450_000;   // the server takes up to 1.5M base64 characters

export type TablePhoto = { base64: string; discard: () => void };

async function jpegBase64(uri: string, w: number, h: number, side: number, compress: number): Promise<{ base64: string; uri: string }> {
    const ctx = ImageManipulator.manipulate(uri);
    if (Math.max(w, h) > side) {
        if (w >= h) ctx.resize({ width: side });
        else ctx.resize({ height: side });
    }
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress, format: SaveFormat.JPEG });
    const base64 = await FileSystem.readAsStringAsync(out.uri, { encoding: FileSystem.EncodingType.Base64 });
    return { base64, uri: out.uri };
}

const removeFile = (uri: string) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});

// Camera or gallery, downscaled to at most 1600 px on the longest side, JPEG 0.7, as base64 (a second, smaller
// try when that is still over the server's limit). The temporary files are deleted by `discard` (the picker's
// cache copy too); nothing goes into the photos folder. null: cancelled.
export async function pickTablePhoto(source: "library" | "camera", screen: Orientation): Promise<TablePhoto | null> {
    const asset = await pickAsset(source, screen);
    if (!asset) return null;
    const files: string[] = [];
    const cache = FileSystem.cacheDirectory;
    if (cache && asset.uri.startsWith(cache)) files.push(asset.uri);
    const discard = () => { for (const f of files) removeFile(f); };
    try {
        const w = asset.width || 0, h = asset.height || 0;
        let out = await jpegBase64(asset.uri, w, h, TABLE_SIDE, 0.7);
        files.push(out.uri);
        if (out.base64.length > TABLE_MAX_CHARS) {
            out = await jpegBase64(asset.uri, w, h, 1200, 0.6);
            files.push(out.uri);
        }
        return { base64: out.base64, discard };
    } catch (e) {
        discard();
        throw e;
    }
}

// "Convert to table": a picture already on a slide (its visible, cropped part) as JPEG base64 for AI, downscaled
// like pickTablePhoto (1600 px, JPEG 0.7; 1200 px, JPEG 0.6 when still over the limit). The picture's own file is
// never changed; the temporary JPEGs are deleted by `discard`.
export async function tablePhotoFromImage(el: { uri: string; crop: { l: number; t: number; r: number; b: number } }): Promise<TablePhoto> {
    const files: string[] = [];
    const discard = () => { for (const f of files) removeFile(f); };
    try {
        const cropped = el.crop.l > 0 || el.crop.t > 0 || el.crop.r > 0 || el.crop.b > 0;
        let src = el.uri, w = 0, h = 0;
        const probe = await ImageManipulator.manipulate(el.uri).renderAsync();
        w = probe.width; h = probe.height;
        if (cropped) {
            const c = (v: number) => Math.min(0.95, Math.max(0, v || 0));
            const x0 = Math.round(c(el.crop.l) * w), y0 = Math.round(c(el.crop.t) * h);
            const cw = Math.max(1, Math.round((1 - c(el.crop.l) - c(el.crop.r)) * w)), ch = Math.max(1, Math.round((1 - c(el.crop.t) - c(el.crop.b)) * h));
            const ref = await ImageManipulator.manipulate(el.uri).crop({ originX: x0, originY: y0, width: Math.min(cw, w - x0), height: Math.min(ch, h - y0) }).renderAsync();
            const out = await ref.saveAsync({ compress: 0.95, format: SaveFormat.JPEG });
            files.push(out.uri);
            src = out.uri; w = out.width; h = out.height;
        }
        let out = await jpegBase64(src, w, h, TABLE_SIDE, 0.7);
        files.push(out.uri);
        if (out.base64.length > TABLE_MAX_CHARS) {
            out = await jpegBase64(src, w, h, 1200, 0.6);
            files.push(out.uri);
        }
        return { base64: out.base64, discard };
    } catch (e) {
        discard();
        throw e;
    }
}
