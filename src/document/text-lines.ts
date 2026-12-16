export interface TextLine {
  readonly content: string;
  readonly start: number;
  readonly contentEnd: number;
  readonly end: number;
  readonly ending: string;
}

export interface ReplacementEdit {
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

export function applyReplacementEdits(
  text: string,
  edits: readonly ReplacementEdit[]
): string {
  if (!edits.length) return text;
  if (edits.length === 1) {
    const edit = edits[0]!;
    return text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
  }
  // Lint and formatter edits already arrive in source order.
  const ordered = edits.every((edit, i) => !i || edits[i - 1]!.start < edit.start)
    ? edits : [...edits].sort((a, b) => a.start - b.start);
  let cursor = 0;
  const parts: string[] = [];
  for (const [i, edit] of ordered.entries()) {
    if (edit.start < cursor || edit.end < edit.start || edit.end > text.length ||
        (i && edit.start === ordered[i - 1]!.start)) {
      // Preserve caller order for ties and sequential semantics for overlapping edits.
      for (const item of [...edits].sort((a, b) => b.start - a.start)) {
        text = text.slice(0, item.start) + item.newText + text.slice(item.end);
      }
      return text;
    }
    parts.push(text.slice(cursor, edit.start), edit.newText);
    cursor = edit.end;
  }
  parts.push(text.slice(cursor));
  return parts.join("");
}

export function splitTextLines(text: string): TextLine[] {
  const lines: TextLine[] = [];
  let start = 0;

  while (start < text.length) {
    const newline = text.indexOf("\n", start);
    if (newline < 0) {
      lines.push({
        content: text.slice(start),
        start,
        contentEnd: text.length,
        end: text.length,
        ending: ""
      });
      break;
    }

    const hasCarriageReturn = newline > start && text[newline - 1] === "\r";
    const contentEnd = hasCarriageReturn ? newline - 1 : newline;
    lines.push({
      content: text.slice(start, contentEnd),
      start,
      contentEnd,
      end: newline + 1,
      ending: hasCarriageReturn ? "\r\n" : "\n"
    });
    start = newline + 1;
  }

  return lines;
}

export function preferredLineEnding(text: string): string {
  const lineBreak = text.match(/\r\n|\n|\r/);
  return lineBreak?.[0] === "\r\n" ? "\r\n" : "\n";
}
