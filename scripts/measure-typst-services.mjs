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
  `typst-services-${Date.now()}`
);
const mockPath = path.join(
  projectDirectory,
  "test",
  "support",
  "vscode-mock.ts"
);

await mkdir(runDirectory, { recursive: true });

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
    entryPoints: ["test/typst-formula-edit.test.ts"],
    outfile: path.join(runDirectory, "typst-formula-edit.test.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["test/typst-input-session.test.ts"],
    outfile: path.join(runDirectory, "typst-input-session.test.cjs")
  }),
  build({
    ...shared,
    entryPoints: ["test/typst-formula-service.test.ts"],
    outfile: path.join(runDirectory, "typst-formula-service.test.cjs"),
    plugins: [{
      name: "vscode-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: mockPath
        }));
      }
    }]
  })
]);

const result = spawnSync(
  process.execPath,
  [
    "--test",
    path.join(runDirectory, "typst-formula-edit.test.cjs"),
    path.join(runDirectory, "typst-input-session.test.cjs"),
    path.join(runDirectory, "typst-formula-service.test.cjs")
  ],
  {
    cwd: projectDirectory,
    encoding: "utf8"
  }
);
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.stdout.write(`\nisolated_output=${runDirectory}\n`);
process.exitCode = result.status ?? 1;
