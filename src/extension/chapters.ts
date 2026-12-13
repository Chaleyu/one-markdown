import path from "node:path";
import { realpath } from "node:fs/promises";
import {bibEntries,references} from "../document/bibliography";
import {boundedFile, inside } from "../document/local-files";
import * as vscode from "vscode";
import { markdownFile, maxDocumentBytes } from "../document/resource-audit";

export async function chooseChapters(state: vscode.Memento): Promise<vscode.TextDocument[] | undefined> {
  if (!vscode.workspace.isTrusted) throw new Error(vscode.l10n.t("Select files in a trusted workspace."));
  const active = vscode.window.activeTextEditor?.document.uri;
  const folder = active && vscode.workspace.getWorkspaceFolder(active);
  const chapters = folder?.uri.scheme === "file"
    ? vscode.workspace.getConfiguration("oneMarkdown",folder.uri).get<string[]>("book.chapters",[]) : [];
  let configured: vscode.Uri[] | undefined;
  if (folder && Array.isArray(chapters) && chapters.length) {
    const use = vscode.l10n.t("Use configured chapters");
    const choice = await vscode.window.showInformationMessage(
      vscode.l10n.t("Use {0} configured chapters in this order?",chapters.length),
      {modal:true,detail:chapters.join("\n")},use,vscode.l10n.t("Select other files"));
    if (!choice) return;
    if (choice === use) {
      if (chapters.length < 2 || chapters.length > 64) throw new Error(vscode.l10n.t("Choose 2–64 Markdown documents."));
      configured = [];
      const root = await realpath(folder.uri.fsPath);
      const seen = new Set<string>();
      const invalid = () => new Error(vscode.l10n.t("Choose distinct local chapter paths inside this folder."));
      for (const name of chapters) {
        if (typeof name !== "string" || path.isAbsolute(name) || !markdownFile.test(name)) throw invalid();
        const file = path.resolve(root,name);
        if (!inside(root,file)) throw invalid();
        const actual = await realpath(file);
        if (!inside(root,actual) || seen.has(actual)) throw invalid();
        seen.add(actual);
        configured.push(vscode.Uri.file(actual));
      }
    }
  }
  const files = configured ?? await vscode.window.showOpenDialog({
    canSelectMany: true,
    filters: { Markdown: ["md", "markdown", "mdown", "mkd", "mdwn"] },
    openLabel: vscode.l10n.t("Select PDF chapters")
  });
  if (!files?.length) return;
  if (files.length < 2 || files.length > 64) throw new Error(vscode.l10n.t("Choose 2–64 Markdown documents."));
  const remaining = configured ? [] : [...files].sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const key = "oneMarkdown.chapterOrder";
  const saved = state.get<string[]>(key, []);
  if (saved.length === remaining.length && remaining.every(uri => saved.includes(uri.toString()))) {
    remaining.sort((a,b) => saved.indexOf(a.toString()) - saved.indexOf(b.toString()));
  }
  const ordered: vscode.Uri[] = configured ?? [];
  while (remaining.length > 1) {
    const choices = remaining.map((uri, index) => ({
      label: vscode.workspace.asRelativePath(uri), index
    }));
    const selected = await vscode.window.showQuickPick([
      { label: vscode.l10n.t("$(check) Use remaining files in the order shown"), index: -1 }, ...choices
    ], {
      title: vscode.l10n.t("Choose chapter {0} of {1}", ordered.length + 1, files.length),
      placeHolder: vscode.l10n.t("Choose the next chapter or accept the order below")
    });
    if (!selected) return;
    if (selected.index === -1) break;
    ordered.push(...remaining.splice(selected.index, 1));
  }
  ordered.push(...remaining);
  let size = 0;
  const documents: vscode.TextDocument[] = [];
  for (const uri of ordered) {
    if (uri.scheme !== "file" || !markdownFile.test(uri.path)) throw new Error(vscode.l10n.t("Choose local Markdown files."));
    if ((await vscode.workspace.fs.stat(uri)).size > maxDocumentBytes) throw new Error(vscode.l10n.t("Maximum document size is 2 MiB."));
    const doc = await vscode.workspace.openTextDocument(uri);
    if (doc.languageId !== "markdown") throw new Error("Expected Markdown: " + uri.fsPath);
    size += Buffer.byteLength(doc.getText());
    if (size > 5*maxDocumentBytes) throw new Error(vscode.l10n.t("The combined Markdown exceeds 10 MiB."));
    documents.push(doc);
  }
  await state.update(key, ordered.map(uri => uri.toString()));
  return documents;
}

import {reviewChanges} from "./diff";
import {chapterOffsets,figurePlan,equationTargets,bookNumbering,bookReport,chapters as outline} from "../document/technical";
import {anchorDestination} from "../document/local-links";
import {activeSourceEditor} from "./table-editing-service";

export async function bookTools(state:vscode.Memento){
  const editor=activeSourceEditor();
  if(!editor||editor.document.uri.scheme!=="file"||editor.selections.length!==1)return;
  const {document,selection}=editor,version=document.version,zh=vscode.env.language==="zh-cn";
  try{
    const mode=await vscode.window.showQuickPick([
      {label:zh?"插入 BibTeX 引文":"Insert BibTeX citation",type:"cite"},
      {label:zh?"生成全书参考文献":"Generate book references",type:"bookBib"},
      {label:zh?"生成已引用文献列表":"Generate cited references",type:"bib"},
      {label:zh?"插入 Git 提交短标识":"Insert short Git commit ID",type:"version"},
      {label:zh?"插入跨章引用":"Insert chapter reference",type:"link"},
      {label:zh?"插入全书编号目录":"Insert numbered book contents",type:"index"},
      {label:zh?"全书连续编号（图、表、公式）":"Number book figures, tables and equations",type:"number"},
      {label:zh?"逐章检查文档":"Review all chapters",type:"report"},
      {label:zh?"保存章节顺序到工作区文件夹":"Save chapter order to workspace folder",type:"save"}
    ]);
    if(!mode)return;
    if(!vscode.workspace.isTrusted)throw Error(vscode.l10n.t("Select files in a trusted workspace."));
    if(["version","cite","bib","bookBib"].includes(mode.type)){
      let value:string;
      if(mode.type==="version"){
        type Git={getAPI(v:number):{getRepository(uri:vscode.Uri):{state:{HEAD?:{commit?:string}}}|null}};
        const api=(await vscode.extensions.getExtension<Git>("vscode.git")?.activate())?.getAPI(1);
        const hash=api?.getRepository(document.uri)?.state.HEAD?.commit;
        if(!hash||!/^[\da-f]{40,64}$/i.test(hash))throw Error("No Git commit available");
        value=hash.slice(0,12);
      }else{
        const files=await vscode.window.showOpenDialog({filters:{BibTeX:["bib"]},canSelectMany:true});
        if(!files?.length)return;
        if(files.length>8||files.some(f=>f.scheme!=="file"))throw Error("Select up to 8 local BibTeX files");
        const sources:string[]=[];
        for(const uri of files){
          const data=await boundedFile(await realpath(path.dirname(uri.fsPath)),uri.fsPath,1048576);
          sources.push(data.toString("utf8"));
        }
        const entries=bibEntries(sources);
        if(mode.type==="bookBib"){
          const docs=await chooseChapters(state);
          if(!docs)return;
          value="\n\n"+references(docs.map(d=>d.getText()),entries)+"\n";
        }else if(mode.type==="cite"){
          const pick=await vscode.window.showQuickPick([...entries].map(([label,description])=>({label,description})),{matchOnDescription:true});
          if(!pick)return;
          if(!/^[\p{L}\p{M}\p{N}_:./+!?&-]+$/u.test(pick.label))throw Error("Citation key cannot be represented in Markdown");
          value="[@"+pick.label+"]";
        }else value="\n\n"+references(document.getText(),entries)+"\n";
      }
      if(!vscode.workspace.isTrusted||document.version!==version||activeSourceEditor()!==editor||!editor.selection.isEqual(selection))
        throw Error(vscode.l10n.t("The editor changed. Run the command again."));
      if(!await editor.edit(b=>b.replace(selection,value)))throw Error(vscode.l10n.t("The editor rejected the change."));
      return;
    }
    const docs=await chooseChapters(state);
    if(!docs)return;
    if(mode.type==="save"){
      const folder=vscode.workspace.getWorkspaceFolder(document.uri);
      if(!folder||docs.some(d=>!inside(folder.uri.fsPath,d.uri.fsPath)))throw Error(vscode.l10n.t("Choose distinct local chapter paths inside this folder."));
      const paths=docs.map(d=>path.relative(folder.uri.fsPath,d.uri.fsPath).split(path.sep).join("/"));
      const ok=zh?"保存":"Save";
      if(await vscode.window.showInformationMessage("oneMarkdown.book.chapters",{modal:true,detail:paths.join("\n")},ok)===ok)
        await vscode.workspace.getConfiguration("oneMarkdown",folder.uri).update("book.chapters",paths,vscode.ConfigurationTarget.WorkspaceFolder);
      return;
    }
    const versions=docs.map(d=>d.version);
    if(mode.type==="number"){
      const sources=docs.map(d=>d.getText());
      const changes=bookNumbering(sources,zh,docs.map(d=>d.uri.fsPath));
      const plans=docs.map((d,i)=>({file:d.uri.fsPath,text:sources[i]!,edits:changes[i]!})).filter(p=>p.edits.length);
      if(!plans.length)return vscode.window.showInformationMessage(zh?"编号已是最新":"Numbering is current");
      if(!await reviewChanges(path.dirname(document.uri.fsPath),plans,mode.label,vscode.l10n.t("Apply all changes")))return;
      if(!vscode.workspace.isTrusted||docs.some((d,i)=>d.isClosed||d.version!==versions[i]))throw Error(vscode.l10n.t("The editor changed. Run the command again."));
      const edit=new vscode.WorkspaceEdit();
      docs.forEach((d,i)=>changes[i]!.forEach(e=>edit.replace(d.uri,new vscode.Range(d.positionAt(e.start),d.positionAt(e.end)),e.newText)));
      if(!await vscode.workspace.applyEdit(edit))throw Error(vscode.l10n.t("The editor rejected the change."));
      return;
    }
    const reports=mode.type==="report"?bookReport(docs.map(doc=>({file:doc.uri.fsPath,text:doc.getText(),
      rules:vscode.workspace.getConfiguration("oneMarkdown",doc.uri).get<string[]>("terms",[])})),zh):[];
    const offsets=mode.type==="link"?chapterOffsets(docs.map(d=>d.getText()),zh):[];
    const items=docs.flatMap((doc,i)=>{
      const rel=path.relative(path.dirname(document.uri.fsPath),doc.uri.fsPath);
      if(path.isAbsolute(rel))throw Error(vscode.l10n.t("Choose distinct local chapter paths inside this folder."));
      const href=rel.split(path.sep).map(p=>encodeURIComponent(p).replaceAll("(","%28").replaceAll(")","%29")).join("/");
      const source=doc.getText();
      if(mode.type==="report")return reports[i]!.map(h=>({...h,doc,description:rel,link:""}));
      const targets=outline(source);
      if(mode.type==="link"){
        targets.push(...equationTargets(source),...figurePlan(source,zh,offsets[i]).existing);
      }
      return targets.map(h=>{
        const label=(i+1)+"."+h.label;
        const link="["+label.replace(/[\\[\]*_~\x60<>]/g,"\\$&")+"]("+anchorDestination(href,h.slug)+")";
        return {label,line:h.line,doc,description:rel,link};
      });
    });
    if(!items.length)return vscode.window.showInformationMessage(zh?"没有匹配项":"No entries");
    const pick=mode.type==="index"?undefined:await vscode.window.showQuickPick(items,{matchOnDescription:true});
    if(!pick&&mode.type!=="index")return;
    if(docs.some((d,i)=>d.isClosed||d.version!==versions[i])||document.version!==version||editor!==activeSourceEditor()||!editor.selection.isEqual(selection))
      throw Error(vscode.l10n.t("The editor changed. Run the command again."));
    if(mode.type==="report"&&pick){
      const location=new vscode.Position(pick.line,"column" in pick?Number(pick.column??0):0);
      return await vscode.window.showTextDocument(pick.doc,{selection:new vscode.Range(location,location)});
    }
    const value=pick?.link??items.map(h=>"- "+h.link).join("\n")+"\n";
    if(!await editor.edit(b=>b.replace(selection,value)))throw Error(vscode.l10n.t("The editor rejected the change."));
  }catch(error){void vscode.window.showWarningMessage(String(error));}
}
