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
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const runDirectory = path.join(
  projectDirectory,
  ".acceptance",
  "writing-host",
  runId
);
const userDataPath = path.join(runDirectory, "user-data");
const extensionsPath = path.join(runDirectory, "extensions");
const workspacePath = path.join(runDirectory, "workspace");
const resultPath = path.join(runDirectory, "result.json");
const readyPath = path.join(runDirectory, "ready.json");
const logPath = path.join(runDirectory, "host.log");
const listRuntimePath = path.join(runDirectory, "list-editing-host.cjs");
const tableRuntimePath = path.join(runDirectory, "table-editing-core.cjs");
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
  "writing",
  "harness"
);
const suitePath = path.join(
  projectDirectory,
  "test",
  "writing",
  "vscode-suite.cjs"
);

for (const directory of [
  userDataPath,
  extensionsPath,
  workspacePath
]) {
  await mkdir(directory, { recursive: true });
}
const esbuild = path.join(
  projectDirectory,
  "node_modules",
  "esbuild",
  "bin",
  "esbuild"
);
const listBuild = spawnSync(process.execPath, [
  esbuild,
  path.join(projectDirectory, "src", "extension", "list-editing-host.ts"),
  "--bundle",
  "--platform=node",
  "--format=cjs",
  "--target=node22",
  "--external:vscode",
  `--outfile=${listRuntimePath}`
], {
  cwd: projectDirectory,
  encoding: "utf8",
  windowsHide: true
});
if (listBuild.status !== 0) {
  throw new Error(`Could not build list host measurement:\n${listBuild.stderr}`);
}
const tableBuild = spawnSync(process.execPath, [
  esbuild,
  path.join(projectDirectory, "src", "document", "table-editing.ts"),
  "--bundle",
  "--platform=node",
  "--format=cjs",
  "--target=node22",
  `--outfile=${tableRuntimePath}`
], {
  cwd: projectDirectory,
  encoding: "utf8",
  windowsHide: true
});
if (tableBuild.status !== 0) {
  throw new Error(
    `Could not build table context measurement:\n${tableBuild.stderr}`
  );
}
await writeFile(
  path.join(workspacePath, ".vscode", "settings.json"),
  "{}\n",
  "utf8"
).catch(async () => {
  await mkdir(path.join(workspacePath, ".vscode"), { recursive: true });
  await writeFile(
    path.join(workspacePath, ".vscode", "settings.json"),
    "{}\n",
    "utf8"
  );
});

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
    ONE_MARKDOWN_WRITING_RESULT: resultPath,
    ONE_MARKDOWN_WRITING_READY_PATH: readyPath,
    ONE_MARKDOWN_WRITING_WORKSPACE: workspacePath,
    ONE_MARKDOWN_LIST_RUNTIME: listRuntimePath,
    ONE_MARKDOWN_TABLE_RUNTIME: tableRuntimePath
  },
  120_000
);
const result = JSON.parse(await readFile(resultPath, "utf8"));
const report = {
  runDirectory,
  userDataPath,
  extensionsPath,
  workspacePath,
  process: child,
  removedInheritedEnvironmentKeys: isolated.removedKeys,
  ready: await fileExists(readyPath),
  result
};
await mkdir(path.join(projectDirectory, ".acceptance", "writing-host"), {
  recursive: true
});
await writeFile(
  path.join(projectDirectory, ".acceptance", "writing-host", "latest.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8"
);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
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
      reject(new Error(`Writing host timed out.\n${stdout}\n${stderr}`));
    }, timeout);
    child.on("error", reject);
    child.on("exit", (status, signal) => {
      clearTimeout(timeoutHandle);
      resolve({ status, signal, stdout, stderr });
    });
  });
}

async function fileExists(filePath) {
  try {
    await readFile(filePath);
    return true;
  } catch {
    return false;
  }
}
