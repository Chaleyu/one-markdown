import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "performance",
  `list-editing-${Date.now()}`
);
const output = path.join(runDirectory, "list-editing.test.cjs");
await mkdir(runDirectory, { recursive: true });
await build({
  absWorkingDir: projectDirectory,
  bundle: true,
  entryPoints: ["test/list-editing.test.ts"],
  format: "cjs",
  logLevel: "info",
  outfile: output,
  platform: "node",
  sourcemap: true,
  target: "es2022"
});
const result = spawnSync(
  process.execPath,
  ["--test", output],
  {
    cwd: projectDirectory,
    encoding: "utf8"
  }
);
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.stdout.write(`\nisolated_output=${runDirectory}\n`);
process.exitCode = result.status ?? 1;
