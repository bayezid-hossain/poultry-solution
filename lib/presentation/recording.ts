// Voice to slide: the microphone permission, the recording format and reading a finished recording for upload.
// Recordings are m4a (AAC in MP4, mono, 16 kHz, 32 kbps: ~240 KB a minute); raw .aac is refused by the server.
import { AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, type RecordingOptions } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { Alert, Linking } from "react-native";

export const VOICE_MAX_MS = 60_000;
export const VOICE_MAX_CHARS = 1_200_000;   // the server's cap for compressed audio (base64 characters)

export const VOICE_RECORDING: RecordingOptions = {
    extension: ".m4a",
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 32000,
    android: { outputFormat: "mpeg4", audioEncoder: "aac" },
    ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
    web: { mimeType: "audio/webm", bitsPerSecond: 32000 },
};

// Asks for the microphone. Permanently denied: an alert offers the app settings (like the camera). false: no access.
export async function ensureMicrophone(): Promise<boolean> {
    const perm = await requestRecordingPermissionsAsync();
    if (perm.granted) return true;
    if (!perm.canAskAgain) {
        Alert.alert("Microphone access is off", "To speak slide text, allow microphone access for this app in your phone settings.", [
            { text: "Cancel", style: "cancel" },
            { text: "Open settings", onPress: () => { Linking.openSettings().catch(() => {}); } },
        ]);
    }
    return false;
}

// The recording as base64, checked against the server's size cap first (Error "VOICE_TOO_LARGE").
export async function readRecording(uri: string): Promise<string> {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) throw new Error("AI_BAD_AUDIO");
    if (Math.ceil((info.size ?? 0) / 3) * 4 > VOICE_MAX_CHARS) throw new Error("VOICE_TOO_LARGE");
    const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    if (b64.length > VOICE_MAX_CHARS) throw new Error("VOICE_TOO_LARGE");
    return b64;
}

export const discardRecording = (uri: string | null | undefined) => (uri ? FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}) : Promise.resolve());
