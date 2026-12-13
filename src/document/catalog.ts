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
