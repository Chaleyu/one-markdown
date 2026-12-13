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
    if(token.type!=="inline" || !token.map || !token.children?.every(c=>c.type==="text" || c.type==="softbreak"))continue;
    const parts=token.content.split("\n");
    if(parts.length!==token.map[1]-token.map[0])continue;
    for(const [i,part] of parts.entries()){
      const line=lines[token.map[0]+i]!;
      const pos=line.content.indexOf(part);
      if(pos<0 || !part || line.content.lastIndexOf(part)!==pos || /https?:\/\/|www\.|[\\@]/i.test(part))continue;
      const base=line.start+pos;
      const add=(start:number,length:number,replacement:string,kind:Hint["kind"])=>{
        if(result.length<300)result.push({start:base+start,end:base+start+length,replacement,kind});
      };
      for(const {a,b} of pairs) {
        for(let j=part.indexOf(a);j>=0;j=part.indexOf(a,j+a.length)){
          if(result.length>=300)return result;
          add(j,a.length,b,"term");
        }
      }
      for(const m of part.matchAll(/(?:\p{Script=Han}(?=[A-Za-z0-9])|[A-Za-z0-9](?=\p{Script=Han}))/gu))add(m.index+m[0].length,0," ","space");
      for(const m of part.matchAll(/(?<![A-Za-z0-9])\d+(?:\.\d+)?(?=(?:[kMG]?Hz|m?s|[mc]?m|kg|m?[AV]|kW|[KMGT]i?B)(?![A-Za-z0-9]))/g))add(m.index+m[0].length,0," ","unit");
      const punctuation:Record<string,string>={",":"，",":":"：",";":"；","?":"？","!":"！",".":"。"};
      for(const m of part.matchAll(/(?<=\p{Script=Han})[,;:!?.](?=\p{Script=Han}|$)/gu))add(m.index,1,punctuation[m[0]]!,"punctuation");
      if(result.length>=300)return result;
    }
  }
  return result.sort((a,b)=>a.start-b.start);
}
