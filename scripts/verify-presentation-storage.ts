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

    console.log("presentation storage: all assertions passed");

})().catch((e) => { console.error(e); process.exit(1); });
