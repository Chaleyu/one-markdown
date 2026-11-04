import {
  preferredLineEnding,
  type ReplacementEdit
} from "./text-lines";

export interface FootnoteInsertion {
  readonly label: string;
  readonly edits: readonly ReplacementEdit[];
  readonly text: string;
}

export function insertFootnote(
  content: string,
  referenceOffset: number,
  labelSource = ""
): FootnoteInsertion {
  if (
    !Number.isInteger(referenceOffset) ||
    referenceOffset < 0 ||
    referenceOffset > content.length
  ) {
    throw new Error("The footnote reference offset is outside the document.");
  }

  const label = uniqueLabel(content, asciiLabel(labelSource));
  const eol = preferredLineEnding(content);
  const reference = `[^${label}]`;
  const definition = `[^${label}]: `;
  const separator = content.length === 0
    ? ""
    : content.endsWith(eol + eol)
      ? ""
      : content.endsWith(eol)
        ? eol
        : eol + eol;

  const edits: ReplacementEdit[] = [{
    start: referenceOffset,
    end: referenceOffset,
    newText: reference
  }];
  const definitionOffset = content.length;
  if (referenceOffset === definitionOffset) {
    edits[0] = {
      start: referenceOffset,
      end: referenceOffset,
      newText: content.length === 0 || content.endsWith(eol)
        ? `${separator}${reference}${eol}${definition}${eol}`
        : `${reference}${separator}${definition}${eol}`
    };
  } else {
    edits.push({
      start: definitionOffset,
      end: definitionOffset,
      newText: `${separator}${definition}${eol}`
    });
  }

  let text = content;
  for (const edit of [...edits].sort((left, right) => right.start - left.start)) {
    text = text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
  }
  return { label, edits, text };
}

function uniqueLabel(content: string, base: string): string {
  const existing = new Set<string>();
  for (const match of content.matchAll(/\[\^([^\]\s]+)\]:/g)) {
    if (match[1]) {
      existing.add(match[1].toLocaleLowerCase());
    }
  }
  let candidate = base;
  let suffix = 2;
  while (existing.has(candidate.toLocaleLowerCase())) {
    candidate = `${base}-${suffix++}`;
  }
  return candidate;
}

function asciiLabel(value: string): string {
  const label = value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return label || "note";
}
