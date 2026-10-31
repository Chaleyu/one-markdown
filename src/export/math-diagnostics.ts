import { MarkdownExportError } from "./types";

/**
 * Rejects MathJax results that represent a TeX error or cannot be measured as
 * a real formula. MathJax normally throws for invalid input once the
 * `noerrors` and `noundefined` packages are disabled; this check is the
 * boundary guard for any future formatter or package-path regression.
 */
export function assertValidMathJaxSvg(svg: string): void {
  if (
    /data-mml-node\s*=\s*(["'])merror\1/i.test(svg) ||
    /\bclass\s*=\s*(["'])[^"']*\bmerror\b[^"']*\1/i.test(svg)
  ) {
    const reason = readMathJaxErrorReason(svg);
    throw new MarkdownExportError(
      "invalid-math",
      reason
        ? `MathJax could not render the formula: ${reason}.`
        : "MathJax produced an error node instead of a complete formula."
    );
  }

  if (!hasPositiveSvgDimension(svg, "width") || !hasPositiveSvgDimension(svg, "height")) {
    throw new MarkdownExportError(
      "invalid-math",
      "MathJax produced an SVG without usable formula dimensions."
    );
  }
}

/**
 * Adds the Markdown source line selected by the export wrapper. MathJax
 * renders a TeX fragment and cannot infer the surrounding token location.
 */
export function withMarkdownExportLine(
  error: unknown,
  line: number | undefined
): unknown {
  if (
    !(error instanceof MarkdownExportError) ||
    line === undefined ||
    !Number.isInteger(line) ||
    line < 0 ||
    error.line !== undefined
  ) {
    return error;
  }
  return new MarkdownExportError(error.code, error.message, line);
}

function readMathJaxErrorReason(svg: string): string | undefined {
  const match = svg.match(/\bdata-mjx-error\s*=\s*(["'])(.*?)\1/is);
  const value = match?.[2];
  if (!value) {
    return undefined;
  }
  const plainText = decodeHtmlEntities(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plainText
    ? plainText.slice(0, 300).replace(/[.!?]$/, "")
    : undefined;
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      decodeCodePoint(Number.parseInt(code, 16))
    )
    .replace(/&#([0-9]+);/g, (_, code: string) =>
      decodeCodePoint(Number.parseInt(code, 10))
    )
    .replace(/&amp;/gi, "&");
}

function decodeCodePoint(codePoint: number): string {
  return Number.isInteger(codePoint) &&
    codePoint > 0 &&
    codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : "\uFFFD";
}

function hasPositiveSvgDimension(svg: string, name: "width" | "height"): boolean {
  const match = svg.match(
    new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i")
  );
  const amount = Number(match?.[1]?.trim().match(/^[-+]?[0-9]+(?:\.[0-9]+)?/)?.[0]);
  return Number.isFinite(amount) && amount > 0;
}
