// The recorder inside the AI sheet (voice to slide): one big microphone button. Tap to start and tap again to
// stop, or hold it while speaking and let go to stop. At most 60 s (it stops itself), with a running timer.
// The finished m4a is handed to `onDone`; a cancelled or too short recording is deleted here.
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { discardRecording, ensureMicrophone, VOICE_MAX_MS, VOICE_RECORDING } from "@/lib/presentation/recording";
import { getRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { Mic, Square } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { toast } from "sonner-native";

export type Recording = { uri: string; durationMs: number };

const HOLD_MS = 600;     // a press longer than this is "hold to talk": letting go stops
const MIN_MS = 1000;
const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function VoiceRecorder({ hint, disabled, onDone, onCancel, cancelLabel = "Back" }: {
    hint?: string; disabled?: boolean; onDone: (r: Recording) => void; onCancel: () => void; cancelLabel?: string;
}) {
    const recorder = useAudioRecorder(VOICE_RECORDING);
    const state = useAudioRecorderState(recorder, 200);
    const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "stopping">("idle");
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const pressAt = useRef<number | null>(null);   // set by the press that started the recording
    const stopWhenStarted = useRef(false);          // let go after a hold while the microphone was still starting
    const alive = useRef(true);
    const fileUri = useRef<string | null>(null);    // the file being recorded, known once recording starts

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            // Left while recording (sheet closed). useAudioRecorder releases the recorder on unmount, which
            // ends the recording; calling stop() on a released recorder throws, so only the partial file is
            // deleted (after a moment, once the release has closed it).
            const uri = fileUri.current;
            fileUri.current = null;
            if (uri && (phaseRef.current === "recording" || phaseRef.current === "starting")) setTimeout(() => { discardRecording(uri); }, 1000);
            setAudioModeAsync({ allowsRecording: false }).catch(() => {});
        };
    }, [recorder]);

    const start = async () => {
        if (phaseRef.current !== "idle") return;
        phaseRef.current = "starting";
        setPhase("starting");
        try {
            // When the permission dialog shows, the finger lifts (or the press is cancelled) behind it: that
            // release is not "let go to stop", so the recording then runs until the next tap.
            const prompted = !(await getRecordingPermissionsAsync().catch(() => ({ granted: false }))).granted;
            if (!(await ensureMicrophone())) {
                if (alive.current) setPhase("idle");
                toast.error("Microphone permission is needed to speak.");
                return;
            }
            if (prompted) { stopWhenStarted.current = false; pressAt.current = null; }
            await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
            await recorder.prepareToRecordAsync();
            if (!alive.current) return;   // closed while starting: nothing recorded yet
            fileUri.current = recorder.uri ?? null;
            recorder.record();
            phaseRef.current = "recording";
            setPhase("recording");
            if (stopWhenStarted.current) { stopWhenStarted.current = false; stop(); }
        } catch (e) {
            if (!alive.current) return;   // closed meanwhile: the recorder is already released
            console.warn("[voice] could not start", e);
            setPhase("idle");
            toast.error("Could not start the microphone. Try again.");
        }
    };

    const stop = async () => {
        if (phaseRef.current !== "recording") return;
        phaseRef.current = "stopping";
        setPhase("stopping");
        const ms = Math.min(VOICE_MAX_MS, recorder.currentTime * 1000 || state.durationMillis || 0);
        try {
            await recorder.stop();
        } catch (e) {
            console.warn("[voice] stop failed", e);
        }
        const uri = recorder.uri;
        fileUri.current = null;
        if (!alive.current) { discardRecording(uri); return; }
        setPhase("idle");
        if (!uri) { toast.error("Nothing was recorded. Try again."); return; }
        if (ms < MIN_MS) { discardRecording(uri); toast("Too short. Hold the button and speak, or tap it, speak, and tap again."); return; }
        onDone({ uri, durationMs: ms });
    };

    // 60 s: stop by itself
    useEffect(() => {
        if (phase === "recording" && state.durationMillis >= VOICE_MAX_MS) stop();
    }, [phase, state.durationMillis]); // eslint-disable-line react-hooks/exhaustive-deps

    const onPressIn = () => {
        if (phaseRef.current === "idle") { pressAt.current = Date.now(); stopWhenStarted.current = false; start(); }
    };
    const onPressOut = () => {
        const at = pressAt.current;
        pressAt.current = null;
        if (at != null) {
            if (Date.now() - at >= HOLD_MS) {               // held: letting go stops
                if (phaseRef.current === "starting") stopWhenStarted.current = true;
                else stop();
            }
            return;                                         // a tap: keep recording until the next tap
        }
        stop();                                             // second tap
    };

    const recording = phase === "recording";
    const ms = recording ? state.durationMillis : 0;
    const progress = Math.min(1, ms / VOICE_MAX_MS);
    const label = phase === "starting" ? "Starting…" : phase === "stopping" ? "Finishing…" : recording ? "Listening… tap to stop (or let go)" : "Tap to start, or hold while you speak";

    return (
        <View className="px-6 gap-4 items-center">
            {hint ? <Text className="text-sm text-muted-foreground text-center">{hint}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={recording ? "Stop recording" : "Start recording"} disabled={disabled || phase === "stopping"}
                onPressIn={onPressIn} onPressOut={onPressOut}
                className={`w-24 h-24 rounded-full items-center justify-center ${recording ? "bg-destructive" : "bg-primary"} ${disabled ? "opacity-40" : "active:opacity-80"}`}>
                {phase === "starting" || phase === "stopping" ? <ActivityIndicator color="#fff" />
                    : <Icon as={recording ? Square : Mic} size={recording ? 30 : 38} className="text-white" />}
            </Pressable>
            <View className="w-full gap-1.5">
                <View className="h-2 rounded-full bg-muted overflow-hidden">
                    <View className={recording ? "h-2 bg-destructive" : "h-2 bg-primary"} style={{ width: `${progress * 100}%` }} />
                </View>
                <View className="flex-row justify-between">
                    <Text className="text-xs text-muted-foreground" numberOfLines={1}>{label}</Text>
                    <Text className="text-xs font-bold text-foreground">{clock(ms)} / {clock(VOICE_MAX_MS)}</Text>
                </View>
            </View>
            <Pressable accessibilityRole="button" onPress={() => { if (recording) { pressAt.current = null; recorder.stop().then(() => discardRecording(recorder.uri)).catch(() => {}); setPhase("idle"); } onCancel(); }}
                className="self-stretch h-12 rounded-2xl bg-muted items-center justify-center active:opacity-80 mb-8">
                <Text className="font-bold text-muted-foreground uppercase tracking-wider text-xs">{cancelLabel}</Text>
            </Pressable>
        </View>
    );
}
