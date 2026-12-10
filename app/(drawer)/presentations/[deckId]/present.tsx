import { RotationCover } from "@/components/presentation/RotationCover";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { clampPan, clampZoom, FIT_MS, zoomAbout } from "@/components/presentation/zoom";
import { SLIDE_H, SLIDE_W, type Deck } from "@/lib/presentation/model";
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
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const SWIPE_DISTANCE = 50;
const ZOOMED = 1.01;       // above this, one finger pans the slide instead of changing it
const TAP_ZOOM = 2;        // double tap at fit zooms to this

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

    const slideW = Math.min(screenW, (screenH * 16) / 9);
    const slideH = (slideW * SLIDE_H) / SLIDE_W;

    // Pinch zoom, all on the UI thread as a transform of the slide (no re-render while zooming): drawn at
    // `zoom` times, its centre moved by (tx, ty) from the screen centre. `zoomed` (JS) only switches the
    // one-finger gestures between changing slides (at fit) and panning (zoomed).
    const zoom = useSharedValue(1);
    const tx = useSharedValue(0);
    const ty = useSharedValue(0);
    const pinching = useSharedValue(false);
    const panning = useSharedValue(false);
    const lastScale = useSharedValue(1);
    const lastX = useSharedValue(0);
    const lastY = useSharedValue(0);
    const [zoomed, setZoomed] = useState(false);
    const zoomStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: zoom.value }] }));

    // Every slide starts at fit.
    useEffect(() => {
        zoom.set(1);
        tx.set(0);
        ty.set(0);
        setZoomed(false);
    }, [current, zoom, tx, ty]);

    const zoomGesture = useMemo(() => {
        const cx = screenW / 2, cy = screenH / 2;
        const animateTo = (z: number, x: number, y: number) => {
            "worklet";
            zoom.value = withTiming(z, { duration: FIT_MS });
            tx.value = withTiming(x, { duration: FIT_MS });
            ty.value = withTiming(y, { duration: FIT_MS });
            scheduleOnRN(setZoomed, z > ZOOMED);
        };
        const settle = () => {
            "worklet";
            if (pinching.value || panning.value) return;
            if (zoom.value < 1.03) animateTo(1, 0, 0);
            else scheduleOnRN(setZoomed, true);
        };
        const pinch = Gesture.Pinch()
            .onStart((e) => {
                pinching.value = true;
                lastScale.value = e.scale;
            })
            .onUpdate((e) => {
                const z0 = zoom.value, z1 = clampZoom(z0 * (e.scale / lastScale.value));
                lastScale.value = e.scale;
                const ratio = z1 / z0;
                zoom.value = z1;
                tx.value = clampPan(zoomAbout(tx.value, e.focalX - cx, ratio), z1, slideW, 0, screenW);
                ty.value = clampPan(zoomAbout(ty.value, e.focalY - cy, ratio), z1, slideH, 0, screenH);
            })
            .onFinalize(() => {
                if (!pinching.value) return;
                pinching.value = false;
                settle();
            });
        // Zoomed: one or two fingers pan. At fit: only two (one finger changes slides).
        const pan = Gesture.Pan()
            .minPointers(zoomed ? 1 : 2)
            .averageTouches(true)
            .onStart((e) => {
                panning.value = true;
                lastX.value = e.translationX;
                lastY.value = e.translationY;
            })
            .onUpdate((e) => {
                const z = zoom.value;
                tx.value = clampPan(tx.value + e.translationX - lastX.value, z, slideW, 0, screenW);
                ty.value = clampPan(ty.value + e.translationY - lastY.value, z, slideH, 0, screenH);
                lastX.value = e.translationX;
                lastY.value = e.translationY;
            })
            .onFinalize(() => {
                if (!panning.value) return;
                panning.value = false;
                settle();
            });
        // Double tap: fit <-> 2x at the tapped point.
        const doubleTap = Gesture.Tap()
            .numberOfTaps(2)
            .maxDelay(250)
            .maxDistance(20)
            .onEnd((e, success) => {
                if (!success) return;
                if (zoom.value > ZOOMED) {
                    animateTo(1, 0, 0);
                } else {
                    const ratio = TAP_ZOOM / zoom.value;
                    animateTo(TAP_ZOOM,
                        clampPan(zoomAbout(tx.value, e.x - cx, ratio), TAP_ZOOM, slideW, 0, screenW),
                        clampPan(zoomAbout(ty.value, e.y - cy, ratio), TAP_ZOOM, slideH, 0, screenH));
                }
            });
        return { pinch, pan, doubleTap };
    }, [screenW, screenH, slideW, slideH, zoomed, zoom, tx, ty, pinching, panning, lastScale, lastX, lastY]);

    const gesture = useMemo(() => {
        const pan = Gesture.Pan()
            .runOnJS(true)
            .enabled(!zoomed)
            .maxPointers(1)
            .activeOffsetX([-20, 20])
            .failOffsetY([-40, 40])
            .onEnd((e) => {
                if (e.translationX <= -SWIPE_DISTANCE) next();
                else if (e.translationX >= SWIPE_DISTANCE) prev();
            });
        const tap = Gesture.Tap()
            .runOnJS(true)
            .enabled(!zoomed)
            .maxDistance(15)
            .onEnd((e, success) => {
                if (!success) return;
                if (e.absoluteX >= screenW / 2) next();
                else prev();
            });
        // A single tap waits for the double tap to fail (up to 250 ms).
        return Gesture.Race(
            Gesture.Simultaneous(zoomGesture.pinch, zoomGesture.pan),
            Gesture.Exclusive(pan, zoomGesture.doubleTap, tap),
        );
    }, [next, prev, screenW, zoomed, zoomGesture]);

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
                        <Reanimated.View collapsable={false} style={zoomStyle}>
                            <SlideCanvas key={slide.id} slide={slide} theme={theme} width={slideW} />
                        </Reanimated.View>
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
