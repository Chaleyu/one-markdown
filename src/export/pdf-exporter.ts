import { escapeTypstText,markdownToTypst,type SourceBlock } from "./markdown-to-typst";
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
    const location=/(?:^|[ \t/\\])document\.typ:(\d+):(\d+)\b/m.exec(diagnostic);
    const line=Number(location?.[1]);
    const block=locations.find(item=>line>=item.start&&line<=item.end);
    if(!block)throw known??error;
    const chapter=block.chapter===0?options.source:options.chapters?.[block.chapter-1];
    const prefix=options.chapters?.length&&chapter?"Chapter "+(block.chapter+1)+" ("+chapter.documentUri+"): ":"";
    const point=chapter&&mapColumn(block,chapter.markdown,converted.typstSource,line,Number(location?.[2]));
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

// Resolve only the failing block. Typst counts Unicode scalars, VS Code UTF-16.
// Generated wrappers and transformed content without a source span stay block-level.
function mapColumn(block:SourceBlock,markdown:string,source:string,line:number,column:number){
  const first=block.tokens[block.index]!;
  const stop=first.map?.[1];
  if(!stop||column<1)return;
  const lines=source.split("\n").slice(block.start-1,block.end);
  const current=lines[line-block.start];
  if(!current)return;
  let at=0;
  for(const char of current){
    if(--column===0)break;
    at+=char.length;
  }
  if(column!==0)return;
  for(let i=0;i<line-block.start;i++)at+=lines[i]!.length+1;
  const generated=lines.join("\n");
  const raw=markdown.split(/\r\n?|\n/).slice(block.line,stop).join("\n");
  let src=0,out=0;
  for(let n=block.index;n<block.tokens.length;n++){
    const token=block.tokens[n]!;
    if(token.map&&token.map[0]>=stop)break;
    if(token.type!=="inline")continue;
    for(const child of token.children??[]){
      const text=child.content;
      if(!text||!["text","code_inline"].includes(child.type))continue;
      const start=raw.indexOf(text,src);
      if(start<0)return;
      const encode=child.type==="text"?escapeTypstText:(s:string)=>s.replace(/["\\]/g,"\\$&");
      const encoded=encode(text);
      const pos=generated.indexOf(encoded,out);
      if(pos<0||at<pos)return;
      if(at<pos+encoded.length){
        let offset=start,width=pos;
        for(const c of text){
          width+=encode(c).length;
          if(width>at)break;
          offset+=c.length;
        }
        const prefix=raw.slice(0,offset);
        return {line:block.line+prefix.split("\n").length-1,column:offset-prefix.lastIndexOf("\n")-1};
      }
      src=start+text.length;
      out=pos+encoded.length;
    }
  }
}
