import assert from "node:assert/strict";
import { createDeckStore, type FileAdapter } from "../lib/presentation/storage";
import { newDeck, type Deck } from "../lib/presentation/model";

const tick = () => new Promise<void>((r) => setTimeout(r, Math.random() * 3));
const files = new Map<string, string>();
const fs: FileAdapter = {
    root: "mem://presentations/",
    async ensureDir() {},
    async read(p) { if (!files.has(p)) throw new Error("ENOENT " + p); return files.get(p)!; },
    async write(p, s) { await tick(); files.set(p, s); },
    // like expo's adapter: delete target, then move (async gaps so overlapping saves can interleave)
    async move(a, b) {
        await tick(); files.delete(b);
        await tick(); if (!files.has(a)) throw new Error("ENOENT " + a); files.set(b, files.get(a)!); files.delete(a);
    },
    async remove(p) { for (const k of [...files.keys()]) if (k === p || k.startsWith(p)) files.delete(k); },
    // direct children of dir (files and sub-folders), like readDirectoryAsync
    async list(dir) { return [...new Set([...files.keys()].filter((k) => k.startsWith(dir)).map((k) => k.slice(dir.length).split("/")[0]))]; },
};

(async () => {
    const store = createDeckStore(fs);
    const a = newDeck({ month: "2026-11", officerName: "A", themeId: "newhope" });
    const b = { ...newDeck({ month: "2026-12", officerName: "A", themeId: "newhope" }), updatedAt: "2099-01-01T00:00:00.000Z" };
    await store.save(a);
    await store.save(b);
    assert.ok(![...files.keys()].some((k) => k.endsWith(".tmp")), "temp file renamed");
    assert.deepEqual((await store.list()).map((d) => d.id), [b.id, a.id], "newest first");
    assert.equal((await store.load(a.id)).month, "2026-11");

    files.set(fs.root + "broken.json", "{ not json");
    const listed = await store.list();
    assert.equal(listed.length, 2, "corrupt file skipped, not thrown");

    await store.remove(a.id);
    assert.deepEqual((await store.list()).map((d) => d.id), [b.id]);
    // overlapping saves of one deck: the last one wins, no stray temp file, nothing thrown
    const c = newDeck({ month: "2026-10", officerName: "C", themeId: "newhope" });
    await Promise.all(Array.from({ length: 20 }, (_, i) => store.save({ ...c, title: `v${i}` })));
    assert.equal((JSON.parse(files.get(fs.root + c.id + ".json")!) as Deck).title, "v19", "last save wins");
    assert.ok(![...files.keys()].some((k) => k.endsWith(".tmp")), "no temp file after overlapping saves");

    // crash between delete and move leaves only <id>.json.tmp: still listed and loadable
    const d = newDeck({ month: "2026-09", officerName: "D", themeId: "newhope" });
    files.set(fs.root + d.id + ".json.tmp", JSON.stringify(d));
    assert.ok((await store.list()).some((x) => x.id === d.id), "lone temp file listed");
    assert.equal((await store.load(d.id)).month, "2026-09", "lone temp file loadable");
    assert.ok(files.has(fs.root + d.id + ".json"), "temp moved into place");
    // a broken <id>.json with a good .tmp next to it also loads from the .tmp
    const e = newDeck({ month: "2026-08", officerName: "E", themeId: "newhope" });
    files.set(fs.root + e.id + ".json", "{ half writ");
    files.set(fs.root + e.id + ".json.tmp", JSON.stringify(e));
    assert.equal((await store.load(e.id)).month, "2026-08", "falls back to temp file");
    assert.equal((await store.list()).filter((x) => x.id === d.id).length, 1, "listed once");

    files.delete(fs.root + "broken.json");
    // photos live in one shared folder; removing a deck only deletes photos nobody else uses
    assert.equal(store.photosDir(), fs.root + "photos/");
    const img = (uri: string) => ({ id: uri, kind: "image" as const, uri, naturalW: 1, naturalH: 1, crop: { l: 0, t: 0, r: 0, b: 0 }, flipH: false, flipV: false, x: 0, y: 0, w: 1, h: 1, rotation: 0, z: 1, style: {} });
    const slide = (uris: string[]) => ({ id: "s", type: "photos" as const, layoutId: "photos1", title: "P", transition: "fade" as const, elements: uris.map(img) });
    const p1 = { ...newDeck({ month: "2026-07", officerName: "P", themeId: "newhope" }), slides: [slide([store.photosDir() + "a.jpg", store.photosDir() + "b.jpg"])] };
    const p2 = { ...newDeck({ month: "2026-08", officerName: "P", themeId: "newhope" }), slides: [slide([store.photosDir() + "b.jpg"])] };
    await store.save(p1); await store.save(p2);
    files.set(store.photosDir() + "a.jpg", "A"); files.set(store.photosDir() + "b.jpg", "B");
    await store.remove(p1.id);
    assert.ok(!files.has(store.photosDir() + "a.jpg"), "photo used only by the removed deck deleted");
    assert.ok(files.has(store.photosDir() + "b.jpg"), "photo still used by another deck kept");
    assert.ok(!files.has(fs.root + p1.id + ".json") && !files.has(fs.root + p1.id + ".json.tmp"));
    assert.ok(!(await store.list()).some((x) => x.id === p1.id));

    // an unreadable deck file may still use photos: removing another deck then deletes no photos
    files.set(store.photosDir() + "c.jpg", "C");
    files.set(fs.root + "broken2.json", "{ half");
    const p3 = { ...newDeck({ month: "2026-06", officerName: "P", themeId: "newhope" }), slides: [] };
    await store.save(p3);
    await store.remove(p3.id);
    assert.ok(files.has(store.photosDir() + "c.jpg"), "photo clean-up skipped while a deck file is unreadable");
    assert.ok(!files.has(fs.root + p3.id + ".json"), "the deck itself is still removed");
    files.delete(fs.root + "broken2.json");

    // race: the editor's last save and the deck list's load of the same deck at the same time. The app now
    // shares one store, but this uses two (the worst case) and a move that deletes the target first: a load
    // that read <id>.json in the save's gap used to "recover" the temp file after the save had finished,
    // deleting the deck (161 of 1500 interleavings before the fix).
    let lost = 0;
    const warn = console.warn;
    console.warn = () => {};   // unreadable files mid-save are expected here
    for (let seed = 1; seed <= 1500; seed++) {
        let r = seed;
        const rnd = () => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return r % 4; };
        const ticks = async (n = rnd()) => { for (let i = n; i > 0; i--) await new Promise((res) => setImmediate(res)); };
        const mem = new Map<string, string>();
        const rfs: FileAdapter = {
            root: "/p/",
            async ensureDir() { await ticks(); },
            async read(p) { await ticks(); if (!mem.has(p)) throw new Error("ENOENT " + p); return mem.get(p)!; },
            async write(p, c) { await ticks(); mem.set(p, c); },
            async move(from, to) { await ticks(); mem.delete(to); await ticks(3); if (!mem.has(from)) throw new Error("ENOENT " + from); mem.set(to, mem.get(from)!); mem.delete(from); },
            async remove(p) { await ticks(); mem.delete(p); },
            async list() { await ticks(); return [...mem.keys()].map((k) => k.slice(3)); },
        };
        const editorStore = createDeckStore(rfs), listStore = createDeckStore(rfs);
        const deck = { ...newDeck({ month: "2026-12", officerName: "R", themeId: "newhope" }), id: "d1", updatedAt: "1" };
        mem.set("/p/d1.json", JSON.stringify(deck));
        await Promise.allSettled([
            editorStore.save({ ...deck, updatedAt: "2" }),
            (async () => { await ticks(seed % 12); return listStore.load("d1"); })(),
            (async () => { await ticks(seed % 7); return listStore.list(); })(),
        ]);
        if (!mem.has("/p/d1.json") && !mem.has("/p/d1.json.tmp")) lost++;
    }
    console.warn = warn;
    assert.equal(lost, 0, `deck file lost in ${lost} of 1500 save/load interleavings`);

    console.log("presentation storage: all assertions passed");

})().catch((e) => { console.error(e); process.exit(1); });
