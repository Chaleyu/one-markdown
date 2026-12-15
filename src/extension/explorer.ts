import { markdownGlob } from "../document/local-files";
import * as vscode from "vscode";
import path from "node:path";
import { dependencies, documentParts } from "../document/catalog";

type Node = vscode.TreeItem & {children?:()=>Node[];chapter?:string;root?:string};

function branch(label: string, count: number, children: () => Node[]): Node {
  return { label, children, description: String(count), collapsibleState:
    count ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None };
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
      if (!view.visible) return [];
      if (node) return node.children?.() ?? [];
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
        if (current.token.isCancellationRequested) return [];
        const zh = vscode.env.language === "zh-cn";
        const { byFile, isolated, outgoing, backlinks } = dependencies(root, records, uri?.fsPath);
        const active = vscode.window.activeTextEditor?.document;
        const groups: Node[] = [];
        const headings = (label: string, file: string) => {
          const items = byFile.get(file)?.headings ?? [];
          return branch(label, items.length, () => items.map(h => leaf({ label: h.text, file, line: h.line })));
        };
        const documentNode = (file: string, label = path.relative(root, file)) => {
          const node = headings(label, file);
          if (byFile.has(file)) node.command = leaf({ label, file, line: 0 }).command;
          else node.description = "?";
          return node;
        };
        if (active && uri?.scheme === "file" && active.languageId === "markdown") {
          const file = uri.fsPath;
          groups.push(branch(zh ? "当前文档" : "Current document", 3, () => {
            const labels: Record<string,string> = {table:zh?"表格":"Table",math:zh?"公式":"Equation",wavedrom:"WaveDrom",mermaid:"Mermaid"};
            const parts = active.isClosed ? [] : documentParts(active.getText());
            return [
              headings(zh ? "大纲" : "Outline", file),
              branch(zh ? "图表与公式" : "Figures, tables and equations", parts.length,
                () => parts.map(p => leaf({ label: labels[p.kind]!, file, line: p.line }))),
              branch(zh ? "文档链接" : "Outgoing links", outgoing.length, () => outgoing.map(leaf))
            ];
          }));
        }
        const chapters = vscode.workspace.getConfiguration("oneMarkdown", folder.uri).get<string[]>("book.chapters", []);
        if (chapters.length) groups.push(branch(zh ? "书稿章节" : "Book chapters", chapters.length, () =>
          chapters.map((chapter, i) => ({
            ...documentNode(path.resolve(root, chapter), (i + 1) + ". " + chapter), chapter, root
          }))));
        return [
          ...groups,
          branch(zh ? "无文档链接" : "Unlinked documents", isolated.length,
            () => isolated.map(file => leaf({ label: path.relative(root, file), file, line: 0 }))),
          branch(vscode.l10n.t("Documents"), byFile.size,
            () => [...byFile.keys()].sort((a, b) => a.localeCompare(b)).map(file => documentNode(file))),
          branch(vscode.l10n.t("Backlinks"), backlinks.length, () => backlinks.map(leaf))
        ];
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
  let observers: vscode.Disposable | undefined;
  function syncObservers() {
    observers?.dispose();
    observers = undefined;
    reset();
    if (!view.visible || !vscode.workspace.isTrusted ||
        !vscode.workspace.workspaceFolders?.some(folder => folder.uri.scheme === "file")) return;

    const watcher = vscode.workspace.createFileSystemWatcher(markdownGlob);
    observers = vscode.Disposable.from(
      watcher, watcher.onDidChange(changed), watcher.onDidCreate(reset), watcher.onDidDelete(reset),
      vscode.window.onDidChangeActiveTextEditor(refresh),
      vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration("oneMarkdown.book.chapters")) refresh();
      }),
      vscode.workspace.onDidCloseTextDocument(d => {
        if (d.languageId === "markdown") changed(d.uri);
      }),
      vscode.workspace.onDidChangeTextDocument(e => {
        if (e.document.languageId === "markdown" && e.contentChanges.length) changed(e.document.uri);
      })
    );
  }
  syncObservers();
  return vscode.Disposable.from(
    view.onDidChangeVisibility(syncObservers),
    vscode.workspace.onDidGrantWorkspaceTrust(syncObservers),
    vscode.workspace.onDidChangeWorkspaceFolders(syncObservers),
    view, change, moved,
    new vscode.Disposable(() => {
      observers?.dispose();
      clearTimeout(timer);
      job?.cancel();
      job?.dispose();
    })
  );
}
