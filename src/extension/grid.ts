import * as vscode from "vscode";
import {randomBytes} from "node:crypto";
import {gridSnapshot,planTableEdit} from "../document/table-editing";
import {activeSourceEditor} from "./table-editing-service";

const drafts=new WeakMap<vscode.TextDocument,Map<number,{version:number;values:string[][];order:number[]}>>();
export function openGrid(context:vscode.ExtensionContext) {
  const editor=activeSourceEditor();
  if(!editor || editor.selections.length!==1) return;
  const {document}=editor;
  const version=document.version, text=document.getText(), offset=document.offsetAt(editor.selection.active);
  const snapshot=gridSnapshot(text,offset);
  if(!snapshot) return vscode.window.showWarningMessage(vscode.l10n.t("Choose a Markdown table with up to 5000 cells."));
  const root=vscode.Uri.joinPath(context.extensionUri,"out");
  const panel=vscode.window.createWebviewPanel("oneMarkdown.grid",vscode.l10n.t("Table grid"),vscode.ViewColumn.Beside,
    {enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[root]});
  const nonce=randomBytes(16).toString("hex");
  const src=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"table-grid.js"));
  const {key,values}=snapshot;
  const saved=drafts.get(document) ?? new Map();
  drafts.set(document,saved);
  const original=JSON.stringify(values);
  let busy=false;
  panel.webview.onDidReceiveMessage(async message=>{
    if(message?.type==="ready"){
      const draft=saved.get(key);
      if(draft?.version===version){
        const restore=vscode.l10n.t("Restore"),original=vscode.l10n.t("Open original"),discard=vscode.l10n.t("Discard draft");
        const choice=await vscode.window.showInformationMessage(vscode.l10n.t("Restore the unsaved table draft?"),
          {modal:true},restore,original,discard);
        if(!choice){panel.dispose();return;}
        if(choice===restore)return panel.webview.postMessage({...draft,zh:vscode.env.language==="zh-cn"});
        if(choice===discard)saved.delete(key);
      }
      return panel.webview.postMessage({values,zh:vscode.env.language==="zh-cn"});
    }
    if(message?.type==="discard"){saved.delete(key);panel.dispose();return;}
    if(message?.type==="draft" && !busy && document.version===version){
      const changed=JSON.stringify(message.values)!==original || message.order.some((n:number,i:number)=>n!==i);
      if(changed)saved.set(key,{version,values:message.values,order:message.order});
      else saved.delete(key);
      if(saved.size>8)saved.delete(saved.keys().next().value);
      panel.title=(changed?"● ":"")+vscode.l10n.t("Table grid");
      return;
    }
    if(message?.type!=="apply" || busy) return;
    busy=true;
    try {
      if(document.isClosed || document.version!==version || !vscode.window.visibleTextEditors.includes(editor))
        throw new Error(vscode.l10n.t("The editor changed. Run the command again."));
      const plan=planTableEdit(text,{start:offset,end:offset},{kind:"grid",order:message.order,values:message.values});
      if(!plan.ok) throw new Error(plan.message);
      if(plan.edits.length && !await editor.edit(b=>{
        for(const e of plan.edits) b.replace(new vscode.Range(document.positionAt(e.start),document.positionAt(e.end)),e.newText);
      })) throw new Error(vscode.l10n.t("The editor rejected the change."));
      saved.delete(key);panel.dispose();
    } catch(e) {busy=false;void vscode.window.showWarningMessage(String(e));}
  });
  panel.webview.html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
    '<style nonce="'+nonce+'">body{padding:0}nav{padding:10px;position:sticky;left:0;top:0;z-index:3;background:var(--vscode-editor-background)}table{border-spacing:0}th,td{padding:1px;background:var(--vscode-panel-border)}th{cursor:grab}input,button{font:inherit;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:0;padding:7px}button{cursor:pointer;background:var(--vscode-button-background);color:var(--vscode-button-foreground);margin:3px}tr:nth-child(2) input{font-weight:bold}input.selected{outline:2px solid var(--vscode-focusBorder);outline-offset:-2px}output{display:block;color:var(--vscode-errorForeground)}</style><nav></nav><table></table><script nonce="'+nonce+'" src="'+src+'"></script>';
}
