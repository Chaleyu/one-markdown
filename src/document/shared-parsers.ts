import MarkdownIt from "markdown-it";
import { installMathBlockRule } from "./markdown-math-block";

// Keep rule sets private. Each parse gets a fresh environment and token stream.
let plain: MarkdownIt | undefined;
let mathBlocks: MarkdownIt | undefined;

export function parseMarkdown(source: string) {
  plain ??= new MarkdownIt({ html: true });
  return plain.parse(source, {});
}

export function parseWithMathBlocks(source: string) {
  if (!mathBlocks) {
    mathBlocks = new MarkdownIt({ html: true });
    installMathBlockRule(mathBlocks);
  }
  return mathBlocks.parse(source, {});
}
