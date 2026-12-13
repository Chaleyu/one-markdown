import * as vscode from "vscode";
import {randomUUID} from "node:crypto";
import path from "node:path";
import {applyReplacementEdits} from "../document/table-formatter";
import type {ReplacementEdit} from "../document/text-lines";

type Plan={file:string;text:string;edits:readonly ReplacementEdit[]};
export async function reviewChanges(root:string,plans:Plan[],title:string,accept:string){
  const preview=vscode.l10n.t("Preview changes");
  const answer=await vscode.window.showWarningMessage(title,{modal:true,
    detail:plans.map(p=>path.relative(root,p.file)+" ("+p.edits.length+")").join("\n")},preview,accept);
  if(answer!==preview)return answer===accept;
  const scheme="om-review-"+randomUUID();
  const content=new Map<string,string>();
  const provider=vscode.workspace.registerTextDocumentContentProvider(scheme,{provideTextDocumentContent(uri){
    return content.get(uri.path)??"";
  }});
  try{
    const choices=plans.map((p,i)=>({label:path.relative(root,p.file),description:String(p.edits.length),i}));
    while(true){
      const pick=await vscode.window.showQuickPick([...choices,{label:vscode.l10n.t("Apply all changes"),description:"",i:-1}],
        {title:vscode.l10n.t("Review proposed changes"),ignoreFocusOut:true});
      if(!pick)return false;
      if(pick.i===-1)return true;
      const plan=plans[pick.i]!;
      const uri=(side:string)=>vscode.Uri.from({scheme,path:"/"+pick.i+"/"+side+".md"});
      const before=uri("before"),after=uri("after");
      content.set(before.path,plan.text);
      content.set(after.path,applyReplacementEdits(plan.text,plan.edits));
      await vscode.commands.executeCommand("vscode.diff",before,after,pick.label,{preview:true,viewColumn:vscode.ViewColumn.Beside});
    }
  }finally{provider.dispose();content.clear();}
}
