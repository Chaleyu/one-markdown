import {mapColumn} from "./source-location";
import { markdownToTypst,type SourceBlock } from "./markdown-to-typst";
import { readMathLayoutError } from "./markdown-math";
import { readTableLayoutError } from "./table-layout";
import {
  MarkdownExportError, ExportDocumentChangedError,
  type PdfExportOptions,
  type PdfExportResult
} from "./types";

export async function markdownToPdf(
  options: PdfExportOptions
): Promise<PdfExportResult> {
  const locations:SourceBlock[]=[];
  const converted = await markdownToTypst(options,locations);
  const pdf = await options.typst.compilePdf(
    converted.typstSource,
    {
      assets: converted.assets.map(asset => ({
        path: asset.path,
        data: asset.data
      }))
    }
  ).catch(error => {
    const known=readTableLayoutError(error)??readMathLayoutError(error);
    const message=error instanceof Error?error.message:String(error);
    const diagnostic=message.slice(Math.max(0,message.search(/^error:/m)));
    // Typst can report an internal template first and the source call later.
    // Never borrow a location from a different error or quoted source text.
    const report=diagnostic.split(/\r?\nerror:/,1)[0]!;
    let block:SourceBlock|undefined,line=0,column=0;
    for(const match of report.matchAll(/^(?![ \t]*\d+[ \t]*[│|])[^\n]*?(?:^|[ \t/\\])document\.typ:(\d+):(\d+)\b/gm)){
      line=Number(match[1]);column=Number(match[2]);
      block=locations.find(item=>line>=item.start&&line<=item.end);
      if(block)break;
    }
    if(!block)throw known??error;
    const chapter=block.chapter===0?options.source:options.chapters?.[block.chapter-1];
    const prefix=options.chapters?.length&&chapter?"Chapter "+(block.chapter+1)+" ("+chapter.documentUri+"): ":"";
    const point=chapter&&mapColumn(block,chapter.markdown,converted.typstSource,line,column);
    const mapped=known?.line===undefined||known.line===point?.line?point:undefined;
    throw new MarkdownExportError(known?.code??"typst-compile",prefix+(known?.message??message),known?.line??mapped?.line??block.line,mapped?.column);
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
