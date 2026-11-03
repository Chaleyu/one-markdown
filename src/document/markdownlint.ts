import {
  applyFix,
  type Configuration,
  type LintError
} from "markdownlint";
import { lint } from "markdownlint/promise";
import MarkdownIt from "markdown-it";

import {
  preferredLineEnding,
  splitTextLines,
  type ReplacementEdit
} from "./text-lines";

export type MarkdownlintConfig = Record<string, unknown>;

interface SourceRange {
  readonly start: number;
  readonly end: number;
}

const sourceParser = new MarkdownIt({ html: true });

export const SAFE_FIX_RULES = new Set([
  "MD009",
  "MD010",
  "MD012",
  "MD018",
  "MD019",
  "MD020",
  "MD021",
  "MD022",
  "MD023",
  "MD027",
  "MD030",
  "MD031",
  "MD032",
  "MD047",
  "MD058"
]);

export interface MarkdownlintAnalysis {
  readonly errors: readonly LintError[];
  readonly safeFixableErrors: readonly LintError[];
  readonly appliedRules: readonly string[];
}

export interface SafeFixResult extends MarkdownlintAnalysis {
  readonly output: string;
  readonly edits: readonly ReplacementEdit[];
}

interface NormalizedFixInfo {
  readonly lineNumber: number;
  readonly editColumn: number;
  readonly deleteCount: number;
  readonly insertText: string;
}

export async function analyzeMarkdown(
  content: string,
  config: MarkdownlintConfig
): Promise<MarkdownlintAnalysis> {
  const result = await lint({
    strings: { document: content },
    config: {
      MD013: false,
      MD052: {
        shortcut_syntax: true
      },
      ...config
    } as Configuration,
    noInlineConfig: false
  });
  const errors = Object.values(result).flat();
  const lines = splitTextLines(content);
  const protectedRanges = findProtectedRanges(content, lines);
  const safeErrors = errors.filter(error =>
    isSafeFixable(error) &&
    !isFixInProtectedRange(error, lines, protectedRanges)
  );
  return {
    errors,
    safeFixableErrors: safeErrors,
    appliedRules: uniqueRules(safeErrors)
  };
}

export async function applySafeMarkdownlintFixes(
  content: string,
  config: MarkdownlintConfig
): Promise<SafeFixResult> {
  const analysis = await analyzeMarkdown(content, config);
  const edits = createSafeFixEdits(content, analysis.safeFixableErrors);
  return {
    ...analysis,
    output: applyReplacementEdits(content, edits),
    edits
  };
}

export function createSafeFixEdits(
  content: string,
  errors: readonly LintError[]
): ReplacementEdit[] {
  const lines = splitTextLines(content);
  const protectedRanges = findProtectedRanges(content, lines);
  const lineEnding = preferredLineEnding(content);
  const fixesByLine = new Map<number, NormalizedFixInfo[]>();

  for (const error of errors) {
    const fixInfo = error.fixInfo;
    if (
      !fixInfo ||
      !isSafeFixable(error) ||
      isFixInProtectedRange(error, lines, protectedRanges)
    ) {
      continue;
    }
    const normalized: NormalizedFixInfo = {
      lineNumber: fixInfo.lineNumber ?? error.lineNumber,
      editColumn: fixInfo.editColumn ?? 1,
      deleteCount: fixInfo.deleteCount ?? 0,
      insertText: fixInfo.insertText ?? ""
    };
    const lineFixes = fixesByLine.get(normalized.lineNumber) ?? [];
    lineFixes.push(normalized);
    fixesByLine.set(normalized.lineNumber, lineFixes);
  }

  const edits: ReplacementEdit[] = [];
  for (const [lineNumber, lineFixes] of fixesByLine) {
    const line = lines[lineNumber - 1];
    if (!line) {
      continue;
    }

    const deduplicated = lineFixes
      .filter((fix, index, values) => values.findIndex(other =>
        other.editColumn === fix.editColumn &&
        other.deleteCount === fix.deleteCount &&
        other.insertText === fix.insertText
      ) === index)
      .sort((left, right) =>
        Number(left.deleteCount === -1) - Number(right.deleteCount === -1) ||
        right.editColumn - left.editColumn ||
        right.insertText.length - left.insertText.length
      );

    if (deduplicated.some(fix => fix.deleteCount === -1)) {
      edits.push({
        start: line.start,
        end: line.end,
        newText: ""
      });
      continue;
    }

    let replacement: string | null = line.content;
    let lastEditIndex = -1;
    for (const fix of deduplicated) {
      const editIndex = fix.editColumn - 1;
      if (
        editIndex + fix.deleteCount <=
        lastEditIndex - (fix.deleteCount > 0 ? 0 : 1)
      ) {
        continue;
      }
      replacement = replacement === null
        ? null
        : applyFix(replacement, fix, lineEnding);
      lastEditIndex = editIndex;
    }

    if (replacement !== null && replacement !== line.content) {
      edits.push({
        start: line.start,
        end: line.contentEnd,
        newText: replacement
      });
    }
  }

  return edits.sort((left, right) => left.start - right.start);
}

export function isSafeFixable(error: LintError): boolean {
  return Boolean(error.fixInfo) &&
    error.ruleNames.some((name: string) => SAFE_FIX_RULES.has(name));
}

export function uniqueRules(errors: readonly LintError[]): string[] {
  return Array.from(new Set(errors.flatMap(error => error.ruleNames))).sort();
}

function applyReplacementEdits(
  content: string,
  edits: readonly ReplacementEdit[]
): string {
  let output = content;
  for (const edit of [...edits].sort((left, right) => right.start - left.start)) {
    output = output.slice(0, edit.start) + edit.newText + output.slice(edit.end);
  }
  return output;
}

function findProtectedRanges(
  content: string,
  lines: ReturnType<typeof splitTextLines>
): SourceRange[] {
  const ranges: SourceRange[] = [];
  for (const token of sourceParser.parse(content, {})) {
    if (
      (token.type === "fence" ||
        token.type === "code_block" ||
        token.type === "html_block") &&
      token.map
    ) {
      const start = lines[token.map[0]];
      const end = lines[Math.min(token.map[1] - 1, lines.length - 1)];
      if (start && end) {
        ranges.push({ start: start.start, end: end.contentEnd });
      }
    }
  }

  for (const line of lines) {
    ranges.push(...findInlineCodeRanges(line.content, line.start));
  }
  ranges.push(...findHtmlRanges(content));
  return mergeRanges(ranges);
}

function findInlineCodeRanges(
  line: string,
  lineOffset: number
): SourceRange[] {
  const ranges: SourceRange[] = [];
  let index = 0;
  while (index < line.length) {
    if (line[index] === "\\") {
      index += 2;
      continue;
    }
    if (line[index] !== "`") {
      index++;
      continue;
    }

    const markerLength = countRun(line, index, "`");
    let search = index + markerLength;
    let closing = -1;
    while (search < line.length) {
      const candidate = line.indexOf("`", search);
      if (candidate < 0) {
        break;
      }
      if (
        !isEscaped(line, candidate) &&
        countRun(line, candidate, "`") === markerLength
      ) {
        closing = candidate;
        break;
      }
      search = candidate + countRun(line, candidate, "`");
    }
    if (closing < 0) {
      index += markerLength;
      continue;
    }
    ranges.push({
      start: lineOffset + index,
      end: lineOffset + closing + markerLength
    });
    index = closing + markerLength;
  }
  return ranges;
}

function findHtmlRanges(content: string): SourceRange[] {
  const ranges: SourceRange[] = [];
  const patterns = [
    /<!--[\s\S]*?-->/g,
    /<(?:pre|code|kbd|samp|script|style|textarea)\b[^>]*>[\s\S]*?<\/[^>]+>/gi,
    /<[A-Za-z][^>]*>/g
  ];
  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern)) {
      if (match.index !== undefined) {
        ranges.push({
          start: match.index,
          end: match.index + match[0].length
        });
      }
    }
  }
  return ranges;
}

function isFixInProtectedRange(
  error: LintError,
  lines: ReturnType<typeof splitTextLines>,
  ranges: readonly SourceRange[]
): boolean {
  const fix = error.fixInfo;
  if (!fix) {
    return false;
  }
  const lineNumber = fix.lineNumber ?? error.lineNumber;
  const line = lines[lineNumber - 1];
  if (!line) {
    return true;
  }

  if (fix.deleteCount === -1) {
    return ranges.some(range =>
      line.start < range.end && line.end > range.start
    );
  }

  const start = line.start + Math.max(0, (fix.editColumn ?? 1) - 1);
  const deleteCount = Math.max(0, fix.deleteCount ?? 0);
  if (deleteCount === 0) {
    return ranges.some(range => start > range.start && start < range.end);
  }
  const end = start + deleteCount;
  return ranges.some(range => start < range.end && end > range.start);
}

function mergeRanges(ranges: readonly SourceRange[]): SourceRange[] {
  const sorted = [...ranges].sort((left, right) => left.start - right.start);
  const merged: SourceRange[] = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && range.start <= previous.end) {
      merged[merged.length - 1] = {
        start: previous.start,
        end: Math.max(previous.end, range.end)
      };
    } else {
      merged.push(range);
    }
  }
  return merged;
}

function countRun(value: string, start: number, character: string): number {
  let end = start;
  while (value[end] === character) {
    end++;
  }
  return end - start;
}

function isEscaped(value: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}
