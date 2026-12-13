import type {
  DiagramRenderOptions,
  DiagramRenderResult
} from "../renderers/diagram-core";
import type { TypstRuntime } from "../typst/runtime";
import type { MathMacroConfig } from "./math-macros";

export type ExportPageSize = "a4" | "a5" | "a3" | "us-letter";

export interface ExportPaperTheme {
  readonly chapterFigures?:boolean;
  readonly figureList?:boolean;
  readonly subtitle?: string;
  readonly watermark?: string;
  readonly numberHeadings?: boolean;
  readonly cover?: boolean;
  readonly plainCover?: boolean;
  readonly contents?: boolean;
  readonly breakBeforeH1?: boolean;
  readonly pageSize: ExportPageSize;
  readonly margin: string;
  readonly fontSizePt: number;
  readonly background: string;
  readonly foreground: string;
  readonly heading: string;
  readonly muted: string;
  readonly border: string;
  readonly accent: string;
  readonly surface: string;
  readonly codeBackground: string;
  readonly codeForeground: string;
  readonly inlineCode: string;
  readonly tableHeader: string;
  readonly diagramBackground: string;
  readonly pageNumbers: boolean;
  readonly header: string;
  readonly footer: string;
  readonly title: string;
  readonly author: string;
  readonly keywords: string;
  readonly outlineDepth: number;
  readonly language: string;
  readonly headerAlign: "left" | "center" | "right";
  readonly footerAlign: "left" | "center" | "right";
  readonly headerFontSizePt: number;
  readonly footerFontSizePt: number;
  readonly headerAscentPt: number;
  readonly footerDescentPt: number;
  readonly pageNumberFormat: "number" | "page" | "page-of-total";
  readonly bodyFontFamily: string;
  readonly monoFontFamily: string;
  readonly mathFontFamily: string;
}

export interface ExportImageRequest {
  readonly documentUri: string;
  readonly target: string;
}

export interface ExportImageResource {
  readonly data: Uint8Array;
  readonly mediaType: string;
  readonly displayName: string;
}

/**
 * Implementations must resolve only workspace-visible resources explicitly
 * requested by Markdown. The core never scans the filesystem.
 */
export interface ExportResourceProvider {
  readImage(request: ExportImageRequest): Promise<ExportImageResource>;
}

export interface MarkdownExportSource {
  readonly markdown: string;
  readonly documentUri: string;
  readonly documentVersion?: number;
  readonly getCurrentVersion?: () => Promise<number | undefined>;
}

export interface ExportLimits {
  readonly maxMarkdownBytes?: number;
  readonly maxAssetCount?: number;
  readonly maxImageBytes?: number;
  readonly maxTotalAssetBytes?: number;
}

export type ExportDiagramRenderer = (
  language: "wavedrom",
  source: string,
  options: DiagramRenderOptions
) => DiagramRenderResult;

export type ExportMathRenderer = (
  source: string,
  options: {
    readonly display: boolean;
    readonly macros?: MathMacroConfig;
  }
) => Promise<string>;

export interface MarkdownToTypstOptions {
  readonly source: MarkdownExportSource;
  readonly chapters?: readonly MarkdownExportSource[];
  readonly resources: ExportResourceProvider;
  readonly typst: Pick<TypstRuntime, "compilePdf">;
  readonly paper?: Partial<ExportPaperTheme>;
  readonly limits?: ExportLimits;
  readonly diagramRenderer?: ExportDiagramRenderer;
  readonly mathRenderer?: ExportMathRenderer;
  /** Definitions copied from VS Code's `markdown.math.macros` setting. */
  readonly mathMacros?: MathMacroConfig;
}

export interface ExportVirtualAsset {
  readonly path: string;
  readonly data: Uint8Array;
  readonly mediaType: string;
  readonly source: string;
}

export interface MarkdownToTypstResult {
  readonly typstSource: string;
  readonly assets: readonly ExportVirtualAsset[];
  readonly paper: ExportPaperTheme;
  readonly documentVersion?: number;
  readonly sourceHash: string;
}

export interface PdfExportOptions extends MarkdownToTypstOptions {}

export interface PdfExportResult extends MarkdownToTypstResult {
  readonly pdf: Uint8Array;
}

export class MarkdownExportError extends Error {
  readonly code: string;
  readonly line?: number;

  constructor(code: string, message: string, line?: number,readonly column?:number) {
    super(message);
    this.name = "MarkdownExportError";
    this.code = code;
    this.line = line;
  }
}

export class UnsupportedMarkdownStructureError extends MarkdownExportError {
  constructor(type: string, line?: number) {
    const location = line === undefined ? "" : ` at line ${line + 1}`;
    super(
      "unsupported-markdown",
      `Unsupported Markdown structure "${type}"${location}.`,
      line
    );
    this.name = "UnsupportedMarkdownStructureError";
  }
}

export class ExportDocumentChangedError extends MarkdownExportError {
  constructor() {
    super(
      "document-changed",
      "The Markdown document changed during export. Run the export again."
    );
    this.name = "ExportDocumentChangedError";
  }
}
