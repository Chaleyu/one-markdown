import { editWaveForm } from "./extension/wave-form";
import { checkExportTarget } from "./document/local-files";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import type MarkdownIt from "markdown-it";
import * as vscode from "vscode";

import type {
  ExportPaperTheme,
  MathMacroConfig,
  PdfExportResult
} from "./export";
import { formatMarkdownTables } from "./document/table-formatter";
import { ImageInsertionError } from "./document/image-insertion";
import { insertFootnote } from "./document/footnotes";
import { createOrUpdateToc } from "./document/toc";
import type {
  TypstMathConversionResult
} from "./document/typst-converter";
import type {
  DiagramLanguage,
  DiagramRenderOptions,
  DiagramRenderResult
} from "./renderers/diagram-renderer";
import type { MarkdownlintService } from "./extension/markdownlint-service";
import { ListEditingHost } from "./extension/list-editing-host";
import { MarkdownEditingHost } from "./extension/markdown-editing-service";
import { chooseChapters } from "./extension/chapters";
import { editEquations } from "./extension/equations";
import { registerSpreadsheet } from "./extension/spreadsheet";
import { registerWaveInput } from "./extension/wave-input";
import { registerWritingTools } from "./extension/writing-tools";
import { exportHtml } from "./extension/html-export";
import { ImageService } from "./extension/image-service";
import { FootnoteNavigationHost } from "./extension/footnote-navigation-service";
import { TableEditingHost } from "./extension/table-editing-host";
import { TocCodeLensProvider } from "./extension/toc-code-lens";
import {
  convertSelectedTypstFormula,
  pasteTypstAsLatex
} from "./extension/typst-formula-service";
import { resolveMarkdownCommandUri } from "./extension/tab-document";
import {
  PdfExportService,
  type PdfExportProgress
} from "./extension/pdf-export-service";
import { applyDocumentEdits } from "./extension/workspace-edit";
import type { FormattingService } from "./extension/formatting-service";
import type { ExportHost } from "./integration/export-host";
import { TypstInputHost } from "./integration/typst-input-host";
import type { DiagramFence } from "./extension/lazy-diagram-runtime";
import {
  installLazyDiagramPreviewPlugin
} from "./extension/lazy-diagram-preview-plugin";
import { installPreviewThemePlugin } from "./renderers/preview-theme";
import {
  isMarkdownThemeName,
  MARKDOWN_THEME_OPTIONS,
  MARKDOWN_THEMES,
  normalizeThemeOverrides,
  parseCustomThemeCollection,
  previewThemeSelection,
  themePaper,
  type CustomMarkdownTheme,
  type MarkdownColorScheme,
  type MarkdownThemeName,
  type MarkdownThemeOverrides
} from "./theme/markdown-themes";
import { LazyMarkdownlintHost } from "./extension/lazy-markdownlint-host";
import type { TypstMathConverter } from "./integration/typst-formula-edit";

interface MdeExtensionApi {
  extendMarkdownIt(markdown: MarkdownIt): MarkdownIt;
}

interface DiagramRuntimeModule {
  collectDiagramFences(source: string): DiagramFence[];
  renderDiagram(
    language: DiagramLanguage,
    source: string,
    options: DiagramRenderOptions
  ): DiagramRenderResult;
}

let markdownlintHost: LazyMarkdownlintHost | undefined;
let exportHost: ExportHost | undefined;
let exportHostContext: vscode.ExtensionContext | undefined;
let formattingService: FormattingService | undefined;
let formattingServiceContext: vscode.ExtensionContext | undefined;
let diagramRuntime: DiagramRuntimeModule | undefined;
let diagramRuntimeContext: vscode.ExtensionContext | undefined;
let typstConverter: TypstMathConverter | undefined;
let typstConverterContext: vscode.ExtensionContext | undefined;
let themeFolderWatcher: vscode.FileSystemWatcher | undefined;
let themeFolderReloadTimer: ReturnType<typeof setTimeout> | undefined;
let themeFolderReloading = false;
let customThemeCache: {
  readonly file: string;
  readonly mtimeMs: number;
  readonly name: string;
  readonly theme?: CustomMarkdownTheme;
  readonly error?: string;
} | undefined;
const imageService = new ImageService();
const pdfExportService = new PdfExportService({
  resolveDocument: resolveMarkdownDocument,
  chooseDestination: choosePdfDestination,
  runWithProgress: runPdfExportProgress,
  exportPdf: exportPdfWithHost,
  writeFile: async (destination, data) => {
    if (destination.scheme === "file") await checkExportTarget(destination.fsPath, "pdf");
    await vscode.workspace.fs.writeFile(destination, data);
  },
  showInformationMessage: message => {
    void vscode.window.showInformationMessage(message);
  },
  showFailure: async (document, error) => {
    await showExportFailure(document, "PDF export", error);
  }
});

import { chineseHints } from "./extension/chinese-hints";
import { activeLayout,layouts } from "./extension/profile";
import { previewPdf } from "./extension/pdf-preview";
import { registerExplorer } from "./extension/explorer";

export function activate(context: vscode.ExtensionContext): MdeExtensionApi {
  const runResourceCommand: typeof import("./extension/resource-commands").runResourceCommand =
    (document, action) => {
      const modulePath = vscode.Uri.joinPath(context.extensionUri, "out", "resource-commands.cjs").fsPath;
      const resources = require(modulePath) as typeof import("./extension/resource-commands");
      return resources.runResourceCommand(document, action);
    };
  exportHostContext = context;
  markdownlintHost = new LazyMarkdownlintHost(
    () => getMarkdownlintService(context)
  );

  context.subscriptions.push(
    markdownlintHost,
    registerExplorer(context),
    chineseHints(),
    registerWaveInput(context),
    vscode.commands.registerCommand("mde.wavedrom.editForm", () => editWaveForm(context)),
    registerWritingTools(context,()=>exportSource(context)),
    vscode.commands.registerCommand("mde.exportProfiles",()=>layouts(context.workspaceState,exportPaperOverrides)),
    vscode.commands.registerCommand("mde.exportPreview", async () => {
      const document = await resolveMarkdownDocument(undefined);
      if(!document)return;
      const version=document.version;
      try {
        const result=await runPdfExportProgress(async (_,token)=>{
          const exported=await exportPdfWithHost(document,token);
          if(token.isCancellationRequested) return;
          return exported;
        });
        if(result && !document.isClosed && document.version===version) previewPdf(context,result.pdf,document,async token=>(await exportPdfWithHost(document,token)).pdf);
      } catch(error) {
        if(!(error instanceof vscode.CancellationError)) await showExportFailure(document,"PDF preview",error);
      }
    }),
    registerSpreadsheet(),
    vscode.commands.registerCommand("mde.exportBook", async () => {
      try {
        const chapters = await chooseChapters(context.workspaceState);
        if (chapters?.length) await pdfExportService.run(chapters[0]!.uri, chapters.slice(1));
      } catch (error) {
        void vscode.window.showErrorMessage("Combined PDF: " + (error instanceof Error ? error.message : String(error)));
      }
    }),
    vscode.commands.registerCommand("mde.equations.number", () => editEquations(false)),
    vscode.commands.registerCommand("mde.equations.reference", (id?: unknown) => editEquations(true, id)),
    vscode.commands.registerCommand("mde.exportHtml", async (argument?: unknown) => {
      const document = await resolveMarkdownDocument(argument);
      if (document) await exportHtml(context, document, () => ({
        paper: exportPaperOverrides(), macros: exportMathMacros(document)
      }));
    }),
    vscode.commands.registerCommand("mde.workspace.headings", async () => {
      const document = await resolveMarkdownDocument(undefined);
      if (document) await runResourceCommand(document, "headings");
    }),
    vscode.commands.registerCommand("mde.workspace.backlinks", async () => {
      const document = await resolveMarkdownDocument(undefined);
      if (document) await runResourceCommand(document, "backlinks");
    }),
    vscode.commands.registerCommand("mde.workspace.rename", async () => {
      const document = await resolveMarkdownDocument(undefined);
      if (document) await runResourceCommand(document, "rename");
    }),
    vscode.commands.registerCommand("mde.images.rename", async () => {
      const document = await resolveMarkdownDocument(undefined);
      if (document) await runResourceCommand(document, "renameImage");
    }),
    vscode.commands.registerCommand("mde.links.check", async (argument?: unknown) => {
      const document = await resolveMarkdownDocument(argument);
      if (document) await runResourceCommand(document, "links");
    }),
    vscode.commands.registerCommand("mde.images.batchName", async () => {
      const document = await resolveMarkdownDocument(undefined);
      if (document) await runResourceCommand(document, "batch");
    }),
    vscode.commands.registerCommand("mde.images.organize", async (argument?: unknown) => {
      const document = await resolveMarkdownDocument(argument);
      if (document) await runResourceCommand(document, "organize");
    }),
    vscode.commands.registerCommand("mde.images.review", async (argument?: unknown) => {
      const document = await resolveMarkdownDocument(argument);
      if (document) await runResourceCommand(document, "images");
    }),
    new ListEditingHost(),
    new MarkdownEditingHost(),
    new FootnoteNavigationHost(),
    new TableEditingHost(),
    new TocCodeLensProvider(),
    new TypstInputHost(() => getTypstConverter(context)),
    new vscode.Disposable(() => {
      void exportHost?.dispose();
      exportHost = undefined;
    }),
    vscode.commands.registerCommand(
      "mde.exportPdf",
      async (argument?: unknown) => {
        await exportPdf(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.theme.select",
      async () => {
        await selectMarkdownTheme();
      }
    ),
    vscode.commands.registerCommand(
      "mde.theme.import",
      async () => {
        await importCustomTheme();
      }
    ),
    vscode.commands.registerCommand(
      "mde.theme.export",
      async () => {
        await exportMarkdownTheme();
      }
    ),
    vscode.commands.registerCommand(
      "mde.theme.importFolder",
      async () => {
        await importCustomThemeFolder(context);
      }
    ),
    vscode.commands.registerCommand(
      "mde.theme.reloadFolder",
      async () => {
        await reloadCustomThemeFolder(context);
      }
    ),
    vscode.commands.registerCommand(
      "mde.formatDocument",
      async (argument?: unknown) => {
        await formatMarkdownDocument(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.insertImage",
      async (argument?: unknown) => {
        await insertImageFromPicker(argument, imageService);
      }
    ),
    vscode.commands.registerCommand(
      "mde.exportDiagramSvg",
      async (argument?: unknown) => {
        await exportDiagramSvg(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.formatTable",
      async (argument?: unknown) => {
        await formatTables(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.toc.createOrUpdate",
      async (argument?: unknown) => {
        await createOrUpdateTableOfContents(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.footnote.insert",
      async (argument?: unknown) => {
        await insertFootnoteAtCursor(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.fixMarkdownlintSafe",
      async (argument?: unknown) => {
        await fixMarkdownlintSafely(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.lintMarkdown",
      async (argument?: unknown) => {
        await lintMarkdown(argument);
      }
    ),
    vscode.commands.registerCommand(
      "mde.typst.convertSelection",
      async (argument?: unknown) => {
        await convertSelectedTypstFormula(
          argument,
          source => getTypstConverter(context)(source)
        );
      }
    ),
    vscode.commands.registerCommand(
      "mde.typst.pasteAsLatex",
      async (argument?: unknown) => {
        await pasteTypstAsLatex(
          argument,
          source => getTypstConverter(context)(source)
        );
      }
    ),
    vscode.languages.registerDocumentFormattingEditProvider(
      { language: "markdown" },
      new LazyMarkdownFormattingProvider(context)
    ),
    vscode.languages.registerDocumentRangeFormattingEditProvider(
      { language: "markdown" },
      new LazyMarkdownRangeFormattingProvider(context)
    )
  );

  return {
    extendMarkdownIt(markdown: MarkdownIt): MarkdownIt {
      return installPreviewThemePlugin(
        installLazyDiagramPreviewPlugin(
          markdown,
          () => getDiagramRuntime(context)
        ),
        () => previewThemeSelection(
          currentMarkdownThemeName(),
          currentThemeOverrides(),
          currentCustomTheme()
        )
      );
    }
  };
}

export function deactivate(): void {
  themeFolderWatcher?.dispose();
  themeFolderWatcher = undefined;
  if (themeFolderReloadTimer) {
    clearTimeout(themeFolderReloadTimer);
    themeFolderReloadTimer = undefined;
  }
  markdownlintHost = undefined;
  exportHostContext = undefined;
  formattingServiceContext = undefined;
  formattingService = undefined;
  diagramRuntimeContext = undefined;
  diagramRuntime = undefined;
  typstConverterContext = undefined;
  typstConverter = undefined;
}

function getMarkdownlintService(
  context: vscode.ExtensionContext
): MarkdownlintService {
  const modulePath = vscode.Uri.joinPath(
    context.extensionUri,
    "out",
    "markdownlint-service.cjs"
  ).fsPath;
  const loaded = require(modulePath) as {
    readonly MarkdownlintService: new () => MarkdownlintService;
  };
  return new loaded.MarkdownlintService();
}

function getDiagramRuntime(
  context: vscode.ExtensionContext
): DiagramRuntimeModule {
  if (diagramRuntimeContext !== context) {
    diagramRuntimeContext = context;
    diagramRuntime = undefined;
  }
  if (!diagramRuntime) {
    const modulePath = vscode.Uri.joinPath(
      context.extensionUri,
      "out",
      "diagram-runtime.cjs"
    ).fsPath;
    diagramRuntime = require(modulePath) as DiagramRuntimeModule;
  }
  return diagramRuntime;
}

function getTypstConverter(
  context: vscode.ExtensionContext
): TypstMathConverter {
  if (typstConverterContext !== context) {
    typstConverterContext = context;
    typstConverter = undefined;
  }
  if (!typstConverter) {
    const modulePath = vscode.Uri.joinPath(
      context.extensionUri,
      "out",
      "typst-converter.cjs"
    ).fsPath;
    const loaded = require(modulePath) as {
      readonly convertTypstMath: (
        input: string
      ) => TypstMathConversionResult;
    };
    typstConverter = loaded.convertTypstMath;
  }
  return typstConverter;
}

function getExportHost(context: vscode.ExtensionContext): ExportHost {
  if (exportHostContext !== context) {
    exportHostContext = context;
    exportHost = undefined;
  }
  if (!exportHost) {
    const modulePath = vscode.Uri.joinPath(
      context.extensionUri,
      "out",
      "export-host.cjs"
    ).fsPath;
    const loaded = require(modulePath) as {
      readonly ExportHost: new (
        context: vscode.ExtensionContext,
        onTypstState?: (state: string) => void
      ) => ExportHost;
    };
    exportHost = new loaded.ExportHost(context, state => {
      if (state === "loading") {
        void vscode.window.setStatusBarMessage(
          vscode.l10n.t("$(sync~spin) one-markdown: preparing offline PDF engine"),
          5_000
        );
      }
    });
  }
  return exportHost;
}

class LazyMarkdownRangeFormattingProvider
implements vscode.DocumentRangeFormattingEditProvider {
  readonly #context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.#context = context;
  }

  async provideDocumentRangeFormattingEdits(
    document: vscode.TextDocument,
    range: vscode.Range,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]> {
    return getFormattingService(this.#context)
      .provideDocumentRangeFormattingEdits(
        document,
        range,
        options,
        token
      );
  }
}

class LazyMarkdownFormattingProvider
implements vscode.DocumentFormattingEditProvider {
  readonly #context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.#context = context;
  }

  async provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): Promise<vscode.TextEdit[]> {
    return getFormattingService(this.#context)
      .provideDocumentFormattingEdits(document, options, token);
  }
}

function getFormattingService(
  context: vscode.ExtensionContext
): FormattingService {
  if (formattingServiceContext !== context) {
    formattingServiceContext = context;
    formattingService = undefined;
  }
  if (!formattingService) {
    const modulePath = vscode.Uri.joinPath(
      context.extensionUri,
      "out",
      "formatting-service.cjs"
    ).fsPath;
    const loaded = require(modulePath) as {
      readonly createMarkdownFormattingService: () => FormattingService;
    };
    formattingService = loaded.createMarkdownFormattingService();
  }
  return formattingService;
}

async function formatMarkdownDocument(argument?: unknown): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }
  const context = exportHostContext ?? currentContext();
  try {
    const applied = await getFormattingService(context)
      .formatDocument(document);
    void vscode.window.showInformationMessage(
      applied
        ? vscode.l10n.t("one-markdown: formatted the document.")
        : vscode.l10n.t("one-markdown: the document already matches the selected formatting or changed during formatting.")
    );
  } catch (error) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: formatting failed. {0}", error instanceof Error ? error.message : String(error))
    );
  }
}

async function insertImageFromPicker(
  argument: unknown,
  service: ImageService
): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }

  try {
    const result = await vscode.window.withProgress({
      location: vscode.ProgressLocation.Notification,
      title: vscode.l10n.t("one-markdown: inserting image"),
      cancellable: true
    }, async (_progress, token) =>
      service.insertFromPicker(document, {}, token)
    );
    if (result.status === "cancelled") {
      return;
    }
    if (result.status === "document-changed") {
      void vscode.window.showWarningMessage(
        vscode.l10n.t("one-markdown: the document changed while inserting the image; no reference was added.")
      );
      return;
    }
    if (result.status === "target-changed") {
      void vscode.window.showWarningMessage(
        vscode.l10n.t("one-markdown: the source editor selection changed while inserting the image; no reference was added.")
      );
      return;
    }
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: inserted {0} image(s).", result.assets.length)
    );
  } catch (error) {
    if (
      error instanceof ImageInsertionError &&
      error.code === "CURSOR_UNAVAILABLE"
    ) {
      const useNative = "Insert Image from Workspace";
      const choice = await vscode.window.showWarningMessage(
        vscode.l10n.t("one-markdown: explicit insertion requires an active source Markdown cursor. Use VS Code's workspace image command for the visual editor."),
        useNative
      );
      if (choice === useNative) {
        await vscode.commands.executeCommand(
          "markdown.editor.insertImageFromWorkspace"
        );
      }
      return;
    }
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: image insertion failed. {0}", error instanceof Error ? error.message : String(error))
    );
  }
}

async function exportPdf(argument?: unknown): Promise<void> {
  await pdfExportService.run(argument);
}

async function choosePdfDestination(
  document: vscode.TextDocument,
  combined = false
): Promise<vscode.Uri | undefined> {
  const defaultUri = document.uri.scheme === "file"
    ? vscode.Uri.joinPath(
        document.uri,
        "..",
        `${baseName(document.uri.path)}${combined ? "-combined" : ""}.pdf`
      )
    : undefined;
  return vscode.window.showSaveDialog({
    title: vscode.l10n.t("Export Markdown as PDF"),
    defaultUri,
    filters: { PDF: ["pdf"] },
    saveLabel: vscode.l10n.t("Export PDF")
  });
}

async function runPdfExportProgress<T>(
  task: (
    progress: PdfExportProgress,
    token: vscode.CancellationToken
  ) => Promise<T>
): Promise<T> {
  return vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: vscode.l10n.t("one-markdown: exporting Markdown to PDF"),
    cancellable: true
  }, task);
}

function exportPdfWithHost(
  document: vscode.TextDocument,
  token: vscode.CancellationToken,
  chapters?: readonly vscode.TextDocument[]
): Promise<PdfExportResult> {
  const host = getExportHost(exportHostContext ?? currentContext());
  return host.exportPdf(
    document,
    {...exportPaperOverrides(),...activeLayout(exportHostContext?.workspaceState)},
    {
      token,
      chapters,
      pdfOnly: true,
      mathMacros: exportMathMacros(document)
    }
  );
}

async function exportDiagramSvg(argument?: unknown): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }
  const diagram = getDiagramRuntime(exportHostContext ?? currentContext());
  const diagrams = diagram.collectDiagramFences(document.getText());
  if (!diagrams.length) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: no Mermaid or WaveDrom fences were found.")
    );
    return;
  }

  const sourceEditor = vscode.window.visibleTextEditors.find(editor =>
    editor.document.uri.toString() === document.uri.toString()
  );
  const selectedLine = sourceEditor?.selection.active.line;
  let selected = diagrams.find(diagram =>
    selectedLine !== undefined &&
    selectedLine >= diagram.startLine &&
    selectedLine < diagram.endLine
  );
  if (!selected && diagrams.length === 1) {
    selected = diagrams[0];
  }
  if (!selected) {
    const choice = await vscode.window.showQuickPick(
      diagrams.map(diagram => ({
        label: `${diagram.language === "mermaid" ? "Pele Mermaid" : "WaveDrom"} at line ${diagram.startLine + 1}`,
        description: diagram.source.trim().split(/\r?\n/, 1)[0],
        diagram
      })),
      { placeHolder: vscode.l10n.t("Select the diagram to export as SVG") }
    );
    selected = choice?.diagram;
  }
  if (!selected) {
    return;
  }

  const rendered = diagram.renderDiagram(selected.language, selected.source, {
    idPrefix: `export-${selected.language}-${selected.startLine + 1}`,
    ordinal: selected.startLine + 1,
    theme: "light"
  });
  if (!rendered.ok) {
    await showExportFailure(document, "SVG export", new Error(rendered.message));
    return;
  }

  const defaultUri = document.uri.scheme === "file"
    ? vscode.Uri.joinPath(
        document.uri,
        "..",
        `${baseName(document.uri.path)}-${selected.language}-${selected.startLine + 1}.svg`
      )
    : undefined;
  const destination = await vscode.window.showSaveDialog({
    title: vscode.l10n.t("Export Diagram as SVG"),
    defaultUri,
    filters: { SVG: ["svg"] },
    saveLabel: vscode.l10n.t("Export SVG")
  });
  if (!destination) {
    return;
  }
  await vscode.workspace.fs.writeFile(
    destination,
    new TextEncoder().encode(rendered.svg)
  );
  void vscode.window.showInformationMessage(
    vscode.l10n.t("one-markdown: exported {0} SVG.", selected.language)
  );
}

import { snapshotMacros } from "./document/macro-settings";

function exportMathMacros(
  document: vscode.TextDocument
): MathMacroConfig {
  return snapshotMacros(vscode.workspace
    .getConfiguration("markdown", document.uri)
    .get<MathMacroConfig>("math.macros", {}));
}

function currentMarkdownThemeName(): MarkdownThemeName {
  const value = vscode.workspace
    .getConfiguration("oneMarkdown")
    .get<unknown>("theme", "auto");
  return isMarkdownThemeName(value) ? value : "auto";
}

function resolveCustomThemeFile(): string | undefined {
  const value = vscode.workspace
    .getConfiguration("oneMarkdown")
    .get<string>("customThemePath", "")
    .trim();
  if (!value) {
    return undefined;
  }
  if (path.isAbsolute(value)) {
    return value;
  }
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  return workspace ? path.join(workspace, value) : value;
}

function readCustomTheme(): {
  readonly theme?: CustomMarkdownTheme;
  readonly error?: string;
} {
  const file = resolveCustomThemeFile();
  if (!file) {
    return { error: "oneMarkdown.customThemePath is not set." };
  }
  const name = vscode.workspace
    .getConfiguration("oneMarkdown")
    .get<string>("customThemeName", "")
    .trim();
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch (error) {
    return {
      error: `Could not read custom theme: ${
        error instanceof Error ? error.message : String(error)
      }`
    };
  }
  if (
    customThemeCache?.file === file &&
    customThemeCache.mtimeMs === mtimeMs &&
    customThemeCache.name === name
  ) {
    return customThemeCache;
  }
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    const themes = parseCustomThemeCollection(raw);
    const theme = name
      ? themes.find(candidate => candidate.label === name)
      : themes[0];
    if (!theme) {
      throw new Error(
        `The custom theme collection has no theme named "${name}".`
      );
    }
    customThemeCache = { file, mtimeMs, name, theme };
    return customThemeCache;
  } catch (error) {
    customThemeCache = {
      file,
      mtimeMs,
      name,
      error: error instanceof Error ? error.message : String(error)
    };
    return customThemeCache;
  }
}

function currentCustomTheme(): CustomMarkdownTheme | undefined {
  return readCustomTheme().theme;
}

async function updateThemeConfiguration(
  key: string,
  value: unknown
): Promise<void> {
  const target = vscode.workspace.workspaceFolders?.length
    ? vscode.ConfigurationTarget.Workspace
    : vscode.ConfigurationTarget.Global;
  await vscode.workspace
    .getConfiguration("oneMarkdown")
    .update(key, value, target);
}

async function reloadPreviewPlugins(): Promise<void> {
  try {
    await vscode.commands.executeCommand("markdown.api.reloadPlugins");
  } catch {
    // The built-in Markdown extension may be unavailable.
  }
}

async function importCustomTheme(): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    title: vscode.l10n.t("Import one-markdown theme JSON"),
    filters: { JSON: ["json"] }
  });
  const uri = picked?.[0];
  if (!uri) {
    return;
  }
  try {
    const text = new TextDecoder().decode(
      await vscode.workspace.fs.readFile(uri)
    );
    const themes = parseCustomThemeCollection(JSON.parse(text) as unknown);
    let selected = themes[0];
    if (themes.length > 1) {
      const choice = await vscode.window.showQuickPick(
        themes.map(theme => ({
          label: theme.label,
          description: vscode.l10n.t("Custom theme in this file")
        })),
        { placeHolder: vscode.l10n.t("Select the custom theme to use") }
      );
      if (!choice) {
        return;
      }
      selected = themes.find(theme => theme.label === choice.label) ?? themes[0];
    }
    await updateThemeConfiguration("customThemePath", uri.fsPath);
    await updateThemeConfiguration("customThemeName", selected?.label ?? "");
    await updateThemeConfiguration("theme", "custom");
    await reloadPreviewPlugins();
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: imported custom theme {0}.", uri.fsPath)
    );
  } catch (error) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: could not import the theme: {0}", error instanceof Error ? error.message : String(error))
    );
  }
}

async function readThemeFolder(
  folder: vscode.Uri
): Promise<CustomMarkdownTheme[]> {
  const entries = await vscode.workspace.fs.readDirectory(folder);
  const themes: CustomMarkdownTheme[] = [];
  for (const [name, type] of entries) {
    if (type !== vscode.FileType.File || !name.toLowerCase().endsWith(".json")) {
      continue;
    }
    const text = new TextDecoder().decode(
      await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder, name))
    );
    themes.push(
      ...parseCustomThemeCollection(JSON.parse(text) as unknown)
    );
  }
  if (!themes.length) {
    throw new Error("The folder contains no valid theme JSON files.");
  }
  const labels = new Set<string>();
  for (const theme of themes) {
    if (labels.has(theme.label)) {
      throw new Error(`Duplicate theme name: ${theme.label}`);
    }
    labels.add(theme.label);
  }
  return themes;
}

async function writeThemeCollection(
  context: vscode.ExtensionContext,
  themes: readonly CustomMarkdownTheme[]
): Promise<vscode.Uri> {
  await vscode.workspace.fs.createDirectory(context.globalStorageUri);
  const target = vscode.Uri.joinPath(
    context.globalStorageUri,
    "custom-themes.json"
  );
  await vscode.workspace.fs.writeFile(
    target,
    new TextEncoder().encode(
      `${JSON.stringify({ themes }, null, 2)}\n`
    )
  );
  return target;
}

async function applyImportedThemes(
  context: vscode.ExtensionContext,
  folder: vscode.Uri,
  themes: readonly CustomMarkdownTheme[],
  selectedName: string
): Promise<void> {
  const target = await writeThemeCollection(context, themes);
  const selected =
    themes.find(theme => theme.label === selectedName) ?? themes[0];
  if (!selected) {
    throw new Error("The selected theme is unavailable.");
  }
  await updateThemeConfiguration("customThemeFolder", folder.fsPath);
  await updateThemeConfiguration("customThemePath", target.fsPath);
  await updateThemeConfiguration("customThemeName", selected.label);
  await updateThemeConfiguration("theme", "custom");
  await reloadPreviewPlugins();
}

function watchThemeFolder(
  context: vscode.ExtensionContext,
  folder: vscode.Uri
): void {
  themeFolderWatcher?.dispose();
  const watcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(folder, "*.json")
  );
  const schedule = (): void => {
    if (themeFolderReloadTimer) {
      clearTimeout(themeFolderReloadTimer);
    }
    themeFolderReloadTimer = setTimeout(() => {
      themeFolderReloadTimer = undefined;
      void refreshThemeFolder(context, false);
    }, 500);
  };
  watcher.onDidCreate(schedule);
  watcher.onDidChange(schedule);
  watcher.onDidDelete(schedule);
  themeFolderWatcher = watcher;
}

async function refreshThemeFolder(
  context: vscode.ExtensionContext,
  notify: boolean
): Promise<void> {
  const folderPath = vscode.workspace
    .getConfiguration("oneMarkdown")
    .get<string>("customThemeFolder", "")
    .trim();
  if (!folderPath) {
    if (notify) {
      void vscode.window.showErrorMessage(
        vscode.l10n.t("one-markdown: no theme folder has been imported.")
      );
    }
    return;
  }
  if (themeFolderReloading) {
    return;
  }
  themeFolderReloading = true;
  try {
    const folder = vscode.Uri.file(folderPath);
    const themes = await readThemeFolder(folder);
    const currentName = vscode.workspace
      .getConfiguration("oneMarkdown")
      .get<string>("customThemeName", "")
      .trim();
    await applyImportedThemes(context, folder, themes, currentName);
    if (notify) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t("one-markdown: reloaded {0} custom theme(s) from the folder.", themes.length)
      );
    }
  } catch (error) {
    if (notify) {
      void vscode.window.showErrorMessage(
        vscode.l10n.t("one-markdown: could not reload theme folder: {0}", error instanceof Error ? error.message : String(error))
      );
    }
  } finally {
    themeFolderReloading = false;
  }
}

async function importCustomThemeFolder(
  context: vscode.ExtensionContext
): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    title: vscode.l10n.t("Import a folder of one-markdown theme JSON files")
  });
  const folder = picked?.[0];
  if (!folder) {
    return;
  }
  try {
    const themes = await readThemeFolder(folder);
    const choice = await vscode.window.showQuickPick(
      themes.map(theme => ({
        label: theme.label,
        description: "Imported custom theme"
      })),
      { placeHolder: vscode.l10n.t("Select the imported theme to use") }
    );
    if (!choice) {
      return;
    }
    await applyImportedThemes(context, folder, themes, choice.label);
    watchThemeFolder(context, folder);
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: imported {0} custom theme(s).", themes.length)
    );
  } catch (error) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: could not import theme folder: {0}", error instanceof Error ? error.message : String(error))
    );
  }
}

async function reloadCustomThemeFolder(
  context: vscode.ExtensionContext
): Promise<void> {
  const folderPath = vscode.workspace
    .getConfiguration("oneMarkdown")
    .get<string>("customThemeFolder", "")
    .trim();
  if (!folderPath) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: no theme folder has been imported.")
    );
    return;
  }
  await refreshThemeFolder(context, true);
  watchThemeFolder(context, vscode.Uri.file(folderPath));
}

async function exportMarkdownTheme(): Promise<void> {
  const custom = currentCustomTheme();
  const items: Array<{
    readonly label: string;
    readonly description: string;
    readonly theme: MarkdownThemeName | "custom-file";
  }> = Object.values(MARKDOWN_THEMES).map(theme => ({
    label: theme.label,
    description: "Built-in theme palettes",
    theme: theme.name
  }));
  if (custom) {
    items.push({
      label: custom.label,
      description: "Current custom theme file",
      theme: "custom-file"
    });
  }
  const choice = await vscode.window.showQuickPick(items, {
    placeHolder: vscode.l10n.t("Select the theme palettes to export")
  });
  if (!choice) {
    return;
  }
  let name: string;
  let light: CustomMarkdownTheme["light"];
  let dark: CustomMarkdownTheme["dark"];
  if (choice.theme === "custom-file") {
    if (!custom) {
      void vscode.window.showErrorMessage(
        vscode.l10n.t("one-markdown: no valid custom theme is loaded.")
      );
      return;
    }
    name = custom.label;
    light = custom.light;
    dark = custom.dark;
  } else {
    const theme = MARKDOWN_THEMES[choice.theme as keyof typeof MARKDOWN_THEMES];
    name = theme.label;
    light = theme.light;
    dark = theme.dark;
  }
  const destination = await vscode.window.showSaveDialog({
    title: vscode.l10n.t("Export one-markdown theme"),
    defaultUri: vscode.workspace.workspaceFolders?.[0]
      ? vscode.Uri.joinPath(
          vscode.workspace.workspaceFolders[0].uri,
          "one-markdown-theme.json"
        )
      : undefined,
    filters: { JSON: ["json"] }
  });
  if (!destination) {
    return;
  }
  const themeFile = {
    name,
    light,
    dark
  };
  await vscode.workspace.fs.writeFile(
    destination,
    new TextEncoder().encode(`${JSON.stringify(themeFile, null, 2)}
`)
  );
  void vscode.window.showInformationMessage(
    vscode.l10n.t("one-markdown: exported theme to {0}.", destination.fsPath)
  );
}

function currentThemeOverrides(): MarkdownThemeOverrides {
  return normalizeThemeOverrides(
    vscode.workspace
      .getConfiguration("oneMarkdown")
      .get<unknown>("themeOverrides", {})
  );
}

function activeMarkdownColorScheme(): MarkdownColorScheme {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Dark ||
    kind === vscode.ColorThemeKind.HighContrast
    ? "dark"
    : "light";
}

async function selectMarkdownTheme(): Promise<void> {
  const current = currentMarkdownThemeName();
  const choice = await vscode.window.showQuickPick(
    MARKDOWN_THEME_OPTIONS.map(option => ({
      label: option.label,
      description: option.name === current ? "Current" : option.description,
      theme: option.name
    })),
    {
      placeHolder: vscode.l10n.t("Select the Preview and PDF color theme"),
      matchOnDescription: true
    }
  );
  if (!choice) {
    return;
  }
  if (choice.theme === "custom" && !currentCustomTheme()) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t("one-markdown: set oneMarkdown.customThemePath or import a theme file first.")
    );
    return;
  }
  try {
    await updateThemeConfiguration("theme", choice.theme);
    await reloadPreviewPlugins();
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: theme set to {0}.", choice.label)
    );
  } catch (error) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: could not update the theme: {0}", error instanceof Error ? error.message : String(error))
    );
  }
}

function exportPaperOverrides(): Partial<ExportPaperTheme> {
  const configuration = vscode.workspace.getConfiguration("mde.export");
  const pageSize = configuration.get<ExportPaperTheme["pageSize"]>(
    "pageSize",
    "a4"
  );
  const margin = configuration.get<string>("margin", "18mm");
  const fontSizePt = configuration.get<number>("fontSizePt", 10.5);
  const pageNumbers = configuration.get<boolean>("pageNumbers", false);
  const header = configuration.get<string>("header", "");
  const footer = configuration.get<string>("footer", "");
  const title = configuration.get<string>("title", "");
  const author = configuration.get<string>("author", "");
  const keywords = configuration.get<string>("keywords", "");
  const outlineDepth = configuration.get<number>("outlineDepth", 6);
  const language = configuration.get<string>("language", "");
  const headerAlign = configuration.get<"left" | "center" | "right">(
    "headerAlign",
    "center"
  );
  const footerAlign = configuration.get<"left" | "center" | "right">(
    "footerAlign",
    "center"
  );
  const headerFontSizePt = configuration.get<number>("headerFontSizePt", 8);
  const footerFontSizePt = configuration.get<number>("footerFontSizePt", 8);
  const headerAscentPt = configuration.get<number>("headerAscentPt", 0);
  const footerDescentPt = configuration.get<number>("footerDescentPt", 0);
  const pageNumberFormat = configuration.get<
    "number" | "page" | "page-of-total"
  >("pageNumberFormat", "number");
  const themeName = currentMarkdownThemeName();
  const custom = currentCustomTheme();
  if (themeName === "custom" && !custom) {
    throw new Error(
      readCustomTheme().error ?? "The custom theme file is unavailable."
    );
  }
  return {
    ...themePaper(
      themeName,
      activeMarkdownColorScheme(),
      currentThemeOverrides(),
      custom
    ),
    pageSize,
    margin: configuration.get("preset") === "compact" ? "12mm" : margin,
    fontSizePt: configuration.get("preset") === "compact" ? 9 : fontSizePt,
    ...Object.fromEntries(["bodyFontFamily","monoFontFamily","mathFontFamily"].flatMap(key=>{
      const family=configuration.get<string>(key,"").trim();
      return family?[[key,family]]:[];
    })),
    pageNumbers: pageNumbers || configuration.get("preset") === "report",
    figureList: configuration.get<boolean>("figureList", false),
    chapterFigures: configuration.get<boolean>("chapterFigures", false),
    subtitle: configuration.get<string>("subtitle", ""),
    watermark: configuration.get<string>("watermark", ""),
    numberHeadings: configuration.get<boolean>("numberHeadings", false),
    plainCover: configuration.get<boolean>("plainCover",false),
    cover: configuration.get("preset") === "report" || configuration.get<boolean>("cover", false),
    contents: configuration.get("preset") === "report" || configuration.get<boolean>("contents", false),
    breakBeforeH1: configuration.get("preset") === "report" || configuration.get<boolean>("breakBeforeH1", false),
    header,
    footer,
    title,
    author,
    keywords,
    outlineDepth,
    language,
    headerAlign,
    footerAlign,
    headerFontSizePt,
    footerFontSizePt,
    headerAscentPt,
    footerDescentPt,
    pageNumberFormat
  };
}

async function showExportFailure(
  document: vscode.TextDocument,
  operation: string,
  error: unknown
): Promise<void> {
  const record = isRecordLike(error) ? error : {};
  if (record.code === "pdf-compiler-missing") {
    const tinymist = vscode.l10n.t("Get Tinymist");
    const cli = vscode.l10n.t("Install Typst CLI");
    const selected = await vscode.window.showErrorMessage(
      vscode.l10n.t("PDF export and preview require Tinymist Typst or the Typst CLI on the extension host PATH. Install one and reload VS Code."),
      tinymist, cli
    );
    if (selected === tinymist) {
      await vscode.commands.executeCommand("extension.open", "myriad-dreamin.tinymist");
    } else if (selected === cli) {
      await vscode.env.openExternal(vscode.Uri.parse("https://github.com/typst/typst#installation"));
    }
    return;
  }
  const line = typeof record.line === "number" ? record.line : undefined;
  const column=typeof record.column==="number" && Number.isSafeInteger(record.column) && record.column>=0 ? record.column : undefined;
  const location = line === undefined ? "" : ` at line ${line + 1}`+(column===undefined?"":", column "+(column+1));
  const reason = exportErrorText(error);
  const showSource = vscode.env.language==="zh-cn"?"显示源位置":"Show Source";
  const choice = await vscode.window.showErrorMessage(
    `one-markdown ${operation} failed${location}: ${reason}`,
    ...line===undefined?[]:[showSource]
  );
  if (choice !== showSource || line === undefined) {
    return;
  }
  const editor = await vscode.window.showTextDocument(document, {
    preview: false
  });
  const target = Math.min(Math.max(0, line), Math.max(0, document.lineCount - 1));
  const position = new vscode.Position(
    target,
    Math.min(column??document.lineAt(target).firstNonWhitespaceCharacterIndex,document.lineAt(target).range.end.character)
  );
  editor.selection = new vscode.Selection(position, position);
  editor.revealRange(
    new vscode.Range(position, position),
    vscode.TextEditorRevealType.InCenter
  );
}

function exportErrorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function brandUserMessage(message: string): string {
  return message
    .replace(/\bMDE markdownlint\b/g, "one-markdown markdownlint")
    .replace(/\bMDE\b/g, "one-markdown");
}

function isRecordLike(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function baseName(path: string): string {
  const name = path.split("/").pop() ?? "document";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function currentContext(): vscode.ExtensionContext {
  if (!exportHostContext) {
    throw new Error("The one-markdown extension context is unavailable.");
  }
  return exportHostContext;
}

async function createOrUpdateTableOfContents(
  argument?: unknown
): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }
  try {
    const tocConfiguration = vscode.workspace.getConfiguration(
      "oneMarkdown",
      document.uri
    );
    const result = createOrUpdateToc(document.getText(), {
      maxDepth: tocConfiguration.get<number>("toc.maxDepth", 6),
      numbered: tocConfiguration.get<boolean>("toc.numbered", false),
      title: tocConfiguration.get<string>("toc.title", "")
    });
    if (!result.headings.length && !result.edit) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t("one-markdown: no Markdown headings were found.")
      );
      return;
    }
    if (!result.edit) {
      void vscode.window.showInformationMessage(
        vscode.l10n.t("one-markdown: the table of contents is already up to date.")
      );
      return;
    }
    const applied = await applyDocumentEdits(document, [result.edit]);
    if (!applied) {
      void vscode.window.showErrorMessage(
        vscode.l10n.t("one-markdown: the table of contents edit could not be applied.")
      );
      return;
    }
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: updated {0} heading(s) in the table of contents.", result.headings.length)
    );
  } catch (error) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${brandUserMessage(
        error instanceof Error ? error.message : String(error)
      )}`
    );
  }
}

async function insertFootnoteAtCursor(argument?: unknown): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }
  const editor = vscode.window.visibleTextEditors.find(candidate =>
    candidate.document.uri.toString() === document.uri.toString()
  );
  if (!editor) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t("one-markdown: footnote insertion requires a source Editor cursor. Preview rendering remains available in Markdown Preview.")
    );
    return;
  }

  const selection = editor.selection;
  const selectedText = selection.isEmpty ? "" : document.getText(selection);
  const result = insertFootnote(
    document.getText(),
    document.offsetAt(selection.active),
    selectedText
  );
  const applied = await applyDocumentEdits(document, result.edits);
  if (!applied) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: the footnote could not be inserted.")
    );
    return;
  }
  void vscode.window.showInformationMessage(
    vscode.l10n.t("one-markdown: inserted footnote {0}.", result.label)
  );
}

async function formatTables(argument?: unknown): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  if (!document) {
    return;
  }

  const text = document.getText();
  const result = formatMarkdownTables(text);
  if (result.tableCount === 0) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: no GFM table blocks were found in this Markdown document.")
    );
    return;
  }
  if (result.edits.length === 0) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: {0} table(s) are already formatted.", result.tableCount)
    );
    return;
  }
  if (text !== document.getText()) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t("one-markdown: the document changed while tables were being formatted. Run the command again.")
    );
    return;
  }

  const applied = await applyDocumentEdits(document, result.edits);
  if (!applied) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: the table formatting edit could not be applied.")
    );
    return;
  }
  const skipped = result.skippedTableCount
    ? vscode.l10n.t(" {0} malformed table(s) were left unchanged.", result.skippedTableCount)
    : "";
  void vscode.window.showInformationMessage(
    vscode.l10n.t("one-markdown: formatted {0} table(s).{1}", result.changedTableCount, skipped)
  );
}

async function fixMarkdownlintSafely(argument?: unknown): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  const service = markdownlintHost?.getService();
  if (!document || !service) {
    return;
  }

  const run = await service.createSafeFixRun(document);
  if (run.configWarning) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${brandUserMessage(run.configWarning)}`
    );
    return;
  }
  if (run.result.edits.length === 0) {
    void vscode.window.showInformationMessage(
      vscode.l10n.t("one-markdown: {0} markdownlint finding(s), no safe automatic fixes available.", run.result.errors.length)
    );
    return;
  }

  const current = await vscode.workspace.openTextDocument(document.uri);
  if (current.version !== run.documentVersion) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t("one-markdown: the document changed while checking fixes. Run the command again.")
    );
    return;
  }
  const applied = await applyDocumentEdits(current, run.result.edits);
  if (!applied) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: the safe fixes could not be applied.")
    );
    return;
  }
  void vscode.window.showInformationMessage(
    vscode.l10n.t("one-markdown: applied safe fixes for {0}.", run.result.appliedRules.join(", "))
  );
}

async function lintMarkdown(argument?: unknown): Promise<void> {
  const document = await resolveMarkdownDocument(argument);
  const service = markdownlintHost?.getService();
  if (!document || !service) {
    return;
  }

  const snapshot = await service.lintDocument(document, true);
  if (snapshot.configWarning) {
    void vscode.window.showWarningMessage(
      `one-markdown: ${brandUserMessage(snapshot.configWarning)}`
    );
    return;
  }
  void vscode.window.showInformationMessage(
    vscode.l10n.t("one-markdown: {0} markdownlint finding(s), {1} safely fixable.", snapshot.analysis.errors.length, snapshot.analysis.safeFixableErrors.length)
  );
}

async function resolveMarkdownDocument(
  argument: unknown
): Promise<vscode.TextDocument | undefined> {
  const uri = await resolveMarkdownCommandUri(argument);
  if (!uri) {
    return undefined;
  }

  try {
    const document = await vscode.workspace.openTextDocument(uri);
    if (document.languageId !== "markdown") {
      void vscode.window.showWarningMessage(
        vscode.l10n.t("one-markdown: the active tab is not a Markdown document.")
      );
      return undefined;
    }
    return document;
  } catch (error) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t("one-markdown: could not open the active document. {0}", error instanceof Error ? error.message : String(error))
    );
    return undefined;
  }
}

async function exportSource(context:vscode.ExtensionContext){
  const document=vscode.window.activeTextEditor?.document;
  if(!document||document.languageId!=="markdown")return;
  const zh=vscode.env.language==="zh-cn";
  if(!vscode.workspace.isTrusted){
    void vscode.window.showWarningMessage(vscode.l10n.t("Select files in a trusted workspace."));
    return;
  }
  const folder=(await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,
    title:zh?"选择 Typst 项目的父目录":"Choose parent folder for Typst project"}))?.[0];
  if(folder?.scheme!=="file")return;
  const fs=await import("node:fs/promises");
  let directory:string|undefined;
  try{
    const result=await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,
      title:zh?"导出 Typst 源码":"Export Typst source",cancellable:true},(_,token)=>
      getExportHost(context).exportPdf(document,{...exportPaperOverrides(),...activeLayout(context.workspaceState)},
        {token,sourceOnly:true,mathMacros:exportMathMacros(document)}));
    directory=await fs.mkdtemp(path.join(folder.fsPath,"one-markdown-"));
    await fs.mkdir(path.join(directory,"assets"));
    for(const asset of result.assets){
      if(!/^\/assets\/[\w.-]+$/.test(asset.path)||asset.path.includes(".."))throw Error("Invalid asset path");
      await fs.writeFile(path.join(directory,asset.path),asset.data,{flag:"wx"});
    }
    const entry=path.join(directory,"document.typ");
    await fs.writeFile(entry,result.typstSource,{flag:"wx"});
    directory=undefined;
    const open=zh?"打开源码":"Open source";
    if(await vscode.window.showInformationMessage(entry,open)===open)await vscode.window.showTextDocument(vscode.Uri.file(entry));
  }catch(error){
    if(directory)await fs.rm(directory,{recursive:true,force:true}).catch(()=>undefined);
    if(!(error instanceof vscode.CancellationError))void vscode.window.showErrorMessage(String(error));
  }
}
