import { createHash } from "node:crypto";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import type Token from "markdown-it/lib/token.mjs";

import { blankFrontMatterLines } from "../document/frontmatter";
import {
  renderDiagram,
  type DiagramRenderResult
} from "../renderers/diagram-renderer";
import {
  installTaskListPlugin,
  isTaskCheckboxChecked,
  TASK_CHECKBOX_TOKEN
} from "../renderers/task-lists";
import { normalizeMathMacros, type MathMacroConfig } from "./math-macros";
import {
  fitMarkdownMathSizeToWidth,
  installMarkdownMathPlugin,
  markdownMathPageContentWidthPt,
  measureMarkdownMathSvg,
  readMarkdownMathToken,
  renderMarkdownMathSvg,
  type MarkdownMathSize
} from "./markdown-math";
import { resolvePaperTheme } from "./paper";
import { assertSupportedTableText, planExportTableLayout, tableLayoutDefinitions, tableLayoutFailureMessage } from "./table-layout";
import {
  materializeDiagramSvg,
  sanitizeStandaloneSvg
} from "./svg-assets";
import {
  ExportDocumentChangedError,
  MarkdownExportError,
  UnsupportedMarkdownStructureError,
  type ExportDiagramRenderer,
  type ExportImageResource,
  type ExportMathRenderer,
  type ExportPaperTheme,
  type ExportResourceProvider,
  type ExportVirtualAsset,
  type MarkdownExportSource,
  type MarkdownToTypstOptions,
  type MarkdownToTypstResult
} from "./types";

const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024;
const MAX_ASSETS = 256;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_ASSET_BYTES = 48 * 1024 * 1024;
const BLOCKQUOTE_OPEN = "blockquote_open";
const TABLE_OPEN = "table_open";
const TABLE_CLOSE = "table_close";
const LIST_ITEM_OPEN = "list_item_open";
const LIST_ITEM_CLOSE = "list_item_close";
const LIST_INDENT_EM = 1.5;
// Typst's quote layout reserves one em on each side.
const QUOTE_INSET_EM = 2;

interface FootnoteDefinition {
  readonly label: string;
  readonly tokens: readonly Token[];
}

interface BuilderContext {
  readonly source: MarkdownExportSource;
  readonly resources: ExportResourceProvider;
  readonly paper: ExportPaperTheme;
  readonly diagramRenderer: ExportDiagramRenderer;
  readonly mathRenderer: ExportMathRenderer;
  readonly mathMacros?: MathMacroConfig;
  readonly maxAssetCount: number;
  readonly maxImageBytes: number;
  readonly maxTotalAssetBytes: number;
  readonly footnotes: ReadonlyMap<string, FootnoteDefinition>;
  readonly assets: ExportVirtualAsset[];
  readonly assetBytes: { value: number };
  readonly diagramCounter: { value: number };
  readonly mathCounter: { value: number };
  readonly imageCache: Map<string, string>;
}

interface MarkdownLayout {
  readonly availableWidthPt: number;
}

interface TableCell {
  readonly content: string;
  readonly alignment: string;
}

export async function markdownToTypst(
  options: MarkdownToTypstOptions
): Promise<MarkdownToTypstResult> {
  const { source } = options;
  const markdownBytes = new TextEncoder().encode(source.markdown).byteLength;
  const maxMarkdownBytes =
    options.limits?.maxMarkdownBytes ?? MAX_MARKDOWN_BYTES;
  if (markdownBytes > maxMarkdownBytes) {
    throw new MarkdownExportError(
      "markdown-too-large",
      `Markdown source exceeds the ${maxMarkdownBytes.toLocaleString()} byte limit.`
    );
  }

  await assertDocumentCurrent(source);
  // Fail before parsing or starting the PDF worker when the setting is invalid.
  normalizeMathMacros(options.mathMacros);
  const markdown = new MarkdownIt({
    html: true,
    linkify: false,
    typographer: false
  })
    .use(footnote)
    .use(installTaskListPlugin)
    .use(installMarkdownMathPlugin);
  // Keep source line numbers for diagnostics while excluding leading metadata.
  const tokens = markdown.parse(blankFrontMatterLines(source.markdown), {});
  const footnotes = collectFootnotes(tokens);
  const context: BuilderContext = {
    source,
    resources: options.resources,
    paper: resolvePaperTheme(options.paper),
    diagramRenderer: options.diagramRenderer ?? renderDiagram,
    mathRenderer: options.mathRenderer ?? renderMarkdownMathSvg,
    mathMacros: options.mathMacros,
    maxAssetCount: options.limits?.maxAssetCount ?? MAX_ASSETS,
    maxImageBytes: options.limits?.maxImageBytes ?? MAX_IMAGE_BYTES,
    maxTotalAssetBytes:
      options.limits?.maxTotalAssetBytes ?? MAX_TOTAL_ASSET_BYTES,
    footnotes,
    assets: [],
    assetBytes: { value: 0 },
    diagramCounter: { value: 0 },
    mathCounter: { value: 0 },
    imageCache: new Map()
  };

  const body = await renderBlocks(
    tokens,
    0,
    tokens.length,
    context,
    {
      availableWidthPt: markdownMathPageContentWidthPt(context.paper)
    }
  );
  await assertDocumentCurrent(source);
  const typstSource = buildDocument(body, context.paper);
  return {
    typstSource,
    assets: context.assets,
    paper: context.paper,
    documentVersion: source.documentVersion,
    sourceHash: createHash("sha256").update(source.markdown).digest("hex")
  };
}

async function renderBlocks(
  tokens: readonly Token[],
  start: number,
  end: number,
  context: BuilderContext,
  layout: MarkdownLayout
): Promise<string> {
  const blocks: string[] = [];
  let index = start;
  while (index < end) {
    const token = tokens[index];
    if (!token) {
      break;
    }
    const line = token.map?.[0];

    if (token.type === "paragraph_open") {
      const inline = tokens[index + 1];
      if (inline?.type !== "inline") {
        throw new UnsupportedMarkdownStructureError("empty paragraph", line);
      }
      const children = inline.children ?? [];
      const mathArea = containsInlineMath(children)
        ? "mde-inline-math-area"
        : undefined;
      const rendered = await renderInline(
        children,
        line,
        context,
        layout,
        true,
        mathArea ? `${mathArea}.width` : undefined
      );
      blocks.push(
        mathArea
          ? renderMeasuredInlineLayout(rendered, mathArea)
          : rendered
      );
      index += 3;
      continue;
    }

    if (token.type === "heading_open") {
      const inline = tokens[index + 1];
      const level = Number(token.tag.slice(1));
      if (
        inline?.type !== "inline" ||
        !Number.isInteger(level) ||
        level < 1 ||
        level > 6
      ) {
        throw new UnsupportedMarkdownStructureError("invalid heading", line);
      }
      const children = inline.children ?? [];
      const mathArea = containsInlineMath(children)
        ? "mde-inline-heading-area"
        : undefined;
      const rendered = `${"=".repeat(level)} ${await renderInline(
        children,
        line,
        context,
        layout,
        false,
        mathArea ? `${mathArea}.width` : undefined
      )}`;
      blocks.push(
        mathArea
          ? renderMeasuredInlineLayout(rendered, mathArea)
          : rendered
      );
      index += 3;
      continue;
    }

    if (
      token.type === "bullet_list_open" ||
      token.type === "ordered_list_open"
    ) {
      const close = findMatchingToken(
        tokens,
        index,
        token.type,
        token.type.replace("_open", "_close"),
        end
      );
      blocks.push(
        await renderList(
          tokens,
          index + 1,
          close,
          token.type === "ordered_list_open",
          context,
          layout
        )
      );
      index = close + 1;
      continue;
    }

    if (token.type === BLOCKQUOTE_OPEN) {
      const close = findMatchingToken(
        tokens,
        index,
        BLOCKQUOTE_OPEN,
        "blockquote_close",
        end
      );
      const content = await renderBlocks(
        tokens,
        index + 1,
        close,
        context,
        shrinkLayout(
          layout,
          QUOTE_INSET_EM * context.paper.fontSizePt
        )
      );
      blocks.push(`#quote(block: true)[\n${content.trim()}\n]`);
      index = close + 1;
      continue;
    }

    if (token.type === TABLE_OPEN) {
      const close = findMatchingToken(
        tokens,
        index,
        TABLE_OPEN,
        TABLE_CLOSE,
        end
      );
      blocks.push(await renderTable(
        tokens,
        index + 1,
        close,
        context,
        layout
      ));
      index = close + 1;
      continue;
    }

    if (token.type === "fence") {
      blocks.push(await renderFence(token, context));
      index++;
      continue;
    }

    if (token.type === "code_block") {
      blocks.push(renderCodeBlock(token.content, "", context.paper));
      index++;
      continue;
    }

    if (token.type === "math_block") {
      blocks.push(await renderMathBlock(token, context, layout));
      index++;
      continue;
    }

    if (token.type === "hr") {
      blocks.push(
        `#line(length: 100%, stroke: 0.6pt + rgb(${quoteTypst(context.paper.border)}))`
      );
      index++;
      continue;
    }

    if (token.type === "html_block" || token.type === "html_inline") {
      throw new UnsupportedMarkdownStructureError("raw HTML", line);
    }

    if (token.type === "footnote_block_open") {
      index = findMatchingToken(
        tokens,
        index,
        "footnote_block_open",
        "footnote_block_close",
        end
      ) + 1;
      continue;
    }

    if (token.type === "footnote_anchor") {
      index++;
      continue;
    }

    if (
      token.type === "paragraph_close" ||
      token.type === "heading_close" ||
      token.type === "bullet_list_close" ||
      token.type === "ordered_list_close" ||
      token.type === "list_item_close" ||
      token.type === "tbody_open" ||
      token.type === "tbody_close" ||
      token.type === "thead_open" ||
      token.type === "thead_close" ||
      token.type === "tr_open" ||
      token.type === "tr_close" ||
      token.type === "th_open" ||
      token.type === "th_close" ||
      token.type === "td_open" ||
      token.type === "td_close" ||
      token.type === "inline" ||
      token.type === "inline_close" ||
      token.type === "reference"
    ) {
      index++;
      continue;
    }

    throw new UnsupportedMarkdownStructureError(token.type, line);
  }

  return blocks
    .filter(Boolean)
    .map(block => block.trim())
    .join("\n\n");
}

async function renderList(
  tokens: readonly Token[],
  start: number,
  end: number,
  ordered: boolean,
  context: BuilderContext,
  layout: MarkdownLayout
): Promise<string> {
  const items: string[] = [];
  let index = start;
  while (index < end) {
    const token = tokens[index];
    if (!token) {
      break;
    }
    if (token.type !== LIST_ITEM_OPEN) {
      index++;
      continue;
    }
    const close = findMatchingToken(
      tokens,
      index,
      LIST_ITEM_OPEN,
      LIST_ITEM_CLOSE,
      end
    );
    const childLayout = shrinkLayout(
      layout,
      LIST_INDENT_EM * context.paper.fontSizePt
    );
    const content = (await renderBlocks(
      tokens,
      index + 1,
      close,
      context,
      childLayout
    ))
      .trim()
      .split("\n");
    const marker = ordered ? "+" : "-";
    items.push(
      content.map((line, lineIndex) =>
        lineIndex === 0 ? `${marker} ${line}` : `  ${line}`
      ).join("\n")
    );
    index = close + 1;
  }
  return items.join("\n");
}

async function renderTable(
  tokens: readonly Token[],
  start: number,
  end: number,
  context: BuilderContext,
  layoutContext: MarkdownLayout
): Promise<string> {
  const line = tokens[start - 1]?.map?.[0];
  const columnCount = tokens.slice(start, end).filter(token => token.type === "th_open").length;
  const layout = planExportTableLayout(columnCount, context.paper, line);
  const cellLayout: MarkdownLayout = {
    ...layoutContext,
    availableWidthPt:
      layoutContext.availableWidthPt / layout.columns -
      2 * layout.insetPt
  };
  const rows: TableCell[][] = [];
  let row: TableCell[] | undefined;
  let rowLine = line;
  let cellAlignment = "left";
  let index = start;
  while (index < end) {
    const token = tokens[index];
    if (!token) {
      break;
    }
    if (token.type === "tr_open") {
      row = [];
      rowLine = token.map?.[0] ?? line;
      cellAlignment = "left";
    } else if (token.type === "th_open" || token.type === "td_open") {
      cellAlignment =
        token.attrGet("style")?.match(/text-align:\s*(left|center|right)/i)?.[1] ??
        "left";
    } else if (token.type === "inline" && row) {
      const children = token.children ?? [];
      for (const child of children) assertSupportedTableText(child.content, rowLine);
      const message = `PDF table cell${rowLine === undefined ? "" : ` at Markdown line ${rowLine + 1}`} cannot fit its column without overlap. Use fewer columns, a larger page, or move wide rich content outside the table.`;
      const failure = tableLayoutFailureMessage(message, rowLine);
      const plain = children.every(child => ["text", "text_special", "entity", "softbreak"].includes(child.type));
      const code = children.length === 1 && children[0]?.type === "code_inline";
      const mathWidthExpression = containsInlineMath(children)
        ? "mde-table-width"
        : undefined;
      const inline = await renderInline(
        children,
        rowLine,
        context,
        cellLayout,
        false,
        mathWidthExpression
      );
      const content = plain || code
        ? `#mde-table-wrap(${quoteTypst(children.map(child => child.type === "softbreak" ? " " : child.content).join("") || " ")}, ${quoteTypst(failure)}${code ? ", code: true" : ""})`
        : `#mde-table-atom([${inline}], ${quoteTypst(failure)})`;
      row.push({
        content,
        alignment: cellAlignment
      });
    } else if (token.type === "tr_close" && row) {
      rows.push(row);
      row = undefined;
    }
    index++;
  }

  if (rows.length < 1) {
    throw new MarkdownExportError("invalid-table", "A Markdown table has no rows.");
  }
  const columns = Math.max(...rows.map(value => value.length));
  if (columns < 1) {
    throw new MarkdownExportError(
      "invalid-table",
      "A Markdown table has no columns."
    );
  }
  const columnSpec = Array.from({ length: columns }, () => "1fr").join(", ");
  const renderedRows = rows.map(values =>
    Array.from({ length: columns }, (_, column) => {
      const value = values[column] ?? { content: "", alignment: "left" };
      return `table.cell(align: ${value.alignment})[${value.content || " "}]`;
    })
  );
  const header = `table.header(repeat: true, ${
    (renderedRows.shift() ?? []).join(", ")
  })`;
  const cells = [header, ...renderedRows.flat()];

  return [
    "#align(center)[",
    "#layout(mde-table-size => {",
    tableLayoutDefinitions(layout),
    "[",
    "#set par(justify: false)",
    "#set text(overhang: false, hyphenate: false)",
    `#table(columns: (${columnSpec},), inset: ${layout.insetPt}pt, stroke: 0.5pt + rgb(${quoteTypst(context.paper.border)}),`,
    cells.join(",\n"),
    ")",
    "]",
    "})",
    "]"
  ].join("\n");
}

async function renderFence(
  token: Token,
  context: BuilderContext
): Promise<string> {
  const language = token.info.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? "";
  if (language === "mermaid" || language === "wavedrom") {
    const ordinal = ++context.diagramCounter.value;
    const result = context.diagramRenderer(language, token.content, {
      idPrefix: `pdf-${language}-${ordinal}`,
      ordinal,
      theme: "light"
    });
    if (!result.ok) {
      throw new MarkdownExportError(
        "diagram-render-failed",
        `${language} diagram could not be rendered: ${result.message}`,
        token.map?.[0]
      );
    }
    const svg = materializeDiagramSvg(result.svg, context.paper);
    return renderImageAsset(
      context,
      svg,
      "image/svg+xml",
      `${language} diagram`,
      "width: 100%"
    );
  }
  return renderCodeBlock(token.content, language, context.paper);
}

function renderCodeBlock(
  code: string,
  language: string,
  paper: ExportPaperTheme
): string {
  // Typst's Tree-sitter highlighting uses a light default theme that ignores
  // the enclosing text fill. Drop the language tag on dark code surfaces so
  // themed source code stays readable instead of rendering near-black glyphs.
  const languageArgument =
    language && !isDarkColor(paper.codeBackground)
      ? `, lang: ${quoteTypst(language)}`
      : "";
  return [
    `#block(width: 100%, breakable: true, fill: rgb(${quoteTypst(paper.codeBackground)}), stroke: 0.5pt + rgb(${quoteTypst(paper.border)}), inset: 8pt, radius: 2pt)[`,
    `#set text(font: (${quoteTypst(paper.monoFontFamily)}, ${quoteTypst(paper.bodyFontFamily)}), size: ${Math.max(8, paper.fontSizePt - 1)}pt, fill: rgb(${quoteTypst(paper.codeForeground)}))`,
    `#raw(${quoteTypst(code)}${languageArgument}, block: true)`,
    "]"
  ].join("\n");
}

async function renderInline(
  tokens: readonly Token[],
  line: number | undefined,
  context: BuilderContext,
  layout: MarkdownLayout,
  allowMathBlock = false,
  mathWidthExpression?: string
): Promise<string> {
  const output: string[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case "text":
      case "text_special":
      case "entity":
        output.push(escapeTypstText(token.content));
        break;
      case "strong_open":
        output.push("*");
        break;
      case "strong_close":
        output.push("*");
        break;
      case "em_open":
        output.push("_");
        break;
      case "em_close":
        output.push("_");
        break;
      case "s_open":
        output.push("#strike[");
        break;
      case "s_close":
        output.push("]");
        break;
      case "code_inline":
        output.push(
          `#text(fill: rgb(${quoteTypst(context.paper.inlineCode)}))[#raw(${quoteTypst(token.content)})]`
        );
        break;
      case "softbreak":
        output.push(" ");
        break;
      case "hardbreak":
        output.push("#linebreak()");
        break;
      case "link_open": {
        const href = token.attrGet("href") ?? "";
        output.push(`#link(${quoteTypst(validateLink(href))})[`);
        break;
      }
      case "link_close":
        output.push("]");
        break;
      case "image": {
        const target = token.attrGet("src") ?? "";
        const image = await readImageAsset(context, target);
        output.push(
          `#box(image(${quoteTypst(image)}, width: 100%))`
        );
        break;
      }
      case "math_inline": {
        const info = readMarkdownMathToken(token);
        const { svg, size } = await renderMathSvg(
          context,
          info.source,
          false,
          line
        );
        const path = registerAsset(
          context,
          svg,
          "image/svg+xml",
          "LaTeX math formula"
        );
        const fitted = fitMathForLayout(size, layout, line);
        if (mathWidthExpression && !size.constrained) {
          output.push(
            renderMeasuredInlineMath(
              path,
              size,
              line,
              mathWidthExpression
            )
          );
        } else if (size.constrained || fitted.constrained) {
          if (!allowMathBlock) {
            throw new MarkdownExportError(
              "math-layout-overflow",
              mathLayoutAdvice(),
              line
            );
          }
          output.push(renderSizedMathBlock(
            path,
            fitted.widthPt,
            line,
            layout.availableWidthPt
          ));
        } else {
          output.push(`#box(image(${quoteTypst(path)}, height: ${formatPoints(size.naturalHeightPt)}pt))`);
        }
        break;
      }
      case "math_display": {
        const info = readMarkdownMathToken(token);
        const { svg, size } = await renderMathSvg(
          context,
          info.source,
          true,
          line
        );
        const path = registerAsset(
          context,
          svg,
          "image/svg+xml",
          "LaTeX math formula"
        );
        const fitted = fitMathForLayout(size, layout, line);
        if (mathWidthExpression && !size.constrained) {
          output.push(
            renderMeasuredInlineMath(
              path,
              size,
              line,
              mathWidthExpression
            )
          );
        } else if (
          (size.constrained || fitted.constrained) &&
          !allowMathBlock
        ) {
          throw new MarkdownExportError(
            "math-layout-overflow",
            mathLayoutAdvice(),
            line
          );
        } else {
          output.push(size.constrained || fitted.constrained
            ? renderSizedMathBlock(
                path,
                fitted.widthPt,
                line,
                layout.availableWidthPt
              )
            : `#box(image(${quoteTypst(path)}, width: ${formatPoints(fitted.widthPt)}pt))`);
        }
        break;
      }
      case "footnote_ref": {
        const label = readFootnoteLabel(token);
        const definition = context.footnotes.get(label);
        if (!definition) {
          throw new MarkdownExportError(
            "missing-footnote",
            `Footnote definition was not found for "${label}".`,
            line
          );
        }
        output.push(
          `#footnote[${await renderBlocks(
            definition.tokens,
            0,
            definition.tokens.length,
            context,
            {
              ...layout,
              availableWidthPt: Math.max(
                1,
                layout.availableWidthPt - context.paper.fontSizePt
              )
            }
          )}]`
        );
        break;
      }
      case "footnote_anchor":
        break;
      case TASK_CHECKBOX_TOKEN:
        output.push(
          `#mde-task-checkbox(checked: ${
            isTaskCheckboxChecked(token)
          }) `
        );
        break;
      case "html_inline":
        throw new UnsupportedMarkdownStructureError("inline HTML", line);
      default:
        throw new UnsupportedMarkdownStructureError(token.type, line);
    }
  }
  return output.join("");
}

async function renderMathBlock(
  token: Token,
  context: BuilderContext,
  layout: MarkdownLayout
): Promise<string> {
  const info = readMarkdownMathToken(token);
  const { svg, size } = await renderMathSvg(
    context,
    info.source,
    true,
    token.map?.[0]
  );
  const path = registerAsset(
    context,
    svg,
    "image/svg+xml",
    "LaTeX math formula"
  );
  context.mathCounter.value++;
  const fitted = fitMathForLayout(size, layout, token.map?.[0]);
  return renderSizedMathBlock(
    path,
    fitted.widthPt,
    token.map?.[0],
    layout.availableWidthPt
  );
}

function mathLayoutAdvice(): string {
  return "The formula cannot fit readably in this PDF layout. Split it using standard LaTeX aligned inside $$...$$, or choose a larger paper size.";
}

function containsInlineMath(tokens: readonly Token[]): boolean {
  return tokens.some(
    token => token.type === "math_inline" || token.type === "math_display"
  );
}

function renderMeasuredInlineLayout(
  content: string,
  areaVariable: string
): string {
  return `#block(width: 100%)[#layout(${areaVariable} => [\n${content}\n])]`;
}

function renderMeasuredInlineMath(
  path: string,
  size: MarkdownMathSize,
  line: number | undefined,
  widthExpression: string
): string {
  const failure = `MDE_MATH_LAYOUT_OVERFLOW(line=${line ?? "none"}): ${mathLayoutAdvice()}`;
  const naturalWidthPt = formatPoints(size.naturalWidthPt);
  const naturalHeightPt = formatPoints(size.naturalHeightPt);
  const minimumWidthPt = formatPoints(
    size.widthPt * size.minimumBaseFontPt / size.effectiveBaseFontPt
  );
  return `#if ${widthExpression} + 0.01pt < ${minimumWidthPt}pt ` +
    `{ panic(${quoteTypst(failure)}) } ` +
    `else { if ${widthExpression} + 0.01pt < ${naturalWidthPt}pt ` +
    `{ box(image(${quoteTypst(path)}, width: calc.min(${naturalWidthPt}pt, ${widthExpression}))) } ` +
    `else { box(image(${quoteTypst(path)}, height: ${naturalHeightPt}pt)) } }`;
}

function renderSizedMathBlock(
  path: string,
  widthPt: number,
  line: number | undefined,
  availableWidthPt: number
): string {
  const failure = `MDE_MATH_LAYOUT_OVERFLOW(line=${line ?? "none"}): ${mathLayoutAdvice()}`;
  return `#block(width: 100%, breakable: false)[#layout(mde-math-size => {\n` +
    `if mde-math-size.width + 0.01pt < ${formatPoints(Math.min(widthPt, availableWidthPt))}pt { panic(${quoteTypst(failure)}) }\n` +
    `[#align(center)[#image(${quoteTypst(path)}, width: ${formatPoints(widthPt)}pt)]]\n` +
    `})]`;
}

function fitMathForLayout(
  size: ReturnType<typeof measureMarkdownMathSvg>,
  layout: MarkdownLayout,
  line: number | undefined
): MarkdownMathSize {
  const fitted = fitMarkdownMathSizeToWidth(size, layout.availableWidthPt);
  if (fitted.effectiveBaseFontPt + 1e-6 < fitted.minimumBaseFontPt) {
    throw new MarkdownExportError(
      "math-layout-overflow",
      `The formula would shrink to ${fitted.effectiveBaseFontPt.toFixed(2)}pt in the current PDF container, below the ${fitted.minimumBaseFontPt.toFixed(2)}pt readable base size. ${mathLayoutAdvice()}`,
      line
    );
  }
  return fitted;
}

function shrinkLayout(
  layout: MarkdownLayout,
  amountPt: number
): MarkdownLayout {
  return {
    availableWidthPt: Math.max(1, layout.availableWidthPt - amountPt)
  };
}

async function renderMathSvg(
  context: BuilderContext,
  source: string,
  display: boolean,
  line: number | undefined
): Promise<{
  readonly svg: string;
  readonly size: ReturnType<typeof measureMarkdownMathSvg>;
}> {
  try {
    const svg = await context.mathRenderer(source, {
      display,
      macros: context.mathMacros
    });
    const size = measureMarkdownMathSvg(svg, context.paper);
    if (size.effectiveBaseFontPt + 1e-6 < size.minimumBaseFontPt) {
      throw new MarkdownExportError(
        "math-layout-overflow",
        `The formula would shrink to ${size.effectiveBaseFontPt.toFixed(2)}pt, below the ${size.minimumBaseFontPt.toFixed(2)}pt readable base size. ${mathLayoutAdvice()}`,
        line
      );
    }
    return {
      svg,
      size
    };
  } catch (error) {
    if (error instanceof MarkdownExportError) {
      if (error.line !== undefined || line === undefined) {
        throw error;
      }
      throw new MarkdownExportError(error.code, error.message, line);
    }
    if (line === undefined) {
      throw error;
    }
    throw new MarkdownExportError(
      "math-render-failed",
      `LaTeX math could not be rendered: ${
        error instanceof Error ? error.message : String(error)
      }`,
      line
    );
  }
}

async function readImageAsset(
  context: BuilderContext,
  target: string
): Promise<string> {
  const cached = context.imageCache.get(target);
  if (cached) {
    return cached;
  }
  let resource: ExportImageResource;
  try {
    resource = await context.resources.readImage({
      documentUri: context.source.documentUri,
      target
    });
  } catch (error) {
    throw new MarkdownExportError(
      "image-read-failed",
      `Image "${target}" could not be read: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  if (resource.data.byteLength > context.maxImageBytes) {
    throw new MarkdownExportError(
      "image-too-large",
      `Image "${target}" exceeds the ${context.maxImageBytes.toLocaleString()} byte limit.`
    );
  }
  const type = detectImageType(resource.data);
  if (!type) {
    throw new MarkdownExportError(
      "unsupported-image",
      `Image "${target}" must be PNG, JPEG, or self-contained SVG.`
    );
  }
  const data = type === "svg"
    ? new TextEncoder().encode(
        sanitizeStandaloneSvg(new TextDecoder().decode(resource.data))
      )
    : resource.data;
  const path = registerAsset(
    context,
    data,
    type === "svg" ? "image/svg+xml" : `image/${type === "jpg" ? "jpeg" : type}`,
    target
  );
  context.imageCache.set(target, path);
  return path;
}

function registerAsset(
  context: BuilderContext,
  value: string | Uint8Array,
  mediaType: string,
  source: string
): string {
  if (context.assets.length >= context.maxAssetCount) {
    throw new MarkdownExportError(
      "too-many-assets",
      `Export contains more than ${context.maxAssetCount} assets.`
    );
  }
  const data = typeof value === "string" ? new TextEncoder().encode(value) : value;
  context.assetBytes.value += data.byteLength;
  if (context.assetBytes.value > context.maxTotalAssetBytes) {
    throw new MarkdownExportError(
      "assets-too-large",
      `Export assets exceed the ${context.maxTotalAssetBytes.toLocaleString()} byte limit.`
    );
  }
  const extension =
    mediaType === "image/svg+xml" ? "svg" :
    mediaType === "image/png" ? "png" :
    mediaType === "image/jpeg" ? "jpg" :
    "bin";
  const path = `/assets/export-${context.assets.length + 1}.${extension}`;
  context.assets.push({ path, data, mediaType, source });
  return path;
}

function renderImageAsset(
  context: BuilderContext,
  value: string,
  mediaType: string,
  source: string,
  sizing: string
): string {
  const path = registerAsset(context, value, mediaType, source);
  return `#align(center)[#image(${quoteTypst(path)}, ${sizing})]`;
}

function buildDocument(body: string, paper: ExportPaperTheme): string {
  const color = (value: string): string => `rgb(${quoteTypst(value)})`;
  return [
    `#set page(paper: ${quoteTypst(paper.pageSize)}, margin: ${paper.margin}, fill: ${color(paper.background)})`,
    `#set text(font: ${quoteTypst(paper.bodyFontFamily)}, size: ${paper.fontSizePt}pt, fill: ${color(paper.foreground)})`,
    `#show math.equation: set text(font: ${quoteTypst(paper.mathFontFamily)})`,
    `#set par(justify: true, leading: 0.72em)`,
    `#set heading(numbering: none)`,
    `#show heading: set text(fill: ${color(paper.heading)})`,
    `#show heading.where(level: 1): set text(size: ${paper.fontSizePt + 11}pt)`,
    `#show heading.where(level: 2): set text(size: ${paper.fontSizePt + 7}pt)`,
    `#show heading.where(level: 3): set text(size: ${paper.fontSizePt + 4}pt)`,
    `#set strong(delta: 120)`,
    `#show link: set text(fill: ${color(paper.accent)})`,
    `#set quote(block: true)`,
    `#set list(marker: [•])`,
    `#set table(inset: 5pt, stroke: 0.5pt + ${color(paper.border)})`,
    `#set figure.caption(separator: [. ])`,
    ...(body.includes("#mde-task-checkbox(checked:")
      ? taskListDefinitions(paper)
      : []),
    body,
    ""
  ].join("\n");
}

function isDarkColor(hex: string): boolean {
  const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.5;
}

function taskListDefinitions(paper: ExportPaperTheme): string[] {
  const foreground = `rgb(${quoteTypst(paper.foreground)})`;
  return [
    "#let mde-task-checkbox(checked: false) = box(",
    `  width: 0.9em, height: 0.9em, stroke: 0.65pt + ${foreground}, radius: 0.08em, baseline: 0.1em,`,
    ")[",
    "  #if checked [",
    "    #place(top + left)[",
    "      #curve(",
    `        stroke: 0.8pt + ${foreground},`,
    "        curve.move((0.16em, 0.46em)),",
    "        curve.line((0.37em, 0.67em)),",
    "        curve.line((0.74em, 0.23em)),",
    "      )",
    "    ]",
    "  ]",
    "]"
  ];
}

function collectFootnotes(
  tokens: readonly Token[]
): ReadonlyMap<string, FootnoteDefinition> {
  const definitions = new Map<string, FootnoteDefinition>();
  let current:
    | { readonly label: string; readonly start: number }
    | undefined;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (!token) {
      continue;
    }
    if (token.type === "footnote_open") {
      const label = readFootnoteLabel(token);
      current = { label, start: index + 1 };
    } else if (token.type === "footnote_close" && current) {
      definitions.set(current.label, {
        label: current.label,
        tokens: tokens.slice(current.start, index)
      });
      current = undefined;
    }
  }
  return definitions;
}

function readFootnoteLabel(token: Token): string {
  const meta = token.meta as Record<string, unknown> | null;
  const label = meta?.label;
  return typeof label === "string" ? label : "";
}

function findMatchingToken(
  tokens: readonly Token[],
  start: number,
  openType: string,
  closeType: string,
  end: number
): number {
  let depth = 0;
  for (let index = start; index < end; index++) {
    const type = tokens[index]?.type;
    if (type === openType) {
      depth++;
    } else if (type === closeType) {
      depth--;
      if (depth === 0) {
        return index;
      }
    }
  }
  throw new UnsupportedMarkdownStructureError(
    `unclosed ${openType}`,
    tokens[start]?.map?.[0]
  );
}

function validateLink(href: string): string {
  const value = href.trim();
  if (
    /^javascript:/i.test(value) ||
    /^vbscript:/i.test(value) ||
    /^data:/i.test(value)
  ) {
    throw new MarkdownExportError(
      "unsafe-link",
      `Unsafe Markdown link destination: ${value}`
    );
  }
  return value;
}

function detectImageType(
  data: Uint8Array
): "png" | "jpg" | "svg" | undefined {
  if (
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  ) {
    return "png";
  }
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "jpg";
  }
  const prefix = new TextDecoder()
    .decode(data.subarray(0, 256))
    .replace(/^\uFEFF/, "")
    .trimStart();
  return /^(?:<\?xml[^>]*>\s*)?<svg\b/i.test(prefix) ? "svg" : undefined;
}

function escapeTypstText(value: string): string {
  return value.replace(/([\\#$*_`\[\]@<>])/g, "\\$1");
}

function quoteTypst(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function formatPoints(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

async function assertDocumentCurrent(source: MarkdownExportSource): Promise<void> {
  if (!source.getCurrentVersion || source.documentVersion === undefined) {
    return;
  }
  const current = await source.getCurrentVersion();
  if (current !== source.documentVersion) {
    throw new ExportDocumentChangedError();
  }
}
