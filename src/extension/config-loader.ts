import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";

import {
  UnsupportedMarkdownlintConfigError,
  mergeMarkdownlintConfigs,
  parseMarkdownlintConfig
} from "../document/markdownlint-config";
import type { MarkdownlintConfig } from "../document/markdownlint";

const CONFIG_NAMES = [
  ".markdownlint-cli2.jsonc",
  ".markdownlint-cli2.yaml",
  ".markdownlint-cli2.yml",
  ".markdownlint.jsonc",
  ".markdownlint.json",
  ".markdownlint.yaml",
  ".markdownlint.yml"
] as const;
const JAVASCRIPT_CONFIG_NAMES = [
  ".markdownlint-cli2.cjs",
  ".markdownlint-cli2.mjs",
  ".markdownlint.cjs",
  ".markdownlint.mjs"
] as const;

export interface LoadedMarkdownlintConfig {
  readonly config: MarkdownlintConfig;
  readonly source?: vscode.Uri;
  readonly warning?: string;
}

export async function loadMarkdownlintConfig(
  documentUri: vscode.Uri
): Promise<LoadedMarkdownlintConfig> {
  const workspaceConfiguration = vscode.workspace.getConfiguration(
    "markdownlint",
    documentUri
  );
  const configuredFile = workspaceConfiguration.get<string>("configFile");
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(documentUri);

  if (configuredFile) {
    const configUri = resolveConfiguredPath(
      configuredFile,
      workspaceFolder?.uri
    );
    if (configUri) {
      if (await exists(configUri)) {
        try {
          return {
            config: await readConfigTree(configUri, new Set()),
            source: configUri
          };
        } catch (error) {
          return configWarning(configUri, error);
        }
      }
      return {
        config: {},
        warning: `Configured markdownlint file was not found: ${configuredFile}`
      };
    }
  }

  const discovered = await findNearestConfig(
    parentUri(documentUri),
    workspaceFolder?.uri
  );
  if (discovered) {
    if (discovered.unsupported) {
      return {
        config: {},
        source: discovered.uri,
        warning: new UnsupportedMarkdownlintConfigError(
          discovered.uri.path
        ).message
      };
    }
    try {
      return {
        config: await readConfigTree(discovered.uri, new Set()),
        source: discovered.uri
      };
    } catch (error) {
      return configWarning(discovered.uri, error);
    }
  }

  const configuredObject = workspaceConfiguration.get<unknown>("config");
  if (isRecord(configuredObject)) {
    return { config: configuredObject };
  }
  return { config: {} };
}

async function readConfigTree(
  configUri: vscode.Uri,
  visited: Set<string>
): Promise<MarkdownlintConfig> {
  const key = configUri.toString();
  if (visited.has(key)) {
    throw new Error(`Circular markdownlint extends chain at ${configUri.path}`);
  }
  visited.add(key);

  const bytes = await vscode.workspace.fs.readFile(configUri);
  const parsed = parseMarkdownlintConfig(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    path.basename(configUri.path)
  );
  let config: MarkdownlintConfig = {};

  for (const extended of parsed.extends) {
    const extendedUri = await resolveExtendedConfig(configUri, extended);
    config = mergeMarkdownlintConfigs(
      config,
      await readConfigTree(extendedUri, visited)
    );
  }
  visited.delete(key);
  return mergeMarkdownlintConfigs(config, parsed.config);
}

async function resolveExtendedConfig(
  configUri: vscode.Uri,
  value: string
): Promise<vscode.Uri> {
  if (/\.(?:c|m)?js$/i.test(value)) {
    throw new UnsupportedMarkdownlintConfigError(value);
  }

  const base = parentUri(configUri);
  const candidates = path.extname(value)
    ? [value]
    : [value, `${value}.json`, `${value}.jsonc`, `${value}.yaml`, `${value}.yml`];
  for (const candidate of candidates) {
    const uri = vscode.Uri.joinPath(base, candidate);
    if (await exists(uri)) {
      return uri;
    }
  }
  throw new Error(`Extended markdownlint config was not found: ${value}`);
}

async function findNearestConfig(
  start: vscode.Uri,
  boundary: vscode.Uri | undefined
): Promise<{ uri: vscode.Uri; unsupported: boolean } | undefined> {
  let current = start;
  while (true) {
    for (const name of CONFIG_NAMES) {
      const uri = vscode.Uri.joinPath(current, name);
      if (await exists(uri)) {
        return { uri, unsupported: false };
      }
    }
    for (const name of JAVASCRIPT_CONFIG_NAMES) {
      const uri = vscode.Uri.joinPath(current, name);
      if (await exists(uri)) {
        return { uri, unsupported: true };
      }
    }
    if (boundary && sameUri(current, boundary)) {
      return undefined;
    }
    const parent = parentUri(current);
    if (sameUri(parent, current)) {
      return undefined;
    }
    current = parent;
  }
}

function resolveConfiguredPath(
  value: string,
  workspaceFolder: vscode.Uri | undefined
): vscode.Uri | undefined {
  const expanded = value
    .replaceAll(
      "${workspaceFolder}",
      workspaceFolder?.fsPath ?? ""
    )
    .replaceAll("${userHome}", os.homedir());
  if (!expanded || expanded.startsWith("${")) {
    return undefined;
  }
  if (path.isAbsolute(expanded)) {
    return vscode.Uri.file(expanded);
  }
  return workspaceFolder
    ? vscode.Uri.joinPath(workspaceFolder, expanded)
    : undefined;
}

function parentUri(uri: vscode.Uri): vscode.Uri {
  const parts = uri.path.split("/");
  parts.pop();
  return uri.with({ path: parts.join("/") || "/" });
}

function sameUri(left: vscode.Uri, right: vscode.Uri): boolean {
  return left.toString() === right.toString();
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

function configWarning(
  uri: vscode.Uri,
  error: unknown
): LoadedMarkdownlintConfig {
  return {
    config: {},
    source: uri,
    warning: error instanceof Error ? error.message : String(error)
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
