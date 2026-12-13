import { activeSourceEditor } from "./table-editing-service";
import * as vscode from "vscode";
import { originalLabels, WaveCompletionCache, waveCompletions, waveContext, waveFence, type WaveTemplate } from "../document/wave-input";

import { waveBody, parseWaveForm } from "../document/wave-form";

const key = "oneMarkdown.waveTemplates";
const saved = (context:vscode.ExtensionContext) => context.workspaceState.get<WaveTemplate[]>(key,[]);

export async function manageWaveTemplate(context:vscode.ExtensionContext, remove:boolean) {
  const templates = saved(context);
  if (remove) {
    const item = await vscode.window.showQuickPick(templates,{title:vscode.l10n.t("Choose a saved template to remove")});
    const yes = vscode.l10n.t("Delete template");
    if (item && await vscode.window.showWarningMessage(vscode.l10n.t("Delete saved template {0}?",item.label),
        {modal:true},yes)===yes) {
      await context.workspaceState.update(key,saved(context).filter(t=>t.label!==item.label));
    }
    return;
  }
  const editor = activeSourceEditor();
  if (!editor) return;
  const version = editor.document.version;
  const block = waveBody(editor.document.getText(),editor.selection.active.line);
  if (!block) return vscode.window.showWarningMessage(vscode.l10n.t("Place the cursor inside a closed top-level WaveDrom fence."));
  if (templates.length>=20 || block.text.length>32768) return vscode.window.showWarningMessage(
    vscode.l10n.t("Save up to 20 templates of 32 Ki characters each."));
  try { parseWaveForm(block.text); } catch(error) { return vscode.window.showWarningMessage(String(error)); }
  const label = await vscode.window.showInputBox({title:vscode.l10n.t("New template name (workspace only)"),
    validateInput:s=>s.trim() && s.length<=64 && !templates.some(t=>t.label==="★ "+s.trim()) ? undefined :
      vscode.l10n.t("Choose a unique name of 1–64 characters.")});
  if (!label || activeSourceEditor()!==editor || editor.document.version!==version) return;
  const content=block.text.replace(/\n$/,"").split("\n");
  await context.workspaceState.update(key,[...templates,{label:"★ "+label.trim(),content}]);
}

export function registerWaveInput(context: vscode.ExtensionContext) {
  const cache = new WaveCompletionCache();
  const templates = (): WaveTemplate[] =>
    context.extension.packageJSON.contributes["markdown.codeBlockEditorProviders"]
      .find((item: { id: string }) => item.id === "mde.wavedrom").insertActions;
  return vscode.Disposable.from(
    vscode.commands.registerCommand("mde.wavedrom.insert", async (label?: unknown) => {
      const editor = activeSourceEditor();
      if (!editor || editor.document.languageId !== "markdown") return;
      const { document, selection } = editor;
      const version = document.version;
      const source = document.getText();
      if (editor.selections.length !== 1 || !selection.isEmpty ||
          waveContext(source, selection.active.line) !== "blank") {
        void vscode.window.showInformationMessage(vscode.l10n.t("Place one cursor on a blank line outside a Markdown block."));
        return;
      }
      const list = [...templates(),...saved(context)];
      const choice = list.find((item, index) => item.label === label || (typeof label==="string" && originalLabels[index] === label)) ??
        await vscode.window.showQuickPick(list, { placeHolder: vscode.l10n.t("Choose a WaveDrom template") });
      if (!choice || version !== document.version || activeSourceEditor() !== editor ||
          !editor.selection.isEqual(selection) || editor.selections.length !== 1) return;
      const line = document.lineAt(selection.active.line);
      await editor.edit(edit => edit.replace(line.rangeIncludingLineBreak, waveFence(choice, source)));
    }),
    vscode.languages.registerCompletionItemProvider({ language: "markdown" }, {
      provideCompletionItems(document, position, token) {
        if (token.isCancellationRequested || document.lineCount > 10000) return;
        const prefix = document.lineAt(position.line).text.slice(0, position.character);
        if (!/(?:^|[,{])\s*[a-z]*$/i.test(prefix)) return;
        if (!cache.contains(document, position.line)) return;
        return waveCompletions.map(([name, snippet]) => {
          const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Property);
          item.detail = "WaveDrom";
          item.insertText = new vscode.SnippetString(snippet);
          return item;
        });
      }
    })
  );
}
