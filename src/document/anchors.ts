import type Token from "markdown-it/lib/token.mjs";
import { headingsFromTokens, parseTocTokens, type TocHeading } from "./toc";

// Parse only actual Markdown HTML tokens, never Markdown source or code examples.
// Defer the HTML parser until a candidate attribute occurs.
function explicitAnchors(html: string, line: number, add: (target: TocHeading) => void) {
  if (!/\s(?:id|name)\s*=/i.test(html)) return;
  const { parseFragment } = require("parse5") as typeof import("parse5");
  const root = parseFragment(html, { sourceCodeLocationInfo: true });
  const stack = root.childNodes.slice().reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if (!("tagName" in node)) continue;
    const id = node.tagName === "a" ? node.attrs.find(attr => attr.name === "id")?.value : undefined;
    for (const attr of node.attrs) {
      if (attr.name === "name" && attr.value === id) continue;
      if (!attr.value || (attr.name !== "id" && !(node.tagName === "a" && attr.name === "name"))) continue;
      add({
        slug: attr.value, text: "#" + attr.value, level: 0,
        line: line + (node.sourceCodeLocation?.startLine ?? 1) - 1
      });
    }
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
}

export function anchorIndex(tokens: readonly Token[], headings = headingsFromTokens(tokens)) {
  const slugs = new Set<string>();
  for (const heading of headings) slugs.add(heading.slug);
  const duplicates: TocHeading[] = [];
  const ids = new Set<string>();
  const targets = [...headings];
  const add = (target: TocHeading) => {
    if (ids.has(target.slug) || slugs.has(target.slug)) duplicates.push(target);
    else targets.push(target);
    ids.add(target.slug);
  };
  for (const token of tokens) {
    if (!token.map) continue;
    let line = token.map[0];
    if (token.type === "html_block") explicitAnchors(token.content, line, add);
    if (token.type !== "inline" || !token.content.includes("<")) continue;
    for (const child of token.children ?? []) {
      if (child.type === "html_inline") {
        const start = child.meta?.sourceLine;
        explicitAnchors(child.content, start === undefined ? line : token.map[0] + start, add);
      }
      if (child.type === "hardbreak" || child.type === "softbreak") line++;
    }
  }
  return {
    targets, duplicates,
    has: (fragment: string) => ids.has(fragment) || slugs.has(fragment.toLowerCase())
  };
}

export function documentAnchors(source: string) {
  return anchorIndex(parseTocTokens(source));
}
