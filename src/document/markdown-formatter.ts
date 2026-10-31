import type { Options as PrettierOptions } from "prettier";
import * as markdownPlugin from "prettier/plugins/markdown";
import { format as prettierFormat } from "prettier/standalone";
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
  let formatted: string;
  try {
    const prettierOptions: PrettierOptions = {
      parser: "markdown",
      plugins: [markdownPlugin],
      embeddedLanguageFormatting: "off",
      printWidth: normalizedOptions.printWidth,
      tabWidth: normalizedOptions.tabWidth,
      useTabs: normalizedOptions.useTabs,
      proseWrap: normalizedOptions.proseWrap,
      endOfLine: normalizedOptions.endOfLine
    };
    formatted = await prettierFormat(source, prettierOptions);
  } catch (error) {
    throw new MarkdownFormatError(
      "FORMAT_FAILED",
      `Prettier could not format this Markdown: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error }
    );
  }

  validateLiteralCodePreservation(source, formatted);
  return formatted;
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
  const before = literalCodeSignature(source);
  const after = literalCodeSignature(formatted);
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    throw new MarkdownFormatError(
      "LITERAL_CODE_CHANGED",
      "Formatting would change parsed Markdown semantics or fenced, inline, and <pre> code content. The source was not modified."
    );
  }
}

function literalCodeSignature(source: string): {
  readonly records: readonly LiteralCodeRecord[];
  readonly renderedHtml: string;
} {
  const records: LiteralCodeRecord[] = [];
  walkLiteralTokens(markdownLiteralParser.parse(source, {}), records);
  return {
    records,
    renderedHtml: normalizeLineEndings(markdownLiteralParser.render(source))
  };
}

function walkLiteralTokens(
  tokens: readonly Token[],
  records: LiteralCodeRecord[]
): void {
  for (const token of tokens) {
    if (token.type === "inline") {
      walkLiteralTokens(token.children ?? [], records);
    } else if (
      token.type === "fence" ||
      token.type === "code_block"
    ) {
      records.push({ kind: "block", content: token.content });
    } else if (token.type === "code_inline") {
      records.push({ kind: "inline", content: token.content });
    } else if (
      token.type === "html_block" ||
      token.type === "html_inline"
    ) {
      for (const match of token.content.matchAll(
        /<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi
      )) {
        records.push({
          kind: "pre",
          content: normalizeLineEndings(match[1] ?? "")
        });
      }
    }
  }
}

function normalizeLineEndings(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}
