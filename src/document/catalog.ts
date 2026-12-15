import { indexedLinks } from "./local-links";
import { headingsFromTokens, parseTocTokens } from "./toc";

export function catalogEntry(text:string) {
  const tokens = parseTocTokens(text);
  return { headings: headingsFromTokens(tokens), links: indexedLinks(text, tokens) };
}

import { localTarget } from "./local-links";
export type RecordEntry = {file:string;entry:ReturnType<typeof catalogEntry>};
export function outline(root:string, records:RecordEntry[], target?:string) {
  const backlinks:{file:string;line:number;label:string}[] = [];
  for (const {file,entry} of records) {
    if (file !== target && target) {
      for (const link of entry.links) {
        if (!link.image && localTarget(file,root,link) === target) backlinks.push({file,line:link.line,label:link.href});
      }
    }
  }
  return {backlinks};
}

import { isSupportedImagePath } from "./image-insertion";
export function imageReferences(root:string, records:RecordEntry[]) {
  const images = new Map<string,{file:string;line:number;label:string}[]>();
  for (const {file,entry} of records) for (const link of entry.links) {
    if (!link.file) continue;
    const target = localTarget(file,root,link);
    if (!target || !isSupportedImagePath(target)) continue;
    const refs = images.get(target) ?? [];
    refs.push({file,line:link.line,label:link.href});
    images.set(target,refs);
  }
  return images;
}

export function dependencies(root:string,records:RecordEntry[],active?:string){
  const files=new Set(records.map(r=>r.file)),linked=new Set<string>();
  const outgoing:{label:string;file:string;line:number}[]=[];
  for(const {file,entry} of records){
    for(const link of entry.links){
      if(link.image||!link.file)continue;
      const to=localTarget(file,root,link);
      if(!to||to===file||!files.has(to))continue;
      linked.add(to);linked.add(file);
      if(file===active)outgoing.push({label:link.href,file,line:link.line});
    }
  }
  return {outgoing,isolated:[...files].filter(f=>!linked.has(f)).map(file=>({label:path.relative(root,file),file,line:0}))};
}

import path from "node:path";
import {proseTokens} from "./writing-tools";
export function documentParts(text:string){
  const items:{kind:string;line:number}[]=[];
  if(text.length>524288)return items;
  for(const token of proseTokens(text)){
    if(!token.map)continue;
    const line=token.map[0];
    if(token.type==="table_open")items.push({kind:"table",line});
    if(token.type==="math_block")items.push({kind:"math",line});
    if(token.type==="fence"&&/^(wavedrom|mermaid)(\s|$)/i.test(token.info.trim()))
      items.push({kind:token.info.trim().split(/\s+/)[0]!.toLowerCase(),line});
    if(items.length===500)break;
  }
  return items;
}
