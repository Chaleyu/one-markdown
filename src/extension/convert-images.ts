import * as vscode from "vscode";
import {randomBytes,createHash} from "node:crypto";
import path from "node:path";
import {writeFile,realpath,lstat} from "node:fs/promises";
import {boundedFile} from "../document/local-files";

type Output={file:string;hash:string;identity:string};
type Report={id:string;detail:string;outputs:Output[]};
const historyKey="oneMarkdown.imageHistory.v1";
const pending=new Map<string,Promise<void>>();
async function keyFor(context:vscode.ExtensionContext){
  let id=context.workspaceState.get<string>(historyKey);
  if(!id){
    id=randomBytes(16).toString("hex");
    await context.workspaceState.update(historyKey,id);
  }
  return historyKey+"."+id;
}
async function history(context:vscode.ExtensionContext,key:string):Promise<Report[]>{
  const value=await context.secrets.get(key);
  return value?JSON.parse(value):[];
}
async function updateHistory(context:vscode.ExtensionContext,update:(items:Report[])=>Report[]){
  const key=await keyFor(context);
  const job=(pending.get(key)??Promise.resolve()).catch(()=>{}).then(async()=>{
    const items=update(await history(context,key)).slice(0,10);
    while(items.length>1&&JSON.stringify(items).length>262144)items.pop();
    if(items.length)await context.secrets.store(key,JSON.stringify(items));
    else await context.secrets.delete(key);
  });
  pending.set(key,job);
  try{await job;}finally{if(pending.get(key)===job)pending.delete(key);}
}
async function identity(file:string){
  const info=await lstat(file,{bigint:true});
  if(!info.isFile()||info.nlink!==1n||path.relative(await realpath(file),file))throw Error("File changed");
  return [info.dev,info.ino,info.birthtimeNs,info.size,info.mtimeNs].join("/");
}
async function unchanged(item:Output){
  try{
    if(await identity(item.file)!==item.identity)return false;
    const data=await boundedFile(path.dirname(item.file),item.file,16777216);
    return createHash("sha256").update(data).digest("hex")===item.hash&&await identity(item.file)===item.identity;
  }catch{return false;}
}
export async function conversionHistory(context:vscode.ExtensionContext){
  const zh=vscode.env.language==="zh-cn";
  try{
    const reports=await history(context,await keyFor(context));
    if(!reports.length)return vscode.window.showInformationMessage(zh?"暂无转换记录":"No conversions recorded");
    const pick=await vscode.window.showQuickPick(reports.map(item=>({item,label:item.detail.split("\n")[0]!,description:String(item.outputs.length)})),
      {title:zh?"工作区转换记录":"Workspace conversions"});
    if(!pick)return;
    const {item}=pick;
    const view=zh?"查看明细":"Show report",undo=zh?"撤回转换副本":"Undo converted copies",forget=zh?"移除记录":"Forget record";
    const action=await vscode.window.showQuickPick([view,...item.outputs.length&&vscode.workspace.isTrusted?[undo]:[],forget]);
    if(action===view)return vscode.window.showTextDocument(await vscode.workspace.openTextDocument({content:item.detail,language:"plaintext"}));
    if(action===forget)return await updateHistory(context,list=>list.filter(r=>r.id!==item.id));
    if(action!==undo||!vscode.workspace.isTrusted)return;
    const candidates=[];
    for(const output of item.outputs)if(await unchanged(output))candidates.push({label:path.basename(output.file),description:path.dirname(output.file),output});
    if(!candidates.length)return vscode.window.showWarningMessage(zh?"副本已修改、移动或删除":"Copies changed, moved or removed");
    const selected=await vscode.window.showQuickPick(candidates,{canPickMany:true,title:zh?"选择未修改的副本，原图不受影响":"Select unchanged copies. Originals are kept."});
    if(!selected?.length)return;
    const trash=zh?"移至回收站":"Move to Trash";
    if(await vscode.window.showWarningMessage(zh?"撤回可能使后续添加的链接失效。确认移至回收站？":"Links added since conversion may break. Move copies to Trash?",
      {modal:true,detail:selected.map(s=>s.output.file).join("\n")},trash)!==trash)return;
    const removed=new Set<string>();
    for(const {output} of selected){
      if(!vscode.workspace.isTrusted||!await unchanged(output))continue;
      try{
        await vscode.workspace.fs.delete(vscode.Uri.file(output.file),{useTrash:true,recursive:false});
        removed.add(output.file);
      }catch{/* Retain failed entries for retry. */}
    }
    await updateHistory(context,list=>list.map(r=>r.id===item.id?{...r,outputs:r.outputs.filter(o=>!removed.has(o.file))}:r));
    void vscode.window.showInformationMessage((zh?"已移动至回收站 ":"Moved to Trash ")+removed.size+"/"+selected.length);
  }catch(error){void vscode.window.showWarningMessage(String(error));}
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
  const created:Output[]=[];
  const id=randomBytes(16).toString("hex"),started=new Date().toLocaleString();
  const save=async(detail:string)=>{
    try{await updateHistory(context,list=>[{id,detail,outputs:created.slice()},...list.filter(r=>r.id!==id)]);}
    catch{void vscode.window.showWarningMessage(zh?"转换记录保存失败":"Could not save conversion record");}
  };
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
        if(!outputs.has(hash)){
          const file=path.join(dir,dest);
          if(path.relative(await realpath(dir),dir))throw Error("Output folder changed");
          await writeFile(file,bytes,{flag:"wx"});
          created.push({file,hash,identity:await identity(file)});
        }
        totalBefore+=originalBytes;
        if(!outputs.has(hash))totalAfter+=bytes.length;
        outputs.set(hash,dest);
        lines.push(name+" → "+dest+" ("+originalBytes+" → "+bytes.length+" B)");
        if(created.length===outputs.size)await save([started+" · "+format,dir,...lines].join("\n"));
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
      await save(detail);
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
