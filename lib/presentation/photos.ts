import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { expoFiles } from "./expo-files";
import { newId } from "./model";
import { deckStore } from "./use-deck";

const MAX_SIDE = 2000;

export type ImportedPhoto = { uri: string; naturalW: number; naturalH: number };

// Pick a photo (no system editing UI), downscale so the longest side is at most 2000 px,
// re-encode as JPEG 0.85 and copy it into the shared photos folder under a unique name.
// Returns null when the user cancels; throws with a readable message when permission is denied.
export async function importPhoto(source: "library" | "camera"): Promise<ImportedPhoto | null> {
    const perm = source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
        throw new Error(source === "camera" ? "Camera permission is needed to take a photo" : "Photo library permission is needed to add a photo");
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: false, quality: 1, exif: false };
    const res = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.length) return null;
    const asset = res.assets[0];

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
