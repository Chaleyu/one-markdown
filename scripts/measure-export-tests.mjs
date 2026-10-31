import { spawnSync } from "node:child_process";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "performance",
  `export-tests-${Date.now()}`
);
const packageDirectory = path.join(runDirectory, "package");
const outputDirectory = path.join(packageDirectory, "out");
const hostTest = path.join(runDirectory, "export-host.test.cjs");
const pdfTest = path.join(runDirectory, "export-pdf.test.cjs");
await mkdir(outputDirectory, { recursive: true });
await cp(
  path.join(projectDirectory, "assets"),
  path.join(packageDirectory, "assets"),
  { recursive: true }
);
await build({
  absWorkingDir: projectDirectory,
  bundle: true,
  entryPoints: ["src/typst/pdf-worker.ts"],
  format: "cjs",
  logLevel: "info",
  outfile: path.join(outputDirectory, "export-worker.cjs"),
  platform: "node",
  sourcemap: true,
  target: "es2022"
});
await Promise.all([
  build({
    absWorkingDir: projectDirectory,
    bundle: true,
    entryPoints: ["test/export-pdf.test.ts"],
    format: "cjs",
    logLevel: "info",
    outfile: pdfTest,
    platform: "node",
    sourcemap: true,
    target: "es2022"
  }),
  build({
    absWorkingDir: projectDirectory,
    bundle: true,
    entryPoints: ["test/export-host.test.ts"],
    format: "cjs",
    logLevel: "info",
    outfile: hostTest,
    platform: "node",
    sourcemap: true,
    target: "es2022",
    plugins: [{
      name: "vscode-export-mock",
      setup(context) {
        context.onResolve({ filter: /^vscode$/ }, () => ({
          path: path.join(
            projectDirectory,
            "test",
            "support",
            "vscode-export-mock.ts"
          )
        }));
      }
    }]
  })
]);

for (const output of [hostTest, pdfTest]) {
  const result = spawnSync(
    process.execPath,
    ["--test", output],
    {
      cwd: packageDirectory,
      encoding: "utf8"
    }
  );
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status !== 0) {
    process.stdout.write(`\nisolated_output=${runDirectory}\n`);
    process.exit(result.status ?? 1);
  }
}
process.stdout.write(`\nisolated_output=${runDirectory}\n`);
