import { markdownGlob, maxDocumentBytes } from "../document/markdown-files";
import { reviewChanges } from "./diff";
import { analysis } from "./writing-worker";
import * as vscode from "vscode";
import path from "node:path";
import { realpath, lstat } from "node:fs/promises";
import { boundedFile, inside } from "../document/local-files";
import { incoming, updateIncoming } from "../document/backlinks";
import { sectionIndex, sectionAt, renameHeading } from "../document/sections";
import { collectHeadings } from "../document/toc";
import { applyReplacementEdits } from "../document/table-formatter";
import type { ReplacementEdit } from "../document/text-lines";

export async function workspaceIndex(document: vscode.TextDocument, root: string,
  action: "headings" | "backlinks" | "rename") {
  const editor = vscode.window.activeTextEditor;
  if (editor?.document !== document) return;
  const target = document.uri.fsPath;
  const source = document.getText();
  const line = editor.selection.active.line;
  if (!inside(root,target) || Buffer.byteLength(source) > maxDocumentBytes) {
    throw new Error(vscode.l10n.t("Maximum document size is 2 MiB."));
  }
  const changes = new Map<string,{text:string; edits: ReplacementEdit[]}>();
  const picks: {label:string;description:string;file:string;line:number;text:string}[] = [];
  const slugs = new Map<string,string>();
  let explicit = new Set<string>();
  if (action === "rename") {
    const index = sectionIndex(source);
    const section = sectionAt(source,line,index);
    if (!section) throw new Error(vscode.l10n.t("Place the cursor in a section."));
    const name = await vscode.window.showInputBox({title:vscode.l10n.t("Rename in indexed Markdown files"), value:section.heading.text});
    if (!name || name.trim() === section.heading.text) return;
    const edits = renameHeading(source,line,name,index);
    if (!edits) throw new Error(vscode.l10n.t("Use a plain heading and resolve ambiguous anchors first."));
    const after = collectHeadings(applyReplacementEdits(source,edits));
    index.headings.forEach((h,i) => slugs.set(h.slug,after[i]!.slug));
    explicit = index.explicit;
    changes.set(target,{text:source,edits});
  }
  const stale = () => new Error(vscode.l10n.t("Document changed. Run the command again."));
  const count = await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,
    title:vscode.l10n.t("Indexing Markdown files"), cancellable:true}, async (_,token) => {
    const records = await scanWorkspace(root,token,target);
    for (const {file,text,entry} of records) {
      if (token.isCancellationRequested) throw new vscode.CancellationError();
      if (file === target && text !== source) throw stale();
      const label = (line:number) => path.relative(root,file) + ":" + (line + 1);
      if (action === "headings") {
        for (const h of entry.headings) picks.push({label:h.text,description:label(h.line),line:h.line,file,text});
      } else {
        const refs = incoming(root,file,target,text,entry.links);
        if (action === "backlinks") {
          if (file === target) continue;
          for (const {link} of refs.matches) picks.push({label:label(link.line),description:link.href,line:link.line,file,text});
        } else {
          const edits = updateIncoming(text,refs,slugs,explicit);
          if (!edits) throw new Error(vscode.l10n.t("Cannot update an ambiguous reference in {0}.",file));
          if (edits.length) changes.set(file,{text,edits:[...changes.get(file)?.edits ?? [],...edits]});
        }
      }
    }
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    return records.length;
  });
  if (action !== "rename") {
    if (!picks.length) return vscode.window.showInformationMessage(vscode.l10n.t("No matching headings or backlinks."));
    const pick = await vscode.window.showQuickPick(picks,{matchOnDescription:true});
    if (!pick) return;
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(pick.file));
    if (doc.getText() !== pick.text) throw stale();
    await vscode.window.showTextDocument(doc,{selection:new vscode.Range(pick.line,0,pick.line,0)});
    return;
  }
  const accept = vscode.l10n.t("Apply workspace edit");
  if (!await reviewChanges(root,[...changes].map(([file,data])=>({file,...data})),
    vscode.l10n.t("Apply changes to {0} of {1} indexed files? Excluded files are not checked.",changes.size,count),accept)) return;
  const edit = new vscode.WorkspaceEdit();
  const opened = [];
  for (const [file,{text,edits}] of changes) {
    if (path.relative(await realpath(file),file)) throw stale();
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    opened.push({doc,text});
    for (const e of edits) edit.replace(doc.uri,new vscode.Range(doc.positionAt(e.start),doc.positionAt(e.end)),e.newText);
  }
  if (!vscode.workspace.isTrusted || document.isClosed || document.getText() !== source || opened.some(({doc,text}) => doc.isClosed || doc.getText() !== text)) throw stale();
  if (!await vscode.workspace.applyEdit(edit)) throw new Error(vscode.l10n.t("The editor rejected the change."));
}

export async function scanWorkspace(root:string,token:vscode.CancellationToken,target?:string) {
  return readIndex(root,token,target);
}

// Explorer snapshots are read-only. Edits and exports always use a fresh scan.
export class ExplorerIndex {
  private root="";
  private records=new Map<string,{file:string;entry:ReturnType<typeof import("../document/catalog").catalogEntry>;bytes:number}>();
  private dirty=new Set<string>();
  private expires=0;
  invalidate(file?:string){
    if(!file)this.expires=0;
    else this.dirty.add(file);
  }
  async read(root:string,token:vscode.CancellationToken){
    if(!vscode.workspace.isTrusted)throw new Error(vscode.l10n.t("Open a trusted local workspace folder."));
    const full=root!==this.root||Date.now()>=this.expires||this.dirty.size>64;
    const changed=[...this.dirty].filter(file=>this.records.has(file));
    if(!full&&!changed.length)return [...this.records.values()];
    this.dirty.clear();
    this.expires=0;
    const result=await readIndex(root,token,undefined,full?undefined:changed);
    if(token.isCancellationRequested)throw new vscode.CancellationError();
    const records:typeof this.records=full?new Map():this.records;
    for(const {file,text,entry} of result)records.set(file,{file,entry,bytes:Buffer.byteLength(text)});
    if([...records.values()].reduce((n,r)=>n+r.bytes,0)>16777216)throw Error("16 MiB index limit");
    this.records=records;this.root=root;this.expires=Date.now()+30000;
    return [...records.values()];
  }
}

async function readIndex(root:string,token:vscode.CancellationToken,target?:string,subset?:string[]) {
  if (!vscode.workspace.isTrusted) throw new Error(vscode.l10n.t("Open a trusted local workspace folder."));
  const records = [];
  const stale = () => new Error(vscode.l10n.t("Document changed. Run the command again."));
  const limit = () => new Error(vscode.l10n.t("Index limit exceeded (10000 files or 16 MiB)."));
    const buffers = new Map(vscode.workspace.textDocuments.filter(doc=>doc.uri.scheme==="file").map(doc=>[doc.uri.fsPath,doc]));
    const found = subset?subset.map(fsPath=>({fsPath})):await vscode.workspace.findFiles(new vscode.RelativePattern(root, markdownGlob), "**/{.git,node_modules}/**", 10001, token);
    const files = new Set([...(target ? [target] : []),...found.map(f => f.fsPath)]);
    if (files.size > 10000) throw limit();
    const checked=new Map<string,Promise<boolean>>();
    function validDirectory(file:string){
      const dir=path.dirname(file);
      let check=checked.get(dir);
      if(!check){
        check=realpath(dir).then(actual=>!path.relative(actual,dir));
        checked.set(dir,check);
      }
      return check;
    }
    const cacheKey=async (file:string)=>{
      const info=await lstat(file,{bigint:true});
      if(!info.isFile())throw stale();
      if(info.size>BigInt(maxDocumentBytes))throw limit();
      return [info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join("/");
    };
    let remaining = 16 * 1024 * 1024;
    const paths=[...files];
    const { analyze, readStamps, workspaceCatalog } = analysis();
    const catalog = workspaceCatalog();
    const stamps=await readStamps(root,paths,token).catch(()=>{
      if(token.isCancellationRequested)throw new vscode.CancellationError();
      throw stale();
    });
    for(let i=0;i<paths.length;i+=64){
      if(token.isCancellationRequested)throw new vscode.CancellationError();
      if(stamps){
        let hit=true;
        const begin=records.length;
        let bytes=0;
        for(let j=i;j<Math.min(i+64,paths.length);j++){
          const file=paths[j]!;
          const cached=catalog.snapshot(file,stamps[j]!);
          if(!cached||buffers.has(file)){hit=false;break;}
          if (cached.bytes > maxDocumentBytes) throw limit();
          bytes += cached.bytes;
          records.push({file,text:cached.text,entry:cached.value});
        }
        if(hit){
          if ((remaining -= bytes) < 0) throw limit();
          continue;
        }
        records.length=begin;
      }
      const batch=await Promise.all(paths.slice(i,i+64).map(async (file,index)=>{
      if (token.isCancellationRequested) throw new vscode.CancellationError();
      if (!stamps&&(!inside(root,file)||!await validDirectory(file)))throw stale();
      const opened = buffers.get(file);
      let text:string, stamp:string|undefined;
      if(opened && !opened.isClosed){
        if(path.relative(await realpath(file),file))throw stale();
        text=opened.getText();
      }
      else {
        stamp=stamps?.[i+index]??await cacheKey(file);
        const cached=catalog.diskText(file,stamp);
        if(cached!==undefined)text=cached;
        else {
          const bytes=Number(stamp.split("/")[2]);
          if(bytes>maxDocumentBytes||(remaining-=bytes)<0)throw limit();
          text=new TextDecoder("utf-8",{fatal:true}).decode(await boundedFile(root,file,bytes));
          remaining+=bytes;
          if(stamp!==await cacheKey(file))throw stale();
        }
      }
      if (token.isCancellationRequested) throw new vscode.CancellationError();
      const size=Buffer.byteLength(text);
      if ((remaining-=size)<0||size>maxDocumentBytes)throw limit();
      return {file,text,stamp,size};
      }));
      const missing=batch.filter(b=>!catalog.hasText(b.file,b.text));
      const entries=missing.length?await analyze("batch","",token,{texts:missing.map(m=>m.text)}):[];
      const parsed=new Map(missing.map((m,k)=>[m.file,entries[k]!]));
      for(const {file,text,stamp,size} of batch){
        const entry=await catalog.get(file,text,async()=>parsed.get(file)??await analyze("catalog",text,token),stamp,size);
        records.push({file,text,entry});
      }
    }
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    return records;
}
