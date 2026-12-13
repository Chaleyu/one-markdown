import { MarkdownExportError, type ExportPaperTheme } from "./types";

export const DEFAULT_EXPORT_PAPER: Readonly<ExportPaperTheme> = {
  pageSize: "a4",
  margin: "18mm",
  fontSizePt: 10.5,
  background: "#ffffff",
  foreground: "#1f2328",
  heading: "#0969da",
  muted: "#59636e",
  border: "#d0d7de",
  accent: "#0969da",
  surface: "#f6f8fa",
  codeBackground: "#f1f3f5",
  codeForeground: "#1f2328",
  inlineCode: "#0550ae",
  tableHeader: "#e8f0fe",
  diagramBackground: "#ffffff",
  pageNumbers: false,
  header: "",
  footer: "",
  title: "",
  author: "",
  keywords: "",
  outlineDepth: 6,
  language: "",
  headerAlign: "center",
  footerAlign: "center",
  headerFontSizePt: 8,
  footerFontSizePt: 8,
  headerAscentPt: 0,
  footerDescentPt: 0,
  pageNumberFormat: "number",
  bodyFontFamily: process.platform === "darwin" ? "Arial Unicode MS"
    : process.platform === "win32" ? "Microsoft YaHei" : "WenQuanYi Zen Hei",
  monoFontFamily: "JetBrains Mono",
  mathFontFamily: "Noto Sans Math"
};

export function resolvePaperTheme(
  overrides: Partial<ExportPaperTheme> = {}
): ExportPaperTheme {
  const paper = { ...DEFAULT_EXPORT_PAPER, ...overrides };
  for (const [name, value] of Object.entries({
    background: paper.background,
    foreground: paper.foreground,
    heading: paper.heading,
    muted: paper.muted,
    border: paper.border,
    accent: paper.accent,
    surface: paper.surface,
    codeBackground: paper.codeBackground,
    codeForeground: paper.codeForeground,
    inlineCode: paper.inlineCode,
    tableHeader: paper.tableHeader,
    diagramBackground: paper.diagramBackground
  })) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      throw new MarkdownExportError(
        "invalid-paper-theme",
        `Paper color "${name}" must be a six-digit hex color.`
      );
    }
  }
  for (const value of [paper.subtitle, paper.watermark]) {
    if (value !== undefined && (typeof value !== "string" || value.length > 100 || /[\r\n\0]/.test(value))) {
      throw new MarkdownExportError("invalid-paper-theme", "Use a single line of up to 100 characters.");
    }
  }
  for (const name of ["header", "footer"] as const) {
    const value = paper[name];
    if (
      typeof value !== "string" ||
      value.length > 400 ||
      /[\r\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
    ) {
      throw new MarkdownExportError(
        "invalid-paper-theme",
        `Paper ${name} must be at most 400 characters with no control characters other than newline.`
      );
    }
  }
  for (const name of ["title", "author", "keywords"] as const) {
    const value = paper[name];
    if (
      typeof value !== "string" ||
      value.length > 200 ||
      /[\r\n\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
    ) {
      throw new MarkdownExportError(
        "invalid-paper-theme",
        `Paper ${name} must be a single line of at most 200 characters.`
      );
    }
  }
  if (
    typeof paper.language !== "string" ||
    (paper.language !== "" &&
      !/^[A-Za-z]{2,3}(?:-(?:[A-Za-z]{2}|[0-9]{3}))?$/.test(paper.language))
  ) {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      'Paper language must be empty or a BCP-47-like tag such as "zh" or "en-US".'
    );
  }
  for (const name of ["headerAlign", "footerAlign"] as const) {
    if (!["left", "center", "right"].includes(paper[name])) {
      throw new MarkdownExportError(
        "invalid-paper-theme",
        `Paper ${name} must be left, center or right.`
      );
    }
  }
  for (const name of ["headerFontSizePt", "footerFontSizePt"] as const) {
    if (
      !Number.isFinite(paper[name]) ||
      paper[name] < 6 ||
      paper[name] > 12
    ) {
      throw new MarkdownExportError(
        "invalid-paper-theme",
        `Paper ${name} must be between 6 and 12 points.`
      );
    }
  }
  for (const name of ["headerAscentPt", "footerDescentPt"] as const) {
    if (
      !Number.isFinite(paper[name]) ||
      paper[name] < 0 ||
      paper[name] > 72
    ) {
      throw new MarkdownExportError(
        "invalid-paper-theme",
        `Paper ${name} must be between 0 and 72 points.`
      );
    }
  }
  if (
    !Number.isSafeInteger(paper.outlineDepth) ||
    paper.outlineDepth < 1 ||
    paper.outlineDepth > 6
  ) {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      "Paper outlineDepth must be an integer from 1 to 6."
    );
  }
  if (
    !["number", "page", "page-of-total"].includes(paper.pageNumberFormat)
  ) {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      "Paper pageNumberFormat must be number, page or page-of-total."
    );
  }
  if (typeof paper.pageNumbers !== "boolean") {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      "Paper pageNumbers must be a boolean."
    );
  }
  if (!/^(?:[0-9.]+)(?:mm|cm|in|pt)$/.test(paper.margin)) {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      'Paper margin must be a CSS-like length such as "18mm".'
    );
  }
  if (
    !Number.isFinite(paper.fontSizePt) ||
    paper.fontSizePt < 6 ||
    paper.fontSizePt > 24
  ) {
    throw new MarkdownExportError(
      "invalid-paper-theme",
      "Paper font size must be between 6 and 24 points."
    );
  }
  return paper;
}
