import { RotationCover } from "@/components/presentation/RotationCover";
import { SlideCanvas } from "@/components/presentation/SlideCanvas";
import { clampPan, clampZoom, FIT_MS, zoomAbout } from "@/components/presentation/zoom";
import { animationSteps, goToSlide, stepBack, stepForward, stepOf, type Position } from "@/lib/presentation/animation";
import { SLIDE_H, SLIDE_W, type Deck, type Slide, type Transition } from "@/lib/presentation/model";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { afterNextPaint, lockBeforeNavigating, lockOrientation, setRotationBackground, useOrientationGate } from "@/lib/presentation/orientation";
import { getTheme } from "@/lib/presentation/themes";
import { loadDeck } from "@/lib/presentation/use-deck";
import { useKeepAwake } from "expo-keep-awake";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { X, Zap, ZapOff } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, ActivityIndicator, Animated, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const SWIPE_DISTANCE = 50;
const ZOOMED = 1.01;       // above this, one finger pans the slide instead of changing it
const TAP_ZOOM = 2;        // double tap at fit zooms to this
const TRANSITION_MS = 350;

// "Skip animations" (weak phones): every element shows at once and slides change without transitions.
// Remembered across sessions; read once when this module loads.
const SKIP_KEY = "presentations:skipAnimations";
let skipPref: boolean | null = null;
const skipLoaded: Promise<boolean> = AsyncStorage.getItem(SKIP_KEY).then((v) => (skipPref = v === "true")).catch(() => false);

// The slide being replaced while a transition plays, drawn under (fade) or beside (push) the new one.
type Outgoing = { slide: Slide; played: number; kind: Exclude<Transition, "none">; dir: 1 | -1; token: number };

export default function PresentScreen() {
    useKeepAwake();
    const { deckId } = useLocalSearchParams<{ deckId: string }>();
    const { width: screenW, height: screenH } = useWindowDimensions();
    const gate = useOrientationGate("landscape");
    const [deck, setDeck] = useState<Deck | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Which slide, and how many of its click groups (entrance animations) have played.
    const [pos, setPos] = useState<Position>({ slide: 0, step: 0 });
    const [animate, setAnimate] = useState(false);   // the last step was a forward click: its group animates in
    const [skip, setSkip] = useState(() => skipPref ?? false);
    useEffect(() => {
        if (skipPref == null) skipLoaded.then(setSkip);
    }, []);
    const toggleSkip = useCallback(() => setSkip((v) => {
        skipPref = !v;
        AsyncStorage.setItem(SKIP_KEY, String(!v)).catch(() => {});
        return !v;
    }), []);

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
    // Registered only while focused, so it never runs alongside another presentation screen's handler.
    useFocusEffect(
        useCallback(() => {
            const sub = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true; });
            return () => sub.remove();
        }, [close]),
    );

    const slides = useMemo(() => (deck ? deck.slides.filter((s) => !s.hidden) : []), [deck]);
    const theme = useMemo(() => getTheme(deck?.themeId ?? ""), [deck?.themeId]);
    const count = slides.length;
    const current = Math.min(pos.slide, Math.max(0, count - 1));
    // Click groups per slide (none when animations are skipped).
    const steps = useMemo(() => slides.map((s) => (skip ? 0 : animationSteps(s).length)), [slides, skip]);

    const slideW = Math.min(screenW, (screenH * 16) / 9);
    const slideH = (slideW * SLIDE_H) / SLIDE_W;

    // Slide transitions: the outgoing slide stays on screen for TRANSITION_MS while `t` runs 0 -> 1.
    // Forward uses the incoming slide's transition, back the transition of the slide being left (reversed).
    const t = useSharedValue(1);
    const kindSV = useSharedValue(0);   // 0 none, 1 fade, 2 push
    const dirSV = useSharedValue(1);
    const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
    const tokenRef = useRef(0);
    const clearOutgoing = useCallback((token: number) => setOutgoing((o) => (o && o.token === token ? null : o)), []);
    useEffect(() => {
        if (!outgoing) return;
        const token = outgoing.token;
        kindSV.set(outgoing.kind === "fade" ? 1 : 2);
        dirSV.set(outgoing.dir);
        t.set(0);
        t.set(withTiming(1, { duration: TRANSITION_MS, easing: Easing.out(Easing.cubic) }, (done) => {
            if (done) scheduleOnRN(clearOutgoing, token);
        }));
    }, [outgoing, t, kindSV, dirSV, clearOutgoing]);
    const inStyle = useAnimatedStyle(() => {
        if (t.value >= 1 || kindSV.value === 0) return { opacity: 1, transform: [{ translateX: 0 }] };
        if (kindSV.value === 1) return { opacity: t.value, transform: [{ translateX: 0 }] };
        return { opacity: 1, transform: [{ translateX: (1 - t.value) * slideW * dirSV.value }] };
    });
    const outStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: kindSV.value === 2 ? -t.value * slideW * dirSV.value : 0 }],
    }));

    const posRef = useRef(pos);
    posRef.current = { slide: current, step: pos.step };
    const move = useCallback((n: Position, anim: boolean) => {
        const p = posRef.current;
        if (n.slide === p.slide && n.step === p.step) return;
        if (n.slide !== p.slide) {
            const forward = n.slide > p.slide;
            const kind = skip ? "none" : (forward ? slides[n.slide] : slides[p.slide])?.transition ?? "none";
            if (kind !== "none" && slides[p.slide]) {
                setOutgoing({ slide: slides[p.slide], played: p.step, kind, dir: forward ? 1 : -1, token: ++tokenRef.current });
            } else {
                setOutgoing(null);
                t.set(1);
            }
        }
        setAnimate(anim && !skip);
        setPos(n);
    }, [slides, skip, t]);

    // Tap / next: the next click group, then the next slide. Back: undo a group, then the previous slide as it ended.
    const next = useCallback(() => {
        const p = posRef.current;
        const n = stepForward(p, steps);
        move(n, n.slide === p.slide);
    }, [steps, move]);
    const prev = useCallback(() => move(stepBack(posRef.current, steps), false), [steps, move]);
    // Swipe: straight to the neighbouring slide.
    const nextSlide = useCallback(() => move(goToSlide(posRef.current, posRef.current.slide + 1, steps), false), [steps, move]);
    const prevSlide = useCallback(() => move(goToSlide(posRef.current, posRef.current.slide - 1, steps), false), [steps, move]);

    // Counter shows on every slide change, then fades out.
    const counterOpacity = useRef(new Animated.Value(1)).current;
    useEffect(() => {
        counterOpacity.stopAnimation();
        counterOpacity.setValue(1);
        const a = Animated.sequence([Animated.delay(1500), Animated.timing(counterOpacity, { toValue: 0, duration: 600, useNativeDriver: true })]);
        a.start();
        return () => a.stop();
    }, [current, counterOpacity]);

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
                if (e.translationX <= -SWIPE_DISTANCE) nextSlide();
                else if (e.translationX >= SWIPE_DISTANCE) prevSlide();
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
    }, [next, prev, nextSlide, prevSlide, screenW, zoomed, zoomGesture]);

    const slide = slides[current];
    const reveal = useMemo(() => (slide && !skip ? { groups: stepOf(slide), played: pos.step, animate } : undefined), [slide, skip, pos.step, animate]);
    const outReveal = useMemo(() => (outgoing && !skip ? { groups: stepOf(outgoing.slide), played: outgoing.played, animate: false } : undefined), [outgoing, skip]);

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
                            <View style={{ width: slideW, height: slideH, overflow: "hidden" }}>
                                {outgoing && (
                                    <Reanimated.View style={[{ position: "absolute", left: 0, top: 0 }, outStyle]}>
                                        <SlideCanvas key={`out-${outgoing.slide.id}`} slide={outgoing.slide} theme={theme} width={slideW} reveal={outReveal} />
                                    </Reanimated.View>
                                )}
                                <Reanimated.View style={[{ position: "absolute", left: 0, top: 0 }, inStyle]}>
                                    <SlideCanvas key={slide.id} slide={slide} theme={theme} width={slideW} reveal={reveal} />
                                </Reanimated.View>
                            </View>
                        </Reanimated.View>
                        <Animated.View pointerEvents="none" style={{ position: "absolute", bottom: 12, alignSelf: "center", opacity: counterOpacity, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{current + 1} / {count}</Text>
                        </Animated.View>
                    </View>
                </GestureDetector>
            )}
            <Pressable onPress={toggleSkip} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: !skip }}
                accessibilityLabel={skip ? "Animations off. Tap to turn them on" : "Animations on. Tap to skip them"}
                style={{ position: "absolute", top: 16, left: 16, height: 40, borderRadius: 20, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.15)" }}>
                {skip ? <ZapOff size={18} color="#fff" /> : <Zap size={18} color="#fff" />}
                <Text style={{ color: "#fff", fontSize: 13 }}>{skip ? "Animations off" : "Animations"}</Text>
            </Pressable>
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close presentation"
                style={{ position: "absolute", top: 16, right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}>
                <X size={22} color="#fff" />
            </Pressable>
            {exiting ? <RotationCover overlay /> : !gate.visible && <RotationCover className="bg-black" dark overlay />}
        </View>
    );
}
