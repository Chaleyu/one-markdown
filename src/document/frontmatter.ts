import { splitTextLines } from "./text-lines";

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
  const lines = splitTextLines(content);
  const opening = lines[0]?.content.replace(/^\uFEFF/, "");
  if (opening?.trim() !== "---") {
    return undefined;
  }
  for (let index = 1; index < lines.length; index += 1) {
    const value = lines[index]?.content.trim();
    if (value === "---" || value === "...") {
      const line = lines[index];
      if (!line) {
        return undefined;
      }
      return {
        startLine: 0,
        endLine: index,
        startOffset: 0,
        endOffset: line.contentEnd
      };
    }
  }
  return undefined;
}

export function blankFrontMatterLines(content: string): string {
  const range = findFrontMatterRange(content);
  if (!range) {
    return content;
  }
  const lines = splitTextLines(content);
  return lines.map((line, index) =>
    index <= range.endLine ? " ".repeat(line.content.length) : line.content
  ).join("\n") + (content.endsWith("\n") ? "\n" : "");
}
