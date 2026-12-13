import {proseTokens} from "./writing-tools";
// Decode data only. Never expand arbitrary TeX commands or run a style file.
function displayText(value:string){
  const accents:Record<string,string>={"'":"\u0301","\"":"\u0308","\x60":"\u0300","^":"\u0302","~":"\u0303","=":"\u0304",".":"\u0307",c:"\u0327",v:"\u030c",u:"\u0306",H:"\u030b",r:"\u030a",k:"\u0328"};
  const chars:Record<string,string>={ss:"ß",ae:"æ",AE:"Æ",oe:"œ",OE:"Œ",o:"ø",O:"Ø",aa:"å",AA:"Å",l:"ł",L:"Ł",LaTeX:"LaTeX",TeX:"TeX",textendash:"–",textemdash:"—"};
  return value.replace(/\\(["'~^=.\x60]|[cvuHrk](?![A-Za-z]))\s*\{?(\\[ij]|[a-zA-Z])\}?/g,
    (_,mark:string,c:string)=>(c.replace("\\","")+accents[mark]).normalize("NFC"))
    .replace(/\\([a-zA-Z]+)(?:\{\})?/g,(s,k:string)=>Object.hasOwn(chars,k)?chars[k]!:s)
    .replace(/\\([&%$#_{}~])|[{}]/g,(_,literal?:string)=>literal??"")
    .replace(/~/g," ").replace(/\s+/g," ").trim();
}
const canonicalKeys=new WeakMap<Map<string,string>,Map<string,string>>();
const citationGroup=/\[(-?@[\p{L}\p{M}\p{N}_:./+!?&-]+(?:,[^;\[\]\r\n]*)?(?:\s*;\s*-?@[\p{L}\p{M}\p{N}_:./+!?&-]+(?:,[^;\[\]\r\n]*)?)*)\]/gu;
export function bibEntries(input:string|string[]){
  const files=typeof input==="string"?[input]:input;
  if(files.length>8||files.some(s=>Buffer.byteLength(s)>1048576))throw Error("BibTeX limit 8 files, 1 MiB each");
  const records=new Map<string,Map<string,string>>();
  const types=new Map<string,string>();
  const entries=new Map<string,string>();
  const strings=new Map<string,string>();
  for(const [i,key] of "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").entries())
    strings.set(key,"January February March April May June July August September October November December".split(" ")[i]!);
  let budget=4194304,output=4194304;
  for(const text of files)parseFile(text);
  function parseFile(text:string){
    let i=0;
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
      while(i<text.length&&!/[\s,={}()#"%]/.test(text[i]!))i++;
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
      return result;
    }
    while(i<text.length){
      space();
      if(text[i]!=="@"){i++;continue;}
      const at=i++;
      if(!/[a-z]/i.test(text[i]??""))continue;
      const type=word().toLowerCase();
      space();
      const open=text[i];
      if(open!=="{"&&open!=="("){
        if(type==="comment"){space();continue;}
        if(at>0&&!/\s/.test(text[at-1]!))continue;
        throw Error("Invalid BibTeX entry at "+i);
      }
      const close=open==="{"?"}":")";
      if(type==="comment"||type==="preamble"){group(open,close);continue;}
      i++;
      const key=word();
      if(type==="string"){
        expect("=");strings.set(key.toLowerCase(),value());
        if(text[i]===",")i++;
        expect(close);continue;
      }
      types.set(key,type);
      if(records.has(key))throw Error("Duplicate citation "+key);
      space();
      if(text[i]===close){records.set(key,new Map());i++;continue;}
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
      records.set(key,fields);
    }
  }
  const aliases=new Map<string,string>();
  const list=(value?:string)=>value?.split(",").map(k=>k.trim()).filter(Boolean)??[];
  for(const [key,fields] of records){
    for(const alias of list(fields.get("ids"))){
      if(records.has(alias)||aliases.has(alias))throw Error("Duplicate citation "+alias);
      aliases.set(alias,key);
    }
  }
  const summaries=new Map<string,Map<string,string>>();
  const active=new Set<string>();
  const inherited=["author","title","year","editor","date","organization","institution","booktitle","journaltitle","subtitle","shorttitle","doi","url"];
  function resolve(key:string):Map<string,string>{
    key=aliases.get(key)??key;
    const cached=summaries.get(key);
    if(cached)return cached;
    if(active.has(key)||active.size>=32)throw Error("Circular or excessive BibTeX inheritance "+key);
    const fields=records.get(key);
    if(!fields)throw Error("Unknown bibliography parent "+key);
    active.add(key);
    const result=new Map<string,string>();
    const parent=fields.get("crossref")?.trim();
    if(parent){
      const defaults=resolve(parent);
      for(const [k,v] of defaults)result.set(k,v);
    }
    for(const name of list(fields.get("xdata"))){
      for(const [k,v] of resolve(name))result.set(k,v);
    }
    for(const name of inherited){
      const value=fields.get(name);
      if(value!==undefined)result.set(name,value);
    }
    active.delete(key);
    summaries.set(key,result);
    return result;
  }
  for(const [key,fields] of records){
    const summary=resolve(key);
    if(types.get(key)==="xdata")continue;
    const raw=[summary.get("author")??summary.get("editor")??summary.get("organization")??summary.get("institution"),
      summary.get("title")??summary.get("shorttitle")??summary.get("booktitle")??summary.get("journaltitle"),
      summary.get("year")??summary.get("date")].filter((v):v is string=>!!v);
    if(!raw.length)raw.push(summary.get("doi")??summary.get("url")??fields.get("entryset")??key);
    for(const part of raw)if((output-=part.length)<0)throw Error("BibTeX reference limit");
    entries.set(key,raw.map(displayText).filter(Boolean).join(". ").replace(/\.\. /g,". ")||key);
  }
  for(const [alias,key] of aliases){
    const value=entries.get(key);
    if(value){
      if((output-=value.length)<0)throw Error("BibTeX alias limit");
      entries.set(alias,value);
    }
  }
  canonicalKeys.set(entries,aliases);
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
      for(const m of t.content.matchAll(citationGroup)){
        for(const item of m[1]!.split(/\s*;\s*/))keys.add(item.split(",",1)[0]!.replace(/^-?@/,""));
      }
    }
  }
  return [...keys];
}
export function references(source:string|string[],entries:Map<string,string>){
  const aliases=canonicalKeys.get(entries);
  const keys=[...new Set((Array.isArray(source)?source:[source]).flatMap(citedKeys).map(key=>aliases?.get(key)??key))];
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
  const masked=source.replace(citationGroup,(group:string,_body:string,offset:number)=>
    group.replace(/(\[|;\s*)(-?@)([\p{L}\p{M}\p{N}_:./+!?&-]+)/gu,(match,sep:string,mark:string,key:string,pos:number)=>{
      if(keys.has(key)||sites.size>=500)return match;
      const tag=prefix+sites.size,start=offset+pos+sep.length+mark.length;
      sites.set(tag,{key,start,end:start+key.length});return sep+mark+tag;
    }));
  return [...citedKeys(masked)].flatMap(tag=>sites.has(tag)?[sites.get(tag)!]:[]);
}
