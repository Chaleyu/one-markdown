import type MarkdownIt from "markdown-it";
import type StateInline from "markdown-it/lib/rules_inline/state_inline.mjs";
import type StateBlock from "markdown-it/lib/rules_block/state_block.mjs";

// Share display math boundaries without loading the PDF renderer in the editor.
export function installMathBlockRule(markdown: MarkdownIt): void {
  markdown.block.ruler.before(
    "fence",
    "mde_math_block",
    mathBlockRule,
    { alt: ["paragraph", "reference", "blockquote", "list"] }
  );
}

function mathBlockRule(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean
): boolean {
  const start = state.bMarks[startLine]! + state.tShift[startLine]!;
  const max = state.eMarks[startLine]!;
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
}

function findMathBlockClose(
  state: StateBlock,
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
    const lineStart = state.bMarks[lineNumber]! + state.tShift[lineNumber]!;
    const lineEnd = state.eMarks[lineNumber]!;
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

export function isEscaped(value: string, index: number): boolean {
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

export function createMathInlineRule() {
  return function mathInlineRule(state: StateInline, silent: boolean): boolean {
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
