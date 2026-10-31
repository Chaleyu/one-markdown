import { mkdir, readFile, stat } from "node:fs/promises";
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

const maxCompressedBytes = 30 * 1024 * 1024;
const packagedBytes = (await stat(outputFile)).size;
if (packagedBytes > maxCompressedBytes) {
  throw new Error(
    `Packaged VSIX is ${(packagedBytes / 1024 / 1024).toFixed(2)} MiB; ` +
    `the budget is ${maxCompressedBytes / 1024 / 1024} MiB.`
  );
}
console.log(
  `VSIX budget passed: ${(packagedBytes / 1024 / 1024).toFixed(2)} MiB.`
);
