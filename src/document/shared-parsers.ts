import type MarkdownIt from "markdown-it";
import { installMathBlockRule } from "./markdown-math-block";

// Keep rule sets private. Load the Node runtime only on the first actual parse.
export function lazyParser(configure?: (parser: MarkdownIt) => void) {
  let cached: MarkdownIt | undefined;
  return () => {
    if (!cached) {
      const Markdown = require("markdown-it") as typeof MarkdownIt;
      const parser = new Markdown({ html: true });
      configure?.(parser);
      cached = parser;
    }
    return cached;
  };
}

// Webviews that only use unrelated helpers can omit both parser factories.
const plain = /* @__PURE__ */ lazyParser();
const mathBlocks = /* @__PURE__ */ lazyParser(installMathBlockRule);

export function parseMarkdown(source: string) {
  return plain().parse(source, {});
}

export function parseWithMathBlocks(source: string) {
  return mathBlocks().parse(source, {});
}
