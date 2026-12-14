// One element's entrance animation in the presenter. Runs on the UI thread: one shared value per animated
// element, driving only opacity / translate / scale (cheap on weak phones).
import type { Animation } from "@/lib/presentation/model";
import { useEffect, type ReactNode } from "react";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

export const ENTRANCE_MS = 500;

// hidden: not played yet. enter: plays now. shown: already played (or shown without animating).
export type RevealState = "hidden" | "enter" | "shown";

export function AnimatedReveal({ state, animation, from, children }: {
    state: RevealState;
    animation: Animation;
    from: { x: number; y: number };   // fly in: start offset in px (off the slide on the chosen side)
    children: ReactNode;
}) {
    const p = useSharedValue(state === "shown" ? 1 : 0);
    useEffect(() => {
        if (state === "enter") {
            p.set(0);
            p.set(withTiming(1, { duration: animation.effect === "appear" ? 1 : ENTRANCE_MS, easing: Easing.out(Easing.cubic) }));
        } else p.set(state === "shown" ? 1 : 0);
    }, [state, p, animation.effect]);
    const effect = animation.effect;
    const style = useAnimatedStyle(() => {
        const v = p.value;
        if (effect === "fade") return { opacity: v };
        if (effect === "zoom") return { opacity: v, transform: [{ scale: Math.max(0.01, v) }] };
        if (effect === "flyIn") return { opacity: v > 0 ? 1 : 0, transform: [{ translateX: (1 - v) * from.x }, { translateY: (1 - v) * from.y }] };
        return { opacity: v > 0 ? 1 : 0 };
    });
    return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
