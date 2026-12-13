import { applyReplacementEdits } from "../document/table-formatter";
import { reviewChanges } from "./diff";
import * as vscode from "vscode";
import path from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { scanWorkspace } from "./workspace-index";
import { imageReferences } from "../document/catalog";
import { imageChanges } from "../document/backlinks";
import { validImagePrefix } from "../document/organize-images";

export async function renameImage(root:string) {
  const records = await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,
    title:vscode.l10n.t("Indexing Markdown files"),cancellable:true},(_,token)=>scanWorkspace(root,token));
  const images = imageReferences(root,records);
  if (!images.size) return vscode.window.showInformationMessage(vscode.l10n.t("No inline images to organize. Skipped {0} local references.",0));
  const pick = await vscode.window.showQuickPick([...images].map(([file,refs])=>({
    file,label:path.relative(root,file),description:String(refs.length)
  })),{title:vscode.l10n.t("Choose a referenced local image")});
  if (!pick) return;
  const from = pick.file;
  const invalid = () => new Error(vscode.l10n.t("Image changed, is linked or is not a regular file."));
  const identity = async () => {
    const s = await lstat(from,{bigint:true});
    if (s.nlink !== 1n || !s.isFile() || path.relative(await realpath(from),from)) throw invalid();
    return [s.dev,s.ino,s.size,s.ctimeNs].join("/");
  };
  const before = await identity();
  const name = await vscode.window.showInputBox({title:vscode.l10n.t("New filename without extension"),
    value:path.parse(from).name,validateInput:v=>validImagePrefix.test(v)?undefined:
      vscode.l10n.t("Use letters, numbers, hyphens or underscores (1–48 characters).")});
  if (!name) return;
  const to = path.join(path.dirname(from),name+path.extname(from));
  if (to === from) return;
  const files = new Set(images.get(from)!.map(r=>r.file));
  const plans = records.filter(r=>files.has(r.file)).map(({file,text})=>{
    const edits = imageChanges(root,file,text,from,to);
    if (!edits?.length) throw new Error(vscode.l10n.t("Cannot update an ambiguous reference in {0}.", file));
    return {file,text,edits};
  });
  const ok = vscode.l10n.t("Rename image");
  if (!await reviewChanges(root,plans,vscode.l10n.t("Rename {0} to {1} and update {2} files? Only indexed Markdown links are included.",
    path.basename(from),path.basename(to),plans.length),ok)) return;
  const edit = new vscode.WorkspaceEdit();
  const docs = [];
  for (const {file,text,edits} of plans) {
    if (path.relative(await realpath(file),file)) throw invalid();
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    docs.push({doc,text,expected:applyReplacementEdits(text,edits)});
    for (const e of edits) edit.replace(doc.uri,new vscode.Range(doc.positionAt(e.start),doc.positionAt(e.end)),e.newText);
  }
  if (await lstat(to).catch(error=>{if(error.code!=="ENOENT") throw error;})) {
    throw new Error(vscode.l10n.t("Image name conflict. No existing image was overwritten."));
  }
  if (await identity()!==before || !vscode.workspace.isTrusted) throw invalid();
  if (docs.some(({doc,text})=>doc.isClosed || doc.getText()!==text)) throw new Error(vscode.l10n.t("Document changed. Run the command again."));
  edit.renameFile(vscode.Uri.file(from),vscode.Uri.file(to),{overwrite:false});
  try {
    if (!await vscode.workspace.applyEdit(edit)) throw invalid();
  } catch {
    // A mixed workspace edit can stop after the text edits. Never overwrite concurrent edits.
    const recovery = new vscode.WorkspaceEdit();
    const unchanged = await identity().catch(()=>undefined)===before &&
      await lstat(to).then(()=>false,e=>e.code==="ENOENT");
    if (!unchanged || !vscode.workspace.isTrusted ||
        docs.some(({doc,text,expected})=>doc.isClosed || ![text,expected].includes(doc.getText()))) {
      throw new Error(vscode.l10n.t("Rename interrupted. Check the image and links before retrying."));
    }
    for (const {doc,text,expected} of docs) if(doc.getText()===expected) {
      recovery.replace(doc.uri,new vscode.Range(doc.positionAt(0),doc.positionAt(expected.length)),text);
    }
    if (recovery.size && !await vscode.workspace.applyEdit(recovery))
      throw new Error(vscode.l10n.t("Rename interrupted. Check the image and links before retrying."));
    throw new Error(vscode.l10n.t("Rename failed. Original links retained."));
  }
}
