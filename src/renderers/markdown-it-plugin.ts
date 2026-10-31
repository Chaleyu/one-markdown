import type MarkdownIt from "markdown-it";

import { renderDiagram } from "./diagram-renderer";
import { installDiagramPreviewPluginCore } from "./markdown-it-plugin-core";

export function installDiagramPreviewPlugin(
  markdown: MarkdownIt
): MarkdownIt {
  return installDiagramPreviewPluginCore(markdown, () => ({ renderDiagram }));
}
