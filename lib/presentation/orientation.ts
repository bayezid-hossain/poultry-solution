import { useFocusEffect } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import { useCallback, useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";

// The app is portrait-only (app.json); the slide editor and the presenter run in landscape.
export type Orientation = "landscape" | "portrait";

const LOCKS: Record<Orientation, ScreenOrientation.OrientationLock> = {
    landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
    portrait: ScreenOrientation.OrientationLock.PORTRAIT_UP,
};

// Screens lock before navigating and again in their focus effects (a safety net for hardware back).
// Every call goes to the OS: a remembered "already locked" flag got out of sync with the real lock
// (other code, app reloads), which left the editor in portrait. Repeating a lock is cheap on Android.
export function lockOrientation(o: Orientation): Promise<void> {
    // Failures (e.g. iOS builds without landscape) are ignored: the screens still work, just not rotated.
    return ScreenOrientation.lockAsync(LOCKS[o]).catch(() => {});
}

// Locks, then resolves; never waits longer than `maxMs` so a stuck native call cannot block navigation.
export function lockBeforeNavigating(o: Orientation, maxMs = 400): Promise<void> {
    return Promise.race([lockOrientation(o), new Promise<void>((r) => setTimeout(r, maxMs))]);
}

const GATE_TIMEOUT = 800;

// Orientation gate for a screen that should only be drawn in `target` orientation.
// - visible: the window has the target orientation (or it did not flip within GATE_TIMEOUT ms while this
//   screen is focused: tablets, devices that refuse the lock), so the real content may be shown.
// - ready: visible at least once. Before that, render only a plain background (no intermediate layouts);
//   after it keep the content mounted and cover it with the background while `visible` is false.
export function useOrientationGate(target: Orientation) {
    const { width, height } = useWindowDimensions();
    const matches = target === "landscape" ? width > height : height >= width;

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
