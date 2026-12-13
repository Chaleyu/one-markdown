import * as vscode from "vscode";
import {resolvePaperTheme} from "../export/paper";
import {compilerInfo,type Backend} from "../typst/compiler";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import type {ExportPaperTheme} from "../export/types";

type Profile={name:string;paper:Partial<ExportPaperTheme>};
type State={items:Profile[];active?:string};
const key="oneMarkdown.pdfLayouts";
export function activeLayout(state?:vscode.Memento) {
  const saved=state?.get<State>(key);
  return saved?.items.find(item=>item.name===saved.active)?.paper;
}

export async function layouts(state:vscode.Memento,read:()=>Partial<ExportPaperTheme>) {
  const saved=state.get<State>(key,{items:[]});
  const fallback=vscode.l10n.t("Follow current settings");
  const zh=vscode.env.language==="zh-cn";
  const builtins:Profile[]=[
    {name:zh?"技术规格书":"Specification",paper:{cover:true,contents:true,numberHeadings:true,figureList:true,breakBeforeH1:true,pageNumbers:true}},
    {name:zh?"寄存器手册":"Register manual",paper:{cover:true,contents:true,numberHeadings:true,margin:"14mm",fontSizePt:9,pageNumbers:true}},
    {name:zh?"测试报告":"Test report",paper:{cover:true,plainCover:true,heading:"#006554",pageNumberFormat:"page-of-total",pageNumbers:true}},
    {name:zh?"简洁文档":"Minimal",paper:{cover:false,contents:false,heading:"#222222",fontSizePt:11}}
  ];
  const pick=await vscode.window.showQuickPick([
    {label:zh?"创建排版方案":"Create layout",kindId:"wizard",name:""},
    {label:zh?"检查排版字体":"Check layout fonts",kindId:"fonts",name:""},
    {label:zh?"导入 JSON 排版模板":"Import JSON layout",kindId:"import",name:""},
    ...builtins.map(p=>({label:p.name,kindId:"builtin",name:p.name})),
    {label:fallback,kindId:"default",name:""},
    {label:vscode.l10n.t("Save layout from current settings"),kindId:"save",name:""},
    ...saved.items.map(p=>({label:(p.name===saved.active?"$(check) ":"")+p.name,kindId:"choose",name:p.name})),
    ...(saved.items.length?[{label:vscode.l10n.t("Delete a layout"),kindId:"delete",name:""}]:[])
  ]);
  if(!pick)return;
  let items=saved.items,active=pick.name;
  if(pick.kindId==="fonts"){
    try{await checkFonts({...read(),...activeLayout(state)});}catch(error){void vscode.window.showWarningMessage(String(error));}
    return;
  }
  if(pick.kindId==="wizard"){
    const name=(await vscode.window.showInputBox({title:zh?"方案名称":"Layout name",
      validateInput:s=>s.trim()&&s.length<=64&&!items.some(p=>p.name===s.trim())?null:vscode.l10n.t("Choose a unique name of 1–64 characters.")}))?.trim();
    if(!name)return;
    const pageSize=await vscode.window.showQuickPick(["a3","a4","a5","us-letter"],{title:zh?"纸张":"Paper"});
    if(!pageSize)return;
    const margin=await vscode.window.showQuickPick(["10mm","14mm","18mm","22mm","25mm"],{title:zh?"页边距":"Margins"});
    if(!margin)return;
    const font=await vscode.window.showQuickPick(["9","10","10.5","11","12","14"],{title:zh?"正文字号 (pt)":"Font size (pt)"});
    if(!font)return;
    const keys=["cover","contents","pageNumbers","numberHeadings","figureList","breakBeforeH1"] as const;
    const current=read();
    const flags=await vscode.window.showQuickPick(keys.map((key,i)=>({key,label:zh?["封面","目录","页码","标题编号","图表目录","一级标题分页"][i]!:key,picked:!!current[key]})),
      {canPickMany:true,title:zh?"选择排版选项":"Layout options"});
    if(!flags)return;
    const paper={pageSize:pageSize as ExportPaperTheme["pageSize"],margin,fontSizePt:Number(font),...Object.fromEntries(keys.map(key=>[key,flags.some(f=>f.key===key)]))};
    const ok=zh?"保存并应用":"Save and apply";
    if(await vscode.window.showInformationMessage(name,{modal:true,detail:[pageSize,margin,font+" pt",...flags.map(f=>f.label)].join(" · ")},ok)!==ok)return;
    active=name;items=[...items,{name,paper}];
  }else if(pick.kindId==="builtin"||pick.kindId==="import"){
    try{
      let profile=builtins.find(b=>b.name===pick.name);
      if(!profile){
        const file=(await vscode.window.showOpenDialog({filters:{JSON:["json"]},canSelectMany:false}))?.[0];
        if(!file)return;
        if((await vscode.workspace.fs.stat(file)).size>65536)throw Error("Layout exceeds 64 KiB");
        const raw=JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(file)));
        profile=readLayout(raw);
      }
      if(items.some(p=>p.name===profile.name&&JSON.stringify(p.paper)!==JSON.stringify(profile.paper)))throw Error("Layout name already exists");
      active=profile.name;
      if(!items.some(p=>p.name===active))items=[...items,profile];
    }catch(error){void vscode.window.showWarningMessage(String(error));return;}
  }else if(pick.kindId==="save"){
    const name=await vscode.window.showInputBox({title:vscode.l10n.t("Name this layout"),
      validateInput:n=>n.trim() && n.length<=64 && !items.some(p=>p.name===n.trim())?undefined:
        vscode.l10n.t("Choose a unique name of 1–64 characters.")});
    if(!name)return;
    const paper=read();
    // Keep project metadata and watermark text live, outside saved layouts.
    for(const k of ["title","author","keywords","subtitle","watermark","footer","header"] as const) Reflect.deleteProperty(paper,k);
    items=[...items,{name:name.trim(),paper}];
    active=name.trim();
  }else if(pick.kindId==="delete"){
    const name=await vscode.window.showQuickPick(items.map(p=>p.name));
    if(!name)return;
    items=items.filter(p=>p.name!==name);
    active=saved.active===name?"":saved.active??"";
  }
  await state.update(key,{items,active});
  void vscode.window.showInformationMessage(vscode.l10n.t("Active PDF layout: {0}",active||fallback));
}

function readLayout(value:Profile){
  if(typeof value?.name!=="string"||!value.name.trim()||value.name.length>64||!value.paper)throw Error("Expected name and paper");
  const flags=["cover","plainCover","contents","numberHeadings","pageNumbers","breakBeforeH1","figureList"];
  for(const [k,v] of Object.entries(value.paper)){
    const valid=flags.includes(k)?typeof v==="boolean":k==="fontSizePt"?typeof v==="number":
      k==="pageSize"?["a3","a4","a5","us-letter"].includes(String(v))&&typeof v==="string":
      k==="margin"?typeof v==="string"&&/^\d{1,2}(\.\d+)?(mm|pt)$/.test(v):
      ["foreground","background","heading","accent","tableHeader"].includes(k)&&typeof v==="string";
    if(!valid)throw Error("Unsupported layout property: "+k);
  }
  resolvePaperTheme(value.paper);
  return value;
}
async function checkFonts(layout:Partial<ExportPaperTheme>){
  if(!vscode.workspace.isTrusted)throw Error("Trusted workspace required");
  const paper=resolvePaperTheme(layout);
  const mode=vscode.workspace.getConfiguration("mde.export").get<Backend>("compiler","auto");
  const {file}=await compilerInfo(vscode.extensions.getExtension("myriad-dreamin.tinymist")?.extensionPath,mode);
  const dir=await mkdtemp(path.join(tmpdir(),"om-fonts-"));
  const fonts=[paper.bodyFontFamily,paper.monoFontFamily,paper.mathFontFamily];
  try{
    const code=fonts.map(f=>"#text(font: "+JSON.stringify(f)+")[ABC 012]").join("\n\n");
    await writeFile(path.join(dir,"probe.typ"),code);
    const extension=vscode.extensions.getExtension("chale.one-markdown")!;
    const {stderr}=await promisify(execFile)(file,["compile","--root",".","--font-path",path.join(extension.extensionPath,"assets/fonts"),"probe.typ","probe.pdf"],{cwd:dir,timeout:15000,maxBuffer:65536});
    void vscode.window.showInformationMessage(fonts.join(" · "),{modal:true,detail:stderr.trim()||(vscode.env.language==="zh-cn"?"编译器未报告字体告警":"No compiler font warnings")});
  }finally{await rm(dir,{force:true,recursive:true});}
}
