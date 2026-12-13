import { activeSourceEditor } from "./table-editing-service";
import * as vscode from "vscode";
import { originalLabels, WaveCompletionCache, waveCompletions, waveContext, waveFence, type WaveTemplate } from "../document/wave-input";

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
      const choice = templates().find((item, index) => item.label === label || originalLabels[index] === label) ??
        await vscode.window.showQuickPick(templates(), { placeHolder: vscode.l10n.t("Choose a WaveDrom template") });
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
