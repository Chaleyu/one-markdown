import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createIsolatedVSCodeEnvironment
} from "./compat-lib.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const acceptanceRoot = path.join(
  projectDirectory,
  ".acceptance",
  "link-workflow"
);
const runDirectory = path.join(acceptanceRoot, runId);
const userDataPath = path.join(runDirectory, "user-data");
const extensionsPath = path.join(runDirectory, "extensions");
const workspacePath = path.join(runDirectory, "fixtures");
const resultPath = path.join(runDirectory, "result.json");
const logPath = path.join(runDirectory, "extension-host.log");
const fixtureSource = path.join(
  projectDirectory,
  "test",
  "link-workflow",
  "fixtures"
);
const harnessPath = path.join(
  projectDirectory,
  "test",
  "link-workflow",
  "harness"
);
const suitePath = path.join(
  projectDirectory,
  "test",
  "link-workflow",
  "vscode-suite.cjs"
);
const vsixPath = path.join(
  projectDirectory,
  "dist",
  "one-markdown-0.0.2.vsix"
);

for (const directory of [userDataPath, extensionsPath, workspacePath]) {
  await mkdir(directory, { recursive: true });
}
for (const file of ["index.md", "target.md", "other.md", "completion.md"]) {
  await copyFile(path.join(fixtureSource, file), path.join(workspacePath, file));
}
const codeCommand = resolveCodeCommand();
const codeExecutable = path.resolve(
  path.dirname(codeCommand),
  "..",
  "Code.exe"
);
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
  throw new Error(`Installing ${vsixPath} failed:\n${install.stderr}`);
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
  "--disable-gpu"
];
await writeFile(logPath, [
  `$ Code.exe ${args.map(value => JSON.stringify(value)).join(" ")}`,
  `install=${install.stdout.trim()}`
].join("\n") + "\n");

const exit = await runProcess(
  codeExecutable,
  args,
  {
    ...isolated.environment,
    ONE_MARKDOWN_LINK_WORKSPACE: workspacePath,
    ONE_MARKDOWN_LINK_RESULT: resultPath
  },
  120_000
);
const result = JSON.parse(await readFile(resultPath, "utf8"));
const vsix = await readFile(vsixPath);
const report = {
  schemaVersion: 1,
  runDirectory,
  vsix: {
    path: vsixPath,
    bytes: vsix.byteLength,
    sha256: createHash("sha256").update(vsix).digest("hex").toUpperCase()
  },
  isolated: {
    workspaceTrustDisabled: args.some(value =>
      String(value).startsWith("--disable-workspace-trust")
    ),
    inheritedEnvironmentKeysRemoved: isolated.removedKeys
  },
  exit,
  result
};
await writeFile(
  path.join(acceptanceRoot, "latest.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8"
);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (
  exit.code !== 0 ||
  result.workspaceTrusted !== true ||
  result.extensionVersion !== "0.0.2" ||
  result.success !== true
) {
  process.exitCode = 1;
}

function resolveCodeCommand() {
  if (process.env.VSCODE_EXECUTABLE) {
    return path.resolve(process.env.VSCODE_EXECUTABLE);
  }
  const located = spawnSync("where.exe", ["code"], {
    encoding: "utf8",
    windowsHide: true
  });
  const command = located.stdout
    ?.split(/\r?\n/)
    .map(value => value.trim())
    .find(Boolean);
  if (!command) {
    throw new Error("Could not resolve code.cmd; set VSCODE_EXECUTABLE.");
  }
  return path.extname(command) === "" ? `${command}.cmd` : command;
}

function runProcess(file, args, env, timeout) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const append = chunk => appendFileSync(logPath, chunk);
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    const timer = setTimeout(() => child.kill(), timeout);
    child.on("error", error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}
