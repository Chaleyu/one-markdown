import * as vscode from "vscode";
import {randomBytes,createHash} from "node:crypto";
import path from "node:path";
import {writeFile,realpath} from "node:fs/promises";
import {boundedFile} from "../document/local-files";

const reports:string[]=[];
export async function conversionHistory(){
  const pick=await vscode.window.showQuickPick(reports.map((content,i)=>({label:content.split("\n")[0]!,content,description:String(i+1)})),
    {title:vscode.env.language==="zh-cn"?"本次会话的转换记录":"Conversion history for this session"});
  if(pick)await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({content:pick.content,language:"plaintext"}));
}

export async function convertImages(context:vscode.ExtensionContext){
  const zh=vscode.env.language==="zh-cn";
  const files=await vscode.window.showOpenDialog({canSelectMany:true,filters:{Images:["jpg","jpeg","png","webp"]},
    title:zh?"选择最多 64 张静态图片":"Choose up to 64 still images"});
  if(!files?.length)return;
  if(files.length>64||files.some(f=>f.scheme!=="file"))return vscode.window.showWarningMessage(zh?"最多 64 张本地图片":"Choose up to 64 local images");
  const format=await vscode.window.showQuickPick(["webp","jpeg","png"],{title:zh?"输出格式（JPEG 使用白底）":"Output format (JPEG uses white background)"});
  if(!format)return;
  const max=await vscode.window.showInputBox({title:zh?"最大宽度（像素）":"Maximum width in pixels",value:"1600",
    validateInput:s=>/^\d+$/.test(s)&&+s>=1&&+s<=8192?null:"1–8192"});
  if(!max)return;
  const crop=await vscode.window.showQuickPick(["original","1:1","4:3","16:9"],{title:zh?"居中裁剪比例":"Center crop ratio"});
  if(!crop)return;
  const folder=(await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,title:zh?"选择输出目录，保留原图":"Choose destination, keep originals"}))?.[0];
  if(folder?.scheme!=="file")return;
  const dir=await realpath(folder.fsPath);
  const root=vscode.Uri.joinPath(context.extensionUri,"out"),nonce=randomBytes(16).toString("hex");
  const panel=vscode.window.createWebviewPanel("oneMarkdown.convert",zh?"转换图片":"Convert images",vscode.ViewColumn.Beside,
    {enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[root]});
  const src=panel.webview.asWebviewUri(vscode.Uri.joinPath(root,"convert-images.js"));
  let originalBytes=0,totalBefore=0,totalAfter=0;
  let index=-1,busy=false,closed=false;
  const outputs=new Map<string,string>(),lines:string[]=[];
  panel.onDidDispose(()=>{closed=true;});
  panel.webview.onDidReceiveMessage(async m=>{
    if(busy||m?.index!==index||closed)return;
    busy=true;
    if(index>=0){
      const name=path.parse(files[index]!.fsPath).name;
      try{
        if(!(m.bytes instanceof ArrayBuffer)||!m.bytes.byteLength||m.bytes.byteLength>16777216)throw Error();
        const bytes=Buffer.from(m.bytes),hash=createHash("sha256").update(bytes).digest("hex");
        const dest=outputs.get(hash)??name+"-"+hash.slice(0,10)+"."+format;
        if(!outputs.has(hash))await writeFile(path.join(dir,dest),bytes,{flag:"wx"});
        totalBefore+=originalBytes;
        if(!outputs.has(hash))totalAfter+=bytes.length;
        outputs.set(hash,dest);
        lines.push(name+" → "+dest+" ("+originalBytes+" → "+bytes.length+" B)");
      }catch{lines.push("× "+name);}
    }
    while(!closed&&++index<files.length){
      const file=files[index]!.fsPath;
      try{
        const data=await boundedFile(await realpath(path.dirname(file)),file,16777216);
        if(closed)return;
        originalBytes=data.length;
        busy=false;
        await panel.webview.postMessage({index,name:path.basename(file),width:+max,crop,format,bytes:Uint8Array.from(data).buffer});
        return;
      }catch{lines.push("× "+path.basename(file));}
    }
    if(!closed){
      const detail=[new Date().toLocaleString()+" · "+format+" · "+totalBefore+" → "+totalAfter+" B"+
        (totalBefore?" ("+((totalAfter/totalBefore-1)*100).toFixed(1)+"%)":""),dir,...lines].join("\n");
      reports.unshift(detail);reports.splice(10);
      panel.dispose();
      void vscode.window.showInformationMessage((zh?"已生成图片数 ":"Images created ")+outputs.size,
        {modal:true,detail});
    }
  });
  panel.webview.html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-'+nonce+'\'"><output></output><script nonce="'+nonce+'" src="'+src+'"></script>';
}

import {smallerPng} from "../document/png";
import {linkPath} from "../document/local-links";
export function registerImagePaste(){
  if(!vscode.languages?.registerDocumentPasteEditProvider||!vscode.DocumentDropOrPasteEditKind)return new vscode.Disposable(()=>{});
  let provider:vscode.Disposable|undefined;
  const update=()=>{
    const enabled=[undefined,...(vscode.workspace.workspaceFolders??[]).map(f=>f.uri)].some(uri=>
      vscode.workspace.getConfiguration("oneMarkdown",uri).get("images.pasteCompressed",false));
    if(enabled)provider??=createProvider();
    else {provider?.dispose();provider=undefined;}
  };
  update();
  return vscode.Disposable.from(vscode.workspace.onDidChangeWorkspaceFolders(update),
    vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration("oneMarkdown.images.pasteCompressed"))update();}),
    new vscode.Disposable(()=>provider?.dispose()));
}
function createProvider(){
  const kind=vscode.DocumentDropOrPasteEditKind.Empty.append("oneMarkdown","compressedPng");
  return vscode.languages.registerDocumentPasteEditProvider({language:"markdown",scheme:"file"},{
    async provideDocumentPasteEdits(document,ranges,data,_context,token){
      if(!vscode.workspace.isTrusted||ranges.length!==1||!vscode.workspace.getConfiguration("oneMarkdown",document.uri).get("images.pasteCompressed",false))return;
      const file=data.get("image/png")?.asFile();
      if(!file)return;
      const version=document.version;
      const bytes=Buffer.from(await file.data());
      if(token.isCancellationRequested||bytes.length>16777216||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")return;
      const contents=await smallerPng(bytes);
      if(token.isCancellationRequested||document.version!==version)return;
      const dest=path.join(path.dirname(document.uri.fsPath),"image-"+randomBytes(8).toString("hex")+".png");
      const edit=new vscode.DocumentPasteEdit("![]("+linkPath(document.uri.fsPath,dest)+")",vscode.env.language==="zh-cn"?"粘贴压缩 PNG":"Paste compressed PNG",kind);
      edit.additionalEdit=new vscode.WorkspaceEdit();
      edit.additionalEdit.createFile(vscode.Uri.file(dest),{contents,overwrite:false});
      return [edit];
    }
  },{providedPasteEditKinds:[kind],pasteMimeTypes:["image/png"]});
}
