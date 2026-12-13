import type MarkdownIt from "markdown-it";

// Inline code and link titles can consume newlines without emitting break tokens.
// Capture the parser's source position before markdown-it normalizes their text.
export function trackInlineLines(parser: MarkdownIt) {
  const tracked = new WeakSet<object>();
  parser.inline.ruler.before("text", "mde_source_lines", (state, silent) => {
    if (silent || tracked.has(state)) return false;
    tracked.add(state);
    if (!state.src.includes("\n")) return false;
    let offset = 0, line = 0;
    const push = state.push.bind(state);
    state.push = (type, tag, nesting) => {
      const token = push(type, tag, nesting);
      if (type === "softbreak" || type === "hardbreak" || type === "link_open" || type === "image" || type === "html_inline") {
        while (offset < state.pos) if (state.src[offset++] === "\n") line++;
        token.meta = { ...token.meta, sourceLine: line };
      }
      return token;
    };
    return false;
  });
}
