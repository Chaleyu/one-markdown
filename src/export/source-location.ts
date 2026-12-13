import MarkdownIt from "markdown-it";
import {escapeTypstText,type SourceBlock} from "./markdown-to-typst";

const decode=new MarkdownIt().utils.unescapeAll;
const quoted=(s:string)=>s.replace(/["\\]/g,"\\$&");

// Decode only on compiler failure. Each output code unit points back to the
// start of its source escape or entity. Do not search template code for words.
function decodeLine(line:string){
  const offsets:number[]=[];
  let text="",end=0;
  function copy(to:number){
    for(;end<to;end++){offsets.push(end);text+=line[end]!;}
  }
  for(const m of line.matchAll(/\\[!-~]|&(?:#(?:x[\da-f]+|\d+)|[a-z][a-z\d]+);/gi)){
    const value=decode(m[0]);
    if(value===m[0])continue;
    copy(m.index);
    for(let i=0;i<value.length;i++)offsets.push(m.index);
    text+=value;
    end=m.index+m[0].length;
  }
  copy(line.length);
  return {text,offsets};
}

export function mapColumn(block:SourceBlock,markdown:string,source:string,line:number,column:number){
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
  const raw=markdown.split(/\r\n?|\n/).slice(block.line,stop);
  let row=0,col=0,out=0;
  const decoded=new Map<number,ReturnType<typeof decodeLine>>();
  function locate(text:string,plain:boolean){
    while(row<raw.length){
      const original=raw[row]!;
      if(plain&&/[&\\]/.test(original)){
        let item=decoded.get(row);
        if(!item){item=decodeLine(original);decoded.set(row,item);}
        let from=0,hi=item.offsets.length;
        while(from<hi){
          const mid=(from+hi)>>1;
          if(item.offsets[mid]!<col)from=mid+1;else hi=mid;
        }
        const pos=item.text.indexOf(text,from);
        if(pos>=0){
          col=item.offsets[pos+text.length]??original.length;
          return (offset:number)=>item!.offsets[pos+offset];
        }
      }else{
        const pos=original.indexOf(text,col);
        if(pos>=0){col=pos+text.length;return (offset:number)=>pos+offset;}
      }
      row++;col=0;
    }
  }
  function mapText(text:string,pos:number,encode:(s:string)=>string,plain:boolean){
    const offsetAt=locate(text,plain);
    if(!offsetAt||at<pos)return;
    let offset=0;
    for(const char of text){
      pos+=encode(char).length;
      if(pos>at)return {line:block.line+row,column:offsetAt(offset)};
      offset+=char.length;
    }
  }
  for(let n=block.index;n<block.tokens.length;n++){
    const token=block.tokens[n]!;
    if(token.map&&token.map[0]>=stop)break;
    if(token.map&&token.map[0]>block.line+row){
      row=token.map[0]-block.line;col=0;
    }
    if(token.type==="fence"||token.type==="code_block"){
      const start=generated.indexOf('#raw("',out);
      if(start<0)continue;
      out=start+6;
      if(token.type==="fence"){row++;col=0;}
      for(const part of token.content.split("\n")){
        const encoded=quoted(part);
        if(at<out+encoded.length)return mapText(part,out,quoted,false);
        row++;col=0;
        out+=encoded.length+1;
      }
      continue;
    }
    if(token.type!=="inline"||!token.children?.length)continue;
    const run=block.inlineTrace?.get(token.children);
    if(!run)continue;
    const body=run.pieces.join("");
    // Syntax introduced by heading/list/quote layout must never consume a
    // matching word from the user's first inline run.
    if(first.type==="heading_open"){
      out=Math.max(out,/^=+ /.exec(generated)?.[0].length??0);
      col=Math.max(col,/^ {0,3}#{1,6}\s+/.exec(raw[row]??"")?.[0].length??0);
    }
    if(first.type==="blockquote_open"&&out===0)out=generated.indexOf("\n")+1;
    if((first.type==="bullet_list_open"||first.type==="ordered_list_open")&&col===0){
      col=/^\s*(?:[-+*]|\d+[.)])\s+/.exec(raw[row]??"")?.[0].length??0;
      if(out===0)out=2;
    }
    const start=generated.indexOf(body,out);
    if(start<0||at<start)return;
    out=start;
    if(run.table){
      const text=token.children.map(t=>t.type==="softbreak"?" ":t.content).join("");
      const pos=start+'#mde-table-wrap("'.length;
      out+=body.length;
      if(at<out)return mapText(text,pos,quoted,token.children[0]?.type!=="code_inline");
      if(text)locate(text,token.children[0]?.type!=="code_inline");
      continue;
    }
    if(run.pieces.length!==token.children.length)return;
    for(const [i,child] of token.children.entries()){
      const piece=run.pieces[i]!,pos=out;
      out+=piece.length;
      const text=child.content;
      if(child.type==="math_inline"||child.type==="math_display"||child.type==="image"){
        // SVG pixels and generated layout calls have no direct text offsets.
        // Advance past the actual source so following repetitions stay aligned.
        if(child.type==="image"){
          const marker=raw[row]?.indexOf("![",col)??-1;
          if(marker>=0){
            const end=raw[row]!.indexOf(")",marker);
            if(end>=0)col=end+1;
          }
        }else if(text)locate(text,false);
      }else if(child.type==="link_open"){
        const href=child.attrGet("href");
        if(at<out&&href&&piece.startsWith('#link("'+quoted(href)+'")')){
          const dest=raw[row]?.indexOf("]("+href,col)??-1;
          if(dest<0)return;
          col=dest+2;
          return mapText(href,pos+7,quoted,false);
        }
      }else if(child.type==="link_close"){
        const suffix=/^\]\((?:\\.|[^)\\])*\)/.exec(raw[row]?.slice(col)??"");
        if(suffix)col+=suffix[0].length;
      }else if(child.type==="softbreak"||child.type==="hardbreak"){
        row++;col=0;
      }else if(text&&["text","text_special","entity","code_inline"].includes(child.type)){
        const code=child.type==="code_inline";
        if(at<out){
          const prefix=code?piece.indexOf('#raw("')+6:0;
          if(code&&prefix<6)return;
          return mapText(text,pos+prefix,code?quoted:escapeTypstText,!code);
        }
        if(!locate(text,!code))return;
      }
      if(at<out)return;
    }
  }
}
