import { createHash } from "node:crypto";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

import { numberedEquations } from "./equations";
import { inside, localLinks, localTarget, type LocalLink } from "./local-links";
import { collectHeadings, type TocHeading } from "./toc";

export const markdownFile = /\.(?:md|markdown|markdn|mdtext|mdtxt|mdwn|mkd|mkdn|mdown|workbook)$/i;
export const maxDocumentBytes = 2 * 1024 * 1024;
export const maxMediaBytes = 16 * 1024 * 1024;

export async function boundedFile(root: string, file: string, limit: number): Promise<Buffer> {
  const actual = await realpath(file);
  if (!inside(root, actual)) throw new Error("File outside the selected folder: " + file);
  const info = await stat(actual);
  if (!info.isFile() || info.size > limit) throw new Error("Not a regular file within the size limit: " + file);
  const bytes = await readFile(actual);
  if (bytes.length > limit) throw new Error("File grew while scanning: " + file);
  return bytes;
}

export interface LinkFinding {
  link: LocalLink;
  index: number;
  reason: "Missing file" | "Missing heading" | "Outside folder" | "Cannot check";
  headings?: readonly TocHeading[];
}

export async function auditLinks(
  root: string, document: string, source: string, open: ReadonlyMap<string, string>,
  checkCancelled: () => void
) {
  const links = localLinks(source);
  const findings: LinkFinding[] = [];
  const headings = new Map<string, readonly TocHeading[]>();
  let remaining = 16 * 1024 * 1024;
  if (links.length > 2000) throw new Error("Too many local links to scan (limit 2,000).");
  for (const [index, link] of links.entries()) {
    checkCancelled();
    const file = localTarget(document, root, link);
    if (!file) {
      findings.push({ link, index, reason: "Outside folder" });
      continue;
    }
    try {
      const actual = await realpath(file);
      if (!inside(root, actual)) {
        findings.push({ link, index, reason: "Outside folder" });
        continue;
      }
      if (link.image && !(await stat(actual)).isFile()) {
        findings.push({ link, index, reason: "Cannot check" });
      } else if (link.fragment && markdownFile.test(file)) {
        let targets = headings.get(file);
        if (!targets) {
          const text = file === document ? source : open.get(file) ??
            (await boundedFile(root, file, Math.min(remaining, maxDocumentBytes))).toString("utf8");
          remaining -= Buffer.byteLength(text);
          if (remaining < 0) throw new Error("Heading scan budget exceeded");
          targets = collectHeadings(text).concat(numberedEquations(text).map(item => ({
            line: item.line, level: 0, text: "Equation " + item.number, slug: item.id
          })));
          headings.set(file, targets);
        }
        if (!targets.some(item => item.slug === link.fragment.toLowerCase())) {
          findings.push({ link, index, reason: "Missing heading", headings: targets });
        }
      }
    } catch (error) {
      const missing = ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
      findings.push({ link, index, reason: missing ? "Missing file" : "Cannot check" });
    }
  }
  return { links, findings };
}

export async function imageInventory(
  root: string, documents: readonly string[], images: readonly string[],
  open: ReadonlyMap<string, string>, checkCancelled: () => void
) {
  const references = new Set<string>();
  let bytes = 0;
  for (const file of documents) {
    checkCancelled();
    const saved = (await boundedFile(root, file, maxDocumentBytes)).toString("utf8");
    // Undo or discarding an unsaved edit may restore a reference from disk.
    for (const text of new Set([saved, open.get(file)])) {
      if (text === undefined) continue;
      bytes += Buffer.byteLength(text);
      if (bytes > 32 * 1024 * 1024) throw new Error("Markdown scan exceeds 32 MiB.");
      for (const link of localLinks(text)) {
        const target = localTarget(file, root, link);
        if (target) references.add(target.normalize().toLowerCase());
      }
    }
  }
  const hashes = new Map<string, string[]>();
  const candidates: string[] = [];
  const fingerprints = new Map<string, string>();
  let mediaBytes = 0;
  for (const file of images) {
    checkCancelled();
    const info = await lstat(file);
    if (!info.isFile() || info.size > maxMediaBytes || !inside(root, await realpath(file))) {
      throw new Error("Cannot safely inspect image: " + file);
    }
    mediaBytes += info.size;
    if (mediaBytes > 256 * 1024 * 1024) throw new Error("Image scan exceeds 256 MiB.");
    if (!references.has(file.normalize().toLowerCase())) candidates.push(file);
    const hash = createHash("sha256").update(await boundedFile(root, file, maxMediaBytes)).digest("hex");
    fingerprints.set(file, hash);
    const group = hashes.get(hash) ?? [];
    group.push(file);
    hashes.set(hash, group);
  }
  return { candidates, fingerprints, duplicates: [...hashes.values()].filter(group => group.length > 1) };
}
