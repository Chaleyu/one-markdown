import { render as renderPele } from "pele";

import {
  isolateSvgIds,
  renderCachedDiagram,
  type DiagramLanguage,
  type DiagramRenderOptions,
  type DiagramRenderResult,
  type DiagramTheme
} from "./diagram-core";
import { renderWaveDrom } from "./wavedrom";

export type { DiagramLanguage, DiagramRenderOptions, DiagramRenderResult, DiagramTheme } from "./diagram-core";
export { MAX_DIAGRAM_SOURCE_LENGTH } from "./diagram-core";
export { WAVEDROM_VERSION } from "./wavedrom";
export const PELE_VERSION = "1.13.0";

const lightPeleAliases: Readonly<Record<string, string>> = {
  bg: "#ffffff",
  fg: "#1f1f1f",
  m: "#6e6e6e",
  l: "#1f1f1f",
  s: "#f3f3f3",
  a: "#e6e6e6",
  b: "#8a8a8a",
  c: "#5b7bd5",
  r: "4px",
  fm: "monospace"
};

export function renderDiagram(
  language: DiagramLanguage,
  source: string,
  options: DiagramRenderOptions
): DiagramRenderResult {
  return language === "mermaid"
    ? renderCachedDiagram(language, source, options, renderPeleSvg)
    : renderWaveDrom(source, options);
}

function renderPeleSvg(
  source: string,
  idPrefix: string,
  theme: DiagramTheme
): string {
  const output = renderPele(source);
  if (!output || typeof output.svg !== "string") {
    throw new Error("Pele returned no SVG output.");
  }
  const isolated = isolateSvgIds(output.svg, `${idPrefix}-pele`);
  return theme === "light" ? materializePeleLightTheme(isolated) : isolated;
}

function materializePeleLightTheme(svg: string): string {
  const withExternalFallbacks = svg.replace(
    /var\(--pele-[\w-]+\s*,\s*([^)]+)\)/g,
    (_match, fallback: string) => fallback.trim()
  );
  return withExternalFallbacks.replace(
    /var\(--_(bg|fg|m|l|s|a|b|c|r|fm)(?:\s*,\s*([^)]+))?\)/g,
    (_match, alias: string, fallback?: string) =>
      fallback?.trim() || lightPeleAliases[alias] || "inherit"
  );
}
