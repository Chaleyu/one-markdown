import { localLinks } from "./local-links";
import { collectHeadings } from "./toc";
import { documentTasks } from "./writing-tools";

export function catalogEntry(text:string) {
  return {headings:collectHeadings(text),links:localLinks(text),tasks:documentTasks(text)};
}

export class CatalogCache {
  private readonly entries = new Map<string,{stamp?:string;text:string;value:ReturnType<typeof catalogEntry>;weight:number}>();
  private size = 0;
  constructor(private readonly budget = 24 * 1024 * 1024) {}
  invalidate(file:string) {
    const old = this.entries.get(file);
    if (old) this.size -= old.weight;
    this.entries.delete(file);
  }
  hasText(file:string,text:string){return this.entries.get(file)?.text===text;}
  snapshot(file:string,stamp:string){
    const item=this.entries.get(file);
    return item?.stamp===stamp ? item : undefined;
  }
  diskText(file:string,stamp:string) {
    const item=this.entries.get(file);
    return item?.stamp===stamp ? item.text : undefined;
  }
  async get(file:string,text:string,parse:()=>Promise<ReturnType<typeof catalogEntry>>,stamp?:string) {
    const old = this.entries.get(file);
    if (old?.text === text) {
      this.entries.delete(file);
      this.entries.set(file,{...old,stamp});
      return old.value;
    }
    const value = await parse();
    this.invalidate(file);
    const weight = 256 + text.length*2 + (value.links.length+value.tasks.length+value.headings.length)*256;
    if (weight <= this.budget) {
      while (this.size + weight > this.budget || this.entries.size >= 10000) {
        this.invalidate(this.entries.keys().next().value!);
      }
      this.entries.set(file,{value,text,weight,stamp});
      this.size += weight;
    }
    return value;
  }
}

import { localTarget } from "./local-links";
export type RecordEntry = {file:string;entry:ReturnType<typeof catalogEntry>};
export function outline(root:string, records:RecordEntry[], target?:string) {
  const tasks:{file:string;line:number;label:string}[] = [];
  const backlinks:{file:string;line:number;label:string}[] = [];
  for (const {file,entry} of records) {
    for (const t of entry.tasks) if (!t.done) tasks.push({file,line:t.line,label:t.text});
    if (file !== target && target) {
      for (const link of entry.links) {
        if (!link.image && localTarget(file,root,link) === target) backlinks.push({file,line:link.line,label:link.href});
      }
    }
  }
  return {tasks,backlinks};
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
    if(token.type==="inline"&&token.children?.some(t=>t.type==="image"))items.push({kind:"image",line});
    if(items.length===500)break;
  }
  return items;
}
