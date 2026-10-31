import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createIsolatedVSCodeEnvironment } from "./compat-lib.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "formatting-host"
);
const userDataPath = path.join(runDirectory, "user-data");
const extensionsPath = path.join(runDirectory, "extensions");
const workspacePath = path.join(runDirectory, "workspace");
const resultPath = path.join(runDirectory, "result.json");
const readyPath = path.join(runDirectory, "ready.json");
const logPath = path.join(runDirectory, "host.log");
const vsixPath = path.join(
  projectDirectory,
  "dist",
  `${manifest.name}-${manifest.version}.vsix`
);
const codeCommand = path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "bin", "code.cmd");
const codeExecutable = path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "Code.exe");
const harnessPath = path.join(
  projectDirectory,
  "test",
  "formatting",
  "harness"
);
const suitePath = path.join(
  projectDirectory,
  "test",
  "formatting",
  "vscode-suite.cjs"
);

await mkdir(workspacePath, { recursive: true });
const isolated = createIsolatedVSCodeEnvironment(process.env);
const install = spawnSync(
  process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
  [
    "/d",
    "/s",
    "/c",
    "call",
    codeCommand,
    `--user-data-dir=${userDataPath}`,
    `--extensions-dir=${extensionsPath}`,
    "--disable-updates",
    "--disable-telemetry",
    "--install-extension",
    vsixPath,
    "--force"
  ],
  {
    encoding: "utf8",
    env: isolated.environment,
    timeout: 120_000,
    windowsHide: true
  }
);
if (install.status !== 0) {
  throw new Error(`Extension install failed: ${install.stderr}`);
}

const args = [
  `--extensionDevelopmentPath=${harnessPath}`,
  `--extensionTestsPath=${suitePath}`,
  `--user-data-dir=${userDataPath}`,
  `--extensions-dir=${extensionsPath}`,
  "--disable-updates",
  "--disable-telemetry",
  "--skip-welcome",
  "--skip-release-notes",
  "--no-cached-data",
  "--disable-gpu",
  workspacePath
];
await writeFile(logPath, [
  `$ Code.exe ${args.map(value => JSON.stringify(value)).join(" ")}`,
  `install=${install.stdout.trim()}`
].join("\n") + "\n");

const child = await runProcess(
  codeExecutable,
  args,
  {
    ...isolated.environment,
    ONE_MARKDOWN_FORMATTING_RESULT: resultPath,
    ONE_MARKDOWN_FORMATTING_READY_PATH: readyPath,
    ONE_MARKDOWN_FORMATTING_WORKSPACE: workspacePath
  },
  120_000
);
const result = JSON.parse(await readFile(resultPath, "utf8"));
console.log(JSON.stringify({
  runDirectory,
  userDataPath,
  extensionsPath,
  workspacePath,
  process: child,
  result
}, null, 2));
if (!result.success || child.status !== 0) {
  process.exitCode = 1;
}

function runProcess(file, args, env, timeout) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => {
      stdout += chunk;
    });
    child.stderr.on("data", chunk => {
      stderr += chunk;
    });
    const timeoutHandle = setTimeout(() => {
      child.kill();
      reject(new Error(`Formatting host timed out.\n${stdout}\n${stderr}`));
    }, timeout);
    child.on("error", reject);
    child.on("exit", (status, signal) => {
      clearTimeout(timeoutHandle);
      resolve({ status, signal, stdout, stderr });
    });
  });
}
