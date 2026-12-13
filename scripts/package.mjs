import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  stat,
  unlink,
  writeFile
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const outputFile = path.join(
  projectDirectory,
  "dist",
  `${manifest.name}-${manifest.version}.vsix`
);
const require = createRequire(import.meta.url);
const vsceManifest = require.resolve("@vscode/vsce/package.json");
const vsceCli = path.join(path.dirname(vsceManifest), "vsce");

await mkdir(path.dirname(outputFile), { recursive: true });

const result = spawnSync(
  process.execPath,
  [
    vsceCli,
    "package",
    "--no-dependencies",
    "--no-rewrite-relative-links",
    "--allow-missing-repository",
    "--out",
    outputFile
  ],
  {
    cwd: projectDirectory,
    shell: false,
    stdio: "inherit"
  }
);

if (result.error) {
  throw result.error;
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const maxCompressedBytes = 22 * 1024 * 1024;
const packagedBytes = (await stat(outputFile)).size;
if (packagedBytes > maxCompressedBytes) {
  throw new Error(
    `Packaged VSIX is ${(packagedBytes / 1024 / 1024).toFixed(2)} MiB; ` +
    `the budget is ${maxCompressedBytes / 1024 / 1024} MiB.`
  );
}
const digest = createHash("sha256")
  .update(await readFile(outputFile))
  .digest("hex");
const checksumFile = `${outputFile}.sha256`;
await writeFile(
  checksumFile,
  `${digest}  ${path.basename(outputFile)}\n`,
  "utf8"
);

const outputNames = new Set([
  path.basename(outputFile),
  path.basename(checksumFile)
]);
const distDirectory = path.dirname(outputFile);
if (path.resolve(distDirectory) !== path.resolve(projectDirectory, "dist")) {
  throw new Error("Refusing to clean VSIX artifacts outside the project dist directory.");
}
const prefix = `${manifest.name}-`;
const removed = [];
for (const entry of await readdir(distDirectory, { withFileTypes: true })) {
  if (
    !entry.isFile() ||
    !entry.name.startsWith(prefix) ||
    !/\.vsix(?:\.sha256)?$/.test(entry.name) ||
    outputNames.has(entry.name)
  ) {
    continue;
  }
  await unlink(path.join(distDirectory, entry.name));
  removed.push(entry.name);
}
console.log(
  `VSIX budget passed: ${(packagedBytes / 1024 / 1024).toFixed(2)} MiB.`
);
console.log(`VSIX SHA-256: ${digest}`);
console.log(
  removed.length
    ? `Removed ${removed.length} previous VSIX artifact(s): ${removed.join(", ")}`
    : "No previous VSIX artifacts to remove."
);
