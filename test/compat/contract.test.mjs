import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
  classifyHostEvidence,
  createIsolatedVSCodeEnvironment,
  extensionIdsFor,
  isInside,
  resolveManifestSnapshotPath,
  resolveManifestIdentity,
  scenarioByName,
  SCENARIOS,
  selectVsixForManifest,
  summarizeResults
} from "../../scripts/compat-lib.mjs";

test("compatibility matrix covers every isolated and combined profile", () => {
  assert.deepEqual(
    SCENARIOS.map(scenario => scenario.name),
    [
      "one-markdown-only",
      "all-in-one",
      "markdownlint",
      "prettier",
      "mpe",
      "all-four"
    ]
  );
  const identity = resolveManifestIdentity({
    name: "one-markdown",
    displayName: "one-markdown",
    publisher: "local-development",
    version: "0.5.0"
  });
  assert.deepEqual(extensionIdsFor(scenarioByName("all-four"), identity), [
    "local-development.one-markdown",
    "yzhang.markdown-all-in-one",
    "DavidAnson.vscode-markdownlint",
    "esbenp.prettier-vscode",
    "shd101wyy.markdown-preview-enhanced"
  ]);
  assert.equal(scenarioByName("oen-only").name, "one-markdown-only");
});

test("output containment rejects paths outside the isolated run directory", () => {
  assert.equal(
    isInside(
      ".acceptance/compat/runs",
      ".acceptance/compat/runs/example/workspace"
    ),
    true
  );
  assert.equal(
    isInside(".acceptance/compat/runs", ".acceptance/compat/other"),
    false
  );
  assert.equal(
    isInside(".acceptance/compat/runs", "docs/DEVELOPMENT_PLAN.md"),
    false
  );
});

test("summary fails if any scenario has a required failure", () => {
  const summary = summarizeResults([
    { scenario: "one-markdown-only", success: true, failures: [] },
    { scenario: "markdownlint", success: false, failures: ["duplicate"] }
  ]);
  assert.equal(summary.success, false);
  assert.equal(summary.passed, 1);
  assert.equal(summary.failed, 1);
});

test("startup classification requires process exit and missing host markers", () => {
  assert.equal(
    classifyHostEvidence({
      processExitedNaturally: true,
      resultWritten: false,
      readyWritten: false,
      startedWritten: false,
      timedOut: false
    }),
    "startup-blocked"
  );
  assert.equal(
    classifyHostEvidence({
      processExitedNaturally: false,
      resultWritten: false,
      readyWritten: false,
      startedWritten: false,
      timedOut: true
    }),
    "timed-out"
  );
  assert.equal(
    classifyHostEvidence({
      processExitedNaturally: true,
      resultWritten: true,
      readyWritten: false,
      startedWritten: false,
      timedOut: false
    }),
    "results-written"
  );
  assert.equal(
    classifyHostEvidence({
      processExitedNaturally: true,
      resultWritten: false,
      readyWritten: true,
      startedWritten: true,
      timedOut: false
    }),
    "exited-after-ready"
  );
});

test("host environment drops instance, IPC, and Node injection keys", () => {
  const isolated = createIsolatedVSCodeEnvironment(
    {
      PATH: "fixture-path",
      ELECTRON_RUN_AS_NODE: "1",
      NODE_OPTIONS: "--require=foreign-hook",
      VSCODE_IPC_HOOK_CLI: "foreign-pipe",
      VSCODE_GIT_ASKPASS_NODE: "foreign-node",
      VSCODE_PID: "123",
      VSCODE_CWD: "foreign-cwd",
      KEEP_ME: "kept"
    },
    { ONE_MARKDOWN_COMPAT_SCENARIO: "markdownlint" }
  );

  assert.equal(isolated.environment.PATH, "fixture-path");
  assert.equal(isolated.environment.KEEP_ME, "kept");
  assert.equal(
    isolated.environment.ONE_MARKDOWN_COMPAT_SCENARIO,
    "markdownlint"
  );
  assert.equal("ELECTRON_RUN_AS_NODE" in isolated.environment, false);
  assert.equal("NODE_OPTIONS" in isolated.environment, false);
  assert.equal("VSCODE_IPC_HOOK_CLI" in isolated.environment, false);
  assert.equal("VSCODE_GIT_ASKPASS_NODE" in isolated.environment, false);
  assert.equal("VSCODE_PID" in isolated.environment, false);
  assert.equal("VSCODE_CWD" in isolated.environment, false);
  assert.deepEqual(isolated.removedKeys, [
    "ELECTRON_RUN_AS_NODE",
    "NODE_OPTIONS",
    "VSCODE_CWD",
    "VSCODE_GIT_ASKPASS_NODE",
    "VSCODE_IPC_HOOK_CLI",
    "VSCODE_PID"
  ]);
});

test("host launcher never uses a process-tree or name-based kill", async () => {
  const launcher = await readFile(
    new URL("../../scripts/compat.mjs", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(launcher, /taskkill/i);
  assert.doesNotMatch(launcher, /["']\/T["']/);
  assert.match(launcher, /scope:\s*"direct-launched-pid-only"/);
  assert.doesNotMatch(launcher, /local-development\.oen-md/);
  const suite = await readFile(
    new URL("./vscode-suite.cjs", import.meta.url),
    "utf8"
  );
  assert.doesNotMatch(suite, /local-development\.oen-md/);
});

test("final manifest selects only its dynamic one-markdown candidate", () => {
  const candidate = selectVsixForManifest({
    manifest: {
      name: "one-markdown",
      displayName: "one-markdown",
      publisher: "local-development",
      version: "1.2.3"
    },
    fileNames: [
      "oen.md-1.2.3.vsix",
      "one-markdown-1.2.3.vsix",
      "one-markdown-1.2.2.vsix"
    ]
  });
  assert.equal(candidate.extensionId, "local-development.one-markdown");
  assert.equal(candidate.fileName, "one-markdown-1.2.3.vsix");
  assert.equal(candidate.brandStatus, "final");
  assert.equal(candidate.candidateStatus, "final-brand");
  assert.equal(candidate.finalAcceptanceEligible, true);
});

test("legacy brand remains evidence-only and final brand rejects legacy VSIX", () => {
  const legacy = selectVsixForManifest({
    manifest: {
      name: "oen-md",
      displayName: "oen.md",
      publisher: "local-development",
      version: "0.4.2"
    },
    fileNames: ["oen.md-0.4.2.vsix", "onemarkdown-0.4.2.vsix"]
  });
  assert.equal(legacy.extensionId, "local-development.oen-md");
  assert.equal(legacy.fileName, "oen.md-0.4.2.vsix");
  assert.equal(legacy.brandStatus, "legacy");
  assert.equal(legacy.finalAcceptanceEligible, false);

  assert.throws(
    () =>
      selectVsixForManifest({
        manifest: {
          name: "one-markdown",
          displayName: "one-markdown",
          publisher: "local-development",
          version: "1.2.3"
        },
        fileNames: ["oen.md-1.2.3.vsix"],
        explicitPath: "dist/oen.md-1.2.3.vsix"
      }),
    /cannot use legacy or mismatched candidate/
  );
});

test("manifest snapshot option rejects paths outside isolated compatibility output", () => {
  const projectRoot = path.resolve("/repo");
  const snapshotRoot = path.join(
    projectRoot,
    ".acceptance",
    "compat"
  );
  assert.equal(
    resolveManifestSnapshotPath({
      projectRoot,
      snapshotRoot,
      optionPath: ".acceptance/compat/manifests/0.0.1.json"
    }),
    path.join(
      snapshotRoot,
      "manifests",
      "0.0.1.json"
    )
  );
  assert.throws(
    () =>
      resolveManifestSnapshotPath({
        projectRoot,
        snapshotRoot,
        optionPath: "../outside-package.json"
      }),
    /--manifest must stay under/
  );
});

test("explicit candidate with a mismatched manifest version is rejected", () => {
  assert.throws(
    () =>
      selectVsixForManifest({
        manifest: {
          name: "one-markdown",
          displayName: "one-markdown",
          publisher: "local-development",
          version: "0.0.1"
        },
        fileNames: ["one-markdown-0.0.2.vsix"],
        explicitPath: "dist/one-markdown-0.0.2.vsix"
      }),
    /does not match manifest version 0\.0\.1/
  );
});
