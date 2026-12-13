import { crc32, deflate, inflate } from "node:zlib";
import { promisify } from "node:util";
import path from "node:path";

export function imagePrefix(pattern: string, file: string, date = new Date()) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("");
  return Array.from(pattern.replaceAll("{date}", day).replaceAll("{doc}", () => path.parse(file).name)
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")).slice(0, 48).join("") || "fig";
}

// Recompress filtered scanlines only. Preserve metadata and skip animations.
export async function smallerPng(input: Buffer) {
  if (input.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return input;
  let start = 0, end = 0, complete = false;
  const blocks: Buffer[] = [];
  for (let i = 8; i + 12 <= input.length;) {
    const next = i + input.readUInt32BE(i) + 12;
    if (next > input.length || crc32(input.subarray(i + 4, next - 4)) !== input.readUInt32BE(next - 4)) return input;
    const tag = input.toString("latin1", i + 4, i + 8);
    if (tag === "acTL" || (i === 8 && tag !== "IHDR")) return input;
    if (tag === "IDAT") {
      if (end && end !== i) return input;
      start ||= i;
      end = next;
      blocks.push(input.subarray(i + 8, next - 4));
    }
    if (tag === "IEND") { complete = next === input.length; break; }
    i = next;
  }
  if (!complete || !start) return input;
  try {
    const raw = await promisify(inflate)(Buffer.concat(blocks), {maxOutputLength: 32 * 1024 * 1024});
    const compressed = await promisify(deflate)(raw, {level: 9});
    if (compressed.length + 12 >= end - start) return input;
    const chunk = Buffer.alloc(compressed.length + 12);
    chunk.writeUInt32BE(compressed.length);
    chunk.write("IDAT", 4);
    compressed.copy(chunk, 8);
    chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
    return Buffer.concat([input.subarray(0, start), chunk, input.subarray(end)]);
  } catch { return input; }
}

// Inspect the SVG root only. Never load styles, scripts or linked resources.
export function svgDimensions(source:string){
  const root=/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b([^>]*)>/i.exec(source.slice(0,16384))?.[1];
  if(!root)return;
  const attr=(key:string)=>new RegExp("\\s"+key+"\\s*=\\s*['\"]([^'\"]+)['\"]","i").exec(root)?.[1]?.trim();
  const size=(key:string)=>Number(/^([\d.]+)(?:px)?$/.exec(attr(key)??"")?.[1]);
  const view=attr("viewBox")?.split(/[,\s]+/).map(Number);
  const valid=(w?:number,h?:number)=>Number.isFinite(w)&&Number.isFinite(h)&&w!>0&&h!>0;
  const w=size("width"),h=size("height");
  if(valid(w,h))return w+" × "+h+" px";
  if(view?.length===4&&valid(view[2],view[3]))return "viewBox "+view[2]+" × "+view[3];
}
