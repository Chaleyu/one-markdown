import { createHash } from "node:crypto";
import { mkdir, realpath, open, lstat, unlink } from "node:fs/promises";
import { smallerPng } from "./png";
import path from "node:path";

import { isSupportedImagePath } from "./image-insertion";
import { inside, linkPath, localLinks, localTarget, replaceDestinations } from "./local-links";
import { boundedFile, maxMediaBytes } from "./resource-audit";

interface ImageCopy {
  readonly from: string;
  readonly to: string;
  readonly data: Buffer;
}

export const validImagePrefix = /^[\p{L}\p{N}_-]{1,48}$/u;

export async function planImages(
  root: string, document: string, source: string, check: () => void, prefix?: string, compress = false, folder = "assets"
) {
  check();
  if (prefix !== undefined && !validImagePrefix.test(prefix)) throw new Error("Invalid image prefix.");
  const names = new Map<string, string>();
  if (!validImagePrefix.test(folder) || !inside(root,document)) throw new Error("Invalid image directory.");
  const directory = path.join(path.dirname(document), folder);
  const changes = new Map<number, string>();
  const copies = new Map<string, ImageCopy>();
  const targets = new Map<string, string>();
  const paths = new Map<string, string>();
  if (Buffer.byteLength(source) > 512 * 1024) throw new Error("Image organization limit is 512 KiB.");
  const images = localLinks(source);
  let skipped = 0;
  let bytes = 0;
  let imageCount = 0;
  for (const link of images) {
    if (!link.image || ++imageCount <= 100) continue;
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
      let data = await boundedFile(root, file, maxMediaBytes);
      bytes += data.length;
      if (bytes > 64 * 1024 * 1024) throw new Error("Image copies exceed 64 MiB.");
      if (compress && /\.png$/i.test(file)) data = await smallerPng(data);
      const hash = createHash("sha256").update(data).digest("hex").slice(0, 20);
      const ext = path.extname(file).toLowerCase();
      const key = hash + ext;
      const name = prefix ? prefix + "-" + String(names.size + 1).padStart(3, "0") + ext : "image-" + key;
      to = names.get(key) ?? path.join(directory, name);
      names.set(key, to);
      targets.set(file, to);
      if (file !== to) copies.set(to, { from: file, to, data });
    }
    if (file === to) continue;
    let href = paths.get(to);
    if (!href) {
      href = linkPath(document, to);
      paths.set(to, href);
    }
    changes.set(index, href + link.suffix);
  }
  check();
  const edits = replaceDestinations(source, images, changes);
  skipped += changes.size - edits.length;
  const used = new Set<string>();
  for (const { newText } of edits) {
    const suffix = newText.search(/[?#]/);
    used.add(suffix === -1 ? newText : newText.slice(0, suffix));
  }
  return {
    edits, directory, skipped,
    copies: [...copies.values()].filter(copy => used.has(paths.get(copy.to)!))
  };
}

export async function copyImages(
  plan: Awaited<ReturnType<typeof planImages>>, check: () => void, apply?: () => Promise<void>
) {
  check();
  if (!plan.copies.length) return apply?.();
  await mkdir(plan.directory, { recursive: true });
  if (path.relative(await realpath(plan.directory), plan.directory)) {
    throw new Error("The assets directory must not be a symbolic link.");
  }
  const pending: ImageCopy[] = [];
  for (const copy of plan.copies) {
    check();
    const { to, data } = copy;
    const stat = await lstat(to).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return undefined;
    });
    if (!stat) pending.push(copy);
    else if (!stat.isFile() || !inside(plan.directory, await realpath(to)) ||
        !(await boundedFile(plan.directory, to, maxMediaBytes)).equals(data)) {
      throw new Error("Will not overwrite a different image: " + to);
    }
  }
  const created: Array<ImageCopy & { ino: number; dev: number }> = [];
  try {
    for (const copy of pending) {
      check();
      const handle = await open(copy.to, "wx");
      try {
        const { ino, dev } = await handle.stat();
        created.push({ ...copy, ino, dev });
        await handle.writeFile(copy.data);
      } finally {
        await handle.close();
      }
    }
    check();
    await apply?.();
  } catch (error) {
    // Never remove a reused file or a file another writer replaced or edited.
    for (const { to, data, ino, dev } of created.reverse()) {
      try {
        const stat = await lstat(to);
        if (stat.isFile() && stat.dev === dev && stat.ino === ino &&
            await realpath(plan.directory) === plan.directory &&
            (await boundedFile(plan.directory, to, maxMediaBytes)).equals(data)) await unlink(to);
      } catch (cleanup) {
        console.warn("Image cleanup skipped", cleanup);
      }
    }
    throw error;
  }
}
