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
  snapshot(file:string,stamp:string){
    const item=this.entries.get(file);
    return item?.stamp===stamp ? item : undefined;
  }
  lookup(file: string, text: string, stamp?: string) {
    const old = this.entries.get(file);
    if (old?.text !== text) return;
    this.entries.delete(file);
    old.stamp = stamp;
    this.entries.set(file, old);
    return old.value;
  }
  store(file: string, text: string, value: ReturnType<typeof catalogEntry>, stamp?: string, bytes = Buffer.byteLength(text)) {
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
