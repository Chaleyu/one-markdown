import * as vscode from "vscode";
import {formulaAt} from "../document/equations";
import {normalizeMathMacros} from "../export/math-macros";
import {Worker} from "node:worker_threads";
import {writeFile} from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { activeSourceEditor } from "./table-editing-service";
export function formula(context:vscode.ExtensionContext){
  const editor=activeSourceEditor();
  if(!editor||editor.selections.length!==1)return;
  const {document}=editor,version=document.version;
  const range=editor.selection.isEmpty?formulaAt(document.getText(),document.offsetAt(editor.selection.active)):undefined;
  const selection=range?new vscode.Range(document.positionAt(range.start),document.positionAt(range.end)):editor.selection;
  let macros={};
  try{
    const settings=vscode.workspace.getConfiguration("markdown",document.uri).get("math.macros",{});
    macros=Object.fromEntries(Object.entries(normalizeMathMacros(settings)).map(([name,m])=>["\\"+name,typeof m==="string"?m:m[0]]));
  }catch(error){void vscode.window.showWarningMessage(String(error));}
  const text=document.getText(selection);
  const prefix=text.match(/^\s*/)?.[0]??"";
  const suffix=text.slice(prefix.length).match(/\s*$/)?.[0]??"";
  const root=vscode.Uri.joinPath(context.extensionUri,"out"),zh=vscode.env.language==="zh-cn";
  const panel=vscode.window.createWebviewPanel("oneMarkdown.formula",zh?"编辑公式":"Edit equation",vscode.ViewColumn.Beside,
    {enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[root]});
  const nonce=randomBytes(16).toString("hex");
  const src=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"formula.js"));
  const key="oneMarkdown.mathFavorites";
  const favorites=()=>context.workspaceState.get<string[]>(key,[]);
  let busy=false;
  panel.webview.onDidReceiveMessage(async m=>{
    if(m?.type==="ready")return panel.webview.postMessage({text,zh,macros,favorites:favorites()});
    if(busy||!m||typeof m.value!=="string"||m.value.length>16384||!m.value.trim())return;
    if(m.type==="star"||m.type==="remove"){
      const rest=favorites().filter(v=>v!==m.value);
      await context.workspaceState.update(key,m.type==="star"?[m.value,...rest].slice(0,20):rest);
      return;
    }
    if(m.type==="typst"){
      const converter= require(path.join(__dirname,"typst-converter.cjs")) as typeof import("../document/typst-converter");
      const result=converter.typstPreview(m.value);
      if(!result)return vscode.window.showWarningMessage(zh?"暂不支持该公式":"Unsupported expression");
      const copy=zh?"复制 Typst":"Copy Typst";
      if(await vscode.window.showInformationMessage("Typst",{modal:true,detail:result},copy)===copy)await vscode.env.clipboard.writeText(result);
      return;
    }
    if(m.type==="svg"||m.type==="copySvg"){
      busy=true;
      try{
        const dest=m.type==="copySvg"?undefined:await vscode.window.showSaveDialog({filters:{SVG:["svg"]},saveLabel:zh?"导出新 SVG":"Export new SVG"});
        if(!dest&&m.type!=="copySvg")return;
        if(dest&&(dest.scheme!=="file"||!dest.fsPath.toLowerCase().endsWith(".svg")))throw Error("Choose a local .svg file");
        const worker=new Worker(path.join(context.extensionPath,"out","export-worker.cjs"),{
          workerData:{action:"formulaSvg",tex:m.value,display:!!m.block,macros},resourceLimits:{maxOldGenerationSizeMb:192}});
        try{
          const svg=await new Promise<string>((resolve,reject)=>{
            const timeout=setTimeout(()=>reject(Error("SVG timeout")),15000);
            worker.once("exit",()=>{clearTimeout(timeout);reject(Error("SVG worker stopped"));});
            worker.once("error",reject);
            worker.once("message",r=>r.svg?resolve(r.svg):reject(Error(r.error)));
          });
          if(!dest)await vscode.env.clipboard.writeText(svg);
          else await writeFile(dest.fsPath,svg,{flag:"wx"});
        }finally{await worker.terminate();}
      }catch(error){void vscode.window.showWarningMessage(String(error));}
      finally{busy=false;}
      return;
    }
    if(m.type!=="apply")return;
    if(document.isClosed||version!==document.version||!vscode.window.visibleTextEditors.includes(editor))
      return vscode.window.showWarningMessage(vscode.l10n.t("The editor changed. Run the command again."));
    busy=true;
    try{
      const value=m.block?"$$\n"+m.value+"\n$$":"$"+m.value+"$";
      const before=document.lineAt(selection.start.line).text.slice(0,selection.start.character)+prefix;
      const after=suffix+document.lineAt(selection.end.line).text.slice(selection.end.character);
      const leading=m.block&&before.split("\n").at(-1)!.trim()?"\n":"";
      const trailing=m.block&&after.split("\n")[0]!.trim()?"\n":"";
      if(await editor.edit(b=>b.replace(selection,prefix+leading+value+trailing+suffix)))panel.dispose();
      else void vscode.window.showWarningMessage(vscode.l10n.t("The editor rejected the change."));
    }finally{busy=false;}
  });
  panel.webview.html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-'+nonce+'\'; script-src \'nonce-'+nonce+'\'">'+
    '<style nonce="'+nonce+'">textarea{box-sizing:border-box;width:100%;height:10em;background:var(--vscode-input-background);color:inherit}button{padding:6px;margin:3px;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}input,select{color:var(--vscode-input-foreground);background:var(--vscode-input-background)}article{font-size:1.6em;padding:1em;overflow:auto}button,input,textarea,select,summary{outline-offset:2px}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--vscode-focusBorder,Highlight)}body[class*="high-contrast"] :is(button,input,textarea,select){border:1px solid var(--vscode-contrastBorder,currentColor)}body[class*="high-contrast"] :is(.chosen,.marked,.selected,[aria-pressed=true]){outline:2px dashed var(--vscode-contrastActiveBorder,Highlight);outline-offset:-3px}@media(forced-colors:active){.marked,.selected,.chosen,[aria-pressed=true]{outline:2px dashed Highlight;outline-offset:-3px}}summary{cursor:pointer;padding:6px}</style><nav></nav><textarea aria-label="LaTeX" maxlength="16384"></textarea><label><input type="checkbox"></label><button id="apply"></button><article aria-live="polite"></article><script nonce="'+nonce+'" src="'+src+'"></script>';
}
