import type { Deck } from "./model";

export type FileAdapter = {
    root: string;                                   // ends with "/"
    ensureDir(dir: string): Promise<void>;
    read(path: string): Promise<string>;
    write(path: string, contents: string): Promise<void>;
    move(from: string, to: string): Promise<void>;
    remove(path: string): Promise<void>;
    list(dir: string): Promise<string[]>;           // names of the direct children of dir (files and folders)
};

// targets: the deck's typed DOC targets (cheap: the list reads every deck anyway), for carrying targets forward.
export type DeckSummary = Pick<Deck, "id" | "title" | "month" | "updatedAt" | "targets"> & { slideCount: number };

const isDeck = (d: unknown): d is Deck => !!d && typeof (d as Deck).id === "string" && Array.isArray((d as Deck).slides);
const fileName = (uri: string) => uri.split(/[?#]/)[0].split("/").pop() ?? "";

export function createDeckStore(fs: FileAdapter) {
    const deckPath = (id: string) => `${fs.root}${id}.json`;
    const tmpPath = (id: string) => `${deckPath(id)}.tmp`;
    const photosDir = () => `${fs.root}photos/`;
    // Saves of one deck run one after another: they share one temp path, and the last call must win.
    const chains = new Map<string, Promise<void>>();
    const queue = (id: string, job: () => Promise<void>) => {
        const run = (chains.get(id) ?? Promise.resolve()).catch(() => {}).then(job);
        chains.set(id, run);
        const done = () => { if (chains.get(id) === run) chains.delete(id); };
        run.then(done, done);
        return run;
    };
    const idle = (id: string) => (chains.get(id) ?? Promise.resolve()).catch(() => {});
    const readDeck = async (path: string): Promise<Deck | null> => {
        try {
            const d = JSON.parse(await fs.read(path));
            return isDeck(d) ? d : null;
        } catch {
            return null;
        }
    };
    const list = async (dir: string) => {
        try { return await fs.list(dir); } catch { return []; }
    };
    // Every readable deck on disk: <id>.json, or <id>.json.tmp when a save was cut off
    // between "delete old file" and "move temp into place".
    const allDecks = async (): Promise<Deck[] & { unreadable: number }> => {
        const names = new Set(await list(fs.root));
        const out = Object.assign([] as Deck[], { unreadable: 0 });
        for (const name of names) {
            let d: Deck | null = null;
            if (name.endsWith(".json")) {
                d = await readDeck(fs.root + name);
                if (!d && names.has(name + ".tmp")) d = await readDeck(fs.root + name + ".tmp");
            } else if (name.endsWith(".json.tmp") && !names.has(name.slice(0, -4))) {
                d = await readDeck(fs.root + name);
            } else continue;
            if (d) out.push(d);
            else { out.unreadable++; console.warn("Skipping unreadable presentation file", name); }
        }
        return out;
    };
    return {
        // One shared folder: carried-over decks reuse the same photo files.
        photosDir,
        save(deck: Deck): Promise<void> {
            return queue(deck.id, async () => {
                await fs.ensureDir(fs.root);
                await fs.write(tmpPath(deck.id), JSON.stringify(deck));
                await fs.move(tmpPath(deck.id), deckPath(deck.id));      // atomic replace
            });
        },
        async load(id: string): Promise<Deck> {
            await idle(id);
            try {
                const d = JSON.parse(await fs.read(deckPath(id)));
                if (isDeck(d)) return d;
                throw new Error(`Not a presentation: ${id}`);
            } catch (e) {
                const tmp = await readDeck(tmpPath(id));
                if (!tmp) throw e;
                // Recover the cut-off save; if this fails we still return the deck. Queued behind any save of
                // this deck, and only when <id>.json is still unreadable then: a save that finished meanwhile
                // has already moved its temp file into place, and moving again would delete that file.
                await queue(id, async () => {
                    if (await readDeck(deckPath(id))) return;
                    if (!(await readDeck(tmpPath(id)))) return;
                    await fs.move(tmpPath(id), deckPath(id));
                }).catch(() => {});
                return tmp;
            }
        },
        async list(): Promise<DeckSummary[]> {
            await fs.ensureDir(fs.root);
            return (await allDecks())
                .map((d) => ({ id: d.id, title: d.title, month: d.month, updatedAt: d.updatedAt, slideCount: d.slides.length, ...(d.targets ? { targets: d.targets } : {}) }))
                .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
        },
        async remove(id: string) {
            await idle(id);
            await fs.remove(deckPath(id));
            await fs.remove(tmpPath(id));
            // Delete photos no remaining deck uses (matched by file name).
            // A deck file that cannot be read may still use photos: skip the clean-up this time.
            const decks = await allDecks();
            if (decks.unreadable) return;
            const used = new Set<string>();
            for (const d of decks) {
                for (const s of d.slides) for (const e of s.elements) if (e.kind === "image") used.add(fileName(e.uri));
            }
            for (const name of await list(photosDir())) {
                if (!used.has(name)) await fs.remove(photosDir() + name).catch(() => {});
            }
        },
    };
}
