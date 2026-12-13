import {proseTokens} from "./writing-tools";
export function bibEntries(text:string){
  if(text.length>1048576)throw Error("BibTeX limit 1 MiB");
  const entries=new Map<string,string>();
  const strings=new Map<string,string>();
  let i=0,budget=4194304;
  function space(){
    while(i<text.length){
      if(text[i]==="%"){const end=text.indexOf("\n",i);i=end<0?text.length:end+1;}
      else if(/\s/.test(text[i]!))i++;
      else break;
    }
  }
  function word(){
    space();
    const start=i;
    while(i<text.length&&/[\w:./+-]/.test(text[i]!))i++;
    if(start===i)throw Error("Expected BibTeX name at "+i);
    return text.slice(start,i);
  }
  function expect(c:string){
    space();
    if(text[i++]!==c)throw Error("Expected "+c+" at "+i);
  }
  function group(open:string,close:string){
    const start=++i;
    let braces=0,nested=0;
    while(i<text.length){
      const c=text[i++]!;
      if(c==="\\"){i++;continue;}
      if(!braces&&c===close){
        if(!nested)return text.slice(start,i-1);
        nested--;continue;
      }
      if(c==="{")braces++;
      else if(c==="}"&&braces)braces--;
      else if(!braces&&c===open&&open==="(")nested++;
    }
    throw Error("Incomplete entry");
  }
  function value(){
    let result="";
    do{
      space();
      const c=text[i];
      let part:string;
      if(c==="{"||c==='"')part=group(c,c==="{"?"}":c);
      else{const name=word();part=strings.get(name.toLowerCase())??name;}
      if((budget-=part.length)<0)throw Error("BibTeX expansion limit");
      result+=part;
      space();
      if(text[i]!=="#")break;
      i++;
    }while(i<text.length);
    return result.replace(/[{}]/g,"").replace(/\s+/g," ").trim();
  }
  while(i<text.length){
    space();
    if(text[i]!=="@"){i++;continue;}
    i++;
    const type=word().toLowerCase();
    space();
    const open=text[i];
    if(open!=="{"&&open!=="(")throw Error("Invalid BibTeX entry at "+i);
    const close=open==="{"?"}":")";
    if(type==="comment"||type==="preamble"){group(open,close);continue;}
    i++;
    const key=word();
    if(type==="string"){
      expect("=");strings.set(key.toLowerCase(),value());
      if(text[i]===",")i++;
      expect(close);continue;
    }
    if(entries.has(key))throw Error("Duplicate citation "+key);
    expect(",");
    const fields=new Map<string,string>();
    space();
    while(i<text.length&&text[i]!==close){
      const name=word().toLowerCase();
      expect("=");
      fields.set(name,value());
      if(text[i]!==",")break;
      i++;space();
    }
    expect(close);
    entries.set(key,["author","title","year"].map(k=>fields.get(k)).filter(Boolean).join(". ").replace(/\.\. /g,". ")||key);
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
      for(const m of t.content.matchAll(/\[(@[\w:./+-]+(?:\s*;\s*@[\w:./+-]+)*)\]/g)){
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
    return "- **"+key.replace(/_/g,"\\_")+"** "+value.replace(/[\\\x60*_[\]<>$|]/g,"\\$&");
  }).join("\n");
}

export function missingCitations(source:string,keys:Set<string>){
  // Let the Markdown parser discard placeholders in code, comments and math.
  let prefix="OMCite";
  while(source.includes(prefix))prefix+=prefix;
  const sites=new Map<string,{key:string;start:number;end:number}>();
  const masked=source.replace(/\[@[\w:./+-]+(?:\s*;\s*@[\w:./+-]+)*\]/g,(group:string,offset:number)=>
    group.replace(/@([\w:./+-]+)/g,(match,key:string,pos:number)=>{
      if(keys.has(key)||sites.size>=500)return match;
      const tag=prefix+sites.size,start=offset+pos+1;
      sites.set(tag,{key,start,end:start+key.length});return "@"+tag;
    }));
  return [...citedKeys(masked)].flatMap(tag=>sites.has(tag)?[sites.get(tag)!]:[]);
}
