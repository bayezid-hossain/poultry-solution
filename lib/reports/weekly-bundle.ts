import { ensureInternalDirectory, getDatePath, getVersionedFileName } from "@/lib/export";
import { File, Paths } from "expo-file-system";
import XLSX from "xlsx-js-style";

export { uniqueSheetName, weeklyInputOf } from "./weekly-month";

/** Keeps the name readable (spaces, hyphens); only strips characters file systems reject. */
export const weeklySafeName = (name: string) => name.replace(/\.xlsx$/i, "").replace(/[\\/:*?"<>|]/g, "").trim() || "Weekly report";

/** Writes the workbook to the dated documents folder (same flow as the weekly editor) and returns its URI. */
export async function saveWeeklyWorkbook(wb: XLSX.WorkBook, baseName: string): Promise<string> {
    const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    const dir = await ensureInternalDirectory(Paths.document, getDatePath());
    const file = new File(dir, await getVersionedFileName(dir, weeklySafeName(baseName), "xlsx"));
    await file.write(bytes);
    return file.uri;
}
