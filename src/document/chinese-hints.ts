import { proseTokens } from "./writing-tools";
import { splitTextLines } from "./text-lines";
export type Hint = {start:number;end:number;replacement:string;kind:"space"|"unit"|"punctuation"|"term"};

export function proseHints(source:string,rules:string[]) {
  const result:Hint[]=[];
  if(source.length>256*1024) return result;
  const lines=splitTextLines(source);
  const pairs=rules.slice(0,100).flatMap(rule=>{
    const [a,b]=rule.split("=").map(v=>v.trim());
    return a && b && a!==b && /^[\p{L}\p{N} .-]+$/u.test(b)?[{a,b}]:[];
  });
  // Only offer edits where the literal source can be mapped without guessing.
  for(const token of proseTokens(source)){
    if(token.type!=="inline" || !token.map || !token.children)continue;
    let lineIndex=token.map[0],linkDepth=0;
    for(const child of token.children){
      if(child.type==="softbreak" || child.type==="hardbreak"){lineIndex=child.meta?.sourceLine===undefined?lineIndex+1:token.map[0]+child.meta.sourceLine+1;continue;}
      if(child.type==="link_open")linkDepth++;
      if(child.type==="link_close")linkDepth--;
      const part=child.content;
      if(child.type!=="text" || linkDepth || !part || part.includes("\n")){
        lineIndex+=(part.match(/\n/g)??[]).length;
        continue;
      }
      const line=lines[lineIndex];
      if(!line || lineIndex>=token.map[1] || /[\\@]/.test(part))continue;
      const pos=line.content.indexOf(part);
      if(pos<0 || line.content.lastIndexOf(part)!==pos)continue;
      const base=line.start+pos;
      const urls=[...part.matchAll(/(?:https?:\/\/|www\.)[^\s，。！？]+/gi)];
      const add=(start:number,length:number,replacement:string,kind:Hint["kind"])=>{
        if(urls.some(m=>start>=m.index && start<=m.index+m[0].length))return;
        if(result.length<300 && !result.some(h=>h.start===base+start || (base+start<h.end && base+start+length>h.start)))result.push({start:base+start,end:base+start+length,replacement,kind});
      };
      const before=line.content.slice(0,pos),after=line.content.slice(pos+part.length);
      if(/\p{Script=Han}$/u.test(part)&&/^(?:\*\*|__)[A-Za-z0-9]/.test(after))add(part.length,0," ","space");
      if(/^\p{Script=Han}/u.test(part)&&/[A-Za-z0-9](?:\*\*|__)$/.test(before))add(0,0," ","space");
      for(const {a,b} of pairs) {
        for(let j=part.indexOf(a);j>=0;j=part.indexOf(a,j+a.length)){
          if(result.length>=300)return result;
          add(j,a.length,b,"term");
        }
      }
      for(const m of part.matchAll(/(?:\p{Script=Han}(?=[A-Za-z0-9])|[A-Za-z0-9](?=\p{Script=Han}))/gu))add(m.index+m[0].length,0," ","space");
      for(const m of part.matchAll(/(?<![A-Za-z0-9])\d+(?:\.\d+)?(?=(?:[kMG]?Hz|m?s|[mc]?m|kg|[μmk]?[AVW]|[pnuμm]?[FH]|°[CF]|Ω|kΩ|[μn]s|[KMGT]i?B)(?![A-Za-z0-9]))/g))add(m.index+m[0].length,0," ","unit");
      const punctuation:Record<string,string>={",":"，",":":"：",";":"；","?":"？","!":"！",".":"。"};
      for(const m of part.matchAll(/(?<=\p{Script=Han})[,;:!?.](?=\p{Script=Han}|$)/gu))add(m.index,1,punctuation[m[0]]!,"punctuation");
      if(result.length>=300)return result;
    }
  }
  return result.sort((a,b)=>a.start-b.start);
}
