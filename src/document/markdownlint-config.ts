import JSON5 from "json5";
import { parse as parseYaml } from "yaml";

import type { MarkdownlintConfig } from "./markdownlint";

export interface ParsedMarkdownlintConfig {
  readonly config: MarkdownlintConfig;
  readonly extends: readonly string[];
}

export class UnsupportedMarkdownlintConfigError extends Error {
  constructor(readonly fileName: string) {
    super(
      `${fileName} is a JavaScript markdownlint configuration. MDE does not execute project JavaScript and will not lint with an incomplete configuration.`
    );
    this.name = "UnsupportedMarkdownlintConfigError";
  }
}

export function parseMarkdownlintConfig(
  text: string,
  fileName: string
): ParsedMarkdownlintConfig {
  const normalizedName = fileName.toLowerCase();
  if (
    normalizedName.endsWith(".js") ||
    normalizedName.endsWith(".cjs") ||
    normalizedName.endsWith(".mjs")
  ) {
    throw new UnsupportedMarkdownlintConfigError(fileName);
  }

  let parsed: unknown;
  if (
    normalizedName.endsWith(".yaml") ||
    normalizedName.endsWith(".yml")
  ) {
    parsed = parseYaml(text);
  } else {
    parsed = JSON5.parse(text);
  }

  if (!isRecord(parsed)) {
    throw new Error(`${fileName} must contain a configuration object.`);
  }

  const isCli2Config = normalizedName.includes(".markdownlint-cli2.");
  let config: MarkdownlintConfig;
  let outerExtends: unknown = parsed.extends;
  if (isCli2Config) {
    const nestedConfig = parsed.config;
    if (nestedConfig !== undefined && !isRecord(nestedConfig)) {
      throw new Error(`${fileName} config must be an object.`);
    }
    config = isRecord(nestedConfig) ? nestedConfig : {};
    outerExtends ??= config.extends;
  } else {
    config = { ...parsed };
  }

  const extendsValue = config.extends ?? outerExtends;
  const extendedFiles = readExtends(extendsValue, fileName);
  const { extends: _extends, ...configWithoutExtends } = config;
  void _extends;
  return {
    config: configWithoutExtends,
    extends: extendedFiles
  };
}

export function mergeMarkdownlintConfigs(
  base: MarkdownlintConfig,
  override: MarkdownlintConfig
): MarkdownlintConfig {
  const result: MarkdownlintConfig = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const baseValue = result[key];
    if (isRecord(baseValue) && isRecord(value)) {
      result[key] = { ...baseValue, ...value };
    } else {
      result[key] = value;
    }
  }
  return result;
}

function readExtends(value: unknown, fileName: string): string[] {
  if (value === undefined) {
    return [];
  }
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value) && value.every(item => typeof item === "string")) {
    return value;
  }
  throw new Error(`${fileName} extends must be a string or string array.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
