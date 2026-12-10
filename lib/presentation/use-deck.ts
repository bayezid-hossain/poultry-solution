import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { expoFiles } from "./expo-files";
import type { Deck } from "./model";
import { createDeckStore } from "./storage";

// One store for every screen of the app: saves of one deck are queued per store instance,
// so screens that write decks should share this one.
export const deckStore = createDeckStore(expoFiles);

const SAVE_DELAY = 600;
const UNDO_LIMIT = 50;

// Debounced saves live at module level (not per hook) so a screen that opens a deck can write out
// a save another screen still has pending, whatever order mount/unmount/focus events arrive in.
const pending = new Map<string, { deck: Deck; timer: ReturnType<typeof setTimeout> }>();

// Decks with a drag/resize/rotate in progress. A save (JSON of the whole deck + file write) runs on the JS
// thread, so a debounced save that falls due mid-gesture waits until the gesture ends (at most
// MAX_DEFERRALS * SAVE_DELAY, in case a gesture is never closed). Flushes (blur, background) never wait.
const gesturing = new Set<string>();
const MAX_DEFERRALS = 10;

function scheduleSave(deck: Deck, deferrals = 0) {
    const old = pending.get(deck.id);
    if (old) clearTimeout(old.timer);
    const timer = setTimeout(() => {
        if (gesturing.has(deck.id) && deferrals < MAX_DEFERRALS) {
            scheduleSave(deck, deferrals + 1);
            return;
        }
        pending.delete(deck.id);
        deckStore.save(deck).catch((e) => console.warn("Could not save presentation", e));
    }, SAVE_DELAY);
    pending.set(deck.id, { deck, timer });
}

function markGesture(deckId: string | undefined, open: boolean) {
    if (!deckId) return;
    if (open) gesturing.add(deckId);
    else gesturing.delete(deckId);
}

// Writes out a pending save now. Call it before reading the deck from disk elsewhere (e.g. the presenter).
export function flushPendingSave(deckId: string): Promise<void> {
    const p = pending.get(deckId);
    if (!p) return Promise.resolve();
    clearTimeout(p.timer);
    pending.delete(deckId);
    return deckStore.save(p.deck).catch((e) => console.warn("Could not save presentation", e));
}

export async function loadDeck(deckId: string): Promise<Deck> {
    await flushPendingSave(deckId);
    return deckStore.load(deckId);
}

// A reload (e.g. the sorter coming back from the editor) parses a fresh copy of the deck. Slides that did
// not change keep the object already on screen, so memoized thumbnails do not redraw; when nothing
// changed the previous deck itself is kept. Comparing JSON is only an optimisation: a false "changed"
// (e.g. a different key order) just means the fresh object is used.
function reuseUnchanged(prev: Deck | null, next: Deck): Deck {
    if (!prev || prev.id !== next.id) return next;
    const old = new Map(prev.slides.map((s) => [s.id, s]));
    let same = prev.slides.length === next.slides.length;
    const slides = next.slides.map((s, i) => {
        const o = old.get(s.id);
        const keep = o && JSON.stringify(o) === JSON.stringify(s) ? o : s;
        if (keep !== prev.slides[i]) same = false;
        return keep;
    });
    if (same && JSON.stringify({ ...prev, slides: [] }) === JSON.stringify({ ...next, slides: [] })) return prev;
    return { ...next, slides };
}

// Deck state with undo/redo.
// - preview(fn): live change during a gesture; no undo entry, no save; `committed` does not change.
// - beginGesture(): remember the deck as it is before a gesture (first call wins until commit).
// - commit(fn?): a finished change. Pushes the pre-gesture snapshot (or the current deck when no
//   gesture is open) onto the undo stack, clears redo and schedules a save. commit() with no fn and no
//   open gesture does nothing.
// - endGesture(): close an open gesture (commit it if the deck changed since, otherwise drop it).
// - loading: true while (re)loading; preview/commit/undo/redo do nothing until the load resolves.
export function useDeck(deckId: string) {
    const [deck, setDeckState] = useState<Deck | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [stack, setStack] = useState({ undo: 0, redo: 0 });
    const deckRef = useRef<Deck | null>(null);
    const undoRef = useRef<Deck[]>([]);
    const redoRef = useRef<Deck[]>([]);
    const gestureRef = useRef<Deck | null>(null);
    const seq = useRef(0); // bumps on every change, so a slow load never overwrites newer edits

    // `committed` is the deck without live gesture previews: views that need not follow a drag frame by
    // frame (the editor's slide sidebar) use it and skip those re-renders.
    const [committed, setCommitted] = useState<Deck | null>(null);
    const set = useCallback((d: Deck | null) => {
        deckRef.current = d;
        setDeckState(d);
        setCommitted(d);
    }, []);
    const syncStack = useCallback(() => setStack({ undo: undoRef.current.length, redo: redoRef.current.length }), []);

    // While a load is in flight the deck on screen may be stale, so edits, undo and redo are no-ops
    // (loadingRef for the callbacks, `loading` for screens to disable their buttons).
    const loadingRef = useRef(true);
    const [loading, setLoading] = useState(true);
    const loadedIdRef = useRef<string | null>(null);

    const reload = useCallback(async () => {
        const mySeq = ++seq.current;
        loadingRef.current = true;
        setLoading(true);
        undoRef.current = [];
        redoRef.current = [];
        gestureRef.current = null;
        markGesture(deckId, false);
        syncStack();
        // A different deck: never show the previous one while the new one loads.
        if (loadedIdRef.current !== deckId) {
            loadedIdRef.current = deckId;
            set(null);
            setError(null);
        }
        try {
            const d = await loadDeck(deckId);
            if (seq.current !== mySeq) return;
            undoRef.current = [];
            redoRef.current = [];
            gestureRef.current = null;
            syncStack();
            setError(null);
            set(reuseUnchanged(deckRef.current, d));
        } catch (e: any) {
            if (seq.current !== mySeq) return;
            console.warn("Could not open presentation", deckId, e);
            setError("Could not open this presentation. Go back and try again.");
        } finally {
            if (seq.current === mySeq) {
                loadingRef.current = false;
                setLoading(false);
            }
        }
    }, [deckId, set, syncStack]);

    useEffect(() => {
        reload();
    }, [reload]);

    const flush = useCallback(() => flushPendingSave(deckId), [deckId]);

    // Write pending changes when the app is backgrounded and when the screen goes away.
    useEffect(() => {
        const sub = AppState.addEventListener("change", (s) => {
            if (s !== "active") flushPendingSave(deckId);
        });
        return () => {
            sub.remove();
            markGesture(deckId, false);
            flushPendingSave(deckId);
        };
    }, [deckId]);

    const preview = useCallback((fn: (d: Deck) => Deck) => {
        const d = deckRef.current;
        if (!d || loadingRef.current) return;
        seq.current++;
        const next = fn(d);
        deckRef.current = next;
        setDeckState(next);
    }, []);

    const beginGesture = useCallback(() => {
        if (loadingRef.current) return;
        if (!gestureRef.current) {
            gestureRef.current = deckRef.current;
            markGesture(deckRef.current?.id, true);
        }
    }, []);

    // Closes an open gesture without a new change: commits it when the deck moved since the snapshot
    // (a preview that never got its commit), otherwise just drops the snapshot.
    const endGesture = useCallback(() => {
        const before = gestureRef.current;
        if (!before) return;
        if (before === deckRef.current) {
            gestureRef.current = null;
            markGesture(before.id, false);
        } else commitRef.current();
    }, []);

    const commit = useCallback((fn?: (d: Deck) => Deck) => {
        const d = deckRef.current;
        if (!d || loadingRef.current) return;
        const before = gestureRef.current ?? d;
        gestureRef.current = null;
        markGesture(d.id, false);
        const next = fn ? fn(d) : d;
        if (next === before) return;
        seq.current++;
        undoRef.current.push(before);
        if (undoRef.current.length > UNDO_LIMIT) undoRef.current.shift();
        redoRef.current = [];
        set(next);
        scheduleSave(next);
        syncStack();
    }, [set, syncStack]);
    const commitRef = useRef(commit);
    commitRef.current = commit;

    const undo = useCallback(() => {
        if (loadingRef.current) return;
        const d = deckRef.current;
        const prev = undoRef.current.pop();
        if (!d || !prev) return;
        gestureRef.current = null;
        markGesture(d.id, false);
        seq.current++;
        redoRef.current.push(d);
        set(prev);
        scheduleSave(prev);
        syncStack();
    }, [set, syncStack]);

    const redo = useCallback(() => {
        if (loadingRef.current) return;
        const d = deckRef.current;
        const next = redoRef.current.pop();
        if (!d || !next) return;
        gestureRef.current = null;
        markGesture(d.id, false);
        seq.current++;
        undoRef.current.push(d);
        set(next);
        scheduleSave(next);
        syncStack();
    }, [set, syncStack]);

    return {
        deck,
        committed,
        error,
        loading,
        preview,
        beginGesture,
        endGesture,
        commit,
        undo,
        redo,
        canUndo: !loading && stack.undo > 0,
        canRedo: !loading && stack.redo > 0,
        reload,
        flush,
        store: deckStore,
    };
}
