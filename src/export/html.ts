import path from "node:path";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import katex from "katex";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import python from "highlight.js/lib/languages/python";
import json from "highlight.js/lib/languages/json";
import verilog from "highlight.js/lib/languages/verilog";
import bash from "highlight.js/lib/languages/bash";

import { equationCaptions } from "../document/equations";
import { installTableBreaks } from "../document/table-break";
import { blankFrontMatterLines } from "../document/frontmatter";
import { collectHeadings } from "../document/toc";
import { installMathBlockRule, createMathInlineRule } from "../document/markdown-math-block";
import { boundedFile, maxDocumentBytes, maxMediaBytes } from "../document/resource-audit";
import { installTaskListPlugin } from "../renderers/task-lists";
import type { renderDiagram } from "../renderers/diagram-renderer";
import { normalizeMathMacros, type MathMacroConfig } from "./math-macros";
import { resolvePaperTheme } from "./paper";
import { materializeDiagramSvg, sanitizeStandaloneSvg } from "./svg-assets";
import type { ExportPaperTheme } from "./types";

for (const [name, grammar] of Object.entries({ javascript, typescript, python, json, verilog, bash })) {
  hljs.registerLanguage(name, grammar);
}

export interface HtmlRequest {
  readonly source: string;
  readonly file: string;
  readonly root: string;
  readonly paper?: Partial<ExportPaperTheme>;
  readonly macros?: MathMacroConfig;
}

const media = new Map(Object.entries({
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
  ".bmp": "image/bmp", ".svg": "image/svg+xml"
}));

function dataUrl(type: string, data: Buffer) {
  return "data:" + type + ";base64," + data.toString("base64");
}

async function imageUrl(href: string, request: HtmlRequest) {
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) {
    throw new Error("HTML requires local images. Replace " + href.slice(0, 160));
  }
  const name = decodeURIComponent(href.split(/[?#]/)[0]!);
  if (name.includes("\\") || /^[a-z]:/i.test(name)) throw new Error("Invalid image path.");
  const file = name.startsWith("/") ? path.resolve(request.root, "." + name) :
    path.resolve(path.dirname(request.file), name);
  const mime = media.get(path.extname(file).toLowerCase());
  if (!mime) throw new Error("Unsupported HTML image: " + name);
  let bytes = await boundedFile(request.root, file, maxMediaBytes);
  if (mime === "image/svg+xml") {
    bytes = Buffer.from(sanitizeStandaloneSvg(bytes.toString("utf8")));
  }
  return dataUrl(mime, bytes);
}

export async function standaloneHtml(request: HtmlRequest, diagram: typeof renderDiagram): Promise<string> {
  if (Buffer.byteLength(request.source) > maxDocumentBytes) throw new Error("HTML input exceeds 2 MiB.");
  const paper = resolvePaperTheme(request.paper);
  const macros = Object.fromEntries(Object.entries(normalizeMathMacros(request.macros))
    .map(([name, value]) => ["\\" + name, typeof value === "string" ? value : value[0]]));
  const md = new MarkdownIt({
    html: false,
    highlight(code, lang) {
      if (code.length > 50_000 || !hljs.getLanguage(lang)) return "";
      return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    }
  }).use(installTableBreaks).use(footnote).use(installTaskListPlugin);
  installMathBlockRule(md);
  md.inline.ruler.before("escape", "mde_math_inline", createMathInlineRule());
  const escape = md.utils.escapeHtml;
  const headings = collectHeadings(request.source);
  const byLine = new Map(headings.map(item => [item.line, item]));
  const title = paper.title || headings[0]?.text || path.basename(request.file);
  let total = 0;
  let count = 0;
  function charge(value: string) {
    total += Buffer.byteLength(value);
    if (++count > 512 || total > 48 * 1024 * 1024) throw new Error("HTML asset budget exceeded.");
    return value;
  }
  for (const type of ["math_block", "math_display", "math_inline"]) {
    md.renderer.rules[type] = (tokens, index) => {
      const token = tokens[index]!;
      return charge(katex.renderToString(token.content, {
        displayMode: token.type !== "math_inline", output: "mathml", trust: false,
        throwOnError: true, maxExpand: 1000, maxSize: 100, macros: { ...macros }
      }));
    };
  }
  const fence = md.renderer.rules.fence!;
  let ordinal = 0;
  md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
    const token = tokens[index]!;
    const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase();
    if (lang !== "mermaid" && lang !== "wavedrom") return fence(tokens, index, options, env, renderer);
    const result = diagram(lang, token.content, { idPrefix: "html-" + ++ordinal, ordinal, theme: "light" });
    if (!result.ok) throw new Error(lang + ": " + result.message);
    const svg = materializeDiagramSvg(result.svg, paper);
    return '<figure><img alt="' + lang + '" src="' + charge(dataUrl("image/svg+xml", Buffer.from(svg))) + '"></figure>';
  };
  const env = {};
  const tokens = md.parse(blankFrontMatterLines(request.source), env);
  for (const item of equationCaptions(tokens).values()) {
    const open = item.token.children?.[0];
    if (!open) continue;
    open.type = "mde_equation_number";
    open.content = `<strong id="${item.id}">(${item.number})</strong>`;
    item.token.children = [open];
    md.renderer.rules.mde_equation_number = (items, index) => items[index]!.content;
  }
  const images = new Map<string, string>();
  for (const block of tokens) {
    if (block.type === "heading_open" && !block.level && block.map) {
      const heading = byLine.get(block.map[0]);
      if (heading) block.attrSet("id", heading.slug);
    }
    for (const token of block.children ?? []) {
      if (token.type === "image") {
        const src = token.attrGet("src") ?? "";
        if (!images.has(src)) images.set(src, await imageUrl(src, request));
        token.attrSet("src", charge(images.get(src)!));
      }
      if (token.type === "link_open") {
        const href = token.attrGet("href") ?? "";
        if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href) && !/^(https?:|mailto:)/i.test(href)) {
          token.attrSet("href", "#");
        }
      }
    }
  }
  const nav = headings.map(h =>
    `<a href="#${escape(h.slug)}" style="padding-inline-start:${h.level - 1}em">${escape(h.text)}</a>`
  ).join("");
  const parts: string[] = [];
  let start = 0;
  const levels: number[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "heading_open" || token.level || !token.attrGet("id")) continue;
    parts.push(md.renderer.render(tokens.slice(start, index), md.options, env));
    const level = Number(token.tag.slice(1));
    while (levels.length && levels.at(-1)! >= level) {
      parts.push("</details>");
      levels.pop();
    }
    levels.push(level);
    parts.push("<details open><summary>", md.renderer.render(tokens.slice(index, index + 3), md.options, env), "</summary>");
    start = index + 3;
  }
  parts.push(md.renderer.render(tokens.slice(start), md.options, env), "</details>".repeat(levels.length));
  const chinese = /^zh/i.test(paper.language);
  const html = `<!doctype html>
<html lang="${escape(paper.language || "und")}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><style>${styles(paper)}</style></head>
<body><aside aria-label="Theme"><label><input type="radio" name="theme" checked>${chinese ? "原始" : "Original"}</label>
<label><input type="radio" name="theme" id="mde-day">${chinese ? "浅色" : "Light"}</label>
<label><input type="radio" name="theme" id="mde-night">${chinese ? "深色" : "Dark"}</label></aside>${nav ? '<nav aria-label="Contents"><strong>Contents</strong>' + nav + '</nav>' : ""}
<main>${parts.join("")}</main></body></html>`;
  if (Buffer.byteLength(html) > 56 * 1024 * 1024) throw new Error("HTML output exceeds 56 MiB.");
  return html;
}

function styles(p: ExportPaperTheme) {
  return `
*{box-sizing:border-box}body{margin:auto;max-width:76rem;padding:3rem 5%;font:17px/1.7 system-ui,sans-serif;
color:${p.foreground};background:${p.background};overflow-wrap:anywhere}
nav{font-size:.88rem;line-height:1.55;border-left:2px solid ${p.border};padding-left:1rem;margin-bottom:2rem}
nav a{display:block;text-decoration:none;margin:.5em 0}nav a:hover{text-decoration:underline}
main{min-width:0;max-width:52rem;margin:auto}a,.hljs-keyword,.hljs-number{color:${p.accent}}
summary{cursor:pointer;color:${p.heading};margin:1.4em 0 .6em}
summary :is(h1,h2,h3,h4,h5,h6){display:inline;line-height:1.25;scroll-margin-top:1em}
img{max-width:100%;height:auto}figure{margin:1.4em auto;text-align:center}
blockquote{margin:1em 0;padding:.2em 1em;background:${p.surface};border-left:3px solid ${p.accent}}
pre,code{background:${p.codeBackground};border-radius:5px}code{padding:.15em .35em;color:${p.inlineCode}}
pre{padding:1em;overflow:auto;font-size:.9em}pre code{padding:0;color:${p.codeForeground}}
.hljs-string,.hljs-title{color:${p.heading}}.hljs-comment{color:${p.muted};font-style:italic}
table{display:block;overflow:auto;border-collapse:collapse}th,td{padding:.45em .8em;border:1px solid ${p.border}}
th{background:${p.tableHeader}}math[display=block]{overflow:auto;padding:1em 0}
@media(min-width:960px){body:has(nav){display:grid;grid-template-columns:14rem minmax(0,1fr);gap:3rem}
nav{position:sticky;top:3rem;max-height:85vh;overflow:auto;align-self:start}main{width:100%}}
aside{grid-column:1/-1;text-align:right;font-size:.85rem;margin-bottom:1rem}
@media screen{
body:has(#mde-day:checked){--bg:#fff;--fg:#24292f;--soft:#f3f5f7;--link:#095baa}
body:has(#mde-night:checked){--bg:#15191e;--fg:#e2e8f0;--soft:#262e38;--link:#8cc9ff}
body:has(aside input[id]:checked){color:var(--fg);background:var(--bg)}
body:has(aside input[id]:checked) :is(a,summary,.hljs-keyword,.hljs-number,.hljs-string,.hljs-title,.hljs-comment){color:var(--link)}
body:has(aside input[id]:checked) :is(pre,code,th,blockquote){color:var(--fg);background:var(--soft)}
}
@media print{nav,aside{display:none}body{padding:0}pre{white-space:pre-wrap}}`;
}
