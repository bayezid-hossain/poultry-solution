import assert from "node:assert/strict";
import { createDeckStore, type FileAdapter } from "../lib/presentation/storage";
import { newDeck } from "../lib/presentation/model";

const files = new Map<string, string>();
const fs: FileAdapter = {
    root: "mem://presentations/",
    async ensureDir() {},
    async read(p) { if (!files.has(p)) throw new Error("ENOENT " + p); return files.get(p)!; },
    async write(p, s) { files.set(p, s); },
    async move(a, b) { files.set(b, files.get(a)!); files.delete(a); },
    async remove(p) { for (const k of [...files.keys()]) if (k === p || k.startsWith(p)) files.delete(k); },
    async list(dir) { return [...files.keys()].filter((k) => k.startsWith(dir) && k.endsWith(".json")).map((k) => k.slice(dir.length)); },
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
    console.log("presentation storage: all assertions passed");

})().catch((e) => { console.error(e); process.exit(1); });
