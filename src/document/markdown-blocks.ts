import MarkdownIt from "markdown-it";

import { blankFrontMatterLines } from "./frontmatter";

export interface MarkdownBlockRange {
  readonly startLine: number;
  readonly endLine: number;
  readonly type: string;
}

const blockParser = new MarkdownIt({ html: true });

const FORMATTABLE_BLOCKS = new Set([
  "paragraph_open",
  "heading_open",
  "blockquote_open",
  "bullet_list_open",
  "ordered_list_open",
  "table_open",
  "fence",
  "code_block",
  "hr"
]);

/**
 * Returns top-level Markdown blocks using MarkdownIt's source maps. Range
 * formatting uses these boundaries so a selection never cuts a paragraph,
 * list, table or fence in half. Raw HTML and math blocks are deliberately
 * excluded: formatting them as Markdown fragments could change literals.
 */
export function topLevelMarkdownBlocks(
  source: string
): MarkdownBlockRange[] {
  const tokens = blockParser.parse(blankFrontMatterLines(source), {});
  const blocks: MarkdownBlockRange[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (
      token.level !== 0 ||
      !token.map ||
      !FORMATTABLE_BLOCKS.has(token.type)
    ) {
      continue;
    }
    const [startLine, endLine] = token.map;
    if (endLine <= startLine) {
      continue;
    }
    const key = `${startLine}:${endLine}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    blocks.push({
      startLine,
      endLine,
      type: token.type
    });
  }
  return blocks.sort((left, right) => left.startLine - right.startLine);
}
