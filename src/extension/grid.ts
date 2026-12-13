import * as vscode from "vscode";
import {randomBytes,createHash} from "node:crypto";
import {gridSnapshot,planTableEdit} from "../document/table-editing";
import {activeSourceEditor} from "./table-editing-service";

const panels=new WeakMap<vscode.TextDocument,Map<number,vscode.WebviewPanel>>();
const drafts=new WeakMap<vscode.TextDocument,Map<number,{version:number;values:string[][];order:number[]}>>();
export function openGrid(context:vscode.ExtensionContext) {
  const editor=activeSourceEditor();
  if(!editor || editor.selections.length!==1) return;
  const {document}=editor;
  const version=document.version, text=document.getText(), offset=document.offsetAt(editor.selection.active);
  const snapshot=gridSnapshot(text,offset);
  if(!snapshot) return vscode.window.showWarningMessage(vscode.l10n.t("Choose a Markdown table with up to 200000 cells."));
  const opened=panels.get(document)??new Map<number,vscode.WebviewPanel>();
  const existing=opened.get(snapshot.key);
  if(existing){existing.reveal();return;}
  panels.set(document,opened);
  const root=vscode.Uri.joinPath(context.extensionUri,"out");
  const panel=vscode.window.createWebviewPanel("oneMarkdown.grid",vscode.l10n.t("Table grid"),vscode.ViewColumn.Beside,
    {enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[root]});
  const nonce=randomBytes(16).toString("hex");
  const src=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"table-grid.js"));
  const {key,values}=snapshot;
  const saved=drafts.get(document) ?? new Map();
  drafts.set(document,saved);
  const layoutKey=!context.workspaceState?"":"gridLayout."+createHash("sha256").update(document.uri.toString()+"#"+key).digest("hex");
  const layout=context.workspaceState?.get(layoutKey);
  const dirty=new Set<string>();
  let structural=false;
  const persist=vscode.workspace?.getConfiguration("mde.table").get<boolean>("persistDrafts") && document.uri.scheme==="file";
  const id=persist?"grid."+createHash("sha256").update(document.uri.toString()+"#"+key).digest("hex"):"";
  const hash=persist?createHash("sha256").update(text).digest("hex"):"";
  let timer:NodeJS.Timeout|undefined;
  function flush(){
    clearTimeout(timer);timer=undefined;
    if(!id)return;
    const item=saved.get(key);
    const data=JSON.stringify({hash,item});
    const action=item?.version===version && Buffer.byteLength(data)<=131072?context.secrets.store(id,data):context.secrets.delete(id);
    void action.then(undefined,()=>console.warn("Table draft storage unavailable"));
  }
  opened.set(key,panel);
  panel.onDidDispose(()=>{opened.delete(key);if(timer)flush();});
  let busy=false,usingOriginal=false;
  panel.webview.onDidReceiveMessage(async message=>{
    if(message?.type==="layout"&&document.uri.scheme==="file"&&Array.isArray(message.widths)&&message.widths.length<=64&&
      message.widths.every((pair:number[])=>Array.isArray(pair)&&pair.length===2&&pair.every(Number.isInteger)&&pair[0]!>=0&&pair[0]!<64&&pair[1]!>=4&&pair[1]!<=80)){
      await context.workspaceState.update(layoutKey,{widths:message.widths,freeze:!!message.freeze});return;
    }
    if(message?.type==="ready"){
      if(id && saved.get(key)?.version!==version){
        try{
          const stored=JSON.parse(await context.secrets.get(id)??"null");
          if(stored?.hash===hash && stored.item)saved.set(key,{...stored.item,version});
        }catch{console.warn("Table draft unavailable");}
      }
      const draft=saved.get(key);
      if(draft?.version===version){
        const restore=vscode.l10n.t("Restore"),original=vscode.l10n.t("Open original"),discard=vscode.l10n.t("Discard draft");
        const choice=await vscode.window.showInformationMessage(vscode.l10n.t("Restore the unsaved table draft?"),
          {modal:true},restore,original,discard);
        if(!choice){panel.dispose();return;}
        if(choice===restore){structural=true;return panel.webview.postMessage({...draft,layout,zh:vscode.env.language==="zh-cn"});}
        usingOriginal=choice===original;
        if(choice===discard){saved.delete(key);flush();}
      }
      return panel.webview.postMessage({values,layout,zh:vscode.env.language==="zh-cn"});
    }
    if(message?.type==="discard"){saved.delete(key);flush();panel.dispose();return;}
    if(message?.type==="cell" && !busy && document.version===version){
      const {r,c,value}=message;
      const existing=saved.get(key);
      const item=!usingOriginal && existing?.version===version?existing:{version,values:values.map(row=>row.slice()),order:values[0]!.map((_,i)=>i)};
      if(!Number.isInteger(r)||!Number.isInteger(c)||typeof item.values[r]?.[c]!=="string"||typeof value!=="string")return;
      item.values[r][c]=value;
      if(values[r]?.[c]===value)dirty.delete(r+","+c);else dirty.add(r+","+c);
      message={...item,type:"draft",delta:true};
    }
    if(message?.type==="draft" && !busy && document.version===version){
      usingOriginal=false;
      if(!message.delta){
        structural=values.length!==message.values.length||values[0]!.length!==message.order.length||message.order.some((n:number,i:number)=>n!==i);
        dirty.clear();
        if(!structural)message.values.forEach((row:string[],r:number)=>row.forEach((v,c)=>{
          if(values[r]?.[c]!==v)dirty.add(r+","+c);
        }));
      }
      const changed=structural||dirty.size>0;
      if(changed)saved.set(key,{version,values:message.values,order:message.order});
      else saved.delete(key);
      if(saved.size>8)saved.delete(saved.keys().next().value);
      if(id){clearTimeout(timer);timer=setTimeout(flush,500);}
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
      saved.delete(key);flush();panel.dispose();
    } catch(e) {busy=false;void vscode.window.showWarningMessage(String(e));}
  });
  panel.webview.html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
    '<style nonce="'+nonce+'">body{padding:0}nav{padding:10px;position:sticky;left:0;top:0;z-index:3;background:var(--vscode-editor-background)}table{border-spacing:0}th,td{padding:1px;background:var(--vscode-panel-border)}th{cursor:grab}th input{width:9em}tr:nth-child(-n+2)>*{position:sticky;top:var(--top);z-index:2}tr:nth-child(2)>*{top:calc(var(--top) + var(--head))}.freeze td:nth-child(2){position:sticky;left:0;z-index:1}.freeze tr:nth-child(2) td:nth-child(2){z-index:2}td{position:relative}td i{position:absolute;bottom:0;right:0;background:var(--vscode-focusBorder);width:9px;height:9px;cursor:crosshair}input,button{font:inherit;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:0;padding:7px}button{cursor:pointer;background:var(--vscode-button-background);color:var(--vscode-button-foreground);margin:3px}tr:nth-child(2) input{font-weight:bold}input.marked{box-shadow:inset 0 -4px var(--vscode-editorWarning-foreground)}input.selected{outline:2px solid var(--vscode-focusBorder);outline-offset:-2px}output{display:block;color:var(--vscode-errorForeground)}button,input,textarea,select,summary{outline-offset:2px}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--vscode-focusBorder,Highlight)}body[class*="high-contrast"] :is(button,input,textarea,select){border:1px solid var(--vscode-contrastBorder,currentColor)}body[class*="high-contrast"] :is(.chosen,.marked,.selected,[aria-pressed=true]){outline:2px dashed var(--vscode-contrastActiveBorder,Highlight);outline-offset:-3px}@media(forced-colors:active){.marked,.selected,.chosen,[aria-pressed=true]{outline:2px dashed Highlight;outline-offset:-3px}}summary{cursor:pointer;padding:6px}</style><nav></nav><table></table><script nonce="'+nonce+'" src="'+src+'"></script>';
}
