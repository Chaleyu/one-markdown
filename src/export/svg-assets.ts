import type { ExportPaperTheme } from "./types";
import { MarkdownExportError } from "./types";

export function materializeDiagramSvg(
  svg: string,
  paper: ExportPaperTheme
): string {
  const replacements: ReadonlyArray<readonly [RegExp, string]> = [
    [/#ffffffd1/gi, paper.diagramBackground],
    [/#ffffffcc/gi, paper.diagramBackground],
    [/#ffffff/gi, paper.diagramBackground],
    [/#fff\b/gi, paper.diagramBackground],
    [/#000\b/gi, paper.foreground],
    [/#f6f8fa/gi, paper.surface],
    [/#f3f3f3/gi, paper.surface],
    [/#1f1f1f/gi, paper.foreground],
    [/#1f2328/gi, paper.foreground],
    [/#59636e/gi, paper.muted],
    [/#0969da/gi, paper.accent],
    [/#888888/gi, paper.border],
    [/#d0d7de/gi, paper.border],
    [/#111827/gi, paper.foreground]
  ];
  let output = svg;
  for (const [pattern, replacement] of replacements) {
    output = output.replace(pattern, replacement);
  }
  return sanitizeStandaloneSvg(output);
}

export function sanitizeStandaloneSvg(
  svg: string,
  options: { readonly stripForeignObject?: boolean } = {}
): string {
  if (!/^\s*<svg\b/i.test(svg)) {
    throw new MarkdownExportError(
      "invalid-svg",
      "The SVG asset does not start with an <svg> root."
    );
  }
  if (!options.stripForeignObject && /<foreignObject\b/i.test(svg)) {
    throw new MarkdownExportError(
      "unsupported-svg",
      "SVG assets containing foreignObject are not supported in PDF export."
    );
  }
  const importMatch = svg.match(/@import\b[^;]*(?:;|$)/i);
  if (importMatch) {
    throw new MarkdownExportError(
      "svg-import",
      `SVG export assets may not use @import: ${importMatch[0].trim()}`
    );
  }
  const withoutActiveContent = svg
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, "");
  validateSvgReferences(withoutActiveContent);
  return withoutActiveContent;
}

function validateSvgReferences(svg: string): void {
  const ids = new Set<string>();
  for (const match of svg.matchAll(/\bid\s*=\s*(["'])(.*?)\1/gi)) {
    const id = match[2];
    if (id) {
      ids.add(id);
    }
  }

  for (const match of svg.matchAll(/\b(?:href|xlink:href)\s*=\s*(["'])(.*?)\1/gi)) {
    const value = match[2]?.trim() ?? "";
    if (!value) {
      continue;
    }
    validateFragmentReference(value, ids, "SVG href");
  }
  for (const match of svg.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) {
    const value = match[2]?.trim() ?? "";
    validateFragmentReference(value, ids, "SVG url()");
  }
}

function validateFragmentReference(
  value: string,
  ids: ReadonlySet<string>,
  source: string
): void {
  if (!value.startsWith("#")) {
    throw new MarkdownExportError(
      "non-fragment-svg-reference",
      `${source} may reference only an internal fragment, received "${value}".`
    );
  }
  const id = value.slice(1);
  if (!id || !ids.has(id)) {
    throw new MarkdownExportError(
      "missing-svg-fragment",
      `${source} references missing SVG fragment "${value}".`
    );
  }
}
