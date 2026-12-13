import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import os from "node:os";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createIsolatedVSCodeEnvironment } from "./compat-lib.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const activationProbeMode = process.argv.includes("--activation-probe");
if (activationProbeMode) {
  const report = await runActivationProbeProfiles();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.success) {
    process.exitCode = 1;
  }
} else {
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const runDirectory = path.join(projectDirectory, ".acceptance", "writing-host", runId);
const profileDirectory = process.platform === "win32"
  ? runDirectory
  : path.join(os.tmpdir(), `mde-writing-${Date.now()}`);
const userDataPath = path.join(profileDirectory, "user-data");
const extensionsPath = path.join(profileDirectory, "extensions");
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
const codeCommand = process.platform === "win32"
  ? path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "bin", "code.cmd")
  : process.platform === "darwin"
    ? "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
    : "code";
const codeExecutable = process.platform === "win32"
  ? path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "Code.exe")
  : process.platform === "darwin"
    ? "/Applications/Visual Studio Code.app/Contents/MacOS/Code"
    : codeCommand;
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
  ".bin",
  process.platform === "win32" ? "esbuild.cmd" : "esbuild"
);
const listBuild = spawnSync(esbuild, [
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
const tableBuild = spawnSync(esbuild, [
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
if (process.platform !== "win32") {
  delete isolated.environment.ELECTRON_RUN_AS_NODE;
}
const installArgs = [
  `--user-data-dir=${userDataPath}`,
  `--extensions-dir=${extensionsPath}`,
  "--disable-updates",
  "--disable-telemetry",
  "--install-extension",
  vsixPath,
  "--force"
];
const install = process.platform === "win32"
  ? spawnSync(
    process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
    ["/d", "/s", "/c", "call", codeCommand, ...installArgs],
    {
      encoding: "utf8",
      env: isolated.environment,
      timeout: 120_000,
      windowsHide: true
    }
  )
  : spawnSync(codeCommand, installArgs, {
    encoding: "utf8",
    env: isolated.environment,
    timeout: 120_000,
    windowsHide: true
  });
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
  ...(process.platform === "darwin" ? ["--no-sandbox"] : []),
  workspacePath
];
await writeFile(logPath, [
  `$ ${path.basename(codeExecutable)} ${args.map(value => JSON.stringify(value)).join(" ")}`,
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
}

async function runActivationProbeProfiles() {
  const expectedVersion = argumentValue("--candidate-version=") ??
    manifest.version;
  const expectedSha256 = argumentValue("--candidate-sha256=")?.toUpperCase();
  if (!expectedSha256) {
    throw new Error(
      "Activation probe requires --candidate-sha256=<fixed-vsix-sha256>."
    );
  }
  if (expectedVersion !== manifest.version) {
    throw new Error(
      `Activation probe version ${expectedVersion} does not match ` +
      `manifest version ${manifest.version}.`
    );
  }
  const profileCount = 3;
  const runId = `activation-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const runDirectory = path.join(
    projectDirectory,
    ".acceptance",
    "writing-host",
    runId
  );
  const vsixPath = path.join(
    projectDirectory,
    "dist",
    `${manifest.name}-${manifest.version}.vsix`
  );
  const codeCommand = process.platform === "win32"
    ? path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "bin", "code.cmd")
    : process.platform === "darwin"
      ? "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
      : "code";
  const codeExecutable = process.platform === "win32"
    ? path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "Code.exe")
    : process.platform === "darwin"
      ? "/Applications/Visual Studio Code.app/Contents/MacOS/Code"
      : codeCommand;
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
    "activation-probe.cjs"
  );
  const candidateBytes = await readFile(vsixPath);
  const candidateSha256 = createHash("sha256")
    .update(candidateBytes)
    .digest("hex")
    .toUpperCase();
  if (candidateSha256 !== expectedSha256) {
    throw new Error(
      `Activation probe expected ${expectedVersion} SHA ${expectedSha256}, ` +
      `received ${candidateSha256}.`
    );
  }

  await mkdir(runDirectory, { recursive: true });
  const profiles = [];
  for (let index = 1; index <= profileCount; index += 1) {
    const profileDirectory = path.join(runDirectory, `profile-${index}`);
    const profileRoot = process.platform === "win32"
      ? profileDirectory
      : path.join(os.tmpdir(), `mde-activation-${Date.now()}-${index}`);
    const userDataPath = path.join(profileRoot, "user-data");
    const extensionsPath = path.join(profileRoot, "extensions");
    const workspacePath = path.join(profileDirectory, "workspace");
    const resultPath = path.join(profileDirectory, "result.json");
    const readyPath = path.join(profileDirectory, "ready.json");
    const logPath = path.join(profileDirectory, "host.log");
    for (const directory of [
      userDataPath,
      extensionsPath,
      workspacePath,
      path.join(workspacePath, ".vscode")
    ]) {
      await mkdir(directory, { recursive: true });
    }
    await writeFile(
      path.join(workspacePath, ".vscode", "settings.json"),
      "{}\n",
      "utf8"
    );

    const isolated = createIsolatedVSCodeEnvironment(process.env);
    if (process.platform !== "win32") {
      delete isolated.environment.ELECTRON_RUN_AS_NODE;
    }
    const installArgs = [
      `--user-data-dir=${userDataPath}`,
      `--extensions-dir=${extensionsPath}`,
      "--disable-updates",
      "--disable-telemetry",
      "--install-extension",
      vsixPath,
      "--force"
    ];
    const install = process.platform === "win32"
      ? spawnSync(
        process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
        ["/d", "/s", "/c", "call", codeCommand, ...installArgs],
        {
          encoding: "utf8",
          env: isolated.environment,
          timeout: 120_000,
          windowsHide: true
        }
      )
      : spawnSync(codeCommand, installArgs, {
        encoding: "utf8",
        env: isolated.environment,
        timeout: 120_000,
        windowsHide: true
      });
    if (install.status !== 0) {
      throw new Error(
        `Activation profile ${index} extension install failed: ${install.stderr}`
      );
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
      ...(process.platform === "darwin" ? ["--no-sandbox"] : []),
      workspacePath
    ];
    await writeFile(
      logPath,
      [
        `$ ${path.basename(codeExecutable)} ${args.map(value => JSON.stringify(value)).join(" ")}`,
        `install=${install.stdout.trim()}`
      ].join("\n") + "\n",
      "utf8"
    );
    const child = await runProcess(
      codeExecutable,
      args,
      {
        ...isolated.environment,
        ONE_MARKDOWN_WRITING_READY_PATH: readyPath,
        ONE_MARKDOWN_ACTIVATION_RESULT: resultPath,
        ONE_MARKDOWN_ACTIVATION_WORKSPACE: workspacePath,
        ONE_MARKDOWN_ACTIVATION_EXPECTED_VERSION: expectedVersion
      },
      120_000
    );
    let result;
    let resultError;
    try {
      result = JSON.parse(await readFile(resultPath, "utf8"));
    } catch (error) {
      resultError =
        error instanceof Error ? error.message : String(error);
    }
    profiles.push({
      profile: index,
      profileDirectory,
      userDataPath,
      extensionsPath,
      workspacePath,
      resultPath,
      logPath,
      ready: await fileExists(readyPath),
      process: {
        status: child.status,
        signal: child.signal,
        stdoutBytes: Buffer.byteLength(child.stdout),
        stderrBytes: Buffer.byteLength(child.stderr)
      },
      result,
      resultError,
      success:
        child.status === 0 &&
        result?.success === true &&
        resultError === undefined
    });
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: "activation-probe",
    runDirectory,
    candidate: {
      path: vsixPath,
      bytes: candidateBytes.byteLength,
      sha256: candidateSha256,
      name: manifest.name,
      version: expectedVersion
    },
    profileCount,
    success: profiles.length === profileCount &&
      profiles.every(profile => profile.success),
    profiles
  };
  await writeFile(
    path.join(runDirectory, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8"
  );
  await mkdir(path.join(projectDirectory, ".acceptance", "activation"), {
    recursive: true
  });
  await writeFile(
    path.join(projectDirectory, ".acceptance", "activation", "latest.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8"
  );
  return report;
}

function argumentValue(prefix) {
  return process.argv
    .find(argument => argument.startsWith(prefix))
    ?.slice(prefix.length);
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
