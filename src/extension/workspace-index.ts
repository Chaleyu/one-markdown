import type { RecordEntry } from "../document/catalog";
import { reviewChanges } from "./diff";
import { analysis } from "./writing-worker";
import * as vscode from "vscode";
import path from "node:path";
import { realpath, lstat } from "node:fs/promises";
import { boundedFile, inside, markdownGlob, maxDocumentBytes } from "../document/local-files";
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
  const records: (RecordEntry & { text: string })[] = [];
  const stale = () => new Error(vscode.l10n.t("Document changed. Run the command again."));
  const limit = () => new Error(vscode.l10n.t("Index limit exceeded (10000 files or 16 MiB)."));
  const buffers = new Map(vscode.workspace.textDocuments.filter(doc=>doc.uri.scheme==="file").map(doc=>[doc.uri.fsPath,doc]));
  const found = subset?subset.map(fsPath=>({fsPath})):await vscode.workspace.findFiles(new vscode.RelativePattern(root, markdownGlob), "**/{.git,node_modules}/**", 10001, token);
  const files = new Set<string>();
  if (target) files.add(target);
  for (const file of found) files.add(file.fsPath);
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
  function reserve(bytes: number) {
    if (bytes > maxDocumentBytes || (remaining -= bytes) < 0) throw limit();
  }
  function reuse(index: number, stamp: string) {
    const file = paths[index]!;
    const cached = catalog.snapshot(file, stamp);
    if (!cached) return false;
    reserve(cached.bytes);
    records[index] = { file, text: cached.text, entry: cached.value };
    return true;
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  async function read(index: number) {
    const file = paths[index]!;
    if (!stamps && (!inside(root, file) || !await validDirectory(file))) throw stale();
    const opened = buffers.get(file);
    let text: string, stamp: string | undefined;
    if (opened && !opened.isClosed) {
      if (path.relative(await realpath(file), file)) throw stale();
      text = opened.getText();
    } else {
      stamp = stamps?.[index] ?? await cacheKey(file);
      if (!stamps && reuse(index, stamp)) return;
      const bytes = Number(stamp.split("/")[2]);
      reserve(bytes);
      text = decoder.decode(await boundedFile(root, file, bytes));
      remaining += bytes;
      if (stamp !== await cacheKey(file)) throw stale();
    }
    const size = Buffer.byteLength(text);
    reserve(size);
    const entry = catalog.lookup(file, text, stamp);
    if (entry) records[index] = { file, text, entry };
    else return { index, file, text, stamp, size };
  }
  for (let start = 0; start < paths.length; start += 64) {
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    const pending = [];
    for (let i = start; i < Math.min(start + 64, paths.length); i++) {
      if (stamps && !buffers.has(paths[i]!) && reuse(i, stamps[i]!)) continue;
      pending.push(i);
    }
    if (!pending.length) continue;
    const missing = (await Promise.all(pending.map(read))).filter(item => item !== undefined);
    if (!missing.length) continue;
    const entries = await analyze("batch", "", token, { texts: missing.map(item => item.text) });
    missing.forEach(({ index, file, text, stamp, size }, i) => {
      const entry = catalog.store(file, text, entries[i]!, stamp, size);
      records[index] = { file, text, entry };
    });
  }
  if (token.isCancellationRequested) throw new vscode.CancellationError();
  return records;
}
