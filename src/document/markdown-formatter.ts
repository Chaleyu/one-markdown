import type { Options as PrettierOptions } from "prettier";
import * as markdownPlugin from "prettier/plugins/markdown";
import { format as prettierFormat } from "prettier/standalone";
import { preferredLineEnding } from "./text-lines";
import { findFrontMatterRange } from "./frontmatter";
import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

export type MarkdownProseWrap = "always" | "never" | "preserve";
export type MarkdownEndOfLine = "lf" | "crlf" | "auto";

export interface MarkdownFormatOptions {
  readonly printWidth?: number;
  readonly tabWidth?: number;
  readonly useTabs?: boolean;
  readonly proseWrap?: MarkdownProseWrap;
  readonly endOfLine?: MarkdownEndOfLine;
}

export type MarkdownFormatErrorCode =
  | "INVALID_SOURCE"
  | "INVALID_OPTIONS"
  | "FORMAT_FAILED"
  | "LITERAL_CODE_CHANGED";

export class MarkdownFormatError extends Error {
  readonly code: MarkdownFormatErrorCode;

  constructor(
    code: MarkdownFormatErrorCode,
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "MarkdownFormatError";
    this.code = code;
  }
}

export const markdownFormatterDefaults = Object.freeze({
  printWidth: 80,
  tabWidth: 2,
  useTabs: false,
  proseWrap: "preserve" as const,
  endOfLine: "auto" as const
});

interface LiteralCodeRecord {
  readonly kind: "block" | "inline" | "pre";
  readonly content: string;
  readonly info?: string;
}

const markdownLiteralParser = new MarkdownIt({ html: true });

export async function format(
  source: string,
  options: MarkdownFormatOptions = {}
): Promise<string> {
  if (typeof source !== "string") {
    throw new MarkdownFormatError(
      "INVALID_SOURCE",
      "Markdown formatter source must be a string."
    );
  }

  const normalizedOptions = normalizeOptions(options);
  // Prettier can reinterpret an ellipsis closing marker as ordinary prose.
  // Leave metadata and the existing separation before the body untouched.
  const header = findFrontMatterRange(source);
  const start = header ? source.indexOf("\n", header.endOffset) : -1;
  if (header && start < 0) return source;
  const body = source.slice(start + 1);
  const padding = header ? /^(?:[ \t]*\r?\n)*/.exec(body)![0] : "";
  const prefix = source.slice(0, start + 1) + padding;
  const input = body.slice(padding.length);
  if (header && !input) return source;
  let formatted: string;
  try {
    const prettierOptions: PrettierOptions = {
      parser: "markdown",
      plugins: [markdownPlugin],
      embeddedLanguageFormatting: "off",
      ...normalizedOptions,
      endOfLine: header && normalizedOptions.endOfLine === "auto"
        ? preferredLineEnding(source) === "\r\n" ? "crlf" : "lf"
        : normalizedOptions.endOfLine
    };
    formatted = await prettierFormat(input, prettierOptions);
  } catch (error) {
    throw new MarkdownFormatError(
      "FORMAT_FAILED",
      `Prettier could not format this Markdown: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error }
    );
  }

  validateLiteralCodePreservation(input, formatted);
  return prefix + formatted;
}

function normalizeOptions(
  options: MarkdownFormatOptions
): Required<MarkdownFormatOptions> {
  if (!options || typeof options !== "object") {
    throw new MarkdownFormatError(
      "INVALID_OPTIONS",
      "Markdown formatter options must be an object."
    );
  }
  const printWidth = readIntegerOption(
    "printWidth",
    options.printWidth,
    markdownFormatterDefaults.printWidth,
    1,
    10_000
  );
  const tabWidth = readIntegerOption(
    "tabWidth",
    options.tabWidth,
    markdownFormatterDefaults.tabWidth,
    1,
    32
  );
  if (options.useTabs !== undefined && typeof options.useTabs !== "boolean") {
    invalidOption("useTabs must be a boolean.");
  }
  const proseWrap =
    options.proseWrap ?? markdownFormatterDefaults.proseWrap;
  if (!["always", "never", "preserve"].includes(proseWrap)) {
    invalidOption("proseWrap must be always, never, or preserve.");
  }
  const endOfLine =
    options.endOfLine ?? markdownFormatterDefaults.endOfLine;
  if (!["lf", "crlf", "auto"].includes(endOfLine)) {
    invalidOption("endOfLine must be lf, crlf, or auto.");
  }
  return {
    printWidth,
    tabWidth,
    useTabs: options.useTabs ?? markdownFormatterDefaults.useTabs,
    proseWrap,
    endOfLine
  };
}

function readIntegerOption(
  name: string,
  value: number | undefined,
  fallback: number,
  minimum: number,
  maximum: number
): number {
  if (value === undefined) {
    return fallback;
  }
  if (
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    invalidOption(
      `${name} must be an integer from ${minimum} through ${maximum}.`
    );
  }
  return value;
}

function invalidOption(message: string): never {
  throw new MarkdownFormatError("INVALID_OPTIONS", message);
}

export function validateLiteralCodePreservation(
  source: string,
  formatted: string
): void {
  if (source === formatted) return;
  const before = literalCodeSignature(source);
  const after = literalCodeSignature(formatted);
  if (before.length !== after.length || before.some((record, i) =>
    record.kind !== after[i]!.kind || record.info !== after[i]!.info || record.content !== after[i]!.content)) {
    throw new MarkdownFormatError(
      "LITERAL_CODE_CHANGED",
      "Formatting would change fenced, indented, inline, or <pre> code content. The source was not modified."
    );
  }
}

function literalCodeSignature(source: string): LiteralCodeRecord[] {
  const records: LiteralCodeRecord[] = [];
  walkLiteralTokens(markdownLiteralParser.parse(source, {}), records);
  return records;
}

function walkLiteralTokens(
  tokens: readonly Token[],
  records: LiteralCodeRecord[]
): void {
  for (const token of tokens) {
    if ((token.type === "inline" || token.type === "image") && token.children) {
      walkLiteralTokens(token.children, records);
    } else if (
      token.type === "fence" ||
      token.type === "code_block"
    ) {
      records.push({ kind: "block", content: token.content, info: token.info.trim() });
    } else if (token.type === "code_inline") {
      records.push({ kind: "inline", content: token.content });
    } else if (
      token.type === "html_block" ||
      token.type === "html_inline"
    ) {
      for (const match of token.content.matchAll(
        /<pre(?=[\s>])(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/pre\s*>/gi
      )) {
        records.push({
          kind: "pre",
          content: match[1] ?? ""
        });
      }
    }
  }
}
