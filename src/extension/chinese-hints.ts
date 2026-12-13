import * as vscode from "vscode";
import {proseHints} from "../document/chinese-hints";

export function chineseHints() {
  const collection=vscode.languages.createDiagnosticCollection("oneMarkdown.prose");
  const fixes=new WeakMap<vscode.Diagnostic,{version:number;range:vscode.Range;text:string}>();
  const names={space:vscode.l10n.t("Chinese and Latin spacing"),unit:vscode.l10n.t("Number and unit spacing"),
    punctuation:vscode.l10n.t("Chinese punctuation"),term:vscode.l10n.t("Preferred terminology")};
  let timer:NodeJS.Timeout|undefined;
  function schedule(){
    clearTimeout(timer);
    collection.clear();
    const doc=vscode.window.activeTextEditor?.document;
    if(doc?.languageId!=="markdown")return;
    const config=vscode.workspace.getConfiguration("oneMarkdown",doc.uri);
    if(!config.get("chineseHints",false))return;
    timer=setTimeout(()=>{
      if(doc.isClosed || doc!==vscode.window.activeTextEditor?.document)return;
      collection.set(doc.uri,proseHints(doc.getText(),config.get<string[]>("terms",[])).map(h=>{
        const range=new vscode.Range(doc.positionAt(h.start),doc.positionAt(h.end));
        const diagnostic=new vscode.Diagnostic(h.start===h.end ?
          new vscode.Range(range.start,doc.positionAt(h.start+1)):range,names[h.kind],vscode.DiagnosticSeverity.Hint);
        diagnostic.source="One Markdown";
        fixes.set(diagnostic,{version:doc.version,range,text:h.replacement});
        return diagnostic;
      }));
    },500);
  }
  schedule();
  return vscode.Disposable.from(collection,new vscode.Disposable(()=>clearTimeout(timer)),
    vscode.window.onDidChangeActiveTextEditor(schedule),
    vscode.workspace.onDidChangeTextDocument(e=>{if(e.contentChanges.length && e.document===vscode.window.activeTextEditor?.document)schedule();}),
    vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration("oneMarkdown"))schedule();}),
    vscode.languages.registerCodeActionsProvider("markdown",{
      provideCodeActions(doc,range){
        const actions:vscode.CodeAction[]=[];
        for(const d of collection.get(doc.uri)??[]){
          const fix=fixes.get(d);
          if(!fix || fix.version!==doc.version || !d.range.intersection(range))continue;
          const action=new vscode.CodeAction(fix.text===" "?vscode.l10n.t("Insert a space"):
            vscode.l10n.t("Replace with “{0}”",fix.text),vscode.CodeActionKind.QuickFix);
          action.edit=new vscode.WorkspaceEdit();
          action.edit.replace(doc.uri,fix.range,fix.text);
          action.diagnostics=[d];
          actions.push(action);
        }
        return actions;
      }
    },{providedCodeActionKinds:[vscode.CodeActionKind.QuickFix]}));
}
