import katex from "katex";
import { tex2typst, typst2tex } from "tex2typst";

export type TypstMathKind = "bare" | "inline" | "display";

export type TypstMathConversionErrorCode =
  | "invalid-input"
  | "unsupported-syntax"
  | "conversion-failed"
  | "latex-invalid";

export interface TypstMathConversionSuccess {
  readonly ok: true;
  readonly source: string;
  readonly kind: TypstMathKind;
  readonly latex: string;
  readonly markdown: string;
}

export interface TypstMathConversionFailure {
  readonly ok: false;
  readonly source: string;
  readonly kind: TypstMathKind;
  readonly latex: null;
  readonly markdown: null;
  readonly code: TypstMathConversionErrorCode;
  readonly message: string;
}

export type TypstMathConversionResult =
  | TypstMathConversionSuccess
  | TypstMathConversionFailure;

export const TYPST_MATH_MAX_INPUT_LENGTH = 4_096;

const MAX_NESTING_DEPTH = 32;
const MAX_MATRIX_CELLS = 256;

/**
 * Converts one caller-selected Typst math candidate to Markdown-compatible
 * LaTeX. The host decides which document range is a Typst candidate; this
 * function never searches surrounding Markdown.
 */
export function convertTypstMath(input: string): TypstMathConversionResult {
  const candidate = parseCandidate(input);
  if (!candidate.ok) {
    return failure(input, candidate.kind, "invalid-input", candidate.message);
  }

  const syntaxError = validateSupportedSubset(candidate.body);
  if (syntaxError !== null) {
    return failure(
      input,
      candidate.kind,
      "unsupported-syntax",
      syntaxError
    );
  }

  let latex: string;
  try {
    latex = typst2tex(candidate.body, { blockMathMode: true }).trim();
  } catch (error) {
    return failure(
      input,
      candidate.kind,
      "conversion-failed",
      `Typst conversion failed: ${errorMessage(error)}`
    );
  }

  if (latex.length === 0) {
    return failure(
      input,
      candidate.kind,
      "conversion-failed",
      "Typst conversion produced no LaTeX."
    );
  }

  try {
    katex.renderToString(latex, {
      displayMode: candidate.kind === "display",
      throwOnError: true,
      strict: "error",
      trust: false,
      maxExpand: 1_000
    });
  } catch (error) {
    return failure(
      input,
      candidate.kind,
      "latex-invalid",
      `Converted LaTeX did not pass KaTeX validation: ${errorMessage(error)}`
    );
  }

  const delimiter = candidate.kind === "display" ? "$$" : "$";
  return {
    ok: true,
    source: input,
    kind: candidate.kind,
    latex,
    markdown: `${delimiter}${latex}${delimiter}`
  };
}

interface Candidate {
  readonly ok: true;
  readonly kind: TypstMathKind;
  readonly body: string;
}

interface CandidateFailure {
  readonly ok: false;
  readonly kind: TypstMathKind;
  readonly message: string;
}

function parseCandidate(input: string): Candidate | CandidateFailure {
  const invalid = (message: string): CandidateFailure => ({ ok: false, kind: "bare", message });
  if (typeof input !== "string") return invalid("Typst math input must be a string.");
  if (input.length > TYPST_MATH_MAX_INPUT_LENGTH)
    return invalid("Typst math input exceeds " + TYPST_MATH_MAX_INPUT_LENGTH + " characters.");
  const trimmed = input.trim();
  if (!trimmed) return invalid("Typst math input is empty.");

  if (trimmed.startsWith("$")) {
    const display = trimmed.startsWith("$$");
    const kind = display ? "display" : "inline";
    const width = display ? 2 : 1;
    const body = trimmed.slice(width, -width);
    if (trimmed.length < 2 * width || !trimmed.endsWith(display ? "$$" : "$") || body.includes("$")) {
      return {
        ok: false, kind,
        message: display
          ? "Display input must contain one complete $$...$$ Typst formula."
          : "Inline input must contain one complete $...$ Typst formula."
      };
    }
    return candidateBody(kind, body);
  }

  if (trimmed.endsWith("$")) {
    return {
      ok: false,
      kind: "inline",
      message:
        "Input starts outside a math delimiter and cannot be safely converted."
    };
  }

  return candidateBody("bare", trimmed);
}

function candidateBody(
  kind: TypstMathKind,
  body: string
): Candidate | CandidateFailure {
  if (body.trim().length === 0) {
    return {
      ok: false,
      kind,
      message: "Typst math formula is empty."
    };
  }
  if (body.includes("$")) {
    return {
      ok: false,
      kind,
      message: "Nested or unescaped dollar signs are not supported."
    };
  }
  return { ok: true, kind, body };
}

const OPERATOR_WORDS = new Set([
  "dif",
  "inf",
  "integral",
  "int",
  "lim",
  "liminf",
  "limsup",
  "prod",
  "product",
  "sum",
  "sup"
]);

const SYMBOL_WORDS = new Set([
  "CC",
  "Gamma",
  "Delta",
  "Lambda",
  "NN",
  "Omega",
  "Phi",
  "Pi",
  "Psi",
  "QQ",
  "RR",
  "Sigma",
  "Theta",
  "Upsilon",
  "Xi",
  "ZZ",
  "alpha",
  "approx",
  "beta",
  "chi",
  "delta",
  "emptyset",
  "epsilon",
  "equiv",
  "eta",
  "gamma",
  "in",
  "infinity",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nabla",
  "notin",
  "nu",
  "omega",
  "omicron",
  "oo",
  "partial",
  "phi",
  "pi",
  "psi",
  "rho",
  "sigma",
  "subset",
  "supset",
  "tau",
  "theta",
  "to",
  "upsilon",
  "varepsilon",
  "varphi",
  "varpi",
  "varrho",
  "varsigma",
  "vartheta",
  "xi",
  "zeta"
]);

const UNARY_FUNCTION_WORDS = new Set([
  "arccos",
  "arcsin",
  "arctan",
  "bb",
  "cal",
  "ceil",
  "cos",
  "cosh",
  "cot",
  "csc",
  "dot",
  "exp",
  "floor",
  "fraktur",
  "hat",
  "ln",
  "log",
  "macron",
  "norm",
  "overline",
  "sec",
  "sin",
  "sinh",
  "sqrt",
  "tan",
  "tanh",
  "tilde",
  "underline"
]);

const BINARY_FUNCTION_WORDS = new Set([
  "binom",
  "frac",
  "root"
]);

const VARIADIC_FUNCTION_WORDS = new Set([
  "det",
  "gcd",
  "mat",
  "max",
  "min",
  "vec"
]);

const FUNCTION_WORDS = new Set([...UNARY_FUNCTION_WORDS, ...BINARY_FUNCTION_WORDS, ...VARIADIC_FUNCTION_WORDS]);
const ALLOWED_WORDS = new Set([...FUNCTION_WORDS, ...OPERATOR_WORDS, ...SYMBOL_WORDS]);

const ALLOWED_SYMBOLS = new Set([
  " ",
  "\t",
  "\r",
  "\n",
  "(",
  ")",
  ".",
  ",",
  ";",
  "_",
  "^",
  "+",
  "-",
  "*",
  "/",
  "=",
  "<",
  ">",
  "!",
  "%"
]);

function validateSupportedSubset(body: string): string | null {
  if (body.includes("//") || body.includes("/*") || body.includes("*/")) {
    return "Typst comments are not supported in formula input.";
  }

  const functionCalls = new Map<number, string>();
  const words = body.matchAll(/[A-Za-z][A-Za-z0-9]*/g);
  for (const match of words) {
    const word = match[0];
    const offset = match.index;
    if (word.length === 1) continue;
    if (!ALLOWED_WORDS.has(word)) {
      return `Unsupported Typst identifier "${word}". Use a single-letter variable or a documented math command.`;
    }
    if (FUNCTION_WORDS.has(word)) {
      const callIndex = parenthesizedApplicationIndex(
        body,
        offset + word.length
      );
      if (callIndex === null) {
        return `Function "${word}" must use parentheses.`;
      }
      functionCalls.set(callIndex, word);
    } else if (body[skipWhitespace(body, offset + word.length)] === "(") {
      return `Symbol or operator "${word}" cannot be called as a function.`;
    }
  }

  if (/(?:^|\r?\n)\s*=/.test(body)) {
    return "Typst document headings are not supported.";
  }

  for (const character of body) {
    if (
      /[A-Za-z0-9]/.test(character) ||
      ALLOWED_SYMBOLS.has(character)
    ) {
      continue;
    }
    return `Unsupported Typst syntax character "${character}".`;
  }

  for (let i = body.indexOf("."); i >= 0; i = body.indexOf(".", i + 1)) {
    if (!/\d/.test(body[i - 1] ?? "") || !/\d/.test(body[i + 1] ?? ""))
      return "Dots are only supported inside decimal numbers.";
  }

  const boundaryError = validateOperatorBoundaries(body);
  if (boundaryError !== null) {
    return boundaryError;
  }

  const stack: Array<{
    readonly name: string | null;
    readonly start: number;
  }> = [];
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];
    if (character === "(") {
      if (stack.length >= MAX_NESTING_DEPTH) {
        return `Typst math nesting exceeds ${MAX_NESTING_DEPTH} levels.`;
      }
      stack.push({
        name: functionCalls.get(index) ?? null,
        start: index
      });
      continue;
    }
    if (character === ")") {
      const frame = stack.pop();
      if (frame === undefined) {
        return "Unmatched closing parenthesis in Typst math.";
      }
      const inner = body.slice(frame.start + 1, index);
      const error = validateOperatorBoundaries(inner) ??
        (frame.name === null ? null : validateFunctionArguments(frame.name, inner));
      if (error) return error;
      continue;
    }
    if (
      character === "," &&
      (stack.length === 0 || stack[stack.length - 1]?.name === null)
    ) {
      return "Commas are only supported between documented function arguments.";
    }
    if (
      character === ";" &&
      (stack.length === 0 || stack[stack.length - 1]?.name !== "mat")
    ) {
      return "Semicolons are only supported as matrix row separators.";
    }
  }
  if (stack.length > 0) {
    return "Unmatched opening parenthesis in Typst math.";
  }

  return null;
}

function validateOperatorBoundaries(source: string): string | null {
  const trimmed = source.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const first = trimmed[0] ?? "";
  const last = trimmed[trimmed.length - 1] ?? "";
  if ("!=*/<>".includes(first)) {
    return `Formula cannot start with "${first}".`;
  }
  if ("+-*/=<>".includes(last)) {
    return `Formula cannot end with "${last}".`;
  }
  return null;
}

function validateFunctionArguments(name: string, inner: string): string | null {
  if (inner.trim().length === 0) {
    return `Function "${name}" requires at least one argument.`;
  }

  if (name === "mat") {
    let columns: number | undefined;
    let count = 0;
    for (const row of splitTopLevel(inner, ";")) {
      const cells = splitTopLevel(row, ",");
      if (cells.some(cell => !cell.trim())) return "Matrix requires non-empty cells.";
      for (const cell of cells) {
        const error = validateOperatorBoundaries(cell);
        if (error) return error;
      }
      count += cells.length;
      if (count > MAX_MATRIX_CELLS) return "Matrix exceeds " + MAX_MATRIX_CELLS + " cells.";
      columns ??= cells.length;
      if (cells.length !== columns) return "Matrix rows must have the same number of cells.";
    }
    return null;
  }

  const args = splitTopLevel(inner, ",");
  if (args.some(argument => !argument.trim())) return "Function arguments cannot be empty.";
  for (const argument of args) {
    const error = validateOperatorBoundaries(argument);
    if (error) return error;
  }
  const argumentsCount = args.length;
  if (argumentsCount > MAX_MATRIX_CELLS) {
    return `Function "${name}" has too many arguments.`;
  }

  if (UNARY_FUNCTION_WORDS.has(name) && argumentsCount !== 1) {
    return `Function "${name}" requires exactly one argument.`;
  }
  if (BINARY_FUNCTION_WORDS.has(name) && argumentsCount !== 2) {
    return `Function "${name}" requires exactly two arguments.`;
  }
  return null;
}

function parenthesizedApplicationIndex(
  source: string,
  afterName: number
): number | null {
  let cursor = skipWhitespace(source, afterName);
  let scriptCount = 0;

  while (scriptCount < 2 && ["_", "^"].includes(source[cursor] ?? "")) {
    scriptCount += 1;
    cursor = skipWhitespace(source, cursor + 1);
    if (source[cursor] === "(") {
      const close = matchingParenthesisIndex(source, cursor);
      if (close === null) {
        return null;
      }
      cursor = close + 1;
    } else {
      const script = source
        .slice(cursor)
        .match(/^(?:[0-9]+(?:\.[0-9]+)?|[A-Za-z][A-Za-z0-9]*)/)?.[0];
      if (script === undefined) {
        return null;
      }
      cursor += script.length;
    }
    cursor = skipWhitespace(source, cursor);
  }

  return source[cursor] === "(" ? cursor : null;
}

function matchingParenthesisIndex(
  source: string,
  openIndex: number
): number | null {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === "(") {
      depth += 1;
    } else if (source[index] === ")") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return null;
}

function skipWhitespace(source: string, index: number): number {
  let cursor = index;
  while (cursor < source.length && /\s/.test(source[cursor] ?? "")) {
    cursor += 1;
  }
  return cursor;
}

function splitTopLevel(source: string, separator: string): string[] {
  if (!source.includes("(")) return source.split(separator);
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
    } else if (character === separator && depth === 0) {
      parts.push(source.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(source.slice(start));
  return parts;
}

function failure(
  source: string,
  kind: TypstMathKind,
  code: TypstMathConversionErrorCode,
  message: string
): TypstMathConversionFailure {
  return {
    ok: false,
    source,
    kind,
    latex: null,
    markdown: null,
    code,
    message
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Only offer a preview for expressions accepted in both directions.
export function typstPreview(tex:string){
  if(tex.length>2048||!tex.trim()||/[#$%]|\\(?:def|newcommand|renewcommand|href|html|url|include)/i.test(tex))return;
  try{
    katex.renderToString(tex,{trust:false,maxExpand:200,maxSize:20});
    const value=tex2typst(tex);
    if(value&&!/[#$]/.test(value)&&convertTypstMath(value).ok)return value;
  }catch{/* Unsupported input is left untouched. */}
}
