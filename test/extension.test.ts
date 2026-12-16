import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { compileFunction } from "node:vm";
import { groupActions, type Action } from "../src/integration/action-groups";

test("contributes the expected commands and Markdown Editor menus", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    name: string;
    displayName: string;
    publisher: string;
    version: string;
    activationEvents: string[];
    contributes: {
      commands: Array<{ command: string; title: string; icon?: string }>;
      configurationDefaults: Record<string, unknown>;
      menus: {
        "commandPalette": Array<{ command: string }>;
        "editor/title": Array<{ command: string }>;
        "editor/context": Array<{ command: string }>;
      };
    };
  };

  assert.equal(manifest.name, "one-markdown");
  assert.equal(manifest.displayName, "One Markdown");
  assert.equal(manifest.publisher, "chale");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(
    manifest.contributes.commands.map(item => item.command),
    [
      "mde.writing.newFromTemplate",
      "mde.wavedrom.registers",
      "mde.wavedrom.importVcd",
      "mde.exportSource",
      "mde.workspace.bookTools",
      "mde.images.convert",
      "mde.equations.edit",
      "mde.exportCompiler",
      "mde.writing.report",
      "mde.writing.numbering",
      "mde.writing.fixProse",
      "mde.exportPreview",
      "mde.table.grid",
      "mde.wavedrom.templates",
      "mde.images.rename",
      "mde.actions",
      "mde.writing.crossReference",
      "mde.writing.chapters",
      "mde.writing.terms",
      "mde.workspace.rename",
      "mde.workspace.backlinks",
      "mde.workspace.headings",
      "mde.table.sort",
      "mde.table.cells",
      "mde.images.manage",
      "mde.wavedrom.editForm",
      "mde.equations.browse",
      "mde.images.batchName",
      "mde.table.transfer",
      "mde.table.numberRows",
      "mde.table.transpose",
      "mde.heading.rename",
      "mde.heading.references",
      "mde.section.select",
      "mde.links.repairDocument",
      "mde.writing.preflight",
      "mde.tasks.setStatus",
      "mde.tasks.browse",
      "mde.section.move",
      "mde.heading.link",
      "mde.writing.stats",
      "mde.exportBook",
      "mde.equations.reference",
      "mde.equations.number",
      "mde.wavedrom.insert",
      "mde.exportHtml",
      "mde.images.organize",
      "mde.images.review",
      "mde.links.check",
      "mde.formatTable",
      "mde.formatDocument",
      "mde.insertImage",
      "mde.table.insert",
      "mde.table.deleteRow",
      "mde.table.deleteColumn",
      "mde.table.align",
      "mde.editing.toggleBold",
      "mde.editing.toggleItalic",
      "mde.editing.toggleStrikethrough",
      "mde.editing.toggleCodeSpan",
      "mde.editing.toggleCodeBlock",
      "mde.editing.toggleHeadingUp",
      "mde.editing.toggleHeadingDown",
      "mde.editing.toggleLink",
      "mde.editing.toggleTask",
      "mde.toc.createOrUpdate",
      "mde.exportDiagramSvg",
      "mde.exportPdf",
      "mde.theme.select",
      "mde.theme.import",
      "mde.footnote.insert",
      "mde.footnote.check",
      "mde.footnote.rename",
      "mde.fixMarkdownlintSafe",
      "mde.lintMarkdown",
      "mde.typst.convertSelection",
      "mde.typst.pasteAsLatex"
    ]
  );
  assert.ok(
    manifest.contributes.menus["commandPalette"].some(
      item => item.command === "mde.fixMarkdownlintSafe"
    )
  );
  assert.ok(
    manifest.contributes.menus["editor/title"].some(
      item => item.command === "mde.formatTable"
    )
  );
  assert.ok(
    manifest.contributes.menus["editor/context"].some(
      item => item.command === "mde.typst.convertSelection"
    )
  );
  assert.equal(
    manifest.contributes.configurationDefaults["markdown.validate.enabled"],
    true
  );
  assert.equal(
    manifest.contributes.configurationDefaults["markdown.validate.referenceLinks.enabled"],
    "ignore"
  );
});

test("resolves document URIs from tab inputs and never from activeTextEditor", async () => {
  const tabResolver = await readFile(
    "src/extension/tab-document.ts",
    "utf8"
  );

  assert.match(tabResolver, /TabInputText/);
  assert.match(tabResolver, /TabInputTextDiff/);
  assert.match(tabResolver, /TabInputCustom/);
  assert.doesNotMatch(tabResolver, /activeTextEditor/);
});

test("gates source list-editing keys to active Markdown list context", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    contributes: {
      keybindings: Array<{ command: string; key: string; when: string }>;
    };
  };
  const host = await readFile(
    "src/extension/list-editing-host.ts",
    "utf8"
  );
  const bindings = manifest.contributes.keybindings.filter(item =>
    item.command.startsWith("mde.list.")
  );

  assert.deepEqual(
    bindings.map(item => [item.command, item.key]),
    [
      ["mde.list.onEnter", "enter"],
      ["mde.list.onTab", "tab"],
      ["mde.list.onShiftTab", "shift+tab"]
    ]
  );
  for (const binding of bindings) {
    assert.match(binding.when, /oneMarkdown\.listEditingContext/);
    assert.match(binding.when, /editorLangId == markdown/);
    assert.match(binding.when, /!editorReadonly/);
  }
  assert.match(host, /yzhang\.markdown-all-in-one/);
  assert.match(host, /isLineInCodeContext/);
});

test("registers Markdown quick-edit commands and source-only keys", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    contributes: {
      commands: Array<{ command: string; enablement?: string }>;
      keybindings: Array<{ command: string; when: string }>;
    };
  };
  const extension = await readFile("src/extension.ts", "utf8");
  const commands = manifest.contributes.commands.filter(item =>
    item.command.startsWith("mde.editing.")
  );
  const bindings = manifest.contributes.keybindings.filter(item =>
    item.command.startsWith("mde.editing.")
  );

  assert.equal(commands.length, 9);
  assert.equal(bindings.length, 6);
  for (const command of commands) {
    assert.match(command.enablement ?? "", /editorLangId == markdown/);
  }
  for (const binding of bindings) {
    assert.match(binding.when, /oneMarkdown\.markdownEditingContext/);
    assert.match(binding.when, /!editorReadonly/);
  }
  assert.match(extension, /new MarkdownEditingHost\(\)/);
});

test("offers a TOC refresh CodeLens without save-time rewriting", async () => {
  const extension = await readFile("src/extension.ts", "utf8");
  const provider = await readFile(
    "src/extension/toc-code-lens.ts",
    "utf8"
  );

  assert.match(extension, /new TocCodeLensProvider\(\)/);
  assert.match(provider, /TOC is out of date/);
  assert.match(provider, /command: "mde\.toc\.createOrUpdate"/);
  assert.doesNotMatch(provider, /onDidSaveTextDocument/);
});

test("registers the formatter without changing default or save settings", async () => {
  const manifestText = await readFile("package.json", "utf8");
  const extension = await readFile("src/extension.ts", "utf8");

  assert.match(
    extension,
    /registerDocumentFormattingEditProvider/
  );
  assert.match(
    extension,
    /registerDocumentRangeFormattingEditProvider/
  );
  assert.match(extension, /mde\.formatDocument/);
  assert.doesNotMatch(manifestText, /editor\.defaultFormatter/);
  assert.doesNotMatch(manifestText, /editor\.formatOnSave/);
});

test("keeps footnote commands enabled from the Command Palette", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    contributes: {
      commands: Array<{
        command: string;
        enablement?: string;
      }>;
    };
  };
  const commands = new Map(
    manifest.contributes.commands.map(command => [
      command.command,
      command.enablement ?? ""
    ])
  );
  const check = commands.get("mde.footnote.check") ?? "";
  const rename = commands.get("mde.footnote.rename") ?? "";

  assert.match(check, /editorLangId == markdown/);
  assert.match(check, /activeEditor == workbench\.editors\.files\.textFileEditor/);
  assert.doesNotMatch(check, /editorTextFocus|editorReadonly/);
  assert.match(rename, /editorLangId == markdown/);
  assert.match(rename, /activeEditor == workbench\.editors\.files\.textFileEditor/);
  assert.match(rename, /!editorReadonly/);
  assert.doesNotMatch(rename, /editorTextFocus/);
});

test("keeps explicit image insertion independent and custom PNG paste disabled by default", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    activationEvents: string[];
    contributes: {
      commands: Array<{ command: string }>;
    };
  };
  const extension = await readFile("src/extension.ts", "utf8");

  assert.ok(manifest.activationEvents.includes("onCommand:mde.insertImage"));
  assert.ok(
    manifest.contributes.commands.some(
      item => item.command === "mde.insertImage"
    )
  );
  assert.match(extension, /new ImageService\(\)/);
  assert.match(extension, /mde\.insertImage/);
  assert.match(extension, /CURSOR_UNAVAILABLE/);
  assert.match(extension, /markdown\.editor\.insertImageFromWorkspace/);
  assert.equal(JSON.parse(await readFile("package.json","utf8")).contributes.configuration.properties["oneMarkdown.images.pasteCompressed"].default,false);
  assert.doesNotMatch(extension, /registerDocumentDropEditProvider/);
});

test("uses an explicit VSIX allowlist with no acceptance or research paths", async () => {
  const ignore = await readFile(".vscodeignore", "utf8");
  assert.match(ignore, /^\*\*$/m);
  assert.match(ignore, /^!out\/extension\.cjs$/m);
  assert.match(ignore, /^!out\/block-editor\.js$/m);
  assert.doesNotMatch(ignore, /typst-block/i);
  assert.match(ignore, /^!out\/export-host\.cjs$/m);
  assert.match(ignore, /^!out\/export-worker\.cjs$/m);
  assert.match(ignore, /^!out\/formatting-service\.cjs$/m);
  assert.doesNotMatch(ignore, /typst-compiler\.wasm/);
  assert.doesNotMatch(ignore, /typst-renderer/i);
  assert.match(ignore, /^!assets\/licenses\/MathJax-LICENSE\.txt$/m);
  assert.doesNotMatch(ignore, /NotoSansSC/);
  assert.doesNotMatch(ignore, /acceptance/i);
  assert.doesNotMatch(ignore, /docs\/research/i);
});

test("static Editor resources allow host inline bootstrap and Webview origins", async () => {
  const html = await readFile(
    "media/block-editor/wavedrom.html",
    "utf8"
  );
  const bundle = await readFile("out/block-editor.js", "utf8");

  assert.match(html, /script-src[^;]*'unsafe-inline'/);
  assert.match(
    html,
    /script-src[^;]*https:\/\/\*\.vscode-resource\.vscode-cdn\.net/
  );
  assert.doesNotMatch(html, /script-src[^;]*\shttps:(?:\s|;)/);
  assert.match(html, /vscode-webview-resource:/);
  assert.match(html, /<script defer src="\.\.\/\.\.\/out\/block-editor\.js"><\/script>/);
  assert.doesNotMatch(html, /<script type="module"/);
  assert.match(html, /Loading diagram renderer/);
  assert.match(bundle, /^"use strict";\s*\(\(\)\s*=>\s*\{/);
});

test("contributes shared Preview theme, Preview script, and generated assets", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    contributes: {
      "markdown.previewStyles": string[];
      "markdown.previewScripts": string[];
    };
  };
  const ignore = await readFile(".vscodeignore", "utf8");

  assert.deepEqual(
    manifest.contributes["markdown.previewStyles"],
    [
      "./media/wavedrom-theme.css",
      "./media/preview.css",
      "./media/preview-theme.css"
    ]
  );
  assert.deepEqual(
    manifest.contributes["markdown.previewScripts"],
    ["./out/preview.js"]
  );
  assert.match(ignore, /^!out\/preview\.js$/m);
  assert.match(ignore, /^!media\/wavedrom-theme\.css$/m);
  assert.match(ignore, /^!media\/preview-theme\.css$/m);
});

test("pins the PDF runtime dependencies and lazy host asset", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    dependencies: Record<string, string>;
    scripts: Record<string, string>;
  };
  const host = await readFile("out/export-host.cjs", "utf8");
  const worker = await readFile("out/export-worker.cjs", "utf8");
  const formatting = await readFile(
    "out/formatting-service.cjs",
    "utf8"
  );
  const extension = await readFile("out/extension.cjs", "utf8");

  assert.equal(manifest.dependencies["@myriaddreamin/typst.ts"], undefined);
  assert.equal(
    manifest.dependencies["@myriaddreamin/typst-ts-web-compiler"],
    undefined
  );
  assert.equal(
    manifest.dependencies["@myriaddreamin/typst-ts-renderer"],
    undefined
  );
  assert.equal(manifest.dependencies["mathjax-full"], "3.2.2");
  assert.equal(manifest.dependencies["tex2typst"], "0.6.2");
  assert.equal(manifest.dependencies["katex"], "0.19.1");
  assert.match(
    manifest.scripts.test ?? "",
    /typst-converter\.test\.cjs/
  );
  assert.match(manifest.scripts.test ?? "", /typst-runtime\.test\.cjs/);
  assert.match(manifest.scripts.test ?? "", /export-pdf\.test\.cjs/);
  assert.match(manifest.scripts.test ?? "", /export-math-engine\.test\.cjs/);
  assert.match(manifest.scripts.test ?? "", /export-svg-assets\.test\.cjs/);
  assert.match(host, /export-worker\.cjs/);
  assert.doesNotMatch(host, /markdown-it|renderWaveDrom|markdownToTypst|markdownToPdf/);
  assert.doesNotMatch(host, /@myriaddreamin|typst-compiler\.wasm/);
  assert.match(worker, /createTypstRuntime|markdownToPdf/);
  assert.doesNotMatch(worker, /typst-compiler\.wasm/);
  assert.match(formatting, /prettier/i);
  assert.doesNotMatch(extension, /prettier\/standalone/);
  assert.doesNotMatch(extension, /@myriaddreamin|typst-compiler\.wasm/);
  assert.doesNotMatch(extension, /renderTypstFragment|mde\.typst-v1/);
  assert.match(extension, /convertTypstMath/);
});

test("keeps optional heavy runtimes in packaged lazy chunks", async () => {
  const extension = await readFile("out/extension.cjs", "utf8");
  const diagram = await readFile("out/diagram-runtime.cjs", "utf8");
  const typst = await readFile("out/typst-converter.cjs", "utf8");
  const markdownlint = await readFile("out/markdownlint-service.cjs", "utf8");
  const ignore = await readFile(".vscodeignore", "utf8");

  for (const name of [
    "pdf-preview.mjs", "convert-images.js", "formula.js", "table-grid.js", "wave-form.js",
    "writing-worker.cjs", "analysis-runtime.cjs", "markdown-it.cjs", "markdown-it-footnote.cjs",
    "json5.cjs", "yaml.cjs", "katex.cjs", "wave-renderer.cjs", "html-parser.cjs"
  ]) {
    const asset = "out/" + name;
    assert.ok(ignore.split(/\r?\n/).includes("!" + asset));
    assert.ok((await readFile(asset)).length > 0);
  }
  const waveForm = await readFile("out/wave-form.js", "utf8");
  assert.doesNotMatch(waveForm, /node_modules\/markdown-it\//);
  const htmlParser = await readFile("out/html-parser.cjs", "utf8");
  const resources = await readFile("out/resource-commands.cjs", "utf8");
  for (const name of ["extension", "writing-worker", "resource-commands", "html-worker", "export-worker",
    "formatting-service", "diagram-runtime", "markdownlint-service"]) {
    const bundle = await readFile('out/' + name + '.cjs', "utf8");
    assert.match(bundle, /require\("\.\/markdown-it\.cjs"\)/, name);
    assert.doesNotMatch(bundle, /node_modules\/markdown-it\/lib\//, name);
  }
  assert.match(htmlParser, /parseFragment/);
  assert.match(extension, /html-parser\.cjs/);
  assert.match(resources, /html-parser\.cjs/);
  assert.match(ignore, /^!out\/html-parser\.cjs$/m);
  assert.match(extension, /diagram-runtime\.cjs/);
  assert.match(extension, /typst-converter\.cjs/);
  assert.match(extension, /markdownlint-service\.cjs/);
  assert.match(diagram, /renderDiagram/);
  assert.match(typst, /convertTypstMath/);
  assert.match(markdownlint, /MarkdownlintService/);
  assert.match(ignore, /^!out\/diagram-runtime\.cjs$/m);
  assert.match(ignore, /^!out\/typst-converter\.cjs$/m);
  assert.match(ignore, /^!out\/markdownlint-service\.cjs$/m);
});

test("wires cancellable PDF progress to the export host token", async () => {
  const extension = await readFile("src/extension.ts", "utf8");

  assert.match(extension, /cancellable:\s*true/);
  assert.match(
    extension,
    /host\.exportPdf\([\s\S]*?\{\s*token,[\s\S]*?mathMacros:\s*exportMathMacros\(document\)/
  );
  const pdfCommand = await readFile("src/extension/pdf-export-service.ts", "utf8");
  assert.match(pdfCommand, /pdf-export-cancelled/);
  assert.match(extension, /typeof record\.line === "number"/);
  assert.match(extension, /line \+ 1/);
  assert.match(extension, /line === undefined \? ""/);
});

test("defines an explicit source-only Typst auto-conversion mode", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    capabilities: {
      untrustedWorkspaces: {
        supported: string;
        description: string;
      };
    };
    engines: { vscode: string };
    contributes: {
      configuration: {
        properties: Record<string, {
          default?: unknown;
          enum?: unknown[];
          description?: string;
          markdownDescription?: string;
        }>;
      };
    };
  };
  const setting = manifest.contributes.configuration.properties[
    "oneMarkdown.typstInput.mode"
  ];
  const inputHost = await readFile(
    "src/integration/typst-input-host.ts",
    "utf8"
  );

  const english: Record<string, string> = JSON.parse(await readFile("package.nls.json", "utf8"));
  const resolveText = (value: string) => value.replace(/%([^%]+)%/g, (_, key: string) => english[key] ?? "");
  assert.equal(manifest.engines.vscode, "^1.147.0");
  assert.equal(
    manifest.capabilities.untrustedWorkspaces.supported,
    "limited"
  );
  assert.match(
    resolveText(manifest.capabilities.untrustedWorkspaces.description),
    /workspace trust restrictions/
  );
  assert.equal(setting?.default, "off");
  assert.deepEqual(setting?.enum, ["off", "sourceEditor"]);
  assert.equal(
    manifest.contributes.configuration.properties["oenMd.typstInput.mode"],
    undefined
  );
  assert.match(inputHost, /LEGACY_AUTO_CONVERT_NAMESPACE = "oenMd"/);
  assert.match(inputHost, /AUTO_CONVERT_NAMESPACE = "oneMarkdown"/);
  assert.match(
    resolveText(`${setting?.description ?? ""} ${setting?.markdownDescription ?? ""}`),
    /does not.*native visual Markdown Editor/i
  );
  assert.match(
    resolveText(`${setting?.description ?? ""} ${setting?.markdownDescription ?? ""}`),
    /IME/
  );
});

test("uses the one-markdown brand while retaining mde protocol IDs", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8")) as {
    contributes: {
      commands: Array<{ command: string; category: string }>;
    };
  };
  const packageScript = await readFile("scripts/package.mjs", "utf8");
  const notices = await readFile("THIRD_PARTY_NOTICES.md", "utf8");

  assert.ok(
    manifest.contributes.commands.every(
      command => command.category === "One Markdown"
    )
  );
  assert.ok(
    manifest.contributes.commands.every(
      command => command.command.startsWith("mde.")
    )
  );
  assert.match(packageScript, /\$\{manifest\.name\}-\$\{manifest\.version\}\.vsix/);
  assert.match(notices, /^one-markdown bundles/m);
  assert.match(notices, /tex2typst 0\.6\.2/);
  assert.match(notices, /KaTeX 0\.19\.1/);
});

test("keeps bundled PDF font assets byte-identical", async () => {
  const expected = new Map([
    [
      "assets/fonts/NotoSansMath-Regular.ttf",
      "3F495FE933C06786E4D5F6D86B8EE70B6753A68EE3B9D87528726DE0F6E2C47D"
    ],
    [
      "assets/fonts/JetBrainsMono-Regular.ttf",
      "E6FD0D7E91550B3ED2B735D4312474362C4716EDC4FC0577A0F61ED782D5AED1"
    ]
  ]);

  for (const [file, digest] of expected) {
    const data = await readFile(file);
    assert.equal(
      createHash("sha256").update(data).digest("hex").toUpperCase(),
      digest,
      file
    );
  }
});

test("keeps manifest translations complete and WaveDrom command aliases stable", async () => {
  const manifest = await readFile("package.json", "utf8");
  const english = JSON.parse(await readFile("package.nls.json", "utf8"));
  const chinese = JSON.parse(await readFile("package.nls.zh-cn.json", "utf8"));
  const keys = new Set([...manifest.matchAll(/"%([^%"]+)%"/g)].map(match => match[1]));
  assert.ok(keys.has("command.wavedrom.insert"));
  for (const messages of [english, chinese]) {
    assert.deepEqual(new Set(Object.keys(messages)), keys);
    for (const key of keys) assert.ok(key && messages[key]?.trim(), key);
  }
  const providers = JSON.parse(manifest).contributes["markdown.codeBlockEditorProviders"];
  const wave = providers.find((item: { id: string }) => item.id === "mde.wavedrom");
  const labels = wave.insertActions.map(({ label }: { label: string }) =>
    label.replace(/%([^%]+)%/, (_, key: string) => english[key]));
  const { originalLabels } = await import("../src/document/wave-input");
  assert.deepEqual(originalLabels, labels);
});

test("checks runtime translation coverage and formatting arguments", async () => {
  const { readdir } = await import("node:fs/promises");
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  const messages = JSON.parse(await readFile(manifest.l10n + "/bundle.l10n.zh-cn.json", "utf8"));
  const keys = new Set<string>();
  for (const file of await readdir("src", { recursive: true })) {
    if (!file.endsWith(".ts")) continue;
    const source = await readFile("src/" + file, "utf8");
    for (const match of source.matchAll(/vscode\.l10n\.t\(\s*("(?:[^"\\]|\\.)*")/g)) {
      keys.add(JSON.parse(match[1]!));
    }
  }
  assert.ok(keys.size > 0);
  assert.deepEqual(new Set(Object.keys(messages)), keys);
  const args = (value: string) => (value.match(/\{\d+\}/g) ?? []).sort();
  for (const key of keys) {
    assert.ok(messages[key]?.trim(), key);
    assert.deepEqual(args(messages[key]), args(key), key);
  }
});

test("optional PDF and grid bundles fit their independent budgets and ship notices",async()=>{
  for(const [asset,limit] of [["pdf-preview.mjs",2*1024*1024],["table-grid.js",32*1024]] as const){
    assert.ok((await readFile("out/"+asset)).length<=limit,asset);
  }
  assert.match(await readFile("assets/licenses/PDF.js-LICENSE.txt","utf8"),/Apache License/);
  assert.ok((await readFile(".vscodeignore","utf8")).includes("!assets/licenses/PDF.js-LICENSE.txt"));
});


test("specialized palette actions remain searchable once in the source picker", async () => {
  const { commands, menus } = JSON.parse(await readFile("package.json", "utf8")).contributes as {
    commands: (Action & { enablement?: string })[];
    menus: { commandPalette: { command: string; when?: string }[] };
  };
  const groups = groupActions(commands, [], [], true, true);
  const ids = [...groups.values()].flat().map(action => action.command);
  assert.deepEqual(ids.sort(), commands.map(c => c.command).filter(id => id !== "mde.actions").sort());
  const palette = new Map(menus.commandPalette.map(item => [item.command, item.when]));
  const entry = commands.find(c => c.command === "mde.actions")!;
  assert.equal(palette.get(entry.command), entry.enablement);
  for (const cmd of commands.filter(c => palette.get(c.command) === "false")) {
    assert.ok(ids.includes(cmd.command));
    assert.match(cmd.enablement ?? "", /activeEditor == workbench.editors.files.textFileEditor/);
  }
  assert.equal(palette.get("mde.table.cells"), "false");
  assert.ok(groups.get("tables")?.some(c => c.command === "mde.table.cells"));
});

test("pinned and recent actions preserve order without bypassing workspace restrictions", () => {
  const commands = ["mde.actions", "mde.table.grid", "mde.images.rename", "mde.exportPreview",
    "mde.writing.report", "mde.workspace.rename", "mde.table.cells"].map(command => ({ command, title: command }));
  const pinned = ["mde.actions", "mde.images.rename", "workbench.action.closeWindow",
    "mde.table.cells", "mde.table.cells", "mde.writing.report"];
  const recent = ["mde.table.cells", "mde.workspace.rename", "mde.exportPreview", "mde.table.grid"];
  const lists = groupActions(commands, pinned, recent, false, true);
  assert.deepEqual([...lists.values()].map(items => items.map(a => a.command)),
    [["mde.table.cells", "mde.writing.report"], ["mde.table.grid"]]);
  const remote = groupActions(commands, pinned, recent, true, false);
  assert.deepEqual(remote.get("recent")?.map(a => a.command), ["mde.exportPreview", "mde.table.grid"]);
});

test("loading the extension entry defers all shared parser and renderer bundles", async () => {
  const entry = await readFile("out/extension.cjs", "utf8");
  const load = compileFunction(entry, ["module", "require"]);
  const extension = { exports: {} as { activate?: unknown } };
  load(extension, (id: string) => {
    if (id === "vscode") return {};
    assert.ok(!id.startsWith("./"), id);
    return require(id);
  });
  assert.equal(typeof extension.exports.activate, "function");
});

async function loadNodeBundle<T>(file: string, imports: Record<string, unknown>): Promise<T> {
  const source = await readFile(path.join("out", file), "utf8");
  const load = compileFunction(source, ["module", "require", "__dirname"]);
  const target = { exports: {} as T };
  load(target, (id: string) => imports[path.basename(id)] ?? require(id.startsWith("./") ? path.resolve("out", id) : id), path.resolve("out"));
  return target.exports;
}

test("writing and catalog tasks reuse one worker and discard cancelled work", async () => {
  const workers: Worker[] = [];
  class TrackedWorker extends Worker {
    constructor(file: string) {
      super(file);
      workers.push(this);
    }
  }
  class CancellationError extends Error {}
  let cancel = () => {};
  const token = {
    isCancellationRequested: false,
    onCancellationRequested(callback: (event: unknown) => void) {
      cancel = () => callback(undefined);
      return { dispose() { cancel = () => {}; } };
    }
  };
  const runtime = await loadNodeBundle<typeof import("../src/extension/analysis-runtime")>("analysis-runtime.cjs", {
    vscode: { CancellationError }, "node:worker_threads": { Worker: TrackedWorker }
  });
  try {
    await runtime.analyze("summary", "hello", token);
    const batch = await runtime.analyze("batch", "", token, { texts: ["# A"] });
    assert.equal(batch[0]?.headings[0]?.text, "A");
    assert.equal(workers.length, 1);
    const pending = runtime.analyze("summary", "cancel", token);
    cancel();
    await assert.rejects(pending, CancellationError);
    assert.equal(workers[0]?.threadId, -1);
    await runtime.analyze("summary", "retry", token);
    assert.equal(workers.length, 2);
    const active = runtime.analyze("summary", "dispose", token);
    runtime.disposeAnalysis();
    await assert.rejects(active, CancellationError);
    assert.equal(workers[1]?.threadId, -1);
    const delivered = runtime.analyze("summary", "already delivered", token);
    workers[2]!.emit("message", {});
    runtime.disposeAnalysis();
    await assert.rejects(delivered, CancellationError);
    assert.equal(workers[2]?.threadId, -1);
  } finally {
    runtime.disposeAnalysis();
  }
});

test("warm index applies the 2 MiB limit individually and the 16 MiB limit across batches", async () => {
  const files = Array.from({ length: 2048 }, (_, i) => ({ fsPath: i + ".md" }));
  const workspace = { isTrusted: true, textDocuments: [], findFiles: async () => files };
  let bytes = 36 * 1024;
  const cache = {
    snapshot: (file: string) => ({ text: "", value: {}, bytes: parseInt(file, 10) < 64 ? bytes : 1 })
  };
  const resources = await loadNodeBundle<typeof import("../src/extension/resource-commands")>("resource-commands.cjs", {
    vscode: { workspace, RelativePattern: class {}, l10n: { t: (s: string) => s } },
    "analysis-runtime.cjs": { readStamps: async () => files.map(() => "1"), workspaceCatalog: () => cache }
  });
  const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
  const scan = () => resources.scanWorkspace(process.cwd(), token);
  assert.equal((await scan()).length, files.length);
  bytes = 256 * 1024;
  await assert.rejects(scan, /Index limit exceeded/);
  bytes = 2 * 1024 * 1024 + 1;
  await assert.rejects(scan, /Index limit exceeded/);
});
