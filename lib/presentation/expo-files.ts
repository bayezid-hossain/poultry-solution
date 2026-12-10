import * as FileSystem from "expo-file-system/legacy";
import type { FileAdapter } from "./storage";

export const expoFiles: FileAdapter = {
    root: `${FileSystem.documentDirectory}presentations/`,
    async ensureDir(dir) {
        const info = await FileSystem.getInfoAsync(dir);
        if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    },
    read: (p) => FileSystem.readAsStringAsync(p),
    write: (p, s) => FileSystem.writeAsStringAsync(p, s),
    // Not atomic: a crash between delete and move leaves only <id>.json.tmp, which the deck
    // store's load() and list() pick up and recover (see storage.ts).
    // The target is only deleted when there is something to move in its place.
    async move(from, to) {
        if (!(await FileSystem.getInfoAsync(from)).exists) throw new Error(`Nothing to move: ${from}`);
        await FileSystem.deleteAsync(to, { idempotent: true });
        await FileSystem.moveAsync({ from, to });
    },
    remove: (p) => FileSystem.deleteAsync(p, { idempotent: true }),
    list: (dir) => FileSystem.readDirectoryAsync(dir),             // files and folders directly in dir
};
