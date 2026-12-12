import type MarkdownIt from "markdown-it";

// A quoted spreadsheet newline becomes a literal, attribute-free line break.
// Keep every other HTML tag subject to the exporter's normal HTML policy.
export function installTableBreaks(md: MarkdownIt): void {
  md.inline.ruler.before("html_inline", "table_line_break", (state, silent) => {
    if (state.src[state.pos] !== "<") return false;
    const match = /^<br ?\/?>/i.exec(state.src.slice(state.pos, state.pos + 6));
    if (!match || state.pos + match[0].length > state.posMax) return false;
    if (!silent) state.push("hardbreak", "br", 0);
    state.pos += match[0].length;
    return true;
  });
}
