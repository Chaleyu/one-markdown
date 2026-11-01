import type MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";
import footnote from "markdown-it-footnote";

import type {
  DiagramLanguage,
  DiagramRenderOptions,
  DiagramRenderResult
} from "./diagram-renderer";
import { installTaskListPlugin } from "./task-lists";

interface PreviewEnvironment {
  mdeDiagramCounter?: number;
}

export interface DiagramRenderer {
  renderDiagram(
    language: DiagramLanguage,
    source: string,
    options: DiagramRenderOptions
  ): DiagramRenderResult;
}

export function installDiagramPreviewPluginCore(
  markdown: MarkdownIt,
  getRenderer: () => DiagramRenderer
): MarkdownIt {
  markdown.use(footnote);
  markdown.use(installTaskListPlugin);
  const defaultFence = markdown.renderer.rules.fence;

  markdown.renderer.rules.fence = (
    tokens,
    index,
    options,
    environment,
    renderer
  ): string => {
    const token = tokens[index] as Token | undefined;
    if (!token) {
      return "";
    }
    const language = readFenceLanguage(token.info);
    if (!language) {
      return defaultFence
        ? defaultFence(tokens, index, options, environment, renderer)
        : renderer.renderToken(tokens, index, options);
    }

    const env = isPreviewEnvironment(environment) ? environment : {};
    const ordinal = (env.mdeDiagramCounter ?? 0) + 1;
    env.mdeDiagramCounter = ordinal;
    const result = getRenderer().renderDiagram(
      language,
      token.content,
      {
        idPrefix: `preview-${language}-${ordinal}`,
        ordinal
      }
    );

    if (result.ok) {
      return [
        `<figure class="mde-diagram mde-diagram--${language}" data-language="${language}">`,
        renderToolbar(language),
        `<div class="mde-diagram__canvas mde-zoom-target" role="img" aria-label="${diagramLabel(language)}">`,
        result.svg,
        "</div>",
        `<details class="mde-diagram__source">`,
        "<summary>View source</summary>",
        `<pre><code>${escapeHtml(token.content)}</code></pre>`,
        "</details>",
        "</figure>"
      ].join("");
    }

    return [
      `<figure class="mde-diagram mde-diagram--error mde-diagram--${language}" data-language="${language}">`,
      `<div class="mde-diagram__error" role="alert">`,
      `<strong>${diagramLabel(language)} could not be rendered.</strong>`,
      `<span>${escapeHtml(result.message)}</span>`,
      "</div>",
      `<details class="mde-diagram__source" open>`,
      "<summary>Source</summary>",
      `<pre><code>${escapeHtml(token.content)}</code></pre>`,
      "</details>",
      "</figure>"
    ].join("");
  };

  return markdown;
}

function readFenceLanguage(info: string): DiagramLanguage | undefined {
  const language = info.trim().split(/\s+/, 1)[0]?.toLowerCase();
  return language === "mermaid" || language === "wavedrom"
    ? language
    : undefined;
}

function diagramLabel(language: DiagramLanguage): string {
  return language === "mermaid" ? "Pele Mermaid diagram" : "WaveDrom diagram";
}

function renderToolbar(language: DiagramLanguage): string {
  const label = diagramLabel(language);
  return [
    `<div class="mde-diagram__toolbar" role="toolbar" aria-label="${label} controls">`,
    `<button type="button" data-mde-action="zoom-out" title="Zoom out" aria-label="Zoom out">−</button>`,
    `<button type="button" data-mde-action="zoom-reset" title="Reset zoom" aria-label="Reset zoom"><span class="mde-zoom-value">100%</span></button>`,
    `<button type="button" data-mde-action="zoom-in" title="Zoom in" aria-label="Zoom in">+</button>`,
    `<button type="button" data-mde-action="refresh" title="Refresh Preview" aria-label="Refresh Preview">↻</button>`,
    "</div>"
  ].join("");
}

function isPreviewEnvironment(value: unknown): value is PreviewEnvironment {
  return typeof value === "object" && value !== null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
