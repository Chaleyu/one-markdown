import { indexedLinks, localTarget } from "./local-links";
import { headingsFromTokens, parseTocTokens } from "./toc";

export function catalogEntry(text:string) {
  const tokens = parseTocTokens(text);
  return { headings: headingsFromTokens(tokens), links: indexedLinks(text, tokens) };
}

export type RecordEntry = {file:string;entry:ReturnType<typeof catalogEntry>};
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
  const byFile = new Map(records.map(({file, entry}) => [file, entry]));
  const linked = new Set<string>();
  const outgoing: { label: string; file: string; line: number }[] = [];
  const backlinks: typeof outgoing = [];
  for (const { file, entry } of records) {
    for (const link of entry.links) {
      if (link.image || !link.file) continue;
      const to = localTarget(file, root, link);
      if (!to || to === file) continue;
      if (to === active) backlinks.push({ label: link.href, file, line: link.line });
      if (!byFile.has(to)) continue;
      linked.add(to);
      linked.add(file);
      if (file === active) outgoing.push({ label: link.href, file, line: link.line });
    }
  }
  const isolated = [...byFile.keys()].filter(file => !linked.has(file));
  return { byFile, outgoing, backlinks, isolated };
}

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
