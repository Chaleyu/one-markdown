import { createHash } from "node:crypto";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

import { isSupportedImagePath } from "./image-insertion";
import { inside, linkPath, localLinks, localTarget, replaceDestinations } from "./local-links";
import { boundedFile, maxMediaBytes } from "./resource-audit";

interface ImageCopy {
  readonly from: string;
  readonly to: string;
  readonly data: Buffer;
}

export async function planImages(
  root: string, document: string, source: string, check: () => void
) {
  check();
  const directory = path.join(path.dirname(document), "assets");
  const changes = new Map<number, string>();
  const copies = new Map<string, ImageCopy>();
  const targets = new Map<string, string>();
  if (Buffer.byteLength(source) > 512 * 1024) throw new Error("Image organization limit is 512 KiB.");
  const images = localLinks(source);
  let skipped = 0;
  let bytes = 0;
  if (images.filter(link => link.image).length > 100) {
    throw new Error("Organize up to 100 images in a document of at most 512 KiB.");
  }
  for (const [index, link] of images.entries()) {
    if (!link.image) continue;
    check();
    const file = localTarget(document, root, link);
    if (!file || !isSupportedImagePath(file)) {
      skipped++;
      continue;
    }
    let to = targets.get(file);
    if (!to) {
      const data = await boundedFile(root, file, maxMediaBytes);
      bytes += data.length;
      if (bytes > 64 * 1024 * 1024) throw new Error("Image copies exceed 64 MiB.");
      const hash = createHash("sha256").update(data).digest("hex").slice(0, 20);
      to = path.join(directory, "image-" + hash + path.extname(file).toLowerCase());
      targets.set(file, to);
      if (file !== to) copies.set(to, { from: file, to, data });
    }
    if (file === to) continue;
    changes.set(index, linkPath(document, to) + link.suffix);
  }
  check();
  const edits = replaceDestinations(source, images, changes);
  skipped += changes.size - edits.length;
  const used = new Set(edits.map(edit => edit.newText.split(/[?#]/)[0]));
  return {
    edits, directory, skipped,
    copies: [...copies.values()].filter(copy => used.has(linkPath(document, copy.to)))
  };
}

export async function copyImages(
  plan: Awaited<ReturnType<typeof planImages>>, check: () => void
) {
  check();
  if (!plan.copies.length) return;
  await mkdir(plan.directory, { recursive: true });
  if (path.relative(await realpath(plan.directory), plan.directory)) {
    throw new Error("The assets directory must not be a symbolic link.");
  }
  for (const { to, data } of plan.copies) {
    check();
    try {
      await writeFile(to, data, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!inside(plan.directory, await realpath(to)) ||
          !(await boundedFile(plan.directory, to, maxMediaBytes)).equals(data)) {
        throw new Error("Will not overwrite a different image: " + to);
      }
    }
  }
}
