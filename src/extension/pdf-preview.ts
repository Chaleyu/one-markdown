import * as vscode from "vscode";
import {randomBytes} from "node:crypto";
export function previewPdf(context:vscode.ExtensionContext,pdf:Uint8Array) {
  const root=vscode.Uri.joinPath(context.extensionUri,"out");
  const panel=vscode.window.createWebviewPanel("oneMarkdown.pdf",vscode.l10n.t("PDF preview"),vscode.ViewColumn.Beside,
    {enableScripts:true,localResourceRoots:[root]});
  const nonce=randomBytes(16).toString("hex");
  const script=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"pdf-preview.mjs"));
  panel.webview.onDidReceiveMessage(e=>{
    if(e?.type==="ready")void panel.webview.postMessage({pdf:Uint8Array.from(pdf).buffer,zh:vscode.env.language==="zh-cn"});
  });
  panel.webview.html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src blob: data:; font-src blob: data:; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
    '<style nonce="'+nonce+'">nav{position:sticky;top:0;padding:8px;background:var(--vscode-editor-background)}button{padding:5px 12px;margin:3px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:none}canvas{display:block;margin:8px auto;max-width:100%;height:auto}</style>'+
    '<nav></nav><canvas></canvas><script type="module" nonce="'+nonce+'" src="'+script+'"></script>';
}
