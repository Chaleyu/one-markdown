import MarkdownItRuntime from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

import {
  renderDiagram,
  type DiagramLanguage
} from "../renderers/diagram-renderer";

export interface DiagramFence {
  readonly language: DiagramLanguage;
  readonly source: string;
  readonly startLine: number;
  readonly endLine: number;
}

export function collectDiagramFences(markdown: string): DiagramFence[] {
  const parser = new MarkdownItRuntime();
  return parser.parse(markdown, {})
    .filter((token): token is Token & { map: [number, number] } =>
      token.type === "fence" &&
      Boolean(token.map) &&
      (
        token.info.trim().split(/\s+/, 1)[0]?.toLowerCase() === "mermaid" ||
        token.info.trim().split(/\s+/, 1)[0]?.toLowerCase() === "wavedrom"
      )
    )
    .map(token => ({
      language: token.info.trim().split(/\s+/, 1)[0]?.toLowerCase() as DiagramLanguage,
      source: token.content,
      startLine: token.map[0],
      endLine: token.map[1]
    }));
}

export { renderDiagram };
