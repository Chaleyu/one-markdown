import { createHash } from "node:crypto";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import type Token from "markdown-it/lib/token.mjs";

import { ChapterLinks, type ChapterTargets } from "./chapter-links";
import { equationCaptions } from "../document/equations";
import { installTableBreaks } from "../document/table-break";
import { blankFrontMatterLines } from "../document/frontmatter";
import { renderWaveDrom } from "../renderers/wavedrom";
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

const MAX_MARKDOWN_BYTES = 10 * 1024 * 1024;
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
// Left/right inset plus stroke of a rendered <details> block.
const DETAILS_INSET_PT = 22;
const SUMMARY_PATTERN =
  /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/i;

interface FootnoteDefinition {
  readonly label: string;
  readonly tokens: readonly Token[];
}

export type InlineTrace=WeakMap<readonly Token[],{pieces:string[];table?:boolean}>;
interface BuilderContext {
  readonly inlineTrace?:InlineTrace;
  readonly source: MarkdownExportSource;
  readonly resources: ExportResourceProvider;
  readonly paper: ExportPaperTheme;
  readonly diagramRenderer: ExportDiagramRenderer;
  readonly mathRenderer: ExportMathRenderer;
  readonly parser: MarkdownIt;
  readonly equations: ReadonlyMap<Token, { id: string; number: number }>;
  readonly labelPrefix: string;
  readonly book?: ChapterLinks;
  readonly targets?: ChapterTargets;
  readonly figures: Map<string,string>;
  readonly equationIds: ReadonlySet<string>;
  readonly footnotes: Map<string, FootnoteDefinition>;
  readonly mathMacros?: MathMacroConfig;
  readonly maxAssetCount: number;
  readonly maxImageBytes: number;
  readonly maxTotalAssetBytes: number;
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

export type SourceBlock={chapter:number;line:number;start:number;end:number;tokens:readonly Token[];index:number;inlineTrace?:InlineTrace};
function lineCount(text: string, end = text.length) {
  let n=1;
  for(let i=text.indexOf("\n");i >= 0 && i < end;i=text.indexOf("\n",i+1))n++;
  return n;
}

export async function markdownToTypst(
  options: MarkdownToTypstOptions,
  locations?:SourceBlock[]
): Promise<MarkdownToTypstResult> {
  const { source } = options;
  const chapters = [source, ...options.chapters ?? []];
  const markdownBytes = chapters.reduce((sum, chapter) => sum + Buffer.byteLength(chapter.markdown), 0);
  const maxMarkdownBytes =
    options.limits?.maxMarkdownBytes ?? MAX_MARKDOWN_BYTES;
  if (markdownBytes > maxMarkdownBytes) {
    throw new MarkdownExportError(
      "markdown-too-large",
      `Markdown source exceeds the ${maxMarkdownBytes.toLocaleString()} byte limit.`
    );
  }

  for (const chapter of chapters) await assertDocumentCurrent(chapter);
  // Fail before parsing or starting the PDF worker when the setting is invalid.
  normalizeMathMacros(options.mathMacros);
  const markdown = new MarkdownIt({
    html: true,
    linkify: false,
    typographer: false
  })
    .use(installTableBreaks).use(footnote)
    .use(installTaskListPlugin)
    .use(installMarkdownMathPlugin);
  const diagramRenderer: ExportDiagramRenderer = options.diagramRenderer ??
    ((_language, text, settings) => renderWaveDrom(text, settings));
  const shared = {
    resources: options.resources,
    paper: resolvePaperTheme(options.paper),
    diagramRenderer,
    mathRenderer: options.mathRenderer ?? renderMarkdownMathSvg,
    parser: markdown,
    inlineTrace:locations?new WeakMap():undefined,
    mathMacros: options.mathMacros,
    maxAssetCount: options.limits?.maxAssetCount ?? MAX_ASSETS,
    maxImageBytes: options.limits?.maxImageBytes ?? MAX_IMAGE_BYTES,
    maxTotalAssetBytes:
      options.limits?.maxTotalAssetBytes ?? MAX_TOTAL_ASSET_BYTES,
    assets: [] as ExportVirtualAsset[],
    assetBytes: { value: 0 },
    diagramCounter: { value: 0 },
    mathCounter: { value: 0 }
  };
  const bodies: string[] = [];
  const maps:{body:number;blocks:SourceBlock[]}[]=[];
  const hash = createHash("sha256");
  const book = chapters.length > 1 ? new ChapterLinks() : undefined;
  // Build the index before rendering so forward links work as well as backlinks.
  const directory:string[]=[];
  let chapterNumber=0, fig=0, tab=0;
  const prepared = chapters.map((chapter, index) => {
    const prefix = book ? `chapter-${index + 1}-` : "";
    try {
      const tokens = markdown.parse(blankFrontMatterLines(chapter.markdown), {});
      const captions = [...equationCaptions(tokens).values()];
      const figures=new Map<string,string>();
      for(const [i,token] of tokens.entries()){
        if(token.level===0 && token.type==="heading_open" && token.tag==="h1"){
          chapterNumber++;fig=tab=0;
        }
        if(token.type!=="paragraph_open" || token.level!==0)continue;
        const m=/^<a id="(om-(fig|tab)-\d+)"><\/a> \*\*(Figure|Table|图|表) (\d+)\*\*$/.exec(tokens[i+1]?.content??"");
        if(!m)continue;
        const id=m[1]!;
        if(figures.has(id))throw new Error("Duplicate caption "+id);
        const n=m[2]==="fig"?++fig:++tab;
        const title=m[3]+" "+(shared.paper.chapterFigures && chapterNumber ? chapterNumber+"-"+n : m[4]);
        figures.set(id,title);
        directory.push("#link(<"+prefix+id+">)["+title+"]");
      }
      const targets = book?.add(chapter.documentUri, prefix, tokens, [...captions,...Array.from(figures.keys(),id=>({id}))]);
      return { chapter, tokens, captions, figures, prefix, targets };
    } catch (error) {
      if (book && error instanceof Error) error.message = `Chapter ${index + 1} (${chapter.documentUri}): ${error.message}`;
      throw error;
    }
  });
  for (const [index, { chapter, tokens, captions, figures, prefix, targets }] of prepared.entries()) {
    // Chapter-local parsers keep duplicate footnote names, anchors and relative
    // image paths independent. The entire volume shares one resource budget.
    if (chapters.length > 1) hash.update(JSON.stringify([chapter.documentUri, chapter.markdown.length]));
    hash.update(chapter.markdown);
    const equations = new Map<Token, { id: string; number: number }>();
    const equationIds = new Set<string>();
    for (const item of captions) {
      equations.set(item.token, item);
      equationIds.add(item.id);
    }
    const context: BuilderContext = {
      ...shared,
      source: chapter,
      labelPrefix: prefix, book, targets, figures,
      equations, equationIds,
      footnotes: collectFootnotes(tokens),
      imageCache: new Map()
    };
    try {
      const blocks:SourceBlock[]=[];
      const body = await renderBlocks(tokens, 0, tokens.length, context, {
        availableWidthPt: markdownMathPageContentWidthPt(context.paper)
      },locations?{chapter:index,blocks}:undefined);
      const previous=bodies.at(-1)??"";
      const reset=[];
      if(previous.includes("#set page(flipped: true)"))reset.push("flipped: false");
      if(previous.includes("#set page(columns: 2)"))reset.push("columns: 1");
      if(reset.length)bodies.push("#set page("+reset.join(", ")+")");
      maps.push({body:bodies.length,blocks});
      bodies.push(targets ? `#metadata(none) <${targets.start}>\n\n${body}` : body);
    } catch (error) {
      if (chapters.length === 1 || !(error instanceof Error)) throw error;
      error.message = `Chapter ${index + 1} (${chapter.documentUri}): ${error.message}`;
      throw error;
    }
  }
  for (const chapter of chapters) await assertDocumentCurrent(chapter);
  const separator="\n\n#pagebreak(weak: true)\n\n";
  const combined=bodies.join(separator);
  const typstSource = buildDocument(combined, shared.paper,directory);
  if(locations){
    let line=lineCount(typstSource, typstSource.length - combined.length - 1);
    const separatorBreaks = lineCount(separator) - 1;
    const starts=bodies.map(body=>{
      const start=line;
      line += lineCount(body) - 1 + separatorBreaks;
      return start;
    });
    for(const map of maps){
      const offset=starts[map.body]!+(book?2:0);
      for(const block of map.blocks)locations.push({...block,start:block.start+offset,end:block.end+offset});
    }
  }
  return {
    typstSource,
    assets: shared.assets,
    paper: shared.paper,
    documentVersion: source.documentVersion,
    sourceHash: hash.digest("hex")
  };
}

async function renderBlocks(
  tokens: readonly Token[],
  start: number,
  end: number,
  context: BuilderContext,
  layout: MarkdownLayout,
  trace?:{chapter:number;blocks:SourceBlock[]}
): Promise<string> {
  const blocks: string[] = [];
  let generated=0;
  let index = start;
  function append(value:string){
    if(!value)return;
    const text=value.trim();
    if(trace){
      const line=tokens[index]?.map?.[0];
      const end=generated+lineCount(text)-1;
      if(line!==undefined)trace.blocks.push({chapter:trace.chapter,line,start:generated,end,tokens,index,inlineTrace:context.inlineTrace});
      generated=end+2;
    }
    blocks.push(text);
  }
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
      const figureId=/^<a id="(om-(?:fig|tab)-\d+)"><\/a> \*\*(?:Figure|Table|图|表) \d+\*\*$/.exec(inline.content)?.[1];
      if(figureId && context.figures.has(figureId)){
        append("#block(sticky: true)[#strong["+context.figures.get(figureId)+"]] <"+context.labelPrefix+figureId+">");
        index+=3;
        continue;
      }
      const equation = context.equations.get(inline);
      if (equation) {
        append(`#strong[(${equation.number})] <${context.labelPrefix}${equation.id}>`);
        index += 3;
        continue;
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
      append(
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
      if (level === 1 && token.level === 0 && context.paper.breakBeforeH1 && blocks.length) {
        append("#pagebreak(weak: true)");
      }
      const label = token.level === 0 && line !== undefined ? context.targets?.headings.get(line) : undefined;
      const rendered = `${"=".repeat(level)} ${await renderInline(
        children,
        line,
        context,
        layout,
        false,
        mathArea ? `${mathArea}.width` : undefined
      )}${label ? ` <${label}>` : ""}`;
      append(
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
      append(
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
      append(`#quote(block: true)[\n${content.trim()}\n]`);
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
      append(await renderTable(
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
      append(await renderFence(token, context));
      index++;
      continue;
    }

    if (token.type === "code_block") {
      append(renderCodeBlock(token.content, "", context.paper));
      index++;
      continue;
    }

    if (token.type === "math_block") {
      append(await renderMathBlock(token, context, layout));
      index++;
      continue;
    }

    if (token.type === "hr") {
      append(
        `#line(length: 100%, stroke: 0.6pt + rgb(${quoteTypst(context.paper.border)}))`
      );
      index++;
      continue;
    }

    if (token.type === "html_block") {
      const columns=token.level===0&&/^<!-- columns: ([12]) -->$/.exec(token.content.trim());
      if(columns){
        append("#set page(columns: "+columns[1]+")");
        index++;continue;
      }
      if(token.level===0&&/^<!-- (landscape|portrait) -->$/.test(token.content.trim())){
        append("#set page(flipped: "+token.content.includes("landscape")+")");
        index++;continue;
      }
      if(token.level===0 && token.content.trim()==="<!-- pagebreak -->"){
        append("#pagebreak(weak: true)");
        index++;
        continue;
      }
      const details = await renderDetailsBlock(
        tokens,
        index,
        end,
        context,
        layout
      );
      if (details) {
        append(details.html);
        index = details.nextIndex;
        continue;
      }
      throw new UnsupportedMarkdownStructureError("raw HTML", line);
    }

    if (token.type === "html_inline") {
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
  let columnCount = 0;
  for (let i = start; i < end; i++) {
    const type = tokens[i]!.type;
    if (type === "thead_close") break;
    if (type === "th_open") columnCount++;
  }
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
  let failure = "";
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
      failure = "";
      cellAlignment = "left";
    } else if (token.type === "th_open" || token.type === "td_open") {
      cellAlignment =
        token.attrGet("style")?.match(/text-align:\s*(left|center|right)/i)?.[1] ??
        "left";
    } else if (token.type === "inline" && row) {
      const children = token.children ?? [];
      for (const child of children) assertSupportedTableText(child.content, rowLine);
      if (!failure) {
        const message = `PDF table cell${rowLine === undefined ? "" : ` at Markdown line ${rowLine + 1}`} cannot fit its column without overlap. Use fewer columns, a larger page, or move wide rich content outside the table.`;
        failure = quoteTypst(tableLayoutFailureMessage(message, rowLine));
      }
      const plain = children.every(child => ["text", "text_special", "entity", "softbreak"].includes(child.type));
      const code = children.length === 1 && children[0]?.type === "code_inline";
      const mathWidthExpression = !plain && !code && containsInlineMath(children)
        ? "mde-table-width"
        : undefined;
      const inline = plain || code ? "" : await renderInline(
        children,
        rowLine,
        context,
        cellLayout,
        false,
        mathWidthExpression
      );
      const cellText = plain || code
        ? (children.length === 1 && children[0]!.type !== "softbreak"
          ? children[0]!.content
          : children.map(child => child.type === "softbreak" ? " " : child.content).join(""))
        : "";
      const content = plain || code
        ? `#mde-table-wrap(${quoteTypst(cellText || " ")}, ${failure}${code ? ", code: true" : ""})`
        : `#mde-table-atom([${inline}], ${failure})`;
      if(plain||code)context.inlineTrace?.set(children,{pieces:[content],table:true});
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
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (columns < 1) {
    throw new MarkdownExportError(
      "invalid-table",
      "A Markdown table has no columns."
    );
  }
  const columnSpec = Array.from({ length: columns }, () => "1fr").join(", ");
  const cells = rows.map((values, index) => {
    const row = Array.from({ length: columns }, (_, column) => {
      const value = values[column];
      return `table.cell(align: ${value?.alignment ?? "left"})[${value?.content || " "}]`;
    });
    return index ? row.join(",\n") : `table.header(repeat: true, ${row.join(", ")})`;
  });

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

interface DetailsOpening {
  readonly openEnd: number;
  readonly summary?: {
    readonly source: string;
    readonly line: number | undefined;
  };
  readonly bodyStart: number;
  readonly bodyLine: number | undefined;
}

interface RenderedDetails {
  readonly html: string;
  readonly nextIndex: number;
}

async function renderDetailsBlock(
  tokens: readonly Token[],
  index: number,
  end: number,
  context: BuilderContext,
  layout: MarkdownLayout
): Promise<RenderedDetails | undefined> {
  const token = tokens[index];
  if (!token) {
    return undefined;
  }
  if (/^\s*<\/details\s*>\s*$/i.test(token.content)) {
    throw new MarkdownExportError(
      "unsupported-details",
      "A closing </details> tag has no matching <details> opening.",
      token.map?.[0]
    );
  }
  const opening = parseDetailsOpening(token.content, token.map?.[0]);
  if (!opening) {
    return undefined;
  }

  const line = token.map?.[0];
  const innerLayout = shrinkLayout(layout, DETAILS_INSET_PT);
  const summary = await renderDetailsSummary(opening.summary, context, innerLayout);
  const closeInContent = findMatchingDetailsClose(
    token.content,
    opening.openEnd
  );

  if (closeInContent !== undefined) {
    const closeTag = token.content
      .slice(closeInContent)
      .match(/^<\/details\s*>/i)?.[0] ?? "";
    if (token.content.slice(closeInContent + closeTag.length).trim()) {
      throw new MarkdownExportError(
        "unsupported-details",
        "A <details> block must end at its closing </details> tag.",
        line
      );
    }
    const body = await renderDetailsFragment(
      token.content.slice(opening.bodyStart, closeInContent),
      opening.bodyLine,
      context,
      innerLayout
    );
    return {
      html: wrapDetails(summary, body, context),
      nextIndex: index + 1
    };
  }

  const closeIndex = findDetailsClosingToken(tokens, index, end);
  if (closeIndex === undefined) {
    throw new MarkdownExportError(
      "unsupported-details",
      "A <details> block is not closed by a matching </details> tag.",
      line
    );
  }
  const closing = tokens[closeIndex];
  if (!closing || !/^\s*<\/details\s*>\s*$/i.test(closing.content)) {
    throw new MarkdownExportError(
      "unsupported-details",
      "A <details> block must end at its closing </details> tag.",
      closing?.map?.[0] ?? line
    );
  }

  const tail = token.content.slice(opening.bodyStart);
  const tailBody = tail.trim()
    ? await renderDetailsFragment(
        tail,
        opening.bodyLine,
        context,
        innerLayout
      )
    : "";
  const inner = await renderBlocks(
    tokens,
    index + 1,
    closeIndex,
    context,
    innerLayout
  );
  const body = [tailBody, inner].filter(Boolean).join("\n");
  return {
    html: wrapDetails(summary, body, context),
    nextIndex: closeIndex + 1
  };
}

function parseDetailsOpening(
  content: string,
  baseLine: number | undefined
): DetailsOpening | undefined {
  const opening = content.match(/^\s*<details\b[^>]*>/i);
  if (!opening) {
    return undefined;
  }
  const openEnd = opening[0].length;
  const rest = content.slice(openEnd);
  const summaryMatch = rest.match(SUMMARY_PATTERN);
  let summary: DetailsOpening["summary"];
  let bodyStart = openEnd;
  if (summaryMatch) {
    const source = summaryMatch[1] ?? "";
    if (source.trim()) {
      const summaryOffset =
        openEnd + summaryMatch[0].indexOf(source);
      summary = {
        source,
        line: lineAtOffset(content, summaryOffset, baseLine)
      };
    }
    bodyStart = openEnd + summaryMatch[0].length;
  }
  return {
    openEnd,
    summary,
    bodyStart,
    bodyLine: lineAtOffset(content, bodyStart, baseLine)
  };
}

function findMatchingDetailsClose(
  content: string,
  start: number
): number | undefined {
  let depth = 1;
  const pattern = /<details\b[^>]*>|<\/details\s*>/gi;
  pattern.lastIndex = start;
  for (let match = pattern.exec(content); match; match = pattern.exec(content)) {
    if (match[0].toLowerCase().startsWith("</")) {
      depth--;
    } else {
      depth++;
    }
    if (depth === 0) {
      return match.index;
    }
  }
  return undefined;
}

function findDetailsClosingToken(
  tokens: readonly Token[],
  start: number,
  end: number
): number | undefined {
  let depth = 1;
  for (let index = start + 1; index < end; index++) {
    const token = tokens[index];
    if (!token || token.type !== "html_block") {
      continue;
    }
    const pattern = /<details\b[^>]*>|<\/details\s*>/gi;
    for (let match = pattern.exec(token.content); match; match = pattern.exec(token.content)) {
      if (match[0].toLowerCase().startsWith("</")) {
        depth--;
      } else {
        depth++;
      }
      if (depth === 0) {
        return index;
      }
    }
  }
  return undefined;
}

async function renderDetailsSummary(
  summary: DetailsOpening["summary"],
  context: BuilderContext,
  layout: MarkdownLayout
): Promise<string> {
  if (!summary) {
    return "";
  }
  const inline = context.parser.parseInline(summary.source, {})[0];
  const rendered = await renderInline(
    sanitizeSummaryInline(inline?.children ?? [], summary.line),
    summary.line,
    context,
    layout,
    false
  );
  return rendered.trim()
    ? `#text(weight: "bold", fill: rgb(${quoteTypst(context.paper.accent)}))[${rendered}]`
    : "";
}

const SUMMARY_TAG = /^\s*<\s*(\/?)\s*(strong|b|em|i|code|span|br)\b[^>]*>\s*$/i;

function sanitizeSummaryInline(
  tokens: readonly Token[],
  line: number | undefined
): Token[] {
  const output: Array<Token | { readonly type: string; readonly content: string }> = [];
  const stack: string[] = [];
  let code: string[] | undefined;

  const fail = (message: string): never => {
    throw new MarkdownExportError(
      "unsupported-details",
      `A <summary> contains unsupported HTML: ${message}`,
      line
    );
  };

  for (const token of tokens) {
    if (code) {
      if (token.type === "html_inline") {
        const tag = token.content.match(SUMMARY_TAG);
        if (!tag || tag[2]?.toLowerCase() !== "code" || !tag[1]) {
          fail(`"${token.content.trim()}" inside <code>`);
        }
        output.push({
          type: "code_inline",
          content: code.join("")
        } as unknown as Token);
        code = undefined;
        stack.pop();
        continue;
      }
      if (!["text", "text_special", "entity"].includes(token.type)) {
        fail("nested inline tokens inside <code>");
      }
      code.push(token.content);
      continue;
    }

    if (token.type !== "html_inline") {
      output.push(token);
      continue;
    }
    const tag = token.content.match(SUMMARY_TAG);
    if (!tag) {
      fail(`"${token.content.trim()}"`);
    }
    const closing = Boolean(tag?.[1]);
    const name = (tag?.[2] ?? "").toLowerCase();
    if (name === "br") {
      if (!closing) {
        output.push({ type: "hardbreak", content: "" } as unknown as Token);
      }
      continue;
    }
    if (name === "span") {
      continue;
    }
    if (name === "code") {
      if (closing) {
        fail("a closing </code> without an opening tag");
      }
      code = [];
      stack.push("code");
      continue;
    }
    const normalized = name === "b" ? "strong" : name === "i" ? "em" : name;
    if (closing) {
      if (stack.at(-1) !== normalized) {
        fail(`unexpected closing </${name}>`);
      }
      stack.pop();
      output.push({ type: `${normalized}_close`, content: "" } as unknown as Token);
    } else {
      stack.push(normalized);
      output.push({ type: `${normalized}_open`, content: "" } as unknown as Token);
    }
  }

  if (code) {
    fail("an unclosed <code> tag");
  }
  if (stack.length) {
    fail(`an unclosed <${stack.at(-1)}> tag`);
  }
  return output as Token[];
}

async function renderDetailsFragment(
  source: string,
  lineOffset: number | undefined,
  context: BuilderContext,
  layout: MarkdownLayout
): Promise<string> {
  if (!source.trim()) {
    return "";
  }
  const tokens = context.parser.parse(source, {});
  shiftTokenLines(tokens, lineOffset);
  for (const [label, definition] of collectFootnotes(tokens)) {
    if (!context.footnotes.has(label)) {
      context.footnotes.set(label, definition);
    }
  }
  return renderBlocks(tokens, 0, tokens.length, context, layout);
}

function wrapDetails(
  summary: string,
  body: string,
  context: BuilderContext
): string {
  if (!summary && !body.trim()) {
    return "";
  }
  const pieces: string[] = [];
  if (summary) {
    pieces.push(summary);
  }
  if (summary && body.trim()) {
    pieces.push("#v(4pt)");
  }
  if (body.trim()) {
    pieces.push(body.trim());
  }
  return `#block(width: 100%, breakable: true, fill: rgb(${quoteTypst(context.paper.surface)}), stroke: (left: 2pt + rgb(${quoteTypst(context.paper.accent)})), inset: (left: 10pt, right: 8pt, y: 6pt), radius: 2pt)[\n${pieces.join("\n")}\n]`;
}

function shiftTokenLines(
  tokens: readonly Token[],
  offset: number | undefined
): void {
  if (offset === undefined) {
    return;
  }
  for (const token of tokens) {
    if (token.map) {
      token.map = [token.map[0] + offset, token.map[1] + offset];
    }
    if (token.children) {
      shiftTokenLines(token.children, offset);
    }
  }
}

function lineAtOffset(
  content: string,
  offset: number,
  baseLine: number | undefined
): number | undefined {
  if (baseLine === undefined) {
    return undefined;
  }
  return baseLine + lineCount(content, offset) - 1;
}

async function renderFence(
  token: Token,
  context: BuilderContext
): Promise<string> {
  const language = token.info.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? "";
  if (language === "wavedrom") {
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
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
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
        const fragment = href.startsWith("#") ? href.slice(1) : undefined;
        const figure = fragment && context.figures.get(fragment);
        const target = context.book?.resolve(context.source.documentUri, href) ??
          (fragment && (figure || context.equationIds.has(fragment)) ? context.labelPrefix + fragment : undefined);
        if (figure) {
          const label = tokens[i + 1];
          if (label?.type === "text" && /^(Figure|Table|图|表) \d+$/.test(label.content) &&
              tokens[i + 2]?.type === "link_close") label.content = figure;
        }
        const destination = target ? `<${target}>` : quoteTypst(validateLink(href));
        output.push(`#link(${destination})[`);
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
  context.inlineTrace?.set(tokens,{pieces:output});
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

function buildDocument(body: string, paper: ExportPaperTheme,directory:string[]): string {
  const color = (value: string): string => `rgb(${quoteTypst(value)})`;
  const documentOptions = documentOptionsFor(paper);
  return [
    ...(documentOptions.length
      ? [`#set document(${documentOptions.join(", ")})`]
      : []),
    `#set page(${pageOptions(paper)})`,
    `#set text(font: ${quoteTypst(paper.bodyFontFamily)}, size: ${paper.fontSizePt}pt, fill: ${color(paper.foreground)}${typstLanguageOptions(paper.language)})`,
    `#show math.equation: set text(font: ${quoteTypst(paper.mathFontFamily)})`,
    `#set par(justify: true, leading: 0.72em)`,
    paper.numberHeadings ? '#set heading(numbering: "1.1")' : "#set heading(numbering: none)",
    `#show heading: set text(fill: ${color(paper.heading)})`,
    `#show heading.where(level: 1): set text(size: ${paper.fontSizePt + 11}pt)`,
    `#show heading.where(level: 2): set text(size: ${paper.fontSizePt + 7}pt)`,
    `#show heading.where(level: 3): set text(size: ${paper.fontSizePt + 4}pt)`,
    ...outlineDepthRules(paper),
    `#set strong(delta: 120)`,
    `#show link: set text(fill: ${color(paper.accent)})`,
    `#set quote(block: true)`,
    `#set list(marker: [•])`,
    `#set table(inset: 5pt, stroke: 0.5pt + ${color(paper.border)}, fill: (column, row) => if row == 0 { rgb(${quoteTypst(paper.tableHeader)}) } else if calc.odd(row) { rgb(${quoteTypst(paper.surface)}) } else { none })`,
    `#set figure.caption(separator: [. ])`,
    ...(body.includes("#mde-task-checkbox(checked:")
      ? taskListDefinitions(paper)
      : []),
    ...(paper.cover ? [
      ...(paper.plainCover?["#page(header: none, footer: none, numbering: none)["]:[]),
      `#align(center + horizon)[#text(size: 26pt, weight: "bold", ${quoteTypst(paper.title || "Markdown")})`,
      ...(paper.subtitle ? ["#v(0.6em) #text(size: 17pt, " + quoteTypst(paper.subtitle) + ")"] : []),
      `#v(1em) #text(size: 14pt, ${quoteTypst(paper.author)})]`,
      ...(paper.plainCover?["]","#counter(page).update(1)"]:["#pagebreak(weak: true)"])
    ] : []),
    ...(paper.contents ? [`#outline(depth: ${paper.outlineDepth})`, "#pagebreak(weak: true)"] : []),
    ...(paper.figureList && directory.length ? [
      paper.language.startsWith("zh") ? "#strong[图表目录]" : "#strong[Figures and tables]",
      directory.join("\n\n"),"#pagebreak(weak: true)"] : []),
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

function documentOptionsFor(paper: ExportPaperTheme): string[] {
  const options: string[] = [];
  const title = paper.title.trim();
  const author = paper.author.trim();
  if (title) {
    options.push(`title: ${quoteTypst(title)}`);
  }
  if (author) {
    options.push(`author: ${quoteTypst(author)}`);
  }
  const keywords = paper.keywords
    .split(",")
    .map(keyword => keyword.trim())
    .filter(Boolean);
  if (keywords.length) {
    options.push(
      `keywords: (${keywords.map(keyword => quoteTypst(keyword)).join(", ")})`
    );
  }
  return options;
}

function typstLanguageOptions(language: string): string {
  if (!language) {
    return "";
  }
  const [code, region] = language.split("-");
  return `, lang: ${quoteTypst(code ?? "")}${
    region ? `, region: ${quoteTypst(region)}` : ""
  }`;
}

function typstMultilineText(value: string): string {
  return value
    .split("\n")
    .map(line => escapeTypstText(line))
    .join(" #linebreak() ");
}

function pageNumberExpression(
  format: ExportPaperTheme["pageNumberFormat"]
): string {
  switch (format) {
    case "page":
      return "Page #counter(page).display()";
    case "page-of-total":
      return "Page #counter(page).display() of #counter(page).final().first()";
    default:
      return "#counter(page).display()";
  }
}

function outlineDepthRules(paper: ExportPaperTheme): string[] {
  const rules: string[] = [];
  for (let level = paper.outlineDepth + 1; level <= 6; level += 1) {
    rules.push(
      `#show heading.where(level: ${level}): set heading(bookmarked: false)`
    );
  }
  return rules;
}

function pageOptions(paper: ExportPaperTheme): string {
  const options = [
    `paper: ${quoteTypst(paper.pageSize)}`,
    `margin: ${paper.margin}`,
    `fill: rgb(${quoteTypst(paper.background)})`
  ];
  if (paper.watermark) {
    options.push('background: rotate(-32deg, text(size: 40pt, fill: rgb("#88888835"), ' + quoteTypst(paper.watermark) + '))');
  }
  const expand = (text: string) => text.trim().replace(/\{(title|author)\}/g,
    (_, key) => key === "title" ? paper.title : paper.author);
  function running(text:string){
    const [odd,even]=text.split("{even}",2).map(s=>typstMultilineText(expand(s)));
    return even===undefined?odd:"#context if calc.odd(counter(page).get().first()) ["+odd+"] else ["+even+"]";
  }
  const header = running(paper.header);
  const footer = running(paper.footer);
  const pageNumber = paper.pageNumbers
    ? pageNumberExpression(paper.pageNumberFormat)
    : "";
  if (
    paper.pageNumbers &&
    !footer &&
    paper.pageNumberFormat === "number"
  ) {
    options.push('numbering: "1"');
  }
  if (header) {
    options.push(
      `header: align(${paper.headerAlign})[#text(size: ${formatPoints(paper.headerFontSizePt)}pt, fill: rgb(${quoteTypst(paper.muted)}))[${header}]]`
    );
    if (paper.headerAscentPt > 0) {
      options.push(
        `header-ascent: ${formatPoints(paper.headerAscentPt)}pt`
      );
    }
  }
  if (footer || pageNumber) {
    const footerContent = [
      footer || "",
      pageNumber ? `${footer ? " #h(0.6em) " : ""}${pageNumber}` : ""
    ].join("");
    options.push(
      `footer: ${paper.pageNumbers ? "context " : ""}align(${paper.footerAlign})[#text(size: ${formatPoints(paper.footerFontSizePt)}pt, fill: rgb(${quoteTypst(paper.muted)}))[${footerContent}]]`
    );
    if (paper.footerDescentPt > 0) {
      options.push(
        `footer-descent: ${formatPoints(paper.footerDescentPt)}pt`
      );
    }
  }
  return options.join(", ");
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
): Map<string, FootnoteDefinition> {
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

export function escapeTypstText(value: string): string {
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
