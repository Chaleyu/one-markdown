import { spawnSync } from "node:child_process";
import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "performance",
  `package-${Date.now()}`
);
const stageDirectory = path.join(runDirectory, "stage");
const outputDirectory = path.join(stageDirectory, "out");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const vsixPath = path.join(
  runDirectory,
  `${manifest.name}-${manifest.version}.vsix`
);
const extractedDirectory = path.join(runDirectory, "extracted");
const extensionDirectory = path.join(extractedDirectory, "extension");

await mkdir(outputDirectory, { recursive: true });
await mkdir(extractedDirectory, { recursive: true });

const shared = {
  absWorkingDir: projectDirectory,
  bundle: true,
  format: "cjs",
  logLevel: "info",
  platform: "node",
  sourcemap: true,
  target: "es2022"
};

await Promise.all([
  build({
    ...shared,
    entryPoints: ["src/extension.ts"],
    external: ["vscode"],
    outfile: path.join(outputDirectory, "extension.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["src/integration/export-host.ts"],
    external: ["vscode"],
    outfile: path.join(outputDirectory, "export-host.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["src/typst/pdf-worker.ts"],
    outfile: path.join(outputDirectory, "export-worker.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["src/block-editor/main.ts"],
    format: "iife",
    platform: "browser",
    outfile: path.join(outputDirectory, "block-editor.js")
  }),
  build({
    ...shared,
    entryPoints: ["src/webview/preview.ts"],
    format: "iife",
    platform: "browser",
    outfile: path.join(outputDirectory, "preview.js")
  })
]);

for (const file of [
  ".vscodeignore",
  "LICENSE",
  "README.md",
  "THIRD_PARTY_NOTICES.md",
  "package.json"
]) {
  await cp(
    path.join(projectDirectory, file),
    path.join(stageDirectory, file)
  );
}
await cp(
  path.join(projectDirectory, "assets"),
  path.join(stageDirectory, "assets"),
  { recursive: true }
);
await cp(
  path.join(projectDirectory, "media"),
  path.join(stageDirectory, "media"),
  { recursive: true }
);

const vsceManifest = require.resolve("@vscode/vsce/package.json");
const vsceCli = path.join(path.dirname(vsceManifest), "vsce");
const packageRun = spawnSync(
  process.execPath,
  [
    vsceCli,
    "package",
    "--no-dependencies",
    "--allow-missing-repository",
    "--out",
    vsixPath
  ],
  {
    cwd: stageDirectory,
    encoding: "utf8"
  }
);
process.stdout.write(packageRun.stdout);
process.stderr.write(packageRun.stderr);
if (packageRun.status !== 0) {
  process.exit(packageRun.status ?? 1);
}

const extractRun = spawnSync(
  "tar",
  ["-xf", vsixPath, "-C", extractedDirectory],
  {
    encoding: "utf8"
  }
);
process.stdout.write(extractRun.stdout);
process.stderr.write(extractRun.stderr);
if (extractRun.status !== 0) {
  process.exit(extractRun.status ?? 1);
}

const runtimeRun = spawnSync(
  process.execPath,
  [
    path.join(scriptDirectory, "measure-packaged-runtime.mjs"),
    extensionDirectory
  ],
  {
    cwd: projectDirectory,
    encoding: "utf8"
  }
);
process.stdout.write(runtimeRun.stdout);
process.stderr.write(runtimeRun.stderr);

const vsix = await stat(vsixPath);
const evidence = {
  generatedAt: new Date().toISOString(),
  runDirectory,
  vsix: {
    path: vsixPath,
    bytes: vsix.size,
    within30MiB: vsix.size <= 30 * 1024 * 1024
  },
  extractedExtension: extensionDirectory,
  packagedRuntimePassed: runtimeRun.status === 0,
  workerPresent: await exists(
    path.join(extensionDirectory, "out", "export-worker.cjs")
  ),
  hostPresent: await exists(
    path.join(extensionDirectory, "out", "export-host.cjs")
  )
};
await writeFile(
  path.join(runDirectory, "evidence.json"),
  `${JSON.stringify(evidence, null, 2)}\n`
);
console.log(JSON.stringify(evidence, null, 2));
process.exitCode = runtimeRun.status ?? 1;

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}
