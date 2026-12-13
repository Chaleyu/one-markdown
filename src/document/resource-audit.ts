import { boundedFile } from "./local-files";
export { boundedFile } from "./local-files";
import { createHash } from "node:crypto";
import { lstat, realpath, stat } from "node:fs/promises";

import { collectImageReferences } from "./image-references";
import { documentAnchors } from "./anchors";
import { inside, localLinks, localTarget, type LocalLink } from "./local-links";
import type { TocHeading } from "./toc";

export const markdownFile = /\.(?:md|markdown|markdn|mdtext|mdtxt|mdwn|mkd|mkdn|mdown|workbook)$/i;
export const maxDocumentBytes = 2 * 1024 * 1024;
export const maxMediaBytes = 16 * 1024 * 1024;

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
  checkCancelled();
  const links = localLinks(source);
  const findings: LinkFinding[] = [];
  const regular = new Map<string, boolean>();
  const paths = new Map<string, Promise<string>>();
  const headings = new Map<string, ReturnType<typeof documentAnchors> | LinkFinding["reason"]>();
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
      let resolved = paths.get(file);
      if (!resolved) {
        resolved = realpath(file);
        paths.set(file, resolved);
      }
      const actual = await resolved;
      if (!inside(root, actual)) {
        findings.push({ link, index, reason: "Outside folder" });
        continue;
      }
      if (link.image && !regular.has(actual)) regular.set(actual, (await stat(actual)).isFile());
      if (link.image && !regular.get(actual)) {
        findings.push({ link, index, reason: "Cannot check" });
      } else if (link.fragment && markdownFile.test(file)) {
        let targets = headings.get(file);
        if (typeof targets === "string") {
          findings.push({ link, index, reason: targets });
          continue;
        }
        if (!targets) {
          const text = file === document ? source : open.get(file) ??
            (await boundedFile(root, file, Math.min(remaining, maxDocumentBytes))).toString("utf8");
          const size = Buffer.byteLength(text);
          if (size > remaining) throw new Error("Heading scan budget exceeded");
          remaining -= size;
          targets = documentAnchors(text);
          headings.set(file, targets);
        }
        if (!targets.has(link.fragment)) {
          findings.push({ link, index, reason: "Missing heading", headings: targets.targets });
        }
      }
    } catch (error) {
      const missing = ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
      const reason = missing ? "Missing file" : "Cannot check";
      if (!link.image && link.fragment && markdownFile.test(file)) headings.set(file, reason);
      findings.push({ link, index, reason });
    }
  }
  checkCancelled();
  return { links, findings };
}

export async function imageInventory(
  root: string, documents: readonly string[], images: readonly string[],
  open: ReadonlyMap<string, string>, checkCancelled: () => void
) {
  const references = new Set<string>();
  let bytes = 0;
  for (const file of new Set(documents)) {
    checkCancelled();
    const saved = (await boundedFile(root, file, maxDocumentBytes)).toString("utf8");
    // Undo or discarding an unsaved edit may restore a reference from disk.
    const dirty = open.get(file);
    for (const text of dirty === undefined || dirty === saved ? [saved] : [saved, dirty]) {
      checkCancelled();
      bytes += Buffer.byteLength(text);
      if (bytes > 32 * 1024 * 1024) throw new Error("Markdown scan exceeds 32 MiB.");
      await collectImageReferences(file, root, text, references);
    }
  }
  const hashes = new Map<string, string[]>();
  const candidates: string[] = [];
  const fingerprints = new Map<string, string>();
  const sizes = new Map<string, number>();
  let mediaBytes = 0;
  for (const file of new Set(images)) {
    checkCancelled();
    const info = await lstat(file);
    if (!info.isFile() || info.size > maxMediaBytes || !inside(root, await realpath(file))) {
      throw new Error("Cannot safely inspect image: " + file);
    }
    sizes.set(file, info.size);
    mediaBytes += info.size;
    if (mediaBytes > 256 * 1024 * 1024) throw new Error("Image scan exceeds 256 MiB.");
    if (!references.has(file.normalize().toLowerCase())) candidates.push(file);
    const data = await boundedFile(root, file, info.size);
    if (data.length !== info.size) throw new Error("Image changed while scanning: " + file);
    checkCancelled();
    const hash = createHash("sha256").update(data).digest("hex");
    fingerprints.set(file, hash);
    const group = hashes.get(hash);
    if (group) group.push(file);
    else hashes.set(hash, [file]);
  }
  checkCancelled();
  return { candidates, fingerprints, sizes, mediaBytes, duplicates: [...hashes.values()].filter(group => group.length > 1) };
}
