import * as vscode from "vscode";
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
  const pick=await vscode.window.showQuickPick([
    {label:fallback,kindId:"default",name:""},
    {label:vscode.l10n.t("Save layout from current settings"),kindId:"save",name:""},
    ...saved.items.map(p=>({label:(p.name===saved.active?"$(check) ":"")+p.name,kindId:"choose",name:p.name})),
    ...(saved.items.length?[{label:vscode.l10n.t("Delete a layout"),kindId:"delete",name:""}]:[])
  ]);
  if(!pick)return;
  let items=saved.items,active=pick.name;
  if(pick.kindId==="save"){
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
