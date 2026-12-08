import { RotationCover } from "@/components/presentation/RotationCover";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import type { Deck } from "@/lib/presentation/model";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { afterNextPaint, lockBeforeNavigating, lockOrientation, setRotationBackground, useOrientationGate } from "@/lib/presentation/orientation";
import { getTheme } from "@/lib/presentation/themes";
import { loadDeck } from "@/lib/presentation/use-deck";
import { useKeepAwake } from "expo-keep-awake";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { X } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, ActivityIndicator, Animated, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

const SWIPE_DISTANCE = 50;

export default function PresentScreen() {
    useKeepAwake();
    const { deckId } = useLocalSearchParams<{ deckId: string }>();
    const { width: screenW, height: screenH } = useWindowDimensions();
    const gate = useOrientationGate("landscape");
    const [deck, setDeck] = useState<Deck | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [index, setIndex] = useState(0);

    useEffect(() => {
        let alive = true;
        if (!deckId) return;
        loadDeck(deckId).then((d) => alive && setDeck(d), (e) => {
            console.warn("Could not open presentation", deckId, e);
            if (alive) setError("Could not open this presentation. Go back and try again.");
        });
        return () => { alive = false; };
    }, [deckId]);

    // Landscape while presenting; back to portrait (app default) on leave. iOS may refuse if the
    // build does not list landscape as supported, so failures are ignored. The sorter locks landscape
    // before opening this screen and Close locks portrait before going back; these calls are the safety
    // net (hardware back) and cost nothing when that lock was already requested.
    useFocusEffect(
        useCallback(() => {
            lockOrientation("landscape");
            return () => { lockOrientation("portrait"); };
        }, []),
    );

    const scheme = useColorScheme();
    const leaving = useRef(false);
    const [exiting, setExiting] = useState(false);   // loading cover shown before rotating back to portrait
    const close = useCallback(async () => {
        if (leaving.current) return;
        leaving.current = true;
        setExiting(true);
        await afterNextPaint();
        await setRotationBackground("screen", scheme);
        await lockBeforeNavigating("portrait");
        router.back();
    }, [scheme]);
    // Android back button / back gesture: leave through close() too, so the loading cover is up before rotating.
    useEffect(() => {
        const sub = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true; });
        return () => sub.remove();
    }, [close]);

    const slides = useMemo(() => (deck ? deck.slides.filter((s) => !s.hidden) : []), [deck]);
    const theme = useMemo(() => getTheme(deck?.themeId ?? ""), [deck?.themeId]);
    const count = slides.length;
    const current = Math.min(index, Math.max(0, count - 1));

    const next = useCallback(() => setIndex((i) => Math.min(i + 1, Math.max(0, count - 1))), [count]);
    const prev = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);

    // Counter shows on every slide change, then fades out.
    const counterOpacity = useRef(new Animated.Value(1)).current;
    useEffect(() => {
        counterOpacity.stopAnimation();
        counterOpacity.setValue(1);
        const a = Animated.sequence([Animated.delay(1500), Animated.timing(counterOpacity, { toValue: 0, duration: 600, useNativeDriver: true })]);
        a.start();
        return () => a.stop();
    }, [current, counterOpacity]);

    const gesture = useMemo(() => {
        const pan = Gesture.Pan()
            .runOnJS(true)
            .activeOffsetX([-20, 20])
            .failOffsetY([-40, 40])
            .onEnd((e) => {
                if (e.translationX <= -SWIPE_DISTANCE) next();
                else if (e.translationX >= SWIPE_DISTANCE) prev();
            });
        const tap = Gesture.Tap()
            .runOnJS(true)
            .maxDistance(15)
            .onEnd((e, success) => {
                if (!success) return;
                if (e.absoluteX >= screenW / 2) next();
                else prev();
            });
        return Gesture.Exclusive(pan, tap);
    }, [next, prev, screenW]);

    const slideW = Math.min(screenW, (screenH * 16) / 9);
    const slide = slides[current];

    // Nothing but black until the window is landscape (see useOrientationGate).
    if (!gate.ready) {
        return (
            <View style={{ flex: 1, backgroundColor: "#000" }}>
                <StatusBar hidden />
                <RotationCover className="bg-black" dark />
            </View>
        );
    }

    return (
        <View style={{ flex: 1, backgroundColor: "#000" }}>
            <StatusBar hidden />
            {!deck && !error ? (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                    <ActivityIndicator color="#fff" />
                </View>
            ) : !slide ? (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
                    <Text style={{ color: "#fff", fontSize: 16, textAlign: "center" }}>
                        {error ? `Could not open this presentation.\n${error}` : "This presentation has no visible slides."}
                    </Text>
                </View>
            ) : (
                <GestureDetector gesture={gesture}>
                    <View collapsable={false} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                        <SlideCanvas key={slide.id} slide={slide} theme={theme} width={slideW} />
                        <Animated.View pointerEvents="none" style={{ position: "absolute", bottom: 12, alignSelf: "center", opacity: counterOpacity, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{current + 1} / {count}</Text>
                        </Animated.View>
                    </View>
                </GestureDetector>
            )}
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close presentation"
                style={{ position: "absolute", top: 16, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}>
                <X size={22} color="#fff" />
            </Pressable>
            {exiting ? <RotationCover overlay /> : !gate.visible && <RotationCover className="bg-black" dark overlay />}
        </View>
    );
}
