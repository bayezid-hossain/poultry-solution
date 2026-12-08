import { useFocusEffect } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import { useCallback, useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";

// The app is portrait-only (app.json). The slide editor and the presenter follow the phone ("free":
// they rotate only when the user turns the phone, honouring the system auto-rotate setting) and lock
// portrait again when they lose focus.
export type Orientation = "free" | "portrait";

const LOCKS: Record<Orientation, ScreenOrientation.OrientationLock> = {
    free: ScreenOrientation.OrientationLock.DEFAULT,
    portrait: ScreenOrientation.OrientationLock.PORTRAIT_UP,
};

// Last lock we asked for; asking again for the same one is skipped.
let requested: Orientation | null = null;
let last: Promise<void> = Promise.resolve();

export function lockOrientation(o: Orientation): Promise<void> {
    if (requested === o) return last;
    requested = o;
    // Failures (e.g. iOS builds without landscape) are ignored: the screens still work, just not rotated.
    last = ScreenOrientation.lockAsync(LOCKS[o]).catch(() => {});
    return last;
}

// Screen-level helper: follow the phone while focused, portrait again on blur.
export function useFollowPhoneOrientation() {
    useFocusEffect(
        useCallback(() => {
            lockOrientation("free");
            return () => { lockOrientation("portrait"); };
        }, []),
    );
}

const GATE_TIMEOUT = 800;

// Portrait gate for the sorter, which may come back into focus while the window is still landscape
// (the editor or presenter was held sideways and its blur re-locked portrait).
// - visible: the window is portrait (or it did not flip within GATE_TIMEOUT ms while this screen is
//   focused: tablets, devices that refuse the lock), so the real content may be shown.
// - ready: visible at least once. Before that, render only a plain background (no intermediate layouts);
//   after it keep the content mounted and cover it with the background while `visible` is false.
export function usePortraitGate() {
    const { width, height } = useWindowDimensions();
    const matches = height >= width;

    // Each focus starts a new generation, so a timeout from an earlier visit never shows a wrong layout now.
    const [focus, setFocus] = useState({ on: false, gen: 0 });
    useFocusEffect(
        useCallback(() => {
            setFocus((f) => ({ on: true, gen: f.gen + 1 }));
            return () => setFocus((f) => ({ on: false, gen: f.gen }));
        }, []),
    );

    const key = `${focus.gen}:${width}x${height}`;
    const [overdue, setOverdue] = useState<string | null>(null);
    useEffect(() => {
        if (matches || !focus.on) return;
        const t = setTimeout(() => setOverdue(key), GATE_TIMEOUT);
        return () => clearTimeout(t);
    }, [matches, focus.on, key]);

    const visible = matches || overdue === key;
    const [ready, setReady] = useState(visible);
    if (visible && !ready) setReady(true);
    return { ready, visible };
}
