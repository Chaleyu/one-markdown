import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

export type TypstFormulaKind = "inline" | "display";

export interface TypstInputChange {
  readonly rangeOffset: number;
  readonly rangeLength: number;
  readonly text: string;
}

export interface CompletedTypstInput {
  readonly start: number;
  readonly end: number;
  readonly kind: TypstFormulaKind;
  /** The complete delimited Markdown source, including opening and closing $. */
  readonly source: string;
}

interface PendingFormula {
  readonly start: number;
  readonly marker: "$" | "$$";
  readonly kind: TypstFormulaKind;
  readonly contentStart: number;
}

const markdownParser = new MarkdownIt({ html: true });

/**
 * Tracks delimiters typed by the user so automatic conversion never searches
 * for arbitrary formulas already present in the document.
 *
 * VS Code exposes no composition event. Callers must therefore avoid treating
 * this result as proof that an IME composition has committed; the native
 * Markdown Editor must be reported as unverified unless the host supplies
 * reliable composition information.
 */
export class TypstInputSession {
  #pending: PendingFormula | undefined;

  get hasPendingFormula(): boolean {
    return this.#pending !== undefined;
  }

  reset(): void {
    this.#pending = undefined;
  }

  observe(
    documentText: string,
    changes: readonly TypstInputChange[]
  ): CompletedTypstInput | undefined {
    // Zero edits carry no user intent; an empty metadata event must not cancel
    // a formula that is still being typed.
    if (changes.length === 0) {
      return undefined;
    }
    if (changes.length !== 1) {
      this.#pending = undefined;
      return undefined;
    }

    const change = changes[0];
    if (!change) {
      return undefined;
    }

    if (this.#pending) {
      return this.#observePending(documentText, change);
    }

    if (change.rangeLength !== 0) {
      return undefined;
    }
    const marker = markerFromInsertion(change.text);
    if (!marker) {
      return undefined;
    }
    if (isEscaped(documentText, change.rangeOffset)) {
      return undefined;
    }

    const kind = marker === "$$" ? "display" : "inline";
    this.#pending = {
      start: change.rangeOffset,
      marker,
      kind,
      contentStart: change.rangeOffset + marker.length
    };
    return undefined;
  }

  #observePending(
    documentText: string,
    change: TypstInputChange
  ): CompletedTypstInput | undefined {
    let pending = this.#pending;
    if (!pending) {
      return undefined;
    }

    const changeEnd = change.rangeOffset + change.rangeLength;
    if (
      pending.marker === "$" &&
      pending.kind === "inline" &&
      change.rangeLength === 0 &&
      change.text === "$" &&
      change.rangeOffset === pending.contentStart &&
      documentText.slice(pending.contentStart, change.rangeOffset) === ""
    ) {
      this.#pending = {
        ...pending,
        marker: "$$",
        kind: "display",
        contentStart: pending.contentStart + 1
      };
      return undefined;
    }
    if (changeEnd <= pending.contentStart) {
      // Editing or deleting the opening marker abandons the pending formula.
      if (
        change.rangeOffset < pending.contentStart &&
        changeEnd > pending.start
      ) {
        this.#pending = undefined;
        return undefined;
      }
      if (changeEnd <= pending.start) {
        const delta = change.text.length - change.rangeLength;
        pending = {
          ...pending,
          start: pending.start + delta,
          contentStart: pending.contentStart + delta
        };
        this.#pending = pending;
      }
      return undefined;
    }

    const closesInline =
      pending.marker === "$" &&
      change.text === "$";
    const closesDisplay =
      pending.marker === "$$" &&
      change.text === "$" &&
      documentText[change.rangeOffset - 1] === "$";
    if (
      change.rangeOffset >= pending.contentStart &&
      change.rangeLength === 0 &&
      (closesInline || closesDisplay)
    ) {
      const end = changeEnd + change.text.length;
      if (
        !isMarkdownLiteralRange(documentText, pending.start, end) &&
        !isEscaped(documentText, pending.start) &&
        !isEscaped(documentText, end - pending.marker.length)
      ) {
        const source = documentText.slice(pending.start, end);
        const bodyStart = pending.marker.length;
        const bodyEnd = source.length - pending.marker.length;
        const body = source.slice(bodyStart, bodyEnd);
        const singleLine = !/[\r\n]/.test(body);
        if (
          body.trim().length > 0 &&
          !body.includes("$") &&
          (pending.kind === "display" || singleLine)
        ) {
          this.#pending = undefined;
          return {
            start: pending.start,
            end,
            kind: pending.kind,
            source
          };
        }
      }
    }

    // Every other edit inside the pending range keeps the session alive. A
    // replacement that crosses the opening marker cancels it.
    if (
      change.rangeOffset < pending.start &&
      changeEnd >= pending.contentStart
    ) {
      this.#pending = undefined;
    }
    return undefined;
  }
}

function markerFromInsertion(text: string): "$" | "$$" | undefined {
  return text === "$" || text === "$$" ? text : undefined;
}

function isEscaped(text: string, offset: number): boolean {
  let backslashes = 0;
  for (let index = offset - 1; index >= 0 && text[index] === "\\"; index -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function isMarkdownLiteralRange(
  source: string,
  start: number,
  end: number
): boolean {
  const tokens = markdownParser.parse(source, {});
  const starts = lineStarts(source);
  return tokens.some(token => tokenContainsLiteralRange(
    source,
    starts,
    token,
    start,
    end
  ));
}

function tokenContainsLiteralRange(
  source: string,
  starts: readonly number[],
  token: Token,
  start: number,
  end: number
): boolean {
  const mapped = tokenRange(source, starts, token);
  if (
    mapped &&
    (
      token.type === "fence" ||
      token.type === "code_block" ||
      token.type === "html_block"
    ) &&
    rangeContains(mapped.start, mapped.end, start, end)
  ) {
    return true;
  }
  if (!mapped || token.type !== "inline" || !token.children) {
    return false;
  }

  const hasCodeSpan = token.children.some(child =>
    child.type === "code_inline"
  );
  if (
    hasCodeSpan &&
    insideInlineCodeSpan(source, mapped.start, mapped.end, start, end)
  ) {
    return true;
  }

  let searchFrom = mapped.start;
  for (const child of token.children) {
    if (child.type !== "html_inline" || !child.content) {
      continue;
    }
    const tagStart = source.indexOf(child.content, searchFrom);
    if (tagStart < 0) {
      continue;
    }
    const tagEnd = tagStart + child.content.length;
    searchFrom = tagEnd;
    if (rangeContains(mapped.start, mapped.end, start, end) &&
      start >= tagStart && end <= tagEnd) {
      return true;
    }
  }
  return false;
}

function tokenRange(
  source: string,
  starts: readonly number[],
  token: Token
): { readonly start: number; readonly end: number } | undefined {
  if (!token.map) {
    return undefined;
  }
  const start = starts[token.map[0]];
  const end = starts[token.map[1]] ?? source.length;
  return start === undefined
    ? undefined
    : { start, end: Math.max(start, end) };
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\n") {
      starts.push(index + 1);
    }
  }
  return starts;
}

function insideInlineCodeSpan(
  source: string,
  blockStart: number,
  blockEnd: number,
  candidateStart: number,
  candidateEnd: number
): boolean {
  const openByLength = new Map<number, number>();
  for (let index = blockStart; index < blockEnd;) {
    if (source[index] !== "`" || isEscaped(source, index)) {
      index += 1;
      continue;
    }
    const runStart = index;
    while (index < blockEnd && source[index] === "`") {
      index += 1;
    }
    const length = index - runStart;
    const open = openByLength.get(length);
    if (open === undefined) {
      openByLength.set(length, runStart);
      continue;
    }
    if (
      candidateStart >= open + length &&
      candidateEnd <= index
    ) {
      return true;
    }
    openByLength.delete(length);
  }
  return false;
}

function rangeContains(
  outerStart: number,
  outerEnd: number,
  innerStart: number,
  innerEnd: number
): boolean {
  return innerStart >= outerStart && innerEnd <= outerEnd;
}
