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
