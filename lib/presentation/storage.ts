import type { Deck } from "./model";

export type FileAdapter = {
    root: string;                                   // ends with "/"
    ensureDir(dir: string): Promise<void>;
    read(path: string): Promise<string>;
    write(path: string, contents: string): Promise<void>;
    move(from: string, to: string): Promise<void>;
    remove(path: string): Promise<void>;
    list(dir: string): Promise<string[]>;           // file names in dir
};

export type DeckSummary = Pick<Deck, "id" | "title" | "month" | "updatedAt"> & { slideCount: number };

export function createDeckStore(fs: FileAdapter) {
    const deckPath = (id: string) => `${fs.root}${id}.json`;
    return {
        photosDir: (deckId: string) => `${fs.root}${deckId}-photos/`,
        async save(deck: Deck) {
            await fs.ensureDir(fs.root);
            const tmp = deckPath(deck.id) + ".tmp";
            await fs.write(tmp, JSON.stringify(deck));
            await fs.move(tmp, deckPath(deck.id));      // atomic replace
        },
        async load(id: string): Promise<Deck> {
            return JSON.parse(await fs.read(deckPath(id))) as Deck;
        },
        async list(): Promise<DeckSummary[]> {
            await fs.ensureDir(fs.root);
            const out: DeckSummary[] = [];
            for (const name of await fs.list(fs.root)) {
                if (!name.endsWith(".json")) continue;
                try {
                    const d = JSON.parse(await fs.read(fs.root + name)) as Deck;
                    if (!d?.id || !Array.isArray(d.slides)) continue;
                    out.push({ id: d.id, title: d.title, month: d.month, updatedAt: d.updatedAt, slideCount: d.slides.length });
                } catch {
                    console.warn("Skipping unreadable presentation file", name);
                }
            }
            return out.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt));
        },
        async remove(id: string) {
            await fs.remove(deckPath(id));
            await fs.remove(`${fs.root}${id}-photos/`);
        },
    };
}
