import { splitTextLines, type TextLine as SourceLine } from "./text-lines";
import { findFrontMatterRange, blankFrontMatterLines } from "./frontmatter";
import { isEscaped } from "./markdown-math-block";
import MarkdownIt from "markdown-it";

export type MarkdownInlineStyle =
  | "bold"
  | "italic"
  | "strikethrough"
  | "codeSpan";

export type MarkdownEditingOperation =
  | {
      readonly kind: "inline";
      readonly style: MarkdownInlineStyle;
    }
  | {
      readonly kind: "heading";
      readonly direction: "up" | "down";
    }
  | {
      readonly kind: "codeBlock";
    }
  | {
      readonly kind: "link";
    }
  | {
      readonly kind: "task";
    };

export interface MarkdownEditingSelection {
  readonly anchor: number;
  readonly active: number;
}

export interface MarkdownTextEdit {
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

export interface MarkdownEditingPlan {
  readonly changed: boolean;
  readonly edits: readonly MarkdownTextEdit[];
  readonly selections: readonly MarkdownEditingSelection[];
}

export type MarkdownEditingRefusalCode =
  | "invalid-source"
  | "invalid-selection"
  | "overlapping-selections"
  | "protected-context"
  | "unsafe-inline-selection"
  | "conflicting-edits";

export type MarkdownEditingPlanResult =
  | {
      readonly ok: true;
      readonly plan: MarkdownEditingPlan;
    }
  | {
      readonly ok: false;
      readonly code: MarkdownEditingRefusalCode;
      readonly message: string;
    };

export interface MarkdownEditingOptions {
  /**
   * Overrides the line ending detected from the source. Line ending support is
   * relevant to code-block insertion; other operations preserve the source
   * bytes around the edited range.
   */
  readonly lineEnding?: "\n" | "\r\n";
}

interface InternalEdit extends MarkdownTextEdit {
  readonly id: number;
}

interface OffsetRange {
  readonly start: number;
  readonly end: number;
}

interface BlockRange extends OffsetRange {
  readonly kind:
    | "frontMatter"
    | "fencedCode"
    | "indentedCode"
    | "htmlBlock"
    | "inlineHtml";
  readonly startLine: number;
  readonly endLine: number;
  readonly closeLineStart?: number;
  readonly closeLineContentEnd?: number;
}

interface InlineCodeRange extends OffsetRange {
  readonly openEnd: number;
  readonly closeStart: number;
  readonly markerLength: number;
  readonly closed: boolean;
}

interface LineBounds extends OffsetRange {
  readonly contentEnd: number;
}

interface EndpointBinding {
  readonly edit: InternalEdit;
  readonly replacementOffset: number;
}

interface SelectionBindings {
  anchor?: EndpointBinding;
  active?: EndpointBinding;
}

interface EditBuilder {
  readonly source: string;
  readonly selections: readonly MarkdownEditingSelection[];
  readonly edits: InternalEdit[];
  readonly bindings: Map<number, SelectionBindings>;
  nextEditId: number;
}

interface InlineTarget extends OffsetRange {
  readonly empty: boolean;
}

interface Wrapper extends OffsetRange {
  readonly marker: string;
  readonly prefixLength: number;
}

interface LinkRange extends OffsetRange {
  readonly labelStart: number;
  readonly labelEnd: number;
  readonly image: boolean;
}

const markdownParser = new MarkdownIt({ html: true });

export function planMarkdownEditing(
  request: {
    readonly source: string;
    readonly selections: readonly MarkdownEditingSelection[];
    readonly operation: MarkdownEditingOperation;
  },
  options: MarkdownEditingOptions = {}
): MarkdownEditingPlanResult {
  if (typeof request.source !== "string") {
    return refusal("invalid-source", "Markdown source must be a string.");
  }
  if (!request.selections.length) {
    return refusal("invalid-selection", "At least one selection is required.");
  }

  const normalizedSelections = request.selections.map(selection => ({
    anchor: selection.anchor,
    active: selection.active,
    start: Math.min(selection.anchor, selection.active),
    end: Math.max(selection.anchor, selection.active),
    empty: selection.anchor === selection.active
  }));
  for (const selection of normalizedSelections) {
    if (
      !Number.isInteger(selection.anchor) ||
      !Number.isInteger(selection.active) ||
      selection.anchor < 0 ||
      selection.active < 0 ||
      selection.anchor > request.source.length ||
      selection.active > request.source.length
    ) {
      return refusal(
        "invalid-selection",
        "Every selection must use integer offsets inside the source."
      );
    }
  }

  const ordered = [...normalizedSelections].sort(
    (left, right) => left.start - right.start || left.end - right.end
  );
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (previous && current && current.start < previous.end) {
      return refusal(
        "overlapping-selections",
        "Overlapping selections cannot be edited as one atomic plan."
      );
    }
  }

  const sourceLines = splitLines(request.source);
  const tokens = editingTokens(request.source);
  const blockRanges = collectBlockRanges(request.source, sourceLines, tokens);
  const inlineCodeRanges = collectInlineCodeRanges(
    request.source,
    blockRanges
  );
  const eol = options.lineEnding ??
    (request.source.includes("\r\n") ? "\r\n" : "\n");
  const builder: EditBuilder = {
    source: request.source,
    selections: request.selections,
    edits: [],
    bindings: new Map(),
    nextEditId: 1
  };

  const operation = request.operation;
  let refusalResult: MarkdownEditingPlanResult | undefined;
  switch (operation.kind) {
    case "inline":
      refusalResult = planInline(builder, normalizedSelections, operation.style,
        collectInlineContainerRanges(sourceLines, tokens), blockRanges, inlineCodeRanges);
      break;
    case "heading":
      refusalResult = planHeading(builder, normalizedSelections, operation.direction, sourceLines, blockRanges, inlineCodeRanges);
      break;
    case "codeBlock":
      refusalResult = planCodeBlock(builder, normalizedSelections, sourceLines, blockRanges, inlineCodeRanges, eol);
      break;
    case "link":
      refusalResult = planLink(builder, normalizedSelections, sourceLines, blockRanges, inlineCodeRanges);
      break;
    default:
      refusalResult = planTaskList(builder, normalizedSelections, sourceLines, blockRanges, inlineCodeRanges);
  }
  return refusalResult ?? finalizePlan(builder);
}

function planInline(
  builder: EditBuilder,
  selections: readonly NormalizedSelection[],
  style: MarkdownInlineStyle,
  inlineContainers: readonly OffsetRange[],
  blocks: readonly BlockRange[],
  inlineCode: readonly InlineCodeRange[]
): MarkdownEditingPlanResult | undefined {
  for (let index = 0; index < selections.length; index += 1) {
    const selection = selections[index];
    if (!selection) {
      continue;
    }
    if (rangeTouchesBlock(selection, blocks)) {
      return refusal(
        "protected-context",
        "Inline formatting is disabled inside front matter, HTML, or code blocks."
      );
    }
    if (
      !selection.empty &&
      !inlineContainers.some(container =>
        container.start <= selection.start &&
        selection.end <= container.end
      )
    ) {
      return refusal(
        "unsafe-inline-selection",
        "Inline formatting requires a selection inside one Markdown inline block. Select each paragraph separately."
      );
    }

    const containingCodeSpan = inlineCode.find(range =>
      range.closed && selectionWithinRange(range, selection)
    );
    if (style === "codeSpan" && containingCodeSpan) {
      const edit = addEdit(
        builder,
        containingCodeSpan.start,
        containingCodeSpan.end,
        codeSpanContent(
          builder.source.slice(
            containingCodeSpan.openEnd,
            containingCodeSpan.closeStart
          )
        )
      );
      bindSelectionAfterRemoval(
        builder,
        index,
        selection,
        edit,
        0,
        edit.newText.length,
        containingCodeSpan.openEnd,
        containingCodeSpan.closeStart
      );
      continue;
    }
    if (style !== "codeSpan" && selectionTouchesInlineCode(
      selection,
      inlineCode
    )) {
      return refusal(
        "protected-context",
        "Text formatting does not edit Markdown inside an inline code span."
      );
    }
    if (style === "codeSpan") {
      const partialCode = inlineCode.some(range =>
        rangesIntersect(range, selection) &&
        !selectionWithinRange(range, selection) &&
        !selectionContainsRange(selection, range)
      );
      if (partialCode) {
        return refusal(
          "protected-context",
          "A selection that only partly overlaps inline code is ambiguous."
        );
      }
    }

    let target = inlineTarget(builder.source, selection, style);
    const wrapper = findInlineWrapper(builder.source, target, style);
    if (wrapper) {
      const replacement = builder.source.slice(
        wrapper.start + wrapper.prefixLength,
        wrapper.end - wrapper.marker.length
      );
      const edit = addEdit(
        builder,
        wrapper.start,
        wrapper.end,
        style === "codeSpan" ? codeSpanContent(replacement) : replacement
      );
      const replacementStart = edit.newText.indexOf(replacement) >= 0
        ? edit.newText.indexOf(replacement)
        : 0;
      const replacementEnd = replacementStart + replacement.length;
      bindSelectionAfterRemoval(
        builder,
        index,
        selection,
        edit,
        replacementStart,
        replacementEnd,
        wrapper.start + wrapper.prefixLength,
        wrapper.end - wrapper.marker.length
      );
      continue;
    }

    const marker = inlineMarker(style, target, builder.source);
    const edit = addEdit(
      builder,
      target.start,
      target.end,
      marker.prefix + builder.source.slice(target.start, target.end) + marker.suffix
    );
    const contentStart = marker.contentStart;
    if (!selection.empty) {
      bindSelectionToRange(
        builder,
        index,
        selection,
        edit,
        0,
        edit.newText.length
      );
    } else {
      const cursor = selection.active;
      const contentOffset = target.empty
        ? contentStart
        : cursor === target.end
          ? edit.newText.length
          : contentStart + Math.max(0, cursor - target.start);
      bindSelection(
        builder,
        index,
        { edit, replacementOffset: contentOffset },
        { edit, replacementOffset: contentOffset }
      );
    }
  }
  return undefined;
}

function planHeading(
  builder: EditBuilder,
  selections: readonly NormalizedSelection[],
  direction: "up" | "down",
  lines: readonly SourceLine[],
  blocks: readonly BlockRange[],
  inlineCode: readonly InlineCodeRange[]
): MarkdownEditingPlanResult | undefined {
  if (selections.some(selection =>
    selectionTouchesBlock(selection, blocks) ||
    inlineCode.some(range => selectionWithinRange(range, selection))
  )) {
    return refusal(
      "protected-context",
      "Heading changes are disabled inside Markdown literal contexts."
    );
  }
  const lineNumbers = selectedLineNumbers(lines, selections);
  for (const lineNumber of lineNumbers) {
    const line = lines[lineNumber];
    if (!line) {
      continue;
    }
    if (isProtectedLine(lineNumber, blocks) || isThematicBreak(line.content)) {
      return refusal(
        "protected-context",
        "A selected line is a literal block or thematic break."
      );
    }
    if (isSetextHeading(lines, lineNumber)) {
      return refusal(
        "protected-context",
        "Setext headings are not rewritten as ATX headings."
      );
    }
    const heading = /^( {0,3})(#{1,6})(?=[ \t]|$)/.exec(line.content);
    if (!heading || heading[1] === undefined || heading[2] === undefined) {
      if (direction === "up") {
        const insertion = line.content.length - line.content.trimStart().length;
        addEdit(builder, line.start + insertion, line.start + insertion, "# ");
      }
      continue;
    }
    const level = heading[2].length;
    const markerStart = line.start + heading[1].length;
    if (direction === "up") {
      if (level < 6) {
        addEdit(builder, markerStart + level, markerStart + level, "#");
      }
    } else if (level === 1) {
      const followingSpace = /^[ \t]+/.exec(
        line.content.slice(heading[1].length + level)
      )?.[0] ?? "";
      addEdit(
        builder,
        markerStart,
        markerStart + level + followingSpace.length,
        ""
      );
    } else {
      addEdit(builder, markerStart + level - 1, markerStart + level, "");
    }
  }
  return undefined;
}

function planCodeBlock(
  builder: EditBuilder,
  selections: readonly NormalizedSelection[],
  lines: readonly SourceLine[],
  blocks: readonly BlockRange[],
  inlineCode: readonly InlineCodeRange[],
  eol: "\n" | "\r\n"
): MarkdownEditingPlanResult | undefined {
  for (let index = 0; index < selections.length; index += 1) {
    const selection = selections[index];
    if (!selection) {
      continue;
    }
    const containingBlock = blocks.find(block =>
      rangeContainsSelection(block, selection)
    );
    if (containingBlock) {
      const closeLine = lines[containingBlock.endLine - 1];
      const isCompleteFence =
        containingBlock.kind === "fencedCode" &&
        closeLine !== undefined &&
        selection.start === containingBlock.start &&
        selection.end === closeLine.contentEnd &&
        containingBlock.closeLineStart !== undefined;
      if (!isCompleteFence) {
        return refusal(
          "protected-context",
          "Select the complete fenced block to remove it; partial edits inside a code block are disabled."
        );
      }
      const contentEnd =
        containingBlock.closeLineStart !== undefined &&
        closeLine
          ? containingBlock.closeLineStart -
            lineEndingBefore(lines, containingBlock.endLine - 1).length
          : containingBlock.start;
      const content = builder.source.slice(
        lineAfterStart(lines, containingBlock.startLine),
        contentEnd
      );
      const edit = addEdit(
        builder,
        containingBlock.start,
        containingBlock.end,
        content
      );
      bindSelectionToRange(
        builder,
        index,
        selection,
        edit,
        0,
        content.length
      );
      continue;
    }
    if (rangeTouchesBlock(selection, blocks) ||
        selectionTouchesInlineCode(selection, inlineCode)) {
      return refusal(
        "protected-context",
        "Code-block changes are disabled inside literal code or HTML."
      );
    }

    if (selection.empty) {
      const insertion = `\`\`\`${eol}${eol}\`\`\``;
      const edit = addEdit(
        builder,
        selection.start,
        selection.end,
        insertion
      );
      const caret = 3 + eol.length;
      bindSelection(
        builder,
        index,
        { edit, replacementOffset: caret },
        { edit, replacementOffset: caret }
      );
      continue;
    }

    const selectedText = builder.source.slice(selection.start, selection.end);
    const leadingBreak =
      selection.start > 0 &&
      builder.source[selection.start - 1] !== "\n" &&
      builder.source[selection.start - 1] !== "\r"
        ? eol
        : "";
    const trailingBreak =
      selection.end < builder.source.length &&
      builder.source[selection.end] !== "\n" &&
      builder.source[selection.end] !== "\r"
        ? eol
        : "";
    const beforeClosing = selectedText.endsWith("\n") ? "" : eol;
    const replacement =
      `${leadingBreak}\`\`\`${eol}${selectedText}${beforeClosing}\`\`\`${trailingBreak}`;
    const edit = addEdit(
      builder,
      selection.start,
      selection.end,
      replacement
    );
    const contentStart =
      leadingBreak.length + 3 + eol.length;
    bindSelectionToRange(
      builder,
      index,
      selection,
      edit,
      contentStart,
      contentStart + selectedText.length
    );
  }
  return undefined;
}

function planLink(
  builder: EditBuilder,
  selections: readonly NormalizedSelection[],
  lines: readonly SourceLine[],
  blocks: readonly BlockRange[],
  inlineCode: readonly InlineCodeRange[]
): MarkdownEditingPlanResult | undefined {
  for (let index = 0; index < selections.length; index += 1) {
    const selection = selections[index];
    if (!selection) {
      continue;
    }
    if (rangeTouchesBlock(selection, blocks) ||
        selectionTouchesInlineCode(selection, inlineCode)) {
      return refusal(
        "protected-context",
        "Link changes are disabled inside front matter, HTML, or code."
      );
    }
    const existing = findInlineLink(lines, selection, blocks);
    if (existing) {
      if (existing.image) {
        return refusal(
          "protected-context",
          "Inline image syntax is not converted by the link command."
        );
      }
      const label = builder.source.slice(
        existing.labelStart,
        existing.labelEnd
      );
      const edit = addEdit(
        builder,
        existing.start,
        existing.end,
        label
      );
      bindSelectionAfterRemoval(
        builder,
        index,
        selection,
        edit,
        0,
        label.length,
        existing.labelStart,
        existing.labelEnd
      );
      continue;
    }

    const target = inlineTarget(builder.source, selection, "bold");
    const label = builder.source.slice(target.start, target.end);
    const replacement = `[${label}]()`;
    const destinationOffset = replacement.length - 1;
    const edit = addEdit(
      builder,
      target.start,
      target.end,
      replacement
    );
    bindSelection(
      builder,
      index,
      { edit, replacementOffset: destinationOffset },
      { edit, replacementOffset: destinationOffset }
    );
  }
  return undefined;
}

function planTaskList(
  builder: EditBuilder,
  selections: readonly NormalizedSelection[],
  lines: readonly SourceLine[],
  blocks: readonly BlockRange[],
  inlineCode: readonly InlineCodeRange[]
): MarkdownEditingPlanResult | undefined {
  if (selections.some(selection =>
    selectionTouchesBlock(selection, blocks) ||
    inlineCode.some(range => selectionWithinRange(range, selection))
  )) {
    return refusal(
      "protected-context",
      "Task-list changes are disabled inside code, HTML, or front matter."
    );
  }

  const candidates = selectedLineNumbers(lines, selections)
    .map(lineNumber => {
      const line = lines[lineNumber];
      const match = line
        ? /^(\s*)([-+*]|\d+[.)])(\s+)(\[[ xX]\])?/.exec(line.content)
        : undefined;
      return line && match
        ? {
            line,
            lineNumber,
            match
          }
        : undefined;
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> =>
      candidate !== undefined &&
      !isProtectedLine(candidate.lineNumber, blocks)
    );
  if (!candidates.length) {
    return undefined;
  }

  const taskCandidates = candidates.filter(candidate =>
    candidate.match[4] !== undefined
  );
  const firstTask = taskCandidates[0];
  const targetChecked = firstTask
    ? firstTask.match[4]?.toLowerCase() !== "[x]"
    : false;
  const targetCharacter = targetChecked ? "x" : " ";

  for (const candidate of candidates) {
    const marker = candidate.match[4];
    if (marker) {
      const checked = marker.toLowerCase() === "[x]";
      if (checked !== targetChecked) {
        const taskStart =
          candidate.line.start + candidate.match[0].lastIndexOf(marker);
        addEdit(
          builder,
          taskStart + 1,
          taskStart + 2,
          targetCharacter
        );
      }
    } else {
      const insertion =
        candidate.line.start + candidate.match[0].length;
      addEdit(
        builder,
        insertion,
        insertion,
        "[ ] "
      );
    }
  }
  return undefined;
}

function inlineTarget(
  source: string,
  selection: NormalizedSelection,
  style: MarkdownInlineStyle
): InlineTarget {
  if (!selection.empty) {
    return {
      start: selection.start,
      end: selection.end,
      empty: false
    };
  }
  const cursor = selection.active;
  if (style === "strikethrough") {
    const body = listBodyRange(source, cursor);
    if (body) {
      return body;
    }
  }
  return {
    ...wordRange(source, cursor),
    empty: false
  };
}

function findInlineWrapper(
  source: string,
  target: InlineTarget,
  style: MarkdownInlineStyle
): Wrapper | undefined {
  const text = source.slice(target.start, target.end);
  const markers = style === "codeSpan"
    ? codeSpanMarkersForExactText(text)
    : inlineMarkers(style);
  for (const marker of markers) {
    if (
      text.length >= marker.length * 2 &&
      text.startsWith(marker) &&
      text.endsWith(marker)
    ) {
      return {
        start: target.start,
        end: target.end,
        marker,
        prefixLength: marker.length
      };
    }
    if (
      target.start >= marker.length &&
      target.end + marker.length <= source.length &&
      source.slice(target.start - marker.length, target.start) === marker &&
      source.slice(target.end, target.end + marker.length) === marker
    ) {
      return {
        start: target.start - marker.length,
        end: target.end + marker.length,
        marker,
        prefixLength: marker.length
      };
    }
  }
  return undefined;
}

function inlineMarker(
  style: MarkdownInlineStyle,
  target: InlineTarget,
  source: string
): {
  readonly prefix: string;
  readonly suffix: string;
  readonly contentStart: number;
} {
  if (style === "bold") {
    return { prefix: "**", suffix: "**", contentStart: 2 };
  }
  if (style === "italic") {
    return { prefix: "*", suffix: "*", contentStart: 1 };
  }
  if (style === "strikethrough") {
    return { prefix: "~~", suffix: "~~", contentStart: 2 };
  }
  const text = source.slice(target.start, target.end);
  const marker = "`".repeat(maxRun(text, "`") + 1);
  const needsPadding =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") &&
      text.endsWith(" ") &&
      text.trim().length > 0);
  const prefix = needsPadding ? `${marker} ` : marker;
  const suffix = needsPadding ? ` ${marker}` : marker;
  return {
    prefix,
    suffix,
    contentStart: prefix.length
  };
}

function inlineMarkers(style: MarkdownInlineStyle): readonly string[] {
  switch (style) {
    case "bold":
      return ["**", "__"];
    case "italic":
      return ["*", "_"];
    case "strikethrough":
      return ["~~"];
    case "codeSpan":
      return [];
  }
}

function codeSpanMarkersForExactText(text: string): readonly string[] {
  const first = /^`+/.exec(text)?.[0];
  const last = /`+$/.exec(text)?.[0];
  return first && first === last ? [first] : [];
}

function codeSpanContent(raw: string): string {
  return raw.length >= 2 &&
    raw.startsWith(" ") &&
    raw.endsWith(" ") &&
    raw.trim().length > 0
    ? raw.slice(1, -1)
    : raw;
}

function wordRange(
  source: string,
  cursor: number
): OffsetRange {
  let start = cursor;
  let end = cursor;
  while (start > 0 && isQuickStyleWordCharacter(source[start - 1])) {
    start -= 1;
  }
  while (end < source.length && isQuickStyleWordCharacter(source[end])) {
    end += 1;
  }
  return { start, end };
}

function listBodyRange(
  source: string,
  cursor: number
): InlineTarget | undefined {
  const bounds = lineAtOffset(source, cursor);
  const line = source.slice(bounds.start, bounds.contentEnd);
  const marker = /^(\s*[-+*]\s+(?:\[[ xX]\]\s+)?)/.exec(line);
  if (!marker || cursor < bounds.start + marker[0].length) {
    return undefined;
  }
  return {
    start: bounds.start + marker[0].length,
    end: bounds.contentEnd,
    empty: false
  };
}

function findInlineLink(
  lines: readonly SourceLine[],
  selection: NormalizedSelection,
  blocks: readonly BlockRange[]
): LinkRange | undefined {
  const last = lineNumberAt(lines, selection.end);
  for (let number = lineNumberAt(lines, selection.start); number <= last; number++) {
    const line = lines[number]!;
    if (isProtectedLine(number, blocks)) {
      continue;
    }
    for (let index = 0; index < line.content.length; index += 1) {
      if (
        line.content[index] !== "[" ||
        isEscaped(line.content, index)
      ) {
        continue;
      }
      const labelEnd = findUnescapedCharacter(
        line.content,
        "]",
        index + 1
      );
      if (
        labelEnd < 0 ||
        line.content[labelEnd + 1] !== "("
      ) {
        continue;
      }
      const destinationEnd = findBalancedParenthesis(
        line.content,
        labelEnd + 1
      );
      if (destinationEnd < 0) {
        continue;
      }
      const start = line.start + index;
      const end = line.start + destinationEnd + 1;
      if (!rangeContainsSelection({ start, end }, selection)) {
        continue;
      }
      return {
        start,
        end,
        labelStart: start + 1,
        labelEnd: line.start + labelEnd,
        image: index > 0 && line.content[index - 1] === "!"
      };
    }
  }
  return undefined;
}

function findUnescapedCharacter(
  source: string,
  character: string,
  start: number
): number {
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === "\n") {
      return -1;
    }
    if (source[index] === character && !isEscaped(source, index)) {
      return index;
    }
  }
  return -1;
}

function findBalancedParenthesis(
  source: string,
  openIndex: number
): number {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    const character = source[index];
    if (character === "\n") {
      return -1;
    }
    if (isEscaped(source, index)) {
      continue;
    }
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function editingTokens(source: string) {
  try {
    return markdownParser.parse(blankFrontMatterLines(source), {});
  } catch {
    return [];
  }
}

function collectBlockRanges(
  source: string,
  lines: readonly SourceLine[],
  tokens: ReturnType<typeof editingTokens>
): BlockRange[] {
  const ranges: BlockRange[] = [];
  const header = findFrontMatterRange(source);
  if (header) {
    ranges.push({
      kind: "frontMatter", start: 0, end: header.endOffset,
      startLine: 0, endLine: header.endLine + 1
    });
  }

  for (const token of tokens) {
    if (!token.map || (
      token.type !== "fence" &&
      token.type !== "code_block" &&
      token.type !== "html_block"
    )) {
      continue;
    }
    const startLine = token.map[0];
    const endLine = token.map[1];
    const first = lines[startLine];
    const last = lines[Math.max(startLine, endLine - 1)];
    if (!first || !last) {
      continue;
    }
    ranges.push({
      kind: token.type === "fence"
        ? "fencedCode"
        : token.type === "code_block"
          ? "indentedCode"
          : "htmlBlock",
      start: first.start,
      end: last.contentEnd,
      startLine,
      endLine,
      closeLineStart: token.type === "fence" ? last.start : undefined,
      closeLineContentEnd: token.type === "fence"
        ? last.contentEnd
        : undefined
    });
  }
  for (const range of collectInlineHtmlRanges(source, lines, ranges)) {
    ranges.push(range);
  }
  return ranges.sort((left, right) => left.start - right.start);
}

function collectInlineContainerRanges(
  lines: readonly SourceLine[], tokens: ReturnType<typeof editingTokens>
): OffsetRange[] {
  const ranges: OffsetRange[] = [];
  for (const token of tokens) {
    if (token.type !== "inline" || !token.map) {
      continue;
    }
    const first = lines[token.map[0]];
    const last = lines[Math.max(token.map[0], token.map[1] - 1)];
    if (first && last) {
      ranges.push({
        start: first.start,
        end: last.contentEnd
      });
    }
  }
  return ranges;
}

function collectInlineHtmlRanges(
  source: string,
  lines: readonly SourceLine[],
  blocks: readonly BlockRange[]
): BlockRange[] {
  const result: BlockRange[] = [];
  if (!source.includes("<")) return result;
  const candidates: OffsetRange[] = [];
  const tagPattern =
    /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*|\/?)>/g;
  for (const match of source.matchAll(tagPattern)) {
    if (match.index !== undefined) {
      candidates.push({
        start: match.index,
        end: match.index + match[0].length
      });
    }
  }
  let commentStart = source.indexOf("<!--");
  while (commentStart >= 0) {
    const commentEnd = source.indexOf("-->", commentStart + 4);
    candidates.push({
      start: commentStart,
      end: commentEnd < 0
        ? lineAtOffset(source, commentStart).contentEnd
        : commentEnd + 3
    });
    commentStart = commentEnd < 0
      ? -1
      : source.indexOf("<!--", commentEnd + 3);
  }
  for (const candidate of candidates) {
    if (blocks.some(block =>
      block.kind !== "frontMatter" &&
      rangesIntersect(block, candidate)
    )) {
      continue;
    }
    const startLine = lineNumberAt(lines, candidate.start);
    const endLine = lineNumberAt(
      lines,
      Math.max(candidate.start, candidate.end - 1)
    );
    if (!lines[startLine] || !lines[endLine]) {
      continue;
    }
    result.push({
      kind: "inlineHtml",
      start: candidate.start,
      end: candidate.end,
      startLine,
      endLine: endLine + 1
    });
  }
  return result;
}

function collectInlineCodeRanges(
  source: string,
  blocks: readonly BlockRange[]
): InlineCodeRange[] {
  const ranges: InlineCodeRange[] = [];
  let offset = 0;
  while ((offset = source.indexOf("`", offset)) >= 0) {
    const block = blocks.find(candidate =>
      candidate.start <= offset && offset < candidate.end
    );
    if (block) {
      offset = Math.max(offset + 1, block.end);
      continue;
    }
    if (isEscaped(source, offset)) {
      offset += 1;
      continue;
    }
    const markerLength = runLength(source, offset, "`");
    let search = offset + markerLength;
    let closeStart = -1;
    while ((search = source.indexOf("`", search)) >= 0) {
      const skipBlock = blocks.find(candidate =>
        candidate.start <= search && search < candidate.end
      );
      if (skipBlock) {
        search = Math.max(search + 1, skipBlock.end);
        continue;
      }
      if (isEscaped(source, search)) {
        search += 1;
        continue;
      }
      const candidateLength = runLength(source, search, "`");
      if (candidateLength === markerLength) {
        closeStart = search;
        break;
      }
      search += candidateLength;
    }
    if (closeStart < 0) {
      const bounds = lineAtOffset(source, offset);
      ranges.push({
        start: offset,
        end: bounds.contentEnd,
        openEnd: offset + markerLength,
        closeStart: bounds.contentEnd,
        markerLength,
        closed: false
      });
      offset = Math.max(offset + markerLength, bounds.contentEnd);
      continue;
    }
    ranges.push({
      start: offset,
      end: closeStart + markerLength,
      openEnd: offset + markerLength,
      closeStart,
      markerLength,
      closed: true
    });
    offset = closeStart + markerLength;
  }
  return ranges;
}

function finalizePlan(builder: EditBuilder): MarkdownEditingPlanResult {
  const uniqueEdits = new Map<string, InternalEdit>();
  for (const edit of builder.edits) {
    const key = `${edit.start}:${edit.end}:${edit.newText}`;
    if (!uniqueEdits.has(key)) {
      uniqueEdits.set(key, edit);
    }
  }
  const edits = [...uniqueEdits.values()].sort(
    (left, right) => left.start - right.start || left.end - right.end
  );
  for (let index = 1; index < edits.length; index += 1) {
    const previous = edits[index - 1];
    const current = edits[index];
    if (previous && current && current.start < previous.end) {
      return refusal(
        "conflicting-edits",
        "The requested selections would produce overlapping edits."
      );
    }
  }

  const selections = builder.selections.map((selection, index) => {
    const bindings = builder.bindings.get(index);
    const anchor = projectEndpoint(selection.anchor, edits, bindings?.anchor,
      selection.anchor < selection.active ? "before" : "after");
    const active = projectEndpoint(selection.active, edits, bindings?.active,
      selection.active < selection.anchor ? "before" : "after");
    return { anchor, active };
  });

  return {
    ok: true,
    plan: {
      changed: edits.some(edit => edit.newText !==
          builder.source.slice(edit.start, edit.end)),
      edits: edits.map(({ start, end, newText }) => ({
        start,
        end,
        newText
      })),
      selections
    }
  };
}

function projectEndpoint(
  offset: number,
  edits: readonly InternalEdit[],
  binding: EndpointBinding | undefined,
  affinity: "before" | "after"
): number {
  if (binding) {
    const editIndex = edits.findIndex(edit =>
      edit.start === binding.edit.start &&
      edit.end === binding.edit.end &&
      edit.newText === binding.edit.newText
    );
    if (editIndex >= 0) {
      let shiftedStart = binding.edit.start;
      for (let index = 0; index < editIndex; index += 1) {
        const earlier = edits[index];
        if (earlier) {
          shiftedStart +=
            earlier.newText.length - (earlier.end - earlier.start);
        }
      }
      return Math.max(0, shiftedStart + binding.replacementOffset);
    }
  }

  let projected = offset;
  for (const edit of edits) {
    if (edit.start === edit.end) {
      if (edit.start < offset ||
          (edit.start === offset && affinity === "after")) {
        projected += edit.newText.length;
      }
      continue;
    }
    if (edit.end < offset ||
        (edit.end === offset && affinity === "after")) {
      projected += edit.newText.length - (edit.end - edit.start);
    }
  }
  return projected;
}

function bindSelectionToRange(
  builder: EditBuilder,
  selectionIndex: number,
  selection: NormalizedSelection,
  edit: InternalEdit,
  replacementStart: number,
  replacementEnd: number
): void {
  const forward = selection.anchor <= selection.active;
  const anchorOffset = forward ? replacementStart : replacementEnd;
  const activeOffset = forward ? replacementEnd : replacementStart;
  bindSelection(
    builder,
    selectionIndex,
    { edit, replacementOffset: anchorOffset },
    { edit, replacementOffset: activeOffset }
  );
}

function bindSelectionAfterRemoval(
  builder: EditBuilder,
  selectionIndex: number,
  selection: NormalizedSelection,
  edit: InternalEdit,
  replacementStart: number,
  replacementEnd: number,
  sourceContentStart: number,
  sourceContentEnd: number
): void {
  if (!selection.empty) {
    bindSelectionToRange(
      builder,
      selectionIndex,
      selection,
      edit,
      replacementStart,
      replacementEnd
    );
    return;
  }
  const cursor = selection.active;
  const replacementOffset = cursor <= sourceContentStart
    ? replacementStart
    : cursor >= sourceContentEnd
      ? replacementEnd
      : replacementStart +
        Math.min(
          replacementEnd - replacementStart,
          cursor - sourceContentStart
        );
  bindSelection(
    builder,
    selectionIndex,
    { edit, replacementOffset },
    { edit, replacementOffset }
  );
}

function bindSelection(
  builder: EditBuilder,
  selectionIndex: number,
  anchor: EndpointBinding,
  active: EndpointBinding
): void {
  const existing = builder.bindings.get(selectionIndex) ?? {};
  builder.bindings.set(selectionIndex, {
    ...existing,
    anchor,
    active
  });
}

function addEdit(
  builder: EditBuilder,
  start: number,
  end: number,
  newText: string
): InternalEdit {
  const edit: InternalEdit = {
    id: builder.nextEditId,
    start,
    end,
    newText
  };
  builder.nextEditId += 1;
  builder.edits.push(edit);
  return edit;
}

function splitLines(source: string): SourceLine[] {
  const lines = splitTextLines(source);
  if (!source || source.endsWith("\n")) {
    const end = source.length;
    lines.push({ start: end, contentEnd: end, end, content: "", ending: "" });
  }
  return lines;
}

function lineAtOffset(source: string, offset: number): LineBounds {
  const start = offset === 0 ? 0 : source.lastIndexOf("\n", offset - 1) + 1;
  const newline = source.indexOf("\n", offset);
  const end = newline < 0 ? source.length : newline;
  const contentEnd = end > start && source[end - 1] === "\r" ? end - 1 : end;
  return { start, contentEnd, end: newline < 0 ? source.length : newline + 1 };
}

function selectionTouchesBlock(
  selection: NormalizedSelection,
  blocks: readonly BlockRange[]
): boolean {
  return blocks.some(block => rangeContainsSelection(block, selection));
}

function rangeTouchesBlock(
  range: OffsetRange,
  blocks: readonly BlockRange[]
): boolean {
  return blocks.some(block => rangesIntersect(block, range));
}

function selectionTouchesInlineCode(
  selection: NormalizedSelection,
  inlineCode: readonly InlineCodeRange[]
): boolean {
  return inlineCode.some(range => rangeContainsSelection(range, selection));
}

function selectionContainsRange(
  selection: NormalizedSelection,
  range: OffsetRange
): boolean {
  return !selection.empty &&
    selection.start <= range.start &&
    selection.end >= range.end;
}

function selectionWithinRange(
  range: OffsetRange,
  selection: NormalizedSelection
): boolean {
  if (selection.empty) {
    return range.start <= selection.start && selection.start < range.end;
  }
  return selection.start >= range.start && selection.end <= range.end;
}

function rangeContainsSelection(
  range: OffsetRange,
  selection: NormalizedSelection
): boolean {
  if (selection.start === selection.end) {
    return range.start <= selection.start && selection.start < range.end;
  }
  return range.start < selection.end && selection.start < range.end;
}

function rangesIntersect(left: OffsetRange, right: OffsetRange): boolean {
  if (left.start === left.end) {
    return right.start <= left.start && left.start < right.end;
  }
  if (right.start === right.end) {
    return left.start <= right.start && right.start < left.end;
  }
  return left.start < right.end && right.start < left.end;
}

function selectedLineNumbers(
  lines: readonly SourceLine[],
  selections: readonly NormalizedSelection[]
): number[] {
  const result = new Set<number>();
  for (const selection of selections) {
    const startLine = lineNumberAt(lines, selection.start);
    // The final line is excluded if the selection ends at its first character.
    const endLine = lineNumberAt(lines, Math.max(selection.start, selection.end - 1));
    for (let line = startLine; line <= endLine; line += 1) {
      result.add(line);
    }
  }
  return [...result].sort((left, right) => left - right);
}

function lineNumberAt(lines: readonly SourceLine[], offset: number): number {
  let low = 0, high = lines.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (lines[mid]!.start <= offset) low = mid;
    else high = mid;
  }
  return low;
}

function isProtectedLine(
  lineNumber: number,
  blocks: readonly BlockRange[]
): boolean {
  return blocks.some(block =>
    block.startLine <= lineNumber && lineNumber < block.endLine
  );
}

function lineAfterStart(
  lines: readonly SourceLine[],
  lineNumber: number
): number {
  return lines[lineNumber + 1]?.start ?? lines[lineNumber]?.end ?? 0;
}

function lineEndingBefore(
  lines: readonly SourceLine[],
  lineNumber: number
): string {
  return lines[lineNumber - 1]?.ending ?? "";
}

function isThematicBreak(line: string): boolean {
  return /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(
    line
  );
}

function isSetextHeading(
  lines: readonly SourceLine[],
  lineNumber: number
): boolean {
  const current = lines[lineNumber];
  const next = lines[lineNumber + 1];
  return Boolean(
    current &&
    current.content.trim().length > 0 &&
    next &&
    /^ {0,3}(?:=+|-+)[ \t]*$/.test(next.content)
  );
}

function isQuickStyleWordCharacter(character: string | undefined): boolean {
  return character !== undefined &&
    /[\p{L}\p{N}\p{M}_-]/u.test(character);
}

function maxRun(value: string, character: string): number {
  let maximum = 0;
  for (const match of value.matchAll(new RegExp(
    `${escapeRegExp(character)}+`,
    "g"
  ))) {
    maximum = Math.max(maximum, match[0].length);
  }
  return maximum;
}

function runLength(
  source: string,
  start: number,
  character: string
): number {
  let end = start;
  while (source[end] === character) {
    end += 1;
  }
  return end - start;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function refusal(
  code: MarkdownEditingRefusalCode,
  message: string
): MarkdownEditingPlanResult {
  return { ok: false, code, message };
}

interface NormalizedSelection extends OffsetRange {
  readonly anchor: number;
  readonly active: number;
  readonly empty: boolean;
}
