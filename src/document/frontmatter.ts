export interface FrontMatterRange {
  readonly startLine: 0;
  readonly endLine: number;
  readonly startOffset: 0;
  readonly endOffset: number;
}

/**
 * Finds only a leading, closed YAML front matter boundary. This helper does
 * not parse YAML values or accept front matter later in the document.
 */
export function findFrontMatterRange(
  content: string
): FrontMatterRange | undefined {
  const firstBreak = content.indexOf("\n");
  if (firstBreak < 0 || content.slice(0, firstBreak).trim() !== "---") return undefined;
  let start = firstBreak + 1;
  for (let index = 1; start < content.length; index++) {
    const newline = content.indexOf("\n", start);
    const end = newline < 0 ? content.length : newline - Number(content[newline - 1] === "\r");
    const value = content.slice(start, end).trim();
    if (value === "---" || value === "...") {
      return { startLine: 0, endLine: index, startOffset: 0, endOffset: end };
    }
    if (newline < 0) break;
    start = newline + 1;
  }
  return undefined;
}

export function blankFrontMatterLines(content: string): string {
  const range = findFrontMatterRange(content);
  if (!range) {
    return content;
  }
  const header = content.slice(0, range.endOffset).replace(/\r\n/g, "\n");
  const blank = header.replace(/[^\n]+/g, line => " ".repeat(line.length));
  return blank + content.slice(range.endOffset).replace(/\r\n/g, "\n");
}
