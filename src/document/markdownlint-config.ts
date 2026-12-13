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
  if (/\.[cm]?js$/.test(normalizedName)) {
    throw new UnsupportedMarkdownlintConfigError(fileName);
  }

  const parsed: unknown = /\.ya?ml$/.test(normalizedName) ? parseYaml(text) : JSON5.parse(text);
  if (!isRecord(parsed)) {
    throw new Error(`${fileName} must contain a configuration object.`);
  }

  const cli = normalizedName.includes(".markdownlint-cli2.");
  const rules = cli && parsed.config === undefined ? {} : cli ? parsed.config : parsed;
  if (!isRecord(rules)) throw new Error(`${fileName} config must be an object.`);
  const { extends: inherited, ...config } = rules;
  return { config, extends: readExtends(inherited ?? parsed.extends, fileName) };
}

export function mergeMarkdownlintConfigs(
  base: MarkdownlintConfig,
  override: MarkdownlintConfig
): MarkdownlintConfig {
  const result: MarkdownlintConfig = { ...base, ...override };
  for (const [key, value] of Object.entries(override)) {
    if (!Object.hasOwn(base, key)) continue;
    const previous = base[key];
    if (isRecord(previous) && isRecord(value)) result[key] = { ...previous, ...value };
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
