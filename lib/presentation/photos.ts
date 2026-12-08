import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as ScreenOrientation from "expo-screen-orientation";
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
    // and go back to landscape afterwards.
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    let res: ImagePicker.ImagePickerResult;
    try {
        res = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    } finally {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    }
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
