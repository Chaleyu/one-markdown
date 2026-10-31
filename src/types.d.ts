declare module "wavedrom" {
  export function renderAny(
    index: number,
    source: Record<string, unknown>,
    skin: unknown
  ): unknown;
}

declare module "wavedrom/skins/default.js" {
  const skin: unknown;
  export default skin;
}

declare module "onml" {
  export function s(tree: unknown): string;
}

declare module "markdown-it-footnote" {
  import type MarkdownIt from "markdown-it";

  const footnote: MarkdownIt.PluginSimple;
  export default footnote;
}
