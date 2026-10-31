import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createIsolatedVSCodeEnvironment } from "./compat-lib.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const candidatePath = path.join(
  projectDirectory,
  "dist",
  "one-markdown-0.0.2.vsix"
);
const expectedSha256 =
  "943E5F68DA6ACF0F4B3B8E06421330104772B38F7CA3A1168B7B701427EF6B7D";
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "source-sync",
  runId
);
const userDataPath = path.join(runDirectory, "user-data");
const extensionsPath = path.join(runDirectory, "extensions");
const workspacePath = path.join(runDirectory, "workspace");
const resultPath = path.join(runDirectory, "result.json");
const readyPath = path.join(runDirectory, "ready.json");
const logPath = path.join(runDirectory, "extension-host.log");
const harnessPath = path.join(
  projectDirectory,
  "test",
  "source-sync",
  "harness"
);
const suitePath = path.join(
  projectDirectory,
  "test",
  "source-sync",
  "vscode-suite.cjs"
);

const candidateBytes = await readFile(candidatePath);
const actualSha256 = createHash("sha256")
  .update(candidateBytes)
  .digest("hex")
  .toUpperCase();
if (actualSha256 !== expectedSha256) {
  throw new Error(
    `Fixed candidate hash mismatch: expected ${expectedSha256}, found ${actualSha256}.`
  );
}

await mkdir(userDataPath, { recursive: true });
await mkdir(extensionsPath, { recursive: true });
await mkdir(workspacePath, { recursive: true });

const codeCommand = path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "bin", "code.cmd");
const codeExecutable = path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "Code.exe");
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
    candidatePath,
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
  throw new Error(`VSIX install failed:\n${install.stderr}`);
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
  `install=${install.stdout.trim()}`,
  `candidateSha256=${actualSha256}`
].join("\n") + "\n");

const processResult = await runProcess(
  codeExecutable,
  args,
  {
    ...isolated.environment,
    ONE_MARKDOWN_SOURCE_SYNC_RESULT: resultPath,
    ONE_MARKDOWN_SOURCE_SYNC_READY: readyPath,
    ONE_MARKDOWN_SOURCE_SYNC_WORKSPACE: workspacePath
  },
  120_000
);
const result = JSON.parse(await readFile(resultPath, "utf8"));
const report = {
  runDirectory,
  candidatePath,
  candidateBytes: candidateBytes.byteLength,
  candidateSha256: actualSha256,
  codeExecutable,
  args,
  removedInheritedEnvironmentKeys: isolated.removedKeys,
  process: processResult,
  promptObservation: {
    trustPromptObserved: /Do you trust the authors of the files/i.test(
      `${processResult.stdout}\n${processResult.stderr}`
    ),
    saveConflictPromptObserved:
      /file has been modified on disk|conflict/i.test(processResult.stderr),
    promptActionTaken: false
  },
  ready: await exists(readyPath),
  result
};
await writeFile(
  path.join(runDirectory, "report.json"),
  `${JSON.stringify(report, null, 2)}\n`
);
await writeFile(
  path.join(projectDirectory, ".acceptance", "source-sync", "latest.json"),
  `${JSON.stringify(report, null, 2)}\n`
);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (processResult.status !== 0 || !result.success) {
  process.exitCode = 1;
}

function runProcess(file, args, env, timeoutMilliseconds) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const append = target => chunk => {
      target += chunk.toString();
      return target;
    };
    child.stdout.on("data", chunk => {
      stdout = append(stdout)(chunk);
    });
    child.stderr.on("data", chunk => {
      stderr = append(stderr)(chunk);
    });
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMilliseconds);
    child.on("error", error => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (status, signal) => {
      clearTimeout(timeout);
      resolve({ status, signal, timedOut, stdout, stderr });
    });
  });
}

async function exists(filePath) {
  try {
    await readFile(filePath);
    return true;
  } catch {
    return false;
  }
}
