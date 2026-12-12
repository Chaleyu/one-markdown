import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

// Exercise the production pure path functions using Windows path semantics.
// No simulated filesystem or desktop behavior is inferred from this check.
const folder = await mkdtemp(path.join(tmpdir(), "one-markdown-paths-"));
try {
  const outfile = path.join(folder, "links.cjs");
  await build({
    entryPoints: ["src/document/local-links.ts"],
    platform: "node", bundle: true, outfile,
    alias: { "node:path": "node:path/win32" }
  });
  const { inside, localLinks, localTarget, linkPath } = createRequire(import.meta.url)(outfile);
  const root = "C:\\Docs";
  const document = root + "\\notes\\chapter.md";
  const target = root + "\\img\\示例 (1).png";
  const href = linkPath(document, target);
  assert.equal(href, "../img/%E7%A4%BA%E4%BE%8B%20%281%29.png");
  const resolve = url => localTarget(document, root, localLinks("![x](" + url + ")")[0]);
  assert.equal(resolve(href), target);
  assert.equal(resolve("/img/test.png"), root + "\\img\\test.png");
  assert.equal(resolve("../../private.png"), undefined);
  assert.equal(resolve("..%5C..%5Cprivate.png"), undefined);
  assert.equal(inside(root, "c:\\docs\\chapter.md"), true);
  assert.equal(inside(root, "C:\\Docs2\\chapter.md"), false);
  assert.equal(inside(root, "D:\\Docs\\chapter.md"), false);
  assert.throws(() => linkPath(document, "D:\\outside.png"), /same drive/);
  assert.equal(inside("\\\\host\\share", "\\\\host\\other\\image.png"), false);
  console.log("Windows drive, UNC, escaping and relative link checks passed.");
} finally {
  await rm(folder, { force: true, recursive: true });
}
