import { findFrontMatterRange } from "./frontmatter";
import { localLinks, localTarget } from "./local-links";

// This is a preservation check, not an import or rewrite. Never expand YAML
// aliases or construct objects from tags. A plain string may be a cover path
// under any name, including in nested maps and sequences.
async function frontMatterPaths(text: string, add: (href: string) => void) {
  if (!/^\uFEFF?[ \t]*---[ \t]*\r?\n/.test(text)) return;
  const range = findFrontMatterRange(text);
  if (!range) return;
  const { parseDocument, visit } = require("yaml") as typeof import("yaml");
  const header = text.slice(text.indexOf("\n") + 1, text.lastIndexOf("\n", range.endOffset));
  const yaml = parseDocument(header, { schema: "failsafe", resolveKnownTags: false });
  if (yaml.errors.length) throw new Error("Cannot safely review images with invalid YAML front matter.");
  visit(yaml, {
    Scalar(_, node) {
      if (typeof node.value === "string") add(node.value);
    }
  });
}

function htmlPaths(html: string, add: (href: string) => void) {
  // Only HTML tokens reach here. Quoted attributes may contain '>' and newlines.
  for (const [tag] of html.matchAll(/<(?:img|source)(?=\s)(?:[^"'><]|"[^"]*"|'[^']*')*>/gi)) {
    for (const match of tag.matchAll(/\s([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const key = match[1]!.toLowerCase();
      const value = match[2] ?? match[3] ?? match[4]!;
      if (key === "src") add(value);
      if (key === "srcset") {
        for (const candidate of value.split(",")) add(candidate.trim().split(/\s+/)[0]!);
      }
    }
  }
}

export async function collectImageReferences(
  file: string, root: string, text: string, references: Set<string>
) {
  function remember(value: string) {
    const target = localTarget(file, root, { file: value });
    if (target) references.add(target.normalize().toLowerCase());
  }
  function add(href: string) {
    const raw = href.trim().split(/[?#]/, 1)[0]!;
    if (!raw || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(raw)) return;
    let decoded = raw;
    try { decoded = decodeURIComponent(raw); } catch { /* literal percent sign */ }
    remember(decoded.replaceAll("\\", "/"));
  }
  await frontMatterPaths(text, add);
  for (const link of localLinks(text, (html, unescape) => htmlPaths(html, path => add(unescape(path))))) {
    if (link.file) remember(link.file);
  }
}
