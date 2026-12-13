import {
  applyFix,
  type Configuration,
  type LintError
} from "markdownlint";
import { lint } from "markdownlint/promise";
import { blankFrontMatterLines, findFrontMatterRange } from "./frontmatter";
import { installMathBlockRule, isEscaped } from "./markdown-math-block";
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
installMathBlockRule(sourceParser);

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
  if (!errors.some(isSafeFixable)) return { errors, safeFixableErrors: [], appliedRules: [] };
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
  const edits = buildSafeEdits(content, analysis.safeFixableErrors);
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
  if (!errors.length) return [];
  const lines = splitTextLines(content);
  const protectedRanges = findProtectedRanges(content, lines);
  return buildSafeEdits(content, errors.filter(error =>
    isSafeFixable(error) && !isFixInProtectedRange(error, lines, protectedRanges)), lines);
}

// Call only with errors checked against this exact source and its protected ranges.
function buildSafeEdits(
  content: string, errors: readonly LintError[], lines?: ReturnType<typeof splitTextLines>
): ReplacementEdit[] {
  if (!errors.length) return [];
  lines ??= splitTextLines(content);
  const lineEnding = preferredLineEnding(content);
  const fixesByLine = new Map<number, NormalizedFixInfo[]>();

  for (const error of errors) {
    const fixInfo = error.fixInfo!;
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

    if (lineFixes.some(fix => fix.deleteCount === -1)) {
      edits.push({
        start: line.start,
        end: line.end,
        newText: ""
      });
      continue;
    }

    let replacement: string | null = line.content;
    let lastEditIndex = Infinity;
    lineFixes.sort((a, b) => b.editColumn - a.editColumn || b.insertText.length - a.insertText.length);
    for (const fix of lineFixes) {
      const editIndex = fix.editColumn - 1;
      if (editIndex + fix.deleteCount > lastEditIndex || editIndex === lastEditIndex) continue;
      replacement = applyFix(replacement, fix, lineEnding);
      if (replacement === null) break;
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
  const names = new Set<string>();
  for (const error of errors) for (const name of error.ruleNames) names.add(name);
  return [...names].sort();
}

function applyReplacementEdits(
  content: string,
  edits: readonly ReplacementEdit[]
): string {
  if (!edits.length) return content;
  const parts: string[] = [];
  let start = 0;
  for (const edit of edits) {
    parts.push(content.slice(start, edit.start), edit.newText);
    start = edit.end;
  }
  parts.push(content.slice(start));
  return parts.join("");
}

function findProtectedRanges(
  content: string,
  lines: ReturnType<typeof splitTextLines>
): SourceRange[] {
  const ranges: SourceRange[] = [];
  const header = findFrontMatterRange(content);
  if (header) ranges.push({ start: 0, end: lines[header.endLine]!.end });
  for (const token of sourceParser.parse(header ? blankFrontMatterLines(content) : content, {})) {
    if (
      (token.type === "math_block" ||
        token.type === "fence" ||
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

  if (content.includes("`")) {
    for (const line of lines) {
      if (!line.content.includes("`")) continue;
      for (const range of findInlineCodeRanges(line.content, line.start)) ranges.push(range);
    }
  }
  if (content.includes("<")) {
    for (const range of findHtmlRanges(content)) ranges.push(range);
  }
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
      const length = countRun(line, candidate, "`");
      if (!isEscaped(line, candidate) && length === markerLength) {
        closing = candidate;
        break;
      }
      search = candidate + length;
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
    /<(pre|code|kbd|samp|script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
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

  const wholeLine = fix.deleteCount === -1;
  const start = wholeLine ? line.start : line.start + (fix.editColumn ?? 1) - 1;
  const end = wholeLine ? line.end : start + (fix.deleteCount ?? 0);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < line.start || end < start || (!wholeLine && end > line.contentEnd)) return true;
  let lo = 0, hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ranges[mid]!.end <= start) lo = mid + 1;
    else hi = mid;
  }
  const next = ranges[lo];
  return !!next && next.start < end;
}

function mergeRanges(ranges: SourceRange[]): SourceRange[] {
  const sorted = ranges.sort((left, right) => left.start - right.start);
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
