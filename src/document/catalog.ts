import { localLinks } from "./local-links";
import { collectHeadings } from "./toc";
import { documentTasks } from "./writing-tools";

export function catalogEntry(text:string) {
  return {headings:collectHeadings(text),links:localLinks(text),tasks:documentTasks(text)};
}

export class CatalogCache {
  private readonly entries = new Map<string,{text:string;value:ReturnType<typeof catalogEntry>;weight:number}>();
  private size = 0;
  constructor(private readonly budget = 24 * 1024 * 1024) {}
  invalidate(file:string) {
    const old = this.entries.get(file);
    if (old) this.size -= old.weight;
    this.entries.delete(file);
  }
  async get(file:string,text:string,parse:()=>Promise<ReturnType<typeof catalogEntry>>) {
    const old = this.entries.get(file);
    if (old?.text === text) {
      this.entries.delete(file);
      this.entries.set(file,old);
      return old.value;
    }
    const value = await parse();
    this.invalidate(file);
    const weight = 256 + text.length*2 + (value.links.length+value.tasks.length+value.headings.length)*256;
    if (weight <= this.budget) {
      while (this.size + weight > this.budget || this.entries.size >= 500) {
        this.invalidate(this.entries.keys().next().value!);
      }
      this.entries.set(file,{value,text,weight});
      this.size += weight;
    }
    return value;
  }
}
