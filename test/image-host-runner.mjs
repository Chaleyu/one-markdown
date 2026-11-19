import { spawn, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createIsolatedVSCodeEnvironment
} from "../scripts/compat-lib.mjs";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDirectory, "..");
const acceptanceRoot = path.join(root, ".acceptance", "image");
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const runRoot = path.join(acceptanceRoot, "host-runs", runId);
const profileRoot = process.platform === "win32"
  ? runRoot
  : path.join(os.tmpdir(), `mde-image-${Date.now()}`);
const userDataPath = path.join(profileRoot, "user-data");
const extensionsPath = path.join(profileRoot, "extensions");
const resultPath = path.join(runRoot, "result.json");
const readyPath = path.join(runRoot, "harness-ready.json");
const logPath = path.join(runRoot, "extension-host.log");
const suiteOutput = path.join(acceptanceRoot, "out", "image-service.host.test.cjs");

await mkdir(runRoot, { recursive: true });
await mkdir(userDataPath, { recursive: true });
await mkdir(extensionsPath, { recursive: true });
await mkdir(path.dirname(suiteOutput), { recursive: true });

const esbuild = process.platform === "win32"
  ? path.join(root, "node_modules", "esbuild", "bin", "esbuild")
  : path.join(root, "node_modules", ".bin", "esbuild");
const build = spawnSync(esbuild, [
  path.join(root, "test", "image-service.host.test.ts"),
  "--bundle",
  "--platform=node",
  "--format=cjs",
  "--target=node22",
  "--external:vscode",
  `--outfile=${suiteOutput}`
], {
  cwd: root,
  encoding: "utf8",
  windowsHide: true
});
if (build.status !== 0) {
  throw new Error(`Could not build image host test:\n${build.stderr}`);
}

const codeCommand = process.platform === "win32"
  ? spawnSync("where.exe", ["code"], {
    encoding: "utf8",
    windowsHide: true
  }).stdout?.split(/\r?\n/).map(item => item.trim()).find(Boolean)
  : process.platform === "darwin"
    ? "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
    : "code";
if (!codeCommand) {
  throw new Error("Could not locate the VS Code CLI.");
}
const codeExecutable = process.platform === "win32"
  ? path.resolve(
    path.dirname(`${path.extname(codeCommand) ? codeCommand : `${codeCommand}.cmd`}`),
    "..",
    "Code.exe"
  )
  : process.platform === "darwin"
    ? "/Applications/Visual Studio Code.app/Contents/MacOS/Code"
    : codeCommand;

const args = [
  `--extensionDevelopmentPath=${path.join(root, "test", "compat", "harness")}`,
  `--extensionTestsPath=${suiteOutput}`,
  `--user-data-dir=${userDataPath}`,
  `--extensions-dir=${extensionsPath}`,
  "--disable-updates",
  "--disable-telemetry",
  "--skip-welcome",
  "--skip-release-notes",
  "--no-cached-data",
  "--disable-gpu",
  ...(process.platform === "darwin" ? ["--no-sandbox"] : [])
];
const isolated = createIsolatedVSCodeEnvironment(process.env, {
  ONE_MARKDOWN_IMAGE_RESULT: resultPath,
  ONE_MARKDOWN_COMPAT_READY_PATH: readyPath,
  ONE_MARKDOWN_REPO_ROOT: root
});
if (process.platform !== "win32") {
  delete isolated.environment.ELECTRON_RUN_AS_NODE;
}
await writeFile(
  logPath,
  `$ Code.exe ${args.map(item => JSON.stringify(item)).join(" ")}\n`,
  "utf8"
);

const exit = await new Promise((resolve, reject) => {
  const child = spawn(codeExecutable, args, {
    cwd: root,
    env: isolated.environment,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"]
  });
  const append = chunk => {
    // Logs stay under the isolated acceptance directory.
    appendFileSync(logPath, chunk);
  };
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  const timer = setTimeout(() => {
    child.kill();
  }, 90_000);
  child.on("error", error => {
    clearTimeout(timer);
    reject(error);
  });
  child.on("close", (code, signal) => {
    clearTimeout(timer);
    resolve({ code, signal });
  });
});

const result = JSON.parse(await readFile(resultPath, "utf8"));
const report = {
  runRoot,
  codeExecutable,
  args,
  removedInheritedEnvironmentKeys: isolated.removedKeys,
  exit,
  ready: await fileExists(readyPath),
  result
};
await writeFile(
  path.join(acceptanceRoot, "latest-host-run.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8"
);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (exit.code !== 0 || result.error) {
  process.exitCode = 1;
}

async function fileExists(filePath) {
  try {
    await readFile(filePath);
    return true;
  } catch {
    return false;
  }
}
