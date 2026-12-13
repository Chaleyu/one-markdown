import { proseTokens } from "./writing-tools";
import { splitTextLines } from "./text-lines";
export type Hint = {
  start: number;
  end: number;
  replacement: string;
  kind: "space" | "unit" | "punctuation" | "term";
};

const maxHints = 300;
const punctuation: Record<string, string> = {
  ",": "，",
  ":": "：",
  ";": "；",
  "?": "？",
  "!": "！",
  ".": "。"
};

export function terminologyPairs(rules: readonly string[]) {
  const pairs = new Map<string, string>();
  for (const rule of rules.slice(0, 100)) {
    if (typeof rule !== "string" || rule.length > 140) continue;
    const [a, b, extra] = rule.split("=", 3).map((value) => value.trim());
    if (extra === undefined && a && b && a !== b && !pairs.has(a) && /^[\p{L}\p{N} .-]+$/u.test(b)) {
      pairs.set(a, b);
    }
  }
  return pairs;
}

export function proseHints(source: string, rules: string[]) {
  const result: Hint[] = [];
  if (!source || source.length > 256 * 1024) return result;
  const lines = splitTextLines(source);
  const pairs = terminologyPairs(rules);
  // Only offer edits where the literal source can be mapped without guessing.
  scan: for (const token of proseTokens(source)) {
    if (token.type !== "inline" || !token.map || !token.children) continue;
    let lineIndex = token.map[0],
      linkDepth = 0,
      literalDepth = 0;
    for (const child of token.children) {
      if (child.type === "softbreak" || child.type === "hardbreak") {
        lineIndex =
          child.meta?.sourceLine === undefined ? lineIndex + 1 : token.map[0] + child.meta.sourceLine + 1;
        continue;
      }
      if (child.type === "link_open") linkDepth++;
      if (child.type === "link_close") linkDepth--;
      const part = child.content;
      if (
        child.type === "html_inline" &&
        /^<\/?(?:code|kbd|samp|pre|script|style|textarea)(?=[\s>])/i.test(part)
      ) {
        if (part.startsWith("</")) literalDepth = Math.max(0, literalDepth - 1);
        else if (!part.endsWith("/>")) literalDepth++;
      }
      if (child.type !== "text" || linkDepth || literalDepth || !part || part.includes("\n")) {
        for (let i = part.indexOf("\n"); i >= 0; i = part.indexOf("\n", i + 1)) lineIndex++;
        continue;
      }
      const line = lines[lineIndex];
      if (!line || lineIndex >= token.map[1] || /[\\@]/.test(part)) continue;
      const pos = line.content.indexOf(part);
      if (pos < 0 || line.content.indexOf(part, pos + 1) !== -1) continue;
      const base = line.start + pos;
      const urls = [...part.matchAll(/(?:https?:\/\/|www\.)[^\s，。！？]+/gi)];
      const add = (start: number, length: number, replacement: string, kind: Hint["kind"]) => {
        // An edit can start before a URL and still overlap its scheme.
        let lo = 0,
          hi = urls.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          const url = urls[mid]!;
          if (url.index + url[0].length < start) lo = mid + 1;
          else hi = mid;
        }
        const url = urls[lo];
        if (url && (start >= url.index || start + length > url.index)) return;
        const from = base + start,
          end = from + length;
        if (
          result.length >= maxHints ||
          result.some((h) => h.start === from || (from < h.end && end > h.start))
        )
          return;
        result.push({ start: from, end, replacement, kind });
      };
      const hasHan = /\p{Script=Han}/u.test(part);
      const before = line.content.slice(Math.max(0, pos - 3), pos);
      const after = line.content.slice(pos + part.length, pos + part.length + 3);
      if (/\p{Script=Han}$/u.test(part) && /^(?:\*\*|__)[A-Za-z0-9]/.test(after))
        add(part.length, 0, " ", "space");
      if (/^\p{Script=Han}/u.test(part) && /[A-Za-z0-9](?:\*\*|__)$/.test(before)) add(0, 0, " ", "space");
      for (const [a, b] of pairs) {
        for (let j = part.indexOf(a); j >= 0; j = part.indexOf(a, j + a.length)) {
          if (result.length >= maxHints) break scan;
          add(j, a.length, b, "term");
        }
      }
      if (hasHan)
        for (const m of part.matchAll(/(?:\p{Script=Han}(?=[A-Za-z0-9])|[A-Za-z0-9](?=\p{Script=Han}))/gu)) {
          add(m.index + m[0].length, 0, " ", "space");
          if (result.length >= maxHints) break scan;
        }
      if (/[0-9]/.test(part))
        for (const m of part.matchAll(
          /(?<![A-Za-z0-9])\d+(?:\.\d+)?(?=(?:[kMG]?Hz|m?s|[mc]?m|kg|[μmk]?[AVW]|[pnuμm]?[FH]|°[CF]|Ω|kΩ|[μn]s|[KMGT]i?B)(?![A-Za-z0-9]))/g
        )) {
          add(m.index + m[0].length, 0, " ", "unit");
          if (result.length >= maxHints) break scan;
        }
      if (hasHan)
        for (const m of part.matchAll(/(?<=\p{Script=Han})[,;:!?.](?=\p{Script=Han}|$)/gu)) {
          add(m.index, 1, punctuation[m[0]]!, "punctuation");
          if (result.length >= maxHints) break scan;
        }
    }
  }
  return result.sort((a, b) => a.start - b.start);
}
