import path from "node:path";
import { documentAnchors } from "./anchors";
import { anchorDestination, destinationRanges, localLinks } from "./local-links";
import { splitTextLines, type ReplacementEdit } from "./text-lines";
import { applyReplacementEdits } from "./table-formatter";

export function sectionIndex(source: string) {
  const anchors = documentAnchors(source);
  const headings = anchors.targets.filter(h => h.level > 0);
  const explicit = new Set<string>();
  for (const target of anchors.targets) if (!target.level) explicit.add(target.slug);
  return { headings, explicit, ambiguous: !!anchors.duplicates.length, lines: splitTextLines(source), links: localLinks(source) };
}

export function sectionAt(source: string, line: number, data = sectionIndex(source)) {
  const { headings, explicit, ambiguous, lines, links } = data;
  const index = headings.findLastIndex(h => h.line <= line);
  const heading = headings[index];
  if (!heading) return;
  let boundary = index + 1;
  while (boundary < headings.length && headings[boundary]!.level > heading.level) boundary++;
  const next = headings[boundary];
  const references = links.filter(l => !l.image && l.href.startsWith("#") &&
    !explicit.has(l.fragment) && l.fragment.toLowerCase() === heading.slug);
  return { ambiguous, explicit, heading, headings, index, links, references, start: lines[heading.line]!.start,
    end: next ? lines[next.line]!.start : source.length };
}

// Rebind by original heading position, including siblings whose suffix changed.
export function renameHeading(source: string, line: number, name: string, data = sectionIndex(source), file?: string): ReplacementEdit[] | undefined {
  const section = sectionAt(source, line, data);
  if (!section || !name.trim() || /[\r\n]/.test(name)) return;
  const { heading, headings, links, index } = section;
  const row = data.lines[heading.line]!;
  const prefix = row.content.match(/^ {0,3}(?:#{1,6}[ \t]+)?/)![0];
  const start = row.start + prefix.length;
  if (!heading.text || !row.content.startsWith(heading.text, prefix.length) ||
      !/^\s*(?:#+\s*)?$/.test(row.content.slice(prefix.length + heading.text.length))) return;
  const first = { start, end: start + heading.text.length, newText: name.trim() };
  const changed = applyReplacementEdits(source, [first]);
  const anchors = documentAnchors(changed);
  const next = anchors.targets.filter(target => target.level > 0);
  if (next.length !== headings.length || next[index]?.text !== name.trim() ||
      next.some((h, i) => h.level !== headings[i]!.level || h.line !== headings[i]!.line) ||
      anchors.duplicates.length || section.ambiguous) return;
  const remap = new Map<string, string>();
  for (const [i, heading] of headings.entries()) {
    const slug = next[i]!.slug;
    if (slug !== heading.slug) remap.set(heading.slug, slug);
  }
  const updates = new Map<number, string>();
  const wanted = new Set<string>();
  for (const [i, link] of links.entries()) {
    const self = file && link.file && !path.isAbsolute(link.file) &&
      path.relative(file,path.resolve(path.dirname(file),link.file)) === "";
    if (link.image || section.explicit.has(link.fragment) || (!self && !link.href.startsWith("#"))) continue;
    const old = link.fragment.toLowerCase();
    const slug = remap.get(old);
    if (slug) {
      wanted.add(link.href);
      updates.set(i, anchorDestination(link.href, slug));
    }
  }
  const ranges = destinationRanges(source, links, wanted, true);
  const edits = new Map<number, ReplacementEdit>([[start, first]]);
  for (const [i, newText] of updates) {
    const range = ranges.get(i);
    if (!range) return;
    edits.set(range.start, { start: range.start, end: range.end, newText });
  }
  const plan = [...edits.values()].sort((a,b) => a.start - b.start);
  if (plan.some((e,i) => i > 0 && e.start < plan[i-1]!.end)) return;
  const checked = localLinks(applyReplacementEdits(source, plan));
  if (checked.length !== links.length || checked.some((l,i) => l.image !== links[i]!.image ||
      l.href !== (updates.get(i) ?? links[i]!.href))) return;
  return plan;
}

export function lookupSection(source: string, line: number, data = sectionIndex(source)) {
  const section = sectionAt(source, line, data);
  if (!section) return;
  const { start, end, references, heading } = section;
  return { start, end, heading, references: references.map(({line}) => ({line})) };
}
