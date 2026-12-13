import {proseTokens} from "./writing-tools";
export function bibEntries(text:string){
  if(text.length>1048576)throw Error("BibTeX limit 1 MiB");
  const entries=new Map<string,string>();
  const pattern=/^\s*@[\w-]+\s*\{\s*([\w:.-]+)\s*,/gm;
  let match;
  while((match=pattern.exec(text))){
    const key=match[1]!;
    if(entries.has(key))throw Error("Duplicate citation "+key);
    let depth=1,i=pattern.lastIndex;
    for(;i<text.length&&depth;i++){
      if(text[i]==="\\")i++;
      else if(text[i]==="{")depth++;
      else if(text[i]==="}")depth--;
    }
    if(depth)throw Error("Incomplete entry "+key);
    const body=text.slice(pattern.lastIndex,i-1);
    pattern.lastIndex=i;
    const fields=new Map<string,string>();
    for(const field of body.matchAll(/(?:^|,)\s*(title|author|year)\s*=\s*(\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*"|\d+)/gi)){
      fields.set(field[1]!.toLowerCase(),field[2]!.replace(/[{}"]/g,"").replace(/\s+/g," ").trim());
    }
    entries.set(key,["author","title","year"].map(k=>fields.get(k)).filter(Boolean).join(". ")||key);
  }
  return entries;
}
export function citedKeys(source:string){
  const keys=new Set<string>();
  let literal=0;
  for(const token of proseTokens(source.replace(/(\\+)\[/g,(all,slashes)=>slashes.length%2?" ":all))){
    if(token.type!=="inline")continue;
    for(const t of token.children??[]){
      if(t.type==="html_inline"){
        if(/^<(?:code|pre|kbd|samp)\b/i.test(t.content))literal++;
        if(/^<\/(?:code|pre|kbd|samp)>/i.test(t.content))literal=Math.max(0,literal-1);
      }
      if(literal||t.type!=="text")continue;
      for(const m of t.content.matchAll(/\[(@[\w:.-]+(?:\s*;\s*@[\w:.-]+)*)\]/g)){
        for(const key of m[1]!.split(/\s*;\s*/))keys.add(key.slice(1));
      }
    }
  }
  return [...keys];
}
export function references(source:string|string[],entries:Map<string,string>){
  const keys=[...new Set((Array.isArray(source)?source:[source]).flatMap(citedKeys))];
  if(!keys.length)throw Error("No [@key] citations");
  return keys.map(key=>{
    const value=entries.get(key);
    if(!value)throw Error("Unknown citation "+key);
    return "- **"+key+"** "+value.replace(/[\\\x60*_[\]<>$|]/g,"\\$&");
  }).join("\n");
}
