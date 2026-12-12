import { access } from "node:fs/promises";
import path from "node:path";

export const FINAL_PACKAGE_NAME = "one-markdown";

export const RELATED_EXTENSIONS = Object.freeze({
  product: Object.freeze({
    source: "manifest-vsix"
  }),
  allInOne: Object.freeze({
    id: "yzhang.markdown-all-in-one",
    source: "marketplace"
  }),
  markdownlint: Object.freeze({
    id: "DavidAnson.vscode-markdownlint",
    source: "marketplace"
  }),
  prettier: Object.freeze({
    id: "esbenp.prettier-vscode",
    source: "marketplace"
  }),
  mpe: Object.freeze({
    id: "shd101wyy.markdown-preview-enhanced",
    source: "marketplace"
  })
});

export const SCENARIOS = Object.freeze([
  Object.freeze({
    name: "one-markdown-only",
    label: "one-markdown only",
    extensions: Object.freeze(["product"])
  }),
  Object.freeze({
    name: "all-in-one",
    label: "one-markdown + All in One",
    extensions: Object.freeze(["product", "allInOne"])
  }),
  Object.freeze({
    name: "markdownlint",
    label: "one-markdown + markdownlint",
    extensions: Object.freeze(["product", "markdownlint"])
  }),
  Object.freeze({
    name: "prettier",
    label: "one-markdown + Prettier",
    extensions: Object.freeze(["product", "prettier"])
  }),
  Object.freeze({
    name: "mpe",
    label: "one-markdown + MPE",
    extensions: Object.freeze(["product", "mpe"])
  }),
  Object.freeze({
    name: "all-four",
    label: "one-markdown + All in One + markdownlint + Prettier + MPE",
    extensions: Object.freeze([
      "product",
      "allInOne",
      "markdownlint",
      "prettier",
      "mpe"
    ])
  })
]);

export const ACCEPTANCE_COPIES = Object.freeze([
  "CHECKLIST.md",
  "mixed-diagrams.md",
  "error-cases.md"
]);

export const FIXTURES = Object.freeze([
  "lint.md",
  "table.md",
  "format.md",
  "list.md",
  "list-toggle.md"
]);

export function scenarioByName(name) {
  const normalizedName = name === "oen-only" ? "one-markdown-only" : name;
  return SCENARIOS.find(scenario => scenario.name === normalizedName);
}

export function resolveManifestIdentity(manifest) {
  for (const key of ["name", "displayName", "publisher", "version"]) {
    if (typeof manifest?.[key] !== "string" || manifest[key].trim() === "") {
      throw new Error(`package.json is missing a non-empty ${key}.`);
    }
  }
  const name = manifest.name.trim();
  const displayName = manifest.displayName.trim();
  const publisher = manifest.publisher.trim();
  const version = manifest.version.trim();
  const finalBrand =
    name === FINAL_PACKAGE_NAME && displayName === "One Markdown" && publisher === "chale";
  return {
    name,
    displayName,
    publisher,
    version,
    extensionId: `${publisher}.${name}`,
    lintSource: `${name} markdownlint`,
    brandStatus: finalBrand ? "final" : "legacy",
    finalAcceptanceEligible: finalBrand
  };
}

function normalizedBrand(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function selectVsixForManifest({
  manifest,
  fileNames,
  explicitPath
}) {
  const identity = resolveManifestIdentity(manifest);
  const versionSuffix = `-${identity.version}.vsix`;
  let selected;
  if (explicitPath) {
    selected = path.basename(explicitPath);
  } else {
    const versionCandidates = fileNames.filter(
      fileName =>
        fileName.toLowerCase().endsWith(versionSuffix.toLowerCase())
    );
    const brandTokens = [
      normalizedBrand(identity.name),
      normalizedBrand(identity.displayName)
    ].filter(Boolean);
    const preferred = versionCandidates.filter(fileName => {
      const stem = fileName.slice(0, -versionSuffix.length);
      return brandTokens.includes(normalizedBrand(stem));
    });
    if (preferred.length > 1) {
      throw new Error(
        `Multiple VSIX candidates match ${identity.name}@${identity.version}: ${preferred.join(", ")}`
      );
    }
    selected = preferred[0];
    if (!selected && versionCandidates.length === 1) {
      selected = versionCandidates[0];
    }
  }
  if (!selected) {
    throw new Error(
      `No VSIX matching ${identity.name}@${identity.version} was found in dist.`
    );
  }
  if (!selected.toLowerCase().endsWith(versionSuffix.toLowerCase())) {
    throw new Error(
      `Candidate ${selected} does not match manifest version ${identity.version}.`
    );
  }
  const candidateStem = selected.slice(
    0,
    Math.max(0, selected.length - versionSuffix.length)
  );
  const candidateMatchesBrand = [
    normalizedBrand(identity.name),
    normalizedBrand(identity.displayName)
  ].includes(normalizedBrand(candidateStem));
  if (identity.finalAcceptanceEligible && !candidateMatchesBrand) {
    throw new Error(
      `Final brand ${identity.name}@${identity.version} cannot use legacy or mismatched candidate ${selected}.`
    );
  }
  return {
    ...identity,
    fileName: selected,
    candidateMatchesBrand,
    candidateStatus:
      identity.finalAcceptanceEligible && candidateMatchesBrand
        ? "final-brand"
        : "legacy-or-mismatched"
  };
}

export function extensionIdsFor(scenario, identity) {
  return scenario.extensions.map(name => {
    if (name === "product") {
      if (!identity?.extensionId) {
        throw new Error("A manifest-derived extension ID is required.");
      }
      return identity.extensionId;
    }
    const extension = RELATED_EXTENSIONS[name];
    if (!extension) {
      throw new Error(`Unknown extension role: ${name}`);
    }
    return extension.id;
  });
}

export function isInside(baseDirectory, candidatePath) {
  const relative = path.relative(path.resolve(baseDirectory), path.resolve(candidatePath));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export function resolveManifestSnapshotPath({
  projectRoot,
  snapshotRoot,
  optionPath
}) {
  const resolved = path.resolve(projectRoot, optionPath);
  if (!isInside(snapshotRoot, resolved)) {
    throw new Error(
      `--manifest must stay under ${snapshotRoot}: ${resolved}`
    );
  }
  return resolved;
}

const isolatedEnvironmentNames = new Set([
  "CLIRUNASNODE",
  "ELECTRON_RUN_AS_NODE",
  "ELECTRON_NO_ATTACH_CONSOLE",
  "ELECTRON_ENABLE_LOGGING",
  "ELECTRON_ENABLE_STACK_DUMPING",
  "ELECTRON_DEFAULT_ERROR_MODE",
  "ELECTRON_OVERRIDE_DIST_PATH",
  "NODE_OPTIONS",
  "NODE_PATH",
  "VSCODE_APPDATA",
  "VSCODE_CLI",
  "VSCODE_CLI_PATH",
  "VSCODE_CWD",
  "VSCODE_DEV",
  "VSCODE_ESM_ENTRYPOINT",
  "VSCODE_GIT_ASKPASS",
  "VSCODE_GIT_IPC_HANDLE",
  "VSCODE_NLS_CONFIG",
  "VSCODE_PID",
  "VSCODE_PORTABLE"
]);

const isolatedEnvironmentPrefixes = [
  "VSCODE_IPC_HOOK",
  "VSCODE_GIT_ASKPASS_",
  "VSCODE_HANDLES_"
];

export function createIsolatedVSCodeEnvironment(baseEnvironment, additions = {}) {
  const environment = { ...baseEnvironment };
  const removedKeys = [];
  for (const key of Object.keys(environment)) {
    if (
      isolatedEnvironmentNames.has(key) ||
      isolatedEnvironmentPrefixes.some(prefix => key.startsWith(prefix))
    ) {
      removedKeys.push(key);
      delete environment[key];
    }
  }
  return {
    environment: { ...environment, ...additions },
    removedKeys: removedKeys.toSorted()
  };
}

export function classifyHostEvidence({
  processExitedNaturally,
  resultWritten,
  readyWritten,
  startedWritten,
  timedOut
}) {
  if (resultWritten) {
    return "results-written";
  }
  if (timedOut || !processExitedNaturally) {
    return timedOut ? "timed-out" : "host-still-running";
  }
  if (readyWritten || startedWritten) {
    return "exited-after-ready";
  }
  return "startup-blocked";
}

export async function waitForAnyFile(
  paths,
  timeoutMilliseconds,
  pollMilliseconds = 200
) {
  const probe = async candidate => {
    try {
      await access(candidate);
      return true;
    } catch {
      return false;
    }
  };
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    for (const candidate of paths) {
      if (await probe(candidate)) {
        return { written: true, path: candidate };
      }
    }
    await new Promise(resolve => setTimeout(resolve, pollMilliseconds));
  }
  for (const candidate of paths) {
    if (await probe(candidate)) {
      return { written: true, path: candidate };
    }
  }
  return { written: false, path: null };
}

export function summarizeResults(results) {
  const failed = results.filter(result => result.success !== true);
  const passed = results.filter(result => result.success === true);
  return {
    success: failed.length === 0,
    passed: passed.length,
    failed: failed.length,
    scenarios: results.map(result => ({
      scenario: result.scenario,
      success: result.success,
      failures: result.failures ?? []
    }))
  };
}
