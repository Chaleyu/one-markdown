import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { activeSourceEditor } from "./table-editing-service";
export function formula(context:vscode.ExtensionContext){
  const editor=activeSourceEditor();
  if(!editor||editor.selections.length!==1)return;
  const {document,selection}=editor,version=document.version;
  const text=document.getText(selection);
  const prefix=text.match(/^\s*/)?.[0]??"";
  const suffix=text.slice(prefix.length).match(/\s*$/)?.[0]??"";
  const root=vscode.Uri.joinPath(context.extensionUri,"out"),zh=vscode.env.language==="zh-cn";
  const panel=vscode.window.createWebviewPanel("oneMarkdown.formula",zh?"编辑公式":"Edit equation",vscode.ViewColumn.Beside,
    {enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[root]});
  const nonce=randomBytes(16).toString("hex");
  const src=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"formula.js"));
  let busy=false;
  panel.webview.onDidReceiveMessage(async m=>{
    if(m?.type==="ready")return panel.webview.postMessage({text:document.getText(selection),zh});
    if(busy||m?.type!=="apply"||typeof m.value!=="string"||m.value.length>16384||!m.value.trim())return;
    if(document.isClosed||version!==document.version||!vscode.window.visibleTextEditors.includes(editor))
      return vscode.window.showWarningMessage(vscode.l10n.t("The editor changed. Run the command again."));
    busy=true;
    try{
      const value=m.block?"$$\n"+m.value+"\n$$":"$"+m.value+"$";
      if(await editor.edit(b=>b.replace(selection,prefix+value+suffix)))panel.dispose();
      else void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
    }finally{busy=false;}
  });
  panel.webview.html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
    '<style nonce="'+nonce+'">textarea{box-sizing:border-box;width:100%;height:10em;background:var(--vscode-input-background);color:inherit}button{padding:6px;margin:3px}article{font-size:1.6em;padding:1em;overflow:auto}</style><nav></nav><textarea aria-label="LaTeX" maxlength="16384"></textarea><label><input type="checkbox"></label><button id="apply"></button><article aria-live="polite"></article><script nonce="'+nonce+'" src="'+src+'"></script>';
}
