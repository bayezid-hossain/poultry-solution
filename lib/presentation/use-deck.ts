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

function scheduleSave(deck: Deck) {
    const old = pending.get(deck.id);
    if (old) clearTimeout(old.timer);
    const timer = setTimeout(() => {
        pending.delete(deck.id);
        deckStore.save(deck).catch((e) => console.warn("Could not save presentation", e));
    }, SAVE_DELAY);
    pending.set(deck.id, { deck, timer });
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

// Deck state with undo/redo.
// - preview(fn): live change during a gesture; no undo entry, no save.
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

    const set = useCallback((d: Deck | null) => {
        deckRef.current = d;
        setDeckState(d);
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
            set(d);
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
            flushPendingSave(deckId);
        };
    }, [deckId]);

    const preview = useCallback((fn: (d: Deck) => Deck) => {
        const d = deckRef.current;
        if (!d || loadingRef.current) return;
        seq.current++;
        set(fn(d));
    }, [set]);

    const beginGesture = useCallback(() => {
        if (loadingRef.current) return;
        if (!gestureRef.current) gestureRef.current = deckRef.current;
    }, []);

    // Closes an open gesture without a new change: commits it when the deck moved since the snapshot
    // (a preview that never got its commit), otherwise just drops the snapshot.
    const endGesture = useCallback(() => {
        const before = gestureRef.current;
        if (!before) return;
        if (before === deckRef.current) gestureRef.current = null;
        else commitRef.current();
    }, []);

    const commit = useCallback((fn?: (d: Deck) => Deck) => {
        const d = deckRef.current;
        if (!d || loadingRef.current) return;
        const before = gestureRef.current ?? d;
        gestureRef.current = null;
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
        seq.current++;
        undoRef.current.push(d);
        set(next);
        scheduleSave(next);
        syncStack();
    }, [set, syncStack]);

    return {
        deck,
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
