import { spawn, spawnSync } from "node:child_process";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createIsolatedVSCodeEnvironment } from "./compat-lib.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const runName = process.argv[2] ?? "ui-044";
const runDirectory = path.join(projectDirectory, ".acceptance", runName);
const userDataPath = path.join(runDirectory, "user-data");
const extensionsPath = path.join(runDirectory, "extensions");
const workspacePath = path.join(runDirectory, "workspace");
const markdownPath = path.join(workspacePath, `${runName}.md`);
const logPath = path.join(runDirectory, "launch.log");
const userDirectory = path.join(userDataPath, "User");
const vsixPath = path.join(
  projectDirectory,
  "dist",
  `${manifest.name}-${manifest.version}.vsix`
);
const codeCommand = path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "bin", "code.cmd");
const codeExecutable = path.join(process.env.VSCODE_ROOT ?? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code"), "Code.exe");

await access(vsixPath);
await mkdir(workspacePath, { recursive: true });
await mkdir(userDirectory, { recursive: true });
await writeFile(markdownPath, [
  "# one-markdown icon UI acceptance",
  "",
  "| Name | Value |",
  "| --- | --- |",
  "| icon | title bar |",
  "",
  "Math: $E = mc^2$",
  ""
].join("\n"), "utf8");
await writeFile(path.join(userDirectory, "settings.json"), [
  "{",
  '  "workbench.colorTheme": "Default Dark Modern",',
  '  "workbench.startupEditor": "none",',
  '  "window.zoomLevel": 0',
  "}",
  ""
].join("\n"), "utf8");

const isolated = createIsolatedVSCodeEnvironment(process.env);
const installArgs = [
  `--user-data-dir=${userDataPath}`,
  `--extensions-dir=${extensionsPath}`,
  "--disable-updates",
  "--disable-telemetry",
  "--install-extension",
  vsixPath,
  "--force"
];
const install = spawnSync(
  process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
  ["/d", "/s", "/c", "call", codeCommand, ...installArgs],
  {
    encoding: "utf8",
    env: isolated.environment,
    maxBuffer: 4 * 1024 * 1024,
    timeout: 120_000,
    windowsHide: true
  }
);
if (install.status !== 0) {
  throw new Error(
    `Isolated extension install failed: ${install.stderr || install.stdout}`
  );
}

const listed = spawnSync(
  process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe",
  [
    "/d",
    "/s",
    "/c",
    "call",
    codeCommand,
    `--user-data-dir=${userDataPath}`,
    `--extensions-dir=${extensionsPath}`,
    "--list-extensions",
    "--show-versions"
  ],
  {
    encoding: "utf8",
    env: isolated.environment,
    timeout: 120_000,
    windowsHide: true
  }
);
if (
  listed.status !== 0 ||
  !listed.stdout.toLowerCase().includes(
    `local-development.one-markdown@${manifest.version}`.toLowerCase()
  )
) {
  throw new Error(
    `Isolated extension identity was not installed: ${listed.stdout} ${listed.stderr}`
  );
}

const launchArgs = [
  `--user-data-dir=${userDataPath}`,
  `--extensions-dir=${extensionsPath}`,
  "--disable-updates",
  "--disable-telemetry",
  "--skip-welcome",
  "--skip-release-notes",
  "--new-window",
  markdownPath
];
await writeFile(logPath, [
  `install=${install.stdout.trim()}`,
  `installed=${listed.stdout.trim()}`,
  `launch=${JSON.stringify([codeExecutable, ...launchArgs])}`,
  `removedEnvironment=${JSON.stringify(isolated.removedKeys)}`
].join("\n") + "\n", "utf8");
const child = spawn(codeExecutable, launchArgs, {
  detached: true,
  env: isolated.environment,
  stdio: "ignore",
  windowsHide: false
});
child.unref();

console.log(JSON.stringify({
  userDataPath,
  extensionsPath,
  markdownPath,
  vsixPath,
  installed: listed.stdout.trim(),
  removedEnvironmentPrefixes: isolated.removedKeys,
  launchLog: logPath
}, null, 2));
