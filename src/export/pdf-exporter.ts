import { markdownToTypst } from "./markdown-to-typst";
import { readMathLayoutError } from "./markdown-math";
import { readTableLayoutError } from "./table-layout";
import {
  ExportDocumentChangedError,
  type PdfExportOptions,
  type PdfExportResult
} from "./types";

export async function markdownToPdf(
  options: PdfExportOptions
): Promise<PdfExportResult> {
  const converted = await markdownToTypst(options);
  const pdf = await options.typst.compilePdf(
    converted.typstSource,
    {
      assets: converted.assets.map(asset => ({
        path: asset.path,
        data: asset.data
      }))
    }
  ).catch(error => {
    throw readTableLayoutError(error) ??
      readMathLayoutError(error) ??
      error;
  });
  for (const source of [options.source, ...options.chapters ?? []]) {
    if (source.getCurrentVersion && source.documentVersion !== undefined &&
        await source.getCurrentVersion() !== source.documentVersion) {
      throw new ExportDocumentChangedError();
    }
  }
  return {
    ...converted,
    pdf: pdf.data
  };
}
