import { MarkdownExportError } from "./types";

const MAX_MACROS = 256;
const MAX_NAME_LENGTH = 64;
const MAX_EXPANSION_LENGTH = 2_000;
const MAX_TOTAL_EXPANSION_LENGTH = 64 * 1_024;
const MACRO_NAME = /^\\?[A-Za-z]+$/;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

export type MathMacroConfig = Readonly<Record<string, string>>;

export type MathJaxMacroValue = string | readonly [string, number];

export interface MathJaxMacros {
  readonly [name: string]: MathJaxMacroValue;
}

/**
 * Converts the built-in `markdown.math.macros` shape into the object consumed
 * by MathJax's configmacros package. KaTeX names carry a leading backslash;
 * MathJax macro maps use the bare command name and encode arguments as an
 * expansion/arity pair.
 *
 * The mapping is deliberately conservative: it accepts expansions only, keeps
 * a bounded size, rejects malformed argument references and refuses macro
 * cycles that could hang an export.
 */
export function normalizeMathMacros(value: unknown): MathJaxMacros {
  if (value === undefined || value === null) {
    return Object.freeze({});
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new MarkdownExportError(
      "invalid-math-macros",
      "markdown.math.macros must be an object whose values are TeX macro expansions."
    );
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_MACROS) {
    throw new MarkdownExportError(
      "invalid-math-macros",
      `markdown.math.macros contains ${entries.length} entries; at most ${MAX_MACROS} are supported.`
    );
  }

  const macros: Record<string, MathJaxMacroValue> = {};
  const originalNames = new Map<string, string>();
  let totalLength = 0;

  for (const [rawName, rawExpansion] of entries) {
    const name = normalizeName(rawName);
    if (originalNames.has(name)) {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `Math macros "${originalNames.get(name)}" and "${rawName}" both define \\${name}.`
      );
    }
    if (rawExpansion === undefined) {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `Math macro "${rawName}" must have a string expansion.`
      );
    }
    if (typeof rawExpansion !== "string") {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `Math macro "${rawName}" must have a string expansion.`
      );
    }
    if (!rawExpansion.trim() || rawExpansion.length > MAX_EXPANSION_LENGTH) {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `Math macro "${rawName}" must be a non-empty expansion of at most ${MAX_EXPANSION_LENGTH.toLocaleString()} characters.`
      );
    }
    if (CONTROL_CHARACTERS.test(rawExpansion)) {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `Math macro "${rawName}" contains a control character.`
      );
    }
    totalLength += rawExpansion.length;
    if (totalLength > MAX_TOTAL_EXPANSION_LENGTH) {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `markdown.math.macros expands beyond the ${MAX_TOTAL_EXPANSION_LENGTH.toLocaleString()} character limit.`
      );
    }

    const argumentsCount = countArguments(rawExpansion, rawName);
    macros[name] = argumentsCount
      ? [rawExpansion, argumentsCount]
      : rawExpansion;
    originalNames.set(name, rawName);
  }

  rejectCycles(macros);
  return Object.freeze(macros);
}

function normalizeName(rawName: string): string {
  const name = rawName;
  if (
    !MACRO_NAME.test(name) ||
    name.replace(/^\\/, "").length > MAX_NAME_LENGTH
  ) {
    throw new MarkdownExportError(
      "invalid-math-macros",
      `Math macro "${rawName}" must contain only ASCII letters, optionally after one leading backslash.`
    );
  }
  return name.startsWith("\\") ? name.slice(1) : name;
}

function countArguments(expansion: string, rawName: string): number {
  let maximum = 0;
  for (let index = 0; index < expansion.length; index++) {
    const character = expansion[index];
    if (character === "\\") {
      // A control symbol or command consumes the backslash; an escaped \# must
      // not become an argument reference.
      index += 1;
      continue;
    }
    if (character !== "#") {
      continue;
    }
    const next = expansion[index + 1];
    if (!next || next < "1" || next > "9") {
      throw new MarkdownExportError(
        "invalid-math-macros",
        `Math macro "${rawName}" must use #1 through #9 for arguments; found ${
          next === undefined ? "the end of the expansion" : `"#${next}"`
        }.`
      );
    }
    maximum = Math.max(maximum, Number(next));
    index += 1;
  }
  return maximum;
}

function rejectCycles(macros: MathJaxMacros): void {
  const names = new Set(Object.keys(macros));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (name: string, path: readonly string[]): void => {
    if (visited.has(name)) {
      return;
    }
    if (visiting.has(name)) {
      const start = path.indexOf(name);
      const cycle = [...path.slice(start), name]
        .map(entry => `\\${entry}`)
        .join(" -> ");
      throw new MarkdownExportError(
        "invalid-math-macros",
        `markdown.math.macros defines a cycle: ${cycle}.`
      );
    }
    visiting.add(name);
    const expansion = macros[name];
    const source = Array.isArray(expansion) ? expansion[0] : expansion;
    for (const dependency of commandsIn(source)) {
      if (names.has(dependency)) {
        visit(dependency, [...path, name]);
      }
    }
    visiting.delete(name);
    visited.add(name);
  };

  for (const name of names) {
    visit(name, []);
  }
}

function commandsIn(expansion: string): string[] {
  const commands: string[] = [];
  for (let index = 0; index < expansion.length; index++) {
    if (expansion[index] !== "\\") {
      continue;
    }
    let end = index + 1;
    while (
      end < expansion.length &&
      /[A-Za-z]/.test(expansion[end] ?? "")
    ) {
      end += 1;
    }
    if (end > index + 1) {
      commands.push(expansion.slice(index + 1, end));
    } else if (end < expansion.length) {
      // A control symbol such as \\ or \# must consume its next character so
      // the following letters are not mistaken for a command.
      end += 1;
    }
    index = end - 1;
  }
  return commands;
}
