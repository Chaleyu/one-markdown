import { lstat, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

// Keep workspace discovery, file watching and tab filtering in sync.
const extensions = ["md", "markdown", "markdn", "mdtext", "mdtxt", "mdwn", "mkd", "mkdn", "mdown", "workbook"];
export const markdownFile = new RegExp("\\.(?:" + extensions.join("|") + ")$", "i");
export const markdownGlob = "**/*.{" + extensions.join(",") + ",MD,MARKDOWN}";
export const maxDocumentBytes = 2 * 1024 * 1024;

export function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
}

export async function boundedFile(root: string, file: string, limit: number): Promise<Buffer> {
  const actual = await realpath(file);
  if (!inside(root, actual)) throw new Error("File outside the selected folder: " + file);
  const info = await stat(actual);
  if (!info.isFile() || info.size > limit) throw new Error("Not a regular file within the size limit: " + file);
  const bytes = await readFile(actual);
  if (bytes.length > limit) throw new Error("File grew while scanning: " + file);
  return bytes;
}

export async function checkExportTarget(file: string, kind: "pdf" | "html") {
  const valid = kind === "pdf" ? /\.pdf$/i : /\.html?$/i;
  if (!valid.test(file)) throw new Error("Choose a separate " + kind.toUpperCase() + " file.");
  const existing = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (existing && (!existing.isFile() || existing.nlink !== 1)) {
    throw new Error("Choose a regular output file without symbolic or hard links.");
  }
}
