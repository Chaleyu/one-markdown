import * as vscode from "vscode";
import path from "node:path";
import { realpath,stat } from "node:fs/promises";
import { dependencies,documentParts,outline,imageReferences } from "../document/catalog";

type Node = vscode.TreeItem & {children?:Node[];chapter?:string;root?:string};

function branch(label:string, children:Node[]):Node {
  return {label,children,description:String(children.length),collapsibleState:
    children.length ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None};
}
function leaf({label,file,line}:{label:string;file:string;line:number}):Node {
  const uri = vscode.Uri.file(file);
  return {label,description:vscode.workspace.asRelativePath(uri) + ":" + (line+1),
    command:{command:"vscode.open",title:label,arguments:[uri,{selection:new vscode.Range(line,0,line,0)}]}};
}

export function registerExplorer(context:vscode.ExtensionContext) {
  const change = new vscode.EventEmitter<Node|undefined>();
  let timer:NodeJS.Timeout|undefined;
  let job:vscode.CancellationTokenSource|undefined;
  let index:import("./workspace-index").ExplorerIndex|undefined;
  const provider:vscode.TreeDataProvider<Node> = {
    onDidChangeTreeData:change.event,
    getTreeItem:item=>item,
    async getChildren(node) {
      if (node) return node.children ?? [];
      if (!view.visible) return [];
      const uri = vscode.window.activeTextEditor?.document.uri;
      const folder = (uri && vscode.workspace.getWorkspaceFolder(uri)) ?? vscode.workspace.workspaceFolders?.[0];
      if (!vscode.workspace.isTrusted || folder?.uri.scheme !== "file") {
        return [{label:vscode.l10n.t("Open a local folder to browse Markdown.")}];
      }
      const root = folder.uri.fsPath;
      job?.cancel();
      job?.dispose();
      const current = job = new vscode.CancellationTokenSource();
      try {
        const resources = require(path.join(context.extensionPath,"out","resource-commands.cjs")) as typeof import("./resource-commands");
        index??=new resources.ExplorerIndex();
        const records = await index.read(root,current.token);
        const zh=vscode.env.language==="zh-cn";
        const {isolated,outgoing}=dependencies(root,records,uri?.fsPath);
        const commands=context.extension.packageJSON.contributes.commands as {command:string;title:string|{value:string}}[];
        const actions=(...keys:string[]):Node[]=>keys.flatMap(key=>{
          const entry=commands.find(c=>c.command==="mde."+key);
          if(!entry)return [];
          const label=typeof entry.title==="string"?entry.title:entry.title.value;
          return [{label,iconPath:new vscode.ThemeIcon("run"),command:{command:entry.command,title:label}}];
        });
        const active=vscode.window.activeTextEditor?.document;
        const groups:Node[]=[];
        if(active&&uri?.scheme==="file"&&active.languageId==="markdown"){
          const file=uri.fsPath;
          const entry=records.find(r=>r.file===file)?.entry;
          const labels:Record<string,string>={table:zh?"表格":"Table",math:zh?"公式":"Equation",image:zh?"图片":"Image",wavedrom:"WaveDrom",mermaid:"Mermaid"};
          const parts=documentParts(active.getText()).map(p=>leaf({label:labels[p.kind]!,file,line:p.line}));
          groups.push(branch(zh?"当前文档":"Current document",[
            branch(zh?"大纲":"Outline",(entry?.headings??[]).map(h=>leaf({label:h.text,file,line:h.line}))),
            branch(zh?"图表与公式":"Figures, tables and equations",parts),
            branch(zh?"文档链接":"Outgoing links",outgoing.map(leaf)),
            ...actions("writing.report","images.manage","table.grid","equations.edit","wavedrom.editForm","wavedrom.registerMap")
          ]));
          groups.push(branch(zh?"模板库":"Templates",actions("writing.newFromTemplate","wavedrom.insert","wavedrom.saveTemplate","wavedrom.importVcd")));
          groups.push(branch(zh?"书稿、导出与预览":"Book, export and preview",actions("workspace.bookTools","exportProfiles","exportPreview","exportPdf","exportBook","exportHtml","exportSource")));
        }
        const {tasks,backlinks} = outline(root,records,uri?.fsPath);
        const docs = records.sort((a,b)=>a.file.localeCompare(b.file)).map(({file,entry})=>{
          const title = path.relative(root,file);
          const doc = branch(title,entry.headings.map(h=>leaf({label:h.text,file,line:h.line})));
          doc.command = leaf({label:title,file,line:0}).command;
          return doc;
        });
        const images:Node[] = [];
        for (const [file,refs] of imageReferences(root,records)) {
          if (current.token.isCancellationRequested) return [];
          const image = branch(path.relative(root,file),refs.map(leaf));
          if (images.length < 150 && /\.(jpg|jpeg|png|webp)$/i.test(file)) {
            try {
              const info = await stat(file);
              if (info.isFile() && info.size <= 1024*1024 && !path.relative(await realpath(file),file)) {
                image.iconPath = vscode.Uri.file(file);
              }
            } catch { /* Retain references to missing files. */ }
          }
          images.push(image);
        }
        const chapters=vscode.workspace.getConfiguration("oneMarkdown",folder.uri).get<string[]>("book.chapters",[]);
        const byFile=new Map(records.map(record=>[record.file,record.entry]));
        const ordered=chapters.map((chapter,i)=>{
          const file=path.resolve(root,chapter),entry=byFile.get(file);
          const label=(i+1)+". "+chapter;
          const node=branch(label,entry?.headings.map(h=>leaf({label:h.text,file,line:h.line}))??[]);
          if(entry)node.command=leaf({label,file,line:0}).command;
          else node.description="?";
          node.chapter=chapter;node.root=root;return node;
        });
        const book=ordered.length?[branch(vscode.env.language==="zh-cn"?"书稿章节":"Book chapters",ordered)]:[];
        return [...groups,...book,branch(zh?"无文档链接":"Unlinked documents",isolated.map(leaf)),branch(vscode.l10n.t("Documents"),docs),branch(vscode.l10n.t("Referenced images"),images),
          branch(vscode.l10n.t("Open tasks"),tasks.map(leaf)),branch(vscode.l10n.t("Backlinks"),backlinks.map(leaf))];
      } catch(error) {
        return error instanceof vscode.CancellationError ? [] : [{label:String(error)}];
      }
    }
  };
  const mime="application/vnd.code.tree.onemarkdown.outline";
  const dragAndDropController:vscode.TreeDragAndDropController<Node>={
    dragMimeTypes:[mime],dropMimeTypes:[mime],
    handleDrag(items,data){
      if(items.length===1&&items[0]?.chapter)data.set(mime,new vscode.DataTransferItem(items[0]));
    },
    async handleDrop(target,data){
      const source=data.get(mime)?.value as Node|undefined;
      if(!target?.chapter||!source?.chapter||!target.root||target.root!==source.root||!vscode.workspace.isTrusted)return;
      const config=vscode.workspace.getConfiguration("oneMarkdown",vscode.Uri.file(target.root));
      const before=config.get<string[]>("book.chapters",[]),order=[...before];
      const from=order.indexOf(source.chapter),to=order.indexOf(target.chapter);
      if(from<0||to<0||from===to)return;
      order.splice(from,1);order.splice(to,0,source.chapter);
      const save=vscode.env.language==="zh-cn"?"保存":"Save";
      if(await vscode.window.showInformationMessage("oneMarkdown.book.chapters",{modal:true,detail:order.join("\n")},save)!==save)return;
      if(vscode.workspace.isTrusted&&JSON.stringify(config.get("book.chapters"))===JSON.stringify(before))
        await config.update("book.chapters",order,vscode.ConfigurationTarget.WorkspaceFolder);
    }
  };
  const view = vscode.window.createTreeView("oneMarkdown.outline",{treeDataProvider:provider,dragAndDropController});
  function refresh() {
    job?.cancel();
    clearTimeout(timer);
    if (view.visible) timer=setTimeout(()=>change.fire(undefined),650);
    else job?.cancel();
  }
  const moved=vscode.workspace.onDidRenameFiles(async e=>{
    const change=e.files[0];
    if(!vscode.workspace.isTrusted||!change||e.files.length!==1)return;
    const {oldUri,newUri}=change;
    const folder=vscode.workspace.getWorkspaceFolder(newUri);
    if(!folder||folder.uri.scheme!=="file"||folder.uri.fsPath!==vscode.workspace.getWorkspaceFolder(oldUri)?.uri.fsPath||
      ![oldUri,newUri].every(u=>u.scheme==="file"&&/\.(md|markdown)$/i.test(u.fsPath))||
      !vscode.workspace.getConfiguration("oneMarkdown",newUri).get("reviewMovedLinks",false))return;
    try{
      const resources=require(path.join(context.extensionPath,"out","resource-commands.cjs")) as typeof import("./resource-commands");
      await resources.offerMovedLinks(folder.uri.fsPath,oldUri.fsPath,newUri.fsPath);
    }catch(error){if(!(error instanceof vscode.CancellationError))void vscode.window.showWarningMessage(String(error));}
  });
  const reset=()=>{index=undefined;refresh();};
  const changed=(uri:vscode.Uri)=>{index?.invalidate(uri.fsPath);refresh();};
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.{md,MD,markdown,MARKDOWN,mkd,mdown,markdn,mdtext,mdtxt,mdwn,mkdn,workbook}");
  return vscode.Disposable.from(view,change,moved,watcher,vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration("oneMarkdown.book.chapters"))refresh();}),watcher.onDidChange(changed),watcher.onDidCreate(reset),
    watcher.onDidDelete(reset),view.onDidChangeVisibility(reset),vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    vscode.window.onDidChangeActiveTextEditor(refresh),vscode.workspace.onDidChangeWorkspaceFolders(reset),vscode.workspace.onDidCloseTextDocument(d=>{if(d.languageId==="markdown")changed(d.uri);}),
    vscode.workspace.onDidChangeTextDocument(e=>{if(e.document.languageId==="markdown" && e.contentChanges.length)changed(e.document.uri);}),
    new vscode.Disposable(()=>{clearTimeout(timer);job?.cancel();job?.dispose();}));
}
