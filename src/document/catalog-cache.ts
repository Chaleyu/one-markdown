import type { catalogEntry } from "./catalog";

export class CatalogCache {
  private readonly entries = new Map<string,{stamp?:string;text:string;value:ReturnType<typeof catalogEntry>;weight:number;bytes:number}>();
  private size = 0;
  constructor(private readonly budget = 24 * 1024 * 1024) {}
  private invalidate(file:string) {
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
    return this.snapshot(file,stamp)?.text;
  }
  async get(file:string,text:string,parse:()=>Promise<ReturnType<typeof catalogEntry>>,stamp?:string,bytes = Buffer.byteLength(text)) {
    const old = this.entries.get(file);
    if (old?.text === text) {
      this.entries.delete(file);
      this.entries.set(file,{...old,stamp});
      return old.value;
    }
    const value = await parse();
    this.invalidate(file);
    const weight = 256 + text.length*2 + (value.links.length+value.headings.length)*256;
    if (weight <= this.budget) {
      while (this.size + weight > this.budget || this.entries.size >= 10000) {
        this.invalidate(this.entries.keys().next().value!);
      }
      this.entries.set(file,{value,text,weight,stamp,bytes});
      this.size += weight;
    }
    return value;
  }
}
