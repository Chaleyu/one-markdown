import * as vscode from "vscode";
import path from "node:path";
import { realpath,stat } from "node:fs/promises";
import { outline,imageReferences } from "../document/catalog";

type Node = vscode.TreeItem & {children?:Node[]};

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
        const records = await resources.scanWorkspace(root,current.token);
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
        return [branch(vscode.l10n.t("Documents"),docs),branch(vscode.l10n.t("Referenced images"),images),
          branch(vscode.l10n.t("Open tasks"),tasks.map(leaf)),branch(vscode.l10n.t("Backlinks"),backlinks.map(leaf))];
      } catch(error) {
        return error instanceof vscode.CancellationError ? [] : [{label:String(error)}];
      }
    }
  };
  const view = vscode.window.createTreeView("oneMarkdown.outline",{treeDataProvider:provider});
  function refresh() {
    job?.cancel();
    clearTimeout(timer);
    if (view.visible) timer=setTimeout(()=>change.fire(undefined),650);
    else job?.cancel();
  }
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.{md,MD,markdown,MARKDOWN,mkd,mdown,markdn,mdtext,mdtxt,mdwn,mkdn,workbook}");
  return vscode.Disposable.from(view,change,watcher,watcher.onDidChange(refresh),watcher.onDidCreate(refresh),
    watcher.onDidDelete(refresh),view.onDidChangeVisibility(refresh),vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    vscode.window.onDidChangeActiveTextEditor(refresh),vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidChangeTextDocument(e=>{if(e.document.languageId==="markdown" && e.contentChanges.length)refresh();}),
    new vscode.Disposable(()=>{clearTimeout(timer);job?.cancel();job?.dispose();}));
}
