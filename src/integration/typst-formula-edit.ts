import type {
  TypstMathConversionResult
} from "../document/typst-converter";

export type TypstMathConverter = (
  input: string
) => TypstMathConversionResult;

export interface TypstFormulaSelection {
  readonly start: number;
  readonly end: number;
  /**
   * Text currently occupying the document range. This is the text that must
   * remain unchanged until a write is dispatched.
   */
  readonly originalSelectedText: string;
  /**
   * The explicit Typst source to convert. Paste uses clipboard text here while
   * originalSelectedText remains tied to the document selection.
   */
  readonly conversionInput: string;
}

export interface TypstFormulaReplacement {
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

export interface TypstFormulaConversionPlan {
  readonly replacements: readonly TypstFormulaReplacement[];
  readonly cursorEnds: readonly number[];
}

export interface TypstFormulaPlanFailure {
  readonly ok: false;
  readonly message: string;
}

export interface TypstFormulaPlanSuccess {
  readonly ok: true;
  readonly plan: TypstFormulaConversionPlan;
}

export type TypstFormulaPlanResult =
  | TypstFormulaPlanSuccess
  | TypstFormulaPlanFailure;

/**
 * Builds one atomic edit batch from explicit selections. The converter is
 * responsible for strict Typst validation and for preserving `$`/`$$`
 * delimiters when the selected source includes them.
 */
export function planTypstFormulaConversion(
  selections: readonly TypstFormulaSelection[],
  convert: TypstMathConverter
): TypstFormulaPlanResult {
  if (!selections.length) {
    return { ok: false, message: "Select a Typst formula first." };
  }
  if (!selections.every(validRange)) {
    return { ok: false, message: "Invalid formula selection range." };
  }
  const ordered = selections.some((item, i) => i > 0 && item.start < selections[i - 1]!.start)
    ? [...selections].sort((left, right) => left.start - right.start)
    : selections;
  if (hasOverlappingSelections(ordered)) {
    return {
      ok: false,
      message: "Overlapping selections cannot be converted safely."
    };
  }

  const replacements: TypstFormulaReplacement[] = [];
  for (const selection of ordered) {
    let result: TypstMathConversionResult;
    try {
      result = convert(selection.conversionInput);
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error)
      };
    }

    if (!result.ok) {
      return {
        ok: false,
        message: result.message || "The Typst formula is not supported."
      };
    }
    if (result.source !== selection.conversionInput) {
      return {
        ok: false,
        message: "The converter returned source for a different formula."
      };
    }
    if (!result.latex.trim()) {
      return {
        ok: false,
        message: "The converter returned empty LaTeX."
      };
    }
    const delimiterError = validateMarkdownMath(result.markdown);
    if (delimiterError) {
      return { ok: false, message: delimiterError };
    }
    replacements.push({
      start: selection.start,
      end: selection.end,
      newText: result.markdown
    });
  }

  let delta = 0;
  return {
    ok: true,
    plan: {
      replacements,
      cursorEnds: replacements.map(({ start, end, newText }) => {
        delta += newText.length - (end - start);
        return end + delta;
      })
    }
  };
}

type SelectionSnapshot = Pick<TypstFormulaSelection, "start" | "end" | "originalSelectedText">;

function validRange({ start, end, originalSelectedText }: SelectionSnapshot): boolean {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start >= 0 && end - start === originalSelectedText.length;
}

function safeBoundary(text: string, offset: number): boolean {
  const before = text.charCodeAt(offset - 1);
  const after = text.charCodeAt(offset);
  if (before === 13 && after === 10) return false;
  return !(before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff);
}

export function textStillMatches(text: string, selections: readonly SelectionSnapshot[]): boolean {
  return selections.every(item => validRange(item) && item.end <= text.length &&
    safeBoundary(text, item.start) && safeBoundary(text, item.end) &&
    text.startsWith(item.originalSelectedText, item.start));
}

function hasOverlappingSelections(
  ordered: readonly TypstFormulaSelection[]
): boolean {
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (previous && current && (current.start === previous.start || current.start < previous.end)) {
      return true;
    }
  }
  return false;
}

function validateMarkdownMath(markdown: string): string | undefined {
  if (!markdown) {
    return "The converter returned empty Markdown.";
  }

  const isDisplay = markdown.startsWith("$$") && markdown.endsWith("$$");
  const isInline =
    !isDisplay && markdown.startsWith("$") && markdown.endsWith("$");
  if (!isDisplay && !isInline) {
    return "The converter did not return a complete Markdown math span.";
  }
  if (isInline && /[\r\n]/.test(markdown)) {
    return "Inline math cannot contain a line break.";
  }

  const inner = isDisplay ? markdown.slice(2, -2) : markdown.slice(1, -1);
  if (!inner.trim()) {
    return "The converter returned empty Markdown math.";
  }
  if (invalidDollarBoundary(inner)) {
    return "The converted Markdown math has an invalid dollar delimiter.";
  }
  return undefined;
}

function invalidDollarBoundary(value: string): boolean {
  if (!value.includes("$") && !value.endsWith("\\")) return false;
  let backslashes = 0;
  for (const character of value) {
    if (character === "\\") {
      backslashes += 1;
      continue;
    }
    if (character === "$" && backslashes % 2 === 0) {
      return true;
    }
    backslashes = 0;
  }
  return backslashes % 2 !== 0;
}
