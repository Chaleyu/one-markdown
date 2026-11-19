import type MarkdownIt from "markdown-it";

import {
  previewThemeSelection,
  type MarkdownThemeName,
  type PreviewThemeSelection
} from "../theme/markdown-themes";

const THEME_MARKER_TOKEN = "mde_theme_marker";

export type PreviewThemeProvider = () =>
  MarkdownThemeName | PreviewThemeSelection;

export function installPreviewThemePlugin(
  markdown: MarkdownIt,
  getTheme: PreviewThemeProvider
): MarkdownIt {
  markdown.core.ruler.push("mde_preview_theme", state => {
    const token = new state.Token(THEME_MARKER_TOKEN, "", 0);
    const selection = getTheme();
    token.meta = typeof selection === "string"
      ? previewThemeSelection(selection)
      : selection;
    state.tokens.unshift(token);
  });

  markdown.renderer.rules[THEME_MARKER_TOKEN] = tokens => {
    const selection = readSelection(tokens[0]?.meta);
    return renderThemeMarker(selection);
  };

  return markdown;
}

export function renderThemeMarker(selection: PreviewThemeSelection): string {
  const attributes = [
    `hidden`,
    `class="mde-theme-marker"`,
    `data-mde-theme="${escapeAttribute(selection.name)}"`
  ];
  if (selection.light) {
    attributes.push(
      `data-mde-theme-light="${escapeAttribute(
        JSON.stringify(selection.light)
      )}"`
    );
  }
  if (selection.dark) {
    attributes.push(
      `data-mde-theme-dark="${escapeAttribute(
        JSON.stringify(selection.dark)
      )}"`
    );
  }
  return `<span ${attributes.join(" ")}></span>`;
}

function readSelection(value: unknown): PreviewThemeSelection {
  if (
    value &&
    typeof value === "object" &&
    "name" in value &&
    typeof (value as { name?: unknown }).name === "string"
  ) {
    return value as PreviewThemeSelection;
  }
  return { name: "auto" };
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
