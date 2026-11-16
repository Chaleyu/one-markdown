import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

import { withMarkdownExportLine } from "./math-diagnostics";
import { normalizeMathMacros, type MathMacroConfig } from "./math-macros";
import { renderTexToSvg } from "./mathjax";
import { sanitizeStandaloneSvg } from "./svg-assets";
import {
  MarkdownExportError,
  type ExportPaperTheme
} from "./types";

export const MARKDOWN_MATH_DELIMITERS = Object.freeze({
  inline: "$",
  display: "$$"
});

export interface MarkdownMathTokenInfo {
  readonly source: string;
  readonly display: boolean;
}

export interface MarkdownMathSvgOptions {
  readonly display: boolean;
  /** Zero-based Markdown source line supplied by the export wrapper. */
  readonly line?: number;
  /** Optional `markdown.math.macros`-shaped macro definitions. */
  readonly macros?: MathMacroConfig;
}

export interface MarkdownMathSize {
  readonly naturalWidthPt: number;
  readonly naturalHeightPt: number;
  readonly widthPt: number;
  readonly maxWidthPt: number;
  readonly constrained: boolean;
  /** MathJax's base glyph em is 1000 SVG design units; scripts remain smaller. */
  readonly effectiveBaseFontPt: number;
  readonly minimumBaseFontPt: number;
  readonly heightPt: number;
}

/**
 * Installs the two existing Markdown math delimiters. Typst math syntax is
 * paused, so all recognized formulas are interpreted as LaTeX.
 */
export function installMarkdownMathPlugin(
  markdown: MarkdownIt
): MarkdownIt {
  if (hasMarkdownMathPlugin(markdown)) {
    throw new MarkdownExportError(
      "math-plugin-duplicate",
      "The MDE Markdown math plugin is already installed."
    );
  }
  Object.defineProperty(markdown, MARKDOWN_MATH_PLUGIN_MARKER, {
    value: true,
    configurable: false,
    enumerable: false
  });

  markdown.inline.ruler.before(
    "escape",
    "mde_math_inline",
    createMathInlineRule()
  );
  markdown.block.ruler.before(
    "fence",
    "mde_math_block",
    createMathBlockRule(),
    { alt: ["paragraph", "reference", "blockquote", "list"] }
  );
  markdown.renderer.rules.math_inline = (tokens, index) =>
    renderMathPlaceholder(tokens[index], false);
  markdown.renderer.rules.math_block = (tokens, index) =>
    renderMathPlaceholder(tokens[index], true);
  markdown.renderer.rules.math_display = (tokens, index) =>
    renderMathPlaceholder(tokens[index], true);
  return markdown;
}

export function readMarkdownMathToken(token: Token): MarkdownMathTokenInfo {
  return {
    source: token.content,
    display: token.type === "math_block" || token.type === "math_display"
  };
}

export async function renderMarkdownMathSvg(
  source: string,
  options: MarkdownMathSvgOptions
): Promise<string> {
  try {
    return sanitizeStandaloneSvg(
      await renderTexToSvg(source, {
        display: options.display,
        macros: normalizeMathMacros(options.macros)
      })
    );
  } catch (error) {
    throw withMarkdownExportLine(error, options.line);
  }
}

export function measureMarkdownMathSvg(
  svg: string,
  paper: ExportPaperTheme
): MarkdownMathSize {
  const widthMatch = svg.match(/\bwidth\s*=\s*["']([^"']+)["']/i);
  const heightMatch = svg.match(/\bheight\s*=\s*["']([^"']+)["']/i);
  const viewBox = readViewBox(svg);
  let naturalWidth = toPoints(widthMatch?.[1], paper.fontSizePt);
  let naturalHeight = toPoints(heightMatch?.[1], paper.fontSizePt);

  if ((!naturalWidth || !naturalHeight) && viewBox) {
    const widthFromViewBox = viewBox.width / 1000 * paper.fontSizePt;
    const heightFromViewBox = viewBox.height / 1000 * paper.fontSizePt;
    if (!naturalWidth && naturalHeight && viewBox.height > 0) {
      naturalWidth = naturalHeight * viewBox.width / viewBox.height;
    }
    if (!naturalHeight && naturalWidth && viewBox.width > 0) {
      naturalHeight = naturalWidth * viewBox.height / viewBox.width;
    }
    naturalWidth ??= widthFromViewBox;
    naturalHeight ??= heightFromViewBox;
  }

  if (
    !naturalWidth ||
    !naturalHeight ||
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight)
  ) {
    throw new MarkdownExportError(
      "math-size-unavailable",
      "The rendered formula has no usable natural SVG dimensions."
    );
  }

  const maxWidthPt = markdownMathPageContentWidthPt(paper);
  const widthPt = Math.min(naturalWidth, maxWidthPt);
  const scale = widthPt / naturalWidth;
  return {
    naturalWidthPt: naturalWidth,
    naturalHeightPt: naturalHeight,
    widthPt,
    maxWidthPt,
    constrained: naturalWidth > maxWidthPt,
    effectiveBaseFontPt: viewBox ? widthPt * 1000 / viewBox.width : paper.fontSizePt * scale,
    minimumBaseFontPt: Math.min(paper.fontSizePt, Math.max(8, paper.fontSizePt * 0.8)),
    heightPt: viewBox ? widthPt * viewBox.height / viewBox.width : naturalHeight * scale
  };
}

/**
 * Re-evaluates a page-sized measurement against the width of the current
 * Markdown container. Typst clips oversized inline images, so callers must use
 * this result before emitting a local image.
 */
export function fitMarkdownMathSizeToWidth(
  size: MarkdownMathSize,
  availableWidthPt: number
): MarkdownMathSize {
  if (
    !Number.isFinite(availableWidthPt) ||
    availableWidthPt <= 0 ||
    size.naturalWidthPt <= 0
  ) {
    throw new MarkdownExportError(
      "math-size-unavailable",
      "The current PDF container has no usable width for inline math."
    );
  }
  const widthPt = Math.min(size.naturalWidthPt, availableWidthPt);
  const scale = widthPt / size.naturalWidthPt;
  const referenceWidth = size.widthPt > 0 ? size.widthPt : size.naturalWidthPt;
  return {
    naturalWidthPt: size.naturalWidthPt,
    naturalHeightPt: size.naturalHeightPt,
    widthPt,
    maxWidthPt: availableWidthPt,
    constrained: widthPt + 1e-6 < size.naturalWidthPt,
    effectiveBaseFontPt:
      size.effectiveBaseFontPt * widthPt / referenceWidth,
    minimumBaseFontPt: size.minimumBaseFontPt,
    heightPt: size.naturalHeightPt * scale
  };
}

export function readMathLayoutError(error: unknown): MarkdownExportError | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const match = /MDE_MATH_LAYOUT_OVERFLOW\(line=(\d+|none)\): ([^"\r\n]+)/.exec(message);
  if (!match) return undefined;
  return new MarkdownExportError("math-layout-overflow", match[2]!.replace(/\\+$/, ""), match[1] === "none" ? undefined : Number(match[1]));
}

function renderMathPlaceholder(
  token: Token | undefined,
  display: boolean
): string {
  if (!token) {
    return "";
  }
  const info = readMarkdownMathToken(token);
  return `<span class="mde-math mde-math__status" data-math-engine="latex" data-math-display="${display}" data-math-source="${escapeAttribute(info.source)}">Rendering latex math…</span>`;
}

function createMathInlineRule() {
  return function mathInlineRule(state: any, silent: boolean): boolean {
    const start = state.pos;
    if (state.src[start] !== "$") {
      return false;
    }
    const display = state.src[start + 1] === "$";
    const markerLength = display ? 2 : 1;
    const contentStart = start + markerLength;
    if (
      contentStart >= state.posMax ||
      state.src[contentStart] === "$" ||
      (!display && /\s/.test(state.src[contentStart] ?? ""))
    ) {
      return false;
    }

    let index = contentStart;
    while (index < state.posMax) {
      const character = state.src[index];
      if (character === "\\") {
        index += 2;
        continue;
      }
      if (character === "\n" || character === "\r") {
        return false;
      }
      if (character === "$" && !isEscaped(state.src, index)) {
        if (display) {
          if (state.src[index + 1] !== "$") {
            index++;
            continue;
          }
          const content = state.src.slice(contentStart, index);
          if (!content.trim()) {
            return false;
          }
          if (!silent) {
            const token = state.push("math_display", "math", 0);
            token.content = content;
            token.markup = "$$";
          }
          state.pos = index + 2;
          return true;
        }

        const previous = state.src[index - 1] ?? "";
        const following = state.src[index + 1] ?? "";
        const content = state.src.slice(contentStart, index);
        if (
          !content ||
          /\s/.test(previous) ||
          /\d/.test(following)
        ) {
          return false;
        }
        if (!silent) {
          const token = state.push("math_inline", "math", 0);
          token.content = content;
          token.markup = "$";
        }
        state.pos = index + 1;
        return true;
      }
      index++;
    }
    return false;
  };
}

function createMathBlockRule() {
  return function mathBlockRule(
    state: any,
    startLine: number,
    endLine: number,
    silent: boolean
  ): boolean {
    const start = state.bMarks[startLine] + state.tShift[startLine];
    const max = state.eMarks[startLine];
    const firstLine = state.src.slice(start, max);
    if (!/^\$\$/.test(firstLine)) {
      return false;
    }
    const parsed = findMathBlockClose(state, startLine, endLine, firstLine);
    if (!parsed) {
      return false;
    }
    if (silent) {
      return true;
    }
    const token = state.push("math_block", "math", 0);
    token.block = true;
    token.content = parsed.content.trim();
    token.map = [startLine, parsed.nextLine + 1];
    token.markup = "$$";
    state.line = parsed.nextLine + 1;
    return true;
  };
}

function findMathBlockClose(
  state: any,
  startLine: number,
  endLine: number,
  firstLine: string
): { readonly content: string; readonly nextLine: number } | undefined {
  const lines: string[] = [];
  const firstContent = firstLine.slice(2);
  const sameLineClose = findClosingDelimiter(firstContent);
  if (sameLineClose.index >= 0) {
    return {
      content: firstContent.slice(0, sameLineClose.index),
      nextLine: startLine
    };
  }
  if (sameLineClose.invalid) {
    return undefined;
  }
  lines.push(firstContent);

  for (let lineNumber = startLine + 1; lineNumber < endLine; lineNumber++) {
    const lineStart = state.bMarks[lineNumber] + state.tShift[lineNumber];
    const lineEnd = state.eMarks[lineNumber];
    const line = state.src.slice(lineStart, lineEnd);
    const closing = findClosingDelimiter(line);
    if (closing.index >= 0) {
      lines.push(line.slice(0, closing.index));
      return {
        content: lines.join("\n"),
        nextLine: lineNumber
      };
    }
    if (closing.invalid) {
      return undefined;
    }
    lines.push(line);
  }
  return undefined;
}

function findClosingDelimiter(line: string): {
  readonly index: number;
  readonly invalid: boolean;
} {
  let from = 0;
  while (from < line.length) {
    const closing = line.indexOf("$$", from);
    if (closing < 0) {
      return { index: -1, invalid: false };
    }
    if (!isEscaped(line, closing)) {
      if (line.slice(closing + 2).trim() === "") {
        return { index: closing, invalid: false };
      }
      return { index: -1, invalid: true };
    }
    from = closing + 2;
  }
  return { index: -1, invalid: false };
}

function isEscaped(value: string, index: number): boolean {
  let slashes = 0;
  for (
    let cursor = index - 1;
    cursor >= 0 && value[cursor] === "\\";
    cursor--
  ) {
    slashes++;
  }
  return slashes % 2 === 1;
}

function readViewBox(svg: string): { readonly width: number; readonly height: number } | undefined {
  const match = svg.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  const values = match?.[1]?.trim().split(/\s+/).map(Number);
  if (!values || values.length !== 4) {
    return undefined;
  }
  const width = values[2];
  const height = values[3];
  return width && height && width > 0 && height > 0
    ? { width, height }
    : undefined;
}

function toPoints(value: string | undefined, fontSizePt: number): number | undefined {
  const match = value?.trim().match(/^([0-9]+(?:\.[0-9]+)?)([a-z]*)(?:;.*)?$/i);
  if (!match?.[1]) {
    return undefined;
  }
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    return undefined;
  }
  switch (match[2]?.toLowerCase()) {
    case "":
    case "pt":
      return amount;
    case "px":
      return amount * 0.75;
    case "pc":
      return amount * 12;
    case "in":
      return amount * 72;
    case "cm":
      return amount * 72 / 2.54;
    case "mm":
      return amount * 72 / 25.4;
    case "em":
      return amount * fontSizePt;
    case "ex":
      return amount * fontSizePt * 0.5;
    default:
      return undefined;
  }
}

export function markdownMathPageContentWidthPt(
  paper: ExportPaperTheme
): number {
  const pageWidths: Readonly<Record<ExportPaperTheme["pageSize"], number>> = {
    a4: 595.276,
    a5: 419.528,
    a3: 841.89,
    "us-letter": 612
  };
  const margin = parsePageLengthPoints(paper.margin);
  return Math.max(1, pageWidths[paper.pageSize] - 2 * margin);
}

function parsePageLengthPoints(value: string): number {
  const match = /^([0-9]+(?:\.[0-9]+)?)(mm|cm|in|pt)$/i.exec(value.trim());
  if (!match?.[1] || !match[2]) {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      `Cannot convert paper margin "${value}" to points.`
    );
  }
  const amount = Number(match[1]);
  switch (match[2].toLowerCase()) {
    case "mm":
      return amount * 72 / 25.4;
    case "cm":
      return amount * 72 / 2.54;
    case "in":
      return amount * 72;
    case "pt":
      return amount;
    default:
      return amount;
  }
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const MARKDOWN_MATH_PLUGIN_MARKER = Symbol.for("mde.markdown.math.plugin");

function hasMarkdownMathPlugin(markdown: MarkdownIt): boolean {
  return Boolean(
    (markdown as MarkdownIt & {
      [MARKDOWN_MATH_PLUGIN_MARKER]?: boolean;
    })[MARKDOWN_MATH_PLUGIN_MARKER]
  );
}
