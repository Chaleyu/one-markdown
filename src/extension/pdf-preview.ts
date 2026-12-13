import * as vscode from "vscode";
import {collectHeadings} from "../document/toc";
import {randomBytes} from "node:crypto";
export function previewPdf(context:vscode.ExtensionContext,pdf:Uint8Array,document:vscode.TextDocument,compile:(token:vscode.CancellationToken)=>Promise<Uint8Array>) {
  let version=document.version;
  let headings=collectHeadings(document.getText()).slice(0,2000);
  const current=()=>vscode.window.visibleTextEditors.find(e=>e.document===document)?.selection.active.line;
  const cursor=current();
  const root=vscode.Uri.joinPath(context.extensionUri,"out");
  const panel=vscode.window.createWebviewPanel("oneMarkdown.pdf",vscode.l10n.t("PDF preview"),vscode.ViewColumn.Beside,
    {enableScripts:true,localResourceRoots:[root]});
  const nonce=randomBytes(16).toString("hex");
  const script=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"pdf-preview.mjs"));
  let pending:vscode.CancellationTokenSource|undefined,closed=false;
  async function refresh(){
    if(closed||document.isClosed)return;
    const snapshot=document.version;
    pending?.cancel();
    const job=pending=new vscode.CancellationTokenSource();
    try {
      const next=await compile(job.token);
      if(closed||pending!==job||document.isClosed||snapshot!==document.version)return;
      pdf=next;version=snapshot;headings=collectHeadings(document.getText()).slice(0,2000);
      panel.webview.html=html+"<!--"+randomBytes(8).toString("hex")+"-->";
    }catch(error){
      if(!closed&&!job.token.isCancellationRequested)void vscode.window.showWarningMessage(String(error));
    }finally{if(job===pending)pending=undefined;job.dispose();}
  }
  const listener=vscode.workspace.onDidSaveTextDocument(doc=>{
    if(doc===document&&vscode.workspace.getConfiguration("mde.export",doc.uri).get("refreshOnSave",false))void refresh();
  });
  panel.onDidDispose(()=>{closed=true;pending?.cancel();listener.dispose();});
  panel.webview.onDidReceiveMessage(async e=>{
    if(e?.type==="refresh")return refresh();
    if(e?.type==="source"||e?.type==="cursor"){
      if(document.isClosed || version!==document.version){
        void vscode.window.showWarningMessage(vscode.l10n.t("The editor changed. Run the command again."));return;
      }
      if(e.type==="cursor"){
        await panel.webview.postMessage({type:"cursor",line:current()??cursor});
        return;
      }
      if(!headings.some(h=>h.line===e.line))return;
      await vscode.window.showTextDocument(document,{viewColumn:vscode.window.visibleTextEditors.find(item=>item.document===document)?.viewColumn??vscode.ViewColumn.One,
        selection:new vscode.Range(e.line,0,e.line,0),preview:false});
      return;
    }
    if(e?.type==="ready")void panel.webview.postMessage({headings,pdf:Uint8Array.from(pdf).buffer,zh:vscode.env.language==="zh-cn"});
  });
  const html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src blob: data:; font-src blob: data:; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
    '<style nonce="'+nonce+'">nav{position:sticky;top:0;padding:8px;background:var(--vscode-editor-background)}select{max-width:16em}button{padding:5px 12px;margin:3px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:none}canvas[hidden]{display:none}nav{z-index:1}main div{scroll-margin-top:72px}canvas{display:block;margin:8px auto;max-width:100%;height:auto}</style>'+
    '<nav></nav><canvas></canvas><script type="module" nonce="'+nonce+'" src="'+script+'"></script>';
  panel.webview.html=html;
}
