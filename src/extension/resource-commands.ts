import { imageReferences } from "../document/catalog";
import {boundedFile} from "../document/local-files";
import { svgDimensions,imagePrefix } from "../document/png";
import { renameImage } from "./rename-image";
import { reviewChanges } from "./diff";
import { movedLinks,imageChanges } from "../document/backlinks";
import { workspaceIndex,scanWorkspace } from "./workspace-index";
import path from "node:path";
import { realpath } from "node:fs/promises";
import * as vscode from "vscode";

import { planImages, copyImages, validImagePrefix } from "../document/organize-images";
import { isSupportedImagePath } from "../document/image-insertion";
import { anchorDestination, inside, linkPath, planLinkRepair } from "../document/local-links";
import {
  auditLinks, imageInventory, markdownFile, maxDocumentBytes, type LinkFinding
} from "../document/resource-audit";
import { applyDocumentEdits } from "./workspace-edit";

function openBuffers(root: string): Map<string, string> {
  return new Map(vscode.workspace.textDocuments
    .filter(doc => doc.uri.scheme === "file" && doc.isDirty && inside(root, doc.uri.fsPath))
    .map(doc => [doc.uri.fsPath, doc.getText()]));
}

async function scan<T>(title: string, run: (token: vscode.CancellationToken) => Promise<T>) {
  return vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification, title, cancellable: true
  }, (_, token) => run(token));
}

function check(token: vscode.CancellationToken) {
  if (token.isCancellationRequested) throw new vscode.CancellationError();
}

export async function runResourceCommand(
  document: vscode.TextDocument, action: "links" | "images" | "organize" | "batch" | "headings" | "backlinks" | "rename" | "renameImage"
) {
  try {
    if (!vscode.workspace.isTrusted || document.uri.scheme !== "file") {
      throw new Error(vscode.l10n.t("Open a saved Markdown file in a trusted local folder."));
    }
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    const root = folder?.uri.fsPath ?? path.dirname(document.uri.fsPath);
    if (path.relative(await realpath(root), root)) {
      throw new Error(vscode.l10n.t("Open the real folder instead of a symbolic link."));
    }
    if (action === "renameImage" || action === "headings" || action === "backlinks" || action === "rename") {
      if (!folder || folder.uri.scheme !== "file") throw new Error(vscode.l10n.t("Open a trusted local workspace folder."));
      if (action === "renameImage") return await renameImage(root);
      return await workspaceIndex(document, root, action);
    }
    if (action === "organize" || action === "batch") {
      if (!inside(root, await realpath(document.uri.fsPath))) throw new Error(vscode.l10n.t("Document outside workspace."));
      if (action === "batch") {
        const prefix = await vscode.window.showInputBox({
          prompt: vscode.l10n.t("Enter a filename prefix for numbered image copies"), value: imagePrefix(vscode.workspace.getConfiguration("oneMarkdown", document.uri).get("images.prefix", "fig"), document.uri.fsPath),
          validateInput: name => validImagePrefix.test(name) ? undefined :
            vscode.l10n.t("Use letters, numbers, hyphens or underscores (1–48 characters).")
        });
        if (prefix) await organize(document, root, prefix);
        return;
      }
      return await organize(document, root);
    }
    if (action === "links") return await checkLinks(document, root);
    if (!folder) throw new Error(vscode.l10n.t("Open a workspace folder to review its images."));
    return await reviewImages(root);
  } catch (error) {
    if (!(error instanceof vscode.CancellationError)) {
      const message = error instanceof Error ? error.message : String(error);
      void vscode.window.showErrorMessage("One Markdown · " + (message.startsWith("Will not overwrite a different image:")
        ? vscode.l10n.t("Image name conflict. No existing image was overwritten.") : message));
    }
  }
}

async function checkLinks(document: vscode.TextDocument, root: string) {
  const version = document.version;
  const source = document.getText();
  if (Buffer.byteLength(source) > maxDocumentBytes) throw new Error(vscode.l10n.t("Link check limit is 2 MiB."));
  const result = await scan(vscode.l10n.t("Checking local Markdown links"), token =>
    auditLinks(root, document.uri.fsPath, source, openBuffers(root), () => check(token)));
  const guard = () => {
    if (document.isClosed || document.version !== version) throw new Error(vscode.l10n.t("Document changed. Run the check again."));
  };
  guard();
  if (!result.findings.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("Checked {0} local links and images. No issues found.", result.links.length));
    return;
  }
  const reasons = {
    "Missing heading": vscode.l10n.t("Missing heading or anchor"),
    "Missing file": vscode.l10n.t("Missing file"),
    "Outside folder": vscode.l10n.t("Outside folder"),
    "Cannot check": vscode.l10n.t("Cannot check")
  };
  const picked = await vscode.window.showQuickPick(result.findings.map(item => ({
    label: `${reasons[item.reason]} · ${item.link.href}`,
    description: vscode.l10n.t("Line {0}", item.link.line + 1), item
  })), { placeHolder: vscode.l10n.t("Select a link to inspect or repair"), matchOnDescription: true });
  if (!picked) return;
  guard();
  const { item } = picked;
  const position = document.lineAt(item.link.line).range.start;
  await vscode.window.showTextDocument(document, { selection: new vscode.Range(position, position) });
  const replacement = await chooseTarget(item, root, document.uri.fsPath);
  if (!replacement) return;
  guard();
  const repair = planLinkRepair(source, result.links, item.index, replacement);
  if (!repair) throw new Error(vscode.l10n.t("Cannot safely isolate this destination. Edit it manually."));
  const { edit, count } = repair;
  const range = new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end));
  await vscode.window.showTextDocument(document, { selection: range });
  guard();
  const accept = await vscode.window.showInformationMessage(
    count > 1 ? vscode.l10n.t("Update the shared definition used by {0} links?", count)
      : vscode.l10n.t("Replace this Markdown destination?"),
    { modal: true, detail: item.link.href + " → " + replacement }, vscode.l10n.t("Replace")
  );
  if (!accept) return;
  guard();
  if (!await applyDocumentEdits(document, [edit])) throw new Error(vscode.l10n.t("The editor rejected the link replacement."));
}

async function chooseTarget(item: LinkFinding, root: string, document: string) {
  if (item.reason === "Missing heading" && item.headings?.length) {
    const chosen = await vscode.window.showQuickPick(item.headings.map(heading => ({
      label: heading.text, description: "#" + heading.slug, slug: heading.slug
    })), { placeHolder: vscode.l10n.t("Select a replacement heading or anchor") });
    return chosen && anchorDestination(item.link.href, chosen.slug);
  }
  if (item.reason !== "Missing file") return;
  const [uri] = await vscode.window.showOpenDialog({
    canSelectMany: false, defaultUri: vscode.Uri.file(path.dirname(document)), openLabel: vscode.l10n.t("Use this file")
  }) ?? [];
  if (!uri) return;
  if (uri.scheme !== "file" || !inside(root, uri.fsPath) || !inside(root, await realpath(uri.fsPath))) {
    throw new Error(vscode.l10n.t("Select a file inside the current folder."));
  }
  if (item.link.image && !isSupportedImagePath(uri.fsPath)) throw new Error(vscode.l10n.t("Choose an image file."));
  return linkPath(document, uri.fsPath) + item.link.suffix;
}

async function inventory(root: string) {
  return scan(vscode.l10n.t("Checking image references and duplicates"), async token => {
    const files = await vscode.workspace.findFiles(
      new vscode.RelativePattern(root, "**/*"), "**/{.git,node_modules}/**", 5001, token
    );
    check(token);
    if (files.length > 5000) throw new Error(vscode.l10n.t("Open a smaller folder to review images (5,000 file limit)."));
    const names = files.map(uri => uri.fsPath);
    const docs = names.filter(file => markdownFile.test(file));
    const images = names.filter(isSupportedImagePath);
    const result = await imageInventory(root, docs, images, openBuffers(root), () => check(token));
    check(token);
    return { ...result, docs: docs.length, images: images.length };
  });
}

async function reviewImages(root: string) {
  const report = await inventory(root);
  const items = [
    ...report.candidates.map(file => ({
      file, label: path.relative(root, file), description: vscode.l10n.t("No recognized image reference"), candidate: true
    })),
    ...report.duplicates.flatMap((group, index) => group.map(file => ({
      file, label: path.relative(root, file), description: vscode.l10n.t("Identical content · group {0}", index + 1), candidate: false
    })))
  ];
  const summary = vscode.l10n.t("{0} Markdown files · {1} images · {2} possibly unused · {3} duplicate groups", report.docs, report.images, report.candidates.length, report.duplicates.length);
  if (!items.length) {
    void vscode.window.showInformationMessage(summary);
    return;
  }
  const choices=items.map(item=>({...item,detail:report.sizes.get(item.file)!.toLocaleString()+" B"}));
  const batch=vscode.l10n.t("Review unused images for Trash");
  if(report.candidates.length)choices.unshift({label:batch,file:"",description:"",detail:"",candidate:false});
  const merge=vscode.env.language==="zh-cn"?"合并重复图片引用（保留文件）":"Merge duplicate references (keep files)";
  if(report.duplicates.length)choices.push({label:merge,file:"",description:"",detail:"",candidate:false});
  const chosen = await vscode.window.showQuickPick(choices, { title: summary+" · "+report.mediaBytes.toLocaleString()+" B", placeHolder: vscode.l10n.t("Preview an image"), matchOnDescription: true });
  if (!chosen) return;
  if(!chosen.file&&chosen.label===merge){
    const keeper=await vscode.window.showQuickPick(report.duplicates.flatMap((group,i)=>group.map(file=>({
      label:path.relative(root,file),description:"#"+(i+1),file,group
    }))),{title:vscode.env.language==="zh-cn"?"选择引用目标":"Choose canonical image"});
    if(!keeper)return;
    const files=await scan(merge,token=>scanWorkspace(root,token));
    const plans=[];
    for(const {file,text} of files){
      const edits=[];
      for(const from of keeper.group){
        if(from===keeper.file)continue;
        const changes=imageChanges(root,file,text,from,keeper.file);
        if(!changes)throw Error("Ambiguous image references");
        edits.push(...changes);
      }
      if(edits.length)plans.push({file,text,edits});
    }
    if(!plans.length)return vscode.window.showInformationMessage(vscode.env.language==="zh-cn"?"无需更新":"No changes");
    if(!await reviewChanges(root,plans,merge,vscode.l10n.t("Apply all changes")))return;
    const edit=new vscode.WorkspaceEdit(),opened=[];
    for(const plan of plans){
      const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(plan.file));
      opened.push({doc,text:plan.text});
      for(const change of plan.edits)edit.replace(doc.uri,new vscode.Range(doc.positionAt(change.start),doc.positionAt(change.end)),change.newText);
    }
    const latest=await inventory(root);
    if(!vscode.workspace.isTrusted||opened.some(({doc,text})=>doc.isClosed||doc.getText()!==text)||
      keeper.group.some(f=>latest.fingerprints.get(f)!==report.fingerprints.get(f))||
      !latest.duplicates.some(group=>keeper.group.every(f=>group.includes(f))))throw Error(vscode.l10n.t("Image or usage changed. Run the review again."));
    if(!await vscode.workspace.applyEdit(edit))throw Error(vscode.l10n.t("The editor rejected the change."));
    return;
  }
  if(!chosen.file){
    const selection=await vscode.window.showQuickPick(choices.filter(item=>item.candidate),
      {canPickMany:true,title:batch});
    if(!selection?.length)return;
    const trash=vscode.l10n.t("Move to Trash");
    const names=selection.map(item=>item.label).join("\n");
    if(await vscode.window.showWarningMessage(vscode.l10n.t("Move {0} images to Trash?",selection.length),{
      modal:true,detail:vscode.l10n.t("{0}\nOnly Markdown files in this folder were checked. Scripts, external files and ignored directories may still use it.",names)
    },trash)!==trash)return;
    const latest=await inventory(root);
    const candidates=new Set(latest.candidates);
    for(const {file} of selection){
      if(!vscode.workspace.isTrusted || !candidates.has(file) || latest.fingerprints.get(file)!==report.fingerprints.get(file))
        throw new Error(vscode.l10n.t("Image or usage changed. Run the review again."));
    }
    for(const {file} of selection)await vscode.workspace.fs.delete(vscode.Uri.file(file),{recursive:false,useTrash:true});
    return;
  }
  const uri = vscode.Uri.file(chosen.file);
  await vscode.commands.executeCommand("vscode.open", uri);
  if (!chosen.candidate) return;
  const confirm = await vscode.window.showWarningMessage(
    vscode.l10n.t("Move this image to Trash?"), {
      modal: true,
      detail: vscode.l10n.t("{0}\nOnly Markdown files in this folder were checked. Scripts, external files and ignored directories may still use it.", chosen.label)
    }, vscode.l10n.t("Move to Trash")
  );
  if (!confirm) return;
  const latest = await inventory(root);
  if (!latest.candidates.includes(chosen.file) ||
      latest.fingerprints.get(chosen.file) !== report.fingerprints.get(chosen.file)) {
    throw new Error(vscode.l10n.t("Image or usage changed. Run the review again."));
  }
  await vscode.workspace.fs.delete(uri, { recursive: false, useTrash: true });
}

async function organize(document: vscode.TextDocument, root: string, prefix?: string) {
  const version = document.version;
  const source = document.getText();
  const file = document.uri.fsPath;
  const plan = await scan(vscode.l10n.t("Planning local image copies"), token =>
    planImages(root, file, source, () => check(token), prefix, vscode.workspace.getConfiguration("oneMarkdown", document.uri).get("images.compressPng", false),
      vscode.workspace.getConfiguration("oneMarkdown",document.uri).get("images.directory","assets")));
  const guard = () => {
    if (document.isClosed || document.version !== version) throw new Error(vscode.l10n.t("Document changed. Run the command again."));
  };
  guard();
  if (!plan.edits.length) {
    void vscode.window.showInformationMessage(vscode.l10n.t("No inline images to organize. Skipped {0} local references.", plan.skipped));
    return;
  }
  const preview = plan.edits.map(edit => source.slice(edit.start, edit.end) + " → " + edit.newText);
  preview.unshift(vscode.l10n.t("{0} unique files, {1} bytes of image data", plan.copies.length,
    plan.copies.reduce((bytes, copy) => bytes + copy.data.length, 0)));
  const confirmed = await vscode.window.showInformationMessage(
    vscode.l10n.t("Update {0} image references? Originals will be kept.", plan.edits.length),
    { modal: true, detail: preview.join("\n") + vscode.l10n.t("\nSkipped {0} local references.", plan.skipped) }, vscode.l10n.t("Copy and Update")
  );
  if (!confirmed) return;
  await copyImages(plan, guard, async () => {
    guard();
    if (!await applyDocumentEdits(document, plan.edits)) {
      throw new Error(vscode.l10n.t("Image references were not updated. Check the assets folder."));
    }
  });
}

export { scanWorkspace,ExplorerIndex } from "./workspace-index";

export async function browseImages(document:vscode.TextDocument){
  const folder=vscode.workspace.getWorkspaceFolder(document.uri);
  if(!vscode.workspace.isTrusted||folder?.uri.scheme!=="file")return vscode.window.showWarningMessage(vscode.l10n.t("Open a trusted local workspace folder."));
  const root=folder.uri.fsPath,zh=vscode.env.language==="zh-cn";
  try{
    const report=await inventory(root);
    const records=await scan(vscode.l10n.t("Indexing Markdown files"),token=>scanWorkspace(root,token));
    const index=imageReferences(root,records),unused=new Set(report.candidates),duplicates=new Set(report.duplicates.flat());
    const files=[...new Set([...report.sizes.keys(),...index.keys()])];
    const items=files.map(file=>{
      const refs=index.get(file)??[],size=report.sizes.get(file);
      const categories=[true,refs.some(r=>r.file===document.uri.fsPath),duplicates.has(file),unused.has(file),size===undefined,(size??0)>=1048576];
      return {file,refs,size,categories,label:path.relative(root,file),description:(size===undefined?"?":(size/1024).toFixed(1)+" KiB")+" · "+refs.length+(zh?" 处引用":" references"),
        iconPath:size!==undefined&&size<=1048576&&/\.(png|jpe?g|webp)$/i.test(file)?vscode.Uri.file(file):undefined};
    }).sort((a,b)=>(b.size??0)-(a.size??0));
    const names=zh?["全部图片","当前文档","重复图片","可能未使用","未索引或缺失","大于等于 1 MiB"]:["All images","Current document","Duplicates","Possibly unused","Missing or unindexed","At least 1 MiB"];
    const category=await vscode.window.showQuickPick(names.map((label,i)=>({label,i,description:String(items.filter(r=>r.categories[i]).length)})));
    if(!category)return;
    const choices=items.filter(r=>r.categories[category.i]).map((r,i)=>i<150?r:{...r,iconPath:undefined});
    const item=await vscode.window.showQuickPick(choices,{title:category.label,matchOnDescription:true});
    if(!item||!vscode.workspace.isTrusted)return;
    let detail=item.label;
    if(item.size!==undefined&&item.size<=2097152&&/\.svg$/i.test(item.file)){
      const size=svgDimensions((await boundedFile(root,item.file,2097152)).toString("utf8"));
      detail+=" · "+(size??(zh?"未确定 SVG 尺寸":"Unknown SVG dimensions"));
    }
    const pick=await vscode.window.showQuickPick([
      ...(item.size===undefined?[]:[{label:zh?"预览图片":"Open preview",line:-1,file:item.file}]),
      ...item.refs.map(r=>({label:path.relative(root,r.file)+" · "+(r.line+1),file:r.file,line:r.line}))
    ],{title:detail});
    if(!pick||!vscode.workspace.isTrusted||!inside(root,await realpath(pick.file)))return;
    const uri=vscode.Uri.file(pick.file);
    if(pick.line<0)await vscode.commands.executeCommand("vscode.open",uri);
    else await vscode.window.showTextDocument(uri,{selection:new vscode.Range(pick.line,0,pick.line,0)});
  }catch(error){void vscode.window.showWarningMessage(String(error));}
}

export async function offerMovedLinks(root:string,from:string,to:string){
  const plans=await scan(vscode.l10n.t("Indexing Markdown files"),async token=>{
    const result=[];
    for(const {file,text} of await scanWorkspace(root,token,to)){
      const edits=movedLinks(root,file,text,from,to);
      if(!edits)throw Error("Ambiguous links: "+file);
      if(edits.length)result.push({file,text,edits});
    }
    return result;
  });
  if(!plans.length||!await reviewChanges(root,plans,vscode.env.language==="zh-cn"?"更新移动后的链接？":"Update links after move?",vscode.l10n.t("Apply workspace edit")))return;
  const edit=new vscode.WorkspaceEdit(),checks=[];
  for(const plan of plans){
    if(path.relative(await realpath(plan.file),plan.file))throw Error("Path changed");
    const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(plan.file));
    checks.push({doc,text:plan.text});
    for(const e of plan.edits)edit.replace(doc.uri,new vscode.Range(doc.positionAt(e.start),doc.positionAt(e.end)),e.newText);
  }
  if(!vscode.workspace.isTrusted||checks.some(({doc,text})=>doc.isClosed||doc.getText()!==text))throw Error(vscode.l10n.t("Document changed. Run the command again."));
  if(!await vscode.workspace.applyEdit(edit))throw Error(vscode.l10n.t("The editor rejected the change."));
}
