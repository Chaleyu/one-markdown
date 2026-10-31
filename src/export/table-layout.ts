import { MarkdownExportError, type ExportPaperTheme } from "./types";

export interface ExportTableLayout {
  readonly columns: number;
  readonly insetPt: number;
  readonly minimumContentWidthPt: number;
  readonly message: string;
  readonly line?: number;
}

export function tableLayoutFailureMessage(message: string, line?: number): string {
  return `MDE_TABLE_LAYOUT_OVERFLOW(line=${line ?? "none"}): ${message}`;
}

export function assertSupportedTableText(value: string, line?: number): void {
  // The bundled SC/Math/Mono fonts do not cover emoji presentation. Do not let
  // those cells become a successful PDF containing .notdef boxes or NUL text.
  if (/\p{Emoji_Presentation}|[\uFE0F\u20E3]/u.test(value)) {
    throw new MarkdownExportError(
      "table-glyph-unsupported",
      `PDF table${line === undefined ? "" : ` at Markdown line ${line + 1}`} contains emoji presentation that the bundled fonts cannot render reliably. Use text instead.`,
      line
    );
  }
}

/** Converts only our own diagnostic marker; unrelated Typst failures stay intact. */
export function readTableLayoutError(error: unknown): MarkdownExportError | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const match = /MDE_TABLE_LAYOUT_OVERFLOW\(line=(\d+|none)\): ([^"\r\n]+)/.exec(message);
  if (!match) return undefined;
  return new MarkdownExportError("table-layout-overflow", match[2]!.replace(/\\+$/, ""), match[1] === "none" ? undefined : Number(match[1]));
}

export function planExportTableLayout(
  columns: number,
  paper: ExportPaperTheme,
  line?: number
): ExportTableLayout {
  const widths: Record<ExportPaperTheme["pageSize"], number> = {
    a4: 595.276, a5: 419.528, a3: 841.89, "us-letter": 612
  };
  const margin = /^([0-9.]+)(mm|cm|in|pt)$/.exec(paper.margin);
  const units: Record<string, number> = { mm: 72 / 25.4, cm: 72 / 2.54, in: 72, pt: 1 };
  const available = widths[paper.pageSize] - 2 * Number(margin?.[1]) * (units[margin?.[2] ?? ""] ?? 0);
  const minimumContentWidthPt = 2 * paper.fontSizePt;
  const insetPt = available / columns - 10 >= minimumContentWidthPt ? 5 : 2;
  const message = `PDF table${line === undefined ? "" : ` at Markdown line ${line + 1}`} cannot fit readable cells. Use fewer columns, a larger page, or move wide rich content outside the table.`;
  if (!Number.isInteger(columns) || columns < 1 || !Number.isFinite(available) ||
      available / columns - 2 * insetPt < minimumContentWidthPt) {
    throw new MarkdownExportError("table-layout-overflow", message, line);
  }
  return { columns, insetPt, minimumContentWidthPt, message, line };
}

/** Measures with the actual local fonts and container width inside Typst. */
export function tableLayoutDefinitions(layout: ExportTableLayout): string {
  return [
    `let mde-table-width = mde-table-size.width / ${layout.columns} - ${2 * layout.insetPt}pt`,
    `if mde-table-width < ${layout.minimumContentWidthPt}pt { panic(${JSON.stringify(tableLayoutFailureMessage(layout.message, layout.line))}) }`,
    "let mde-table-atom(body, message) = context {",
    "  if measure(body).width > mde-table-width { panic(message) }",
    "  body",
    "}",
    "let mde-table-wrap(value, message, code: false) = context {",
    "  let render(s) = if code { raw(s) } else { text(s) }",
    "  let current = \"\"",
    // Prefer spaces for prose; split an overlong word/code only at graphemes.
    "  let words = if code { (value,) } else { value.split(\" \").enumerate().map(((i, word)) => if i == 0 { word } else { \" \" + word }) }",
    "  for word in words {",
    "    if measure(render(current + word)).width <= mde-table-width { current += word } else {",
    "      if current != \"\" { render(current); linebreak(justify: false); current = \"\" }",
    "      for cluster in word.clusters() {",
    "        if measure(render(cluster)).width > mde-table-width { panic(message) }",
    "        if current != \"\" and measure(render(current + cluster)).width > mde-table-width {",
    "          render(current); linebreak(justify: false); current = cluster",
    "        } else { current += cluster }",
    "      }",
    "    }",
    "  }",
    "  render(current)",
    "}"
  ].join("\n");
}
