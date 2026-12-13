import * as vscode from "vscode";
import { technicalReport, technicalEdits, equationTargets, chapters, terminology, figurePlan } from "../document/technical";
import { localLinks, anchorDestination } from "../document/local-links";
import { activeSourceEditor } from "./table-editing-service";

export async function technical(action: "report"|"all"|"chapters"|"captions"|"reference"|"terms") {
  const editor = activeSourceEditor();
  if (!editor || editor.selections.length !== 1) return;
  const {document, selection} = editor;
  const version = document.version;
  const current = () => activeSourceEditor() === editor && document.version === version && selection.isEqual(editor.selection);
  const source = document.getText();
  try {
    if (source.length > 512 * 1024) throw new Error("Limit: 512 Ki characters.");
    if(action==="report"){
      const report=technicalReport(source,vscode.env.language==="zh-cn",vscode.workspace.getConfiguration("oneMarkdown",document.uri).get<string[]>("terms",[]));
      if(!report.length)return vscode.window.showInformationMessage(vscode.l10n.t("No document issues found."));
      const pick=await vscode.window.showQuickPick(report.map(item=>({...item,description:vscode.l10n.t("Line {0}",item.line+1)})),
        {title:vscode.l10n.t("Document report · {0} findings",report.length),matchOnDescription:true});
      if(!pick||!current())return;
      editor.selection=new vscode.Selection(pick.line,pick.column??0,pick.line,pick.column??0);
      editor.revealRange(editor.selection);
      return;
    }
    const figures = action === "captions" || action === "reference" ? figurePlan(source,vscode.env.language === "zh-cn") : undefined;
    if (action === "captions" || action==="all") {
      const edits = action==="all"?technicalEdits(source,vscode.env.language==="zh-cn"):figures!.edits;
      const ok = vscode.l10n.t("Update captions");
      if (await vscode.window.showInformationMessage(vscode.l10n.t("Review {0} caption and reference edits?",edits.length),
        {modal:true},ok) !== ok || !current() || !edits.length) return;
      if (!await editor.edit(b => {
        for (const e of edits) b.replace(new vscode.Range(document.positionAt(e.start),document.positionAt(e.end)),e.newText);
      })) throw new Error(vscode.l10n.t("The editor rejected the change."));
      return;
    }
    const items = action === "terms" ? terminology(source,vscode.workspace.getConfiguration("oneMarkdown",document.uri).get<string[]>("terms",[])) :
      [...chapters(source), ...figures?.existing ?? [],...action==="reference"?equationTargets(source):[]].sort((a,b) => a.line-b.line);
    if (!items.length) {
      void vscode.window.showInformationMessage(vscode.l10n.t("No matches. Configure oneMarkdown.terms or number figures and tables first."));
      return;
    }
    const pick = await vscode.window.showQuickPick(items.map(i => ({...i,description:vscode.l10n.t("Line {0}",i.line+1)})));
    if (!pick || !current()) return;
    if (action === "reference") {
      if (!selection.isEmpty) throw new Error(vscode.l10n.t("Place a cursor where the reference should go."));
      const offset = document.offsetAt(selection.start);
      const href = anchorDestination("#",pick.slug);
      const text = "[" + pick.label.replace(/[\\[\]*_\x60]/g,"\\$&") + "](" + href + ")";
      const count = (s:string) => localLinks(s).filter(l => !l.image && l.href === href).length;
      if (count(source.slice(0,offset)+text+source.slice(offset)) !== count(source)+1 ||
          !await editor.edit(b => b.insert(selection.start,text))) throw new Error(vscode.l10n.t("The editor rejected the reference."));
    } else {
      editor.selection = new vscode.Selection(pick.line,0,pick.line,0);
      editor.revealRange(editor.selection);
    }
  } catch (error) { void vscode.window.showWarningMessage(String(error)); }
}
