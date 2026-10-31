import type MarkdownIt from "markdown-it";

import {
  installDiagramPreviewPluginCore,
  type DiagramRenderer
} from "../renderers/markdown-it-plugin-core";

export function installLazyDiagramPreviewPlugin(
  markdown: MarkdownIt,
  getRenderer: () => DiagramRenderer
): MarkdownIt {
  return installDiagramPreviewPluginCore(markdown, getRenderer);
}
