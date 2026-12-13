import { crc32, deflate, inflate } from "node:zlib";
import { promisify } from "node:util";
import path from "node:path";

export function imagePrefix(pattern: string, file: string, date = new Date()) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("");
  return Array.from(pattern.replaceAll("{date}", day).replaceAll("{doc}", () => path.parse(file).name)
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")).slice(0, 48).join("") || "fig";
}

const inflateBytes = promisify(inflate);
const deflateBytes = promisify(deflate);

// Recompress filtered scanlines only. Preserve metadata and skip animations.
export async function smallerPng(input: Buffer) {
  if (input.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return input;
  let start = 0, end = 0, complete = false;
  let payload = 0;
  for (let i = 8; i + 12 <= input.length;) {
    const next = i + input.readUInt32BE(i) + 12;
    if (next > input.length || crc32(input.subarray(i + 4, next - 4)) !== input.readUInt32BE(next - 4)) return input;
    const tag = input.toString("latin1", i + 4, i + 8);
    if (i === 8 ? tag !== "IHDR" || next - i !== 25 : tag === "IHDR") return input;
    if (tag === "acTL" || tag === "fcTL" || tag === "fdAT") return input;
    if (tag === "IDAT") {
      if (end && end !== i) return input;
      start ||= i;
      end = next;
      payload += next - i - 12;
    }
    if (tag === "IEND") { complete = next === input.length && next - i === 12; break; }
    i = next;
  }
  if (!complete || !payload) return input;
  try {
    // Single IDAT needs no copy. For fragmented streams retain no per-chunk objects.
    let stream = input.subarray(start + 8, end - 4);
    if (stream.length !== payload) {
      stream = Buffer.alloc(payload);
      for (let i = start, offset = 0; i < end;) {
        const length = input.readUInt32BE(i);
        input.copy(stream, offset, i + 8, i + 8 + length);
        offset += length;
        i += length + 12;
      }
    }
    const raw = await inflateBytes(stream, {maxOutputLength: 32 * 1024 * 1024});
    const compressed = await deflateBytes(raw, {level: 9});
    if (compressed.length + 12 >= end - start) return input;
    const size = compressed.length + 12;
    const output = Buffer.alloc(input.length - (end - start) + size);
    input.copy(output, 0, 0, start);
    const chunk = output.subarray(start, start + size);
    chunk.writeUInt32BE(compressed.length);
    chunk.write("IDAT", 4);
    compressed.copy(chunk, 8);
    chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
    input.copy(output, start + size, end);
    return output;
  } catch { return input; }
}

// Inspect the SVG root only. Never load styles, scripts or linked resources.
export function svgDimensions(source: string) {
  const prefix = source.slice(0, 16384);
  const root = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--(?:[^-]|-(?!->))*-->\s*)*<svg(?=[\s/>])/i.exec(prefix);
  if (!root) return;
  const attrs = new Map<string, string>();
  const attribute = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  let pos = root[0].length;
  while (true) {
    attribute.lastIndex = pos;
    const match = attribute.exec(prefix);
    if (!match) break;
    attrs.set(match[1]!.toLowerCase(), (match[2] ?? match[3]!).trim());
    pos = attribute.lastIndex;
  }
  if (!/^\s*\/?>/.test(prefix.slice(pos))) return;
  const numeric = (value: string) =>
    /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN;
  const size = (name: string) => numeric((attrs.get(name) ?? "").replace(/px$/i, ""));
  const w = size("width"), h = size("height");
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return w + " × " + h + " px";
  const view = attrs.get("viewbox")?.split(/\s*,\s*|\s+/).map(numeric);
  if (view?.length === 4 && view.every(Number.isFinite) && view[2]! > 0 && view[3]! > 0)
    return "viewBox " + view[2] + " × " + view[3];
}
